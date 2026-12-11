import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import heroImg from '../assets/pushup_hero.jpg';
import { AppIcon, type IconName } from '../components/AppIcon';
import { AppShell } from '../components/AppShell';
import { useApp, type ExerciseLabel } from '../state/AppContext';
import { palette, radius, touch, typeScale } from '../theme/tokens';

const WEEK_LABELS = ['S', 'S', 'R', 'K', 'J', 'S', 'M'];

const QUICK_EXERCISES: {
  label: ExerciseLabel;
  icon: IconName;
  subKey: string;
}[] = [
  { label: 'Squat', icon: 'squat', subKey: 'Tubuh bawah' },
  { label: 'Push-up', icon: 'pushup', subKey: 'Tubuh atas' },
  { label: 'Sit-up', icon: 'situp', subKey: 'Otot inti' },
];

export const HomeScreen: React.FC = () => {
  const { profile, sessions, stats, go, startExerciseAnalysis, t } = useApp();
  const firstName = profile.name.trim().split(/\s+/)[0] || 'Atlet';

  return (
    <AppShell current="home">
      {/* Header Sapaan & Tombol Notifikasi */}
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.greetingSub}>{t('Selamat berlatih,')}</Text>
          <Text numberOfLines={1} style={styles.greetingName}>
            {firstName}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Notifikasi')}
          onPress={() => go('notifications')}
          style={({ pressed }) => [
            styles.bellBtn,
            pressed && { backgroundColor: palette.wineTint },
          ]}>
          <AppIcon name="bell" size={21} color={palette.ink} />
          {sessions.length > 0 && <View style={styles.unreadDot} />}
        </Pressable>
      </View>

      {/* Kartu Streak Mingguan (Dihitung 100% dari sesi latihan nyata) */}
      <View style={styles.streakCard}>
        <View style={styles.streakTopRow}>
          <View style={styles.streakCopy}>
            <Text style={styles.streakEyebrow}>{t('RENTETAN LATIHAN')}</Text>
            <Text style={styles.streakTitle}>{t('Konsistensi mingguan')}</Text>
            <Text style={styles.streakSub}>
              {stats.streakDays > 0
                ? t('Aktif berlatih pada minggu berjalan.')
                : t('Belum ada sesi minggu ini. Mulai 1 set latihan hari ini.')}
            </Text>
          </View>
          <View style={styles.streakCounter}>
            <AppIcon name="flame" size={25} color="#f5a3b9" />
            <View style={styles.streakNumCol}>
              <Text style={styles.streakNumber}>{stats.streakDays}</Text>
              <Text style={styles.streakUnit}>{t('HARI')}</Text>
            </View>
          </View>
        </View>

        <View style={styles.weekRow}>
          {WEEK_LABELS.map((day, idx) => {
            const done = stats.weekDaysDone[idx];
            const isToday = idx === stats.todayWeekdayIdx;
            return (
              <View key={`day-${idx}`} style={styles.dayCol}>
                <View
                  style={[
                    styles.dayCircle,
                    done && styles.dayCircleDone,
                    !done && isToday && styles.dayCircleToday,
                  ]}>
                  {done && <AppIcon name="check" size={12} color={palette.wine} />}
                </View>
                <Text style={styles.dayLabel}>{day}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* Pilih Gerakan & Kartu Hero Latihan */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>{t('PILIH GERAKAN')}</Text>
            <Text style={styles.sectionTitle}>{t('Mulai analisis')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => go('analyze')}
            style={styles.linkAction}>
            <Text style={styles.linkActionText}>{t('Buka kamera')}</Text>
            <AppIcon name="chevronRight" size={16} color={palette.wine} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Evaluasi Push-up')}
          onPress={() => startExerciseAnalysis('Push-up')}
          style={({ pressed }) => [styles.heroWorkout, pressed && { opacity: 0.92 }]}>
          <Image source={heroImg} style={styles.heroBg} resizeMode="cover" />
          <View style={styles.heroScrim} />
          <View style={styles.heroContent}>
            <Text style={styles.heroKicker}>{t('LATIHAN UTAMA')}</Text>
            <Text style={styles.heroTitle}>{t('Evaluasi Push-up')}</Text>
            <Text style={styles.heroDesc}>
              {t('Deteksi sudut siku (90° hingga 150°) dan kelurusan punggung')}
            </Text>
            <View style={styles.playCircle}>
              <AppIcon name="play" size={16} color={palette.white} />
            </View>
          </View>
        </Pressable>

        {/* Tombol Cepat 3 Jenis Latihan (Langsung mengaktifkan mode di layar Analisis) */}
        <View style={styles.exerciseRow}>
          {QUICK_EXERCISES.map(item => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => startExerciseAnalysis(item.label)}
              style={({ pressed }) => [
                styles.exerciseCard,
                pressed && { borderColor: palette.wine, backgroundColor: palette.wineTint },
              ]}>
              <View style={styles.exerciseIconBox}>
                <AppIcon name={item.icon} size={24} color={palette.wine} />
              </View>
              <Text style={styles.exerciseName}>{item.label}</Text>
              <Text style={styles.exerciseSub}>{t(item.subKey)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Ringkasan 7 Hari Terakhir (Data Nyata / Cache + Pintasan ke Analis Olahraga) */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionEyebrow}>{t('7 HARI TERAKHIR')}</Text>
            <Text style={styles.sectionTitle}>{t('Ringkasan sesi nyata')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => go('analytics')}
            style={styles.linkAction}>
            <Text style={styles.linkActionText}>{t('Analis olahraga')}</Text>
            <AppIcon name="chevronRight" size={16} color={palette.wine} />
          </Pressable>
        </View>

        {stats.last7DaysAccuracy === null ? (
          <View style={styles.emptySummaryCard}>
            <Text style={styles.emptySummaryText}>
              {t(
                'Belum ada data 7 hari terakhir. Selesaikan satu sesi di tab Analisis untuk mengisi metrik ini.',
              )}
            </Text>
          </View>
        ) : (
          <View style={styles.summaryGrid}>
            <View style={styles.summaryCard}>
              <View style={styles.summaryIconPos}>
                <AppIcon name="clock" size={20} color={palette.wine} />
              </View>
              <Text style={styles.summaryValue}>{stats.last7DaysMinutes}</Text>
              <Text style={styles.summaryLabel}>{t('Menit latihan')}</Text>
            </View>
            <View style={styles.summaryCard}>
              <View style={styles.summaryIconPos}>
                <AppIcon name="target" size={20} color={palette.wine} />
              </View>
              <Text style={styles.summaryValue}>{`${stats.last7DaysAccuracy}%`}</Text>
              <Text style={styles.summaryLabel}>{t('Akurasi bersih')}</Text>
            </View>
          </View>
        )}
      </View>
    </AppShell>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
  },
  greetingSub: {
    color: palette.muted,
    fontSize: typeScale.label,
    fontWeight: '600',
  },
  greetingName: {
    marginTop: 2,
    color: palette.ink,
    fontSize: typeScale.title,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  bellBtn: {
    width: touch.minTarget,
    height: touch.minTarget,
    borderRadius: touch.minTarget / 2,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.wineBright,
    borderWidth: 1.5,
    borderColor: palette.surface,
  },
  streakCard: {
    marginTop: 10,
    padding: 20,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
  },
  streakTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  streakCopy: {
    flex: 1,
  },
  streakEyebrow: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  streakTitle: {
    marginTop: 4,
    color: palette.white,
    fontSize: 20,
    fontWeight: '800',
  },
  streakSub: {
    marginTop: 4,
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: typeScale.caption,
    lineHeight: 17,
  },
  streakCounter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  streakNumCol: {
    alignItems: 'center',
  },
  streakNumber: {
    color: palette.white,
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  streakUnit: {
    color: 'rgba(255, 255, 255, 0.82)',
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  weekRow: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.2)',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayCol: {
    alignItems: 'center',
    gap: 6,
  },
  dayCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleDone: {
    backgroundColor: palette.white,
    borderColor: palette.white,
  },
  dayCircleToday: {
    borderWidth: 2,
    borderColor: '#f5a3b9',
  },
  dayLabel: {
    color: 'rgba(255, 255, 255, 0.86)',
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  sectionBlock: {
    marginTop: 26,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionEyebrow: {
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  sectionTitle: {
    marginTop: 3,
    color: palette.ink,
    fontSize: typeScale.section,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  linkAction: {
    minHeight: touch.minTarget,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  linkActionText: {
    color: palette.wine,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  heroWorkout: {
    height: 192,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: palette.camBg,
    position: 'relative',
  },
  heroBg: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0.72,
  },
  heroScrim: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(16, 17, 21, 0.62)',
  },
  heroContent: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
  },
  heroKicker: {
    color: '#f5a3b9',
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  heroTitle: {
    marginTop: 6,
    color: palette.white,
    fontSize: 21,
    fontWeight: '800',
  },
  heroDesc: {
    marginTop: 4,
    maxWidth: 250,
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: typeScale.label,
    lineHeight: 18,
  },
  playCircle: {
    marginTop: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: palette.wineBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseRow: {
    marginTop: 10,
    flexDirection: 'row',
    gap: 10,
  },
  exerciseCard: {
    flex: 1,
    minHeight: 112,
    padding: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    justifyContent: 'space-between',
  },
  exerciseIconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.control,
    backgroundColor: palette.wineTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseName: {
    marginTop: 10,
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  exerciseSub: {
    marginTop: 2,
    color: palette.muted,
    fontSize: typeScale.caption,
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    minHeight: 98,
    padding: 16,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    justifyContent: 'space-between',
  },
  summaryIconPos: {
    position: 'absolute',
    top: 14,
    right: 14,
  },
  summaryValue: {
    color: palette.ink,
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    marginTop: 10,
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  emptySummaryCard: {
    padding: 16,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
  },
  emptySummaryText: {
    color: palette.muted,
    fontSize: typeScale.label,
    lineHeight: 19,
  },
});
