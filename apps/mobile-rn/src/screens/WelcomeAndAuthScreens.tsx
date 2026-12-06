import React, { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import heroImg from '../assets/pushup_hero.jpg';
import logoImg from '../assets/skelio_logo.png';
import { AppIcon } from '../components/AppIcon';
import { DetailShell } from '../components/AppShell';
import { systemBridge } from '../engine/systemBridge';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useSystemInsets } from '../hooks/useSystemInsets';
import { useApp } from '../state/AppContext';
import { palette, radius, touch, typeScale } from '../theme/tokens';

export const WelcomeScreen: React.FC = () => {
  const { go, continueAsGuest, t } = useApp();
  const insets = useSystemInsets();

  useEffect(() => {
    systemBridge.setSystemBarAppearance(false);
  }, []);

  return (
    <View style={styles.welcomeRoot}>
      <StatusBar barStyle="light-content" />

      <View style={styles.welcomeMedia}>
        <Image
          source={heroImg}
          style={styles.heroImage}
          resizeMode="cover"
          accessibilityLabel="Ilustrasi evaluasi postur push-up SKELIO"
        />
        <View style={styles.heroScrimTop} />
        <View style={styles.heroScrimBottom} />

        <View style={[styles.welcomeTopBar, { top: Math.max(18, insets.top + 8) }]}>
          <Image source={logoImg} style={styles.logoBadge} />
          <View style={styles.institutionChip}>
            <Text style={styles.institutionText}>{t('UNESA · KELOMPOK 11 BIG DATA')}</Text>
          </View>
        </View>
      </View>

      <View style={[styles.welcomePanel, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
        <Text style={styles.welcomeTitle}>
          {t('Setiap repetisi,')}
          {'\n'}
          <Text style={styles.welcomeTitleAccent}>{t('lebih presisi.')}</Text>
        </Text>

        <Text style={styles.welcomeDesc}>
          {t(
            'Analisis sudut sendi dan kedalaman Push-up, Sit-up, serta Squat secara real-time dari kamera ponsel.',
          )}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Mulai latihan')}
          onPress={() => go('register')}
          style={({ pressed }) => [
            styles.primaryBtn,
            pressed && { backgroundColor: palette.wineDeep },
          ]}>
          <Text style={styles.primaryBtnText}>{t('Mulai latihan')}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Masuk di sini')}
          onPress={() => go('login')}
          style={styles.secondaryLinkBtn}>
          <Text style={styles.secondaryLinkText}>
            {t('Sudah punya akun?')}{' '}
            <Text style={styles.secondaryLinkStrong}>{t('Masuk di sini')}</Text>
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Masuk tanpa akun (Mode Tamu)')}
          onPress={continueAsGuest}
          style={styles.guestBtn}>
          <Text style={styles.guestBtnText}>{t('Masuk tanpa akun (Mode Tamu)')}</Text>
        </Pressable>
      </View>
    </View>
  );
};

export const AuthScreen: React.FC<{ mode: 'login' | 'register' }> = ({ mode }) => {
  const { go, profile, signIn, t } = useApp();
  const isLogin = mode === 'login';
  const insets = useSystemInsets();
  const keyboardHeight = useKeyboardHeight();
  const isKeyboardOpen = keyboardHeight > 0;

  useEffect(() => {
    systemBridge.setSystemBarAppearance(true);
  }, []);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const emailInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const formTopYRef = useRef(0);
  const fieldYMapRef = useRef<Record<string, number>>({});
  const focusedFieldRef = useRef<string | null>(null);

  const [fullName, setFullName] = useState(
    profile.name !== 'Atlet SKELIO' ? profile.name : '',
  );
  const [email, setEmail] = useState(profile.email);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [termsVisible, setTermsVisible] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const scrollToField = useCallback((fieldKey: string) => {
    const fieldY = fieldYMapRef.current[fieldKey];
    if (fieldY === undefined) {
      return;
    }
    const targetY = Math.max(0, formTopYRef.current + fieldY - 16);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
  }, []);

  const handleFieldFocus = useCallback(
    (fieldKey: string) => {
      focusedFieldRef.current = fieldKey;
      setTimeout(() => {
        scrollToField(fieldKey);
      }, 80);
    },
    [scrollToField],
  );

  useEffect(() => {
    if (keyboardHeight > 0 && focusedFieldRef.current) {
      const key = focusedFieldRef.current;
      const timer = setTimeout(() => {
        scrollToField(key);
      }, 90);
      return () => clearTimeout(timer);
    }
  }, [keyboardHeight, scrollToField]);

  const handleSubmit = async () => {
    setErrorMsg('');
    const trimmedEmail = email.trim();
    const validEmail = trimmedEmail.includes('@') && trimmedEmail.includes('.');
    if ((!isLogin && fullName.trim().length < 2) || !validEmail || password.length < 8) {
      setErrorMsg(t('Lengkapi nama, email valid, dan kata sandi minimal 8 karakter.'));
      return;
    }
    if (!isLogin && !agreedTerms) {
      setErrorMsg(t('Setujui ketentuan penggunaan terlebih dahulu.'));
      return;
    }
    const resolvedName = isLogin
      ? fullName.trim() || profile.name || trimmedEmail.split('@')[0]
      : fullName.trim();
    await signIn(resolvedName, trimmedEmail, profile.program);
  };

  return (
    <View
      style={[
        styles.authRoot,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: Math.max(insets.bottom, keyboardHeight),
        },
      ]}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={[
          styles.authScroll,
          isKeyboardOpen && styles.authScrollCompact,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          onPress={() => go('welcome')}
          style={({ pressed }) => [
            styles.roundBack,
            pressed && { backgroundColor: palette.wineTint },
          ]}>
          <AppIcon name="back" size={20} color={palette.ink} />
        </Pressable>

        <View style={[styles.authHeading, isKeyboardOpen && styles.authHeadingCompact]}>
          <Image
            source={logoImg}
            style={[styles.authLogo, isKeyboardOpen && styles.authLogoCompact]}
          />
          {!isKeyboardOpen && (
            <View style={styles.authBannerWrap}>
              <Image source={heroImg} style={styles.authBannerImg} resizeMode="cover" />
            </View>
          )}
          <Text style={styles.eyebrow}>
            {t(isLogin ? 'MASUK AKUN' : 'REGISTRASI PENGGUNA')}
          </Text>
          <Text style={[styles.authTitle, isKeyboardOpen && styles.authTitleCompact]}>
            {t(isLogin ? 'Masuk ke akunmu' : 'Buat akun baru')}
          </Text>
          {!isKeyboardOpen && (
            <Text style={styles.authSubtitle}>
              {t(
                isLogin
                  ? 'Lanjutkan latihan dan pantau riwayat evaluasi posturmu.'
                  : 'Simpan profil latihanmu secara lokal di perangkat ini.',
              )}
            </Text>
          )}
        </View>

        <View
          style={[styles.formWrap, isKeyboardOpen && styles.formWrapCompact]}
          onLayout={event => {
            formTopYRef.current = event.nativeEvent.layout.y;
          }}>
          {!isLogin && (
            <View
              style={styles.fieldGroup}
              onLayout={event => {
                fieldYMapRef.current.fullName = event.nativeEvent.layout.y;
              }}>
              <Text style={styles.fieldLabel}>{t('Nama lengkap')}</Text>
              <View style={styles.inputRow}>
                <View style={styles.inputIcon}>
                  <AppIcon name="user" size={19} color={palette.muted} />
                </View>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  onFocus={() => handleFieldFocus('fullName')}
                  placeholder={t('Masukkan nama lengkap')}
                  placeholderTextColor={palette.muted}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => emailInputRef.current?.focus()}
                  style={styles.textInput}
                />
              </View>
            </View>
          )}

          <View
            style={styles.fieldGroup}
            onLayout={event => {
              fieldYMapRef.current.email = event.nativeEvent.layout.y;
            }}>
            <Text style={styles.fieldLabel}>{t('Email')}</Text>
            <View style={styles.inputRow}>
              <View style={styles.inputIcon}>
                <AppIcon name="mail" size={19} color={palette.muted} />
              </View>
              <TextInput
                ref={emailInputRef}
                value={email}
                onChangeText={setEmail}
                onFocus={() => handleFieldFocus('email')}
                placeholder="nama@unesa.ac.id"
                placeholderTextColor={palette.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordInputRef.current?.focus()}
                style={styles.textInput}
              />
            </View>
          </View>

          <View
            style={styles.fieldGroup}
            onLayout={event => {
              fieldYMapRef.current.password = event.nativeEvent.layout.y;
            }}>
            <Text style={styles.fieldLabel}>{t('Kata sandi')}</Text>
            <View style={styles.inputRow}>
              <View style={styles.inputIcon}>
                <AppIcon name="lock" size={19} color={palette.muted} />
              </View>
              <TextInput
                ref={passwordInputRef}
                value={password}
                onChangeText={setPassword}
                onFocus={() => handleFieldFocus('password')}
                placeholder={t('Minimal 8 karakter')}
                placeholderTextColor={palette.muted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
                style={styles.textInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tampilkan kata sandi"
                onPress={() => setShowPassword(prev => !prev)}
                style={styles.eyeBtn}>
                <AppIcon
                  name="eye"
                  size={19}
                  color={showPassword ? palette.wine : palette.muted}
                />
              </Pressable>
            </View>
          </View>

          {isLogin ? (
            <View style={styles.inlineRow}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rememberMe }}
                onPress={() => setRememberMe(prev => !prev)}
                style={styles.checkWrap}>
                <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                  {rememberMe && <AppIcon name="check" size={13} color={palette.white} />}
                </View>
                <Text style={styles.checkLabel}>{t('Ingat sesi masuk')}</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => go('forgotPassword')}
                style={styles.forgotBtn}>
                <Text style={styles.forgotText}>{t('Lupa kata sandi?')}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.termsRow}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: agreedTerms }}
                onPress={() => setAgreedTerms(prev => !prev)}
                style={styles.checkboxHit}>
                <View style={[styles.checkbox, agreedTerms && styles.checkboxChecked]}>
                  {agreedTerms && <AppIcon name="check" size={13} color={palette.white} />}
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setTermsVisible(true)}
                style={styles.termsTextBtn}>
                <Text style={styles.checkLabel}>
                  {t('Saya menyetujui')}{' '}
                  <Text style={styles.forgotText}>
                    {t('Ketentuan Penggunaan & Privasi Data')}
                  </Text>
                </Text>
              </Pressable>
            </View>
          )}

          {errorMsg !== '' && (
            <View style={styles.errorBox}>
              <AppIcon name="alert" size={16} color={palette.wine} />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={handleSubmit}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && { backgroundColor: palette.wineDeep },
            ]}>
            <Text style={styles.primaryBtnText}>
              {t(isLogin ? 'Masuk' : 'Buat Akun')}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => go(isLogin ? 'register' : 'login')}
            style={styles.secondaryLinkBtn}>
            <Text style={styles.secondaryLinkText}>
              {t(isLogin ? 'Belum punya akun?' : 'Sudah punya akun?')}{' '}
              <Text style={styles.secondaryLinkStrong}>
                {t(isLogin ? 'Daftar' : 'Masuk')}
              </Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      <Modal
        visible={termsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTermsVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {t('Ketentuan Penggunaan & Privasi Data')}
            </Text>
            <Text style={styles.modalBody}>
              1. Kamera digunakan secara langsung untuk menghitung sudut sendi biomekanika
              melalui server lokal yang Anda jalankan sendiri.{'\n'}
              2. Rekaman video kamera tidak diunggah ke pihak ketiga.{'\n'}
              3. Data profil dan riwayat sesi latihan disimpan secara lokal di memori
              perangkat ini dan dapat dihapus kapan saja.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setAgreedTerms(true);
                setTermsVisible(false);
              }}
              style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>{t('Tutup')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

export const ForgotPasswordScreen: React.FC = () => {
  const { go, profile, t } = useApp();
  const [email, setEmail] = useState(profile.email);
  const [submitted, setSubmitted] = useState(false);

  return (
    <DetailShell
      eyebrow="BANTUAN AKUN"
      title="Atur ulang sandi"
      onBack={() => go('login')}>
      {submitted ? (
        <View style={styles.recoveryDone}>
          <View style={styles.checkCircle}>
            <AppIcon name="check" size={26} color={palette.wine} />
          </View>
          <Text style={styles.recoveryTitle}>{t('Permintaan dicatat')}</Text>
          <Text style={styles.recoveryBody}>
            {t(
              'Akun SKELIO disimpan secara lokal di perangkat ini. Masuk kembali dengan email Anda untuk memperbarui sesi.',
            )}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => go('login')}
            style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>{t('Kembali ke halaman masuk')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.recoveryForm}>
          <Text style={styles.recoveryIntro}>
            {t('Masukkan email akun SKELIO yang terdaftar di perangkat ini.')}
          </Text>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t('Email')}</Text>
            <View style={styles.inputRow}>
              <View style={styles.inputIcon}>
                <AppIcon name="mail" size={19} color={palette.muted} />
              </View>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="nama@unesa.ac.id"
                placeholderTextColor={palette.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.textInput}
              />
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (email.trim().includes('@')) {
                setSubmitted(true);
              }
            }}
            style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>{t('Kirim instruksi pemulihan')}</Text>
          </Pressable>
        </View>
      )}
    </DetailShell>
  );
};

