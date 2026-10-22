// How many chat messages from friends you haven't seen yet: the number on the Chat tab.
import { Message } from './types';

const TWO_DAYS = 2 * 86400_000;

/** Others' messages since you last opened the chat or wrote in it (and at most the last two days,
 *  like the notification). */
export function unreadChat(messages: Message[], meId: string, seenAt: string | null, now = Date.now()): number {
  let since = now - TWO_DAYS;
  if (seenAt) since = Math.max(since, Date.parse(seenAt));
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m.at) continue;
    const at = Date.parse(m.at);
    if (at <= since) break; // older from here on
    if (m.memberId === meId) {
      since = Math.max(since, at); // you wrote after these: they count as seen
      break;
    }
    if (!m.id.startsWith('tmp-')) count++;
  }
  return count;
}
