import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  DEFAULT_WS_URL,
  classifyServerUrl,
  parseServerInput,
  testServerConnection,
  type ServerTestResult,
  type ServerUrlClass,
} from '../engine/serverUrl';
import { useApp } from '../state/AppContext';
import { palette, radius, touch, typeScale } from '../theme/tokens';

interface ServerConfigModalProps {
  visible: boolean;
  onClose: () => void;
  dark?: boolean;
}

interface ClassInfo {
  label: string;
  color: string;
  hint: string;
}

function describeClass(cls: ServerUrlClass, dark: boolean, en: boolean): ClassInfo {
  const good = dark ? palette.goodOnDark : palette.goodTextLight;
  const warn = dark ? palette.warnOnDark : palette.wine;
  const danger = dark ? palette.dangerOnDark : palette.wine;
  switch (cls) {
    case 'secure':
      return {
        label: en ? 'Encrypted (wss)' : 'Terenkripsi (wss)',
        color: good,
        hint: en ? 'Traffic is encrypted with TLS.' : 'Trafik dienkripsi dengan TLS.',
      };
    case 'local':
      return {
        label: en ? 'This phone (USB)' : 'Ponsel ini (USB)',
        color: good,
        hint: en
          ? 'Run "adb reverse tcp:8000 tcp:8000" on the laptop first.'
          : 'Jalankan "adb reverse tcp:8000 tcp:8000" di laptop terlebih dahulu.',
      };
    case 'lan':
      return {
        label: en ? 'Local Wi-Fi (not encrypted)' : 'Wi-Fi lokal (tidak terenkripsi)',
        color: warn,
        hint: en
          ? 'Secure release builds block plain ws:// to LAN. Use USB or a LAN demo build.'
          : 'Build rilis aman memblokir ws:// ke LAN. Pakai USB atau build demo LAN.',
      };
    case 'public-insecure':
      return {
        label: en ? 'Public host, NOT encrypted' : 'Host publik, TIDAK terenkripsi',
        color: danger,
        hint: en
          ? 'Do not use plain ws:// on the internet. Use wss://.'
          : 'Jangan pakai ws:// polos di internet. Gunakan wss://.',
      };
    default:
      return {
        label: en ? 'Invalid address' : 'Alamat tidak valid',
        color: danger,
        hint: en
          ? 'Example: 192.168.18.10 or wss://user-skelio.hf.space/ws/pose'
          : 'Contoh: 192.168.18.10 atau wss://user-skelio.hf.space/ws/pose',
      };
  }
}

