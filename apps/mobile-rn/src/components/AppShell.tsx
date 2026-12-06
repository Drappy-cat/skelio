import React, { useEffect } from 'react';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { systemBridge } from '../engine/systemBridge';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useSystemInsets } from '../hooks/useSystemInsets';
import { useApp, type ScreenName } from '../state/AppContext';
import { palette, touch, typeScale } from '../theme/tokens';
import { AppIcon, type IconName } from './AppIcon';

interface AppShellProps {
  current: 'home' | 'analyze' | 'history' | 'profile';
  dark?: boolean;
  scrollable?: boolean;
  hideBottomNav?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: { screen: ScreenName; icon: IconName; label: string }[] = [
  { screen: 'home', icon: 'home', label: 'Beranda' },
  { screen: 'analyze', icon: 'scan', label: 'Analisis' },
  { screen: 'history', icon: 'history', label: 'Riwayat' },
  { screen: 'profile', icon: 'user', label: 'Profil' },
];

export const AppShell: React.FC<AppShellProps> = ({
  current,
  dark = false,
  scrollable = true,
  hideBottomNav = false,
  children,
}) => {
  const { go, t } = useApp();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const insets = useSystemInsets();

  useEffect(() => {
    systemBridge.setSystemBarAppearance(!dark);
  }, [dark]);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: dark ? palette.camBg : palette.paper,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: hideBottomNav ? insets.bottom : 0,
        },
      ]}>
      <StatusBar
        barStyle={dark ? 'light-content' : 'dark-content'}
      />

      {scrollable ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scrollContent,
            isLandscape && styles.scrollContentWide,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      ) : (
        <View style={styles.flex}>{children}</View>
      )}

      {!hideBottomNav && (
        <View
          accessibilityRole="tablist"
          style={[
            styles.bottomNav,
            dark ? styles.bottomNavDark : styles.bottomNavLight,
            { paddingBottom: insets.bottom },
          ]}>
          {NAV_ITEMS.map(item => {
            const active = current === item.screen;
            const activeColor = dark ? palette.wineOnDark : palette.wine;
            const idleColor = dark ? palette.camMuted : palette.muted;
            const tint = active ? activeColor : idleColor;

            return (
              <Pressable
                key={item.screen}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(item.label)}
                onPress={() => go(item.screen)}
                style={({ pressed }) => [
                  styles.navTab,
                  pressed && styles.navTabPressed,
                ]}>
                {active && (
                  <View
                    style={[styles.activeIndicator, { backgroundColor: activeColor }]}
                  />
                )}
                <AppIcon name={item.icon} size={21} color={tint} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.navLabel,
                    { color: tint, fontWeight: active ? '700' : '600' },
                  ]}>
                  {t(item.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
};

interface DetailShellProps {
  eyebrow: string;
  title: string;
  onBack: () => void;
  children: React.ReactNode;
}

export const DetailShell: React.FC<DetailShellProps> = ({
  eyebrow,
  title,
  onBack,
  children,
}) => {
  const { t } = useApp();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const insets = useSystemInsets();
  const keyboardHeight = useKeyboardHeight();

  useEffect(() => {
    systemBridge.setSystemBarAppearance(true);
  }, []);

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: palette.paper,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: Math.max(insets.bottom, keyboardHeight),
        },
      ]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.detailHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Kembali ke halaman masuk')}
          onPress={onBack}
          style={({ pressed }) => [
            styles.roundBack,
            pressed && { backgroundColor: palette.wineTint },
          ]}>
          <AppIcon name="back" size={20} color={palette.ink} />
        </Pressable>
        <View style={styles.detailTitleWrap}>
          <Text style={styles.eyebrowText}>{t(eyebrow)}</Text>
          <Text numberOfLines={1} style={styles.detailTitle}>
            {t(title)}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.detailScrollContent,
          isLandscape && styles.scrollContentWide,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
  },
  scrollContentWide: {
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  bottomNav: {
    minHeight: 64,
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingHorizontal: 6,
  },
  bottomNavLight: {
    backgroundColor: palette.surface,
    borderTopColor: palette.line,
  },
  bottomNavDark: {
    backgroundColor: palette.camSurface,
    borderTopColor: palette.camLine,
  },
  navTab: {
    flex: 1,
    minHeight: touch.minTarget,
    minWidth: touch.minTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    position: 'relative',
  },
  navTabPressed: {
    opacity: 0.75,
  },
  activeIndicator: {
    position: 'absolute',
    top: 0,
    width: 28,
    height: 2.5,
    borderRadius: 2,
  },
  navLabel: {
    fontSize: typeScale.caption,
  },
  detailHeader: {
    minHeight: 74,
    paddingHorizontal: 20,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
    backgroundColor: palette.surface,
  },
  roundBack: {
    width: touch.minTarget,
    height: touch.minTarget,
    borderRadius: touch.minTarget / 2,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTitleWrap: {
    flex: 1,
    gap: 2,
  },
  eyebrowText: {
    color: palette.wine,
    fontSize: typeScale.caption,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  detailTitle: {
    color: palette.ink,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  detailScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 36,
  },
});
