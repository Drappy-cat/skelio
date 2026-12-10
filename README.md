# SKELIO — Real-Time Biomechanical Analysis

[![Python](https://img.shields.io/badge/Python-3.10%20%7C%203.11-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![YOLOv11-Pose](https://img.shields.io/badge/YOLOv11-Pose-00FFFF?style=flat-square&logo=ultralytics&logoColor=black)](https://github.com/ultralytics/ultralytics)
[![ONNX Runtime](https://img.shields.io/badge/ONNX_Runtime-CPU-005CED?style=flat-square&logo=onnx&logoColor=white)](https://onnxruntime.ai/)
[![React](https://img.shields.io/badge/React-19%20%2B%20Vite-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&logo=react&logoColor=black)](https://reactnative.dev/)
[![UNESA](https://img.shields.io/badge/UNESA-Informatika_2026-F59E0B?style=flat-square)](https://www.unesa.ac.id/)

**Sistem evaluasi postur olahraga dan penghitung repetisi real-time berbasis AI pose estimation tanpa marker fisik (markerless biomechanics).**
Mendukung **Push-up, Sit-up, dan Squat**, dengan umpan balik kedalaman gerakan, sudut sendi, dan kualitas repetisi.

*Proposal Penelitian & Tugas Besar Big Data — S1 Teknik Informatika, Universitas Negeri Surabaya (UNESA) 2026.*

---

## Daftar Isi

1. [Tim](#tim)
2. [Fitur](#fitur)
3. [Arsitektur](#arsitektur)
4. [Struktur Repositori](#struktur-repositori)
5. [Model AI & Hasil Pengujian](#model-ai--hasil-pengujian)
6. [Memulai](#memulai)
7. [Menjalankan Aplikasi](#menjalankan-aplikasi)
8. [Server API & Protokol WebSocket](#server-api--protokol-websocket)
9. [Aplikasi Android (React Native)](#aplikasi-android-react-native)
10. [Deploy ke Hugging Face Spaces](#deploy-ke-hugging-face-spaces)
11. [Konfigurasi (Environment Variables)](#konfigurasi-environment-variables)
12. [Training & Ekspor Model](#training--ekspor-model)
13. [Catatan Keamanan](#catatan-keamanan)
14. [Dokumentasi Tambahan](#dokumentasi-tambahan)
15. [Lisensi & Sitasi](#lisensi--sitasi)

---

## Tim

**Kelompok 11 Big Data — UNESA**

| Nama | NIM |
| :--- | :--- |
| Rizma Indra Pramudya | 25051204370 |
| Izora Elverda Narulita Putri | 25051204287 |
| Putera Al Khalidi | 25051204362 |
| Muhammad Abdullah Ro'in | 25051204270 |

Dosen pengampu: **Saifudin Yahya, S.Kom., M.T.I**

---

## Fitur

### Engine AI (`core/`)
- **Pose estimation satu tahap (YOLOv11-Pose)** untuk skema 17 keypoint COCO maupun 13 keypoint hasil training kalistenik.
- **Tracking multi-orang (ByteTrack)**, hingga 3 subjek sekaligus, dengan konfigurasi khusus di `core/bytetrack_live.yaml`.
- **One-Euro Filter** untuk meredam jitter keypoint tanpa menambah lag saat gerakan cepat.
- **Palm Center Tracker**: memperkirakan titik telapak tangan dari vektor siku–pergelangan.
- **Kinematika 2D + Finite State Machine**: sudut sendi dihitung dengan hukum kosinus; repetisi dihitung hanya jika ambang kedalaman tercapai, dengan pemisahan *clean rep* dan *bad rep*.
- **Mode latihan**: `PUSH-UP`, `SQUAT`, `SIT-UP`, dan `AUTO` (deteksi dari orientasi tubuh).

### Aplikasi Web (`src/`, Vite + React)
- Layar auth (login/register), beranda, analisis, riwayat, analitik, dan profil.
- **Target latihan kustom**: total repetisi, jumlah set, repetisi dan istirahat per set, menit target, nama plan; rekomendasi Push-up/Sit-up/Squat yang tetap bisa diedit.
- **Pelacak set & istirahat** saat analisis, serta kesimpulan akhir sesi (jauh dari target / mendekati / tercapai / melebihi target).
- **Foto profil**: ambil dari kamera atau unggah dari perangkat, lalu simpan.
- Dua bahasa (Indonesia / Inggris). Data pengguna, plan, dan sesi disimpan di `localStorage` browser.

### Aplikasi Android (`apps/mobile-rn/`)
- Kamera **VisionCamera**, frame dikirim ke server AI lewat WebSocket, overlay skeleton digambar di klien.
- Pengaturan alamat server di dalam aplikasi (LAN, USB `adb reverse`, atau `wss://` publik) dengan tes koneksi dan dukungan token.

---

## Arsitektur

```mermaid
flowchart LR
  subgraph Client
    WEB["Web UI<br/>React + Vite"]
    APK["Android App<br/>React Native + VisionCamera"]
  end

  subgraph Server["Server AI"]
    API["apps/api<br/>FastAPI + WebSocket :8000"]
    FLASK["apps/web<br/>Flask :5000<br/>UI + video feed"]
    CORE["core/biomechanical_pipeline.py<br/>YOLOv11-Pose, ByteTrack,<br/>One-Euro, FSM rep counter"]
  end

  APK -- "JPEG frame (ws/wss)" --> API
  API -- "telemetri JSON + keypoint ternormalisasi" --> APK
  WEB -- "HTTP /api/*" --> FLASK
  API --> CORE
  FLASK --> CORE
  HF["deploy/huggingface<br/>ONNX Runtime saja"] -. "varian ringan untuk cloud" .-> APK
```

Ada tiga jalur eksekusi:

| Jalur | Komponen | Dipakai untuk |
| :--- | :--- | :--- |
| **Split pipeline** | Android → `apps/api` (FastAPI, port 8000) | Inferensi di laptop/server, HP hanya mengirim frame dan menggambar skeleton |
| **Web all-in-one** | Browser → `apps/web` (Flask, port 5000) melayani `dist/` | Demo di laptop dengan webcam atau video unggahan |
| **OpenCV desktop** | `biomechanical_pipeline.py` | Evaluasi cepat memakai webcam atau video demo, tanpa UI web |

---

## Struktur Repositori

```
skelio/
├── apps/
│   ├── api/                  # FastAPI + WebSocket /ws/pose (server untuk Android)
│   ├── web/                  # Flask: melayani dist/, video feed, endpoint /api/*
│   └── mobile-rn/            # Aplikasi Android (React Native + VisionCamera)
├── core/                     # Engine & skrip eksperimen
│   ├── biomechanical_pipeline.py   # Pipeline utama (pose, tracking, filter, FSM)
│   ├── bytetrack_live.yaml         # Konfigurasi ByteTrack
│   ├── batch_training.py           # Training YOLOv11-Pose
│   ├── benchmark_evaluation.py     # Benchmark model
│   ├── export_onnx.py              # Ekspor .pt ke ONNX
│   ├── export_tensorrt.py          # Ekspor .pt ke TensorRT (GPU NVIDIA)
│   ├── generate_demo_videos.py     # Pembuat video demo
│   ├── generate_sempro_charts.py   # Grafik komparasi model
│   └── yolo11_biomechanics_benchmark.csv
├── src/                      # Frontend web (App.tsx, trainingPlan.ts, dll.)
├── deploy/huggingface/       # Paket server ONNX untuk Hugging Face Spaces
├── models/                   # Bobot model: .pt dan .onnx
├── yolo11n-pose/, yolo11s-pose/   # Hasil training (grafik, results.csv)
├── notebooks/                # EDA & pemetaan homografi
├── docs/                     # Naskah proposal, slide, panduan
├── assets_sempro/            # Grafik & video demo
├── dataset/                  # Dataset Roboflow (tidak ikut git)
├── biomechanical_pipeline.py # Entry point OpenCV desktop
├── run_skelio.bat            # Launcher terpadu (Windows)
├── index.html, vite.config.ts, package.json   # Konfigurasi frontend
└── requirements.txt
```

> `dist/`, `dataset/`, dan `*.apk` tidak dilacak git. `*.onnx` hanya dilacak untuk `models/` dan `deploy/huggingface/models/`.

---

## Model AI & Hasil Pengujian

Dataset: **Roboflow `exercise.v4-up-exercise`** (format YOLOv8, split train/valid/test). Backbone: **YOLOv11-Pose**.

### Akurasi hasil training
Diambil dari `results.csv` tiap run (epoch terbaik). `mAP50-95(P)` adalah metrik pose yang paling ketat.

| Model | Epoch | mAP50(P) | mAP50-95(P) | Ukuran `best.pt` |
| :--- | ---: | ---: | ---: | ---: |
| YOLOv11n-Pose | 203 | 0.9925 | 0.8274 | 22.97 MB |
| **YOLOv11s-Pose** | **500** | 0.9919 | **0.8420** | 20.02 MB |
| YOLOv11m-Pose | 100 | 0.9915 | 0.7176 | 42.27 MB |
| YOLOv11l-Pose | 100 | 0.9911 | 0.6821 | 52.95 MB |
| YOLOv11x-Pose | 100 | 0.9915 | 0.7290 | 118.27 MB |

Model small unggul pada akurasi ketat karena dilatih paling lama (500 epoch). Model besar hanya dilatih 100 epoch, jadi perbandingannya belum setara dari sisi durasi training.

### Kecepatan inferensi (diukur di laptop pengembang)
Satu frame 256×256 lewat `BiomechanicalPipeline`, rata-rata 15–25 frame setelah warm-up. Angka ini spesifik untuk mesin pengujian, bukan jaminan di perangkat lain.

| Model | CPU (Python 3.10) | GPU RTX 3050 Laptop |
| :--- | ---: | ---: |
| `best_calisthenics_nano.onnx` | **10.1 ms** | tidak diuji (ONNX CUDA EP gagal di environment ini) |
| `best_calisthenics_pose.onnx` (medium) | 18.5 ms | tidak diuji |
| YOLOv11n `.pt` | 19.1 ms | 15.4 ms |
| YOLOv11s `.pt` | 33.4 ms | 14.7 ms |
| YOLOv11m `.pt` | 71.2 ms | 15.8 ms |

Pilihan model:
- **CPU / server cloud:** `models/best_calisthenics_nano.onnx` (default). Paling cepat dan akurasinya tinggi.
- **GPU NVIDIA:** `.pt` YOLOv11s memberi akurasi tertinggi dengan latensi rendah.

File `core/yolo11_biomechanics_benchmark.csv` berisi hasil evaluasi lama dari skrip `benchmark_evaluation.py`. Angkanya berbeda dengan tabel di atas (misalnya mAP nano di CSV jauh lebih rendah), jadi gunakan `results.csv` tiap run sebagai acuan akurasi dan jalankan ulang benchmark jika perlu.

---

## Memulai

### Prasyarat
- **Windows 64-bit**, **Python 3.10 atau 3.11**, **Node.js ≥ 22** (untuk frontend; aplikasi Android juga mensyaratkan Node ≥ 22.11).
- Webcam (untuk mode webcam) atau file video.
- Opsional: GPU NVIDIA + PyTorch CUDA untuk inferensi `.pt` yang lebih cepat.

### Instalasi

```bash
git clone https://github.com/Drappy-cat/skelio.git
cd skelio

# Python
pip install -r requirements.txt
pip install flask fastapi uvicorn websockets

# Frontend web
npm install
```

> `requirements.txt` mencakup `ultralytics`, `opencv-python`, `numpy<2`, `torch`, dan pustaka analitik data. `flask`, `fastapi`, `uvicorn`, dan `websockets` dipasang terpisah. `onnxruntime` diperlukan untuk model `.onnx` (biasanya ikut terpasang bersama `ultralytics`).

---

## Menjalankan Aplikasi

Cara termudah adalah `run_skelio.bat` (klik ganda untuk menu, atau lewat argumen). Launcher mendeteksi interpreter Python yang sudah memiliki `cv2` dan `ultralytics`.

| Perintah | Mode | Alamat |
| :--- | :--- | :--- |
| `run_skelio.bat api` | Server API untuk Android (FastAPI + WebSocket) | `ws://<IP>:8000/ws/pose` |
| `run_skelio.bat web` | Web all-in-one (UI hasil build + AI) | `http://localhost:5000` |
| `run_skelio.bat fullstack` | Developer: Flask + Vite HMR | UI `http://localhost:5173`, backend `:5000` |
| `run_skelio.bat cam` | OpenCV desktop dengan webcam | jendela OpenCV |
| `run_skelio.bat demo 1` / `demo 2` | Video demo Push-up / Squat | jendela OpenCV |

### Manual (tanpa launcher)

```bash
# Server API untuk Android
py -3.10 -m uvicorn apps.api.main:app --host 0.0.0.0 --port 8000

# Web all-in-one (jalankan `npm run build` dulu agar dist/ ada)
py -3.10 apps/web/app.py

# Mode developer: dua terminal
py -3.10 apps/web/app.py --no-browser     # backend :5000
npm run dev                               # frontend :5173 (proxy /api dan /video_feed ke :5000)
```

### Kontrol keyboard (OpenCV desktop)
`1` Push-up · `2` Squat · `3` Sit-up · `A` Auto · `R` reset repetisi · `Q`/`Esc` keluar.

> Jika perintah `python` biasa tidak menemukan `cv2`, gunakan `py -3.10` atau `py -3.11` sesuai environment tempat dependensi terpasang.

---

## Server API & Protokol WebSocket

Server: `apps/api/main.py` (FastAPI, versi 4.1.0).

### Endpoint HTTP

| Method | Path | Fungsi |
| :--- | :--- | :--- |
| GET | `/api/health` | Status server, model aktif, device, imgsz, FPS (detail hanya jika terotorisasi) |
| GET | `/api/model/info`, `/api/model/download` | Informasi dan unduhan model |
| POST | `/api/set_mode` | Ubah mode latihan (`PUSH-UP`, `SQUAT`, `SIT-UP`, `AUTO`) |
| POST | `/api/reset_reps` | Reset hitungan repetisi |
| POST | `/api/session_start`, `/api/session_stop` | Mulai / hentikan sesi |
| GET | `/api/session_summary` | Ringkasan sesi: reps, clean/bad, kedalaman rata-rata, skor, kalori |

Jika `SKELIO_API_TOKEN` diset, semua endpoint kecuali `/api/health` mewajibkan header `Authorization: Bearer <token>`.

### WebSocket `/ws/pose`

Klien mengirim:
- **Biner**: frame JPEG mentah, atau 8 byte timestamp (uint64 little-endian) diikuti JPEG.
- **Teks JSON**: `{"type":"ping"}`, `{"type":"set_mode","mode":"PUSH-UP"}`, `{"type":"reset"}`, atau `{"type":"frame","jpeg_b64":"...","ts":...}`.

Server membalas JSON `type: "telemetry"` berisi `fps`, `ai_fps`, `infer_ms`, `active_mode`, ukuran frame, dan daftar `persons`. Tiap person memuat `track_id`, `rep_count`, `clean_reps`, `bad_reps`, `depth_pct`, `stage`, `status`, `primary_angle`, `posture_angle`, `keypoints` (x, y, confidence, sudah dinormalisasi 0–1), `edges`, dan `palms`.

Autentikasi WebSocket memakai header `Authorization` atau query `?token=`. Token salah menutup koneksi dengan kode **4401**.

---

## Aplikasi Android (React Native)

Lokasi: `apps/mobile-rn/` (React Native 0.88, VisionCamera 5, Nitro Image).

```bash
cd apps/mobile-rn
npm install
npm start            # Metro bundler
npm run android      # build & jalankan di perangkat/emulator
```

Alamat server diatur di dalam aplikasi (menu **Server IP**). Contoh:

| Skenario | Alamat |
| :--- | :--- |
| Laptop dan HP satu Wi-Fi | `ws://<IP laptop>:8000/ws/pose` |
| Kabel USB | `adb reverse tcp:8000 tcp:8000`, lalu `ws://127.0.0.1:8000/ws/pose` |
| Server publik / cloud | `wss://<host>/ws/pose` |

Aplikasi mengambil snapshot kamera, mengecilkannya ke lebar 256 px, mengompres JPEG (kualitas 50), lalu mengirim satu frame per giliran sambil menunggu balasan. FPS yang terlihat di layar bergantung pada kecepatan server **dan** latensi jaringan.

### Build rilis
Konfigurasi signing ada di `apps/mobile-rn/android/app/build.gradle`. Untuk APK rilis yang ditandatangani dengan keystore sendiri, set properti Gradle `SKELIO_STORE_FILE`, `SKELIO_STORE_PASSWORD`, `SKELIO_KEY_ALIAS`, dan `SKELIO_KEY_PASSWORD`. Tanpa keempatnya, build memakai debug keystore, dan APK semacam itu tidak layak dipublikasikan.

Dua profil Network Security Config tersedia: `network_security_config_lan.xml` (mengizinkan cleartext di jaringan lokal) dan `network_security_config_strict.xml` (hanya TLS).

---

## Deploy ke Hugging Face Spaces

Folder `deploy/huggingface/` berisi server ringan yang hanya memakai **ONNX Runtime** (tanpa PyTorch) untuk CPU:

```
deploy/huggingface/
├── app.py                 # Entry point Space
├── requirements.txt
├── README.md              # Panduan & konfigurasi Space
├── models/                # best_calisthenics_nano.onnx, yolo11n_pose_256.onnx
└── skelio_server/         # main.py, onnx_engine.py, tracker_fsm.py
```

Ringkasnya:
1. Buat Space baru dan unggah seluruh isi `deploy/huggingface/` (aktifkan Git LFS untuk `*.onnx` jika memakai git push).
2. Opsional: set secret `SKELIO_API_TOKEN` agar server tidak terbuka untuk umum.
3. Cek `https://<user>-<space>.hf.space/api/health`.
4. Di aplikasi Android, isi `wss://<user>-<space>.hf.space/ws/pose`.

Langkah lengkap dan variabel konfigurasi ada di [`deploy/huggingface/README.md`](deploy/huggingface/README.md). Di Space CPU gratis (2 vCPU), kecepatan akhir sangat dipengaruhi **latensi internet** selain waktu inferensi, jadi ukur langsung di Space sebelum menentukan target FPS.

---

## Konfigurasi (Environment Variables)

| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `SKELIO_API_PORT` | `8000` | Port yang ditampilkan di log server API |
| `SKELIO_API_TOKEN` | *(kosong)* | PIN/token. Kosong berarti server terbuka |
| `SKELIO_CORS_ORIGINS` | `*` | Origin CORS, dipisah koma |
| `SKELIO_MODEL_TIER` / `SKELIO_MODEL` | `nano` | Pilih `nano` atau `medium` untuk `resolve_pose_model` |
| `SKELIO_IMGSZ` | `256` (API) | Ukuran input inferensi. Untuk model ONNX statis, nilai otomatis disesuaikan dengan dimensi model |
| `SKELIO_MAX_FRAME_BYTES` | `524288` | Batas ukuran satu frame JPEG |
| `SKELIO_NO_BROWSER` | — | Set `1` agar server Flask tidak membuka browser |

Variabel Space Hugging Face (`SKELIO_ORT_THREADS`, `SKELIO_CONF`, dll.) dijelaskan di README folder `deploy/huggingface/`.

---

## Training & Ekspor Model

```bash
# Training YOLOv11-Pose (butuh dataset di dataset/exercise.v4-up-exercise.yolov8)
py -3.10 core/batch_training.py

# Benchmark model
py -3.10 core/benchmark_evaluation.py

# Ekspor ke ONNX (CPU / ONNX Runtime), imgsz statis 256
py -3.10 core/export_onnx.py

# Ekspor ke TensorRT FP16 (wajib GPU NVIDIA + TensorRT)
py -3.10 core/export_tensorrt.py
```

Catatan:
- Model ONNX diekspor dengan **input statis** (`dynamic=False`), sehingga `imgsz` harus sama dengan saat ekspor.
- Pada GPU, gunakan `.pt` atau engine TensorRT. ONNX Runtime CUDA membutuhkan cuDNN 9 dan CUDA 12 yang cocok; jika tidak ada, sesi GPU gagal dibuat.
- Notebook analisis data ada di `notebooks/` (`EDA.ipynb`, `keypoint_detection_homography_mapping.ipynb`).

---

## Catatan Keamanan

- **Server tanpa token bersifat terbuka.** Jika `SKELIO_API_TOKEN` tidak diset, siapa pun yang bisa menjangkau port server dapat mengirim frame. Pakai hanya di LAN tepercaya, atau set token.
- **Gunakan `wss://` untuk server publik.** `ws://` tidak terenkripsi, termasuk frame kamera.
- **State pipeline pada server lokal `apps/api` bersifat global** (hitungan repetisi, tracker, dan mode dipakai bersama). Beberapa pengguna pada satu server akan saling memengaruhi. Varian `deploy/huggingface` mengisolasi state per koneksi.
- **Jangan menyimpan keystore dan kata sandi signing di repositori.** Berikan lewat properti Gradle atau variabel lingkungan.
- Auth pada aplikasi web bersifat demo dan berjalan di `localStorage` browser, bukan sistem akun server.

---

## Dokumentasi Tambahan

| Berkas | Isi |
| :--- | :--- |
| `docs/KELOMPOK 11 BIG DATA .pdf` | Naskah proposal penelitian |
| `docs/PPT KELOMPOK 11 BIG DATA.pptx` | Slide presentasi seminar proposal |
| `docs/PANDUAN_PRESENTASI_SEMPRO.md` | Naskah pembicara dan panduan tanya jawab |
| `docs/PANDUAN_TUTORIAL_SKELIO.md` | Panduan penggunaan sistem |
| `docs/Rancangan Teknis_ Multi-Stage Biomechanical Pipeline YOLOv11-Pose Terintegrasi.pdf` | Rancangan teknis pipeline |
| `apps/web/README.md` | Detail fitur dashboard web |
| `deploy/huggingface/README.md` | Panduan deploy server ke Hugging Face |

---

## Lisensi & Sitasi

Belum ada berkas lisensi di repositori ini. Proyek dikembangkan untuk kebutuhan akademik Program Studi S1 Teknik Informatika, Universitas Negeri Surabaya (UNESA), tahun 2026. Tambahkan berkas `LICENSE` sebelum membagikannya secara publik.

Jika menggunakan karya ini sebagai rujukan:

> Kelompok 11 Big Data. *SKELIO: Sistem Evaluasi Postur Olahraga dan Penghitungan Repetisi Real-Time Berbasis AI Pose Estimation.* Universitas Negeri Surabaya, 2026.
