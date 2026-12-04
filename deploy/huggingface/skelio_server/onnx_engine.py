"""
SKELIO Pure ONNX Runtime Pose Engine (Zero PyTorch, Zero Ultralytics).
Dirancang khusus untuk CPU 2 vCPU (Hugging Face Spaces CPU Basic) dengan
thread locking eksplisit agar bebas thread thrashing dan paritas 0.00 px vs Ultralytics.
"""

import ast
import os
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
import onnxruntime as ort


def _nms_xyxy(boxes: np.ndarray, scores: np.ndarray, iou_thresh: float = 0.55) -> List[int]:
    """Non-Maximum Suppression (NMS) murni NumPy, class-agnostic."""
    if len(boxes) == 0:
        return []
    x1 = boxes[:, 0]
    y1 = boxes[:, 1]
    x2 = boxes[:, 2]
    y2 = boxes[:, 3]
    areas = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    order = scores.argsort()[::-1]

    keep: List[int] = []
    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        if order.size == 1:
            break
        rest = order[1:]
        xx1 = np.maximum(x1[i], x1[rest])
        yy1 = np.maximum(y1[i], y1[rest])
        xx2 = np.minimum(x2[i], x2[rest])
        yy2 = np.minimum(y2[i], y2[rest])
        inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        union = areas[i] + areas[rest] - inter + 1e-6
        iou = inter / union
        order = rest[iou <= iou_thresh]
    return keep


