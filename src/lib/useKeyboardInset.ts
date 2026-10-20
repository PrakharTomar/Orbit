// Android draws apps edge to edge, so the screen no longer shrinks when the keyboard opens and
// anything at the bottom (like the chat's message bar) ends up hidden behind it. This measures how
// much of a view the keyboard covers, so the view can pad itself up by exactly that much.
// (iPhones use KeyboardAvoidingView instead; there this returns 0.)
import { RefObject, useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, ViewInstance } from 'react-native';

export function useKeyboardInset(ref: RefObject<ViewInstance | null>, onShow?: () => void) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const { screenY, height } = e.endCoordinates;
      const keyboardTop = screenY > 0 ? screenY : Dimensions.get('window').height - height;
      // The view's outer edge doesn't move when it adds padding, so this works for repeat events too.
      ref.current?.measureInWindow((_x, y, _w, h) => {
        setInset(Math.max(0, Math.round(y + h - keyboardTop)));
        onShow?.();
      });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setInset(0));
    return () => {
      show.remove();
      hide.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return inset;
}
