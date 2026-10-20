-- V4.7: react with any emoji, not just the six quick ones.
--   The quick row in the app still offers ❤️ 😂 🔥 😮 😢 👏, and "+" opens a full picker. The database
--   now accepts any single emoji (kept short so nobody can stuff text into a reaction).
alter table public.reactions drop constraint if exists reactions_emoji_check;
alter table public.reactions add constraint reactions_emoji_check
  check (char_length(emoji) between 1 and 16 and emoji !~ '[A-Za-z0-9<>]');
