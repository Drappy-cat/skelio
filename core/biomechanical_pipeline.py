"""
SISTEM SKELIO: REAL-TIME BIOMECHANICAL ANALYSIS PIPELINE
Metode: YOLOv11-Pose + ByteTrack + One-Euro Filter + Kinematic Angular Geometry + FSM Rep Counter
Mendukung Gerakan: Push-Up, Squat, dan Sit-Up (Multi-Person Maks. 3 Orang)
Proposal Penelitian: Teknik Informatika UNESA 2026 (Kelompok 11 Big Data)
"""

import os
import sys
import time
import math
from collections import deque
import cv2
import numpy as np
import torch
import threading
from ultralytics import YOLO


def resolve_pose_model(root_dir: str, tier: str = None, prefer_gpu_pt: bool = True) -> str:
    """
    Memilih model pose optimal berdasarkan perangkat (CPU vs CUDA) dan tier.
    Default CPU: tier 'nano' -> models/best_calisthenics_nano.onnx (tercepat & 0 ID switch).
    Set env SKELIO_MODEL_TIER=medium untuk models/best_calisthenics_pose.onnx.
    """
    resolved_tier = (
        tier
        or os.environ.get("SKELIO_MODEL_TIER")
        or os.environ.get("SKELIO_MODEL")
        or "nano"
    ).strip().lower()

    models_dir = os.path.join(root_dir, "models")
    nano_onnx = os.path.join(models_dir, "best_calisthenics_nano.onnx")
    medium_onnx = os.path.join(models_dir, "best_calisthenics_pose.onnx")
    medium_pt = os.path.join(models_dir, "best_calisthenics_pose.pt")
    trained_medium_pt = os.path.join(models_dir, "trained_weights", "yolo11m-pose", "weights", "best.pt")
    coco_nano_pt = os.path.join(root_dir, "yolo11n-pose.pt")

    if torch.cuda.is_available() and prefer_gpu_pt and resolved_tier != "nano":
        candidates = [medium_pt, medium_onnx, nano_onnx, trained_medium_pt, coco_nano_pt]
    elif resolved_tier == "medium":
        candidates = [medium_onnx, nano_onnx, medium_pt, trained_medium_pt, coco_nano_pt]
    else:
        candidates = [nano_onnx, medium_onnx, coco_nano_pt, medium_pt, trained_medium_pt]

    return next((p for p in candidates if os.path.exists(p)), coco_nano_pt)


def detect_onnx_static_imgsz(onnx_path: str):
    """Membaca dimensi input statis HxW dari model ONNX (mis. 256) agar tidak crash INVALID_ARGUMENT."""
    try:
        import onnxruntime as ort
        so = ort.SessionOptions()
        so.intra_op_num_threads = 1
        so.inter_op_num_threads = 1
        sess = ort.InferenceSession(onnx_path, sess_options=so, providers=["CPUExecutionProvider"])
        shape = sess.get_inputs()[0].shape
        if len(shape) == 4 and isinstance(shape[2], int) and isinstance(shape[3], int):
            if shape[2] > 0 and shape[2] == shape[3]:
                return int(shape[2])
    except Exception:
        pass
    return None


# ==============================================================================
# 1. ONE-EURO FILTER (ADAPTIVE VIBRATION & JITTER SMOOTHER)
# ==============================================================================
class OneEuroFilter:
    """
    Industry-Standard One-Euro Filter (Digunakan pada MediaPipe, ARKit, OpenPose).
    Meredam jitter statis dan lag pergerakan cepat secara dinamis.
    """
    def __init__(self, min_cutoff=0.8, beta=0.005, d_cutoff=1.0):
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.x_prev = None
        self.dx_prev = None
        self.t_prev = None

    def _smoothing_factor(self, t_e, cutoff):
        r = 2 * math.pi * cutoff * t_e
        return r / (r + 1.0)

    def _exponential_smoothing(self, a, x, x_prev):
        return a * x + (1.0 - a) * x_prev

    def filter(self, x, timestamp=None):
        if timestamp is None:
            timestamp = time.time()

        if self.x_prev is None or self.x_prev.shape != x.shape:
            self.t_prev = timestamp
            self.x_prev = x.copy()
            self.dx_prev = np.zeros_like(x)
            return x.copy()

        t_e = max(1e-5, timestamp - self.t_prev)
        self.t_prev = timestamp

        a_d = self._smoothing_factor(t_e, self.d_cutoff)
        dx = (x - self.x_prev) / t_e
        dx_hat = self._exponential_smoothing(a_d, dx, self.dx_prev)
        self.dx_prev = dx_hat

        cutoff = self.min_cutoff + self.beta * np.abs(dx_hat)
        a = self._smoothing_factor(t_e, cutoff)
        x_hat = self._exponential_smoothing(a, x, self.x_prev)
        self.x_prev = x_hat
        return x_hat

    def reset(self):
        self.x_prev = None
        self.dx_prev = None
        self.t_prev = None


