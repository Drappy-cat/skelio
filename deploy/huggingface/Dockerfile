# SKELIO Zero-PyTorch Docker Image untuk Hugging Face Spaces (CPU Basic: 2 vCPU, 16 GB RAM)
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    OMP_NUM_THREADS=2 \
    OPENBLAS_NUM_THREADS=2 \
    MKL_NUM_THREADS=2 \
    NUMEXPR_NUM_THREADS=2 \
    SKELIO_ORT_THREADS=2 \
    SKELIO_MAX_CONCURRENT_INFER=1 \
    SKELIO_MODEL_PATH=/app/models/best_calisthenics_nano.onnx \
    PORT=7860

# Dependensi minimal untuk OpenCV headless + ONNX Runtime OpenMP (tanpa libGL / X11)
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Wajib Hugging Face Spaces: jalankan container sebagai non-root UID 1000
RUN useradd -m -u 1000 user
WORKDIR /app

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY --chown=user:user app /app/app
COPY --chown=user:user models /app/models

USER user

EXPOSE 7860

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860} --workers 1 --ws-ping-interval 25 --ws-ping-timeout 25"]
