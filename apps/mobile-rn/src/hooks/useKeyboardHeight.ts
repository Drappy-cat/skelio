import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Mengembalikan tinggi keyboard aktif (dp) secara real-time.
 * Penting untuk Android edge-to-edge (API 35+) di mana adjustResize
 * tidak otomatis mengecilkan viewport React Native.
 */
export function useKeyboardHeight(): number {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, event => {
      const nextHeight = Math.max(0, Math.round(event.endCoordinates?.height ?? 0));
      setKeyboardHeight(nextHeight);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return keyboardHeight;
}
