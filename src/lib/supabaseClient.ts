import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawEnvUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const rawEnvKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();
const useProxy = import.meta.env.VITE_SUPABASE_USE_PROXY === 'true';

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSecretKey(key: string): boolean {
  return key.startsWith('sb_secret_') || key.includes('service_role');
}

function deriveStorageKey(url: string): string {
  try {
    const host = new URL(url).hostname;
    const projectRef = host.split('.')[0];
    return projectRef ? `sb-${projectRef}-auth-token` : 'sb-voidhub-auth-token';
  } catch {
    return 'sb-voidhub-auth-token';
  }
}

export const SUPABASE_DIRECT_URL = isValidHttpUrl(rawEnvUrl) ? rawEnvUrl : '';
export const SUPABASE_URL =
  SUPABASE_DIRECT_URL && useProxy && typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}/sb-proxy`
    : SUPABASE_DIRECT_URL;
export const SUPABASE_PUBLISHABLE_KEY = rawEnvKey;

export const isSupabaseConfigured =
  Boolean(SUPABASE_DIRECT_URL) &&
  Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_PUBLISHABLE_KEY) &&
  isValidHttpUrl(SUPABASE_URL) &&
  !isSecretKey(SUPABASE_PUBLISHABLE_KEY);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        storageKey: deriveStorageKey(SUPABASE_DIRECT_URL),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase client is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return supabase;
}

export function formatSupabaseError(err: unknown, fallback = 'Supabase request failed.'): string {
  if (!err) return fallback;

  const raw = err as {
    message?: string;
    code?: string;
    details?: string;
    hint?: string;
    status?: number;
  };

  const msg = (raw.message || (err instanceof Error ? err.message : '') || '').trim();
  const code = raw.code || '';

  if (
    msg.toLowerCase().includes('failed to fetch') ||
    msg.toLowerCase().includes('networkerror') ||
    msg.toLowerCase().includes('load failed')
  ) {
    return 'Unable to reach Supabase right now. Check your internet connection — VOIDHUB remains usable offline.';
  }

  if (code === '42P01' || msg.includes('schema cache') || code === 'PGRST205') {
    return 'Database tables were not found in Supabase. Run the VOIDHUB SQL migration in your Supabase SQL Editor first.';
  }

  if (code === 'PGRST202') {
    return 'Required Supabase RPC function is missing. Ensure all 3 parts of the VOIDHUB SQL migration have been executed.';
  }

  if (code === '42501' || msg.toLowerCase().includes('row-level security')) {
    if (msg.toLowerCase().includes('permission denied for table')) {
      return `Supabase table permissions missing (${msg}). Run the GRANT statements for anon/authenticated roles in your Supabase SQL Editor.`;
    }
    return msg || 'Permission denied by Supabase Row Level Security policy.';
  }

  if (code === '23505') {
    if (msg.includes('username')) return 'That username is already taken. Choose another one.';
    if (msg.includes('share_slug')) return 'That share slug is already in use. Choose another slug.';
    if (msg.includes('script_shares')) return 'An active share already exists for this user.';
    return 'Duplicate record conflict in Supabase.';
  }

  if (
    code === 'over_email_send_rate_limit' ||
    msg.toLowerCase().includes('email rate limit exceeded') ||
    (raw.status === 429 && msg.toLowerCase().includes('email'))
  ) {
    return 'Supabase built-in email limit reached (2 emails/hour on default SMTP). Wait ~1 hour, configure Custom SMTP in Supabase Auth, or turn off "Confirm email" under Authentication → Providers → Email for instant testing.';
  }

  if (msg.toLowerCase().includes('invalid login credentials')) {
    return 'Incorrect email or password.';
  }

  if (msg.toLowerCase().includes('email not confirmed')) {
    return 'Please confirm your email address from your inbox before signing in.';
  }

  return msg || fallback;
}
