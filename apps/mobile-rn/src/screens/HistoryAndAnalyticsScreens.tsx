import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type IconName } from '../components/AppIcon';
import { AppShell, DetailShell } from '../components/AppShell';
import {
  useApp,
  type ExerciseLabel,
  type SessionRecord,
} from '../state/AppContext';
import { palette, radius, touch, typeScale } from '../theme/tokens';

function iconForExercise(type: ExerciseLabel): IconName {
  if (type === 'Squat') return 'squat';
  if (type === 'Sit-up') return 'situp';
  return 'pushup';
}

const FILTERS = ['Semua', 'Push-up', 'Sit-up', 'Squat'] as const;

export const HistoryScreen: React.FC = () => {
  const {
    sessions,
    dummyCount,
    go,
    openSession,
    deleteSession,
    clearDummySessions,
    restoreDummySessions,
    startExerciseAnalysis,
    t,
  } = useApp();
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Semua');
  const [selectedBar, setSelectedBar] = useState(0);

  const visibleSessions =
    filter === 'Semua'
      ? sessions
      : sessions.filter(s => s.type === filter);

  const recentBars = useMemo(
    () => sessions.slice(0, 7).map(s => s.repCount).reverse(),
    [sessions],
  );
  const maxBar = Math.max(1, ...recentBars);

  const confirmDeleteOne = (session: SessionRecord) => {
    Alert.alert(
      t('Hapus sesi ini?'),
      `${session.type} (${session.dateLabel}, ${session.repCount} reps)`,
      [
        { text: t('Batal'), style: 'cancel' },
        {
          text: t('Hapus'),
          style: 'destructive',
          onPress: () => {
            deleteSession(session.id);
          },
        },
      ],
    );
  };

  return (
    <AppShell current="history">
      <View style={styles.pageHead}>
        <Text style={styles.eyebrow}>{t('PROGRES LATIHAN')}</Text>
        <Text style={styles.pageTitle}>{t('Riwayat')}</Text>
      </View>

      {/* Kartu Ringkasan Riwayat (Interaktif ke layar Analis Olahraga) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Lihat grafik analitik')}
        onPress={() => go('analytics')}
        style={({ pressed }) => [
          styles.overviewCard,
          pressed && { backgroundColor: palette.wineDeep },
        ]}>
        <View style={styles.overviewLeft}>
          <Text style={styles.overviewEyebrow}>{t('AKTIVITAS TERCATAT')}</Text>
          <Text style={styles.overviewCount}>
            {`${sessions.length} ${t('sesi')}`}
          </Text>
          <Text style={styles.overviewSub}>
            {dummyCount > 0
              ? `${t('Tersimpan di cache')} · ${dummyCount} ${t('contoh')}`
              : t('Tersimpan di cache lokal perangkat')}
          </Text>
          <View style={styles.overviewLinkRow}>
            <Text style={styles.overviewLinkText}>{t('Lihat grafik analitik')}</Text>
            <AppIcon name="chevronRight" size={14} color={palette.white} />
          </View>
        </View>

        {recentBars.length > 0 && (
          <View style={styles.miniBarsRow}>
            {recentBars.map((val, idx) => {
              const pct = Math.min(100, Math.max(18, Math.round((val / maxBar) * 100)));
              const active = selectedBar === idx;
              return (
                <Pressable
                  key={`bar-${idx}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${val} repetisi`}
                  onPress={() => setSelectedBar(idx)}
                  style={styles.miniBarHit}>
                  {active && (
                    <View style={styles.miniBarTooltip}>
                      <Text style={styles.miniBarTooltipText}>{val}</Text>
                    </View>
                  )}
                  <View
                    style={[
                      styles.miniBarFill,
                      {
                        height: `${pct}%`,
                        backgroundColor: active
                          ? palette.white
                          : 'rgba(255, 255, 255, 0.34)',
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        )}
      </Pressable>

      {/* Header Daftar & Tombol Filter */}
      <View style={styles.listHeaderRow}>
        <Text style={styles.listHeading}>{t('Daftar sesi')}</Text>
        <View style={styles.headerActionsRow}>
          {dummyCount > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                Alert.alert(
                  t('Hapus semua data dummy?'),
                  t('Sesi latihan nyata dari kamera akan tetap dipertahankan di cache.'),
                  [
                    { text: t('Batal'), style: 'cancel' },
                    {
                      text: t('Hapus'),
                      style: 'destructive',
                      onPress: () => {
                        clearDummySessions();
                      },
                    },
                  ],
                )
              }
              style={styles.dummyChipBtn}>
              <Text style={styles.dummyChipText}>{t('Hapus dummy')}</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => setFilterOpen(prev => !prev)}
            style={styles.filterToggleBtn}>
            <Text style={styles.filterToggleText}>
              {filter === 'Semua' ? t('Filter') : filter}
            </Text>
            <AppIcon name="chevronDown" size={15} color={palette.wine} />
          </Pressable>
        </View>
      </View>

      {filterOpen && (
        <View style={styles.filterRow}>
          {FILTERS.map(item => {
            const active = filter === item;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setFilter(item);
                  setFilterOpen(false);
                }}
                style={[styles.filterPill, active && styles.filterPillActive]}>
                <Text
                  style={[
                    styles.filterPillText,
                    active && styles.filterPillTextActive,
                  ]}>
                  {item === 'Semua' ? t('Semua') : item}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Daftar Sesi atau Empty State + Tombol Muat Dummy Laporan */}
      {visibleSessions.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>{t('Belum ada riwayat latihan')}</Text>
          <Text style={styles.emptyBody}>
            {t(
              'Tekan tombol Mulai Analisis di tab Analisis, lakukan minimal 1 repetisi, lalu tekan Selesai & Simpan.',
            )}
          </Text>
          <View style={styles.emptyActionsWrap}>
            <Pressable
              accessibilityRole="button"
              onPress={() => startExerciseAnalysis('Push-up')}
              style={styles.emptyActionBtn}>
              <Text style={styles.emptyActionText}>{t('Mulai analisis')}</Text>
            </Pressable>
            {sessions.length === 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => restoreDummySessions()}
                style={styles.emptySecondaryBtn}>
                <Text style={styles.emptySecondaryText}>{t('Muat data dummy laporan')}</Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : (
        <View style={styles.sessionListCard}>
          {visibleSessions.map((session, idx) => (
            <Pressable
              key={session.id}
              accessibilityRole="button"
              onPress={() => openSession(session)}
              style={({ pressed }) => [
                styles.sessionItem,
                idx === visibleSessions.length - 1 && { borderBottomWidth: 0 },
                pressed && { backgroundColor: palette.paper },
              ]}>
              <View style={styles.sessionIconBox}>
                <AppIcon
                  name={iconForExercise(session.type)}
                  size={23}
                  color={palette.wine}
                />
              </View>
              <View style={styles.sessionInfo}>
                <View style={styles.sessionTitleRow}>
                  <Text style={styles.sessionType}>{session.type}</Text>
                  {session.isDummy && (
                    <View style={styles.dummyBadge}>
                      <Text style={styles.dummyBadgeText}>{t('CONTOH')}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.sessionMeta}>
                  {`${session.dateLabel} · ${session.repCount} reps · ${session.accuracy}%`}
                </Text>
              </View>
              <View style={styles.scoreCol}>
                <Text style={styles.scoreVal}>{session.score}</Text>
                <Text style={styles.scoreLabel}>{t('SKOR')}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('Hapus')} ${session.type}`}
                onPress={() => confirmDeleteOne(session)}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.deleteIconBtn,
                  pressed && { backgroundColor: palette.wineTint },
                ]}>
                <AppIcon name="trash" size={16} color={palette.muted} />
              </Pressable>
            </Pressable>
          ))}
        </View>
      )}
    </AppShell>
  );
};

type PeriodKey = '7 Sesi Terakhir' | '30 Hari' | '90 Hari';
const PERIODS: PeriodKey[] = ['7 Sesi Terakhir', '30 Hari', '90 Hari'];
const ANALYTICS_EXERCISES = ['Semua', 'Push-up', 'Squat', 'Sit-up'] as const;
type MetricKey = 'reps' | 'score' | 'accuracy';

function gradeForScore(score: number): string {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  return 'D';
}

export const AnalyticsScreen: React.FC = () => {
  const {
    sessions,
    dummyCount,
    goBack,
    openSession,
    clearDummySessions,
    restoreDummySessions,
    clearSessions,
    t,
  } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('7 Sesi Terakhir');
  const [exerciseFilter, setExerciseFilter] =
    useState<(typeof ANALYTICS_EXERCISES)[number]>('Semua');
  const [metric, setMetric] = useState<MetricKey>('reps');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const filteredSessions = useMemo(() => {
    const now = Date.now();
    const cutoff =
      period === '30 Hari'
        ? now - 30 * 86_400_000
        : period === '90 Hari'
        ? now - 90 * 86_400_000
        : 0;
    const byExercise =
      exerciseFilter === 'Semua'
        ? sessions
        : sessions.filter(s => s.type === exerciseFilter);
    if (period === '7 Sesi Terakhir') {
      return byExercise.slice(0, 7);
    }
    return byExercise.filter(s => s.timestampMs >= cutoff);
  }, [exerciseFilter, period, sessions]);

  // Titik grafik dihitung murni dari sesi di cache sesuai periode & jenis gerakan
  const chartSeries = useMemo(() => {
    const ordered = filteredSessions.slice(0, 8).reverse();
    return ordered.map((s, i) => ({
      session: s,
      label: `#${i + 1}`,
      value:
        metric === 'score'
          ? s.score
          : metric === 'accuracy'
          ? s.accuracy
          : s.repCount,
      sub: `${s.type} · ${s.dateLabel.split(',')[0] ?? ''}`,
    }));
  }, [filteredSessions, metric]);

  const periodStats = useMemo(() => {
    const count = filteredSessions.length;
    const totalReps = filteredSessions.reduce((a, s) => a + s.repCount, 0);
    const totalClean = filteredSessions.reduce((a, s) => a + s.cleanReps, 0);
    const totalDurSec = filteredSessions.reduce((a, s) => a + s.durationSec, 0);
    const avgScore =
      count > 0
        ? Math.round(filteredSessions.reduce((a, s) => a + s.score, 0) / count)
        : 0;
    const avgAcc =
      totalReps > 0 ? Math.round((totalClean / totalReps) * 100) : 0;
    const angleRows = filteredSessions.filter(s => s.avgAngle > 0);
    const avgAngle =
      angleRows.length > 0
        ? Math.round(
            angleRows.reduce((a, s) => a + s.avgAngle, 0) / angleRows.length,
          )
        : 0;
    const calories =
      totalDurSec > 0 ? Math.round((totalDurSec / 60) * 7.2 * 10) / 10 : 0;
    const mins = Math.floor(totalDurSec / 60);
    const secs = totalDurSec % 60;
    const durationLabel = count === 0 ? '0m' : `${mins}m ${secs}s`;

    const perExercise = (['Push-up', 'Squat', 'Sit-up'] as const).map(type => {
      const list = filteredSessions.filter(s => s.type === type);
      const reps = list.reduce((a, s) => a + s.repCount, 0);
      const clean = list.reduce((a, s) => a + s.cleanReps, 0);
      const score =
        list.length > 0
          ? Math.round(list.reduce((a, s) => a + s.score, 0) / list.length)
          : 0;
      const angle =
        list.length > 0
          ? Math.round(list.reduce((a, s) => a + s.avgAngle, 0) / list.length)
          : 0;
      const cleanPct = reps > 0 ? Math.round((clean / reps) * 100) : 0;
      return { type, sets: list.length, reps, clean, cleanPct, score, angle };
    });

    const maxCategory = Math.max(1, ...perExercise.map(e => e.reps));
    const activeCats = perExercise.filter(e => e.sets > 0);
    const weakest =
      activeCats.length > 0
        ? [...activeCats].sort((a, b) => a.cleanPct - b.cleanPct)[0]
        : null;

    let coachTip = t(
      'Mulai analisis gerakan di kamera atau muat data contoh untuk melihat rekomendasi biomekanika.',
    );
    if (count > 0) {
      if (avgAcc >= 90) {
        coachTip = `${t('Kualitas postur sangat stabil')} (${avgAcc}% ${t('bersih')}, Grade ${gradeForScore(avgScore)}). ${t('Pertahankan kontrol kedalaman sendi saat repetisi meningkat.')}`;
      } else if (weakest) {
        coachTip = `${t('Fokus evaluasi utama pada')} ${weakest.type} (${weakest.cleanPct}% ${t('bersih')}, ${t('sudut rata-rata')} ${weakest.angle}°). ${t('Jaga kontrol kelurusan postur sebelum menaikkan kecepatan repetisi.')}`;
      }
    }

    return {
      count,
      totalReps,
      totalClean,
      badReps: Math.max(0, totalReps - totalClean),
      avgScore,
      grade: count > 0 ? gradeForScore(avgScore) : '-',
      avgAcc,
      avgAngle,
      calories,
      durationLabel,
      perExercise,
      maxCategory,
      coachTip,
    };
  }, [filteredSessions, t]);

  const activeBar = Math.min(selectedIdx, Math.max(0, chartSeries.length - 1));
  const maxChartVal =
    metric === 'reps'
      ? Math.max(1, ...chartSeries.map(c => c.value))
      : 100;
  const activePoint = chartSeries[activeBar];

  return (
    <DetailShell
      eyebrow="ANALIS OLAHRAGA"
      title="Statistik & evaluasi"
      onBack={() => goBack()}>
      {/* Pemilih Periode (>= 44dp) */}
      <View style={styles.periodTabs}>
        {PERIODS.map(p => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                setPeriod(p);
                setSelectedIdx(0);
              }}
              style={[styles.periodBtn, active && styles.periodBtnActive]}>
              <Text
                numberOfLines={1}
                style={[styles.periodBtnText, active && styles.periodBtnTextActive]}>
                {t(p)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Filter Jenis Gerakan */}
      <View style={styles.exerciseFilterRow}>
        {ANALYTICS_EXERCISES.map(ex => {
          const active = exerciseFilter === ex;
          return (
            <Pressable
              key={ex}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => {
                setExerciseFilter(ex);
                setSelectedIdx(0);
              }}
              style={[styles.exChip, active && styles.exChipActive]}>
              <Text style={[styles.exChipText, active && styles.exChipTextActive]}>
                {ex === 'Semua' ? t('Semua') : ex}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Kartu Grafik Batang Interaktif + Switcher Metrik */}
      <View style={styles.chartCard}>
        <View style={styles.chartHeader}>
          <View>
            <Text style={styles.chartSubtitle}>
              {metric === 'reps'
                ? t('Repetisi per sesi')
                : metric === 'score'
                ? t('Skor postur per sesi')
                : t('Akurasi bersih per sesi')}
            </Text>
            <Text style={styles.chartTotal}>
              {metric === 'reps'
                ? `${periodStats.totalReps} reps`
                : metric === 'score'
                ? `${periodStats.avgScore} / 100`
                : `${periodStats.avgAcc}%`}
            </Text>
          </View>
          {activePoint && (
            <Pressable
              accessibilityRole="button"
              onPress={() => openSession(activePoint.session)}
              style={styles.chartSelectedChip}>
              <Text style={styles.chartSelectedVal}>
                {metric === 'reps'
                  ? `${activePoint.value} reps`
                  : metric === 'score'
                  ? `${activePoint.value} pts`
                  : `${activePoint.value}%`}
              </Text>
              <Text style={styles.chartSelectedSub}>{activePoint.sub}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.metricToggleRow}>
          {(
            [
              ['reps', t('Repetisi')],
              ['score', t('Skor Form')],
              ['accuracy', t('Akurasi %')],
            ] as const
          ).map(([key, label]) => {
            const active = metric === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setMetric(key)}
                style={[styles.metricTabBtn, active && styles.metricTabBtnActive]}>
                <Text
                  style={[
                    styles.metricTabText,
                    active && styles.metricTabTextActive,
                  ]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {chartSeries.length === 0 ? (
          <View style={styles.emptyChartArea}>
            <Text style={styles.emptyBody}>{t('Belum ada riwayat latihan')}</Text>
          </View>
        ) : (
          <View style={styles.chartBarsArea}>
            {chartSeries.map((pt, idx) => {
              const active = idx === activeBar;
              const pct = Math.max(16, Math.round((pt.value / maxChartVal) * 100));
              return (
                <Pressable
                  key={`pt-${pt.session.id}`}
                  accessibilityRole="button"
                  onPress={() => setSelectedIdx(idx)}
                  style={styles.chartBarCol}>
                  <Text style={styles.chartBarTopVal}>{pt.value}</Text>
                  <View style={styles.chartBarTrack}>
                    <View
                      style={[
                        styles.chartBarFill,
                        {
                          height: `${pct}%`,
                          backgroundColor: active
                            ? palette.wine
                            : palette.wineSoftBar,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.chartAxisLabel}>{pt.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {/* 6 Kartu Metrik Utama Analis Olahraga */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Total latihan')}</Text>
          <Text style={styles.metricBoxVal}>{periodStats.count}</Text>
          <Text style={styles.metricBoxUnit}>{t('sesi')}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Total repetisi')}</Text>
          <Text style={styles.metricBoxVal}>{periodStats.totalReps}</Text>
          <Text style={styles.metricBoxUnit}>
            {`${periodStats.totalClean} ${t('bersih')} · ${periodStats.badReps} ${t('koreksi')}`}
          </Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Rata-rata skor')}</Text>
          <Text style={styles.metricBoxVal}>{periodStats.avgScore}</Text>
          <Text style={styles.metricBoxUnit}>{`Grade ${periodStats.grade} (/100)`}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Akurasi postur')}</Text>
          <Text style={styles.metricBoxVal}>{`${periodStats.avgAcc}%`}</Text>
          <Text style={styles.metricBoxUnit}>{`${t('Sudut')} ${periodStats.avgAngle}°`}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Durasi aktif')}</Text>
          <Text style={styles.metricBoxVal}>{periodStats.durationLabel}</Text>
          <Text style={styles.metricBoxUnit}>{t('Akumulasi set')}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Estimasi energi')}</Text>
          <Text style={styles.metricBoxVal}>{periodStats.calories}</Text>
          <Text style={styles.metricBoxUnit}>kkal</Text>
        </View>
      </View>

      {/* Distribusi & Performa per Jenis Latihan */}
      <View style={styles.breakdownCard}>
        <Text style={styles.eyebrow}>{t('ANALISIS PER GERAKAN')}</Text>
        {periodStats.perExercise.map(item => {
          const widthPct =
            item.reps > 0
              ? Math.max(8, Math.round((item.reps / periodStats.maxCategory) * 100))
              : 0;
          return (
            <View key={item.type} style={styles.breakdownRow}>
              <View style={styles.breakdownHeader}>
                <Text style={styles.breakdownName}>{item.type}</Text>
                <Text style={styles.breakdownCount}>
                  {item.sets > 0
                    ? `${item.reps} reps · ${item.cleanPct}% · ${t('Skor')} ${item.score} · ${item.angle}°`
                    : `0 reps`}
                </Text>
              </View>
              <View style={styles.breakdownTrack}>
                <View style={[styles.breakdownFill, { width: `${widthPct}%` }]} />
              </View>
            </View>
          );
        })}
      </View>

      {/* Rekomendasi Otomatis Analis Olahraga */}
      <View style={styles.feedbackCard}>
        <Text style={styles.eyebrow}>{t('REKOMENDASI ANALIS OLAHRAGA')}</Text>
        <Text style={styles.feedbackBody}>{periodStats.coachTip}</Text>
      </View>

      {/* Kelola Cache & Data Dummy */}
      <View style={styles.cacheManageCard}>
        <Text style={styles.eyebrow}>{t('KELOLA CACHE DATA')}</Text>
        <Text style={styles.cacheInfoText}>
          {`${t('Data disimpan lokal di cache perangkat.')} (${sessions.length} ${t('sesi')}: ${sessions.length - dummyCount} ${t('nyata')}, ${dummyCount} ${t('dummy')})`}
        </Text>

        <View style={styles.cacheBtnRow}>
          {dummyCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                Alert.alert(
                  t('Hapus semua data dummy?'),
                  t('Sesi latihan nyata dari kamera akan tetap dipertahankan di cache.'),
                  [
                    { text: t('Batal'), style: 'cancel' },
                    {
                      text: t('Hapus'),
                      style: 'destructive',
                      onPress: () => {
                        clearDummySessions();
                      },
                    },
                  ],
                )
              }
              style={styles.cacheSecondaryBtn}>
              <Text style={styles.cacheSecondaryText}>
                {`${t('Hapus data dummy')} (${dummyCount})`}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => restoreDummySessions()}
              style={styles.cacheSecondaryBtn}>
              <Text style={styles.cacheSecondaryText}>{t('Muat data dummy laporan')}</Text>
            </Pressable>
          )}
        </View>

        {sessions.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              Alert.alert(
                t('Hapus semua riwayat?'),
                t('Seluruh data riwayat nyata dan contoh akan dihapus dari cache perangkat.'),
                [
                  { text: t('Batal'), style: 'cancel' },
                  {
                    text: t('Hapus semua'),
                    style: 'destructive',
                    onPress: () => {
                      clearSessions();
                    },
                  },
                ],
              )
            }
            style={styles.clearBtn}>
            <Text style={styles.clearBtnText}>{t('Hapus semua riwayat')}</Text>
          </Pressable>
        )}
      </View>
    </DetailShell>
  );
};

export const SessionDetailScreen: React.FC<{ session: SessionRecord | null }> = ({
  session,
}) => {
  const { go, startExerciseAnalysis, deleteSession, t } = useApp();

  if (!session) {
    return (
      <DetailShell
        eyebrow="PROGRES LATIHAN"
        title="Hasil analisis"
        onBack={() => go('history')}>
        <Text style={styles.emptyBody}>{t('Belum ada riwayat latihan')}</Text>
      </DetailShell>
    );
  }

  const goodScore = session.score >= 80;

  return (
    <DetailShell
      eyebrow={`${session.type.toUpperCase()} · ${session.dateLabel.toUpperCase()}`}
      title="Hasil analisis"
      onBack={() => go('history')}>
      {session.isDummy && (
        <View style={styles.detailDummyBanner}>
          <Text style={styles.detailDummyText}>
            {t('CONTOH DATA LAPORAN (CACHE LOKAL)')}
          </Text>
        </View>
      )}

      {/* Kartu Skor Cincin */}
      <View style={styles.resultScoreCard}>
        <View style={styles.scoreRing}>
          <Text style={styles.scoreRingVal}>{session.score}</Text>
          <Text style={styles.scoreRingLabel}>{t('SKOR')}</Text>
        </View>
        <View style={styles.resultScoreCopy}>
          <Text style={styles.resultEyebrow}>{t('POSTUR KESELURUHAN')}</Text>
          <Text style={styles.resultHeading}>
            {t(goodScore ? 'Sangat baik' : 'Perlu koreksi form')}
          </Text>
          <Text style={styles.resultSub}>{session.feedback}</Text>
        </View>
      </View>

      {/* 4 Metrik Detail Sesi */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('REPETISI')}</Text>
          <Text style={styles.metricBoxVal}>{session.repCount}</Text>
          <Text style={styles.metricBoxUnit}>{`${session.cleanReps} ${t('Bersih')}`}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('DURASI')}</Text>
          <Text style={styles.metricBoxVal}>{session.durationFormatted}</Text>
          <Text style={styles.metricBoxUnit}>{t('Waktu aktif')}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('AKURASI')}</Text>
          <Text style={styles.metricBoxVal}>{`${session.accuracy}%`}</Text>
          <Text style={styles.metricBoxUnit}>{t('Rasio bersih')}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('SUDUT SENDI')}</Text>
          <Text style={styles.metricBoxVal}>{`${session.avgAngle}°`}</Text>
          <Text style={styles.metricBoxUnit}>{t('Rentang kerja')}</Text>
        </View>
      </View>

      {/* Catatan Biomekanika */}
      <View style={styles.feedbackCard}>
        <Text style={styles.eyebrow}>{t('CATATAN BIOMEKANIKA')}</Text>
        <Text style={styles.feedbackTitle}>
          {t(
            goodScore
              ? 'Pertahankan postur tubuhmu'
              : 'Fokus perbaikan set berikutnya',
          )}
        </Text>
        <Text style={styles.feedbackBody}>{session.feedback}</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => startExerciseAnalysis(session.type)}
        style={styles.repeatBtn}>
        <Text style={styles.repeatBtnText}>{t('Latihan lagi')}</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() =>
          Alert.alert(
            t('Hapus sesi ini?'),
            `${session.type} (${session.dateLabel}, ${session.repCount} reps)`,
            [
              { text: t('Batal'), style: 'cancel' },
              {
                text: t('Hapus'),
                style: 'destructive',
                onPress: async () => {
                  await deleteSession(session.id);
                  go('history');
                },
              },
            ],
          )
        }
        style={styles.clearBtn}>
        <Text style={styles.clearBtnText}>{t('Hapus sesi ini')}</Text>
      </Pressable>
    </DetailShell>
  );
};

const styles = StyleSheet.create({
  pageHead: {
    paddingVertical: 10,
  },
  eyebrow: {
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  pageTitle: {
    marginTop: 4,
    color: palette.ink,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  overviewCard: {
    marginTop: 8,
    minHeight: 148,
    padding: 20,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  overviewLeft: {
    flex: 1,
  },
  overviewEyebrow: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  overviewCount: {
    marginTop: 6,
    color: palette.white,
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  overviewSub: {
    marginTop: 4,
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: typeScale.caption,
  },
  overviewLinkRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  overviewLinkText: {
    color: palette.white,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  miniBarsRow: {
    height: 82,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  miniBarHit: {
    width: 18,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  miniBarFill: {
    width: 12,
    borderRadius: 3,
  },
  miniBarTooltip: {
    marginBottom: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: palette.white,
  },
  miniBarTooltipText: {
    color: palette.wine,
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  listHeaderRow: {
    marginTop: 22,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listHeading: {
    color: palette.ink,
    fontSize: typeScale.section,
    fontWeight: '800',
  },
  filterToggleBtn: {
    minHeight: touch.minTarget,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterToggleText: {
    color: palette.wine,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dummyChipBtn: {
    minHeight: touch.minTarget,
    paddingHorizontal: 10,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.wineBorder,
    backgroundColor: palette.wineTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dummyChipText: {
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  emptyActionsWrap: {
    marginTop: 16,
    width: '100%',
    gap: 10,
    alignItems: 'center',
  },
  emptySecondaryBtn: {
    minHeight: touch.minTarget,
    paddingHorizontal: 18,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySecondaryText: {
    color: palette.ink,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  filterRow: {
    marginBottom: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterPill: {
    minHeight: touch.minTarget,
    paddingHorizontal: 14,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    borderColor: palette.wine,
    backgroundColor: palette.wine,
  },
  filterPillText: {
    color: palette.muted,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  filterPillTextActive: {
    color: palette.white,
  },
  emptyCard: {
    padding: 22,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
  },
  emptyTitle: {
    color: palette.ink,
    fontSize: typeScale.cardTitle,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyBody: {
    marginTop: 6,
    color: palette.muted,
    fontSize: typeScale.label,
    lineHeight: 20,
    textAlign: 'center',
  },
  emptyActionBtn: {
    marginTop: 16,
    minHeight: touch.minTarget,
    paddingHorizontal: 20,
    borderRadius: radius.control,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: {
    color: palette.white,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  sessionListCard: {
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    overflow: 'hidden',
  },
  sessionItem: {
    minHeight: 78,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  sessionIconBox: {
    width: 42,
    height: 42,
    borderRadius: radius.control,
    backgroundColor: palette.wineTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionInfo: {
    flex: 1,
  },
  sessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dummyBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: palette.wineTint,
    borderWidth: 1,
    borderColor: palette.wineBorder,
  },
  dummyBadgeText: {
    color: palette.wine,
    fontSize: 10,
    fontWeight: '800',
  },
  sessionType: {
    color: palette.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  sessionMeta: {
    marginTop: 3,
    color: palette.muted,
    fontSize: typeScale.caption,
  },
  scoreCol: {
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  deleteIconBtn: {
    width: touch.minTarget,
    height: touch.minTarget,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreVal: {
    color: palette.wine,
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  scoreLabel: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  periodTabs: {
    padding: 4,
    borderRadius: radius.card,
    backgroundColor: palette.surfaceSubtle,
    flexDirection: 'row',
    gap: 6,
  },
  periodBtn: {
    flex: 1,
    minHeight: touch.minTarget,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  periodBtnActive: {
    backgroundColor: palette.surface,
  },
  periodBtnText: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  periodBtnTextActive: {
    color: palette.wine,
  },
  exerciseFilterRow: {
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  exChip: {
    flexGrow: 1,
    minHeight: touch.minTarget,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exChipActive: {
    borderColor: palette.wine,
    backgroundColor: palette.wine,
  },
  exChipText: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  exChipTextActive: {
    color: palette.white,
  },
  metricToggleRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 6,
  },
  metricTabBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.control,
    backgroundColor: palette.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricTabBtnActive: {
    backgroundColor: palette.wineTint,
    borderWidth: 1,
    borderColor: palette.wineBorder,
  },
  metricTabText: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  metricTabTextActive: {
    color: palette.wine,
  },
  chartBarTopVal: {
    marginBottom: 4,
    color: palette.muted,
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  chartCard: {
    marginTop: 16,
    padding: 18,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  chartSubtitle: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  chartTotal: {
    marginTop: 4,
    color: palette.ink,
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  chartSelectedChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.control,
    backgroundColor: palette.wineTint,
    alignItems: 'center',
  },
  chartSelectedVal: {
    color: palette.wine,
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  chartSelectedSub: {
    color: palette.wine,
    fontSize: typeScale.caption,
  },
  emptyChartArea: {
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartBarsArea: {
    marginTop: 18,
    height: 170,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    gap: 8,
  },
  chartBarCol: {
    flex: 1,
    minWidth: touch.minTarget - 8,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  chartBarTrack: {
    flex: 1,
    width: '100%',
    maxWidth: 28,
    justifyContent: 'flex-end',
  },
  chartBarFill: {
    width: '100%',
    borderRadius: 6,
  },
  chartAxisLabel: {
    marginTop: 6,
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  metricsGrid: {
    marginTop: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metricBox: {
    width: '48%',
    flexGrow: 1,
    minHeight: 94,
    padding: 15,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    justifyContent: 'space-between',
  },
  metricBoxLabel: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  metricBoxVal: {
    marginTop: 6,
    color: palette.ink,
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metricBoxUnit: {
    marginTop: 4,
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  breakdownCard: {
    marginTop: 16,
    padding: 18,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    gap: 12,
  },
  breakdownRow: {
    gap: 6,
  },
  breakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  breakdownName: {
    color: palette.ink,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  breakdownCount: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontVariant: ['tabular-nums'],
  },
  breakdownTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.surfaceSubtle,
    overflow: 'hidden',
  },
  breakdownFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: palette.wine,
  },
  clearBtn: {
    marginTop: 18,
    minHeight: touch.minTarget,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.wineBorder,
    backgroundColor: palette.wineTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnText: {
    color: palette.wine,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  cacheManageCard: {
    marginTop: 16,
    padding: 18,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
  },
  cacheInfoText: {
    marginTop: 6,
    color: palette.muted,
    fontSize: typeScale.caption,
    lineHeight: 18,
  },
  cacheBtnRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 8,
  },
  cacheSecondaryBtn: {
    flex: 1,
    minHeight: touch.minTarget,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  cacheSecondaryText: {
    color: palette.ink,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  detailDummyBanner: {
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.control,
    backgroundColor: palette.wineTint,
    borderWidth: 1,
    borderColor: palette.wineBorder,
    alignItems: 'center',
  },
  detailDummyText: {
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  resultScoreCard: {
    padding: 20,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  scoreRing: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 4,
    borderColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreRingVal: {
    color: palette.white,
    fontSize: 24,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  scoreRingLabel: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  resultScoreCopy: {
    flex: 1,
  },
  resultEyebrow: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  resultHeading: {
    marginTop: 4,
    color: palette.white,
    fontSize: 20,
    fontWeight: '800',
  },
  resultSub: {
    marginTop: 4,
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: typeScale.caption,
    lineHeight: 18,
  },
  feedbackCard: {
    marginTop: 14,
    padding: 18,
    borderRadius: radius.card,
    borderLeftWidth: 4,
    borderLeftColor: palette.wine,
    backgroundColor: palette.wineTint,
  },
  feedbackTitle: {
    marginTop: 6,
    color: palette.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  feedbackBody: {
    marginTop: 6,
    color: palette.muted,
    fontSize: typeScale.label,
    lineHeight: 20,
  },
  repeatBtn: {
    marginTop: 18,
    minHeight: 52,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatBtnText: {
    color: palette.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
