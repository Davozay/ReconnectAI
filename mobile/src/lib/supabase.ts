import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/* Supabase native client (publishable key only — RLS protects the data).
   Sessions persist in AsyncStorage across app restarts. Missing config
   must never crash at import time, so the client is null when unconfigured
   and data layers surface a clear error instead. */

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const SUPABASE_CONFIGURED = Boolean(url && key);

export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: AsyncStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: 'reconnect:supabase-auth',
        },
      })
    : null;

/** Returns the client or throws a clear error for data-layer callers. */
export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and ' +
        'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in mobile/.env.',
    );
  }
  return supabase;
}

/* AbortSignal.timeout() polyfill for runtimes whose fetch predates it —
   the API clients use it for every request timeout. */
const signalWithTimeout = AbortSignal as unknown as {
  timeout?: (ms: number) => AbortSignal;
};
if (typeof signalWithTimeout.timeout !== 'function') {
  signalWithTimeout.timeout = (ms: number) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new Error('Request timed out')), ms);
    return controller.signal;
  };
}