class OnnxPoseEngine:
    """
    Engine inferensi YOLOv11-Pose berbasis ONNX Runtime murni (thread-safe, read-only).
    Satu instance dibagikan ke seluruh koneksi WebSocket agar RAM hemat dan startup cepat.
    """

    def __init__(
        self,
        model_path: str,
        num_threads: int = 2,
        conf_thresh: float = 0.35,
        iou_thresh: float = 0.55,
        max_persons: int = 1,
    ) -> None:
        if not os.path.exists(model_path):
            raise FileNotFoundError(f"Model ONNX tidak ditemukan: {model_path}")

        self.model_path = model_path
        self.model_name = os.path.basename(model_path)
        self.num_threads = max(1, int(num_threads))
        self.conf_thresh = float(conf_thresh)
        self.iou_thresh = float(iou_thresh)
        self.max_persons = int(max_persons)

        so = ort.SessionOptions()
        so.intra_op_num_threads = self.num_threads
        so.inter_op_num_threads = 1
        so.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL

        self.session = ort.InferenceSession(
            model_path,
            sess_options=so,
            providers=["CPUExecutionProvider"],
        )

        inp = self.session.get_inputs()[0]
        out = self.session.get_outputs()[0]
        self.input_name = inp.name
        self.output_name = out.name

        # Deteksi otomatis dimensi input statis (mis. [1, 3, 256, 256])
        in_shape = inp.shape
        if len(in_shape) == 4 and isinstance(in_shape[2], int) and in_shape[2] > 0:
            self.imgsz = int(in_shape[2])
        else:
            self.imgsz = 256

        # Baca metadata model (kpt_shape & jumlah kelas) agar kompatibel 13-kpt & 17-kpt
        meta = self.session.get_modelmeta().custom_metadata_map or {}
        self.num_kpts = 13
        self.kpt_dims = 3
        if "kpt_shape" in meta:
            try:
                ks = ast.literal_eval(meta["kpt_shape"])
                if isinstance(ks, (list, tuple)) and len(ks) >= 2:
                    self.num_kpts = int(ks[0])
                    self.kpt_dims = int(ks[1])
            except Exception:
                pass

        out_channels = int(out.shape[1]) if len(out.shape) >= 2 and isinstance(out.shape[1], int) else 49
        self.num_classes = max(1, out_channels - 4 - (self.num_kpts * self.kpt_dims))

        # Warmup 1 frame dummy agar graph ORT siap sebelum klien pertama masuk
        dummy = np.zeros((self.imgsz, self.imgsz, 3), dtype=np.uint8)
        self.infer(dummy)

    def _preprocess(self, frame_bgr: np.ndarray) -> Tuple[np.ndarray, float, int, int]:
        """Letterbox identik dengan Ultralytics (center=True, pad=114, RGB float32 [0..1])."""
        h0, w0 = frame_bgr.shape[:2]
        sz = self.imgsz
        r = min(sz / max(1, h0), sz / max(1, w0))
        new_w, new_h = int(round(w0 * r)), int(round(h0 * r))
        dw, dh = (sz - new_w) / 2.0, (sz - new_h) / 2.0

        if (w0, h0) != (new_w, new_h):
            resized = cv2.resize(frame_bgr, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
        else:
            resized = frame_bgr

        top = int(round(dh - 0.1))
        bottom = int(round(dh + 0.1))
        left = int(round(dw - 0.1))
        right = int(round(dw + 0.1))
        padded = cv2.copyMakeBorder(
            resized, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(114, 114, 114)
        )

        # BGR -> RGB, HWC -> CHW, normalize [0..1], contiguous float32
        rgb = padded[:, :, ::-1]
        blob = np.ascontiguousarray(rgb.transpose(2, 0, 1), dtype=np.float32) * (1.0 / 255.0)
        return blob[np.newaxis, ...], r, left, top

    def infer(self, frame_bgr: np.ndarray) -> List[Dict[str, Any]]:
        """
        Menjalankan inferensi pose pada 1 frame BGR.
        Mengembalikan daftar deteksi terurut berdasarkan confidence (maksimal max_persons):
          [{'bbox': np.ndarray(4,), 'score': float, 'cls': int,
            'keypoints': np.ndarray(K, 2), 'confidences': np.ndarray(K,)}]
        """
        h0, w0 = frame_bgr.shape[:2]
        blob, r, left, top = self._preprocess(frame_bgr)
        raw_out = self.session.run([self.output_name], {self.input_name: blob})[0]

        # Bentuk standar YOLOv11-Pose ONNX: [1, C, N] -> transpose jadi [N, C]
        pred = raw_out[0].T
        cls_end = 4 + self.num_classes
        cls_scores = pred[:, 4:cls_end]

        if self.num_classes == 1:
            best_conf = cls_scores[:, 0]
            best_cls = np.zeros(len(pred), dtype=np.int32)
        else:
            best_cls = np.argmax(cls_scores, axis=1)
            best_conf = cls_scores[np.arange(len(pred)), best_cls]

        mask = best_conf >= self.conf_thresh
        if not np.any(mask):
            return []

        pred_f = pred[mask]
        scores_f = best_conf[mask].astype(np.float32)
        cls_f = best_cls[mask]

        # Konversi cx, cy, w, h -> x1, y1, x2, y2 pada koordinat gambar asli
        inv_r = 1.0 / max(1e-6, r)
        cx, cy, bw, bh = pred_f[:, 0], pred_f[:, 1], pred_f[:, 2], pred_f[:, 3]
        half_w, half_h = bw * 0.5, bh * 0.5
        x1 = np.clip((cx - half_w - left) * inv_r, 0.0, float(w0))
        y1 = np.clip((cy - half_h - top) * inv_r, 0.0, float(h0))
        x2 = np.clip((cx + half_w - left) * inv_r, 0.0, float(w0))
        y2 = np.clip((cy + half_h - top) * inv_r, 0.0, float(h0))
        boxes = np.stack([x1, y1, x2, y2], axis=1)

        keep = _nms_xyxy(boxes, scores_f, iou_thresh=self.iou_thresh)[: self.max_persons]
        detections: List[Dict[str, Any]] = []

        for idx in keep:
            kpt_raw = pred_f[idx, cls_end:].reshape(self.num_kpts, self.kpt_dims)
            kpts_xy = np.empty((self.num_kpts, 2), dtype=np.float32)
            kpts_xy[:, 0] = (kpt_raw[:, 0] - left) * inv_r
            kpts_xy[:, 1] = (kpt_raw[:, 1] - top) * inv_r
            if self.kpt_dims >= 3:
                kpts_conf = kpt_raw[:, 2].astype(np.float32)
            else:
                kpts_conf = np.ones(self.num_kpts, dtype=np.float32)

            detections.append({
                "bbox": boxes[idx],
                "score": float(scores_f[idx]),
                "cls": int(cls_f[idx]),
                "keypoints": kpts_xy,
                "confidences": kpts_conf,
            })

        return detections