export const ServerConfigModal: React.FC<ServerConfigModalProps> = ({
  visible,
  onClose,
  dark = false,
}) => {
  const { settings, updateSettings, t } = useApp();
  const en = settings.language === 'en';
  const [draft, setDraft] = useState(settings.wsUrl);
  const [token, setToken] = useState(settings.apiToken);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ServerTestResult | null>(null);

  useEffect(() => {
    if (visible) {
      setDraft(settings.wsUrl);
      setToken(settings.apiToken);
      setResult(null);
    }
  }, [visible, settings.wsUrl, settings.apiToken]);

  const normalized = useMemo(() => parseServerInput(draft), [draft]);
  const cls = useMemo(() => classifyServerUrl(normalized), [normalized]);
  const info = describeClass(cls, dark, en);

  const c = dark
    ? {
        card: palette.camSurface,
        border: palette.camLine,
        text: palette.camText,
        muted: palette.camMuted,
        input: palette.camBg,
        chip: palette.camElevated,
        accent: palette.wineOnDark,
      }
    : {
        card: palette.surface,
        border: palette.line,
        text: palette.ink,
        muted: palette.muted,
        input: palette.paper,
        chip: palette.surfaceSubtle,
        accent: palette.wine,
      };

  const runTest = async () => {
    if (!normalized || cls === 'invalid') {
      setResult({ ok: false, message: describeClass('invalid', dark, en).hint });
      return;
    }
    setTesting(true);
    setResult(null);
    const res = await testServerConnection(normalized, token, settings.language);
    setResult(res);
    setTesting(false);
  };

  const save = async () => {
    if (!normalized || cls === 'invalid') {
      setResult({ ok: false, message: describeClass('invalid', dark, en).hint });
      return;
    }
    await updateSettings({ wsUrl: normalized, apiToken: token.trim() });
    onClose();
  };

  const presets: { key: string; label: string; onPress: () => void }[] = [
    { key: 'usb', label: 'USB (adb reverse)', onPress: () => setDraft(DEFAULT_WS_URL) },
    { key: 'lan', label: 'Wi-Fi LAN', onPress: () => setDraft('192.168.') },
    { key: 'wss', label: en ? 'Secure (wss)' : 'Aman (wss)', onPress: () => setDraft('wss://') },
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={[styles.title, { color: c.text }]}>{t('Alamat Server WebSocket')}</Text>

            <View style={styles.presetRow}>
              {presets.map(p => (
                <Pressable
                  key={p.key}
                  accessibilityRole="button"
                  onPress={p.onPress}
                  style={[styles.chip, { backgroundColor: c.chip, borderColor: c.border }]}>
                  <Text style={[styles.chipText, { color: c.text }]}>{p.label}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              value={draft}
              onChangeText={text => {
                setDraft(text);
                setResult(null);
              }}
              placeholder="192.168.18.10"
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[styles.input, { color: c.text, backgroundColor: c.input, borderColor: c.border }]}
            />

            {!!normalized && (
              <Text selectable style={[styles.preview, { color: c.muted }]}>
                {normalized}
              </Text>
            )}
            <View style={styles.badgeRow}>
              <View style={[styles.dot, { backgroundColor: info.color }]} />
              <Text style={[styles.badgeText, { color: info.color }]}>{info.label}</Text>
            </View>
            <Text style={[styles.hint, { color: c.muted }]}>{info.hint}</Text>

            <Text style={[styles.fieldLabel, { color: c.text }]}>
              {en ? 'Server PIN / token (optional)' : 'PIN / token server (opsional)'}
            </Text>
            <TextInput
              value={token}
              onChangeText={text => {
                setToken(text);
                setResult(null);
              }}
              placeholder={en ? 'Leave empty if the server has no PIN' : 'Kosongkan jika server tanpa PIN'}
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={[styles.input, { color: c.text, backgroundColor: c.input, borderColor: c.border }]}
            />

            {result && (
              <View
                style={[
                  styles.resultBox,
                  {
                    borderColor: result.ok
                      ? dark
                        ? palette.goodBorderDark
                        : palette.goodTextLight
                      : dark
                      ? palette.warnBorderDark
                      : palette.wine,
                  },
                ]}>
                <Text
                  style={[
                    styles.resultTitle,
                    {
                      color: result.ok
                        ? dark
                          ? palette.goodOnDark
                          : palette.goodTextLight
                        : dark
                        ? palette.warnOnDark
                        : palette.wine,
                    },
                  ]}>
                  {result.ok ? (en ? 'OK' : 'Berhasil') : en ? 'Failed' : 'Gagal'}
                </Text>
                <Text style={[styles.resultBody, { color: c.text }]}>{result.message}</Text>
                {result.ok && result.model ? (
                  <Text style={[styles.resultMeta, { color: c.muted }]}>
                    {`${result.model} · ${result.imgsz ?? '-'}px · AI ${result.aiFps ?? 0} FPS`}
                  </Text>
                ) : null}
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              onPress={runTest}
              disabled={testing}
              style={[styles.testBtn, { borderColor: c.accent }]}>
              <Text style={[styles.testBtnText, { color: c.accent }]}>
                {testing ? (en ? 'Testing...' : 'Menguji...') : en ? 'Test connection' : 'Tes koneksi'}
              </Text>
            </Pressable>

            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                style={[styles.cancelBtn, { borderColor: c.border }]}>
                <Text style={[styles.cancelText, { color: c.text }]}>{t('Batal')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={save}
                style={[styles.saveBtn, { backgroundColor: dark ? palette.wineBright : palette.wine }]}>
                <Text style={styles.saveText}>{t('Simpan & Hubungkan')}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 17, 21, 0.72)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    maxHeight: '92%',
    borderRadius: radius.card,
    borderWidth: 1,
    padding: 18,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 12,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    minHeight: touch.minTarget,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  input: {
    minHeight: 50,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: typeScale.body,
  },
  preview: {
    marginTop: 8,
    fontSize: typeScale.caption,
  },
  badgeRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: typeScale.label,
    fontWeight: '800',
  },
  hint: {
    marginTop: 4,
    marginBottom: 14,
    fontSize: typeScale.caption,
    lineHeight: 17,
  },
  fieldLabel: {
    marginBottom: 6,
    fontSize: typeScale.label,
    fontWeight: '700',
  },
  resultBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: radius.control,
    borderWidth: 1,
  },
  resultTitle: {
    fontSize: typeScale.label,
    fontWeight: '800',
  },
  resultBody: {
    marginTop: 2,
    fontSize: typeScale.caption,
    lineHeight: 17,
  },
  resultMeta: {
    marginTop: 4,
    fontSize: typeScale.caption,
  },
  testBtn: {
    marginTop: 14,
    minHeight: touch.minTarget,
    borderRadius: radius.control,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: {
    fontSize: typeScale.body,
    fontWeight: '800',
  },
  actions: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.control,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: typeScale.body,
    fontWeight: '700',
  },
  saveBtn: {
    flex: 1.6,
    minHeight: 50,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    color: palette.white,
    fontSize: typeScale.body,
    fontWeight: '800',
  },
});
