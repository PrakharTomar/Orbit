// For a scrolling page with text boxes in it (Today's question, game answers, plans…): when the keyboard
// opens, the page gets extra room at the bottom and scrolls just enough that the box you're typing in sits
// above the keyboard, the way the chat's message bar does. (Android draws apps edge to edge, so the screen
// doesn't shrink for the keyboard by itself.) Returns the extra room to add at the end of the page.
import { RefObject, useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform, ScrollViewInstance, TextInput } from 'react-native';

const GAP = 72; // room under the box, so a Send button right below it shows too

export function useKeyboardScroll(scroll: RefObject<ScrollViewInstance | null>, offset: RefObject<number>) {
  const [inset, setInset] = useState(0);
  const insetRef = useRef(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const { screenY, height } = e.endCoordinates;
      const keyboardTop = screenY > 0 ? screenY : Dimensions.get('window').height - height;
      const view = scroll.current;
      if (!view) return;
      view.measureInWindow((x, y, w, h) => {
        if (!w || !h) return; // this page isn't on screen (another tab, or behind a sheet)
        // A neighbouring tab waiting just off screen (ready to swipe in) leaves the keyboard alone.
        if (x + w <= 1 || x >= Dimensions.get('window').width - 1) return;
        const covered = Math.max(0, Math.round(y + h - keyboardTop));
        insetRef.current = covered;
        setInset(covered);
        const input = TextInput.State.currentlyFocusedInput?.();
        if (!input || covered === 0) return;
        // Once the extra room is in place, bring the box up above the keyboard if it's hidden.
        setTimeout(() => {
          input.measureInWindow?.((_ix: number, iy: number, _iw: number, ih: number) => {
            if (iy < y || iy > y + h) return; // the box isn't on this page
            const under = iy + ih + GAP - keyboardTop;
            if (under > 0) view.scrollTo({ y: (offset.current ?? 0) + under, animated: true });
          });
        }, 80);
      });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      if (insetRef.current === 0) return;
      insetRef.current = 0;
      setInset(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return inset;
}