const styles = StyleSheet.create({
  welcomeRoot: {
    flex: 1,
    backgroundColor: palette.paper,
  },
  welcomeMedia: {
    flex: 1.08,
    minHeight: 280,
    backgroundColor: palette.camBg,
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroScrimTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 110,
    backgroundColor: 'rgba(8, 9, 11, 0.56)',
  },
  heroScrimBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
    backgroundColor: 'rgba(8, 9, 11, 0.38)',
  },
  welcomeTopBar: {
    position: 'absolute',
    left: 22,
    right: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  institutionChip: {
    backgroundColor: 'rgba(16, 17, 21, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.control,
  },
  institutionText: {
    color: palette.white,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  welcomePanel: {
    marginTop: -18,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: palette.paper,
    paddingHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 24,
  },
  welcomeTitle: {
    color: palette.ink,
    fontSize: typeScale.hero,
    lineHeight: 37,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  welcomeTitleAccent: {
    color: palette.wine,
  },
  welcomeDesc: {
    marginTop: 10,
    color: palette.muted,
    fontSize: typeScale.body,
    lineHeight: 21,
  },
  primaryBtn: {
    marginTop: 20,
    minHeight: 52,
    borderRadius: radius.card,
    backgroundColor: palette.wine,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  primaryBtnText: {
    color: palette.white,
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryLinkBtn: {
    marginTop: 10,
    minHeight: touch.minTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLinkText: {
    color: palette.muted,
    fontSize: typeScale.label,
  },
  secondaryLinkStrong: {
    color: palette.wine,
    fontWeight: '700',
  },
  guestBtn: {
    minHeight: touch.minTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestBtnText: {
    color: palette.muted,
    fontSize: typeScale.caption,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  authRoot: {
    flex: 1,
    backgroundColor: palette.surface,
  },
  flex: {
    flex: 1,
  },
  authScroll: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 36,
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  authScrollCompact: {
    paddingTop: 10,
    paddingBottom: 28,
  },
  roundBack: {
    width: touch.minTarget,
    height: touch.minTarget,
    borderRadius: touch.minTarget / 2,
    borderWidth: 1,
    borderColor: palette.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authHeading: {
    marginTop: 20,
  },
  authHeadingCompact: {
    marginTop: 10,
  },
  authLogo: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginBottom: 16,
  },
  authLogoCompact: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginBottom: 8,
  },
  authBannerWrap: {
    height: 104,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: palette.camBg,
    marginBottom: 18,
  },
  authBannerImg: {
    width: '100%',
    height: '100%',
    opacity: 0.85,
  },
  eyebrow: {
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  authTitle: {
    marginTop: 6,
    color: palette.ink,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  authTitleCompact: {
    marginTop: 2,
    fontSize: 24,
  },
  authSubtitle: {
    marginTop: 6,
    color: palette.muted,
    fontSize: typeScale.body,
    lineHeight: 21,
  },
  formWrap: {
    marginTop: 22,
  },
  formWrapCompact: {
    marginTop: 12,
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
  inputRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: radius.control,
    backgroundColor: palette.paper,
  },
  inputIcon: {
    paddingLeft: 14,
  },
  textInput: {
    flex: 1,
    minHeight: 50,
    paddingHorizontal: 12,
    color: palette.ink,
    fontSize: typeScale.body,
  },
  eyeBtn: {
    width: touch.minTarget,
    height: touch.minTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  checkWrap: {
    minHeight: touch.minTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkboxHit: {
    width: touch.minTarget,
    height: touch.minTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: palette.muted,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: palette.wine,
    backgroundColor: palette.wine,
  },
  checkLabel: {
    color: palette.muted,
    fontSize: typeScale.label,
    lineHeight: 19,
  },
  forgotBtn: {
    minHeight: touch.minTarget,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  forgotText: {
    color: palette.wine,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  termsTextBtn: {
    flex: 1,
    minHeight: touch.minTarget,
    justifyContent: 'center',
  },
  errorBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: palette.wineTint,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    flex: 1,
    color: palette.wine,
    fontSize: typeScale.label,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 17, 21, 0.72)',
    justifyContent: 'center',
    padding: 22,
  },
  modalCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.card,
    padding: 20,
    borderWidth: 1,
    borderColor: palette.line,
  },
  modalTitle: {
    color: palette.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  modalBody: {
    marginTop: 10,
    color: palette.muted,
    fontSize: typeScale.body,
    lineHeight: 21,
  },
  recoveryDone: {
    paddingTop: 32,
    alignItems: 'center',
  },
  checkCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: palette.wineTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recoveryTitle: {
    marginTop: 16,
    color: palette.ink,
    fontSize: 22,
    fontWeight: '800',
  },
  recoveryBody: {
    marginTop: 8,
    color: palette.muted,
    fontSize: typeScale.body,
    lineHeight: 21,
    textAlign: 'center',
  },
  recoveryForm: {
    gap: 12,
  },
  recoveryIntro: {
    color: palette.muted,
    fontSize: typeScale.body,
    lineHeight: 21,
    marginBottom: 8,
  },
});
