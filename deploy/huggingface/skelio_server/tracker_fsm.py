"""
SKELIO Per-Session Isolated Multi-Person Tracker & Biomechanical FSM.
Setiap koneksi WebSocket memiliki instance SessionPipeline sendiri sehingga
banyak pengguna di Hugging Face Spaces tidak pernah saling menimpa hitungan repetisi.
"""

from collections import deque
import math
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .onnx_engine import OnnxPoseEngine


class OneEuroFilter:
    """Adaptive One-Euro Filter untuk meredam jitter statis tanpa menambah lag."""

    def __init__(self, min_cutoff: float = 0.8, beta: float = 0.005, d_cutoff: float = 1.0) -> None:
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.x_prev: Optional[np.ndarray] = None
        self.dx_prev: Optional[np.ndarray] = None
        self.t_prev: Optional[float] = None

    @staticmethod
    def _alpha(t_e: float, cutoff: Any) -> Any:
        r = 2.0 * math.pi * cutoff * t_e
        return r / (r + 1.0)

    def filter(self, x: np.ndarray, timestamp: Optional[float] = None) -> np.ndarray:
        if timestamp is None:
            timestamp = time.perf_counter()

        if self.x_prev is None or self.x_prev.shape != x.shape:
            self.t_prev = timestamp
            self.x_prev = x.copy()
            self.dx_prev = np.zeros_like(x)
            return x.copy()

        t_e = max(1e-5, timestamp - self.t_prev)
        self.t_prev = timestamp

        a_d = self._alpha(t_e, self.d_cutoff)
        dx = (x - self.x_prev) / t_e
        dx_hat = a_d * dx + (1.0 - a_d) * self.dx_prev
        self.dx_prev = dx_hat

        cutoff = self.min_cutoff + self.beta * np.abs(dx_hat)
        a = self._alpha(t_e, cutoff)
        x_hat = a * x + (1.0 - a) * self.x_prev
        self.x_prev = x_hat
        return x_hat

    def reset(self) -> None:
        self.x_prev = None
        self.dx_prev = None
        self.t_prev = None


class PalmCenterTracker:
    """Estimasi titik pusat telapak tangan dari vektor siku -> pergelangan (+35%)."""

    def __init__(self) -> None:
        self.smoothers = {
            "Left": OneEuroFilter(min_cutoff=0.7, beta=0.01),
            "Right": OneEuroFilter(min_cutoff=0.7, beta=0.01),
        }

    def extract_hands(self, keypoints: np.ndarray, confidences: np.ndarray) -> List[Dict[str, Any]]:
        if keypoints is None or confidences is None:
            for s in self.smoothers.values():
                s.reset()
            return []

        wrist_indices = (
            [(9, "Left", 7), (10, "Right", 8)]
            if len(keypoints) == 17
            else [(4, "Left", 3), (6, "Right", 5)]
        )

        detected: List[Dict[str, Any]] = []
        active = set()
        for w_idx, label, e_idx in wrist_indices:
            if w_idx < len(keypoints) and confidences[w_idx] >= 0.35:
                active.add(label)
                wx, wy = float(keypoints[w_idx][0]), float(keypoints[w_idx][1])
                if e_idx < len(keypoints) and confidences[e_idx] >= 0.35:
                    ex, ey = float(keypoints[e_idx][0]), float(keypoints[e_idx][1])
                    dx, dy = wx - ex, wy - ey
                    length = max(1e-5, math.hypot(dx, dy))
                    palm_x = wx + (dx / length) * (length * 0.35)
                    palm_y = wy + (dy / length) * (length * 0.35)
                else:
                    palm_x, palm_y = wx, wy - 35.0

                pt = np.array([[palm_x, palm_y]], dtype=np.float32)
                pt = self.smoothers[label].filter(pt)
                detected.append({
                    "label": label,
                    "wrist": (wx, wy),
                    "palm_center": (float(pt[0, 0]), float(pt[0, 1])),
                })

        for key in self.smoothers:
            if key not in active:
                self.smoothers[key].reset()
        return detected


