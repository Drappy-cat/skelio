import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  const { sessions, go, openSession, startExerciseAnalysis, t } = useApp();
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

  return (
    <AppShell current="history">
      <View style={styles.pageHead}>
        <Text style={styles.eyebrow}>{t('PROGRES LATIHAN')}</Text>
        <Text style={styles.pageTitle}>{t('Riwayat')}</Text>
      </View>

      {/* Kartu Ringkasan Riwayat (Interaktif ke layar Analitik) */}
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
          <Text style={styles.overviewSub}>{t('Dihitung dari latihan nyata')}</Text>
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

      {/* Daftar Sesi atau Empty State Jujur */}
      {visibleSessions.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>{t('Belum ada riwayat latihan')}</Text>
          <Text style={styles.emptyBody}>
            {t(
              'Tekan tombol Mulai Analisis di tab Analisis, lakukan minimal 1 repetisi, lalu tekan Selesai & Simpan.',
            )}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => startExerciseAnalysis('Push-up')}
            style={styles.emptyActionBtn}>
            <Text style={styles.emptyActionText}>{t('Mulai analisis')}</Text>
          </Pressable>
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
                <Text style={styles.sessionType}>{session.type}</Text>
                <Text style={styles.sessionMeta}>
                  {`${session.dateLabel} · ${session.repCount} reps`}
                </Text>
              </View>
              <View style={styles.scoreCol}>
                <Text style={styles.scoreVal}>{session.score}</Text>
                <Text style={styles.scoreLabel}>{t('SKOR')}</Text>
              </View>
              <AppIcon name="chevronRight" size={16} color={palette.muted} />
            </Pressable>
          ))}
        </View>
      )}
    </AppShell>
  );
};

type PeriodKey = '7 Sesi Terakhir' | '30 Hari' | '90 Hari';
const PERIODS: PeriodKey[] = ['7 Sesi Terakhir', '30 Hari', '90 Hari'];

export const AnalyticsScreen: React.FC = () => {
  const { sessions, stats, go, clearSessions, t } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('7 Sesi Terakhir');
  const [selectedIdx, setSelectedIdx] = useState(0);

  // Seluruh titik grafik dihitung murni dari sesi latihan nyata (tanpa array fiktif)
  const chartSeries = useMemo(() => {
    const now = Date.now();
    const cutoff =
      period === '30 Hari'
        ? now - 30 * 86_400_000
        : period === '90 Hari'
        ? now - 90 * 86_400_000
        : 0;
    const filtered =
      period === '7 Sesi Terakhir'
        ? sessions.slice(0, 7).reverse()
        : sessions
            .filter(s => s.timestampMs >= cutoff)
            .slice(0, 8)
            .reverse();

    return filtered.map((s, i) => ({
      label: `#${i + 1}`,
      value: s.repCount,
      sub: s.dateLabel.split(',')[0] ?? `#${i + 1}`,
    }));
  }, [period, sessions]);

  const activeBar = Math.min(selectedIdx, Math.max(0, chartSeries.length - 1));
  const maxChartVal = Math.max(1, ...chartSeries.map(c => c.value));
  const periodSum = chartSeries.reduce((acc, c) => acc + c.value, 0);
  const maxCategory = Math.max(
    1,
    stats.pushupReps,
    stats.squatReps,
    stats.situpReps,
  );

  return (
    <DetailShell
      eyebrow="DETAIL AKTIVITAS"
      title="Statistik latihan"
      onBack={() => go('history')}>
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

      {/* Kartu Grafik Batang */}
      <View style={styles.chartCard}>
        <View style={styles.chartHeader}>
          <View>
            <Text style={styles.chartSubtitle}>{t('Repetisi per periode')}</Text>
            <Text style={styles.chartTotal}>{`${periodSum} reps`}</Text>
          </View>
          {chartSeries.length > 0 && (
            <View style={styles.chartSelectedChip}>
              <Text style={styles.chartSelectedVal}>
                {chartSeries[activeBar]?.value ?? 0}
              </Text>
              <Text style={styles.chartSelectedSub}>
                {chartSeries[activeBar]?.sub ?? ''}
              </Text>
            </View>
          )}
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
                  key={`pt-${idx}`}
                  accessibilityRole="button"
                  onPress={() => setSelectedIdx(idx)}
                  style={styles.chartBarCol}>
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

      {/* 4 Kartu Metrik Utama */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Total latihan')}</Text>
          <Text style={styles.metricBoxVal}>{stats.totalSessions}</Text>
          <Text style={styles.metricBoxUnit}>{t('sesi')}</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Total repetisi')}</Text>
          <Text style={styles.metricBoxVal}>{stats.totalReps}</Text>
          <Text style={styles.metricBoxUnit}>reps</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Rata-rata skor')}</Text>
          <Text style={styles.metricBoxVal}>
            {stats.avgScore !== null ? `${stats.avgScore}` : '0'}
          </Text>
          <Text style={styles.metricBoxUnit}>/ 100</Text>
        </View>
        <View style={styles.metricBox}>
          <Text style={styles.metricBoxLabel}>{t('Repetisi bersih')}</Text>
          <Text style={styles.metricBoxVal}>{stats.totalCleanReps}</Text>
          <Text style={styles.metricBoxUnit}>{`${stats.cleanPct}%`}</Text>
        </View>
      </View>

      {/* Distribusi Jenis Latihan */}
      <View style={styles.breakdownCard}>
        <Text style={styles.eyebrow}>{t('DISTRIBUSI GERAKAN')}</Text>
        {(
          [
            ['Push-up', stats.pushupReps],
            ['Squat', stats.squatReps],
            ['Sit-up', stats.situpReps],
          ] as const
        ).map(([name, count]) => {
          const widthPct = count > 0 ? Math.max(8, Math.round((count / maxCategory) * 100)) : 0;
          return (
            <View key={name} style={styles.breakdownRow}>
              <View style={styles.breakdownHeader}>
                <Text style={styles.breakdownName}>{name}</Text>
                <Text style={styles.breakdownCount}>{`${count} reps`}</Text>
              </View>
              <View style={styles.breakdownTrack}>
                <View style={[styles.breakdownFill, { width: `${widthPct}%` }]} />
              </View>
            </View>
          );
        })}
      </View>

      {sessions.length > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={clearSessions}
          style={styles.clearBtn}>
          <Text style={styles.clearBtnText}>{t('Hapus semua riwayat')}</Text>
        </Pressable>
      )}
    </DetailShell>
  );
};

export const SessionDetailScreen: React.FC<{ session: SessionRecord | null }> = ({
  session,
}) => {
  const { go, startExerciseAnalysis, t } = useApp();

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
