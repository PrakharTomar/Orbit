// The one Supabase client the app uses. It keeps you signed in between app launches.
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { isLive, SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';

export const supabase: SupabaseClient | null = isLive
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: Platform.OS === 'web' ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        // On the web, Google sends you back to the page with a one-time code that this picks up.
        detectSessionInUrl: Platform.OS === 'web',
        flowType: Platform.OS === 'web' ? 'pkce' : 'implicit', // phones keep the sign-in that already works
      },
    })
  : null;

// Refresh the sign-in only while the app is open, as Supabase recommends for mobile.
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export function db(): SupabaseClient {
  if (!supabase) throw new Error('Orbit is not connected to its backend yet.');
  return supabase;
}
