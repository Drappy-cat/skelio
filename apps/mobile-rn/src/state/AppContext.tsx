import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { systemBridge } from '../engine/systemBridge';
import { DEFAULT_WS_URL, LEGACY_WS_URLS } from '../engine/serverUrl';
import type { ExerciseMode } from '../engine/types';
import { translate, type Language } from '../i18n/strings';

export type ScreenName =
  | 'welcome'
  | 'login'
  | 'register'
  | 'forgotPassword'
  | 'home'
  | 'analyze'
  | 'history'
  | 'analytics'
  | 'sessionDetail'
  | 'profile'
  | 'notifications'
  | 'editProfile'
  | 'settings'
  | 'help'
  | 'about';

export type ExerciseLabel = 'Push-up' | 'Squat' | 'Sit-up' | 'Auto';
export type InferenceMode = 'local' | 'server';

export interface UserProfile {
  name: string;
  email: string;
  program: string;
  signedIn: boolean;
}

export interface AppSettings {
  voiceFeedback: boolean;
  vibration: boolean;
  language: Language;
  wsUrl: string;
  apiToken: string;
  inferenceMode: InferenceMode;
}

export interface SessionRecord {
  id: string;
  timestampMs: number;
  type: ExerciseLabel;
  dateLabel: string;
  repCount: number;
  cleanReps: number;
  score: number;
  durationSec: number;
  durationFormatted: string;
  accuracy: number;
  avgAngle: number;
  feedback: string;
  isDummy?: boolean;
}

export interface ComputedStats {
  streakDays: number;
  weekDaysDone: boolean[];
  todayWeekdayIdx: number;
  last7DaysMinutes: number;
  last7DaysAccuracy: number | null;
  totalSessions: number;
  totalReps: number;
  totalCleanReps: number;
  avgScore: number | null;
  cleanPct: number;
  pushupReps: number;
  squatReps: number;
  situpReps: number;
}

const STORAGE_KEYS = {
  profile: 'skelio_profile_v4',
  sessions: 'skelio_sessions_v4',
  settings: 'skelio_settings_v4',
  dummySeeded: 'skelio_dummy_seeded_v4',
} as const;

