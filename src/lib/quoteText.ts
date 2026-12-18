// The one-line text a reply shows for the message it quotes (voice notes, photos and cards have no text of their own).
import { tr } from './i18n';

export function quoteText(kind: string | undefined, body?: string | null): string {
  switch (kind) {
    case 'voice':
    case 'audio':
      return tr('🎙️ Voice note');
    case 'plan':
      return tr('📅 Plan');
    case 'pledge':
      return tr('🤝 Pledge');
    case 'round':
      return tr('🎮 Game');
    case 'poll':
      return tr('📊 Poll');
    case 'grid':
      return tr('📸 Finished a photo game');
    case 'photo':
      return body ?? tr('📷 Photo');
    default:
      return body ?? tr('Earlier message');
  }
}
