---
title: SKELIO Pose API
emoji: "🏋️"
colorFrom: red
colorTo: pink
sdk: gradio
sdk_version: "4.44.1"
app_file: app.py
pinned: false
---

# SKELIO Cloud Pose API (Hugging Face Spaces - Gradio SDK + ZeroGPU Free)

Server inferensi pose biomekanika real-time berbasis **ONNX Runtime murni (tanpa PyTorch di jalur WebSocket)** yang berjalan di atas **Gradio SDK (ZeroGPU Free)** dengan endpoint FastAPI + WebSocket `/ws/pose` di port `7860`.

## Fitur Utama Arsitektur
- **ONNX Runtime Direct**: streaming `/ws/pose` langsung memakai `onnxruntime`, `opencv-python-headless`, dan `numpy` tanpa antrean GPU.
- **Default Model Ringan**: `models/best_calisthenics_nano.onnx` (`256x256`, 13-keypoint calisthenics dengan perbaikan indeks kaki, `mAP50=0.9925`, `mAP50-95=0.8274`).
- **Thread-Locked**: `OMP_NUM_THREADS=2`, `SKELIO_ORT_THREADS=2`, `inter_op_num_threads=1` untuk mencegah *thread thrashing*.
- **Multi-User WebSocket Isolation**: 1 engine ONNX dibagikan read-only di RAM, sedangkan tracker, One-Euro Filter, hitungan repetisi, dan mode latihan terisolasi penuh per koneksi WebSocket.
- **Drop-Old-Frame + Sliding-Window Ack**: setiap WebSocket hanya memproses frame terbaru dan mengirim ack `{"type":"dropped","ts":...}` jika frame lama terlewat, cocok dengan *sliding-window pipelining* di APK Android untuk 15-20+ FPS mulus meski lewat internet.
- **TLS Otomatis (`wss://`)**: langsung kompatibel dengan APK SKELIO build `strict`.

## Cara Upload ke Hugging Face Spaces (Gradio SDK + ZeroGPU Free)
1. Buat Space baru dengan SDK **Gradio**, template **Blank**, Hardware **ZeroGPU (Free)**, dan Visibility **Public**.
2. Pastikan tidak ada `Dockerfile` di Space.
3. Unggah seluruh isi folder `deploy/huggingface/` ini ke Space (`README.md`, `app.py`, `requirements.txt`, folder `skelio_server/`, dan folder `models/`).
   - Pastikan file `models/best_calisthenics_nano.onnx` ikut terunggah (jika pakai Git push, aktifkan Git LFS: `git lfs track "*.onnx"`).
4. *(Opsional)* Tambahkan `SKELIO_API_TOKEN` di **Settings -> Variables and secrets -> New secret** jika ingin mengunci server dengan PIN/token.
5. Tunggu Space berstatus **Running**, lalu cek `https://<username>-<nama-space>.hf.space/api/health`.
6. Di aplikasi Android SKELIO:
   - Buka **Server IP** -> pilih preset **Aman (wss)** -> masukkan:
     `wss://<username>-<nama-space>.hf.space/ws/pose`
   - Tekan **Tes koneksi** -> **Simpan & Hubungkan**.

## Variabel Lingkungan Opsional (Space Variables / Secrets)
| Nama | Default | Keterangan |
|---|---|---|
| `SKELIO_API_TOKEN` | *(kosong)* | Opsional. PIN/token untuk mengunci `/ws/pose` (`4401`) dan HTTP (`401`). |
| `SKELIO_ORT_THREADS` | `2` | Jumlah thread ONNX Runtime (sesuaikan dengan vCPU Space). |
| `SKELIO_CONF` | `0.35` | Ambang confidence deteksi subjek. |
| `SKELIO_MAX_FRAME_BYTES` | `524288` | Batas ukuran maksimum 1 frame JPEG (`512 KB`). |
