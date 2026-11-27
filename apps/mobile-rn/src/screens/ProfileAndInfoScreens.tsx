import React, { useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import logoImg from '../assets/skelio_logo.png';
import { AppIcon, type IconName } from '../components/AppIcon';
import { AppShell, DetailShell } from '../components/AppShell';
import { systemBridge } from '../engine/systemBridge';
import { getInitials, useApp } from '../state/AppContext';
import { palette, radius, touch, typeScale } from '../theme/tokens';

export const ProfileScreen: React.FC = () => {
  const { profile, stats, go, signOut, t } = useApp();
  const initials = getInitials(profile.name);

  const menuRows: {
    icon: IconName;
    label: string;
    onPress: () => void;
    danger?: boolean;
  }[] = [
    { icon: 'user', label: 'Edit profil', onPress: () => go('editProfile') },
    { icon: 'settings', label: 'Pengaturan aplikasi', onPress: () => go('settings') },
    { icon: 'help', label: 'Bantuan SKELIO', onPress: () => go('help') },
    { icon: 'users', label: 'Tentang tim pengembang', onPress: () => go('about') },
    { icon: 'logout', label: 'Keluar akun', onPress: signOut, danger: true },
  ];

  return (
    <AppShell current="profile">
      <View style={styles.centerHead}>
        <Text style={styles.eyebrow}>{t('AKUN SAYA')}</Text>
        <Text style={styles.pageTitle}>{t('Profil')}</Text>
      </View>

      {/* Kartu Identitas Pengguna Nyata */}
      <View style={styles.profileCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarInitials}>{initials}</Text>
        </View>
        <Text style={styles.profileName}>{profile.name}</Text>
        <Text style={styles.profileEmail}>
          {profile.email || profile.program}
        </Text>
        <View style={styles.memberBadge}>
          <Text style={styles.memberBadgeText}>{t('PENGGUNA LOKAL · 2026')}</Text>
        </View>
      </View>

      {/* Statistik Nyata dari Seluruh Sesi Latihan */}
      <View style={styles.statsBar}>
        <View style={styles.statCell}>
          <Text style={styles.statVal}>{stats.totalSessions}</Text>
          <Text style={styles.statLabel}>{t('Total sesi')}</Text>
        </View>
        <View style={[styles.statCell, styles.statCellMid]}>
          <Text style={styles.statVal}>{stats.totalReps}</Text>
          <Text style={styles.statLabel}>{t('Total reps')}</Text>
        </View>
        <View style={styles.statCell}>
          <Text style={styles.statVal}>
            {stats.avgScore !== null ? `${stats.avgScore}%` : '0%'}
          </Text>
          <Text style={styles.statLabel}>{t('Rata skor')}</Text>
        </View>
      </View>

      {/* Daftar Menu Profil (>= 56dp per baris) */}
      <View style={styles.menuCard}>
        {menuRows.map((row, idx) => (
          <Pressable
            key={row.label}
            accessibilityRole="button"
            onPress={row.onPress}
            style={({ pressed }) => [
              styles.menuRow,
              idx === menuRows.length - 1 && { borderBottomWidth: 0 },
              pressed && { backgroundColor: palette.paper },
            ]}>
            <View
              style={[
                styles.menuIconBox,
                row.danger && { backgroundColor: palette.wineTint },
              ]}>
              <AppIcon
                name={row.icon}
                size={19}
                color={row.danger ? palette.wine : palette.ink}
              />
            </View>
            <Text
              style={[
                styles.menuLabel,
                row.danger && { color: palette.wine, fontWeight: '700' },
              ]}>
              {t(row.label)}
            </Text>
            {!row.danger && (
              <AppIcon name="chevronRight" size={16} color={palette.muted} />
            )}
          </Pressable>
        ))}
      </View>

      <Text style={styles.versionFoot}>SKELIO v4.0 · UNESA 2026</Text>
    </AppShell>
  );
};

export const NotificationsScreen: React.FC = () => {
  const { sessions, openSession, go, startExerciseAnalysis, t } = useApp();

  return (
    <DetailShell
      eyebrow="PEMBARUAN LATIHAN"
      title="Notifikasi"
      onBack={() => go('home')}>
      {sessions.length === 0 ? (
        <View style={styles.emptyNoticeCard}>
          <Text style={styles.emptyNoticeTitle}>
            {t('Belum ada notifikasi latihan')}
          </Text>
          <Text style={styles.emptyNoticeBody}>
            {t(
              'Setiap sesi latihan yang Anda simpan akan tercatat otomatis di halaman ini.',
            )}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => startExerciseAnalysis('Push-up')}
            style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>{t('Mulai analisis')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.menuCard}>
          {sessions.slice(0, 12).map((s, idx) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              onPress={() => openSession(s)}
              style={({ pressed }) => [
                styles.noticeRow,
                idx === Math.min(sessions.length, 12) - 1 && {
                  borderBottomWidth: 0,
                },
                pressed && { backgroundColor: palette.paper },
              ]}>
              <View
                style={[
                  styles.noticeDot,
                  idx === 0 && { backgroundColor: palette.wineBright },
                ]}
              />
              <View style={styles.noticeCopy}>
                <Text style={styles.noticeTitle}>
                  {`${s.type} · ${t('SKOR')} ${s.score}`}
                </Text>
                <Text style={styles.noticeBody}>
                  {`${s.repCount} reps (${s.cleanReps} ${t('Bersih')}) · ${s.durationFormatted}`}
                </Text>
                <Text style={styles.noticeTime}>{s.dateLabel}</Text>
              </View>
              <AppIcon name="chevronRight" size={16} color={palette.muted} />
            </Pressable>
          ))}
        </View>
      )}
    </DetailShell>
  );
};

