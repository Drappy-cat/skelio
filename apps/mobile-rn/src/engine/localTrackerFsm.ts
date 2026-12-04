/**
 * Porting 1:1 dari deploy/huggingface/skelio_server/tracker_fsm.py untuk inferensi On-Device.
 * Menjaga paritas penuh sudut sendi, ambang batas Push-up / Squat / Sit-up / Auto,
 * perbaikan indeks kaki 13-keypoint, dan format PersonTelemetry[] yang identik dengan server.
 */

import { OneEuroKeypointFilter } from './OneEuroFilter';
import type { LocalRawDetection } from './localPoseBridge';
import type { ExerciseMode, NormalizedKeypoint, PalmPoint, PersonTelemetry } from './types';

interface TrackRecord {
  bbox: [number, number, number, number];
  lastSeenMs: number;
}

function bboxIou(
  a: [number, number, number, number],
  b: [number, number, number, number],
): number {
  const xx1 = Math.max(a[0], b[0]);
  const yy1 = Math.max(a[1], b[1]);
  const xx2 = Math.min(a[2], b[2]);
  const yy2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, xx2 - xx1) * Math.max(0, yy2 - yy1);
  if (inter <= 0) return 0;
  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  return inter / (areaA + areaB - inter + 1e-6);
}

class LightweightPersonTracker {
  private readonly iouThresh: number;
  private readonly maxAgeMs: number;
  private nextId = 1;
  private tracks = new Map<number, TrackRecord>();

  constructor(iouThresh = 0.25, maxAgeMs = 2000) {
    this.iouThresh = iouThresh;
    this.maxAgeMs = maxAgeMs;
  }

  public update(
    detections: LocalRawDetection[],
    nowMs: number,
  ): Array<{ trackId: number; det: LocalRawDetection }> {
    for (const [tid, tr] of this.tracks.entries()) {
      if (nowMs - tr.lastSeenMs > this.maxAgeMs) {
        this.tracks.delete(tid);
      }
    }
    if (detections.length === 0) {
      return [];
    }

    const trackIds = Array.from(this.tracks.keys());
    const assigned: Array<{ trackId: number; det: LocalRawDetection }> = [];
    const usedTracks = new Set<number>();
    const usedDets = new Set<number>();

    const candidates: Array<{ sim: number; tid: number; dIdx: number }> = [];
    for (let dIdx = 0; dIdx < detections.length; dIdx++) {
      const bbox = detections[dIdx].bbox;
      const dcx = 0.5 * (bbox[0] + bbox[2]);
      const dcy = 0.5 * (bbox[1] + bbox[3]);
      const diag = Math.max(1, Math.hypot(bbox[2] - bbox[0], bbox[3] - bbox[1]));
      for (const tid of trackIds) {
        const tb = this.tracks.get(tid)!.bbox;
        const iou = bboxIou(bbox, tb);
        const tcx = 0.5 * (tb[0] + tb[2]);
        const tcy = 0.5 * (tb[1] + tb[3]);
        const distNorm = Math.hypot(dcx - tcx, dcy - tcy) / diag;
        const sim = iou + Math.max(0, 0.35 * (1 - distNorm));
        if (iou >= this.iouThresh || distNorm <= 0.45) {
          candidates.push({ sim, tid, dIdx });
        }
      }
    }

    candidates.sort((a, b) => b.sim - a.sim);
    for (const cand of candidates) {
      if (usedTracks.has(cand.tid) || usedDets.has(cand.dIdx)) continue;
      usedTracks.add(cand.tid);
      usedDets.add(cand.dIdx);
      const det = detections[cand.dIdx];
      this.tracks.set(cand.tid, { bbox: det.bbox, lastSeenMs: nowMs });
      assigned.push({ trackId: cand.tid, det });
    }

    for (let dIdx = 0; dIdx < detections.length; dIdx++) {
      if (usedDets.has(dIdx)) continue;
      const tid = this.nextId++;
      const det = detections[dIdx];
      this.tracks.set(tid, { bbox: det.bbox, lastSeenMs: nowMs });
      assigned.push({ trackId: tid, det });
    }

    assigned.sort((a, b) => b.det.score - a.det.score);
    return assigned;
  }

  public reset(): void {
    this.tracks.clear();
    this.nextId = 1;
  }
}

