import { useCallback, useEffect, useRef, useState } from 'react';
import { OneEuroKeypointFilter } from '../engine/OneEuroFilter';
import type {
  ExerciseMode,
  NormalizedKeypoint,
  PersonTelemetry,
  TelemetryPacket,
  WebSocketServerMessage,
} from '../engine/types';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'unauthorized';

// Kode close WebSocket kustom dari server: token/PIN salah atau kosong.
const CLOSE_UNAUTHORIZED = 4401;
const IN_FLIGHT_STALE_MS = 2500;
const FPS_WINDOW_SIZE = 15;

interface UsePoseWebSocketResult {
  status: ConnectionStatus;
  activeMode: ExerciseMode;
  persons: PersonTelemetry[];
  fps: number;
  rttMs: number;
  inferMs: number;
  canSendFrame: () => boolean;
  sendFrame: (jpegBuffer: ArrayBuffer) => boolean;
  queueOrSendFrame: (jpegBuffer: ArrayBuffer) => boolean;
  setMode: (mode: ExerciseMode) => void;
  resetReps: () => void;
  lockTarget: (nx: number, ny: number) => void;
  unlockTarget: () => void;
}

/**
 * Menambahkan header 8-byte uint64 little-endian timestamp (ms) di depan JPEG.
 * Didukung langsung oleh apps/api/main.py dan deploy/huggingface/app/main.py
 * agar client bisa mengukur RTT nyata dan membuang paket out-of-order.
 */
function packTimestampedJpeg(jpegBuffer: ArrayBuffer, tsMs: number): ArrayBuffer {
  const src = new Uint8Array(jpegBuffer);
  const out = new Uint8Array(8 + src.byteLength);
  const view = new DataView(out.buffer);
  const low = tsMs >>> 0;
  const high = Math.floor(tsMs / 0x100000000) >>> 0;
  view.setUint32(0, low, true);
  view.setUint32(4, high, true);
  out.set(src, 8);
  return out.buffer;
}

