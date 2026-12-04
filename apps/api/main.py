"""
SKELIO Low-Latency Split Pipeline API (FastAPI + Binary WebSocket).
Menjalankan inferensi YOLOv11-Pose & ByteTrack di server eksternal,
lalu mengirim balik hanya koordinat keypoint ternormalisasi & telemetri
ringan (~400 bytes) ke aplikasi mobile Android (Bare React Native).
"""

import asyncio
import base64
import hashlib
import json
import math
import os
import secrets
import socket
import sys
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from core.biomechanical_pipeline import BiomechanicalPipeline, resolve_pose_model

VALID_MODES = {"PUSH-UP", "SQUAT", "SIT-UP", "AUTO"}
DEFAULT_IMGSZ = int(os.environ.get("SKELIO_IMGSZ", "256"))
MAX_FRAME_BYTES = int(os.environ.get("SKELIO_MAX_FRAME_BYTES", str(512 * 1024)))
WS_CLOSE_UNAUTHORIZED = 4401
MODEL_TIER = (
    os.environ.get("SKELIO_MODEL_TIER")
    or os.environ.get("SKELIO_MODEL")
    or "nano"
).strip().lower()

_raw_cors = os.environ.get("SKELIO_CORS_ORIGINS", "*").strip()
CORS_ORIGINS = [o.strip() for o in _raw_cors.split(",") if o.strip()] or ["*"]

