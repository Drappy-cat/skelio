import { useCallback, useEffect, useRef, useState } from 'react';
import {
  localPoseBridge,
  type LocalModelCacheInfo,
} from '../engine/localPoseBridge';
import { LocalSessionPipeline } from '../engine/localTrackerFsm';
import type { ExerciseMode, PersonTelemetry } from '../engine/types';

export type LocalEngineStatus = 'idle' | 'loading' | 'ready' | 'error';

const FPS_WINDOW_SIZE = 15;

export interface UseLocalPoseEngineResult {
  status: LocalEngineStatus;
  errorMessage: string | null;
  activeMode: ExerciseMode;
  persons: PersonTelemetry[];
  fps: number;
  inferMs: number;
  cacheInfo: LocalModelCacheInfo | null;
  processFrameFile: (filePath: string) => Promise<void>;
  setMode: (mode: ExerciseMode) => void;
  resetReps: () => void;
  lockTarget: (nx: number, ny: number) => void;
  unlockTarget: () => void;
  refreshCacheInfo: () => Promise<LocalModelCacheInfo | null>;
  syncFromServer: (baseUrl: string, token?: string) => Promise<LocalModelCacheInfo>;
}

export function useLocalPoseEngine(enabled: boolean): UseLocalPoseEngineResult {
  const [status, setStatus] = useState<LocalEngineStatus>(enabled ? 'loading' : 'idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<ExerciseMode>('PUSH-UP');
  const [persons, setPersons] = useState<PersonTelemetry[]>([]);
  const [fps, setFps] = useState<number>(0);
  const [inferMs, setInferMs] = useState<number>(0);
  const [cacheInfo, setCacheInfo] = useState<LocalModelCacheInfo | null>(null);

  const pipelineRef = useRef<LocalSessionPipeline>(new LocalSessionPipeline('PUSH-UP'));
  const timestampsRef = useRef<number[]>([]);
  const busyRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    if (!enabled) {
      setStatus('idle');
      setPersons([]);
      setFps(0);
      timestampsRef.current = [];
      return;
    }

    if (!localPoseBridge.isAvailable()) {
      setStatus('error');
      setErrorMessage('Engine ONNX lokal belum tersedia pada build ini.');
      return;
    }

    setStatus('loading');
    setErrorMessage(null);
    timestampsRef.current = [];

    localPoseBridge
      .initModel()
      .then(info => {
        if (cancelled) return;
        setCacheInfo(info);
        setStatus('ready');
      })
      .catch(err => {
        if (cancelled) return;
        setStatus('error');
        setErrorMessage(err?.message ?? 'Gagal memuat model ONNX lokal.');
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const processFrameFile = useCallback(async (filePath: string) => {
    if (busyRef.current || !filePath) {
      return;
    }
    busyRef.current = true;
    try {
      // Deteksi hingga 4 kandidat di belakang layar agar Sticky Target Lock bisa mengunci 1 atlet tanpa lompat
      const res = await localPoseBridge.inferFile(filePath, 0.35, 0.55, 4);
      const now = Date.now();
      const telemetry =
        res.frameW > 0 && res.frameH > 0
          ? pipelineRef.current.processDetections(res.detections ?? [], res.frameW, res.frameH, now)
          : [];

      const stamps = timestampsRef.current;
      stamps.push(now);
      if (stamps.length > FPS_WINDOW_SIZE) {
        stamps.shift();
      }
      if (stamps.length >= 2) {
        const spanSec = (stamps[stamps.length - 1] - stamps[0]) / 1000;
        if (spanSec > 0.01) {
          setFps(Math.round(((stamps.length - 1) / spanSec) * 10) / 10);
        }
      }

      setInferMs(Math.round(res.inferMs));
      setActiveMode(pipelineRef.current.activeMode);
      setPersons(telemetry);
    } finally {
      busyRef.current = false;
    }
  }, []);

  const setMode = useCallback((mode: ExerciseMode) => {
    pipelineRef.current.setMode(mode);
    setActiveMode(mode);
  }, []);

  const resetReps = useCallback(() => {
    pipelineRef.current.resetReps();
    setPersons(prev =>
      prev.map(p => ({
        ...p,
        rep_count: 0,
        clean_reps: 0,
        bad_reps: 0,
        depth_pct: 0,
        stage: 'UP',
      })),
    );
  }, []);

  const lockTarget = useCallback((nx: number, ny: number) => {
    pipelineRef.current.lockAtPoint(nx, ny);
  }, []);

  const unlockTarget = useCallback(() => {
    pipelineRef.current.unlockTarget();
  }, []);

  const refreshCacheInfo = useCallback(async (): Promise<LocalModelCacheInfo | null> => {
    const info = await localPoseBridge.getCacheInfo();
    if (info) {
      setCacheInfo(info);
    }
    return info;
  }, []);

  const syncFromServer = useCallback(
    async (baseUrl: string, token = ''): Promise<LocalModelCacheInfo> => {
      const info = await localPoseBridge.syncModelFromServer(baseUrl, token);
      setCacheInfo(info);
      setStatus('ready');
      setErrorMessage(null);
      return info;
    },
    [],
  );

  return {
    status,
    errorMessage,
    activeMode,
    persons,
    fps,
    inferMs,
    cacheInfo,
    processFrameFile,
    setMode,
    resetReps,
    lockTarget,
    unlockTarget,
    refreshCacheInfo,
    syncFromServer,
  };
}
