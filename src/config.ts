// Backend settings. Both values are public by design: Supabase's row-level security protects the data,
// not secrecy of these keys. They are filled in once the Supabase project exists.
// While they are empty, the app runs in sample mode with the demo group.
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';

export const isLive = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