# ==============================================================================
# 2. PALM CENTER TRACKER (ESTIMASI TITIK TELAPAK TANGAN DARI VEKTOR LENGAN)
# ==============================================================================
class PalmCenterTracker:
    """
    Tracker Pusat Telapak Tangan (Palm Center).
    Menghitung pusat telapak dari vektor perpanjangan siku ke pergelangan tangan (35%).
    """
    def __init__(self):
        self.smoothers = {
            "Left": OneEuroFilter(min_cutoff=0.7, beta=0.01),
            "Right": OneEuroFilter(min_cutoff=0.7, beta=0.01)
        }

    def extract_hands(self, frame, body_keypoints, confidences):
        if body_keypoints is None or confidences is None:
            for s in self.smoothers.values():
                s.reset()
            return []

        detected = []
        wrist_indices = [
            (9, "Left", 7),
            (10, "Right", 8)
        ] if len(body_keypoints) == 17 else [
            (4, "Left", 3),
            (6, "Right", 5)
        ]

        active = set()
        for w_idx, label, e_idx in wrist_indices:
            if w_idx < len(body_keypoints) and confidences[w_idx] >= 0.35:
                active.add(label)
                wx, wy = body_keypoints[w_idx]

                if e_idx < len(body_keypoints) and confidences[e_idx] >= 0.35:
                    ex, ey = body_keypoints[e_idx]
                    dx, dy = float(wx - ex), float(wy - ey)
                    length = max(1e-5, math.hypot(dx, dy))
                    palm_x = float(wx) + (dx / length) * (length * 0.35)
                    palm_y = float(wy) + (dy / length) * (length * 0.35)
                else:
                    palm_x, palm_y = float(wx), float(wy) - 35.0

                palm_pt = np.array([[palm_x, palm_y]], dtype=np.float32)
                if label in self.smoothers:
                    palm_pt = self.smoothers[label].filter(palm_pt)

                px, py = float(palm_pt[0, 0]), float(palm_pt[0, 1])
                detected.append({
                    'label': label,
                    'wrist': np.array([float(wx), float(wy)]),
                    'palm_center': np.array([px, py]),
                    'score': confidences[w_idx]
                })

        for key in self.smoothers:
            if key not in active:
                self.smoothers[key].reset()

        return detected


# ==============================================================================
# 3. THREADED WEBCAM READER (LOW LATENCY 0ms QUEUE FLUSHING)
# ==============================================================================
class ThreadedWebcam:
    def __init__(self, src=0, width=640, height=480, fps=30):
        self.src = src
        if isinstance(src, int) and sys.platform == "win32":
            self.cap = cv2.VideoCapture(src, cv2.CAP_DSHOW)
            if not self.cap.isOpened():
                self.cap.release()
                self.cap = cv2.VideoCapture(src)
        else:
            self.cap = cv2.VideoCapture(src)

        self.frame_id = 0
        if self.cap.isOpened():
            self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            if isinstance(src, int):
                self.cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*'MJPG'))
                self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
                self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
                self.cap.set(cv2.CAP_PROP_FPS, fps)
            self.grabbed, self.frame = self.cap.read()
            if self.grabbed and self.frame is not None:
                self.frame_id = 1
        else:
            self.grabbed, self.frame = False, None

        self.stopped = False
        self.lock = threading.Lock()
        self._cond = threading.Condition(self.lock)

    def start(self):
        if self.cap.isOpened():
            t = threading.Thread(target=self.update, daemon=True)
            t.start()
        return self

    def update(self):
        while not self.stopped:
            if not self.cap.isOpened():
                break
            grabbed = self.cap.grab()
            if not grabbed:
                time.sleep(0.005)
                continue
            ret, frame = self.cap.retrieve()
            if ret and frame is not None:
                with self._cond:
                    self.grabbed = ret
                    self.frame = frame
                    self.frame_id += 1
                    self._cond.notify_all()
            else:
                time.sleep(0.002)

    def read(self):
        with self.lock:
            return self.grabbed, (self.frame.copy() if self.frame is not None else None)

    def read_latest(self, last_frame_id=0, timeout=0.1):
        """Menunggu frame baru dari kamera agar pipeline tidak mengulang inferensi pada frame duplikat."""
        with self._cond:
            if self.frame_id == last_frame_id and not self.stopped:
                self._cond.wait(timeout=timeout)
            if self.frame is None or self.frame_id == last_frame_id:
                return False, None, last_frame_id
            return self.grabbed, self.frame.copy(), self.frame_id

    def isOpened(self):
        return self.cap is not None and self.cap.isOpened() and not self.stopped

    def release(self):
        self.stopped = True
        with self._cond:
            self._cond.notify_all()
        if self.cap is not None:
            self.cap.release()


# ==============================================================================
# 4. PERSON STATE (MULTI-PERSON TRACKING & FINITE STATE MACHINE)
# ==============================================================================
_PERSON_COLORS = [
    (0, 230, 255),    # Person 1 - Kuning Cyan
    (80, 255, 80),    # Person 2 - Hijau Neon
    (0, 140, 255),    # Person 3 - Orange
]

class PersonState:
    def __init__(self):
        self.smoother          = OneEuroFilter(min_cutoff=0.8, beta=0.005)
        self.hand_tracker      = PalmCenterTracker()
        self.rep_count         = 0
        self.clean_reps        = 0
        self.current_rep_fault = False
        self._fault_streak     = 0
        self.stage             = "UP"
        self._depth_buffer     = []
        self.depth_pct         = 0.0
        self.last_seen         = time.time()
        self.exercise_mode     = "PUSH-UP"
        self.status            = "POSISIKAN TUBUH TERLIHAT"
        self.primary_angle     = 0.0
        self.posture_angle     = 0.0