export const EditProfileScreen: React.FC = () => {
  const { profile, updateProfile, go, t } = useApp();
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [program, setProgram] = useState(profile.program);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSave = async () => {
    if (!name.trim()) return;
    await updateProfile({
      name: name.trim(),
      email: email.trim(),
      program: program.trim() || 'S1 Teknik Informatika UNESA',
    });
    setSavedBanner(true);
  };

  return (
    <DetailShell
      eyebrow="INFORMASI PRIBADI"
      title="Edit profil"
      onBack={() => go('profile')}>
      <View style={styles.editAvatarWrap}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarInitials}>{getInitials(name)}</Text>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('Nama lengkap')}</Text>
        <TextInput
          value={name}
          onChangeText={val => {
            setName(val);
            setSavedBanner(false);
          }}
          style={styles.inputBox}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('Email')}</Text>
        <TextInput
          value={email}
          onChangeText={val => {
            setEmail(val);
            setSavedBanner(false);
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          placeholder="nama@unesa.ac.id"
          placeholderTextColor={palette.muted}
          style={styles.inputBox}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>{t('Program studi')}</Text>
        <TextInput
          value={program}
          onChangeText={val => {
            setProgram(val);
            setSavedBanner(false);
          }}
          style={styles.inputBox}
        />
      </View>

      {savedBanner && (
        <View style={styles.savedBox}>
          <AppIcon name="check" size={16} color={palette.goodTextLight} />
          <Text style={styles.savedBoxText}>{t('Profil berhasil diperbarui.')}</Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={handleSave}
        style={styles.primaryBtn}>
        <Text style={styles.primaryBtnText}>{t('Simpan perubahan')}</Text>
      </Pressable>
    </DetailShell>
  );
};

export const SettingsScreen: React.FC = () => {
  const { settings, updateSettings, previousScreen, go, t } = useApp();
  const [wsModal, setWsModal] = useState(false);
  const [draftWs, setDraftWs] = useState(settings.wsUrl);

  const backTarget = previousScreen === 'analyze' ? 'analyze' : 'profile';

  const toggleVoice = async () => {
    const next = !settings.voiceFeedback;
    await updateSettings({ voiceFeedback: next });
    if (next) {
      systemBridge.speak(
        settings.language === 'en' ? 'Voice coach active' : 'Suara pelatih aktif',
        settings.language,
      );
    } else {
      systemBridge.stopSpeaking();
    }
  };

  const toggleVibration = async () => {
    const next = !settings.vibration;
    await updateSettings({ vibration: next });
    if (next) {
      systemBridge.vibrateRep(true);
    }
  };

  return (
    <DetailShell
      eyebrow="PREFERENSI APLIKASI"
      title="Pengaturan"
      onBack={() => go(backTarget)}>
      <View style={styles.settingsGroup}>
        <Text style={styles.groupHeader}>{t('UMPAN BALIK LATIHAN')}</Text>

        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: settings.voiceFeedback }}
          onPress={toggleVoice}
          style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <Text style={styles.toggleTitle}>{t('Suara pelatih (TTS)')}</Text>
            <Text style={styles.toggleSub}>
              {t('Ucapkan hitungan repetisi dan peringatan postur secara langsung')}
            </Text>
          </View>
          <View
            style={[
              styles.switchTrack,
              settings.voiceFeedback && styles.switchTrackOn,
            ]}>
            <View
              style={[
                styles.switchThumb,
                settings.voiceFeedback && styles.switchThumbOn,
              ]}
            />
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: settings.vibration }}
          onPress={toggleVibration}
          style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
          <View style={styles.toggleCopy}>
            <Text style={styles.toggleTitle}>{t('Getaran repetisi')}</Text>
            <Text style={styles.toggleSub}>
              {t('Getar singkat saat repetisi valid tercatat')}
            </Text>
          </View>
          <View
            style={[
              styles.switchTrack,
              settings.vibration && styles.switchTrackOn,
            ]}>
            <View
              style={[
                styles.switchThumb,
                settings.vibration && styles.switchThumbOn,
              ]}
            />
          </View>
        </Pressable>
      </View>

      <View style={styles.settingsGroup}>
        <Text style={styles.groupHeader}>{t('KONEKSI & BAHASA')}</Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setDraftWs(settings.wsUrl);
            setWsModal(true);
          }}
          style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <Text style={styles.toggleTitle}>{t('Alamat Server WebSocket')}</Text>
            <Text numberOfLines={1} style={styles.toggleSub}>
              {settings.wsUrl}
            </Text>
          </View>
          <AppIcon name="chevronRight" size={16} color={palette.muted} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            updateSettings({
              language: settings.language === 'id' ? 'en' : 'id',
            })
          }
          style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
          <View style={styles.toggleCopy}>
            <Text style={styles.toggleTitle}>{t('Bahasa antarmuka')}</Text>
            <Text style={styles.toggleSub}>
              {settings.language === 'id' ? 'Bahasa Indonesia' : 'English'}
            </Text>
          </View>
          <AppIcon name="chevronRight" size={16} color={palette.muted} />
        </Pressable>
      </View>

      <Modal
        visible={wsModal}
        transparent
        animationType="fade"
        onRequestClose={() => setWsModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('Alamat Server WebSocket')}</Text>
            <TextInput
              value={draftWs}
              onChangeText={setDraftWs}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.inputBox}
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setWsModal(false)}
                style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>{t('Batal')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  if (draftWs.trim()) {
                    await updateSettings({ wsUrl: draftWs.trim() });
                  }
                  setWsModal(false);
                }}
                style={[styles.primaryBtn, { marginTop: 0, flex: 1 }]}>
                <Text style={styles.primaryBtnText}>{t('Simpan & Hubungkan')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </DetailShell>
  );
};