def _bbox_iou(box_a: np.ndarray, box_b: np.ndarray) -> float:
    xx1 = max(float(box_a[0]), float(box_b[0]))
    yy1 = max(float(box_a[1]), float(box_b[1]))
    xx2 = min(float(box_a[2]), float(box_b[2]))
    yy2 = min(float(box_a[3]), float(box_b[3]))
    inter = max(0.0, xx2 - xx1) * max(0.0, yy2 - yy1)
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, float(box_a[2] - box_a[0])) * max(0.0, float(box_a[3] - box_a[1]))
    area_b = max(0.0, float(box_b[2] - box_b[0])) * max(0.0, float(box_b[3] - box_b[1]))
    return inter / (area_a + area_b - inter + 1e-6)


class LightweightPersonTracker:
    """
    Pelacak multi-orang ringan murni Python/NumPy (tanpa SciPy/lap) untuk maks. 3 orang.
    Menggunakan skor gabungan IoU + jarak centroid ternormalisasi + buffer toleransi oklusi.
    """

    def __init__(self, iou_thresh: float = 0.25, max_age_sec: float = 2.0) -> None:
        self.iou_thresh = iou_thresh
        self.max_age_sec = max_age_sec
        self._next_id = 1
        self._tracks: Dict[int, Dict[str, Any]] = {}

    def update(self, detections: List[Dict[str, Any]], now: float) -> List[Tuple[int, Dict[str, Any]]]:
        # Hapus track kadaluwarsa
        stale = [tid for tid, tr in self._tracks.items() if (now - tr["last_seen"]) > self.max_age_sec]
        for tid in stale:
            del self._tracks[tid]

        if not detections:
            return []

        track_ids = list(self._tracks.keys())
        assigned: List[Tuple[int, Dict[str, Any]]] = []
        used_tracks = set()
        used_dets = set()

        # Pencocokan greedy berdasarkan skor tertinggi (IoU + bonus kedekatan centroid)
        candidates: List[Tuple[float, int, int]] = []
        for d_idx, det in enumerate(detections):
            bbox = det["bbox"]
            dcx = 0.5 * (float(bbox[0]) + float(bbox[2]))
            dcy = 0.5 * (float(bbox[1]) + float(bbox[3]))
            diag = max(1.0, math.hypot(float(bbox[2] - bbox[0]), float(bbox[3] - bbox[1])))
            for tid in track_ids:
                tb = self._tracks[tid]["bbox"]
                iou = _bbox_iou(bbox, tb)
                tcx = 0.5 * (float(tb[0]) + float(tb[2]))
                tcy = 0.5 * (float(tb[1]) + float(tb[3]))
                dist_norm = math.hypot(dcx - tcx, dcy - tcy) / diag
                sim = iou + max(0.0, 0.35 * (1.0 - dist_norm))
                if iou >= self.iou_thresh or dist_norm <= 0.45:
                    candidates.append((sim, tid, d_idx))

        candidates.sort(key=lambda item: item[0], reverse=True)
        for _, tid, d_idx in candidates:
            if tid in used_tracks or d_idx in used_dets:
                continue
            used_tracks.add(tid)
            used_dets.add(d_idx)
            self._tracks[tid]["bbox"] = detections[d_idx]["bbox"]
            self._tracks[tid]["last_seen"] = now
            assigned.append((tid, detections[d_idx]))

        # Deteksi yang belum cocok mendapat Track ID baru
        for d_idx, det in enumerate(detections):
            if d_idx in used_dets:
                continue
            tid = self._next_id
            self._next_id += 1
            self._tracks[tid] = {"bbox": det["bbox"], "last_seen": now}
            assigned.append((tid, det))

        # Urutkan kembali berdasarkan skor deteksi tertinggi agar rank konsisten
        assigned.sort(key=lambda pair: pair[1]["score"], reverse=True)
        return assigned


