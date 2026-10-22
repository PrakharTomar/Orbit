// A "Save" button for a picture: saves it to the phone and says so.
import React, { useState } from 'react';
import { ImageSourcePropType, Pressable, StyleProp, Text, ViewStyle } from 'react-native';
import { saveImage } from '../lib/saveImage';
import { tr } from '../lib/i18n';
import { tap } from '../lib/haptics';
import { type } from '../theme';

/** The link of a picture, when it has one (a bundled practice picture doesn't). */
export function imageUri(src: ImageSourcePropType | null | undefined): string | null {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return null;
  const uri = (src as { uri?: string }).uri;
  return typeof uri === 'string' && uri ? uri : null;
}

export function SaveImageButton({
  uri,
  style,
  onNote,
}: {
  uri: string | null;
  style?: StyleProp<ViewStyle>;
  onNote?: (note: string | null) => void;
}) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  if (!uri) return null;
  const label = state === 'saving' ? tr('Saving…') : state === 'saved' ? tr('Saved ✓') : tr('⬇ Save');
  return (
    <Pressable
      disabled={state === 'saving'}
      onPress={async () => {
        setState('saving');
        onNote?.(null);
        const res = await saveImage(uri);
        if (res === 'saved') {
          tap();
          setState('saved');
          setTimeout(() => setState('idle'), 2500);
        } else {
          setState('idle');
          if (res === 'failed') onNote?.(tr('Couldn’t save the photo. Try “Share” instead.'));
        }
      }}
      style={style}
      accessibilityRole="button"
    >
      <Text style={type.bodyStrong}>{label}</Text>
    </Pressable>
  );
}
