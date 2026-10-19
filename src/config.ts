// Backend settings. Both values are public by design: Supabase's row-level security protects the data,
// not secrecy of these keys (they ship inside every copy of the app).
export const SUPABASE_URL = 'https://fgnkucmkghyedenorczs.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_hxXSee9vUcK3TUiQei_kTQ_342cVrzi';

export const isLive = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// The web version of Orbit (for iPhones and laptops). Invite links point here: on Android they open
// the app if it's installed, everywhere else they open the web version.
export const WEB_URL = 'https://orbit-delhi.expo.app';

// The hosted web version uses the real backend; the clickable preview build stays on sample data.
export const webLive = process.env.EXPO_PUBLIC_WEB_LIVE === '1';
