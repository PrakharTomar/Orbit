// Save or share a picture (a chat photo, a game grid): opens the phone's share sheet, which offers
// saving it, WhatsApp, Instagram and so on. Online photos are downloaded to the phone first.
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { tr } from './i18n';

export async function shareImage(src: string, name = `orbit-${Date.now()}.jpg`): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      window.open(src, '_blank');
      return true;
    }
    let local = src;
    if (/^https?:/i.test(src)) {
      const target = new File(Paths.cache, name);
      if (target.exists) target.delete();
      local = (await File.downloadFileAsync(src, target)).uri;
    }
    if (!(await Sharing.isAvailableAsync())) return false;
    await Sharing.shareAsync(local, { mimeType: 'image/jpeg', dialogTitle: tr('Save or share') });
    return true;
  } catch {
    return false;
  }
}
