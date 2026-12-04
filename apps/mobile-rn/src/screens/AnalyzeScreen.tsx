import React, { useEffect, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import type { Image as NitroImage } from 'react-native-nitro-image';
import {
  Camera,
  type CameraRef,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import { AppIcon } from '../components/AppIcon';
import { AppShell } from '../components/AppShell';
import { ServerConfigModal } from '../components/ServerConfigModal';
import { SkeletonOverlay } from '../components/SkeletonOverlay';
import { authHeaders, wsToHttpBase } from '../engine/serverUrl';
import { systemBridge } from '../engine/systemBridge';
import { useLocalPoseEngine } from '../hooks/useLocalPoseEngine';
import { usePoseWebSocket } from '../hooks/usePoseWebSocket';
import {
  backendModeToLabel,
  labelToBackendMode,
  useApp,
  type ExerciseLabel,
  type SessionRecord,
} from '../state/AppContext';
import { palette, radius, touch, typeScale } from '../theme/tokens';

const EXERCISE_CHOICES: ExerciseLabel[] = ['Push-up', 'Sit-up', 'Squat', 'Auto'];
const TARGET_STREAM_WIDTH = 256;
const JPEG_QUALITY = 45;
const LOCAL_JPEG_QUALITY = 65;

const sleep = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(() => resolve(), ms));

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export const AnalyzeScreen: React.FC = () => {
  const {
    selectedExercise,
    setSelectedExercise,
    settings,
    updateSettings,
    saveSession,
    go,
    t,
  } = useApp();

  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const { hasPermission, requestPermission } = useCameraPermission();
  const [cameraPos, setCameraPos] = useState<'front' | 'back'>('front');
  const device = useCameraDevice(cameraPos);

  const [showSkeleton, setShowSkeleton] = useState(true);
  const [panelVisible, setPanelVisible] = useState(true);
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });

  const [sessionRunning, setSessionRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [tapMarker, setTapMarker] = useState<{ x: number; y: number } | null>(null);

  const cameraRef = useRef<CameraRef>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionIdRef = useRef<string>(
    `mob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
  );
  const rttRef = useRef<number>(0);
  const frameSlotRef = useRef<number>(0);
  const prevRepRef = useRef<number>(0);
  const prevCleanRef = useRef<number>(0);
  const angleSamplesRef = useRef<number[]>([]);
  const depthSamplesRef = useRef<number[]>([]);

  const isLocal = settings.inferenceMode === 'local';

  const localEngine = useLocalPoseEngine(isLocal);
  const wsEngine = usePoseWebSocket(
    settings.wsUrl,
    settings.apiToken,
    sessionIdRef.current,
    !isLocal,
  );

  const activeMode = isLocal ? localEngine.activeMode : wsEngine.activeMode;
  const persons = isLocal ? localEngine.persons : wsEngine.persons;
  const fps = isLocal ? localEngine.fps : wsEngine.fps;
  const inferMs = isLocal ? localEngine.inferMs : wsEngine.inferMs;
  const rttMs = isLocal ? 0 : wsEngine.rttMs;
  const status = wsEngine.status;
  const engineReady = isLocal
    ? localEngine.status === 'ready'
    : wsEngine.status === 'connected';
  const setMode = isLocal ? localEngine.setMode : wsEngine.setMode;
  const resetReps = isLocal ? localEngine.resetReps : wsEngine.resetReps;
  const lockTarget = isLocal ? localEngine.lockTarget : wsEngine.lockTarget;
  const unlockTarget = isLocal ? localEngine.unlockTarget : wsEngine.unlockTarget;

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
      }
    };
  }, []);

  const handleCameraTap = (e: GestureResponderEvent) => {
    if (viewport.width <= 0 || viewport.height <= 0) return;
    const { locationX, locationY } = e.nativeEvent;
    const nx = Math.max(0, Math.min(1, locationX / viewport.width));
    const ny = Math.max(0, Math.min(1, locationY / viewport.height));
    lockTarget(nx, ny);
    setTapMarker({ x: locationX, y: locationY });
    if (tapTimerRef.current) {
      clearTimeout(tapTimerRef.current);
    }
    tapTimerRef.current = setTimeout(() => setTapMarker(null), 1100);
    if (settings.vibration) {
      try {
        Vibration.vibrate(25);
      } catch {}
    }
  };

  useEffect(() => {
    rttRef.current = rttMs;
  }, [rttMs]);

  useEffect(() => {
    if (!hasPermission) {
      requestPermission();
    }
  }, [hasPermission, requestPermission]);

  // Sinkronisasi pilihan olahraga dari Beranda ke engine aktif (Lokal atau Server)
  useEffect(() => {
    if (engineReady) {
      setMode(labelToBackendMode(selectedExercise));
    }
  }, [engineReady, selectedExercise, setMode]);

  // Timer sesi aktif nyata
  useEffect(() => {
    if (!sessionRunning) return;
    const id = setInterval(() => {
      setElapsedSec(prev => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [sessionRunning]);

  // Capture loop hybrid:
  // - Mode Lokal (On-Device): resize max(w,h)=256 -> simpan ke cache JPEG ping-pong -> ONNX Runtime Kotlin (0ms network lag)
  // - Mode Server (Cloud/LAN): resize 256px -> JPEG Q45 -> WebSocket sliding-window pipelining
  const localFramePath0 = localEngine.cacheInfo?.framePath0 ?? '';
  const localFramePath1 = localEngine.cacheInfo?.framePath1 ?? '';
  const processLocalFrame = localEngine.processFrameFile;
  const queueOrSendWsFrame = wsEngine.queueOrSendFrame;

  useEffect(() => {
    if (!hasPermission || !device || !previewReady || !engineReady) {
      return;
    }
    let cancelled = false;

    const loop = async () => {
      let inflightLocalInfer: Promise<void> | null = null;
      while (!cancelled) {
        if (!cameraRef.current) {
          await sleep(16);
          continue;
        }
        const frameStart = Date.now();
        let rawImage: NitroImage | null = null;
        let resizedImage: NitroImage | null = null;
        try {
          rawImage = await cameraRef.current.takeSnapshot();
          if (cancelled) break;

          if (isLocal && localFramePath0) {
            const maxDim = Math.max(1, rawImage.width, rawImage.height);
            const scale = TARGET_STREAM_WIDTH / maxDim;
            const targetW = Math.max(96, Math.round(rawImage.width * scale));
            const targetH = Math.max(96, Math.round(rawImage.height * scale));
            resizedImage = await rawImage.resizeAsync(targetW, targetH);
            const slot = frameSlotRef.current;
            frameSlotRef.current = slot === 0 ? 1 : 0;
            const targetPath = slot === 0 || !localFramePath1 ? localFramePath0 : localFramePath1;
            await resizedImage.saveToFileAsync(targetPath, 'jpg', LOCAL_JPEG_QUALITY);

            // Bebaskan memori native kamera segera sebelum menunggu inferensi slot sebelumnya
            try {
              resizedImage.dispose();
            } catch {}
            resizedImage = null;
            try {
              rawImage.dispose();
            } catch {}
            rawImage = null;

            // Double-buffered pipelining: capture N+1 berjalan paralel dengan inferensi N
            if (inflightLocalInfer) {
              await inflightLocalInfer;
            }
            if (!cancelled) {
              inflightLocalInfer = processLocalFrame(targetPath).catch(() => {});
            }
          } else {
            const scale = TARGET_STREAM_WIDTH / Math.max(1, rawImage.width);
            const targetH = Math.max(144, Math.round(rawImage.height * scale));
            resizedImage = await rawImage.resizeAsync(TARGET_STREAM_WIDTH, targetH);
            const encoded = await resizedImage.toEncodedImageDataAsync('jpg', JPEG_QUALITY);
            if (!cancelled) {
              queueOrSendWsFrame(encoded.buffer);
            }
          }
        } catch {
          await sleep(16);
        } finally {
          try {
            resizedImage?.dispose();
          } catch {}
          try {
            rawImage?.dispose();
          } catch {}
        }

        if (!isLocal) {
          // Mode server: pacing adaptif (~20-22 FPS pada cloud/HF, penuh pada LAN/USB)
          const minIntervalMs = rttRef.current >= 90 ? 45 : 16;
          const waitMs = Math.max(4, minIntervalMs - (Date.now() - frameStart));
          await sleep(waitMs);
        }
      }
      if (inflightLocalInfer) {
        try {
          await inflightLocalInfer;
        } catch {}
      }
    };

    loop();
    return () => {
      cancelled = true;
    };
  }, [
    device,
    engineReady,
    hasPermission,
    isLocal,
    localFramePath0,
    localFramePath1,
    previewReady,
    processLocalFrame,
    queueOrSendWsFrame,
  ]);

  const primary = persons[0];
  const repCount = primary?.rep_count ?? 0;
  const cleanReps = primary?.clean_reps ?? 0;
  const depthPct = Math.min(100, Math.max(0, Math.round(primary?.depth_pct ?? 0)));
  const primaryAngle = Math.round(primary?.primary_angle ?? 0);
  const stageText = primary?.stage ?? 'UP';
  const rawStatus = primary?.status ?? '';

  const hasPostureFault =
    rawStatus.includes('BUNGKUK') ||
    rawStatus.includes('PINGGUL') ||
    rawStatus.includes('TURUN') ||
    rawStatus.includes('DANGKAL');

  // Umpan balik getaran & suara pelatih nyata saat repetisi bertambah
  useEffect(() => {
    if (primary && primaryAngle > 0 && sessionRunning) {
      angleSamplesRef.current.push(primaryAngle);
      if (depthPct > 10) {
        depthSamplesRef.current.push(depthPct);
      }
    }

    if (repCount > prevRepRef.current) {
      const cleanAdded = cleanReps > prevCleanRef.current;
      prevRepRef.current = repCount;
      prevCleanRef.current = cleanReps;

      if (settings.vibration) {
        systemBridge.vibrateRep(cleanAdded);
      }
      if (settings.voiceFeedback) {
        const phrase =
          settings.language === 'en'
            ? cleanAdded
              ? `${repCount}`
              : `${repCount}, check posture`
            : cleanAdded
            ? `${repCount}`
            : `${repCount}, perbaiki postur`;
        systemBridge.speak(phrase, settings.language);
      }
    } else if (repCount < prevRepRef.current) {
      prevRepRef.current = repCount;
      prevCleanRef.current = cleanReps;
    }
  }, [
    cleanReps,
    depthPct,
    primary,
    primaryAngle,
    repCount,
    sessionRunning,
    settings.language,
    settings.vibration,
    settings.voiceFeedback,
  ]);

  const handleSelectExercise = (item: ExerciseLabel) => {
    setSelectedExercise(item);
    setMode(labelToBackendMode(item));
  };

  const handleReset = () => {
    resetReps();
    prevRepRef.current = 0;
    prevCleanRef.current = 0;
    angleSamplesRef.current = [];
    depthSamplesRef.current = [];
  };

  const handleToggleSession = async () => {
    const httpBase = wsToHttpBase(settings.wsUrl);
    const headers: Record<string, string> = {
      ...authHeaders(settings.apiToken),
      'X-Session-Id': sessionIdRef.current,
    };
    if (!sessionRunning) {
      handleReset();
      setElapsedSec(0);
      setSessionRunning(true);
      if (!isLocal && httpBase) {
        fetch(`${httpBase}/api/session_start`, { method: 'POST', headers }).catch(() => {});
      }
      if (settings.voiceFeedback) {
        systemBridge.speak(
          settings.language === 'en' ? 'Session started' : 'Mulai latihan',
          settings.language,
        );
      }
      return;
    }

    // Selesai sesi: ambil rekap server saat mode Server, atau langsung kalkulasi lokal
    setSessionRunning(false);
    let finalReps = repCount;
    let finalClean = cleanReps;
    let finalDur = Math.max(1, elapsedSec);
    let finalScore = 0;
    let finalAcc = 0;

    if (!isLocal && httpBase) {
      try {
        await fetch(`${httpBase}/api/session_stop`, { method: 'POST', headers });
        const res = await fetch(`${httpBase}/api/session_summary`, { headers });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.total_reps === 'number' && data.total_reps > finalReps) {
            finalReps = data.total_reps;
            finalClean = data.clean_reps ?? finalClean;
          }
          if (typeof data.score === 'number' && data.score > 0) {
            finalScore = data.score;
          }
          if (typeof data.accuracy_pct === 'number' && data.accuracy_pct > 0) {
            finalAcc = Math.round(data.accuracy_pct);
          }
        }
      } catch {}
    }

    const avgDepth =
      depthSamplesRef.current.length > 0
        ? depthSamplesRef.current.reduce((a, b) => a + b, 0) /
          depthSamplesRef.current.length
        : depthPct;
    const avgAngle =
      angleSamplesRef.current.length > 0
        ? Math.round(
            angleSamplesRef.current.reduce((a, b) => a + b, 0) /
              angleSamplesRef.current.length,
          )
        : primaryAngle;

    if (finalReps > 0 && finalAcc === 0) {
      finalAcc = Math.round((finalClean / finalReps) * 100);
    }
    if (finalReps > 0 && finalScore === 0) {
      const depthPart = Math.min(35, (avgDepth / 70) * 35);
      const cleanPart = (finalClean / finalReps) * 65;
      finalScore = Math.min(100, Math.max(0, Math.round(cleanPart + depthPart)));
    }

    const now = new Date();
    const hh = now.getHours().toString().padStart(2, '0');
    const mm = now.getMinutes().toString().padStart(2, '0');
    const dd = now.getDate();
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'Mei',
      'Jun',
      'Jul',
      'Agu',
      'Sep',
      'Okt',
      'Nov',
      'Des',
    ];
    const resolvedType: ExerciseLabel =
      selectedExercise === 'Auto' ? backendModeToLabel(activeMode) : selectedExercise;

    const feedbackNote =
      finalReps === 0
        ? 'Belum ada repetisi tercatat pada sesi ini. Pastikan seluruh tubuh masuk ke bingkai kamera dan tekukan melewati batas kedalaman.'
        : finalAcc >= 85
        ? 'Postur dan rentang gerak sendi terjaga konsisten sepanjang set latihan.'
        : 'Sebagian repetisi memerlukan koreksi kelurusan punggung atau kedalaman sendi di set berikutnya.';

    const record: SessionRecord = {
      id: `ses-${Date.now()}`,
      timestampMs: Date.now(),
      type: resolvedType,
      dateLabel: `${dd} ${months[now.getMonth()]}, ${hh}:${mm}`,
      repCount: finalReps,
      cleanReps: finalClean,
      score: finalScore,
      durationSec: finalDur,
      durationFormatted: formatClock(finalDur),
      accuracy: finalAcc,
      avgAngle,
      feedback: feedbackNote,
    };

    await saveSession(record);
  };

  const renderCameraStage = () => (
    <View
      style={[
        styles.cameraView,
        isLandscape ? styles.cameraViewLandscape : styles.cameraViewPortrait,
      ]}
      onLayout={e => {
        const { width: vw, height: vh } = e.nativeEvent.layout;
        setViewport({ width: vw, height: vh });
      }}>
      {!hasPermission ? (
        <View style={styles.stateOverlay}>
          <View style={styles.stateIconCircle}>
            <AppIcon name="camera" size={26} color={palette.wineOnDark} />
          </View>
          <Text style={styles.stateTitle}>{t('Izin kamera diperlukan')}</Text>
          <Text style={styles.stateDesc}>
            {t(
              'SKELIO membutuhkan akses kamera untuk mengevaluasi sudut sendi secara langsung.',
            )}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={requestPermission}
            style={styles.stateBtn}>
            <Text style={styles.stateBtnText}>{t('Izinkan Kamera')}</Text>
          </Pressable>
        </View>
      ) : !device ? (
        <View style={styles.stateOverlay}>
          <Text style={styles.stateTitle}>
            {t('Kamera tidak ditemukan pada perangkat ini.')}
          </Text>
        </View>
      ) : (
        <>
          <Camera
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            device={device}
            isActive={true}
            implementationMode="compatible"
            resizeMode="cover"
            onPreviewStarted={() => setPreviewReady(true)}
            onPreviewStopped={() => setPreviewReady(false)}
          />
          {showSkeleton && (
            <SkeletonOverlay
              width={viewport.width}
              height={viewport.height}
              persons={persons}
              lockedLabel={t('TERKUNCI')}
            />
          )}
          {/* Lapisan Tap-to-Lock: ketuk badan atlet di kamera untuk mengunci target */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Ketuk badan untuk kunci target')}
            onPress={handleCameraTap}
            style={StyleSheet.absoluteFill}
          />
          {tapMarker && (
            <View
              pointerEvents="none"
              style={[
                styles.tapRing,
                { left: tapMarker.x - 24, top: tapMarker.y - 24 },
              ]}>
              <View style={styles.tapRingDot} />
            </View>
          )}
        </>
      )}

      {/* Motif Bingkai Sudut SKELIO */}
      <View style={[styles.frameCorner, styles.cornerTL]} pointerEvents="none" />
      <View style={[styles.frameCorner, styles.cornerTR]} pointerEvents="none" />
      <View style={[styles.frameCorner, styles.cornerBL]} pointerEvents="none" />
      <View style={[styles.frameCorner, styles.cornerBR]} pointerEvents="none" />

      {/* HUD Kiri Atas: Sudut & Tahap */}
      <View style={styles.hudTopLeft}>
        <Text style={styles.hudChipText}>
          {`${t('Sudut')}: ${primaryAngle}°  |  ${t('Tahap')}: ${stageText}`}
        </Text>
      </View>

      {/* HUD Kanan Atas: Status Kunci Target, Waktu Sesi, & Toggle Fullscreen */}
      <View style={styles.hudTopRight}>
        {primary?.locked && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Lepas kunci target')}
            onPress={unlockTarget}
            style={styles.lockChip}>
            <View style={styles.lockChipDot} />
            <Text style={styles.lockChipText}>{`${t('TERKUNCI')} ×`}</Text>
          </Pressable>
        )}
        {sessionRunning && (
          <View style={styles.timerChip}>
            <Text style={styles.timerText}>{formatClock(elapsedSec)}</Text>
          </View>
        )}
        {isLandscape && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setPanelVisible(prev => !prev)}
            style={styles.fullscreenToggle}>
            <Text style={styles.fullscreenToggleText}>
              {panelVisible ? t('Layar Penuh') : t('Panel')}
            </Text>
          </Pressable>
        )}
      </View>

      {/* HUD Bawah Kamera: Repetisi & Kedalaman */}
      <View style={styles.hudBottomRow} pointerEvents="none">
        <View style={styles.repFloatBadge}>
          <Text style={styles.repFloatLabel}>{t('REPETISI')}</Text>
          <Text style={styles.repFloatVal}>{repCount}</Text>
          <Text style={styles.repFloatClean}>{`(${cleanReps} ${t('Bersih')})`}</Text>
        </View>
        <View style={styles.depthFloatBadge}>
          <Text style={styles.repFloatLabel}>{t('KEDALAMAN')}</Text>
          <Text style={styles.depthFloatVal}>{`${depthPct}%`}</Text>
        </View>
      </View>

      {/* State Overlay saat Mode Server belum terhubung atau Mode Lokal gagal memuat */}
      {hasPermission &&
        device &&
        ((!isLocal && status !== 'connected') ||
          (isLocal && localEngine.status === 'error')) && (
          <View style={styles.disconnectBanner}>
            <View style={styles.disconnectCopy}>
              <Text style={styles.disconnectTitle}>
                {isLocal
                  ? t('Gagal memuat model lokal')
                  : status === 'connecting'
                  ? `${t('MENGHUBUNGKAN')}...`
                  : status === 'unauthorized'
                  ? t('PIN/token server ditolak')
                  : t('Belum terhubung ke Server Pose')}
              </Text>
              <Text numberOfLines={2} style={styles.disconnectSub}>
                {isLocal ? localEngine.errorMessage ?? '' : settings.wsUrl}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setServerModalVisible(true)}
              style={styles.disconnectBtn}>
              <Text style={styles.disconnectBtnText}>{t('Atur Engine')}</Text>
            </Pressable>
          </View>
        )}
    </View>
  );

  const renderControlPanel = () => (
    <ScrollView
      style={isLandscape ? styles.sidePanelLandscape : styles.panelPortrait}
      contentContainerStyle={styles.panelInner}
      showsVerticalScrollIndicator={false}>
      {/* Bar Utilitas Kamera, Skeleton, Mode Lokal/Server & Konfigurasi (Semua >= 44dp) */}
      <View style={styles.toolbarRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setCameraPos(prev => (prev === 'front' ? 'back' : 'front'))}
          style={styles.toolBtn}>
          <AppIcon name="flipCamera" size={16} color={palette.camText} />
          <Text style={styles.toolBtnText}>
            {t(cameraPos === 'front' ? 'Depan' : 'Belakang')}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: showSkeleton }}
          onPress={() => setShowSkeleton(prev => !prev)}
          style={[styles.toolBtn, showSkeleton && styles.toolBtnActive]}>
          <Text
            style={[
              styles.toolBtnText,
              showSkeleton && { color: palette.wineOnDark },
            ]}>
            {t(showSkeleton ? 'Skeleton ON' : 'Skeleton OFF')}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            updateSettings({ inferenceMode: isLocal ? 'server' : 'local' })
          }
          style={[styles.toolBtn, isLocal && styles.toolBtnActive]}>
          <Text
            style={[
              styles.toolBtnText,
              isLocal && { color: palette.wineOnDark },
            ]}>
            {t(isLocal ? 'Lokal (HP)' : 'Server')}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => setServerModalVisible(true)}
          style={styles.toolBtn}>
          <AppIcon name="server" size={16} color={palette.camText} />
          <Text style={styles.toolBtnText}>{t('Server IP')}</Text>
        </Pressable>
      </View>

      {/* Pilihan Jenis Latihan (>= 44dp) */}
      <Text style={styles.panelEyebrow}>{t('JENIS LATIHAN')}</Text>
      <View style={styles.choicesRow}>
        {EXERCISE_CHOICES.map(item => {
          const active = selectedExercise === item;
          return (
            <Pressable
              key={item}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => handleSelectExercise(item)}
              style={[styles.choicePill, active && styles.choicePillActive]}>
              <Text style={[styles.choiceText, active && styles.choiceTextActive]}>
                {item}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Kartu Umpan Balik Postur (Warna + Ikon + Teks) */}
      <View
        style={[
          styles.postureCard,
          hasPostureFault ? styles.postureWarn : styles.postureGood,
        ]}>
        <View style={styles.postureIconWrap}>
          <AppIcon
            name={hasPostureFault ? 'alert' : 'check'}
            size={18}
            color={hasPostureFault ? palette.warnOnDark : palette.goodOnDark}
          />
        </View>
        <View style={styles.postureTextCol}>
          <Text
            style={[
              styles.postureHeading,
              { color: hasPostureFault ? palette.warnOnDark : palette.goodOnDark },
            ]}>
            {t(hasPostureFault ? 'Koreksi postur' : 'Postur baik')}
          </Text>
          <Text numberOfLines={2} style={styles.postureDetail}>
            {rawStatus ||
              t('Posisikan seluruh tubuh terlihat di dalam bingkai kamera.')}
          </Text>
        </View>
      </View>

      {/* 3 Kolom Metrik Utama */}
      <View style={styles.liveMetricsGrid}>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>{t('REPETISI')}</Text>
          <Text style={styles.metricVal}>{repCount}</Text>
        </View>
        <View style={[styles.metricCell, styles.metricCellMid]}>
          <Text style={styles.metricLabel}>{t('KEDALAMAN')}</Text>
          <Text style={styles.metricVal}>{`${depthPct}%`}</Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>{t('POSTUR')}</Text>
          <Text
            style={[
              styles.metricStatusVal,
              { color: hasPostureFault ? palette.warnOnDark : palette.goodOnDark },
            ]}>
            {t(hasPostureFault ? 'Perbaiki' : 'Baik')}
          </Text>
        </View>
      </View>

      {/* Aksi Sesi: Mulai/Selesai & Simpan + Reset */}
      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          onPress={handleToggleSession}
          style={[styles.recordBtn, sessionRunning && styles.recordBtnStop]}>
          <AppIcon
            name={sessionRunning ? 'stop' : 'play'}
            size={16}
            color={palette.white}
          />
          <Text style={styles.recordBtnText}>
            {t(sessionRunning ? 'Selesai & Simpan' : 'Mulai Analisis')}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Ulang 0')}
          onPress={handleReset}
          style={styles.resetBtn}>
          <AppIcon name="refresh" size={16} color={palette.camText} />
          <Text style={styles.resetBtnText}>{t('Ulang 0')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );

  const statusBadgeColor = isLocal
    ? localEngine.status === 'ready'
      ? palette.goodOnDark
      : localEngine.status === 'loading'
      ? palette.warnOnDark
      : palette.dangerOnDark
    : status === 'connected'
    ? palette.goodOnDark
    : status === 'connecting'
    ? palette.warnOnDark
    : palette.dangerOnDark;

  const localProviderTag = localEngine.cacheInfo?.provider
    ? `LOKAL ${localEngine.cacheInfo.provider}`
    : 'LOKAL';

  const statusBadgeText = isLocal
    ? localEngine.status === 'ready'
      ? `${localProviderTag} · AI ${inferMs}ms · ${fps.toFixed(1)} FPS`
      : localEngine.status === 'loading'
      ? t('MEMUAT MODEL')
      : t('ERROR LOKAL')
    : status === 'connected'
    ? `${rttMs}ms (AI ${inferMs}ms) · ${fps.toFixed(1)} FPS`
    : t(
        status === 'connecting'
          ? 'MENGHUBUNGKAN'
          : status === 'unauthorized'
          ? 'TOKEN DITOLAK'
          : 'TERPUTUS',
      );

  return (
    <AppShell
      current="analyze"
      dark
      scrollable={!isLandscape}
      hideBottomNav={isLandscape && !panelVisible}>
      {/* Header Kamera */}
      <View style={styles.camHeader}>
        <View style={styles.camHeaderLeft}>
          <View style={[styles.liveDot, { backgroundColor: statusBadgeColor }]} />
          <Text style={styles.camHeaderTitle}>{t('ANALISIS REAL-TIME')}</Text>
          <View style={styles.perfBadge}>
            <Text style={styles.perfBadgeText}>{statusBadgeText}</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Pengaturan')}
          onPress={() => go('settings')}
          style={styles.headerIconBtn}>
          <AppIcon name="settings" size={20} color={palette.camText} />
        </Pressable>
      </View>

      {/* Konten Utama: Adaptif Portrait vs Landscape */}
      <View
        style={[
          styles.stageBody,
          { flexDirection: isLandscape ? 'row' : 'column' },
        ]}>
        {renderCameraStage()}
        {(!isLandscape || panelVisible) && renderControlPanel()}
      </View>

      {/* Modal Pengaturan Server WebSocket (preset, validasi, tes koneksi, token) */}
      <ServerConfigModal
        visible={serverModalVisible}
        onClose={() => setServerModalVisible(false)}
        dark
      />
    </AppShell>
  );
};

const styles = StyleSheet.create({
  camHeader: {
    minHeight: 54,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  camHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  camHeaderTitle: {
    color: palette.camText,
    fontSize: typeScale.caption,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  perfBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: palette.camElevated,
    borderWidth: 1,
    borderColor: palette.camLine,
  },
  perfBadgeText: {
    color: palette.camMuted,
    fontSize: typeScale.caption,
    fontVariant: ['tabular-nums'],
  },
  headerIconBtn: {
    width: touch.minTarget,
    height: touch.minTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageBody: {
    flex: 1,
    gap: 12,
  },
  cameraView: {
    position: 'relative',
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: palette.camSurface,
    borderWidth: 1,
    borderColor: palette.camLine,
  },
  cameraViewPortrait: {
    height: 360,
  },
  cameraViewLandscape: {
    flex: 1,
    marginHorizontal: 10,
    marginBottom: 10,
  },
  frameCorner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: palette.frameBracket,
  },
  cornerTL: { top: 14, left: 14, borderTopWidth: 2, borderLeftWidth: 2 },
  cornerTR: { top: 14, right: 14, borderTopWidth: 2, borderRightWidth: 2 },
  cornerBL: { bottom: 14, left: 14, borderBottomWidth: 2, borderLeftWidth: 2 },
  cornerBR: { bottom: 14, right: 14, borderBottomWidth: 2, borderRightWidth: 2 },
  hudTopLeft: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(16, 17, 21, 0.82)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.camLine,
  },
  hudChipText: {
    color: palette.camText,
    fontSize: typeScale.caption,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  hudTopRight: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timerChip: {
    backgroundColor: palette.wine,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.control,
  },
  timerText: {
    color: palette.white,
    fontSize: typeScale.caption,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  fullscreenToggle: {
    minHeight: touch.minTarget,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    backgroundColor: 'rgba(16, 17, 21, 0.85)',
    borderWidth: 1,
    borderColor: palette.camLine,
    justifyContent: 'center',
  },
  fullscreenToggleText: {
    color: palette.wineOnDark,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  lockChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 17, 21, 0.82)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: '#22c55e',
  },
  lockChipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22c55e',
  },
  lockChipText: {
    color: '#86efac',
    fontSize: 11,
    fontWeight: '800',
  },
  tapRing: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#22c55e',
    backgroundColor: 'rgba(34, 197, 94, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tapRingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22c55e',
  },
  hudBottomRow: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  repFloatBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    backgroundColor: 'rgba(16, 17, 21, 0.84)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.frameBracket,
  },
  repFloatLabel: {
    color: palette.camMuted,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  repFloatVal: {
    color: palette.white,
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  repFloatClean: {
    color: palette.goodOnDark,
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  depthFloatBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    backgroundColor: 'rgba(16, 17, 21, 0.84)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.camLine,
  },
  depthFloatVal: {
    color: palette.warnOnDark,
    fontSize: 17,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  disconnectBanner: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 66,
    backgroundColor: 'rgba(16, 17, 21, 0.92)',
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.frameBracket,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  disconnectCopy: {
    flex: 1,
  },
  disconnectTitle: {
    color: palette.camText,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  disconnectSub: {
    marginTop: 2,
    color: palette.camMuted,
    fontSize: typeScale.caption,
  },
  disconnectBtn: {
    minHeight: touch.minTarget,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disconnectBtnText: {
    color: palette.white,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  stateOverlay: {
    flex: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: palette.camElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  stateTitle: {
    color: palette.camText,
    fontSize: typeScale.cardTitle,
    fontWeight: '800',
    textAlign: 'center',
  },
  stateDesc: {
    marginTop: 6,
    color: palette.camMuted,
    fontSize: typeScale.label,
    lineHeight: 19,
    textAlign: 'center',
  },
  stateBtn: {
    marginTop: 16,
    minHeight: touch.minTarget,
    paddingHorizontal: 20,
    borderRadius: radius.control,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateBtnText: {
    color: palette.white,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  panelPortrait: {
    flexGrow: 0,
  },
  sidePanelLandscape: {
    width: 265,
    maxWidth: '42%',
    paddingRight: 10,
  },
  panelInner: {
    paddingBottom: 12,
    gap: 10,
  },
  toolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  toolBtn: {
    flexGrow: 1,
    minWidth: '46%',
    minHeight: touch.minTarget,
    paddingHorizontal: 8,
    borderRadius: radius.control,
    backgroundColor: palette.camSurface,
    borderWidth: 1,
    borderColor: palette.camLine,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  toolBtnActive: {
    borderColor: palette.wineBright,
    backgroundColor: 'rgba(189, 49, 87, 0.16)',
  },
  toolBtnText: {
    color: palette.camText,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  panelEyebrow: {
    color: palette.camMuted,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginTop: 2,
  },
  choicesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choicePill: {
    flexGrow: 1,
    minHeight: touch.minTarget,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.camLine,
    backgroundColor: palette.camSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choicePillActive: {
    borderColor: palette.wineBright,
    backgroundColor: palette.wine,
  },
  choiceText: {
    color: palette.camMuted,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  choiceTextActive: {
    color: palette.white,
  },
  postureCard: {
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  postureGood: {
    backgroundColor: palette.goodBgDark,
    borderColor: palette.goodBorderDark,
  },
  postureWarn: {
    backgroundColor: palette.warnBgDark,
    borderColor: palette.warnBorderDark,
  },
  postureIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  postureTextCol: {
    flex: 1,
  },
  postureHeading: {
    fontSize: typeScale.label,
    fontWeight: '800',
  },
  postureDetail: {
    marginTop: 2,
    color: palette.camText,
    fontSize: typeScale.caption,
    lineHeight: 17,
  },
  liveMetricsGrid: {
    flexDirection: 'row',
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.camLine,
    backgroundColor: palette.camSurface,
    overflow: 'hidden',
  },
  metricCell: {
    flex: 1,
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  metricCellMid: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: palette.camLine,
  },
  metricLabel: {
    color: palette.camMuted,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  metricVal: {
    marginTop: 4,
    color: palette.camText,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metricStatusVal: {
    marginTop: 4,
    fontSize: 15,
    fontWeight: '800',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  recordBtn: {
    flex: 1.7,
    minHeight: 52,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  recordBtnStop: {
    backgroundColor: palette.wineBright,
  },
  recordBtnText: {
    color: palette.white,
    fontSize: typeScale.body,
    fontWeight: '800',
  },
  resetBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.camLine,
    backgroundColor: palette.camSurface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  resetBtnText: {
    color: palette.camText,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 11, 14, 0.82)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: palette.camSurface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.camLine,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    color: palette.camText,
    fontSize: 17,
    fontWeight: '800',
  },
  modalDesc: {
    color: palette.camMuted,
    fontSize: typeScale.label,
    lineHeight: 19,
  },
  modalInput: {
    minHeight: 48,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.camLine,
    backgroundColor: palette.camBg,
    paddingHorizontal: 12,
    color: palette.camText,
    fontSize: typeScale.body,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    minHeight: touch.minTarget,
    paddingHorizontal: 16,
    borderRadius: radius.control,
    backgroundColor: palette.camElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: palette.camMuted,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  modalSaveBtn: {
    minHeight: touch.minTarget,
    paddingHorizontal: 18,
    borderRadius: radius.control,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    color: palette.white,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
});