function appendSessionQuery(rawUrl: string, sessionId?: string): string {
  const base = rawUrl.trim();
  const sid = (sessionId ?? '').trim();
  if (!base || !sid || base.includes('session_id=')) {
    return base;
  }
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}session_id=${encodeURIComponent(sid)}`;
}

export function usePoseWebSocket(
  wsUrl: string,
  token?: string,
  sessionId?: string,
  enabled = true,
): UsePoseWebSocketResult {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [activeMode, setActiveMode] = useState<ExerciseMode>('PUSH-UP');
  const [persons, setPersons] = useState<PersonTelemetry[]>([]);
  const [fps, setFps] = useState<number>(0);
  const [rttMs, setRttMs] = useState<number>(0);
  const [inferMs, setInferMs] = useState<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  // Sliding-window pipelining: map ts -> waktu kirim lokal (ms)
  const inFlightMapRef = useRef<Map<number, number>>(new Map());
  const pendingFrameRef = useRef<ArrayBuffer | null>(null);
  const lastIssuedTsRef = useRef<number>(0);
  const lastAppliedTsRef = useRef<number>(0);
  const rttEwmaRef = useRef<number>(40);
  const recvTimestampsRef = useRef<number[]>([]);
  const filtersRef = useRef<Map<number, OneEuroKeypointFilter>>(new Map());

  const getMaxInFlight = useCallback((): number => {
    const ewma = rttEwmaRef.current;
    if (ewma >= 280) {
      // Cloud lintas benua (RTT 280-450ms, mis. HF US/EU): 8 slot -> ~18-20 FPS
      return 8;
    }
    if (ewma >= 140) {
      // Cloud regional (RTT 140-280ms): 5 frame paralel -> 18-25 FPS
      return 5;
    }
    if (ewma >= 60) {
      return 3;
    }
    // LAN / USB (RTT < 60ms): cukup 2 slot agar respons instan tanpa antrean
    return 2;
  }, []);

  const pruneStaleInFlight = useCallback((now: number) => {
    const map = inFlightMapRef.current;
    for (const [ts, sentAt] of map.entries()) {
      if (now - sentAt > IN_FLIGHT_STALE_MS) {
        map.delete(ts);
      }
    }
  }, []);

  const dispatchBuffer = useCallback((ws: WebSocket, jpegBuffer: ArrayBuffer): boolean => {
    if (ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    const now = Date.now();
    const ts = Math.max(now, lastIssuedTsRef.current + 1);
    lastIssuedTsRef.current = ts;
    inFlightMapRef.current.set(ts, now);
    ws.send(packTimestampedJpeg(jpegBuffer, ts));
    return true;
  }, []);

  const flushPending = useCallback(
    (ws: WebSocket) => {
      const now = Date.now();
      pruneStaleInFlight(now);
      if (
        pendingFrameRef.current &&
        ws.readyState === WebSocket.OPEN &&
        inFlightMapRef.current.size < getMaxInFlight()
      ) {
        const nextFrame = pendingFrameRef.current;
        pendingFrameRef.current = null;
        dispatchBuffer(ws, nextFrame);
      }
    },
    [dispatchBuffer, getMaxInFlight, pruneStaleInFlight],
  );

  const smoothPersons = useCallback((rawPersons: PersonTelemetry[]): PersonTelemetry[] => {
    const now = Date.now();
    const activeIds = new Set<number>();

    const smoothed = rawPersons.map(person => {
      activeIds.add(person.track_id);
      let filter = filtersRef.current.get(person.track_id);
      if (!filter) {
        filter = new OneEuroKeypointFilter(1.2, 0.02);
        filtersRef.current.set(person.track_id, filter);
      }

      const flat: number[] = [];
      for (const kp of person.keypoints) {
        flat.push(kp[0], kp[1]);
      }
      const filtered = filter.filterFlat(flat, now);
      const nextKpts: NormalizedKeypoint[] = person.keypoints.map((kp, i) => [
        kp[2] >= 0.35 ? filtered[i * 2] : kp[0],
        kp[2] >= 0.35 ? filtered[i * 2 + 1] : kp[1],
        kp[2],
      ]);

      return { ...person, keypoints: nextKpts };
    });

    for (const tid of filtersRef.current.keys()) {
      if (!activeIds.has(tid)) {
        filtersRef.current.delete(tid);
      }
    }
    return smoothed;
  }, []);

  useEffect(() => {
    if (!enabled) {
      inFlightMapRef.current.clear();
      pendingFrameRef.current = null;
      recvTimestampsRef.current = [];
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setStatus('disconnected');
      setPersons([]);
      setFps(0);
      return;
    }

    let closedByUser = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const targetUrl = appendSessionQuery(wsUrl, sessionId);
      if (closedByUser || !targetUrl) {
        return;
      }

      setStatus('connecting');
      inFlightMapRef.current.clear();
      pendingFrameRef.current = null;
      lastAppliedTsRef.current = 0;
      recvTimestampsRef.current = [];

      const cleanToken = (token ?? '').trim();
      const ws = cleanToken
        ? new WebSocket(targetUrl, null, {
            headers: { Authorization: `Bearer ${cleanToken}` },
          })
        : new WebSocket(targetUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!closedByUser) {
          setStatus('connected');
        }
      };

      ws.onmessage = event => {
        if (typeof event.data !== 'string') {
          return;
        }
        try {
          const msg = JSON.parse(event.data) as WebSocketServerMessage;
          if (msg.type === 'connected' || msg.type === 'mode_updated') {
            setActiveMode(msg.active_mode);
          } else if (msg.type === 'dropped') {
            // Server membuang frame antrean lama: bebaskan slot sliding window segera
            if (typeof msg.ts === 'number') {
              inFlightMapRef.current.delete(msg.ts);
            }
            flushPending(ws);
          } else if (msg.type === 'telemetry') {
            const packet = msg as TelemetryPacket;
            const now = Date.now();

            let sentAt: number | undefined;
            if (typeof packet.ts === 'number') {
              sentAt = inFlightMapRef.current.get(packet.ts);
              inFlightMapRef.current.delete(packet.ts);
            } else {
              const firstKey = inFlightMapRef.current.keys().next().value;
              if (typeof firstKey === 'number') {
                sentAt = inFlightMapRef.current.get(firstKey);
                inFlightMapRef.current.delete(firstKey);
              }
            }

            if (typeof sentAt === 'number') {
              const measuredRtt = Math.max(0, now - sentAt);
              rttEwmaRef.current = rttEwmaRef.current * 0.75 + measuredRtt * 0.25;
              setRttMs(Math.round(measuredRtt));
            }

            // Segera isi slot sliding window yang baru kosong
            flushPending(ws);

            // Buang paket yang datang terlambat (out-of-order)
            if (typeof packet.ts === 'number') {
              if (packet.ts < lastAppliedTsRef.current) {
                return;
              }
              lastAppliedTsRef.current = packet.ts;
            }

            // Hitung FPS tampilan aktual di ponsel (window 15 paket terakhir)
            const stamps = recvTimestampsRef.current;
            stamps.push(now);
            if (stamps.length > FPS_WINDOW_SIZE) {
              stamps.shift();
            }
            if (stamps.length >= 2) {
              const elapsedSec = (stamps[stamps.length - 1] - stamps[0]) / 1000;
              if (elapsedSec > 0.01) {
                setFps(Math.round(((stamps.length - 1) / elapsedSec) * 10) / 10);
              }
            } else {
              setFps(packet.fps ?? 0);
            }

            if (typeof packet.infer_ms === 'number') {
              setInferMs(Math.round(packet.infer_ms));
            }
            setActiveMode(packet.active_mode);
            setPersons(smoothPersons(packet.persons ?? []));
          } else if (msg.type === 'reset_done') {
            setPersons([]);
          }
        } catch {
          inFlightMapRef.current.clear();
        }
      };

      ws.onerror = () => {
        inFlightMapRef.current.clear();
        pendingFrameRef.current = null;
      };

      ws.onclose = event => {
        inFlightMapRef.current.clear();
        pendingFrameRef.current = null;
        if (closedByUser) {
          return;
        }
        if (event.code === CLOSE_UNAUTHORIZED) {
          // Token salah: jangan reconnect terus-menerus, tunggu pengguna memperbaiki token.
          setStatus('unauthorized');
          return;
        }
        setStatus('disconnected');
        reconnectTimer = setTimeout(connect, 1800);
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [enabled, wsUrl, token, sessionId, smoothPersons, flushPending]);

  const canSendFrame = useCallback((): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    pruneStaleInFlight(Date.now());
    return inFlightMapRef.current.size < getMaxInFlight();
  }, [getMaxInFlight, pruneStaleInFlight]);

  const sendFrame = useCallback(
    (jpegBuffer: ArrayBuffer): boolean => {
      if (!canSendFrame()) {
        return false;
      }
      const ws = wsRef.current;
      if (!ws) {
        return false;
      }
      return dispatchBuffer(ws, jpegBuffer);
    },
    [canSendFrame, dispatchBuffer],
  );

  const queueOrSendFrame = useCallback(
    (jpegBuffer: ArrayBuffer): boolean => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return false;
      }
      if (canSendFrame()) {
        pendingFrameRef.current = null;
        return dispatchBuffer(ws, jpegBuffer);
      }
      pendingFrameRef.current = jpegBuffer;
      return true;
    },
    [canSendFrame, dispatchBuffer],
  );

  const setMode = useCallback((mode: ExerciseMode) => {
    setActiveMode(mode);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'set_mode', mode }));
    }
  }, []);

  const resetReps = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'reset' }));
    }
  }, []);

  const lockTarget = useCallback((nx: number, ny: number) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'lock_target', x: nx, y: ny }));
    }
  }, []);

  const unlockTarget = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'unlock_target' }));
    }
  }, []);

  return {
    status,
    activeMode,
    persons,
    fps,
    rttMs,
    inferMs,
    canSendFrame,
    sendFrame,
    queueOrSendFrame,
    setMode,
    resetReps,
    lockTarget,
    unlockTarget,
  };
}
