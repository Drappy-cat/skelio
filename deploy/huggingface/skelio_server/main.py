"""
SKELIO Hugging Face Spaces Multi-User Pose API (Zero-PyTorch, 2 vCPU Optimized).
- 1x shared OnnxPoseEngine (default: models/best_calisthenics_nano.onnx @ 256px, 2 threads)
- State Tracker + FSM terisolasi per koneksi WebSocket (aman dipakai banyak orang sekaligus)
- Latest-frame-only slot per WebSocket + ack 'dropped' untuk sliding-window pipelining Android
- Optional SKELIO_API_TOKEN (HTTP 401 + WebSocket close 4401)
"""

import asyncio
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
import secrets
import time
from typing import Any, Dict, Optional, Tuple

import cv2
import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

from .onnx_engine import OnnxPoseEngine
from .tracker_fsm import SessionPipeline

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SPACE_ROOT = os.path.abspath(os.path.join(BASE_DIR, ".."))
REPO_MODELS_FALLBACK = os.path.abspath(os.path.join(SPACE_ROOT, "..", "..", "models"))

VALID_MODES = {"PUSH-UP", "SQUAT", "SIT-UP", "AUTO"}
MAX_FRAME_BYTES = int(os.environ.get("SKELIO_MAX_FRAME_BYTES", str(512 * 1024)))
WS_CLOSE_UNAUTHORIZED = 4401
ORT_THREADS = max(1, int(os.environ.get("SKELIO_ORT_THREADS", "2")))
MAX_CONCURRENT_INFER = max(1, int(os.environ.get("SKELIO_MAX_CONCURRENT_INFER", "1")))

_raw_cors = os.environ.get("SKELIO_CORS_ORIGINS", "*").strip()
CORS_ORIGINS = [o.strip() for o in _raw_cors.split(",") if o.strip()] or ["*"]

