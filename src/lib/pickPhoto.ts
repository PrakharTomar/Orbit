// Opens the phone's photo picker and returns the chosen photo, or null if nothing was picked.
// Quality 0.6 keeps photos small, which keeps Orbit inside the free storage limit.
import * as ImagePicker from 'expo-image-picker';

export async function pickPhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.6,
  });
  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0].uri;
}