class PalmCenterTracker {
  private readonly leftFilter = new OneEuroKeypointFilter(0.7, 0.01);
  private readonly rightFilter = new OneEuroKeypointFilter(0.7, 0.01);

  public extractHands(
    kpts: Array<[number, number]>,
    confs: number[],
    invW: number,
    invH: number,
    nowMs: number,
  ): PalmPoint[] {
    const pairs: Array<[number, 'Left' | 'Right', number]> =
      kpts.length === 17
        ? [
            [9, 'Left', 7],
            [10, 'Right', 8],
          ]
        : [
            [4, 'Left', 3],
            [6, 'Right', 5],
          ];

    const out: PalmPoint[] = [];
    const active = new Set<'Left' | 'Right'>();

    for (const [wIdx, label, eIdx] of pairs) {
      if (wIdx < kpts.length && confs[wIdx] >= 0.35) {
        active.add(label);
        const [wx, wy] = kpts[wIdx];
        let px = wx;
        let py = wy - 35;
        if (eIdx < kpts.length && confs[eIdx] >= 0.35) {
          const [ex, ey] = kpts[eIdx];
          const dx = wx - ex;
          const dy = wy - ey;
          const len = Math.max(1e-5, Math.hypot(dx, dy));
          px = wx + (dx / len) * (len * 0.35);
          py = wy + (dy / len) * (len * 0.35);
        }
        const smoother = label === 'Left' ? this.leftFilter : this.rightFilter;
        const smoothed = smoother.filterFlat([px, py], nowMs);
        out.push({
          label,
          wrist: [Math.round(wx * invW * 10000) / 10000, Math.round(wy * invH * 10000) / 10000],
          palm: [
            Math.round(smoothed[0] * invW * 10000) / 10000,
            Math.round(smoothed[1] * invH * 10000) / 10000,
          ],
        });
      }
    }

    if (!active.has('Left')) this.leftFilter.reset();
    if (!active.has('Right')) this.rightFilter.reset();
    return out;
  }
}

interface PersonState {
  smoother: OneEuroKeypointFilter;
  handTracker: PalmCenterTracker;
  repCount: number;
  cleanReps: number;
  currentRepFault: boolean;
  faultStreak: number;
  stage: 'UP' | 'DOWN';
  depthPct: number;
  lastSeenMs: number;
  exerciseMode: ExerciseMode;
  status: string;
  primaryAngle: number;
  postureAngle: number;
}

function createPersonState(nowMs: number, mode: ExerciseMode): PersonState {
  return {
    smoother: new OneEuroKeypointFilter(0.8, 0.005),
    handTracker: new PalmCenterTracker(),
    repCount: 0,
    cleanReps: 0,
    currentRepFault: false,
    faultStreak: 0,
    stage: 'UP',
    depthPct: 0,
    lastSeenMs: nowMs,
    exerciseMode: mode === 'AUTO' ? 'PUSH-UP' : mode,
    status: 'POSISIKAN TUBUH TERLIHAT',
    primaryAngle: 0,
    postureAngle: 0,
  };
}

function calculateAngle(a: [number, number], b: [number, number], c: [number, number]): number {
  const sideA = Math.hypot(b[0] - c[0], b[1] - c[1]);
  const sideC = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const sideB = Math.hypot(a[0] - c[0], a[1] - c[1]);
  if (sideA === 0 || sideC === 0) return 0;
  const rawCos = (sideA * sideA + sideC * sideC - sideB * sideB) / (2 * sideA * sideC);
  const clamped = Math.max(-1, Math.min(1, rawCos));
  return (Math.acos(clamped) * 180) / Math.PI;
}