# ==============================================================================
# 5. CORE BIOMECHANICAL PIPELINE (SISTEM SKELIO)
# ==============================================================================
class BiomechanicalPipeline:
    def __init__(self, pose_model_path=None, tracker_yaml=None, imgsz=None):
        self.device = 0 if torch.cuda.is_available() else 'cpu'

        base_dir = os.path.dirname(os.path.abspath(__file__))
        root_dir = os.path.dirname(base_dir) if os.path.basename(base_dir) == 'core' else base_dir

        if pose_model_path and os.path.exists(pose_model_path):
            target_model = pose_model_path
        else:
            target_model = resolve_pose_model(root_dir)

        self.model_path = target_model
        self.model_name = os.path.basename(target_model)

        default_imgsz = 480 if self.device != 'cpu' else 256
        env_imgsz = os.environ.get("SKELIO_IMGSZ")
        requested_imgsz = imgsz if imgsz is not None else (int(env_imgsz) if env_imgsz else default_imgsz)

        if target_model.lower().endswith(".onnx"):
            static_sz = detect_onnx_static_imgsz(target_model)
            if static_sz is not None and static_sz != requested_imgsz:
                print(
                    f"ℹ️ SKELIO: Menyesuaikan imgsz {requested_imgsz} -> {static_sz} "
                    f"sesuai dimensi statis ONNX ({self.model_name})"
                )
                requested_imgsz = static_sz

        self.imgsz = int(requested_imgsz)

        print(f"📦 SKELIO: Memuat Model Pose dari: {target_model} (Device: {self.device}, imgsz={self.imgsz})")
        self.detector = YOLO(target_model, task='pose')

        default_yaml = os.path.join(base_dir, "bytetrack_live.yaml")
        if not os.path.exists(default_yaml):
            default_yaml = os.path.join(root_dir, "core", "bytetrack_live.yaml")
        self._tracker_yaml_path = tracker_yaml if (tracker_yaml and os.path.exists(tracker_yaml)) else default_yaml

        self.persons        = {}
        self.MAX_PERSONS    = 3
        self.PERSON_TIMEOUT = 5.0

        # Mode Latihan Aktif Global: 'PUSH-UP', 'SQUAT', 'SIT-UP', 'AUTO'
        self.active_mode = "PUSH-UP"

        self.prev_time      = time.perf_counter()
        self.fps            = 0.0
        self.ai_fps         = 0.0
        self.last_infer_ms  = 0.0
        self._fps_buffer    = deque(maxlen=20)
        self._proc_ms_buf   = deque(maxlen=20)

    def _update_fps_metrics(self, proc_ms: float):
        """Memperbarui moving-average FPS stream (window 20 frame) dan kapasitas AI FPS."""
        now = time.perf_counter()
        self._fps_buffer.append(now)
        if len(self._fps_buffer) >= 2:
            elapsed = self._fps_buffer[-1] - self._fps_buffer[0]
            if elapsed > 1e-5:
                self.fps = (len(self._fps_buffer) - 1) / elapsed
        else:
            dt = max(1e-5, now - self.prev_time)
            self.fps = 1.0 / dt
        self.prev_time = now

        self.last_infer_ms = float(proc_ms)
        self._proc_ms_buf.append(self.last_infer_ms)
        avg_ms = sum(self._proc_ms_buf) / len(self._proc_ms_buf)
        if avg_ms > 1e-3:
            self.ai_fps = 1000.0 / avg_ms

    def calculate_angle(self, A, B, C):
        """Hukum Kosinus untuk menghitung sudut 2D pada sendi B."""
        a = math.dist(B, C)
        c = math.dist(A, B)
        b = math.dist(A, C)
        if a == 0 or c == 0:
            return 0.0
        cos_val = (a**2 + c**2 - b**2) / (2 * a * c)
        return math.degrees(math.acos(np.clip(cos_val, -1.0, 1.0)))

    def draw_angle_arc(self, frame, A, B, C, color=(0, 255, 255), radius=28):
        """Menggambar visualisasi busur sudut dengan ROI-only blending (tanpa copy full-frame)."""
        try:
            angA = math.degrees(math.atan2(A[1] - B[1], A[0] - B[0]))
            angC = math.degrees(math.atan2(C[1] - B[1], C[0] - B[0]))
            start_ang, end_ang = min(angA, angC), max(angA, angC)
            if end_ang - start_ang > 180:
                start_ang, end_ang = end_ang, start_ang + 360

            h, w = frame.shape[:2]
            cx, cy = int(B[0]), int(B[1])
            pad = radius + 3
            x1, y1 = max(0, cx - pad), max(0, cy - pad)
            x2, y2 = min(w, cx + pad), min(h, cy + pad)
            if x2 <= x1 or y2 <= y1:
                return

            roi = frame[y1:y2, x1:x2]
            overlay = roi.copy()
            local_center = (cx - x1, cy - y1)
            cv2.ellipse(overlay, local_center, (radius, radius), 0, start_ang, end_ang, color, -1)
            cv2.addWeighted(overlay, 0.40, roi, 0.60, 0, roi)
            cv2.ellipse(roi, local_center, (radius, radius), 0, start_ang, end_ang, color, 2, cv2.LINE_AA)
        except Exception:
            pass

    def detect_exercise_auto(self, keypoints, confidences):
        """Mendeteksi jenis gerakan secara otomatis berdasarkan orientasi tubuh."""
        if len(keypoints) == 17:
            sh, hip, kne = 5, 11, 13
        else:
            sh, hip, kne = 1, 7, 9
            
        if confidences[sh] > 0.4 and confidences[hip] > 0.4:
            dx = abs(keypoints[sh][0] - keypoints[hip][0])
            dy = abs(keypoints[sh][1] - keypoints[hip][1])
            if dy > dx * 1.3:
                return "SQUAT"
            else:
                if keypoints[sh][1] > keypoints[kne][1] - 30:
                    return "SIT-UP"
                return "PUSH-UP"
        return "PUSH-UP"

    def stage1_extract_and_smooth(self, frame):
        try:
            results = self.detector.track(
                frame,
                device=self.device,
                imgsz=self.imgsz,
                conf=0.35,
                persist=True,
                verbose=False,
                tracker=self._tracker_yaml_path
            )
        except Exception:
            results = self.detector.predict(
                frame,
                device=self.device,
                imgsz=self.imgsz,
                conf=0.35,
                verbose=False
            )

        if not results or len(results[0].keypoints) == 0:
            return []

        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return []

        confs = boxes.conf.cpu().numpy()
        tids = boxes.id.int().cpu().numpy() if boxes.id is not None else np.arange(len(confs), dtype=int)
        order = np.argsort(confs)[::-1][:self.MAX_PERSONS]

        now = time.time()
        detected = []

        for rank, idx in enumerate(order):
            tid = int(tids[idx])
            kpt_data = results[0].keypoints[idx]
            if kpt_data.xy is None or kpt_data.xy.shape[1] == 0:
                continue

            keypoints = kpt_data.xy[0].cpu().numpy()
            confidences = (kpt_data.conf[0].cpu().numpy() if kpt_data.conf is not None else np.ones(len(keypoints)))

            if tid not in self.persons:
                self.persons[tid] = PersonState()

            pstate = self.persons[tid]
            pstate.last_seen = now
            smoothed = pstate.smoother.filter(keypoints)

            detected.append({
                'track_id': tid,
                'rank': rank,
                'keypoints': smoothed,
                'confidences': confidences,
            })

        stale = [t for t, ps in self.persons.items() if (now - ps.last_seen) > self.PERSON_TIMEOUT]
        for t in stale:
            del self.persons[t]

        return detected

    def _skeleton_config(self, num_kpts):
        """Mengembalikan daftar limb skeleton dan indeks sendi utama untuk format 17 atau 13 keypoint."""
        if num_kpts == 17:
            limbs = [
                (0, 1), (0, 2), (1, 3), (2, 4),
                (5, 6), (5, 7), (7, 9), (6, 8), (8, 10),
                (5, 11), (6, 12), (11, 12),
                (11, 13), (13, 15), (12, 14), (14, 16)
            ]
            indices = (5, 7, 9, 11, 13, 15, 6, 8, 10, 12, 14, 16)
        else:
            # Roboflow 13-kpt schema:
            # 0:Head, 1:L_Sh, 2:R_Sh, 3:L_Elb, 4:L_Wri, 5:R_Elb, 6:R_Wri,
            # 7:L_Hip, 8:R_Hip, 9:L_Kne, 10:L_Ank, 11:R_Kne, 12:R_Ank
            limbs = [
                (0, 1), (0, 2), (1, 2), (1, 3), (3, 4), (2, 5), (5, 6),
                (1, 7), (2, 8), (7, 8), (7, 9), (9, 10), (8, 11), (11, 12)
            ]
            indices = (1, 3, 4, 7, 9, 10, 2, 5, 6, 8, 11, 12)
        return limbs, indices

    def stage3_visualize_and_evaluate(self, keypoints, confidences, hands_data, frame, pstate, person_rank, draw=True, draw_hud=True):
        p_color = _PERSON_COLORS[min(person_rank, len(_PERSON_COLORS) - 1)]
        h, w = frame.shape[:2]

        skeleton_limbs, (
            k_sh_l, k_elb_l, k_wri_l, k_hip_l, k_kne_l, k_ank_l,
            k_sh_r, k_elb_r, k_wri_r, k_hip_r, k_kne_r, k_ank_r
        ) = self._skeleton_config(len(keypoints))

        def is_valid_pt(idx):
            if idx >= len(keypoints) or confidences[idx] < 0.35:
                return False
            x, y = keypoints[idx]
            return 2 <= x < (w - 2) and 2 <= y < (h - 2)

        valid_indices = [i for i in range(len(keypoints)) if is_valid_pt(i)]
        if draw:
            # 1. Bounding Box
            if len(valid_indices) >= 4:
                pts = keypoints[valid_indices]
                bx_min, by_min = max(0, int(np.min(pts[:, 0])) - 15), max(0, int(np.min(pts[:, 1])) - 20)
                bx_max, by_max = min(w - 1, int(np.max(pts[:, 0])) + 15), min(h - 1, int(np.max(pts[:, 1])) + 15)
                cv2.rectangle(frame, (bx_min, by_min), (bx_max, by_max), (0, 255, 255), 2, cv2.LINE_AA)
                cv2.putText(frame, f"SKELETON {person_rank + 1}", (bx_min + 5, by_min - 8),
                            cv2.FONT_HERSHEY_DUPLEX, 0.45, p_color, 1, cv2.LINE_AA)

            # 2. Limbs & Keypoints
            for p1, p2 in skeleton_limbs:
                if is_valid_pt(p1) and is_valid_pt(p2):
                    pt1 = (int(keypoints[p1][0]), int(keypoints[p1][1]))
                    pt2 = (int(keypoints[p2][0]), int(keypoints[p2][1]))
                    cv2.line(frame, pt1, pt2, p_color, 2, cv2.LINE_AA)

            for i in valid_indices:
                x, y = int(keypoints[i][0]), int(keypoints[i][1])
                cv2.circle(frame, (x, y), 5, p_color, -1, cv2.LINE_AA)
                cv2.circle(frame, (x, y), 6, (0, 0, 0), 1, cv2.LINE_AA)

            # 3. Palm Center
            for hand in hands_data:
                wx, wy = int(hand['wrist'][0]), int(hand['wrist'][1])
                px, py = int(hand['palm_center'][0]), int(hand['palm_center'][1])
                cv2.line(frame, (wx, wy), (px, py), (255, 255, 0), 2, cv2.LINE_AA)
                cv2.circle(frame, (px, py), 7, (0, 255, 0), -1, cv2.LINE_AA)

        # Mode Gerakan
        curr_mode = self.active_mode
        if curr_mode == "AUTO":
            curr_mode = self.detect_exercise_auto(keypoints, confidences)
        pstate.exercise_mode = curr_mode

        status = "POSISIKAN TUBUH TERLIHAT"
        stat_color = (0, 255, 255)
        primary_angle = 0.0
        posture_angle = 0.0

        # PUSH-UP
        if curr_mode == "PUSH-UP":
            elbow_angles = []
            if is_valid_pt(k_sh_l) and is_valid_pt(k_elb_l) and is_valid_pt(k_wri_l):
                ang_l = self.calculate_angle(keypoints[k_sh_l], keypoints[k_elb_l], keypoints[k_wri_l])
                elbow_angles.append(ang_l)
                if draw:
                    self.draw_angle_arc(frame, keypoints[k_sh_l], keypoints[k_elb_l], keypoints[k_wri_l], (255, 0, 255))
            if is_valid_pt(k_sh_r) and is_valid_pt(k_elb_r) and is_valid_pt(k_wri_r):
                ang_r = self.calculate_angle(keypoints[k_sh_r], keypoints[k_elb_r], keypoints[k_wri_r])
                elbow_angles.append(ang_r)
                if draw:
                    self.draw_angle_arc(frame, keypoints[k_sh_r], keypoints[k_elb_r], keypoints[k_wri_r], (200, 0, 255))

            if elbow_angles:
                primary_angle = sum(elbow_angles) / len(elbow_angles)
                # Koreksi Depth Bar: Turun mendekati 85° = 100% kedalaman tercapai
                pstate.depth_pct = max(0.0, min(100.0, (160.0 - primary_angle) / (160.0 - 85.0) * 100.0))

                if primary_angle < 90 and pstate.stage == "UP":
                    pstate.stage = "DOWN"
                if primary_angle > 150 and pstate.stage == "DOWN":
                    pstate.stage = "UP"
                    pstate.rep_count += 1
                    if not pstate.current_rep_fault:
                        pstate.clean_reps += 1
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0
                elif pstate.stage == "UP" and primary_angle >= 150:
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0

            # Cek garis postur dari sisi kiri atau fallback ke sisi kanan bila sisi kiri teroklusi
            posture_tri = None
            if is_valid_pt(k_sh_l) and is_valid_pt(k_hip_l):
                ref_leg_l = k_ank_l if is_valid_pt(k_ank_l) else (k_kne_l if is_valid_pt(k_kne_l) else None)
                if ref_leg_l is not None:
                    posture_tri = (k_sh_l, k_hip_l, ref_leg_l)
            if posture_tri is None and is_valid_pt(k_sh_r) and is_valid_pt(k_hip_r):
                ref_leg_r = k_ank_r if is_valid_pt(k_ank_r) else (k_kne_r if is_valid_pt(k_kne_r) else None)
                if ref_leg_r is not None:
                    posture_tri = (k_sh_r, k_hip_r, ref_leg_r)

            if posture_tri is not None:
                p_sh, p_hip, p_leg = posture_tri
                posture_angle = self.calculate_angle(keypoints[p_sh], keypoints[p_hip], keypoints[p_leg])
                if draw:
                    self.draw_angle_arc(frame, keypoints[p_sh], keypoints[p_hip], keypoints[p_leg], (0, 255, 255))
                in_active_rep = (pstate.stage == "DOWN") or (0.0 < primary_angle < 135.0)
                if posture_angle > 160:
                    status = "POSTUR SEMPURNA"
                    stat_color = (0, 255, 0)
                    pstate._fault_streak = 0
                elif posture_angle > 148:
                    status = "POSTUR BAIK"
                    stat_color = (0, 255, 255)
                    pstate._fault_streak = 0
                else:
                    status = "PINGGUL TERLALU TURUN!"
                    stat_color = (0, 0, 255)
                    if in_active_rep:
                        pstate._fault_streak += 1
                        if pstate._fault_streak >= 4:
                            pstate.current_rep_fault = True

        # SQUAT
        elif curr_mode == "SQUAT":
            knee_angles = []
            if is_valid_pt(k_hip_l) and is_valid_pt(k_kne_l) and is_valid_pt(k_ank_l):
                ang_k_l = self.calculate_angle(keypoints[k_hip_l], keypoints[k_kne_l], keypoints[k_ank_l])
                knee_angles.append(ang_k_l)
                if draw:
                    self.draw_angle_arc(frame, keypoints[k_hip_l], keypoints[k_kne_l], keypoints[k_ank_l], (255, 0, 255))
            if is_valid_pt(k_hip_r) and is_valid_pt(k_kne_r) and is_valid_pt(k_ank_r):
                ang_k_r = self.calculate_angle(keypoints[k_hip_r], keypoints[k_kne_r], keypoints[k_ank_r])
                knee_angles.append(ang_k_r)
                if draw:
                    self.draw_angle_arc(frame, keypoints[k_hip_r], keypoints[k_kne_r], keypoints[k_ank_r], (200, 0, 255))

            if knee_angles:
                primary_angle = sum(knee_angles) / len(knee_angles)
                # Koreksi Depth Bar: Turun mendekati 95° = 100% kedalaman tercapai
                pstate.depth_pct = max(0.0, min(100.0, (165.0 - primary_angle) / (165.0 - 95.0) * 100.0))

                if primary_angle < 100 and pstate.stage == "UP":
                    pstate.stage = "DOWN"
                if primary_angle > 155 and pstate.stage == "DOWN":
                    pstate.stage = "UP"
                    pstate.rep_count += 1
                    if not pstate.current_rep_fault:
                        pstate.clean_reps += 1
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0
                elif pstate.stage == "UP" and primary_angle >= 155:
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0

            squat_tri = None
            if is_valid_pt(k_sh_l) and is_valid_pt(k_hip_l) and is_valid_pt(k_kne_l):
                squat_tri = (k_sh_l, k_hip_l, k_kne_l)
            elif is_valid_pt(k_sh_r) and is_valid_pt(k_hip_r) and is_valid_pt(k_kne_r):
                squat_tri = (k_sh_r, k_hip_r, k_kne_r)

            if squat_tri is not None:
                s_sh, s_hip, s_kne = squat_tri
                posture_angle = self.calculate_angle(keypoints[s_sh], keypoints[s_hip], keypoints[s_kne])
                in_active_rep = (pstate.stage == "DOWN") or (0.0 < primary_angle < 140.0)
                if posture_angle > 65:
                    status = "SQUAT BAGUS (DADA TEGAK)"
                    stat_color = (0, 255, 0)
                    pstate._fault_streak = 0
                else:
                    status = "BUNGKUK! TEGAKKAN DADA"
                    stat_color = (0, 0, 255)
                    if in_active_rep:
                        pstate._fault_streak += 1
                        if pstate._fault_streak >= 4:
                            pstate.current_rep_fault = True

        # SIT-UP
        elif curr_mode == "SIT-UP":
            situp_angles = []
            if is_valid_pt(k_sh_l) and is_valid_pt(k_hip_l) and is_valid_pt(k_kne_l):
                ang_s_l = self.calculate_angle(keypoints[k_sh_l], keypoints[k_hip_l], keypoints[k_kne_l])
                situp_angles.append(ang_s_l)
                if draw:
                    self.draw_angle_arc(frame, keypoints[k_sh_l], keypoints[k_hip_l], keypoints[k_kne_l], (255, 0, 255))
            if is_valid_pt(k_sh_r) and is_valid_pt(k_hip_r) and is_valid_pt(k_kne_r):
                ang_s_r = self.calculate_angle(keypoints[k_sh_r], keypoints[k_hip_r], keypoints[k_kne_r])
                situp_angles.append(ang_s_r)
                if draw:
                    self.draw_angle_arc(frame, keypoints[k_sh_r], keypoints[k_hip_r], keypoints[k_kne_r], (200, 0, 255))

            if situp_angles:
                primary_angle = sum(situp_angles) / len(situp_angles)
                pstate.depth_pct = max(0.0, min(100.0, (130.0 - primary_angle) / 75.0 * 100.0))

                if primary_angle < 65 and pstate.stage == "DOWN":
                    pstate.stage = "UP"
                    pstate.rep_count += 1
                    pstate.clean_reps += 1
                if primary_angle > 125 and pstate.stage == "UP":
                    pstate.stage = "DOWN"

                if pstate.stage == "UP":
                    status = "KONTRAKSI PENUH (SEMPURNA)"
                    stat_color = (0, 255, 0)
                else:
                    status = "REBAH / PERSIAPAN NAIK"
                    stat_color = (0, 255, 255)

        pstate.status = status
        pstate.primary_angle = primary_angle
        pstate.posture_angle = posture_angle

        if not draw or not draw_hud:
            return frame

        # 4. HUD Card (ROI-only alpha blending agar tidak copy seluruh frame)
        hud_w, hud_h = 250, 145
        hud_x = max(10, w - hud_w - 12)
        hud_y = 12 + person_rank * (hud_h + 8)
        hx2, hy2 = min(w, hud_x + hud_w), min(h, hud_y + hud_h)
        if hx2 > hud_x and hy2 > hud_y:
            hud_roi = frame[hud_y:hy2, hud_x:hx2]
            hud_bg = np.full_like(hud_roi, (15, 15, 20))
            cv2.addWeighted(hud_bg, 0.75, hud_roi, 0.25, 0, hud_roi)
        cv2.rectangle(frame, (hud_x, hud_y), (hud_x + hud_w, hud_y + hud_h), p_color, 2)

        cv2.putText(frame, f"P{person_rank+1} SKELIO BIOMECHANICS", (hud_x + 8, hud_y + 18),
                    cv2.FONT_HERSHEY_DUPLEX, 0.40, p_color, 1, cv2.LINE_AA)
        cv2.putText(frame, f"REPS: {pstate.rep_count} (Clean:{pstate.clean_reps})", (hud_x + 8, hud_y + 42),
                    cv2.FONT_HERSHEY_DUPLEX, 0.52, (0, 255, 0), 1, cv2.LINE_AA)
        cv2.putText(frame, f"{pstate.stage}", (hud_x + 180, hud_y + 42),
                    cv2.FONT_HERSHEY_DUPLEX, 0.52, (255, 255, 255), 2, cv2.LINE_AA)
        cv2.putText(frame, f"GERAK: {curr_mode}", (hud_x + 8, hud_y + 63),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 255, 255), 1, cv2.LINE_AA)
        cv2.putText(frame, f"STAT : {status[:25]}", (hud_x + 8, hud_y + 81),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.34, stat_color, 1, cv2.LINE_AA)
        cv2.putText(frame, f"SUDUT: {int(primary_angle)} deg", (hud_x + 8, hud_y + 99),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.34, (255, 255, 255), 1, cv2.LINE_AA)
        cv2.putText(frame, f"FPS  : {self.fps:.1f}", (hud_x + 8, hud_y + 116),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.34, (0, 255, 0), 1, cv2.LINE_AA)
        cv2.putText(frame, "[1:Push 2:Squat 3:Sit A:Auto R:Reset]", (hud_x + 8, hud_y + 134),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.28, (180, 180, 180), 1, cv2.LINE_AA)

        # 5. Depth Indicator Bar
        bar_w = 20
        bar_h = 150
        bar_x = w - 35 - person_rank * 38
        bar_y_top = h - bar_h - 45

        cv2.rectangle(frame, (bar_x, bar_y_top), (bar_x + bar_w, bar_y_top + bar_h), (50, 50, 50), -1)
        cv2.rectangle(frame, (bar_x, bar_y_top), (bar_x + bar_w, bar_y_top + bar_h), p_color, 1)

        cur_depth = pstate.depth_pct
        bar_color = (0, 255, 0) if cur_depth > 70 else ((0, 200, 255) if cur_depth > 35 else (0, 0, 255))
        fill_h = int(bar_h * (cur_depth / 100.0))
        cv2.rectangle(frame, (bar_x, bar_y_top + bar_h - fill_h), (bar_x + bar_w, bar_y_top + bar_h), bar_color, -1)
        cv2.putText(frame, f"{int(cur_depth)}%", (bar_x - 4, bar_y_top + bar_h + 20),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.40, bar_color, 1, cv2.LINE_AA)

        return frame

    def process_frame(self, frame, draw_skeleton=True, draw_hud=True):
        t0 = time.perf_counter()

        persons_list = self.stage1_extract_and_smooth(frame)
        if not persons_list:
            proc_ms = (time.perf_counter() - t0) * 1000.0
            self._update_fps_metrics(proc_ms)
            if draw_hud:
                cv2.putText(frame, f"SISTEM SKELIO [Mode: {self.active_mode}]", (20, 35),
                            cv2.FONT_HERSHEY_DUPLEX, 0.65, (0, 255, 255), 2)
                cv2.putText(frame, "Mencari Pose Subjek...", (20, 65),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.55, (200, 200, 200), 1)
                cv2.putText(frame, f"FPS: {self.fps:.1f}", (20, 95),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 255, 0), 1)
            return frame

        for person in persons_list:
            tid = person['track_id']
            rank = person['rank']
            kpts = person['keypoints']
            conf = person['confidences']
            pstate = self.persons[tid]

            hands_data = pstate.hand_tracker.extract_hands(frame, kpts, conf)
            frame = self.stage3_visualize_and_evaluate(
                kpts, conf, hands_data, frame, pstate, rank,
                draw=draw_skeleton, draw_hud=draw_hud
            )

        proc_ms = (time.perf_counter() - t0) * 1000.0
        self._update_fps_metrics(proc_ms)
        return frame

    def reset_all_reps(self):
        """Mereset seluruh penghitung repetisi dan status form pada setiap subjek aktif."""
        for p in self.persons.values():
            p.rep_count = 0
            p.clean_reps = 0
            p.current_rep_fault = False
            p._fault_streak = 0
            p.stage = "UP"
            p.depth_pct = 0.0

    def process_frame_telemetry(self, frame):
        """
        Menjalankan inferensi pose dan evaluasi kinematika tanpa menggambar HUD OpenCV.
        Mengembalikan koordinat ternormalisasi [0..1] dan metrik biomekanika untuk klien WebSocket.
        """
        t0 = time.perf_counter()

        h, w = frame.shape[:2]
        persons_list = self.stage1_extract_and_smooth(frame)
        telemetry_persons = []

        for person in persons_list:
            tid = person['track_id']
            rank = person['rank']
            kpts = person['keypoints']
            conf = person['confidences']
            pstate = self.persons[tid]

            hands_data = pstate.hand_tracker.extract_hands(frame, kpts, conf)
            self.stage3_visualize_and_evaluate(
                kpts, conf, hands_data, frame, pstate, rank,
                draw=False, draw_hud=False
            )

            limbs, _ = self._skeleton_config(len(kpts))
            norm_kpts = [
                [
                    round(float(kpts[i][0]) / max(1, w), 4),
                    round(float(kpts[i][1]) / max(1, h), 4),
                    round(float(conf[i]), 3)
                ]
                for i in range(len(kpts))
            ]
            norm_palms = [
                {
                    "label": hand["label"],
                    "wrist": [
                        round(float(hand["wrist"][0]) / max(1, w), 4),
                        round(float(hand["wrist"][1]) / max(1, h), 4),
                    ],
                    "palm": [
                        round(float(hand["palm_center"][0]) / max(1, w), 4),
                        round(float(hand["palm_center"][1]) / max(1, h), 4),
                    ],
                }
                for hand in hands_data
            ]

            telemetry_persons.append({
                "track_id": tid,
                "rank": rank + 1,
                "rep_count": pstate.rep_count,
                "clean_reps": pstate.clean_reps,
                "bad_reps": max(0, pstate.rep_count - pstate.clean_reps),
                "depth_pct": round(float(pstate.depth_pct), 1),
                "stage": pstate.stage,
                "status": pstate.status,
                "primary_angle": round(float(pstate.primary_angle), 1),
                "posture_angle": round(float(pstate.posture_angle), 1),
                "exercise": pstate.exercise_mode,
                "edges": limbs,
                "keypoints": norm_kpts,
                "palms": norm_palms,
            })

        proc_ms = (time.perf_counter() - t0) * 1000.0
        self._update_fps_metrics(proc_ms)

        return {
            "fps": round(self.fps, 1),
            "ai_fps": round(self.ai_fps, 1),
            "active_mode": self.active_mode,
            "frame_w": int(w),
            "frame_h": int(h),
            "persons": telemetry_persons,
        }