const FAQ_ITEMS: [string, string][] = [
  [
    'Bagaimana cara menghubungkan kamera HP ke server AI?',
    'Jalankan run_skelio.bat (pilih Mode 1: Server API Android) di laptop. Salin alamat ws://IP:8000/ws/pose yang muncul ke menu Server IP di aplikasi ini.',
  ],
  [
    'Mengapa repetisi belum bertambah saat bergerak?',
    'Pastikan seluruh tubuh (bahu, pinggul, lutut, hingga pergelangan kaki) masuk ke bingkai kamera dan tekukan sendi melewati ambang kedalaman (siku < 90° untuk Push-up, lutut < 95° untuk Squat).',
  ],
  [
    'Di mana data riwayat latihan saya disimpan?',
    'Seluruh profil dan riwayat sesi disimpan secara lokal di memori aplikasi ponsel Anda dan dapat dihapus kapan saja melalui menu Statistik.',
  ],
];

export const HelpScreen: React.FC = () => {
  const { go, t } = useApp();
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <DetailShell eyebrow="PUSAT INFORMASI" title="Bantuan" onBack={() => go('profile')}>
      <View style={styles.brandBanner}>
        <Image source={logoImg} style={styles.brandBannerLogo} />
        <View style={styles.brandBannerCopy}>
          <Text style={styles.brandBannerTitle}>SKELIO</Text>
          <Text style={styles.brandBannerSub}>
            Real-Time Biomechanical Analysis Pipeline
          </Text>
        </View>
      </View>

      <Text style={styles.faqHeading}>{t('Pertanyaan penggunaan')}</Text>
      <View style={styles.menuCard}>
        {FAQ_ITEMS.map(([q, a], idx) => {
          const isOpen = openIdx === idx;
          return (
            <Pressable
              key={q}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => setOpenIdx(isOpen ? null : idx)}
              style={[
                styles.faqRow,
                idx === FAQ_ITEMS.length - 1 && { borderBottomWidth: 0 },
              ]}>
              <View style={styles.faqQuestionRow}>
                <Text style={styles.faqQuestion}>{t(q)}</Text>
                <View style={isOpen ? { transform: [{ rotate: '180deg' }] } : undefined}>
                  <AppIcon name="chevronDown" size={16} color={palette.muted} />
                </View>
              </View>
              {isOpen && <Text style={styles.faqAnswer}>{t(a)}</Text>}
            </Pressable>
          );
        })}
      </View>

      <Pressable
        accessibilityRole="link"
        onPress={() => Linking.openURL('mailto:skelio@unesa.ac.id').catch(() => {})}
        style={styles.contactCard}>
        <AppIcon name="mail" size={20} color={palette.wine} />
        <View style={styles.contactCopy}>
          <Text style={styles.contactTitle}>{t('Hubungi tim SKELIO')}</Text>
          <Text style={styles.contactSub}>{t('Kelompok 11 Big Data UNESA')}</Text>
        </View>
        <AppIcon name="chevronRight" size={16} color={palette.muted} />
      </Pressable>
    </DetailShell>
  );
};