function skeletonConfig(numKpts: number): {
  limbs: [number, number][];
  idx: {
    shL: number;
    elbL: number;
    wriL: number;
    hipL: number;
    kneL: number;
    ankL: number;
    shR: number;
    elbR: number;
    wriR: number;
    hipR: number;
    kneR: number;
    ankR: number;
  };
} {
  if (numKpts === 17) {
    return {
      limbs: [
        [0, 1], [0, 2], [1, 3], [2, 4],
        [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
        [5, 11], [6, 12], [11, 12],
        [11, 13], [13, 15], [12, 14], [14, 16],
      ],
      idx: {
        shL: 5, elbL: 7, wriL: 9, hipL: 11, kneL: 13, ankL: 15,
        shR: 6, elbR: 8, wriR: 10, hipR: 12, kneR: 14, ankR: 16,
      },
    };
  }
  // 13-keypoint calisthenics (perbaikan indeks kaki: 9=L_Kne, 10=L_Ank, 11=R_Kne, 12=R_Ank)
  return {
    limbs: [
      [0, 1], [0, 2], [1, 2], [1, 3], [3, 4], [2, 5], [5, 6],
      [1, 7], [2, 8], [7, 8], [7, 9], [9, 10], [8, 11], [11, 12],
    ],
    idx: {
      shL: 1, elbL: 3, wriL: 4, hipL: 7, kneL: 9, ankL: 10,
      shR: 2, elbR: 5, wriR: 6, hipR: 8, kneR: 11, ankR: 12,
    },
  };
}

export class LocalSessionPipeline {
  private readonly tracker = new LightweightPersonTracker(0.25, 2000);
  private readonly persons = new Map<number, PersonState>();
  private readonly personTimeoutMs = 5000;
  public activeMode: ExerciseMode;

  constructor(initialMode: ExerciseMode = 'PUSH-UP') {
    this.activeMode = initialMode;
  }

  public setMode(mode: ExerciseMode): void {
    this.activeMode = mode;
  }

  public resetReps(): void {
    for (const p of this.persons.values()) {
      p.repCount = 0;
      p.cleanReps = 0;
      p.currentRepFault = false;
      p.faultStreak = 0;
      p.stage = 'UP';
      p.depthPct = 0;
    }
  }

  public resetAll(): void {
    this.persons.clear();
    this.tracker.reset();
  }

  private detectExerciseAuto(kpts: Array<[number, number]>, confs: number[]): ExerciseMode {
    const sh = kpts.length === 17 ? 5 : 1;
    const hip = kpts.length === 17 ? 11 : 7;
    const kne = kpts.length === 17 ? 13 : 9;
    if (confs[sh] > 0.4 && confs[hip] > 0.4) {
      const dx = Math.abs(kpts[sh][0] - kpts[hip][0]);
      const dy = Math.abs(kpts[sh][1] - kpts[hip][1]);
      if (dy > dx * 1.3) return 'SQUAT';
      if (kpts[sh][1] > kpts[kne][1] - 30) return 'SIT-UP';
      return 'PUSH-UP';
    }
    return 'PUSH-UP';
  }

  private evaluatePerson(
    kpts: Array<[number, number]>,
    confs: number[],
    w: number,
    h: number,
    pstate: PersonState,
  ): [number, number][] {
    const { limbs, idx } = skeletonConfig(kpts.length);

    const isValid = (i: number): boolean => {
      if (i >= kpts.length || confs[i] < 0.35) return false;
      const [x, y] = kpts[i];
      return x >= 2 && x < w - 2 && y >= 2 && y < h - 2;
    };

    const currMode: ExerciseMode =
      this.activeMode === 'AUTO' ? this.detectExerciseAuto(kpts, confs) : this.activeMode;
    pstate.exerciseMode = currMode;

    let status = 'POSISIKAN TUBUH TERLIHAT';
    let primaryAngle = 0;
    let postureAngle = 0;

    if (currMode === 'PUSH-UP') {
      const elbowAngles: number[] = [];
      if (isValid(idx.shL) && isValid(idx.elbL) && isValid(idx.wriL)) {
        elbowAngles.push(calculateAngle(kpts[idx.shL], kpts[idx.elbL], kpts[idx.wriL]));
      }
      if (isValid(idx.shR) && isValid(idx.elbR) && isValid(idx.wriR)) {
        elbowAngles.push(calculateAngle(kpts[idx.shR], kpts[idx.elbR], kpts[idx.wriR]));
      }

      if (elbowAngles.length > 0) {
        primaryAngle = elbowAngles.reduce((a, b) => a + b, 0) / elbowAngles.length;
        pstate.depthPct = Math.max(0, Math.min(100, ((160 - primaryAngle) / 75) * 100));

        if (primaryAngle < 90 && pstate.stage === 'UP') {
          pstate.stage = 'DOWN';
        }
        if (primaryAngle > 150 && pstate.stage === 'DOWN') {
          pstate.stage = 'UP';
          pstate.repCount += 1;
          if (!pstate.currentRepFault) {
            pstate.cleanReps += 1;
          }
          pstate.currentRepFault = false;
          pstate.faultStreak = 0;
        } else if (pstate.stage === 'UP' && primaryAngle >= 150) {
          pstate.currentRepFault = false;
          pstate.faultStreak = 0;
        }
      }

      let postureTri: [number, number, number] | null = null;
      if (isValid(idx.shL) && isValid(idx.hipL)) {
        const refL = isValid(idx.ankL) ? idx.ankL : isValid(idx.kneL) ? idx.kneL : null;
        if (refL !== null) postureTri = [idx.shL, idx.hipL, refL];
      }
      if (!postureTri && isValid(idx.shR) && isValid(idx.hipR)) {
        const refR = isValid(idx.ankR) ? idx.ankR : isValid(idx.kneR) ? idx.kneR : null;
        if (refR !== null) postureTri = [idx.shR, idx.hipR, refR];
      }

      if (postureTri) {
        const [pSh, pHip, pLeg] = postureTri;
        postureAngle = calculateAngle(kpts[pSh], kpts[pHip], kpts[pLeg]);
        const inActiveRep = pstate.stage === 'DOWN' || (primaryAngle > 0 && primaryAngle < 135);
        if (postureAngle > 160) {
          status = 'POSTUR SEMPURNA';
          pstate.faultStreak = 0;
        } else if (postureAngle > 148) {
          status = 'POSTUR BAIK';
          pstate.faultStreak = 0;
        } else {
          status = 'PINGGUL TERLALU TURUN!';
          if (inActiveRep) {
            pstate.faultStreak += 1;
            if (pstate.faultStreak >= 4) {
              pstate.currentRepFault = true;
            }
          }
        }
      }
    } else if (currMode === 'SQUAT') {
      const kneeAngles: number[] = [];
      if (isValid(idx.hipL) && isValid(idx.kneL) && isValid(idx.ankL)) {
        kneeAngles.push(calculateAngle(kpts[idx.hipL], kpts[idx.kneL], kpts[idx.ankL]));
      }
      if (isValid(idx.hipR) && isValid(idx.kneR) && isValid(idx.ankR)) {
        kneeAngles.push(calculateAngle(kpts[idx.hipR], kpts[idx.kneR], kpts[idx.ankR]));
      }

      if (kneeAngles.length > 0) {
        primaryAngle = kneeAngles.reduce((a, b) => a + b, 0) / kneeAngles.length;
        pstate.depthPct = Math.max(0, Math.min(100, ((165 - primaryAngle) / 70) * 100));

        if (primaryAngle < 100 && pstate.stage === 'UP') {
          pstate.stage = 'DOWN';
        }
        if (primaryAngle > 155 && pstate.stage === 'DOWN') {
          pstate.stage = 'UP';
          pstate.repCount += 1;
          if (!pstate.currentRepFault) {
            pstate.cleanReps += 1;
          }
          pstate.currentRepFault = false;
          pstate.faultStreak = 0;
        } else if (pstate.stage === 'UP' && primaryAngle >= 155) {
          pstate.currentRepFault = false;
          pstate.faultStreak = 0;
        }
      }

      let squatTri: [number, number, number] | null = null;
      if (isValid(idx.shL) && isValid(idx.hipL) && isValid(idx.kneL)) {
        squatTri = [idx.shL, idx.hipL, idx.kneL];
      } else if (isValid(idx.shR) && isValid(idx.hipR) && isValid(idx.kneR)) {
        squatTri = [idx.shR, idx.hipR, idx.kneR];
      }

      if (squatTri) {
        const [sSh, sHip, sKne] = squatTri;
        postureAngle = calculateAngle(kpts[sSh], kpts[sHip], kpts[sKne]);
        const inActiveRep = pstate.stage === 'DOWN' || (primaryAngle > 0 && primaryAngle < 140);
        if (postureAngle > 65) {
          status = 'SQUAT BAGUS (DADA TEGAK)';
          pstate.faultStreak = 0;
        } else {
          status = 'BUNGKUK! TEGAKKAN DADA';
          if (inActiveRep) {
            pstate.faultStreak += 1;
            if (pstate.faultStreak >= 4) {
              pstate.currentRepFault = true;
            }
          }
        }
      }
    } else if (currMode === 'SIT-UP') {
      const situpAngles: number[] = [];
      if (isValid(idx.shL) && isValid(idx.hipL) && isValid(idx.kneL)) {
        situpAngles.push(calculateAngle(kpts[idx.shL], kpts[idx.hipL], kpts[idx.kneL]));
      }
      if (isValid(idx.shR) && isValid(idx.hipR) && isValid(idx.kneR)) {
        situpAngles.push(calculateAngle(kpts[idx.shR], kpts[idx.hipR], kpts[idx.kneR]));
      }

      if (situpAngles.length > 0) {
        primaryAngle = situpAngles.reduce((a, b) => a + b, 0) / situpAngles.length;
        pstate.depthPct = Math.max(0, Math.min(100, ((130 - primaryAngle) / 75) * 100));

        if (primaryAngle < 65 && pstate.stage === 'DOWN') {
          pstate.stage = 'UP';
          pstate.repCount += 1;
          pstate.cleanReps += 1;
        }
        if (primaryAngle > 125 && pstate.stage === 'UP') {
          pstate.stage = 'DOWN';
        }
        status =
          pstate.stage === 'UP'
            ? 'KONTRAKSI PENUH (SEMPURNA)'
            : 'REBAH / PERSIAPAN NAIK';
      }
    }

    pstate.status = status;
    pstate.primaryAngle = primaryAngle;
    pstate.postureAngle = postureAngle;
    return limbs;
  }

  public processDetections(
    detections: LocalRawDetection[],
    frameW: number,
    frameH: number,
    nowMs = Date.now(),
  ): PersonTelemetry[] {
    const tracked = this.tracker.update(detections, nowMs);
    const invW = 1 / Math.max(1, frameW);
    const invH = 1 / Math.max(1, frameH);
    const out: PersonTelemetry[] = [];

    for (let rank = 0; rank < tracked.length; rank++) {
      const { trackId, det } = tracked[rank];
      let pstate = this.persons.get(trackId);
      if (!pstate) {
        pstate = createPersonState(nowMs, this.activeMode);
        this.persons.set(trackId, pstate);
      }
      pstate.lastSeenMs = nowMs;

      const flatRaw: number[] = [];
      const confs: number[] = [];
      for (const pt of det.keypoints) {
        flatRaw.push(pt[0], pt[1]);
        confs.push(pt[2]);
      }

      const flatSmooth = pstate.smoother.filterFlat(flatRaw, nowMs);
      const smoothedKpts: Array<[number, number]> = [];
      for (let i = 0; i < confs.length; i++) {
        smoothedKpts.push([flatSmooth[i * 2], flatSmooth[i * 2 + 1]]);
      }

      const palms = pstate.handTracker.extractHands(smoothedKpts, confs, invW, invH, nowMs);
      const limbs = this.evaluatePerson(smoothedKpts, confs, frameW, frameH, pstate);

      const normKpts: NormalizedKeypoint[] = smoothedKpts.map((pt, i) => [
        Math.round(pt[0] * invW * 10000) / 10000,
        Math.round(pt[1] * invH * 10000) / 10000,
        Math.round(confs[i] * 1000) / 1000,
      ]);

      out.push({
        track_id: trackId,
        rank: rank + 1,
        rep_count: pstate.repCount,
        clean_reps: pstate.cleanReps,
        bad_reps: Math.max(0, pstate.repCount - pstate.cleanReps),
        depth_pct: Math.round(pstate.depthPct * 10) / 10,
        stage: pstate.stage,
        status: pstate.status,
        primary_angle: Math.round(pstate.primaryAngle * 10) / 10,
        posture_angle: Math.round(pstate.postureAngle * 10) / 10,
        exercise: pstate.exerciseMode,
        edges: limbs,
        keypoints: normKpts,
        palms,
      });
    }

    for (const [tid, ps] of this.persons.entries()) {
      if (nowMs - ps.lastSeenMs > this.personTimeoutMs) {
        this.persons.delete(tid);
      }
    }

    return out;
  }
}
