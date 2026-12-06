import { useEffect, useState } from 'react';
import { AppState, Platform, StatusBar, useWindowDimensions } from 'react-native';
import { systemBridge, type SystemInsets } from '../engine/systemBridge';

const DEFAULT_INSETS: SystemInsets = {
  top: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0,
  bottom: 0,
  left: 0,
  right: 0,
};

let cachedInsets: SystemInsets = { ...DEFAULT_INSETS };

/**
 * Mengembalikan safe-area system bar (status bar, notch/cutout, dan navigation bar
 * 3-tombol maupun gesture) dalam satuan dp secara dinamis untuk Android edge-to-edge.
 */
export function useSystemInsets(): SystemInsets {
  const { width, height } = useWindowDimensions();
  const [insets, setInsets] = useState<SystemInsets>(cachedInsets);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    let mounted = true;

    const refresh = async () => {
      const next = await systemBridge.getSystemInsets();
      if (!mounted || !next) {
        return;
      }
      const normalized: SystemInsets = {
        top: Math.max(0, Math.round(next.top)),
        bottom: Math.max(0, Math.round(next.bottom)),
        left: Math.max(0, Math.round(next.left)),
        right: Math.max(0, Math.round(next.right)),
      };
      cachedInsets = normalized;
      setInsets(prev =>
        prev.top === normalized.top &&
        prev.bottom === normalized.bottom &&
        prev.left === normalized.left &&
        prev.right === normalized.right
          ? prev
          : normalized,
      );
    };

    refresh();
    const settleTimer = setTimeout(refresh, 180);

    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refresh();
      }
    });

    return () => {
      mounted = false;
      clearTimeout(settleTimer);
      sub.remove();
    };
  }, [width, height]);

  return insets;
}