app = FastAPI(
    title="SKELIO Cloud Pose API (Hugging Face Spaces)",
    version="4.2.0",
    description="Zero-PyTorch ONNX Runtime multi-user biomechanical pose telemetry server",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Thread pool terbatasi agar 2 vCPU tidak mengalami thread thrashing saat banyak klien aktif
_infer_executor = ThreadPoolExecutor(max_workers=MAX_CONCURRENT_INFER, thread_name_prefix="skelio-ort")
_engine: Optional[OnnxPoseEngine] = None
_model_meta_cache: Optional[Dict[str, Any]] = None
_active_ws_count = 0
_total_frames_processed = 0
_last_global_ai_fps = 0.0
_last_global_infer_ms = 0.0

# Sesi HTTP opsional berdasarkan X-Session-Id (atau default untuk klien legacy)
_http_sessions: Dict[str, Tuple[float, SessionPipeline]] = {}
_HTTP_SESSION_TTL = 1800.0


class ModeRequest(BaseModel):
    mode: str


def _resolve_model_path() -> str:
    explicit = os.environ.get("SKELIO_MODEL_PATH", "").strip()
    if explicit and os.path.exists(explicit):
        return explicit

    tier = os.environ.get("SKELIO_MODEL_TIER", "coco").strip().lower()
    if tier == "medium":
        fname_order = ["best_calisthenics_pose.onnx", "yolo11n_pose_256.onnx", "best_calisthenics_nano.onnx"]
    elif tier == "calisthenics":
        fname_order = ["best_calisthenics_nano.onnx", "yolo11n_pose_256.onnx", "best_calisthenics_pose.onnx"]
    else:
        fname_order = ["yolo11n_pose_256.onnx", "best_calisthenics_nano.onnx", "best_calisthenics_pose.onnx"]
    search_dirs = [
        os.path.join(SPACE_ROOT, "models"),
        REPO_MODELS_FALLBACK,
    ]
    for fname in fname_order:
        for d in search_dirs:
            cand = os.path.join(d, fname)
            if os.path.exists(cand):
                return cand
    raise FileNotFoundError(
        f"Model ONNX tidak ditemukan di {search_dirs}. Pastikan models/best_calisthenics_nano.onnx tersedia."
    )


def get_engine() -> OnnxPoseEngine:
    global _engine
    if _engine is None:
        model_path = _resolve_model_path()
        _engine = OnnxPoseEngine(
            model_path=model_path,
            num_threads=ORT_THREADS,
            conf_thresh=float(os.environ.get("SKELIO_CONF", "0.35")),
        )
    return _engine


def _get_model_cache_meta() -> Dict[str, Any]:
    global _model_meta_cache
    engine = get_engine()
    if _model_meta_cache is not None and _model_meta_cache.get("path") == engine.model_path:
        return _model_meta_cache

    h = hashlib.sha256()
    with open(engine.model_path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    _model_meta_cache = {
        "path": engine.model_path,
        "model_name": engine.model_name,
        "size_bytes": os.path.getsize(engine.model_path),
        "sha256": h.hexdigest(),
        "imgsz": engine.imgsz,
        "num_kpts": engine.num_kpts,
    }
    return _model_meta_cache


def _configured_token() -> str:
    return os.environ.get("SKELIO_API_TOKEN", "").strip()


def _extract_bearer(authorization: Optional[str]) -> str:
    if not authorization:
        return ""
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return authorization.strip()


def _is_authorized(provided_token: Optional[str]) -> bool:
    expected = _configured_token()
    if not expected:
        return True
    if not provided_token:
        return False
    return secrets.compare_digest(provided_token.strip(), expected)


def require_token(authorization: Optional[str] = Header(default=None)) -> None:
    if not _is_authorized(_extract_bearer(authorization)):
        raise HTTPException(status_code=401, detail="PIN/token server diperlukan atau salah")


def _get_http_session(session_id: str) -> SessionPipeline:
    now = time.time()
    # Bersihkan sesi HTTP yang kadaluwarsa
    expired = [sid for sid, (ts, _) in _http_sessions.items() if (now - ts) > _HTTP_SESSION_TTL]
    for sid in expired:
        del _http_sessions[sid]

    key = (session_id or "default").strip() or "default"
    if key not in _http_sessions:
        _http_sessions[key] = (now, SessionPipeline(get_engine()))
    else:
        _http_sessions[key] = (now, _http_sessions[key][1])
    return _http_sessions[key][1]


def _decode_and_infer(session: SessionPipeline, jpeg_bytes: bytes) -> Dict[str, Any]:
    global _total_frames_processed, _last_global_ai_fps, _last_global_infer_ms
    arr = np.frombuffer(jpeg_bytes, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None:
        return {"type": "error", "message": "invalid_jpeg", "persons": []}

    telemetry = session.process_frame(frame)
    _total_frames_processed += 1
    _last_global_ai_fps = session.ai_fps
    _last_global_infer_ms = session.last_infer_ms
    return telemetry


@app.on_event("startup")
def on_startup() -> None:
    engine = get_engine()
    print(
        f"SKELIO HF Space API siap | model={engine.model_name} | imgsz={engine.imgsz} | "
        f"kpts={engine.num_kpts} | ort_threads={engine.num_threads} | "
        f"auth={'ON' if _configured_token() else 'OFF'}"
    )


@app.get("/")
def root_status() -> Dict[str, Any]:
    """Healthcheck root wajib Hugging Face Spaces (HTTP 200)."""
    engine = get_engine()
    return {
        "service": "SKELIO Biomechanical Pose API (Hugging Face Spaces)",
        "status": "online",
        "version": "4.2.0",
        "websocket": "/ws/pose",
        "health": "/api/health",
        "model": engine.model_name,
        "imgsz": engine.imgsz,
        "ort_threads": engine.num_threads,
        "active_connections": _active_ws_count,
        "auth_required": bool(_configured_token()),
    }


@app.get("/api/health")
def health(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    auth_required = bool(_configured_token())
    authorized = _is_authorized(_extract_bearer(authorization))
    payload: Dict[str, Any] = {
        "status": "online",
        "version": "4.2.0",
        "runtime": "onnxruntime-direct",
        "auth_required": auth_required,
        "authorized": authorized,
    }
    if not authorized:
        return payload

    engine = get_engine()
    payload.update({
        "model": engine.model_name,
        "imgsz": engine.imgsz,
        "num_kpts": engine.num_kpts,
        "device": "cpu",
        "ort_threads": engine.num_threads,
        "active_connections": _active_ws_count,
        "frames_processed": _total_frames_processed,
        "ai_fps": round(_last_global_ai_fps, 1),
        "infer_ms": round(_last_global_infer_ms, 2),
    })
    return payload


@app.get("/api/model/info", dependencies=[Depends(require_token)])
def model_info() -> Dict[str, Any]:
    """Metadata model ONNX untuk sinkronisasi cache lokal di aplikasi Android."""
    meta = _get_model_cache_meta()
    return {
        "model_name": meta["model_name"],
        "size_bytes": meta["size_bytes"],
        "sha256": meta["sha256"],
        "imgsz": meta["imgsz"],
        "num_kpts": meta["num_kpts"],
        "download_url": "/api/model/download",
    }


@app.get("/api/model/download", dependencies=[Depends(require_token)])
def model_download() -> FileResponse:
    """Unduh file model ONNX untuk disimpan di cache internal HP Android."""
    meta = _get_model_cache_meta()
    return FileResponse(
        path=meta["path"],
        media_type="application/octet-stream",
        filename=meta["model_name"],
        headers={
            "X-Model-SHA256": meta["sha256"],
            "Cache-Control": "public, max-age=3600",
        },
    )


@app.post("/api/set_mode", dependencies=[Depends(require_token)])
def set_mode(
    req: ModeRequest,
    x_session_id: Optional[str] = Header(default="default"),
) -> Dict[str, Any]:
    mode = req.mode.strip().upper()
    if mode not in VALID_MODES:
        raise HTTPException(status_code=400, detail=f"Mode tidak valid: {mode}")
    sess = _get_http_session(x_session_id or "default")
    sess.active_mode = mode
    return {"success": True, "active_mode": mode}


@app.post("/api/reset_reps", dependencies=[Depends(require_token)])
def reset_reps(x_session_id: Optional[str] = Header(default="default")) -> Dict[str, Any]:
    sess = _get_http_session(x_session_id or "default")
    sess.reset_reps()
    return {"success": True, "message": "Repetisi berhasil di-reset"}


@app.post("/api/session_start", dependencies=[Depends(require_token)])
def session_start(x_session_id: Optional[str] = Header(default="default")) -> Dict[str, Any]:
    sess = _get_http_session(x_session_id or "default")
    sess.start_session()
    return {"success": True}


@app.post("/api/session_stop", dependencies=[Depends(require_token)])
def session_stop(x_session_id: Optional[str] = Header(default="default")) -> Dict[str, Any]:
    sess = _get_http_session(x_session_id or "default")
    dur = sess.stop_session()
    return {"success": True, "duration": dur}


@app.get("/api/session_summary", dependencies=[Depends(require_token)])
def session_summary(x_session_id: Optional[str] = Header(default="default")) -> Dict[str, Any]:
    sess = _get_http_session(x_session_id or "default")
    return sess.get_summary()


@app.websocket("/ws/pose")
async def ws_pose(websocket: WebSocket) -> None:
    """
    Endpoint WebSocket Multi-User dengan isolasi state penuh dan drop-old-frame queue.
    Mendukung:
      - Binary: [8-byte uint64 LE timestamp ms] + JPEG, atau JPEG mentah
      - JSON: set_mode, reset, ping, session_start, session_stop, session_summary, frame(jpeg_b64)
    """
    global _active_ws_count

    header_token = _extract_bearer(websocket.headers.get("authorization"))
    query_token = websocket.query_params.get("token", "").strip()
    if not _is_authorized(header_token or query_token):
        await websocket.accept()
        await websocket.close(code=WS_CLOSE_UNAUTHORIZED, reason="Unauthorized")
        return

    await websocket.accept()
    _active_ws_count += 1

    engine = get_engine()
    session_id = websocket.query_params.get("session_id", "").strip()
    session = _get_http_session(session_id) if session_id else SessionPipeline(engine)

    # Slot frame terbaru (drop-old-frame) + event bangun worker agar latency tidak menumpuk
    latest_frame: Optional[Tuple[bytes, Optional[int]]] = None
    frame_event = asyncio.Event()
    send_lock = asyncio.Lock()
    closed = False

    async def safe_send_json(obj: Dict[str, Any]) -> None:
        async with send_lock:
            if not closed:
                await websocket.send_text(json.dumps(obj, separators=(",", ":")))

    await safe_send_json({
        "type": "connected",
        "active_mode": session.active_mode,
        "imgsz": engine.imgsz,
        "model": engine.model_name,
    })

    loop = asyncio.get_running_loop()

    async def inference_worker() -> None:
        nonlocal latest_frame
        while not closed:
            await frame_event.wait()
            frame_event.clear()
            while latest_frame is not None and not closed:
                jpg_bytes, client_ts = latest_frame
                latest_frame = None
                result = await loop.run_in_executor(
                    _infer_executor, _decode_and_infer, session, jpg_bytes
                )
                if client_ts is not None:
                    result["ts"] = client_ts
                try:
                    await safe_send_json(result)
                except Exception:
                    return

    worker_task = asyncio.create_task(inference_worker())

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break

            raw_bytes = message.get("bytes")
            text_data = message.get("text")

            if raw_bytes is not None:
                client_ts: Optional[int] = None
                if len(raw_bytes) > MAX_FRAME_BYTES:
                    await safe_send_json({"type": "error", "message": "frame_too_large"})
                    continue

                if len(raw_bytes) > 10 and raw_bytes[0:2] != b"\xff\xd8" and raw_bytes[8:10] == b"\xff\xd8":
                    client_ts = int.from_bytes(raw_bytes[:8], "little")
                    raw_bytes = raw_bytes[8:]

                # Drop-old-frame: jika ada frame lama belum sempat diproses, beri ack 'dropped'
                if latest_frame is not None:
                    _, dropped_ts = latest_frame
                    if dropped_ts is not None:
                        await safe_send_json({"type": "dropped", "ts": dropped_ts})
                latest_frame = (raw_bytes, client_ts)
                frame_event.set()
                continue

            if text_data is not None:
                try:
                    payload = json.loads(text_data)
                except json.JSONDecodeError:
                    await safe_send_json({"type": "error", "message": "invalid_json"})
                    continue

                msg_type = payload.get("type", "")
                if msg_type == "ping":
                    await safe_send_json({"type": "pong", "ts": payload.get("ts")})
                elif msg_type == "set_mode":
                    mode = str(payload.get("mode", "PUSH-UP")).upper()
                    if mode in VALID_MODES:
                        session.active_mode = mode
                        await safe_send_json({"type": "mode_updated", "active_mode": mode})
                elif msg_type == "reset":
                    session.reset_reps()
                    await safe_send_json({"type": "reset_done"})
                elif msg_type == "lock_target":
                    nx = float(payload.get("x", 0.5))
                    ny = float(payload.get("y", 0.5))
                    session.lock_at_point(nx, ny)
                    await safe_send_json({"type": "target_locked", "x": nx, "y": ny})
                elif msg_type == "unlock_target":
                    session.unlock_target()
                    await safe_send_json({"type": "target_unlocked"})
                elif msg_type == "session_start":
                    session.start_session()
                    await safe_send_json({"type": "session_started"})
                elif msg_type == "session_stop":
                    dur = session.stop_session()
                    await safe_send_json({"type": "session_stopped", "duration": dur})
                elif msg_type == "session_summary":
                    summary = session.get_summary()
                    summary["type"] = "session_summary"
                    await safe_send_json(summary)
                elif msg_type == "frame" and payload.get("jpeg_b64"):
                    b64_str = payload["jpeg_b64"]
                    if "," in b64_str:
                        b64_str = b64_str.split(",", 1)[1]
                    if len(b64_str) > MAX_FRAME_BYTES * 2:
                        await safe_send_json({"type": "error", "message": "frame_too_large"})
                        continue
                    jpg = base64.b64decode(b64_str)
                    if len(jpg) > MAX_FRAME_BYTES:
                        await safe_send_json({"type": "error", "message": "frame_too_large"})
                        continue
                    ts_val = payload.get("ts")
                    if latest_frame is not None:
                        _, dropped_ts = latest_frame
                        if dropped_ts is not None:
                            await safe_send_json({"type": "dropped", "ts": dropped_ts})
                    latest_frame = (jpg, int(ts_val) if ts_val is not None else None)
                    frame_event.set()
    except WebSocketDisconnect:
        pass
    finally:
        closed = True
        frame_event.set()
        worker_task.cancel()
        try:
            await worker_task
        except asyncio.CancelledError:
            pass
        _active_ws_count = max(0, _active_ws_count - 1)