class PersonState:
    def __init__(self) -> None:
        self.smoother = OneEuroFilter(min_cutoff=0.8, beta=0.005)
        self.hand_tracker = PalmCenterTracker()
        self.rep_count = 0
        self.clean_reps = 0
        self.current_rep_fault = False
        self._fault_streak = 0
        self.stage = "UP"
        self.depth_pct = 0.0
        self.last_seen = time.time()
        self.exercise_mode = "PUSH-UP"
        self.status = "POSISIKAN TUBUH TERLIHAT"
        self.primary_angle = 0.0
        self.posture_angle = 0.0


def calculate_angle(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
    """Hukum Kosinus untuk sudut 2D pada sendi b."""
    ax, ay = float(a[0]), float(a[1])
    bx, by = float(b[0]), float(b[1])
    cx, cy = float(c[0]), float(c[1])
    side_a = math.hypot(bx - cx, by - cy)
    side_c = math.hypot(ax - bx, ay - by)
    side_b = math.hypot(ax - cx, ay - cy)
    if side_a == 0.0 or side_c == 0.0:
        return 0.0
    cos_val = (side_a * side_a + side_c * side_c - side_b * side_b) / (2.0 * side_a * side_c)
    cos_val = max(-1.0, min(1.0, cos_val))
    return math.degrees(math.acos(cos_val))


def skeleton_config(num_kpts: int) -> Tuple[List[List[int]], Tuple[int, ...]]:
    """
    Daftar edge skeleton & indeks sendi untuk format 17-kpt (COCO) dan 13-kpt (Roboflow Calisthenics).
    Perbaikan indeks 13-kpt: 9=L_Kne, 10=L_Ank, 11=R_Kne, 12=R_Ank.
    """
    if num_kpts == 17:
        limbs = [
            [0, 1], [0, 2], [1, 3], [2, 4],
            [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
            [5, 11], [6, 12], [11, 12],
            [11, 13], [13, 15], [12, 14], [14, 16],
        ]
        indices = (5, 7, 9, 11, 13, 15, 6, 8, 10, 12, 14, 16)
    else:
        limbs = [
            [0, 1], [0, 2], [1, 2], [1, 3], [3, 4], [2, 5], [5, 6],
            [1, 7], [2, 8], [7, 8], [7, 9], [9, 10], [8, 11], [11, 12],
        ]
        indices = (1, 3, 4, 7, 9, 10, 2, 5, 6, 8, 11, 12)
    return limbs, indices


class SessionPipeline:
    """
    State terisolasi per pengguna / per koneksi WebSocket.
    Berbagi OnnxPoseEngine read-only, tetapi tracker, smoother, FSM, dan riwayat 100% terpisah.
    """

    def __init__(self, engine: OnnxPoseEngine, initial_mode: str = "PUSH-UP") -> None:
        self.engine = engine
        self.tracker = LightweightPersonTracker(iou_thresh=0.25, max_age_sec=2.0)
        self.persons: Dict[int, PersonState] = {}
        self.active_mode = initial_mode
        self.person_timeout = 5.0
        self.lock_grace_sec = 2.5
        self.locked_track_id: Optional[int] = None
        self.locked_last_bbox: Optional[Tuple[float, float, float, float]] = None
        self.locked_last_seen: float = 0.0
        self.pending_tap: Optional[Tuple[float, float, float]] = None

        self.session_active = False
        self.session_start_time = time.time()
        self.session_duration_seconds = 0
        self.workout_history: List[Dict[str, Any]] = []
        self._last_rep_recorded: Dict[int, int] = {}

        self.fps = 0.0
        self.ai_fps = 0.0
        self.last_infer_ms = 0.0
        self._fps_timestamps: deque = deque(maxlen=20)
        self._proc_ms_buf: deque = deque(maxlen=20)

    def lock_at_point(self, nx: float, ny: float) -> None:
        cx = max(0.0, min(1.0, float(nx)))
        cy = max(0.0, min(1.0, float(ny)))
        self.pending_tap = (cx, cy, time.time())

    def unlock_target(self) -> None:
        self.locked_track_id = None
        self.locked_last_bbox = None
        self.locked_last_seen = 0.0
        self.pending_tap = None

    def _normalize_bbox(self, bbox: np.ndarray, inv_w: float, inv_h: float) -> Tuple[float, float, float, float]:
        return (
            max(0.0, min(1.0, float(bbox[0]) * inv_w)),
            max(0.0, min(1.0, float(bbox[1]) * inv_h)),
            max(0.0, min(1.0, float(bbox[2]) * inv_w)),
            max(0.0, min(1.0, float(bbox[3]) * inv_h)),
        )

    @staticmethod
    def _norm_iou(a: Tuple[float, float, float, float], b: Tuple[float, float, float, float]) -> float:
        xx1 = max(a[0], b[0])
        yy1 = max(a[1], b[1])
        xx2 = min(a[2], b[2])
        yy2 = min(a[3], b[3])
        inter = max(0.0, xx2 - xx1) * max(0.0, yy2 - yy1)
        if inter <= 0.0:
            return 0.0
        area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
        area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
        return inter / (area_a + area_b - inter + 1e-6)

    def _athlete_priority_score(
        self, tid: int, det: Dict[str, Any], norm_bbox: Tuple[float, float, float, float]
    ) -> float:
        bw = max(0.0, norm_bbox[2] - norm_bbox[0])
        bh = max(0.0, norm_bbox[3] - norm_bbox[1])
        area_score = min(1.0, (bw * bh) / 0.35) * 0.45
        cx = 0.5 * (norm_bbox[0] + norm_bbox[2])
        cy = 0.5 * (norm_bbox[1] + norm_bbox[3])
        center_dist = math.hypot(cx - 0.5, cy - 0.5)
        center_score = max(0.0, 1.0 - center_dist / 0.70) * 0.25

        kpts = det["keypoints"]
        confs = det["confidences"]
        vis_ratio = float(np.sum(confs >= 0.35)) / max(1, len(confs))
        vis_score = vis_ratio * 0.15

        posture_bonus = 0.0
        sh_idx, hip_idx = (5, 11) if len(kpts) == 17 else (1, 7)
        if sh_idx < len(kpts) and hip_idx < len(kpts) and confs[sh_idx] >= 0.35 and confs[hip_idx] >= 0.35:
            dx = abs(float(kpts[sh_idx][0]) - float(kpts[hip_idx][0]))
            dy = abs(float(kpts[sh_idx][1]) - float(kpts[hip_idx][1]))
            if self.active_mode in ("PUSH-UP", "SIT-UP") and dx > dy * 0.8:
                posture_bonus = 0.10
            elif self.active_mode == "SQUAT" and dy > dx * 1.1:
                posture_bonus = 0.10

        conf_score = max(0.0, min(1.0, float(det["score"]))) * 0.05
        existing = self.persons.get(tid)
        loyalty = 0.50 if (existing is not None and existing.rep_count > 0) else 0.0
        return area_score + center_score + vis_score + posture_bonus + conf_score + loyalty

    def _select_locked_target(
        self,
        tracked: List[Tuple[int, Dict[str, Any]]],
        inv_w: float,
        inv_h: float,
        now: float,
    ) -> List[Tuple[int, Dict[str, Any], Tuple[float, float, float, float]]]:
        items = [(tid, det, self._normalize_bbox(det["bbox"], inv_w, inv_h)) for tid, det in tracked]

        # 1. Manual Tap-to-Lock
        if self.pending_tap is not None:
            nx, ny, at_sec = self.pending_tap
            if (now - at_sec) > 1.5:
                self.pending_tap = None
            elif items:
                pad = 0.06
                best_tap = None
                best_dist = float("inf")
                for it in items:
                    x1, y1, x2, y2 = it[2]
                    if (x1 - pad) <= nx <= (x2 + pad) and (y1 - pad) <= ny <= (y2 + pad):
                        d = math.hypot(0.5 * (x1 + x2) - nx, 0.5 * (y1 + y2) - ny)
                        if d < best_dist:
                            best_dist = d
                            best_tap = it
                if best_tap is None:
                    for it in items:
                        x1, y1, x2, y2 = it[2]
                        d = math.hypot(0.5 * (x1 + x2) - nx, 0.5 * (y1 + y2) - ny)
                        if d <= 0.32 and d < best_dist:
                            best_dist = d
                            best_tap = it
                if best_tap is not None:
                    self.locked_track_id = best_tap[0]
                    self.locked_last_bbox = best_tap[2]
                    self.locked_last_seen = now
                    self.pending_tap = None
                    return [best_tap]

        # 2. Sticky Lock Retention + Spatial Re-ID
        if self.locked_track_id is not None:
            for it in items:
                if it[0] == self.locked_track_id:
                    self.locked_last_bbox = it[2]
                    self.locked_last_seen = now
                    return [it]

            if (now - self.locked_last_seen) <= self.lock_grace_sec:
                if self.locked_last_bbox is not None and items:
                    lx1, ly1, lx2, ly2 = self.locked_last_bbox
                    lcx, lcy = 0.5 * (lx1 + lx2), 0.5 * (ly1 + ly2)
                    best_reid = None
                    best_reid_score = 0.0
                    for it in items:
                        iou = self._norm_iou(it[2], self.locked_last_bbox)
                        icx = 0.5 * (it[2][0] + it[2][2])
                        icy = 0.5 * (it[2][1] + it[2][3])
                        cdist = math.hypot(icx - lcx, icy - lcy)
                        if iou >= 0.35 or cdist <= 0.16:
                            score = iou + max(0.0, 0.4 * (1.0 - cdist / 0.25))
                            if score > best_reid_score:
                                best_reid_score = score
                                best_reid = it
                    if best_reid is not None:
                        old_state = self.persons.get(self.locked_track_id)
                        if old_state is not None and best_reid[0] not in self.persons:
                            self.persons[best_reid[0]] = old_state
                            del self.persons[self.locked_track_id]
                        self.locked_track_id = best_reid[0]
                        self.locked_last_bbox = best_reid[2]
                        self.locked_last_seen = now
                        return [best_reid]
                return []

            self.locked_track_id = None
            self.locked_last_bbox = None

        # 3. Auto-Lock atlet utama
        if not items:
            return []
        best_auto = max(items, key=lambda it: self._athlete_priority_score(it[0], it[1], it[2]))
        self.locked_track_id = best_auto[0]
        self.locked_last_bbox = best_auto[2]
        self.locked_last_seen = now
        return [best_auto]

    def reset_reps(self) -> None:
        for p in self.persons.values():
            p.rep_count = 0
            p.clean_reps = 0
            p.current_rep_fault = False
            p._fault_streak = 0
            p.stage = "UP"
            p.depth_pct = 0.0
        self._last_rep_recorded.clear()
        self.workout_history.clear()

    def start_session(self) -> None:
        self.reset_reps()
        self.session_active = True
        self.session_start_time = time.time()

    def stop_session(self) -> int:
        if self.session_active:
            self.session_duration_seconds = int(time.time() - self.session_start_time)
            self.session_active = False
        return self.session_duration_seconds

    def get_summary(self) -> Dict[str, Any]:
        total_reps = 0
        clean_reps = 0
        if self.persons:
            primary = max(self.persons.values(), key=lambda p: p.rep_count)
            total_reps = primary.rep_count
            clean_reps = primary.clean_reps
        elif self.workout_history:
            total_reps = len(self.workout_history)
            clean_reps = sum(1 for r in self.workout_history if r.get("is_clean"))

        depths = [r["depth_pct"] for r in self.workout_history if "depth_pct" in r]
        avg_depth = round(sum(depths) / max(1, len(depths)), 1) if depths else 0.0
        dur_sec = (
            int(time.time() - self.session_start_time)
            if self.session_active
            else self.session_duration_seconds
        )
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
            "exercise": self.active_mode,
            "total_reps": total_reps,
            "clean_reps": clean_reps,
            "bad_reps": max(0, total_reps - clean_reps),
            "accuracy_pct": round((clean_reps / max(1, total_reps)) * 100.0, 1),
            "avg_depth": avg_depth,
            "duration_seconds": dur_sec,
            "calories_burned": calories,
            "score": score,
            "grade": grade,
            "history": self.workout_history[-30:][::-1],
        }

    def _detect_exercise_auto(self, keypoints: np.ndarray, confidences: np.ndarray) -> str:
        sh, hip, kne = (5, 11, 13) if len(keypoints) == 17 else (1, 7, 9)
        if confidences[sh] > 0.4 and confidences[hip] > 0.4:
            dx = abs(float(keypoints[sh][0]) - float(keypoints[hip][0]))
            dy = abs(float(keypoints[sh][1]) - float(keypoints[hip][1]))
            if dy > dx * 1.3:
                return "SQUAT"
            if float(keypoints[sh][1]) > float(keypoints[kne][1]) - 30.0:
                return "SIT-UP"
            return "PUSH-UP"
        return "PUSH-UP"

    def _evaluate_person(
        self,
        kpts: np.ndarray,
        conf: np.ndarray,
        w: int,
        h: int,
        pstate: PersonState,
    ) -> List[List[int]]:
        limbs, (
            k_sh_l, k_elb_l, k_wri_l, k_hip_l, k_kne_l, k_ank_l,
            k_sh_r, k_elb_r, k_wri_r, k_hip_r, k_kne_r, k_ank_r,
        ) = skeleton_config(len(kpts))

        def is_valid(idx: int) -> bool:
            if idx >= len(kpts) or conf[idx] < 0.35:
                return False
            x, y = float(kpts[idx][0]), float(kpts[idx][1])
            return 2.0 <= x < (w - 2.0) and 2.0 <= y < (h - 2.0)

        curr_mode = self.active_mode
        if curr_mode == "AUTO":
            curr_mode = self._detect_exercise_auto(kpts, conf)
        pstate.exercise_mode = curr_mode

        status = "POSISIKAN TUBUH TERLIHAT"
        primary_angle = 0.0
        posture_angle = 0.0

        if curr_mode == "PUSH-UP":
            elbow_angles = []
            if is_valid(k_sh_l) and is_valid(k_elb_l) and is_valid(k_wri_l):
                elbow_angles.append(calculate_angle(kpts[k_sh_l], kpts[k_elb_l], kpts[k_wri_l]))
            if is_valid(k_sh_r) and is_valid(k_elb_r) and is_valid(k_wri_r):
                elbow_angles.append(calculate_angle(kpts[k_sh_r], kpts[k_elb_r], kpts[k_wri_r]))

            if elbow_angles:
                primary_angle = sum(elbow_angles) / len(elbow_angles)
                pstate.depth_pct = max(0.0, min(100.0, (160.0 - primary_angle) / 75.0 * 100.0))

                if primary_angle < 90.0 and pstate.stage == "UP":
                    pstate.stage = "DOWN"
                if primary_angle > 150.0 and pstate.stage == "DOWN":
                    pstate.stage = "UP"
                    pstate.rep_count += 1
                    if not pstate.current_rep_fault:
                        pstate.clean_reps += 1
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0
                elif pstate.stage == "UP" and primary_angle >= 150.0:
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0

            posture_tri = None
            if is_valid(k_sh_l) and is_valid(k_hip_l):
                ref_l = k_ank_l if is_valid(k_ank_l) else (k_kne_l if is_valid(k_kne_l) else None)
                if ref_l is not None:
                    posture_tri = (k_sh_l, k_hip_l, ref_l)
            if posture_tri is None and is_valid(k_sh_r) and is_valid(k_hip_r):
                ref_r = k_ank_r if is_valid(k_ank_r) else (k_kne_r if is_valid(k_kne_r) else None)
                if ref_r is not None:
                    posture_tri = (k_sh_r, k_hip_r, ref_r)

            if posture_tri is not None:
                p_sh, p_hip, p_leg = posture_tri
                posture_angle = calculate_angle(kpts[p_sh], kpts[p_hip], kpts[p_leg])
                in_active_rep = (pstate.stage == "DOWN") or (0.0 < primary_angle < 135.0)
                if posture_angle > 160.0:
                    status = "POSTUR SEMPURNA"
                    pstate._fault_streak = 0
                elif posture_angle > 148.0:
                    status = "POSTUR BAIK"
                    pstate._fault_streak = 0
                else:
                    status = "PINGGUL TERLALU TURUN!"
                    if in_active_rep:
                        pstate._fault_streak += 1
                        if pstate._fault_streak >= 4:
                            pstate.current_rep_fault = True

        elif curr_mode == "SQUAT":
            knee_angles = []
            if is_valid(k_hip_l) and is_valid(k_kne_l) and is_valid(k_ank_l):
                knee_angles.append(calculate_angle(kpts[k_hip_l], kpts[k_kne_l], kpts[k_ank_l]))
            if is_valid(k_hip_r) and is_valid(k_kne_r) and is_valid(k_ank_r):
                knee_angles.append(calculate_angle(kpts[k_hip_r], kpts[k_kne_r], kpts[k_ank_r]))

            if knee_angles:
                primary_angle = sum(knee_angles) / len(knee_angles)
                pstate.depth_pct = max(0.0, min(100.0, (165.0 - primary_angle) / 70.0 * 100.0))

                if primary_angle < 100.0 and pstate.stage == "UP":
                    pstate.stage = "DOWN"
                if primary_angle > 155.0 and pstate.stage == "DOWN":
                    pstate.stage = "UP"
                    pstate.rep_count += 1
                    if not pstate.current_rep_fault:
                        pstate.clean_reps += 1
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0
                elif pstate.stage == "UP" and primary_angle >= 155.0:
                    pstate.current_rep_fault = False
                    pstate._fault_streak = 0

            squat_tri = None
            if is_valid(k_sh_l) and is_valid(k_hip_l) and is_valid(k_kne_l):
                squat_tri = (k_sh_l, k_hip_l, k_kne_l)
            elif is_valid(k_sh_r) and is_valid(k_hip_r) and is_valid(k_kne_r):
                squat_tri = (k_sh_r, k_hip_r, k_kne_r)

            if squat_tri is not None:
                s_sh, s_hip, s_kne = squat_tri
                posture_angle = calculate_angle(kpts[s_sh], kpts[s_hip], kpts[s_kne])
                in_active_rep = (pstate.stage == "DOWN") or (0.0 < primary_angle < 140.0)
                if posture_angle > 65.0:
                    status = "SQUAT BAGUS (DADA TEGAK)"
                    pstate._fault_streak = 0
                else:
                    status = "BUNGKUK! TEGAKKAN DADA"
                    if in_active_rep:
                        pstate._fault_streak += 1
                        if pstate._fault_streak >= 4:
                            pstate.current_rep_fault = True

        elif curr_mode == "SIT-UP":
            situp_angles = []
            if is_valid(k_sh_l) and is_valid(k_hip_l) and is_valid(k_kne_l):
                situp_angles.append(calculate_angle(kpts[k_sh_l], kpts[k_hip_l], kpts[k_kne_l]))
            if is_valid(k_sh_r) and is_valid(k_hip_r) and is_valid(k_kne_r):
                situp_angles.append(calculate_angle(kpts[k_sh_r], kpts[k_hip_r], kpts[k_kne_r]))

            if situp_angles:
                primary_angle = sum(situp_angles) / len(situp_angles)
                pstate.depth_pct = max(0.0, min(100.0, (130.0 - primary_angle) / 75.0 * 100.0))

                if primary_angle < 65.0 and pstate.stage == "DOWN":
                    pstate.stage = "UP"
                    pstate.rep_count += 1
                    pstate.clean_reps += 1
                if primary_angle > 125.0 and pstate.stage == "UP":
                    pstate.stage = "DOWN"

                status = "KONTRAKSI PENUH (SEMPURNA)" if pstate.stage == "UP" else "REBAH / PERSIAPAN NAIK"

        pstate.status = status
        pstate.primary_angle = primary_angle
        pstate.posture_angle = posture_angle
        return limbs

    def _record_reps(self) -> None:
        now_iso = time.strftime("%H:%M:%S")
        for tid, pstate in self.persons.items():
            prev = self._last_rep_recorded.get(tid, 0)
            if pstate.rep_count > prev:
                is_clean = pstate.clean_reps > 0 and not pstate.current_rep_fault
                self.workout_history.append({
                    "id": len(self.workout_history) + 1,
                    "time": now_iso,
                    "track_id": tid,
                    "exercise": pstate.exercise_mode,
                    "rep_number": pstate.rep_count,
                    "depth_pct": round(float(pstate.depth_pct), 1),
                    "angle_deg": round(float(pstate.primary_angle), 1),
                    "posture_angle": round(float(pstate.posture_angle), 1),
                    "status": "Bersih (Clean)" if is_clean else pstate.status,
                    "is_clean": is_clean,
                    "raw_fault": None if is_clean else pstate.status,
                })
                self._last_rep_recorded[tid] = pstate.rep_count

    def process_frame(self, frame_bgr: np.ndarray) -> Dict[str, Any]:
        """Menjalankan inferensi + tracking + FSM untuk 1 frame pada sesi pengguna ini."""
        t0 = time.perf_counter()
        h, w = frame_bgr.shape[:2]

        detections = self.engine.infer(frame_bgr)
        now = time.time()
        tracked = self.tracker.update(detections, now)

        telemetry_persons: List[Dict[str, Any]] = []
        inv_w = 1.0 / max(1, w)
        inv_h = 1.0 / max(1, h)
        selected = self._select_locked_target(tracked, inv_w, inv_h, now)

        for rank, (tid, det, norm_bbox) in enumerate(selected):
            if tid not in self.persons:
                self.persons[tid] = PersonState()
            pstate = self.persons[tid]
            pstate.last_seen = now

            smoothed = pstate.smoother.filter(det["keypoints"], timestamp=t0)
            conf = det["confidences"]
            hands_data = pstate.hand_tracker.extract_hands(smoothed, conf)
            limbs = self._evaluate_person(smoothed, conf, w, h, pstate)

            norm_kpts = [
                [
                    round(float(smoothed[i][0]) * inv_w, 4),
                    round(float(smoothed[i][1]) * inv_h, 4),
                    round(float(conf[i]), 3),
                ]
                for i in range(len(smoothed))
            ]
            norm_palms = [
                {
                    "label": hand["label"],
                    "wrist": [
                        round(float(hand["wrist"][0]) * inv_w, 4),
                        round(float(hand["wrist"][1]) * inv_h, 4),
                    ],
                    "palm": [
                        round(float(hand["palm_center"][0]) * inv_w, 4),
                        round(float(hand["palm_center"][1]) * inv_h, 4),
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
                "locked": True,
                "bbox": [round(v, 4) for v in norm_bbox],
            })

        stale_p = [t for t, ps in self.persons.items() if (now - ps.last_seen) > self.person_timeout]
        for t in stale_p:
            del self.persons[t]

        self._record_reps()

        now_perf = time.perf_counter()
        proc_ms = (now_perf - t0) * 1000.0
        self.last_infer_ms = proc_ms
        self._proc_ms_buf.append(proc_ms)
        avg_ms = sum(self._proc_ms_buf) / len(self._proc_ms_buf)
        if avg_ms > 1e-3:
            self.ai_fps = 1000.0 / avg_ms

        self._fps_timestamps.append(now_perf)
        if len(self._fps_timestamps) >= 2:
            span = self._fps_timestamps[-1] - self._fps_timestamps[0]
            if span > 1e-5:
                self.fps = (len(self._fps_timestamps) - 1) / span
        else:
            self.fps = self.ai_fps

        return {
            "type": "telemetry",
            "infer_ms": round(proc_ms, 2),
            "fps": round(self.fps, 1),
            "ai_fps": round(self.ai_fps, 1),
            "active_mode": self.active_mode,
            "frame_w": int(w),
            "frame_h": int(h),
            "persons": telemetry_persons,
        }
