---
title: SKELIO Pose API
emoji: "\U0001F3CB"
colorFrom: red
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
---

# SKELIO Cloud Pose API (Hugging Face Spaces - CPU Basic 2 vCPU)

Server inferensi pose biomekanika real-time berbasis **ONNX Runtime murni (tanpa PyTorch & tanpa Ultralytics)** yang dioptimalkan khusus untuk **Hugging Face Spaces CPU Basic (2 vCPU, 16 GB RAM)**.

## Fitur Utama Arsitektur
- **Zero-PyTorch Docker Image**: hanya memuat `fastapi`, `uvicorn`, `onnxruntime`, `opencv-python-headless`, dan `numpy` (~280 MB, cold-start cepat).
- **Default Model 2 vCPU**: `models/best_calisthenics_nano.onnx` (`256x256`, 13-keypoint calisthenics dengan perbaikan indeks kaki, `mAP50=0.9925`, `mAP50-95=0.8274`).
- **Thread-Locked 2 vCPU**: `OMP_NUM_THREADS=2`, `SKELIO_ORT_THREADS=2`, `inter_op_num_threads=1` untuk mencegah *thread thrashing* di container cloud.
- **Multi-User WebSocket Isolation**: 1 engine ONNX dibagikan read-only di RAM, sedangkan tracker, One-Euro Filter, hitungan repetisi, dan mode latihan terisolasi penuh per koneksi WebSocket.
- **Drop-Old-Frame + Sliding-Window Ack**: setiap WebSocket hanya memproses frame terbaru dan mengirim ack `{"type":"dropped","ts":...}` jika frame lama terlewat, sehingga cocok dengan *sliding-window pipelining* di APK Android untuk 15-20+ FPS mulus meski lewat internet.
- **TLS Otomatis (`wss://`)**: kompatibel langsung dengan APK SKELIO build `strict` tanpa perlu konfigurasi sertifikat manual.

## Variabel Lingkungan (Space Variables / Secrets)
| Nama | Default | Keterangan |
|---|---|---|
| `SKELIO_API_TOKEN` | *(kosong)* | Opsional. Isi PIN/token di **Space Secrets** untuk mengunci `/ws/pose` (kode `4401`) dan endpoint HTTP (`401`). |
| `SKELIO_ORT_THREADS` | `2` | Jumlah thread ONNX Runtime (sesuaikan dengan vCPU Space). |
| `SKELIO_MODEL_PATH` | `/app/models/best_calisthenics_nano.onnx` | Path model ONNX yang digunakan. |
| `SKELIO_CONF` | `0.35` | Ambang confidence deteksi subjek. |
| `SKELIO_MAX_FRAME_BYTES` | `524288` | Batas ukuran maksimum 1 frame JPEG (512 KB). |
| `SKELIO_CORS_ORIGINS` | `*` | Daftar origin CORS dipisahkan koma. |

## Cara Deploy ke Hugging Face Spaces
1. Buat Space baru di https://huggingface.co/new-space:
   - **Space SDK**: `Docker` (pilih template **Blank**)
   - **Space Hardware**: `CPU basic (2 vCPU, 16 GB RAM) - Free`
2. Unggah **seluruh isi folder `deploy/huggingface/`** ke repository Space (bisa lewat tombol *Upload files* di web HF, atau via Git / `huggingface-cli upload`).
   - Pastikan file `models/best_calisthenics_nano.onnx` ikut terunggah (gunakan Git LFS jika push via Git: `git lfs track "*.onnx"`).
3. *(Opsional)* Tambahkan `SKELIO_API_TOKEN` di **Settings -> Variables and secrets -> New secret**.
4. Tunggu status Space menjadi **Running**, lalu cek `https://<username>-<nama-space>.hf.space/api/health`.
5. Di aplikasi Android SKELIO:
   - Buka **Server IP** -> pilih preset **Aman (wss)** -> masukkan:
     `wss://<username>-<nama-space>.hf.space/ws/pose`
   - Tekan **Tes koneksi** -> **Simpan & Hubungkan**.

## Endpoint
- `GET /` : Status layanan (healthcheck Space).
- `GET /api/health` : Status kesehatan, info model, dan jumlah koneksi aktif.
- `WS /ws/pose` : Stream binary `[8-byte uint64 LE ts] + JPEG` atau JPEG mentah + perintah kontrol JSON (`set_mode`, `reset`, `ping`, `session_start`, `session_stop`, `session_summary`).
- `POST /api/set_mode`, `/api/reset_reps`, `/api/session_start`, `/api/session_stop`, `GET /api/session_summary` : Mendukung header opsional `X-Session-Id` dan `Authorization: Bearer <token>`.
