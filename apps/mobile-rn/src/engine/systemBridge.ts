import { NativeModules, Vibration } from 'react-native';

export interface SystemInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface SkelioSystemNative {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<boolean>;
  removeItem(key: string): Promise<boolean>;
  speak(text: string, langCode: string): void;
  stopSpeaking(): void;
  getSystemInsets?(): Promise<SystemInsets>;
  setSystemBarAppearance?(darkIcons: boolean): void;
}

const nativeSystem: SkelioSystemNative | undefined = NativeModules.SkelioSystem;
const memoryFallback = new Map<string, string>();

export const systemBridge = {
  async getItem(key: string): Promise<string | null> {
    if (nativeSystem?.getItem) {
      try {
        return await nativeSystem.getItem(key);
      } catch {
        return memoryFallback.get(key) ?? null;
      }
    }
    return memoryFallback.get(key) ?? null;
  },

  async setItem(key: string, value: string): Promise<void> {
    memoryFallback.set(key, value);
    if (nativeSystem?.setItem) {
      try {
        await nativeSystem.setItem(key, value);
      } catch {}
    }
  },

  async removeItem(key: string): Promise<void> {
    memoryFallback.delete(key);
    if (nativeSystem?.removeItem) {
      try {
        await nativeSystem.removeItem(key);
      } catch {}
    }
  },

  speak(text: string, lang: 'id' | 'en'): void {
    if (nativeSystem?.speak) {
      try {
        nativeSystem.speak(text, lang);
      } catch {}
    }
  },

  stopSpeaking(): void {
    if (nativeSystem?.stopSpeaking) {
      try {
        nativeSystem.stopSpeaking();
      } catch {}
    }
  },

  vibrateRep(isClean: boolean): void {
    try {
      Vibration.vibrate(isClean ? 45 : [0, 40, 60, 40]);
    } catch {}
  },

  async getSystemInsets(): Promise<SystemInsets | null> {
    if (nativeSystem?.getSystemInsets) {
      try {
        return await nativeSystem.getSystemInsets();
      } catch {
        return null;
      }
    }
    return null;
  },

  setSystemBarAppearance(darkIcons: boolean): void {
    if (nativeSystem?.setSystemBarAppearance) {
      try {
        nativeSystem.setSystemBarAppearance(darkIcons);
      } catch {}
    }
  },
};