const MONTHS_ID = [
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

function formatDateLabelShort(ms: number): string {
  const d = new Date(ms);
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]}, ${hh}:${mm}`;
}

function formatDur(sec: number): string {
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export function createDummyReportSessions(nowMs = Date.now()): SessionRecord[] {
  const specs: Array<{
    daysAgo: number;
    hour: number;
    minute: number;
    type: ExerciseLabel;
    repCount: number;
    cleanReps: number;
    durationSec: number;
    avgAngle: number;
    score: number;
    feedback: string;
  }> = [
    {
      daysAgo: 0,
      hour: 7,
      minute: 15,
      type: 'Push-up',
      repCount: 22,
      cleanReps: 20,
      durationSec: 74,
      avgAngle: 94,
      score: 92,
      feedback: 'Kedalaman tekukan siku konsisten (< 95°) dengan keselarasan bahu-pinggul terjaga.',
    },
    {
      daysAgo: 1,
      hour: 16,
      minute: 40,
      type: 'Squat',
      repCount: 20,
      cleanReps: 19,
      durationSec: 82,
      avgAngle: 91,
      score: 94,
      feedback: 'Postur dada tegak (> 65°) dan kedalaman lutut mencapai batas penuh di tiap repetisi.',
    },
    {
      daysAgo: 2,
      hour: 17,
      minute: 10,
      type: 'Sit-up',
      repCount: 25,
      cleanReps: 24,
      durationSec: 68,
      avgAngle: 58,
      score: 95,
      feedback: 'Kontraksi inti penuh (< 65°) dan transisi turun-naik stabil tanpa hentakan.',
    },
    {
      daysAgo: 3,
      hour: 8,
      minute: 5,
      type: 'Push-up',
      repCount: 18,
      cleanReps: 14,
      durationSec: 65,
      avgAngle: 102,
      score: 79,
      feedback: 'Beberapa repetisi akhir mengalami penurunan pinggul; pertahankan pengencangan otot inti.',
    },
    {
      daysAgo: 4,
      hour: 18,
      minute: 20,
      type: 'Squat',
      repCount: 16,
      cleanReps: 15,
      durationSec: 62,
      avgAngle: 93,
      score: 91,
      feedback: 'Keseimbangan panggul dan sudut lutut terjaga baik sepanjang set latihan.',
    },
    {
      daysAgo: 6,
      hour: 7,
      minute: 45,
      type: 'Push-up',
      repCount: 15,
      cleanReps: 12,
      durationSec: 55,
      avgAngle: 104,
      score: 80,
      feedback: 'Tempo gerakan baik; pastikan siku turun di bawah 90° sebelum mendorong naik.',
    },
    {
      daysAgo: 9,
      hour: 16,
      minute: 30,
      type: 'Sit-up',
      repCount: 20,
      cleanReps: 18,
      durationSec: 58,
      avgAngle: 61,
      score: 89,
      feedback: 'Kontraksi otot inti stabil sepanjang set; pertahankan kontrol saat turun ke matras.',
    },
    {
      daysAgo: 12,
      hour: 17,
      minute: 50,
      type: 'Squat',
      repCount: 15,
      cleanReps: 11,
      durationSec: 60,
      avgAngle: 99,
      score: 76,
      feedback: 'Punggung sempat sedikit membungkuk di repetisi akhir; jaga pandangan lurus ke depan.',
    },
  ];

  const baseDate = new Date(nowMs);
  return specs.map((item, idx) => {
    const d = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate() - item.daysAgo,
      item.hour,
      item.minute,
      0,
    );
    const ts = Math.min(nowMs - (idx + 1) * 60_000, d.getTime());
    const accuracy = Math.round((item.cleanReps / Math.max(1, item.repCount)) * 100);
    return {
      id: `dummy-${idx + 1}-${ts}`,
      timestampMs: ts,
      type: item.type,
      dateLabel: formatDateLabelShort(ts),
      repCount: item.repCount,
      cleanReps: item.cleanReps,
      score: item.score,
      durationSec: item.durationSec,
      durationFormatted: formatDur(item.durationSec),
      accuracy,
      avgAngle: item.avgAngle,
      feedback: item.feedback,
      isDummy: true,
    };
  });
}

const DEFAULT_PROFILE: UserProfile = {
  name: 'Atlet SKELIO',
  email: '',
  program: 'S1 Teknik Informatika UNESA',
  signedIn: false,
};

const DEFAULT_SETTINGS: AppSettings = {
  voiceFeedback: true,
  vibration: true,
  language: 'id',
  wsUrl: DEFAULT_WS_URL,
  apiToken: '',
  inferenceMode: 'local',
};

export function labelToBackendMode(label: ExerciseLabel): ExerciseMode {
  if (label === 'Push-up') return 'PUSH-UP';
  if (label === 'Squat') return 'SQUAT';
  if (label === 'Sit-up') return 'SIT-UP';
  return 'AUTO';
}

export function backendModeToLabel(mode: ExerciseMode): ExerciseLabel {
  if (mode === 'PUSH-UP') return 'Push-up';
  if (mode === 'SQUAT') return 'Squat';
  if (mode === 'SIT-UP') return 'Sit-up';
  return 'Auto';
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function dayKeyLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function computeRealStats(sessions: SessionRecord[]): ComputedStats {
  const now = new Date();
  // Senin = 0 .. Minggu = 6
  const todayWeekdayIdx = (now.getDay() + 6) % 7;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfWeek = startOfToday - todayWeekdayIdx * 86_400_000;
  const sevenDaysAgo = Date.now() - 7 * 86_400_000;

  const activeDaySet = new Set(sessions.map(s => dayKeyLocal(s.timestampMs)));

  const weekDaysDone = Array.from({ length: 7 }, (_, i) => {
    const dayMs = startOfWeek + i * 86_400_000;
    return activeDaySet.has(dayKeyLocal(dayMs));
  });

  // Hitung streak hari berturut-turut mundur dari hari ini (atau kemarin jika hari ini belum latihan)
  let streakDays = 0;
  let cursorMs = activeDaySet.has(dayKeyLocal(startOfToday))
    ? startOfToday
    : startOfToday - 86_400_000;
  while (activeDaySet.has(dayKeyLocal(cursorMs))) {
    streakDays += 1;
    cursorMs -= 86_400_000;
  }

  const recent7d = sessions.filter(s => s.timestampMs >= sevenDaysAgo);
  const last7DaysSec = recent7d.reduce((acc, s) => acc + s.durationSec, 0);
  const last7DaysMinutes = last7DaysSec > 0 ? Math.max(1, Math.round(last7DaysSec / 60)) : 0;
  const last7DaysAccuracy =
    recent7d.length > 0
      ? Math.round(recent7d.reduce((acc, s) => acc + s.accuracy, 0) / recent7d.length)
      : null;

  const totalSessions = sessions.length;
  const totalReps = sessions.reduce((acc, s) => acc + s.repCount, 0);
  const totalCleanReps = sessions.reduce((acc, s) => acc + s.cleanReps, 0);
  const avgScore =
    totalSessions > 0
      ? Math.round(sessions.reduce((acc, s) => acc + s.score, 0) / totalSessions)
      : null;
  const cleanPct = totalReps > 0 ? Math.round((totalCleanReps / totalReps) * 100) : 0;

  const pushupReps = sessions
    .filter(s => s.type === 'Push-up')
    .reduce((acc, s) => acc + s.repCount, 0);
  const squatReps = sessions
    .filter(s => s.type === 'Squat')
    .reduce((acc, s) => acc + s.repCount, 0);
  const situpReps = sessions
    .filter(s => s.type === 'Sit-up')
    .reduce((acc, s) => acc + s.repCount, 0);

  return {
    streakDays,
    weekDaysDone,
    todayWeekdayIdx,
    last7DaysMinutes,
    last7DaysAccuracy,
    totalSessions,
    totalReps,
    totalCleanReps,
    avgScore,
    cleanPct,
    pushupReps,
    squatReps,
    situpReps,
  };
}

interface AppContextValue {
  hydrated: boolean;
  screen: ScreenName;
  previousScreen: ScreenName;
  profile: UserProfile;
  settings: AppSettings;
  sessions: SessionRecord[];
  dummyCount: number;
  selectedSession: SessionRecord | null;
  selectedExercise: ExerciseLabel;
  stats: ComputedStats;
  t: (key: string) => string;
  go: (next: ScreenName) => void;
  goBack: () => boolean;
  startExerciseAnalysis: (exercise: ExerciseLabel) => void;
  setSelectedExercise: (exercise: ExerciseLabel) => void;
  signIn: (name: string, email: string, program?: string) => Promise<void>;
  continueAsGuest: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  saveSession: (record: SessionRecord) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  clearDummySessions: () => Promise<void>;
  restoreDummySessions: () => Promise<void>;
  openSession: (record: SessionRecord) => void;
  clearSessions: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hydrated, setHydrated] = useState(false);
  const [screen, setScreen] = useState<ScreenName>('welcome');
  const [historyStack, setHistoryStack] = useState<ScreenName[]>([]);
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  // Riwayat dimulai kosong ([]) tanpa data fiktif (R-17, R-38)
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [selectedSession, setSelectedSession] = useState<SessionRecord | null>(null);
  const [selectedExercise, setSelectedExercise] = useState<ExerciseLabel>('Push-up');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [rawProf, rawSess, rawSett, rawSeeded] = await Promise.all([
          systemBridge.getItem(STORAGE_KEYS.profile),
          systemBridge.getItem(STORAGE_KEYS.sessions),
          systemBridge.getItem(STORAGE_KEYS.settings),
          systemBridge.getItem(STORAGE_KEYS.dummySeeded),
        ]);
        if (!mounted) return;

        if (rawProf) {
          const parsedProf = JSON.parse(rawProf) as UserProfile;
          setProfile(parsedProf);
          if (parsedProf.signedIn) {
            setScreen('home');
          }
        }
        let initialSessions: SessionRecord[] = [];
        if (rawSess) {
          const parsedSess = JSON.parse(rawSess) as SessionRecord[];
          if (Array.isArray(parsedSess)) {
            initialSessions = parsedSess;
          }
        }
        if (initialSessions.length === 0 && !rawSeeded) {
          initialSessions = createDummyReportSessions();
          await Promise.all([
            systemBridge.setItem(STORAGE_KEYS.sessions, JSON.stringify(initialSessions)),
            systemBridge.setItem(STORAGE_KEYS.dummySeeded, '1'),
          ]);
        }
        setSessions(initialSessions);
        if (initialSessions.length > 0) {
          setSelectedSession(initialSessions[0]);
        }
        if (rawSett) {
          const parsedSett = JSON.parse(rawSett) as Partial<AppSettings>;
          // Migrasi: IP default lama yang pernah tertanam diganti default baru.
          if (parsedSett.wsUrl && LEGACY_WS_URLS.includes(parsedSett.wsUrl.trim())) {
            parsedSett.wsUrl = DEFAULT_WS_URL;
          }
          setSettings(prev => ({ ...prev, ...parsedSett }));
        }
      } catch {
        // Abaikan jika penyimpanan baru pertama kali diinisialisasi
      } finally {
        if (mounted) {
          setHydrated(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const go = useCallback((next: ScreenName) => {
    setScreen(curr => {
      if (curr === next) return curr;
      setHistoryStack(stack => [...stack.slice(-14), curr]);
      return next;
    });
  }, []);

  const goBack = useCallback((): boolean => {
    if (historyStack.length > 0) {
      const prev = historyStack[historyStack.length - 1];
      setHistoryStack(stack => stack.slice(0, -1));
      setScreen(prev);
      return true;
    }
    if (screen !== 'home' && screen !== 'welcome') {
      setScreen(profile.signedIn ? 'home' : 'welcome');
      return true;
    }
    return false;
  }, [historyStack, profile.signedIn, screen]);

  const startExerciseAnalysis = useCallback(
    (exercise: ExerciseLabel) => {
      setSelectedExercise(exercise);
      go('analyze');
    },
    [go],
  );

  const signIn = useCallback(async (name: string, email: string, program?: string) => {
    const cleanName = name.trim() || email.split('@')[0] || 'Atlet SKELIO';
    const next: UserProfile = {
      name: cleanName,
      email: email.trim(),
      program: program?.trim() || 'S1 Teknik Informatika UNESA',
      signedIn: true,
    };
    setProfile(next);
    await systemBridge.setItem(STORAGE_KEYS.profile, JSON.stringify(next));
    setHistoryStack([]);
    setScreen('home');
  }, []);

  const continueAsGuest = useCallback(async () => {
    const next: UserProfile = {
      ...profile,
      signedIn: true,
    };
    setProfile(next);
    await systemBridge.setItem(STORAGE_KEYS.profile, JSON.stringify(next));
    setHistoryStack([]);
    setScreen('home');
  }, [profile]);

  const updateProfile = useCallback(async (patch: Partial<UserProfile>) => {
    setProfile(prev => {
      const next = { ...prev, ...patch };
      systemBridge.setItem(STORAGE_KEYS.profile, JSON.stringify(next));
      return next;
    });
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      systemBridge.setItem(STORAGE_KEYS.settings, JSON.stringify(next));
      return next;
    });
  }, []);

  const saveSession = useCallback(
    async (record: SessionRecord) => {
      setSessions(prev => {
        const next = [record, ...prev];
        systemBridge.setItem(STORAGE_KEYS.sessions, JSON.stringify(next));
        return next;
      });
      setSelectedSession(record);
      go('sessionDetail');
    },
    [go],
  );

  const openSession = useCallback(
    (record: SessionRecord) => {
      setSelectedSession(record);
      go('sessionDetail');
    },
    [go],
  );

  const deleteSession = useCallback(async (id: string) => {
    setSessions(prev => {
      const next = prev.filter(s => s.id !== id);
      systemBridge.setItem(STORAGE_KEYS.sessions, JSON.stringify(next));
      return next;
    });
    setSelectedSession(prev => (prev?.id === id ? null : prev));
    await systemBridge.setItem(STORAGE_KEYS.dummySeeded, '1');
  }, []);

  const clearDummySessions = useCallback(async () => {
    setSessions(prev => {
      const next = prev.filter(s => !s.isDummy);
      systemBridge.setItem(STORAGE_KEYS.sessions, JSON.stringify(next));
      return next;
    });
    setSelectedSession(prev => (prev?.isDummy ? null : prev));
    await systemBridge.setItem(STORAGE_KEYS.dummySeeded, '1');
  }, []);

  const restoreDummySessions = useCallback(async () => {
    const dummies = createDummyReportSessions();
    setSessions(prev => {
      const reals = prev.filter(s => !s.isDummy);
      const merged = [...reals, ...dummies].sort((a, b) => b.timestampMs - a.timestampMs);
      systemBridge.setItem(STORAGE_KEYS.sessions, JSON.stringify(merged));
      return merged;
    });
    await systemBridge.setItem(STORAGE_KEYS.dummySeeded, '1');
  }, []);

  const clearSessions = useCallback(async () => {
    setSessions([]);
    setSelectedSession(null);
    await Promise.all([
      systemBridge.removeItem(STORAGE_KEYS.sessions),
      systemBridge.setItem(STORAGE_KEYS.dummySeeded, '1'),
    ]);
  }, []);

  const signOut = useCallback(async () => {
    const next: UserProfile = { ...profile, signedIn: false };
    setProfile(next);
    await systemBridge.setItem(STORAGE_KEYS.profile, JSON.stringify(next));
    setHistoryStack([]);
    setScreen('welcome');
  }, [profile]);

  const stats = useMemo(() => computeRealStats(sessions), [sessions]);
  const dummyCount = useMemo(
    () => sessions.filter(s => s.isDummy).length,
    [sessions],
  );

  const t = useCallback(
    (key: string) => translate(settings.language, key),
    [settings.language],
  );

  const previousScreen = historyStack[historyStack.length - 1] ?? 'home';

  const value = useMemo<AppContextValue>(
    () => ({
      hydrated,
      screen,
      previousScreen,
      profile,
      settings,
      sessions,
      dummyCount,
      selectedSession,
      selectedExercise,
      stats,
      t,
      go,
      goBack,
      startExerciseAnalysis,
      setSelectedExercise,
      signIn,
      continueAsGuest,
      updateProfile,
      updateSettings,
      saveSession,
      deleteSession,
      clearDummySessions,
      restoreDummySessions,
      openSession,
      clearSessions,
      signOut,
    }),
    [
      hydrated,
      screen,
      previousScreen,
      profile,
      settings,
      sessions,
      dummyCount,
      selectedSession,
      selectedExercise,
      stats,
      t,
      go,
      goBack,
      startExerciseAnalysis,
      signIn,
      continueAsGuest,
      updateProfile,
      updateSettings,
      saveSession,
      deleteSession,
      clearDummySessions,
      restoreDummySessions,
      openSession,
      clearSessions,
      signOut,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