const TEAM_MEMBERS = [
  { name: 'Rizma Indra Pramudya', nim: '25051204370', initials: 'RI' },
  { name: 'Izora Elverda Narulita Putri', nim: '25051204287', initials: 'IE' },
  { name: 'Putera Al Khalidi', nim: '25051204362', initials: 'PA' },
  { name: "Muhammad Abdullah Ro'in", nim: '25051204270', initials: 'MR' },
];

export const AboutScreen: React.FC = () => {
  const { go, t } = useApp();

  return (
    <DetailShell
      eyebrow="TIM PENGEMBANG"
      title="Tentang tim pengembang"
      onBack={() => go('profile')}>
      <View style={styles.aboutHero}>
        <Image source={logoImg} style={styles.aboutLogo} />
        <View style={styles.aboutHeroCopy}>
          <Text style={styles.aboutHeroTitle}>{t('Tim di balik SKELIO')}</Text>
          <Text style={styles.aboutHeroBody}>
            {t(
              'SKELIO dikembangkan oleh Kelompok 11 untuk mata kuliah Big Data, Program Studi S1 Teknik Informatika, Universitas Negeri Surabaya (2026).',
            )}
          </Text>
        </View>
      </View>

      <Text style={[styles.eyebrow, { marginTop: 22, marginBottom: 10 }]}>
        {t('ANGGOTA KELOMPOK 11')}
      </Text>

      <View style={styles.memberList}>
        {TEAM_MEMBERS.map(m => (
          <View key={m.nim} style={styles.memberCard}>
            <View style={styles.memberAvatar}>
              <Text style={styles.memberAvatarText}>{m.initials}</Text>
            </View>
            <View style={styles.memberInfo}>
              <Text style={styles.memberName}>{m.name}</Text>
              <Text style={styles.memberNim}>{`NIM ${m.nim}`}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.advisorCard}>
        <View style={styles.advisorAvatar}>
          <Text style={styles.advisorAvatarText}>SY</Text>
        </View>
        <View style={styles.memberInfo}>
          <Text style={styles.memberNim}>{t('Dosen pembimbing')}</Text>
          <Text style={styles.memberName}>Saifudin Yahya, S.Kom., M.T.I</Text>
        </View>
      </View>

      <View style={styles.unesaFooter}>
        <View>
          <Text style={styles.memberName}>{t('Kelompok 11 Big Data UNESA')}</Text>
          <Text style={styles.memberNim}>Universitas Negeri Surabaya</Text>
        </View>
        <Text style={styles.unesaYear}>2026</Text>
      </View>
    </DetailShell>
  );
};

const styles = StyleSheet.create({
  centerHead: {
    paddingVertical: 10,
    alignItems: 'center',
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
  profileCard: {
    marginTop: 8,
    padding: 22,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: palette.wineTint,
    borderWidth: 3,
    borderColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: palette.wine,
    fontSize: 24,
    fontWeight: '800',
  },
  profileName: {
    marginTop: 12,
    color: palette.ink,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  profileEmail: {
    marginTop: 4,
    color: palette.muted,
    fontSize: typeScale.label,
    textAlign: 'center',
  },
  memberBadge: {
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.control,
    backgroundColor: palette.wineTint,
  },
  memberBadgeText: {
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  statsBar: {
    marginTop: 12,
    paddingVertical: 18,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    flexDirection: 'row',
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
  },
  statCellMid: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: palette.line,
  },
  statVal: {
    color: palette.ink,
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    marginTop: 4,
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '600',
  },
  menuCard: {
    marginTop: 16,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    overflow: 'hidden',
  },
  menuRow: {
    minHeight: 58,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.control,
    backgroundColor: palette.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    flex: 1,
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '600',
  },
  versionFoot: {
    marginTop: 20,
    color: palette.muted,
    fontSize: typeScale.caption,
    textAlign: 'center',
  },
  emptyNoticeCard: {
    padding: 22,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
  },
  emptyNoticeTitle: {
    color: palette.ink,
    fontSize: typeScale.cardTitle,
    fontWeight: '800',
  },
  emptyNoticeBody: {
    marginTop: 6,
    color: palette.muted,
    fontSize: typeScale.label,
    lineHeight: 20,
    textAlign: 'center',
  },
  noticeRow: {
    minHeight: 84,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  noticeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.line,
  },
  noticeCopy: {
    flex: 1,
  },
  noticeTitle: {
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  noticeBody: {
    marginTop: 3,
    color: palette.muted,
    fontSize: typeScale.label,
  },
  noticeTime: {
    marginTop: 4,
    color: palette.muted,
    fontSize: typeScale.caption,
  },
  editAvatarWrap: {
    alignItems: 'center',
    marginBottom: 18,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  fieldLabel: {
    marginBottom: 6,
    color: palette.ink,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  inputBox: {
    minHeight: 50,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    paddingHorizontal: 14,
    color: palette.ink,
    fontSize: typeScale.body,
  },
  savedBox: {
    marginBottom: 12,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: palette.goodBgLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  savedBoxText: {
    color: palette.goodTextLight,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  primaryBtn: {
    marginTop: 12,
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: palette.white,
    fontSize: 15,
    fontWeight: '700',
  },
  settingsGroup: {
    marginBottom: 18,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    overflow: 'hidden',
  },
  groupHeader: {
    paddingHorizontal: 15,
    paddingTop: 14,
    paddingBottom: 8,
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  toggleRow: {
    minHeight: 68,
    paddingHorizontal: 15,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: palette.line,
  },
  toggleCopy: {
    flex: 1,
  },
  toggleTitle: {
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  toggleSub: {
    marginTop: 3,
    color: palette.muted,
    fontSize: typeScale.caption,
    lineHeight: 17,
  },
  switchTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#cbcbd0',
    padding: 3,
    justifyContent: 'center',
  },
  switchTrackOn: {
    backgroundColor: palette.wine,
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: palette.white,
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 17, 21, 0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.card,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  modalBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    minHeight: 50,
    paddingHorizontal: 18,
    borderRadius: radius.card,
    backgroundColor: palette.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  brandBanner: {
    padding: 18,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  brandBannerLogo: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  brandBannerCopy: {
    flex: 1,
  },
  brandBannerTitle: {
    color: palette.white,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  brandBannerSub: {
    marginTop: 4,
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: typeScale.caption,
  },
  faqHeading: {
    marginTop: 22,
    color: palette.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  faqRow: {
    minHeight: 54,
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  faqQuestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  faqQuestion: {
    flex: 1,
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  faqAnswer: {
    marginTop: 10,
    color: palette.muted,
    fontSize: typeScale.label,
    lineHeight: 20,
  },
  contactCard: {
    marginTop: 16,
    minHeight: 66,
    padding: 15,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  contactCopy: {
    flex: 1,
  },
  contactTitle: {
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  contactSub: {
    marginTop: 2,
    color: palette.muted,
    fontSize: typeScale.caption,
  },
  aboutHero: {
    padding: 18,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  aboutLogo: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  aboutHeroCopy: {
    flex: 1,
  },
  aboutHeroTitle: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  aboutHeroBody: {
    marginTop: 6,
    color: palette.muted,
    fontSize: typeScale.label,
    lineHeight: 20,
  },
  memberList: {
    gap: 10,
  },
  memberCard: {
    minHeight: 74,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  memberAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: palette.wineTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarText: {
    color: palette.wine,
    fontSize: 14,
    fontWeight: '800',
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    color: palette.ink,
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  memberNim: {
    marginTop: 3,
    color: palette.muted,
    fontSize: typeScale.caption,
  },
  advisorCard: {
    marginTop: 14,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  advisorAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advisorAvatarText: {
    color: palette.white,
    fontSize: 13,
    fontWeight: '800',
  },
  unesaFooter: {
    marginTop: 14,
    padding: 15,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surfaceSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  unesaYear: {
    color: palette.muted,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
});
