// Words in English or Hinglish (Us → Appearance → Language). The language is read once at start,
// so tr() can be used anywhere, even outside components. Anything without a Hinglish version
// stays in English, so nothing ever shows up blank.
//   tr('Post your photo')                      -> 'Apni photo daalo'
//   tr('Till {0} · {1}', '7:00 pm', '2h left') -> fills {0}, {1} in after translating
import { applyStartupSetting, readStartupSetting } from './startupSetting';
import { HINGLISH } from '../i18n/hinglish';

export type Lang = 'en' | 'hinglish';
export const lang: Lang = readStartupSetting<Lang>('lang', ['en', 'hinglish'], 'en');
export const applyLang = (l: Lang) => applyStartupSetting('lang', l);

const dict: Record<string, string> | null = lang === 'hinglish' ? HINGLISH : null;

export function tr(text: string, ...args: unknown[]): string {
  let out = dict?.[text] ?? text;
  for (let i = 0; i < args.length; i++) out = out.split(`{${i}}`).join(args[i] == null ? '' : String(args[i]));
  return out;
}

/** For messages from the database, which can contain numbers: "You only have 40 points" matches
 *  the entry for "You only have % points" and keeps the 40. */
export function trMessage(msg: string): string {
  if (!dict) return msg;
  if (dict[msg] !== undefined) return dict[msg];
  const nums = msg.match(/\d+/g);
  if (!nums) return msg;
  const pattern = dict[msg.replace(/\d+/g, '%')];
  if (pattern === undefined) return msg;
  let i = 0;
  return pattern.replace(/%/g, () => nums[i++] ?? '');
}
