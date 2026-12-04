"""
Entrypoint Hugging Face Spaces (Gradio 4 + ZeroGPU Free Container + FastAPI WebSocket /ws/pose).
Mendaftarkan fungsi @spaces.GPU agar memenuhi syarat startup ZeroGPU gratis di HF Spaces,
sementara streaming WebSocket /ws/pose tetap berjalan di ONNX Runtime CPU tanpa antrean GPU.
"""

import os
import socket

# Wajib diset sebelum import numpy / onnxruntime agar thread terkunci ke 2 vCPU
os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")
os.environ.setdefault("NUMEXPR_NUM_THREADS", "2")
os.environ.setdefault("SKELIO_ORT_THREADS", "2")
os.environ.setdefault("SKELIO_MAX_CONCURRENT_INFER", "1")

try:
    import spaces  # Pre-installed di Hugging Face Spaces Gradio/ZeroGPU
except Exception:
    class _LocalSpacesShim:
        @staticmethod
        def GPU(fn=None, **_kwargs):
            if fn is None:
                return lambda f: f
            return fn

    spaces = _LocalSpacesShim()

import gradio as gr
import uvicorn

from skelio_server.main import app as fastapi_app, get_engine


def _status_summary() -> str:
    engine = get_engine()
    auth_mode = (
        "AKTIF (SKELIO_API_TOKEN diset)"
        if os.environ.get("SKELIO_API_TOKEN", "").strip()
        else "OFF (Publik)"
    )
    return (
        f"**Status:** Online (`onnxruntime-direct`, Zero-PyTorch)\n\n"
        f"**Model:** `{engine.model_name}` (`{engine.imgsz}x{engine.imgsz}`, `{engine.num_kpts}` keypoints)\n\n"
        f"**ORT Threads:** `{engine.num_threads}`\n\n"
        f"**Autentikasi:** `{auth_mode}`\n\n"
        f"**Endpoint WebSocket Android:** `/ws/pose` (gunakan `wss://<nama-space>.hf.space/ws/pose`)\n\n"
        f"**Endpoint Health Check:** `/api/health`"
    )


@spaces.GPU
def _zerogpu_health_probe() -> str:
    """Handler opsional untuk memenuhi syarat deteksi @spaces.GPU saat startup HF ZeroGPU."""
    return _status_summary()


with gr.Blocks(title="SKELIO Pose API") as demo:
    gr.Markdown(
        "# SKELIO Cloud Pose API\n"
        "Server biomekanika real-time berbasis **ONNX Runtime** untuk aplikasi Android **SKELIO**."
    )
    status_md = gr.Markdown(_status_summary)
    with gr.Row():
        refresh_btn = gr.Button("Refresh Status Server")
        gpu_probe_btn = gr.Button("Cek Status Runtime")
    refresh_btn.click(fn=_status_summary, outputs=status_md)
    gpu_probe_btn.click(fn=_zerogpu_health_probe, outputs=status_md)

# Mount Gradio di '/' agar healthcheck Gradio & @spaces.GPU terdaftar,
# sementara route FastAPI (/api/health, /ws/pose) tetap diprioritaskan.
app = gr.mount_gradio_app(fastapi_app, demo, path="/")


def _is_port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("0.0.0.0", port))
            return True
        except OSError:
            return False


def _pick_listen_port() -> int:
    env_port = os.environ.get("PORT")
    gradio_port = os.environ.get("GRADIO_SERVER_PORT")
    print(f"SKELIO HF Env Ports -> PORT={env_port} | GRADIO_SERVER_PORT={gradio_port}")

    candidates = [7860]
    for raw in (env_port, gradio_port, "7861", "7862", "8000"):
        if raw and str(raw).isdigit():
            p = int(raw)
            if p not in candidates:
                candidates.append(p)

    for p in candidates:
        if _is_port_free(p):
            return p
    return 7860


def _notify_zerogpu_startup() -> None:
    """Panggil handshake startup ZeroGPU secara eksplisit karena kita menjalankan Uvicorn langsung (bukan demo.launch())."""
    try:
        from spaces import zero as _spaces_zero

        if hasattr(_spaces_zero, "startup"):
            _spaces_zero.startup()
            print("SKELIO HF ZeroGPU startup report terkirim.", flush=True)
    except Exception as exc:
        print(f"SKELIO HF ZeroGPU startup hook dilewati (non-ZeroGPU/lokal): {exc!r}", flush=True)


if __name__ == "__main__":
    _notify_zerogpu_startup()
    listen_port = _pick_listen_port()
    print(f"SKELIO HF Space starting Uvicorn on 0.0.0.0:{listen_port} ...", flush=True)
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=listen_port,
        ws_ping_interval=25,
        ws_ping_timeout=25,
    )
