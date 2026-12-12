// Gets a photo from the person: from the camera or the gallery. Every place in Orbit that adds a photo
// (daily photo, games, chat, plans, mission proof) goes through here, so they all offer both.
// Quality 0.6 keeps photos small, which keeps Orbit inside the free storage limit.
// After picking or taking a photo, a crop screen opens (any shape, or tap ✓ to keep the whole photo).
//
// The camera needs app version 1.3.3 or newer (older installs were built without camera permission),
// so on older versions this quietly offers the gallery only.
import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Updates from 'expo-updates';
import { tr } from './i18n';
import { atLeast } from './appVersion';

const CAMERA_FROM = [1, 3, 3];

/** Whether this install of the app can use the camera. */
export function cameraSupported(): boolean {
  if (Platform.OS === 'web') return false;
  const v = (Updates.runtimeVersion ?? '').split('.').map((n) => parseInt(n, 10));
  if (v.length < 3 || v.some((n) => Number.isNaN(n))) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== CAMERA_FROM[i]) return v[i] > CAMERA_FROM[i];
  return true;
}

async function fromGallery(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, allowsEditing: true });
  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0].uri;
}

async function fromCamera(): Promise<string | null> {
  try {
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6, allowsEditing: true });
    if (result.canceled || !result.assets?.length) return null;
    return result.assets[0].uri;
  } catch {
    // Camera refused or unavailable: fall back to the gallery.
    return fromGallery();
  }
}

/** Asks "Take photo" or "Choose from gallery" (gallery only where the camera isn't available). */
export async function pickPhoto(): Promise<string | null> {
  if (!cameraSupported()) return fromGallery();
  const choice = await new Promise<'camera' | 'gallery' | null>((resolve) => {
    Alert.alert(
      tr('Add a photo'),
      atLeast('1.4.0') ? tr('You can crop it next. Tap Save when it looks right.') : tr('You can crop it next. Tap Crop when it looks right.'),
      [
        { text: tr('Take photo'), onPress: () => resolve('camera') },
        { text: tr('Choose from gallery'), onPress: () => resolve('gallery') },
        { text: tr('Cancel'), style: 'cancel', onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) }
    );
  });
  if (choice === 'camera') return fromCamera();
  if (choice === 'gallery') return fromGallery();
  return null;
}