app = FastAPI(
    title="SKELIO Split-Pipeline API",
    version="4.1.0",
    description="Low-latency pose telemetry WebSocket backend for SKELIO Native Android",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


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


def _discover_lan_ipv4s() -> List[str]:
    ips: List[str] = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127.") and not ip.startswith("169.254.") and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        primary_ip = s.getsockname()[0]
        s.close()
        if primary_ip and not primary_ip.startswith("127.") and primary_ip not in ips:
            ips.insert(0, primary_ip)
    except Exception:
        pass
    return ips

_pipeline_lock = threading.Lock()
_pipeline: Optional[BiomechanicalPipeline] = None
_session_active = False
_session_start_time = time.time()
_session_duration_seconds = 0
_workout_history: List[Dict[str, Any]] = []
_last_rep_recorded: Dict[int, int] = {}


class ModeRequest(BaseModel):
    mode: str


def get_pipeline() -> BiomechanicalPipeline:
    """Menginisialisasi dan mengembalikan instance tunggal BiomechanicalPipeline."""
    global _pipeline
    if _pipeline is None:
        model_path = resolve_pose_model(ROOT_DIR, tier=MODEL_TIER, prefer_gpu_pt=True)
        _pipeline = BiomechanicalPipeline(pose_model_path=model_path, imgsz=DEFAULT_IMGSZ)
    return _pipeline


def _record_completed_reps(pipe: BiomechanicalPipeline) -> None:
    now_iso = time.strftime("%H:%M:%S")
    for tid, pstate in pipe.persons.items():
        prev_reps = _last_rep_recorded.get(tid, 0)
        if pstate.rep_count > prev_reps:
            is_clean = pstate.clean_reps > 0 and not pstate.current_rep_fault
            status_text = getattr(pstate, "status", "BERLATIH")
            _workout_history.append({
                "id": len(_workout_history) + 1,
                "time": now_iso,
                "track_id": tid,
                "exercise": pstate.exercise_mode,
                "rep_number": pstate.rep_count,
                "depth_pct": round(float(pstate.depth_pct), 1),
                "angle_deg": round(float(getattr(pstate, "primary_angle", 0.0)), 1),
                "posture_angle": round(float(getattr(pstate, "posture_angle", 0.0)), 1),
                "status": "Bersih (Clean)" if is_clean else status_text,
                "is_clean": is_clean,
                "raw_fault": None if is_clean else status_text,
            })
            _last_rep_recorded[tid] = pstate.rep_count


def _infer_jpeg_bytes(jpeg_bytes: bytes) -> Dict[str, Any]:
    """Decode frame JPEG ringan dan jalankan pipeline tanpa menggambar HUD OpenCV."""
    arr = np.frombuffer(jpeg_bytes, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None:
        return {"error": "invalid_jpeg", "persons": []}

    t0 = time.perf_counter()
    with _pipeline_lock:
        pipe = get_pipeline()
        telemetry = pipe.process_frame_telemetry(frame)
        _record_completed_reps(pipe)
    infer_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    telemetry["infer_ms"] = infer_ms
    telemetry["type"] = "telemetry"
    return telemetry


@app.on_event("startup")
def warmup_pipeline() -> None:
    """Preload model saat server start agar koneksi WebSocket pertama tidak terkena cold-start."""
    with _pipeline_lock:
        pipe = get_pipeline()
        dummy = np.zeros((DEFAULT_IMGSZ, DEFAULT_IMGSZ, 3), dtype=np.uint8)
        pipe.process_frame_telemetry(dummy)

    port = os.environ.get("SKELIO_API_PORT", "8000")
    print("\n=== SKELIO Pose API Siap ===")
    print(f"  USB (adb reverse): ws://127.0.0.1:{port}/ws/pose")
    for ip in _discover_lan_ipv4s():
        print(f"  Wi-Fi LAN        : ws://{ip}:{port}/ws/pose")
    if _configured_token():
        print("  Autentikasi      : AKTIF (SKELIO_API_TOKEN diset)")
    else:
        print("  PERINGATAN       : SKELIO_API_TOKEN belum diset (tanpa PIN/token; aman hanya di LAN tepercaya)")
    print("============================\n")


@app.get("/api/health")
def health(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    auth_required = bool(_configured_token())
    authorized = _is_authorized(_extract_bearer(authorization))
    base: Dict[str, Any] = {
        "status": "online",
        "version": "4.1.0",
        "auth_required": auth_required,
        "authorized": authorized,
    }
    if not authorized:
        return base
    with _pipeline_lock:
        pipe = get_pipeline()
        base.update({
            "model": pipe.model_name,
            "tier": MODEL_TIER,
            "device": str(pipe.device),
            "imgsz": pipe.imgsz,
            "active_mode": pipe.active_mode,
            "fps": round(pipe.fps, 1),
            "ai_fps": round(pipe.ai_fps, 1),
        })
        return base


_onnx_model_meta_cache: Optional[Dict[str, Any]] = None


def _get_mobile_onnx_meta() -> Dict[str, Any]:
    global _onnx_model_meta_cache
    cand_paths = [
        os.path.join(ROOT_DIR, "models", "yolo11n_pose_256.onnx"),
        os.path.join(ROOT_DIR, "models", "best_calisthenics_nano.onnx"),
        os.path.join(ROOT_DIR, "models", "best_calisthenics_pose.onnx"),
    ]
    model_path = next((p for p in cand_paths if os.path.exists(p)), "")
    if not model_path:
        raise HTTPException(status_code=404, detail="Model ONNX mobile tidak ditemukan di server")

    if _onnx_model_meta_cache is not None and _onnx_model_meta_cache.get("path") == model_path:
        return _onnx_model_meta_cache

    h = hashlib.sha256()
    with open(model_path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    is_coco = "yolo11n_pose" in os.path.basename(model_path)
    _onnx_model_meta_cache = {
        "path": model_path,
        "model_name": os.path.basename(model_path),
        "size_bytes": os.path.getsize(model_path),
        "sha256": h.hexdigest(),
        "imgsz": 256,
        "num_kpts": 17 if is_coco else 13,
    }
    return _onnx_model_meta_cache


@app.get("/api/model/info", dependencies=[Depends(require_token)])
def model_info() -> Dict[str, Any]:
    """Metadata model ONNX untuk sinkronisasi cache lokal di aplikasi Android."""
    meta = _get_mobile_onnx_meta()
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
    meta = _get_mobile_onnx_meta()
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
def set_mode(req: ModeRequest) -> Dict[str, Any]:
    mode = req.mode.strip().upper()
    if mode not in VALID_MODES:
        raise HTTPException(status_code=400, detail=f"Mode tidak valid: {mode}")
    with _pipeline_lock:
        pipe = get_pipeline()
        pipe.active_mode = mode
    return {"success": True, "active_mode": mode}


@app.post("/api/reset_reps", dependencies=[Depends(require_token)])
def reset_reps() -> Dict[str, Any]:
    with _pipeline_lock:
        pipe = get_pipeline()
        pipe.reset_all_reps()
        _last_rep_recorded.clear()
        _workout_history.clear()
    return {"success": True, "message": "Repetisi berhasil di-reset"}


@app.post("/api/session_start", dependencies=[Depends(require_token)])
def session_start() -> Dict[str, Any]:
    global _session_active, _session_start_time
    with _pipeline_lock:
        pipe = get_pipeline()
        pipe.reset_all_reps()
        _last_rep_recorded.clear()
        _workout_history.clear()
        _session_active = True
        _session_start_time = time.time()
    return {"success": True}


@app.post("/api/session_stop", dependencies=[Depends(require_token)])
def session_stop() -> Dict[str, Any]:
    global _session_active, _session_duration_seconds
    if _session_active:
        _session_duration_seconds = int(time.time() - _session_start_time)
        _session_active = False
    return {"success": True, "duration": _session_duration_seconds}


@app.get("/api/session_summary", dependencies=[Depends(require_token)])
def session_summary() -> Dict[str, Any]:
    with _pipeline_lock:
        pipe = get_pipeline()
        total_reps = 0
        clean_reps = 0
        if pipe.persons:
            primary = max(pipe.persons.values(), key=lambda p: p.rep_count)
            total_reps = primary.rep_count
            clean_reps = primary.clean_reps
        elif _workout_history:
            total_reps = len(_workout_history)
            clean_reps = sum(1 for r in _workout_history if r.get("is_clean"))

        depths = [r["depth_pct"] for r in _workout_history if "depth_pct" in r]
        avg_depth = round(sum(depths) / max(1, len(depths)), 1) if depths else 0.0
        dur_sec = int(time.time() - _session_start_time) if _session_active else _session_duration_seconds
        calories = round(max(0.1, dur_sec / 60.0) * 7.2, 1)

        if total_reps == 0:
            score = 0
            grade = "N/A"
        else:
            depth_score = min(35.0, (avg_depth / 70.0) * 35.0)
            clean_score = (clean_reps / total_reps) * 65.0
            score = min(100, max(0, round(clean_score + depth_score)))
            grade = "A" if score >= 90 else ("B" if score >= 80 else ("C" if score >= 70 else "D"))

        return {
            "exercise": pipe.active_mode,
            "total_reps": total_reps,
            "clean_reps": clean_reps,
            "bad_reps": max(0, total_reps - clean_reps),
            "accuracy_pct": round((clean_reps / max(1, total_reps)) * 100, 1),
            "avg_depth": avg_depth,
            "duration_seconds": dur_sec,
            "calories_burned": calories,
            "score": score,
            "grade": grade,
            "history": _workout_history[-30:][::-1],
        }


class _WsTargetLocker:
    """Sticky single-target locker + Tap-to-Lock per koneksi WebSocket untuk server LAN/USB."""

    def __init__(self, grace_sec: float = 2.5) -> None:
        self.grace_sec = grace_sec
        self.locked_id: Optional[int] = None
        self.last_box: Optional[Tuple[float, float, float, float]] = None
        self.last_seen: float = 0.0
        self.pending_tap: Optional[Tuple[float, float, float]] = None

    def lock_at(self, nx: float, ny: float) -> None:
        self.pending_tap = (max(0.0, min(1.0, nx)), max(0.0, min(1.0, ny)), time.time())

    def unlock(self) -> None:
        self.locked_id = None
        self.last_box = None
        self.last_seen = 0.0
        self.pending_tap = None

    @staticmethod
    def _person_bbox(p: Dict[str, Any]) -> Tuple[float, float, float, float]:
        if isinstance(p.get("bbox"), (list, tuple)) and len(p["bbox"]) == 4:
            b = p["bbox"]
            return (float(b[0]), float(b[1]), float(b[2]), float(b[3]))
        xs = [float(k[0]) for k in p.get("keypoints", []) if len(k) >= 3 and float(k[2]) >= 0.35]
        ys = [float(k[1]) for k in p.get("keypoints", []) if len(k) >= 3 and float(k[2]) >= 0.35]
        if not xs:
            return (0.0, 0.0, 0.0, 0.0)
        return (min(xs), min(ys), max(xs), max(ys))

    def filter_telemetry(self, result: Dict[str, Any]) -> Dict[str, Any]:
        persons = result.get("persons") or []
        now = time.time()
        items = [(p, self._person_bbox(p)) for p in persons]

        chosen = None
        if self.pending_tap is not None:
            nx, ny, at_sec = self.pending_tap
            if (now - at_sec) > 1.5:
                self.pending_tap = None
            elif items:
                pad = 0.08
                best_d = float("inf")
                for p, b in items:
                    if (b[0] - pad) <= nx <= (b[2] + pad) and (b[1] - pad) <= ny <= (b[3] + pad):
                        d = math.hypot(0.5 * (b[0] + b[2]) - nx, 0.5 * (b[1] + b[3]) - ny)
                        if d < best_d:
                            best_d = d
                            chosen = (p, b)
                if chosen is None:
                    for p, b in items:
                        d = math.hypot(0.5 * (b[0] + b[2]) - nx, 0.5 * (b[1] + b[3]) - ny)
                        if d <= 0.32 and d < best_d:
                            best_d = d
                            chosen = (p, b)
                if chosen is not None:
                    self.locked_id = int(chosen[0]["track_id"])
                    self.last_box = chosen[1]
                    self.last_seen = now
                    self.pending_tap = None

        if chosen is None and self.locked_id is not None:
            for p, b in items:
                if int(p["track_id"]) == self.locked_id:
                    chosen = (p, b)
                    self.last_box = b
                    self.last_seen = now
                    break
            if chosen is None and (now - self.last_seen) <= self.grace_sec:
                if self.last_box is not None and items:
                    lcx = 0.5 * (self.last_box[0] + self.last_box[2])
                    lcy = 0.5 * (self.last_box[1] + self.last_box[3])
                    best_d = 0.18
                    for p, b in items:
                        d = math.hypot(0.5 * (b[0] + b[2]) - lcx, 0.5 * (b[1] + b[3]) - lcy)
                        if d < best_d:
                            best_d = d
                            chosen = (p, b)
                    if chosen is not None:
                        self.locked_id = int(chosen[0]["track_id"])
                        self.last_box = chosen[1]
                        self.last_seen = now
                if chosen is None:
                    out = dict(result)
                    out["persons"] = []
                    return out
            elif chosen is None:
                self.locked_id = None
                self.last_box = None

        if chosen is None and items:
            def _score(pair: Tuple[Dict[str, Any], Tuple[float, float, float, float]]) -> float:
                p, b = pair
                area = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
                cdist = math.hypot(0.5 * (b[0] + b[2]) - 0.5, 0.5 * (b[1] + b[3]) - 0.5)
                rep_bonus = 0.5 if int(p.get("rep_count", 0)) > 0 else 0.0
                return min(1.0, area / 0.35) * 0.5 + max(0.0, 1.0 - cdist / 0.7) * 0.3 + rep_bonus

            chosen = max(items, key=_score)
            self.locked_id = int(chosen[0]["track_id"])
            self.last_box = chosen[1]
            self.last_seen = now

        out = dict(result)
        if chosen is not None:
            p_copy = dict(chosen[0])
            p_copy["rank"] = 1
            p_copy["locked"] = True
            p_copy["bbox"] = [round(v, 4) for v in chosen[1]]
            out["persons"] = [p_copy]
        else:
            out["persons"] = []
        return out


@app.websocket("/ws/pose")
async def ws_pose(websocket: WebSocket) -> None:
    """
    Endpoint Binary/JSON WebSocket untuk klien native Android.
    Menerima:
      - bytes: frame JPEG (opsional diawali header 8-byte timestamp uint64 little-endian atau JPEG langsung)
      - text JSON: kontrol ('set_mode', 'reset', 'ping') atau {'type': 'frame', 'jpeg_b64': ..., 'ts': ...}
    """
    header_token = _extract_bearer(websocket.headers.get("authorization"))
    query_token = websocket.query_params.get("token", "").strip()
    if not _is_authorized(header_token or query_token):
        # Accept lalu langsung close kode 4401 agar klien RN menerima event.code === 4401
        await websocket.accept()
        await websocket.close(code=WS_CLOSE_UNAUTHORIZED, reason="Unauthorized")
        return

    await websocket.accept()
    locker = _WsTargetLocker(grace_sec=2.5)
    with _pipeline_lock:
        pipe = get_pipeline()
        initial_mode = pipe.active_mode

    await websocket.send_text(json.dumps({
        "type": "connected",
        "active_mode": initial_mode,
        "imgsz": DEFAULT_IMGSZ,
    }))

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break

            raw_bytes = message.get("bytes")
            text_data = message.get("text")
            client_ts = None

            if raw_bytes is not None:
                if len(raw_bytes) > MAX_FRAME_BYTES:
                    await websocket.send_text(json.dumps({"type": "error", "message": "frame_too_large"}))
                    continue
                # Dukung JPEG mentah (FF D8 ...) atau [8-byte timestamp ms] + JPEG
                if len(raw_bytes) > 10 and raw_bytes[0:2] != b"\xff\xd8" and raw_bytes[8:10] == b"\xff\xd8":
                    client_ts = int.from_bytes(raw_bytes[:8], "little")
                    raw_bytes = raw_bytes[8:]
                result = await asyncio.to_thread(_infer_jpeg_bytes, raw_bytes)
                result = locker.filter_telemetry(result)
                if client_ts is not None:
                    result["ts"] = client_ts
                await websocket.send_text(json.dumps(result, separators=(",", ":")))
                continue

            if text_data is not None:
                try:
                    payload = json.loads(text_data)
                except json.JSONDecodeError:
                    await websocket.send_text(json.dumps({"type": "error", "message": "invalid_json"}))
                    continue

                msg_type = payload.get("type", "")
                if msg_type == "ping":
                    await websocket.send_text(json.dumps({"type": "pong", "ts": payload.get("ts")}))
                elif msg_type == "set_mode":
                    mode = str(payload.get("mode", "PUSH-UP")).upper()
                    if mode in VALID_MODES:
                        with _pipeline_lock:
                            get_pipeline().active_mode = mode
                        await websocket.send_text(json.dumps({"type": "mode_updated", "active_mode": mode}))
                elif msg_type == "reset":
                    with _pipeline_lock:
                        get_pipeline().reset_all_reps()
                        _last_rep_recorded.clear()
                        _workout_history.clear()
                    await websocket.send_text(json.dumps({"type": "reset_done"}))
                elif msg_type == "lock_target":
                    nx = float(payload.get("x", 0.5))
                    ny = float(payload.get("y", 0.5))
                    locker.lock_at(nx, ny)
                    await websocket.send_text(json.dumps({"type": "target_locked", "x": nx, "y": ny}))
                elif msg_type == "unlock_target":
                    locker.unlock()
                    await websocket.send_text(json.dumps({"type": "target_unlocked"}))
                elif msg_type == "frame" and payload.get("jpeg_b64"):
                    b64_str = payload["jpeg_b64"]
                    if "," in b64_str:
                        b64_str = b64_str.split(",", 1)[1]
                    if len(b64_str) > MAX_FRAME_BYTES * 2:
                        await websocket.send_text(json.dumps({"type": "error", "message": "frame_too_large"}))
                        continue
                    jpg = base64.b64decode(b64_str)
                    if len(jpg) > MAX_FRAME_BYTES:
                        await websocket.send_text(json.dumps({"type": "error", "message": "frame_too_large"}))
                        continue
                    result = await asyncio.to_thread(_infer_jpeg_bytes, jpg)
                    result = locker.filter_telemetry(result)
                    if "ts" in payload:
                        result["ts"] = payload["ts"]
                    await websocket.send_text(json.dumps(result, separators=(",", ":")))
    except WebSocketDisconnect:
        pass