# ==============================================================================
# MAIN ENTRYPOINT
# ==============================================================================
if __name__ == "__main__":
    video_source = 0
    if len(sys.argv) > 1:
        arg = sys.argv[1]
        video_source = int(arg) if arg.isdigit() else arg

    pipeline = BiomechanicalPipeline()
    webcam = ThreadedWebcam(video_source).start()

    window_name = "Sistem SKELIO - Evaluasi Kinematik Real-Time (UNESA)"
    cv2.namedWindow(window_name, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(window_name, 1280, 720)

    print("\n" + "=" * 65)
    print("SISTEM SKELIO: EVALUASI POSTUR OLAHRAGA REAL-TIME AKTIF")
    print("=" * 65)
    print("Tombol Kontrol Keyboard:")
    print("  [1] : Pindah ke Mode PUSH-UP")
    print("  [2] : Pindah ke Mode SQUAT")
    print("  [3] : Pindah ke Mode SIT-UP")
    print("  [A] : Mode AUTO (Deteksi Orientasi Otomatis)")
    print("  [R] : Reset Hitungan Repetisi (Reps = 0)")
    print("  [Q] : Keluar dari Aplikasi")
    print("=" * 65 + "\n")

    while webcam.isOpened():
        ret, frame = webcam.read()
        if not ret or frame is None:
            time.sleep(0.01)
            continue

        output = pipeline.process_frame(frame)
        cv2.imshow(window_name, output)

        key = cv2.waitKey(1) & 0xFF
        if key == ord('q') or key == ord('Q') or key == 27:
            break
        elif key == ord('1'):
            pipeline.active_mode = "PUSH-UP"
            print(">> Mode Latihan: PUSH-UP")
        elif key == ord('2'):
            pipeline.active_mode = "SQUAT"
            print(">> Mode Latihan: SQUAT")
        elif key == ord('3'):
            pipeline.active_mode = "SIT-UP"
            print(">> Mode Latihan: SIT-UP")
        elif key == ord('a') or key == ord('A'):
            pipeline.active_mode = "AUTO"
            print(">> Mode Latihan: AUTO DETECTION")
        elif key == ord('r') or key == ord('R'):
            pipeline.reset_all_reps()
            print(">> Repetisi di-reset ke 0!")

    webcam.release()
    cv2.destroyAllWindows()
