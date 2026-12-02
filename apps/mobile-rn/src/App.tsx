import React, { useEffect } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';
import { AnalyzeScreen } from './screens/AnalyzeScreen';
import {
  AnalyticsScreen,
  HistoryScreen,
  SessionDetailScreen,
} from './screens/HistoryAndAnalyticsScreens';
import { HomeScreen } from './screens/HomeScreen';
import {
  AboutScreen,
  EditProfileScreen,
  HelpScreen,
  NotificationsScreen,
  ProfileScreen,
  SettingsScreen,
} from './screens/ProfileAndInfoScreens';
import {
  AuthScreen,
  ForgotPasswordScreen,
  WelcomeScreen,
} from './screens/WelcomeAndAuthScreens';
import { AppProvider, useApp } from './state/AppContext';
import { palette, typeScale } from './theme/tokens';

function SkelioNavigator() {
  const { hydrated, screen, selectedSession, goBack } = useApp();

  // Tangani tombol Back perangkat keras Android di seluruh sub-layar
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      return goBack();
    });
    return () => sub.remove();
  }, [goBack]);

  if (!hydrated) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={palette.wine} />
        <Text style={styles.loadingText}>Memuat profil lokal SKELIO...</Text>
      </View>
    );
  }

  switch (screen) {
    case 'welcome':
      return <WelcomeScreen />;
    case 'login':
      return <AuthScreen mode="login" />;
    case 'register':
      return <AuthScreen mode="register" />;
    case 'forgotPassword':
      return <ForgotPasswordScreen />;
    case 'home':
      return <HomeScreen />;
    case 'analyze':
      return <AnalyzeScreen />;
    case 'history':
      return <HistoryScreen />;
    case 'analytics':
      return <AnalyticsScreen />;
    case 'sessionDetail':
      return <SessionDetailScreen session={selectedSession} />;
    case 'profile':
      return <ProfileScreen />;
    case 'notifications':
      return <NotificationsScreen />;
    case 'editProfile':
      return <EditProfileScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'help':
      return <HelpScreen />;
    case 'about':
      return <AboutScreen />;
    default:
      return <HomeScreen />;
  }
}

export function App() {
  return (
    <AppProvider>
      <SkelioNavigator />
    </AppProvider>
  );
}

const styles = StyleSheet.create({
  loadingRoot: {
    flex: 1,
    backgroundColor: palette.paper,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    color: palette.muted,
    fontSize: typeScale.label,
    fontWeight: '600',
  },
});

export default App;
