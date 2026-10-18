// Backend settings. Both values are public by design: Supabase's row-level security protects the data,
// not secrecy of these keys (they ship inside every copy of the app).
// The web preview always runs in sample mode; phones use the real backend.
export const SUPABASE_URL = 'https://fgnkucmkghyedenorczs.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_hxXSee9vUcK3TUiQei_kTQ_342cVrzi';

export const isLive = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
