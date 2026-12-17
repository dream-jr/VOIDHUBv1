import type { Session, User } from '@supabase/supabase-js';
import type {
  AchievementCategory,
  AchievementDefinition,
  AdminAchievementStat,
  CloudNotification,
  CloudProfile,
  LoginStreak,
  LuaScript,
  NotificationType,
  ProgressionStats,
  ScriptCategory,
  ScriptComment,
  ScriptShare,
  ScriptVersion,
  SharePermission,
  SyncResult,
  ThemeId,
  TokenResolvedScript,
  UserAchievement,
  UserProgression,
  XpTransaction,
} from '../types/voidhub';
import {
  DEFAULT_ACHIEVEMENTS,
  EMPTY_PROGRESSION_STATS,
  computeLevelFromXp,
  getLevelTitle,
} from './progression';
import { SCRIPT_CATEGORIES } from '../utils/storage';
import {
  formatSupabaseError,
  isSupabaseConfigured,
  requireSupabase,
  supabase,
} from './supabaseClient';

export { formatSupabaseError, isSupabaseConfigured, supabase };

export interface CloudScriptRow {
  id: string;
  user_id: string;
  title: string;
  description: string;
  game_name: string;
  category: string;
  tags: string[];
  code: string;
  is_favorite: boolean;
  is_vault: boolean;
  is_public: boolean;
  allow_fork?: boolean;
  share_slug: string | null;
  author_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CloudVersionRow {
  id: string;
  script_id: string;
  user_id: string;
  created_by?: string | null;
  version_number: number | null;
  code: string;
  note: string;
  created_at: string;
}

interface CloudProfileRow {
  id: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  preferred_theme: string;
  role?: string | null;
  showcase_achievement_ids?: string[] | null;
  created_at: string;
  updated_at: string;
}

interface CloudShareRow {
  id: string;
  script_id: string;
  owner_id: string;
  share_type: 'direct_user' | 'public_link';
  shared_with_user_id: string | null;
  share_token: string | null;
  permission: SharePermission;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

interface CloudNotificationRow {
  id: string;
  user_id: string;
  actor_id: string | null;
  script_id: string | null;
  type: NotificationType;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

const VALID_THEMES: ThemeId[] = [
  'obsidian-violet',
  'midnight-amethyst',
  'eclipse-noir',
  'amethyst-mist',
];

export function rowToLocalScript(
  row: CloudScriptRow,
  syncedAt: string,
  options?: { sharedPermission?: SharePermission | null; isFavoriteOverride?: boolean }
): LuaScript {
  const cat = SCRIPT_CATEGORIES.includes(row.category as ScriptCategory)
    ? (row.category as ScriptCategory)
    : 'Utility';

  return {
    id: row.id,
    ownerId: row.user_id,
    title: row.title,
    description: row.description || '',
    gameName: row.game_name || 'Universal',
    category: cat,
    tags: Array.isArray(row.tags) ? row.tags : [],
    code: row.code || '',
    isFavorite:
      typeof options?.isFavoriteOverride === 'boolean'
        ? options.isFavoriteOverride
        : Boolean(row.is_favorite),
    isVault: Boolean(row.is_vault),
    isPublic: Boolean(row.is_public),
    allowFork: Boolean(row.allow_fork),
    shareSlug: row.share_slug || '',
    authorName: row.author_name || null,
    sharedPermission: options?.sharedPermission ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncedAt,
  };
}

function localScriptToRow(script: LuaScript, userId: string, authorName?: string): CloudScriptRow {
  const isVault = Boolean(script.isVault);
  const isPublic = isVault ? false : Boolean(script.isPublic);
  const slug =
    script.shareSlug && script.shareSlug.trim() ? script.shareSlug.trim() : null;

  return {
    id: script.id,
    user_id: userId,
    title: script.title,
    description: script.description,
    game_name: script.gameName,
    category: script.category,
    tags: script.tags,
    code: script.code,
    is_favorite: script.isFavorite,
    is_vault: isVault,
    is_public: isPublic,
    allow_fork: isVault ? false : Boolean(script.allowFork),
    share_slug: slug,
    created_at: script.createdAt,
    updated_at: script.updatedAt,
    author_name: authorName || script.authorName || null,
  };
}

function rowToVersion(row: CloudVersionRow): ScriptVersion {
  const code = row.code || '';
  return {
    id: row.id,
    scriptId: row.script_id,
    userId: row.user_id,
    createdBy: row.created_by ?? row.user_id,
    versionNumber: row.version_number ?? 1,
    code,
    note: row.note || '',
    createdAt: row.created_at,
    lineCount: code.split('\n').length,
  };
}

function rowToProfile(row: CloudProfileRow): CloudProfile {
  const theme = VALID_THEMES.includes(row.preferred_theme as ThemeId)
    ? (row.preferred_theme as ThemeId)
    : 'obsidian-violet';
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || 'VOIDHUB Scripter',
    avatarUrl: row.avatar_url,
    bio: row.bio || '',
    preferredTheme: theme,
    role: row.role === 'admin' ? 'admin' : 'user',
    showcaseAchievementIds: Array.isArray(row.showcase_achievement_ids)
      ? row.showcase_achievement_ids.slice(0, 5)
      : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToShare(row: CloudShareRow): ScriptShare {
  return {
    id: row.id,
    scriptId: row.script_id,
    ownerId: row.owner_id,
    shareType: row.share_type,
    sharedWithUserId: row.shared_with_user_id,
    shareToken: row.share_token,
    permission: row.permission,
    isActive: row.is_active,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToNotification(row: CloudNotificationRow): CloudNotification {
  return {
    id: row.id,
    userId: row.user_id,
    actorId: row.actor_id,
    scriptId: row.script_id,
    type: row.type,
    title: row.title,
    body: row.body || '',
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}

// ---------------------------------------------------------------------------
// Connection Health & Authentication
// ---------------------------------------------------------------------------

export async function testSupabaseConnection(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase client is not configured.' };
  }
  try {
    const { error } = await supabase.from('scripts').select('id').limit(1);
    if (error) {
      return { ok: false, error: formatSupabaseError(error) };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatSupabaseError(err) };
  }
}

export function getEmailRedirectUrl(): string | undefined {
  if (typeof window === 'undefined' || !window.location?.origin) return undefined;
  // Supports both Development App URL and Shared App URL cleanly
  return `${window.location.origin}${window.location.pathname || '/'}`;
}

export interface AuthRedirectSnapshot {
  hasAuthParams: boolean;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
  tokenHash: string | null;
  type: string | null;
  code: string | null;
  accessToken: string | null;
  refreshToken: string | null;
}

export function captureAuthRedirectSnapshot(): AuthRedirectSnapshot {
  if (typeof window === 'undefined') {
    return {
      hasAuthParams: false,
      error: null,
      errorCode: null,
      errorDescription: null,
      tokenHash: null,
      type: null,
      code: null,
      accessToken: null,
      refreshToken: null,
    };
  }

  const searchParams = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);

  const error = searchParams.get('error') || hashParams.get('error');
  const errorCode = searchParams.get('error_code') || hashParams.get('error_code');
  const errorDescription =
    searchParams.get('error_description') || hashParams.get('error_description');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') || hashParams.get('type');
  const code = searchParams.get('code');
  const accessToken = hashParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token');

  const hasAuthParams = Boolean(
    error || errorDescription || tokenHash || code || accessToken
  );

  return {
    hasAuthParams,
    error,
    errorCode,
    errorDescription,
    tokenHash,
    type,
    code,
    accessToken,
    refreshToken,
  };
}

export function cleanAuthParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const authQueryKeys = [
    'code',
    'token_hash',
    'type',
    'error',
    'error_code',
    'error_description',
  ];
  for (const key of authQueryKeys) {
    url.searchParams.delete(key);
  }

  const rawHash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
  if (rawHash) {
    const hashParams = new URLSearchParams(rawHash);
    if (
      hashParams.has('access_token') ||
      hashParams.has('refresh_token') ||
      hashParams.has('error') ||
      hashParams.has('error_description') ||
      hashParams.has('type')
    ) {
      url.hash = '';
    }
  }

  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState({}, '', nextUrl);
}

export type AuthCallbackOutcome =
  | { kind: 'none' }
  | { kind: 'verified'; user: User; type: string | null }
  | { kind: 'error'; message: string };

export async function processAuthRedirectFromUrl(
  snapshot: AuthRedirectSnapshot
): Promise<AuthCallbackOutcome> {
  if (!snapshot.hasAuthParams || !supabase) {
    return { kind: 'none' };
  }

  if (snapshot.error || snapshot.errorDescription) {
    cleanAuthParamsFromUrl();
    const desc = (snapshot.errorDescription || '').replace(/\+/g, ' ').trim();
    if (
      snapshot.errorCode === 'otp_expired' ||
      desc.toLowerCase().includes('expired') ||
      desc.toLowerCase().includes('invalid')
    ) {
      return {
        kind: 'error',
        message:
          'Your email verification link has expired or was already used. Sign in with your password or resend the confirmation email below.',
      };
    }
    return {
      kind: 'error',
      message:
        desc || 'Email verification could not be completed. Please try signing in or resend the confirmation email.',
    };
  }

  if (snapshot.tokenHash && snapshot.type) {
    const validTypes = new Set(['signup', 'email', 'magiclink', 'recovery', 'invite', 'email_change']);
    const otpType = validTypes.has(snapshot.type) ? snapshot.type : 'email';
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: snapshot.tokenHash,
      type: otpType as 'signup' | 'email' | 'magiclink' | 'recovery' | 'invite' | 'email_change',
    });
    cleanAuthParamsFromUrl();
    if (error) {
      return {
        kind: 'error',
        message: formatSupabaseError(
          error,
          'Email verification link is invalid or expired. Please request a new confirmation email.'
        ),
      };
    }
    const verifiedUser = data.session?.user ?? data.user;
    if (verifiedUser) {
      return { kind: 'verified', user: verifiedUser, type: snapshot.type };
    }
    return {
      kind: 'error',
      message: 'Verification succeeded, but no active session was returned. Please sign in with your email and password.',
    };
  }

  // Allow supabase-js detectSessionInUrl to finish exchanging ?code or parsing #access_token
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    cleanAuthParamsFromUrl();
    return {
      kind: 'error',
      message: formatSupabaseError(
        error,
        'Failed to process email verification session. Please try signing in.'
      ),
    };
  }

  if (!data.session && snapshot.accessToken && snapshot.refreshToken) {
    const { data: setData, error: setErr } = await supabase.auth.setSession({
      access_token: snapshot.accessToken,
      refresh_token: snapshot.refreshToken,
    });
    cleanAuthParamsFromUrl();
    if (setErr) {
      return {
        kind: 'error',
        message: formatSupabaseError(setErr, 'Email verification session was invalid or expired.'),
      };
    }
    if (setData.session?.user) {
      return { kind: 'verified', user: setData.session.user, type: snapshot.type };
    }
  }

  cleanAuthParamsFromUrl();

  if (data.session?.user) {
    return { kind: 'verified', user: data.session.user, type: snapshot.type };
  }

  return {
    kind: 'error',
    message:
      'Email verification could not be completed automatically. The link may have expired or been opened in a different browser — try signing in or resending the confirmation email.',
  };
}

export async function getActiveSession(): Promise<{ session: Session | null; user: User | null }> {
  if (!supabase) return { session: null, user: null };
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(formatSupabaseError(error));
  return { session: data.session, user: data.session?.user ?? null };
}

export async function signInSupabase(email: string, password: string) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(formatSupabaseError(error, 'Sign in failed.'));
  return data;
}

export async function signUpSupabase(email: string, password: string, displayName: string) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getEmailRedirectUrl(),
      data: {
        display_name: displayName,
      },
    },
  });
  if (error) throw new Error(formatSupabaseError(error, 'Account creation failed.'));
  return data;
}

export async function resendConfirmationEmail(email: string) {
  const client = requireSupabase();
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Enter your email address first to resend the confirmation link.');
  }
  const { error } = await client.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: {
      emailRedirectTo: getEmailRedirectUrl(),
    },
  });
  if (error) throw new Error(formatSupabaseError(error, 'Could not resend confirmation email.'));
}

export async function signOutSupabase() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(formatSupabaseError(error, 'Sign out failed.'));
}

// ---------------------------------------------------------------------------
// Profiles (public.profiles)
// ---------------------------------------------------------------------------

export async function fetchUserProfile(userId: string): Promise<CloudProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw new Error(formatSupabaseError(error, 'Unable to load profile.'));
  return data ? rowToProfile(data as CloudProfileRow) : null;
}

export async function saveUserProfile(
  userId: string,
  input: {
    displayName: string;
    username?: string | null;
    bio: string;
    avatarUrl?: string | null;
    preferredTheme?: ThemeId;
  }
): Promise<CloudProfile> {
  const client = requireSupabase();
  const cleanedUsername = input.username ? input.username.trim().replace(/^@/, '') : '';

  if (cleanedUsername && !/^[a-zA-Z0-9_.-]{3,32}$/.test(cleanedUsername)) {
    throw new Error(
      'Username must be 3–32 characters using only letters, numbers, "_", ".", or "-".'
    );
  }

  const payload = {
    id: userId,
    username: cleanedUsername || null,
    display_name: input.displayName.trim() || 'VOIDHUB Scripter',
    bio: input.bio.trim(),
    ...(input.avatarUrl !== undefined ? { avatar_url: input.avatarUrl } : {}),
    ...(input.preferredTheme ? { preferred_theme: input.preferredTheme } : {}),
  };

  const { data, error } = await client
    .from('profiles')
    .upsert(payload, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) throw new Error(formatSupabaseError(error, 'Unable to save profile.'));

  // Keep auth user_metadata aligned
  await client.auth.updateUser({
    data: {
      display_name: payload.display_name,
      bio: payload.bio,
    },
  });

  return rowToProfile(data as CloudProfileRow);
}

export async function updateSupabaseUserMetadata(displayName: string, bio: string) {
  const client = requireSupabase();
  const { data, error } = await client.auth.updateUser({
    data: { display_name: displayName, bio },
  });
  if (error) throw new Error(formatSupabaseError(error));
  return data.user;
}

export async function lookupPublicProfileByUsername(
  username: string
): Promise<{ id: string; displayName: string; username: string | null } | null> {
  const client = requireSupabase();
  const clean = username.trim().replace(/^@/, '');
  if (!clean) return null;

  const { data, error } = await client
    .from('profiles')
    .select('id, display_name, username')
    .ilike('username', clean)
    .maybeSingle();

  if (error) throw new Error(formatSupabaseError(error, 'Failed to look up user profile.'));
  if (!data) return null;
  return {
    id: data.id as string,
    displayName: (data.display_name as string) || 'VOIDHUB Scripter',
    username: (data.username as string | null) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Scripts CRUD & Workspace Fetch
// ---------------------------------------------------------------------------

export async function saveCloudScript(
  currentUserId: string,
  script: LuaScript,
  authorName?: string
): Promise<LuaScript> {
  const client = requireSupabase();
  const syncedAt = new Date().toISOString();
  const isCollaboratorEdit = Boolean(script.ownerId && script.ownerId !== currentUserId);

  if (isCollaboratorEdit) {
    // Respect prepare_script_row collaborator field locking & scripts_update_shared RLS
    const { data, error } = await client
      .from('scripts')
      .update({
        title: script.title,
        description: script.description,
        game_name: script.gameName,
        category: script.category,
        tags: script.tags,
        code: script.code,
      })
      .eq('id', script.id)
      .select('*')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Failed to save shared script edits.'));
    return rowToLocalScript(data as CloudScriptRow, syncedAt, {
      sharedPermission: script.sharedPermission ?? 'edit',
      isFavoriteOverride: script.isFavorite,
    });
  }

  const row = localScriptToRow(script, currentUserId, authorName);
  const { data, error } = await client
    .from('scripts')
    .upsert(row, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) throw new Error(formatSupabaseError(error, 'Failed to save script to Supabase.'));
  return rowToLocalScript(data as CloudScriptRow, syncedAt);
}

export async function fetchCloudScriptById(scriptId: string): Promise<LuaScript | null> {
  if (!supabase) return null;
  const syncedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from('scripts')
    .select('*')
    .eq('id', scriptId)
    .maybeSingle();

  if (error) throw new Error(formatSupabaseError(error, 'Unable to load script from Supabase.'));
  if (!data) return null;
  return rowToLocalScript(data as CloudScriptRow, syncedAt);
}

export async function deleteCloudScript(userId: string, scriptId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('scripts')
    .delete()
    .eq('id', scriptId)
    .eq('user_id', userId);
  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete script from Supabase.'));
}

export async function fetchSharedWithMeScripts(userId: string): Promise<LuaScript[]> {
  if (!supabase) return [];
  const syncedAt = new Date().toISOString();

  const { data: shareRows, error: shareErr } = await supabase
    .from('script_shares')
    .select('*')
    .eq('share_type', 'direct_user')
    .eq('shared_with_user_id', userId)
    .eq('is_active', true);

  if (shareErr) throw new Error(formatSupabaseError(shareErr, 'Failed to load shared scripts.'));

  const activeShares = ((shareRows || []) as CloudShareRow[]).filter(
    (s) => !s.expires_at || new Date(s.expires_at).getTime() > Date.now()
  );

  if (activeShares.length === 0) return [];

  const permByScript = new Map<string, SharePermission>(
    activeShares.map((s) => [s.script_id, s.permission])
  );
  const ids = Array.from(permByScript.keys());

  const { data: scriptRows, error: scriptErr } = await supabase
    .from('scripts')
    .select('*')
    .in('id', ids)
    .neq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (scriptErr) throw new Error(formatSupabaseError(scriptErr, 'Failed to fetch shared script details.'));

  return ((scriptRows || []) as CloudScriptRow[]).map((row) =>
    rowToLocalScript(row, syncedAt, {
      sharedPermission: permByScript.get(row.id) ?? 'read',
    })
  );
}

// ---------------------------------------------------------------------------
// Script Versions (public.script_versions)
// ---------------------------------------------------------------------------

export async function createCloudVersion(
  ownerOrCallerId: string,
  version: ScriptVersion
): Promise<ScriptVersion> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('script_versions')
    .insert({
      id: version.id,
      script_id: version.scriptId,
      user_id: ownerOrCallerId,
      created_by: ownerOrCallerId,
      version_number: version.versionNumber || null,
      code: version.code,
      note: version.note,
      created_at: version.createdAt,
    })
    .select('*')
    .single();

  if (error) throw new Error(formatSupabaseError(error, 'Failed to save version snapshot.'));
  return rowToVersion(data as CloudVersionRow);
}

export async function deleteCloudVersion(versionId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('script_versions').delete().eq('id', versionId);
  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete snapshot from Supabase.'));
}

export async function fetchCloudVersions(): Promise<ScriptVersion[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('script_versions')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load version history.'));
  return ((data || []) as CloudVersionRow[]).map(rowToVersion);
}

export async function fetchScriptVersionsByScriptId(scriptId: string): Promise<ScriptVersion[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('script_versions')
    .select('*')
    .eq('script_id', scriptId)
    .order('version_number', { ascending: false });

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load script versions from Supabase.'));
  return ((data || []) as CloudVersionRow[]).map(rowToVersion);
}

// ---------------------------------------------------------------------------
// Favorites (public.favorites + owned scripts.is_favorite)
// ---------------------------------------------------------------------------

export async function fetchUserFavoriteIds(userId: string): Promise<Set<string>> {
  if (!supabase) return new Set();
  const { data, error } = await supabase
    .from('favorites')
    .select('script_id')
    .eq('user_id', userId);

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load favorites.'));
  return new Set((data || []).map((r) => String(r.script_id)));
}

export async function setCloudFavorite(
  userId: string,
  scriptId: string,
  isFavorite: boolean,
  isOwnedScript: boolean
): Promise<void> {
  const client = requireSupabase();

  if (isFavorite) {
    const { error } = await client
      .from('favorites')
      .upsert({ user_id: userId, script_id: scriptId }, { onConflict: 'user_id,script_id' });
    if (error) throw new Error(formatSupabaseError(error, 'Failed to add favorite.'));
  } else {
    const { error } = await client
      .from('favorites')
      .delete()
      .eq('user_id', userId)
      .eq('script_id', scriptId);
    if (error) throw new Error(formatSupabaseError(error, 'Failed to remove favorite.'));
  }

  if (isOwnedScript) {
    const { error } = await client
      .from('scripts')
      .update({ is_favorite: isFavorite })
      .eq('id', scriptId)
      .eq('user_id', userId);
    if (error) throw new Error(formatSupabaseError(error, 'Failed to update script favorite flag.'));
  }
}

// ---------------------------------------------------------------------------
// Script Shares & RPCs (public.script_shares + get_script_by_share_token + fork_*)
// ---------------------------------------------------------------------------

export async function fetchOwnerShares(ownerId: string, scriptId?: string): Promise<ScriptShare[]> {
  if (!supabase) return [];
  let query = supabase
    .from('script_shares')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });

  if (scriptId) {
    query = query.eq('script_id', scriptId);
  }

  const { data, error } = await query;
  if (error) throw new Error(formatSupabaseError(error, 'Failed to load script shares.'));
  return ((data || []) as CloudShareRow[]).map(rowToShare);
}

export async function createPublicLinkShare(
  scriptId: string,
  ownerId: string,
  permission: 'read' | 'fork',
  expiresAt?: string | null
): Promise<ScriptShare> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('script_shares')
    .insert({
      script_id: scriptId,
      owner_id: ownerId,
      share_type: 'public_link',
      permission,
      is_active: true,
      expires_at: expiresAt || null,
    })
    .select('*')
    .single();

  if (error) throw new Error(formatSupabaseError(error, 'Failed to create public share link.'));
  return rowToShare(data as CloudShareRow);
}

export async function createDirectUserShare(
  scriptId: string,
  ownerId: string,
  recipientUserId: string,
  permission: SharePermission
): Promise<ScriptShare> {
  const client = requireSupabase();
  const cleanRecipient = recipientUserId.trim();

  if (!cleanRecipient) {
    throw new Error('Enter a recipient User ID or @username.');
  }
  if (cleanRecipient === ownerId) {
    throw new Error('You cannot share a script with yourself.');
  }

  // Check if a direct_user share row already exists (active or inactive)
  const { data: existing, error: lookupErr } = await client
    .from('script_shares')
    .select('*')
    .eq('script_id', scriptId)
    .eq('owner_id', ownerId)
    .eq('share_type', 'direct_user')
    .eq('shared_with_user_id', cleanRecipient)
    .maybeSingle();

  if (lookupErr) throw new Error(formatSupabaseError(lookupErr, 'Failed to check existing shares.'));

  if (existing) {
    const { data, error } = await client
      .from('script_shares')
      .update({
        permission,
        is_active: true,
      })
      .eq('id', (existing as CloudShareRow).id)
      .select('*')
      .single();

    if (error) throw new Error(formatSupabaseError(error, 'Failed to update user share.'));
    return rowToShare(data as CloudShareRow);
  }

  const { data, error } = await client
    .from('script_shares')
    .insert({
      script_id: scriptId,
      owner_id: ownerId,
      share_type: 'direct_user',
      shared_with_user_id: cleanRecipient,
      permission,
      is_active: true,
    })
    .select('*')
    .single();

  if (error) throw new Error(formatSupabaseError(error, 'Failed to share script with user.'));
  return rowToShare(data as CloudShareRow);
}

export async function updateShareRow(
  shareId: string,
  patch: { isActive?: boolean; permission?: SharePermission }
): Promise<ScriptShare> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('script_shares')
    .update({
      ...(typeof patch.isActive === 'boolean' ? { is_active: patch.isActive } : {}),
      ...(patch.permission ? { permission: patch.permission } : {}),
    })
    .eq('id', shareId)
    .select('*')
    .single();

  if (error) throw new Error(formatSupabaseError(error, 'Failed to update share settings.'));
  return rowToShare(data as CloudShareRow);
}

export async function deleteShareRow(shareId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('script_shares').delete().eq('id', shareId);
  if (error) throw new Error(formatSupabaseError(error, 'Failed to remove share.'));
}

export async function fetchPublicScriptBySlug(
  slug: string
): Promise<(LuaScript & { authorName?: string }) | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('scripts')
    .select('*')
    .eq('share_slug', slug)
    .eq('is_public', true)
    .eq('is_vault', false)
    .maybeSingle();

  if (error) throw new Error(formatSupabaseError(error, 'Failed to resolve public script link.'));
  if (!data) return null;
  const row = data as CloudScriptRow;
  return {
    ...rowToLocalScript(row, row.updated_at),
    authorName: row.author_name || 'VOIDHUB Author',
  };
}

export async function fetchPublicScriptByToken(token: string): Promise<TokenResolvedScript | null> {
  if (!supabase) return null;
  const clean = token.trim();
  if (!clean) return null;

  const { data, error } = await supabase.rpc('get_script_by_share_token', {
    p_token: clean,
  });

  if (error) throw new Error(formatSupabaseError(error, 'Invalid or expired share token.'));
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  if (rows.length === 0) return null;

  const r = rows[0] as {
    id: string;
    title: string;
    description: string;
    game_name: string;
    category: string;
    tags: string[];
    code: string;
    author_name: string;
    share_permission: 'read' | 'fork';
    allow_fork: boolean;
    created_at: string;
    updated_at: string;
  };

  const cat = SCRIPT_CATEGORIES.includes(r.category as ScriptCategory)
    ? (r.category as ScriptCategory)
    : 'Utility';

  return {
    id: r.id,
    title: r.title,
    description: r.description || '',
    gameName: r.game_name || 'Universal',
    category: cat,
    tags: Array.isArray(r.tags) ? r.tags : [],
    code: r.code || '',
    authorName: r.author_name || 'VOIDHUB Author',
    sharePermission: r.share_permission,
    allowFork: Boolean(r.allow_fork),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function forkSharedScriptRpc(
  scriptId: string,
  newScriptId?: string,
  shareToken?: string | null
): Promise<LuaScript> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('fork_shared_script', {
    p_script_id: scriptId,
    p_new_script_id: newScriptId || null,
    p_share_token: shareToken || null,
  });

  if (error) throw new Error(formatSupabaseError(error, 'Unable to fork this script.'));
  return rowToLocalScript(data as CloudScriptRow, new Date().toISOString());
}

export async function forkScriptByTokenRpc(
  token: string,
  newScriptId?: string
): Promise<LuaScript> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('fork_script_by_share_token', {
    p_token: token.trim(),
    p_new_script_id: newScriptId || null,
  });

  if (error) throw new Error(formatSupabaseError(error, 'Unable to fork script with this share token.'));
  return rowToLocalScript(data as CloudScriptRow, new Date().toISOString());
}

export async function fetchCommunitySharedScripts(): Promise<Array<LuaScript & { authorName?: string }>> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('scripts')
    .select('*')
    .eq('is_public', true)
    .eq('is_vault', false)
    .order('updated_at', { ascending: false })
    .limit(40);
  if (error) throw new Error(formatSupabaseError(error, 'Unable to load community scripts.'));
  return ((data || []) as CloudScriptRow[]).map((row) => ({
    ...rowToLocalScript(row, row.updated_at),
    authorName: row.author_name || 'Community Scripter',
  }));
}

// ---------------------------------------------------------------------------
// Notifications (public.notifications)
// ---------------------------------------------------------------------------

export async function fetchNotifications(userId: string): Promise<CloudNotification[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw new Error(formatSupabaseError(error, 'Failed to load notifications.'));
  return ((data || []) as CloudNotificationRow[]).map(rowToNotification);
}

export async function markNotificationRead(notificationId: string, isRead = true): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('notifications')
    .update({ is_read: isRead })
    .eq('id', notificationId);

  if (error) throw new Error(formatSupabaseError(error, 'Failed to update notification.'));
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) throw new Error(formatSupabaseError(error, 'Failed to mark notifications read.'));
}

export async function deleteNotificationRow(notificationId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('notifications').delete().eq('id', notificationId);
  if (error) throw new Error(formatSupabaseError(error, 'Failed to delete notification.'));
}

// ---------------------------------------------------------------------------
// Full Two-Way Cloud Sync
// ---------------------------------------------------------------------------

export async function syncWithSupabase(
  userId: string,
  authorName: string,
  localScripts: LuaScript[],
  localVersions: ScriptVersion[]
): Promise<SyncResult> {
  const client = requireSupabase();
  const syncedAt = new Date().toISOString();

  // Only owned local scripts are pushed under user_id; collaborator scripts stay read/update via ownerId
  const ownedLocalScripts = localScripts.filter((s) => !s.ownerId || s.ownerId === userId);
  const ownedLocalIds = new Set(ownedLocalScripts.map((s) => s.id));

  const { data: remoteRows, error: fetchError } = await client
    .from('scripts')
    .select('*')
    .eq('user_id', userId);

  if (fetchError) throw new Error(formatSupabaseError(fetchError, 'Failed to fetch cloud scripts.'));

  const remoteList = (remoteRows || []) as CloudScriptRow[];
  const remoteMap = new Map(remoteList.map((r) => [r.id, r]));
  const localMap = new Map(ownedLocalScripts.map((s) => [s.id, s]));

  const toPush: CloudScriptRow[] = [];
  const mergedMap = new Map<string, LuaScript>();
  let pulled = 0;

  for (const local of ownedLocalScripts) {
    const remote = remoteMap.get(local.id);
    if (!remote) {
      toPush.push(localScriptToRow(local, userId, authorName));
      mergedMap.set(local.id, { ...local, ownerId: userId, syncedAt });
    } else {
      const localTime = new Date(local.updatedAt).getTime();
      const remoteTime = new Date(remote.updated_at).getTime();
      if (localTime > remoteTime) {
        toPush.push(localScriptToRow(local, userId, authorName));
        mergedMap.set(local.id, { ...local, ownerId: userId, syncedAt });
      } else if (remoteTime > localTime) {
        mergedMap.set(local.id, rowToLocalScript(remote, syncedAt));
        pulled++;
      } else {
        mergedMap.set(local.id, {
          ...local,
          ownerId: userId,
          allowFork: Boolean(remote.allow_fork ?? local.allowFork),
          shareSlug: remote.share_slug || local.shareSlug,
          syncedAt,
        });
      }
    }
  }

  for (const remote of remoteList) {
    if (!localMap.has(remote.id)) {
      mergedMap.set(remote.id, rowToLocalScript(remote, syncedAt));
      pulled++;
    }
  }

  if (toPush.length > 0) {
    const { error: upsertError } = await client
      .from('scripts')
      .upsert(toPush, { onConflict: 'id' });
    if (upsertError) throw new Error(formatSupabaseError(upsertError, 'Failed to push scripts to cloud.'));
  }

  // Sync favorites table for owned scripts
  const favoriteIds = await fetchUserFavoriteIds(userId);
  const favUpserts: Array<{ user_id: string; script_id: string }> = [];
  for (const script of mergedMap.values()) {
    if (script.isFavorite && !favoriteIds.has(script.id)) {
      favUpserts.push({ user_id: userId, script_id: script.id });
    }
  }
  if (favUpserts.length > 0) {
    await client.from('favorites').upsert(favUpserts, { onConflict: 'user_id,script_id' });
  }

  // Sync versions (owned + shared scripts accessible by RLS)
  const { data: remoteVersionRows, error: verFetchError } = await client
    .from('script_versions')
    .select('*')
    .order('created_at', { ascending: false });

  if (verFetchError) {
    throw new Error(formatSupabaseError(verFetchError, 'Failed to fetch cloud versions.'));
  }

  const remoteVerList = (remoteVersionRows || []) as CloudVersionRow[];
  const remoteVerIds = new Set(remoteVerList.map((v) => v.id));
  const localVerIds = new Set(localVersions.map((v) => v.id));

  const versionsToPush: CloudVersionRow[] = localVersions
    .filter((v) => !remoteVerIds.has(v.id) && ownedLocalIds.has(v.scriptId))
    .map((v) => ({
      id: v.id,
      script_id: v.scriptId,
      user_id: userId,
      created_by: userId,
      version_number: v.versionNumber,
      code: v.code,
      note: v.note,
      created_at: v.createdAt,
    }));

  if (versionsToPush.length > 0) {
    const { error: verUpsertError } = await client
      .from('script_versions')
      .upsert(versionsToPush, { onConflict: 'id' });
    if (verUpsertError) {
      throw new Error(formatSupabaseError(verUpsertError, 'Failed to push version history.'));
    }
  }

  const mergedVersions: ScriptVersion[] = [
    ...localVersions,
    ...remoteVerList.filter((rv) => !localVerIds.has(rv.id)).map(rowToVersion),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const mergedScripts = Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return {
    pushed: toPush.length,
    pulled,
    mergedScripts,
    mergedVersions,
    syncedAt,
  };
}

// ---------------------------------------------------------------------------
// Script Comments (public.script_comments)
// ---------------------------------------------------------------------------

interface CloudCommentRow {
  id: string;
  script_id: string;
  user_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

function rowToComment(row: CloudCommentRow): ScriptComment {
  return {
    id: row.id,
    scriptId: row.script_id,
    userId: row.user_id,
    authorName: row.author_name || 'VOIDHUB Scripter',
    body: row.body,
    createdAt: row.created_at,
  };
}

export async function fetchScriptComments(scriptId: string): Promise<ScriptComment[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('script_comments')
    .select('*')
    .eq('script_id', scriptId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    const code = (error as { code?: string }).code || '';
    if (code === '42P01' || code === 'PGRST205') return [];
    throw new Error(formatSupabaseError(error, 'Failed to load comments.'));
  }
  return ((data || []) as CloudCommentRow[]).map(rowToComment);
}

export async function postScriptComment(
  scriptId: string,
  userId: string,
  authorName: string,
  body: string
): Promise<ScriptComment> {
  const client = requireSupabase();
  const clean = body.trim();
  if (!clean) throw new Error('Enter a comment before posting.');
  if (clean.length > 800) throw new Error('Comment must be 800 characters or fewer.');

  const { data, error } = await client
    .from('script_comments')
    .insert({
      script_id: scriptId,
      user_id: userId,
      author_name: authorName.trim() || 'VOIDHUB Scripter',
      body: clean,
    })
    .select('*')
    .single();

  if (error) throw new Error(formatSupabaseError(error, 'Unable to post comment.'));
  return rowToComment(data as CloudCommentRow);
}

export async function deleteScriptComment(commentId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('script_comments').delete().eq('id', commentId);
  if (error) throw new Error(formatSupabaseError(error, 'Unable to delete comment.'));
}

// ---------------------------------------------------------------------------
// XP, Levels, Streaks, Achievements & Admin Management
// ---------------------------------------------------------------------------

interface CloudAchievementRow {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  xp_reward: number;
  condition_type: string;
  condition_target: number;
  condition_label: string;
  is_active: boolean;
  sort_order: number;
}

const VALID_ACH_CATEGORIES: AchievementCategory[] = [
  'Beginner',
  'Creator',
  'Community',
  'Dedication',
];

function rowToAchievement(row: CloudAchievementRow): AchievementDefinition {
  const category = VALID_ACH_CATEGORIES.includes(row.category as AchievementCategory)
    ? (row.category as AchievementCategory)
    : 'Beginner';
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category,
    icon: row.icon || 'trophy',
    xpReward: Number(row.xp_reward) || 0,
    conditionType: row.condition_type || 'manual',
    conditionTarget: Math.max(1, Number(row.condition_target) || 1),
    conditionLabel: row.condition_label || row.description,
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order) || 100,
  };
}

export async function fetchCloudProgression(
  userId: string
): Promise<{ progression: UserProgression; migrationPending: boolean }> {
  const client = requireSupabase();

  const [xpRes, streakRes, catalogRes, unlockedRes, txRes, profileRes, statsRes] =
    await Promise.all([
      client.from('user_xp').select('*').eq('user_id', userId).maybeSingle(),
      client.from('login_streaks').select('*').eq('user_id', userId).maybeSingle(),
      client
        .from('achievements')
        .select('*')
        .order('sort_order', { ascending: true }),
      client
        .from('user_achievements')
        .select('*')
        .eq('user_id', userId)
        .order('unlocked_at', { ascending: false }),
      client
        .from('xp_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(40),
      client
        .from('profiles')
        .select('role, showcase_achievement_ids')
        .eq('id', userId)
        .maybeSingle(),
      client.rpc('get_my_progression_stats'),
    ]);

  const firstMissing = [xpRes, streakRes, catalogRes, unlockedRes, txRes].find((r) => {
    const code = (r.error as { code?: string } | null)?.code || '';
    return code === '42P01' || code === 'PGRST205';
  });

  if (firstMissing) {
    return {
      migrationPending: true,
      progression: {
        totalXp: 0,
        level: 1,
        levelTitle: 'Beginner',
        streak: { currentStreak: 0, longestStreak: 0, lastCheckinDate: null },
        stats: EMPTY_PROGRESSION_STATS,
        achievements: DEFAULT_ACHIEVEMENTS,
        unlockedAchievements: [],
        transactions: [],
        showcaseIds: [],
        role: 'user',
        source: 'cloud',
      },
    };
  }

  if (xpRes.error) throw new Error(formatSupabaseError(xpRes.error, 'Failed to load XP state.'));
  if (catalogRes.error)
    throw new Error(formatSupabaseError(catalogRes.error, 'Failed to load achievements.'));

  const totalXp = Number(xpRes.data?.total_xp ?? 0);
  const level = Number(xpRes.data?.level ?? computeLevelFromXp(totalXp));
  const levelTitle = String(xpRes.data?.level_title || getLevelTitle(level));

  const streak: LoginStreak = {
    currentStreak: Number(streakRes.data?.current_streak ?? 0),
    longestStreak: Number(streakRes.data?.longest_streak ?? 0),
    lastCheckinDate: (streakRes.data?.last_checkin_date as string | null) ?? null,
  };

  const achievements = ((catalogRes.data || []) as CloudAchievementRow[]).map(rowToAchievement);

  const unlockedAchievements: UserAchievement[] = ((unlockedRes.data || []) as Array<{
    id: string;
    user_id: string;
    achievement_id: string;
    unlocked_at: string;
  }>).map((u) => ({
    id: u.id,
    userId: u.user_id,
    achievementId: u.achievement_id,
    unlockedAt: u.unlocked_at,
  }));

  const transactions: XpTransaction[] = ((txRes.data || []) as Array<{
    id: string;
    user_id: string;
    action_type: string;
    xp_amount: number;
    reference_key: string;
    description: string;
    created_at: string;
  }>).map((t) => ({
    id: t.id,
    userId: t.user_id,
    actionType: t.action_type,
    xpAmount: Number(t.xp_amount) || 0,
    referenceKey: t.reference_key,
    description: t.description || '',
    createdAt: t.created_at,
  }));

  const rawStats = (statsRes.data || {}) as Partial<ProgressionStats>;
  const stats: ProgressionStats = {
    account_created: Number(rawStats.account_created ?? 1),
    profile_complete: Number(rawStats.profile_complete ?? 0),
    published_scripts: Number(rawStats.published_scripts ?? 0),
    favorites_received: Number(rawStats.favorites_received ?? 0),
    comments_received: Number(rawStats.comments_received ?? 0),
    scripts_shared: Number(rawStats.scripts_shared ?? 0),
    login_streak: Number(rawStats.login_streak ?? streak.longestStreak),
  };

  const role = profileRes.data?.role === 'admin' ? 'admin' : 'user';
  const showcaseIds = Array.isArray(profileRes.data?.showcase_achievement_ids)
    ? (profileRes.data.showcase_achievement_ids as string[]).slice(0, 5)
    : [];

  return {
    migrationPending: false,
    progression: {
      totalXp,
      level,
      levelTitle,
      streak,
      stats,
      achievements: achievements.length > 0 ? achievements : DEFAULT_ACHIEVEMENTS,
      unlockedAchievements,
      transactions,
      showcaseIds,
      role,
      source: 'cloud',
    },
  };
}

export async function claimDailyLoginStreakRpc(): Promise<{
  currentStreak: number;
  longestStreak: number;
  dailyXpAwarded: boolean;
  newlyUnlocked: string[];
}> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('claim_daily_login_streak');
  if (error) {
    const code = (error as { code?: string }).code || '';
    if (code === 'PGRST202' || code === '42883') {
      return { currentStreak: 0, longestStreak: 0, dailyXpAwarded: false, newlyUnlocked: [] };
    }
    throw new Error(formatSupabaseError(error, 'Failed to record daily streak.'));
  }
  const d = (data || {}) as {
    current_streak?: number;
    longest_streak?: number;
    daily_xp_awarded?: boolean;
    newly_unlocked?: string[];
  };
  return {
    currentStreak: Number(d.current_streak ?? 0),
    longestStreak: Number(d.longest_streak ?? 0),
    dailyXpAwarded: Boolean(d.daily_xp_awarded),
    newlyUnlocked: Array.isArray(d.newly_unlocked) ? d.newly_unlocked : [],
  };
}

export async function syncUserProgressionRpc(): Promise<{ newlyUnlocked: string[] }> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('sync_user_progression');
  if (error) {
    const code = (error as { code?: string }).code || '';
    if (code === 'PGRST202' || code === '42883') {
      return { newlyUnlocked: [] };
    }
    throw new Error(formatSupabaseError(error, 'Failed to sync user progression.'));
  }
  const d = (data || {}) as { newly_unlocked?: string[] };
  return { newlyUnlocked: Array.isArray(d.newly_unlocked) ? d.newly_unlocked : [] };
}

export async function setProfileShowcaseBadgesRpc(ids: string[]): Promise<string[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('set_profile_showcase_badges', {
    p_achievement_ids: ids.slice(0, 5),
  });
  if (error) throw new Error(formatSupabaseError(error, 'Failed to save showcase badges.'));
  return Array.isArray(data) ? (data as string[]) : [];
}

export async function adminUpsertAchievementRpc(input: {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
  icon: string;
  xpReward: number;
  conditionType: string;
  conditionTarget: number;
  conditionLabel: string;
  isActive: boolean;
  sortOrder?: number;
}): Promise<AchievementDefinition> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('admin_upsert_achievement', {
    p_id: input.id,
    p_name: input.name,
    p_description: input.description,
    p_category: input.category,
    p_icon: input.icon,
    p_xp_reward: input.xpReward,
    p_condition_type: input.conditionType,
    p_condition_target: input.conditionTarget,
    p_condition_label: input.conditionLabel,
    p_is_active: input.isActive,
    p_sort_order: input.sortOrder ?? 150,
  });

  if (error) throw new Error(formatSupabaseError(error, 'Admin permission required to edit achievements.'));
  return rowToAchievement(data as CloudAchievementRow);
}

export async function adminGetAchievementStatsRpc(): Promise<AdminAchievementStat[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('admin_get_achievement_stats');
  if (error) throw new Error(formatSupabaseError(error, 'Unable to load achievement statistics.'));
  return ((data || []) as Array<{
    achievement_id: string;
    name: string;
    category: AchievementCategory;
    is_active: boolean;
    xp_reward: number;
    unlock_count: number;
    total_users: number;
  }>).map((r) => ({
    achievementId: r.achievement_id,
    name: r.name,
    category: r.category,
    isActive: Boolean(r.is_active),
    xpReward: Number(r.xp_reward) || 0,
    unlockCount: Number(r.unlock_count) || 0,
    totalUsers: Math.max(1, Number(r.total_users) || 1),
  }));
}

export const SUPABASE_SCHEMA_SQL = `-- VOIDHUB PostgreSQL + Row Level Security Schema
-- Connected tables: profiles, scripts, script_versions, favorites, script_shares, notifications,
--   user_xp, achievements, user_achievements, xp_transactions, login_streaks, script_comments
-- Run supabase_achievements_migration.sql after the base 3-part VOIDHUB SQL migration.

-- Summary of active tables & RPCs used by the VOIDHUB client:
--   public.profiles (with role & showcase_achievement_ids)
--   public.scripts (with allow_fork & nullable share_slug)
--   public.script_versions (with created_by & race-free version numbering)
--   public.favorites (triggers server-side +5 XP & Popular Creator)
--   public.script_shares (triggers Sharer achievement)
--   public.script_comments (triggers server-side +5 XP, Community Member, Social Star)
--   public.user_xp, public.achievements, public.user_achievements, public.xp_transactions, public.login_streaks
--   public.notifications (supports achievement_unlocked, level_up, title_unlocked, script_comment)
--   public.claim_daily_login_streak(), public.sync_user_progression(), public.set_profile_showcase_badges(text[])
--   public.admin_upsert_achievement(...), public.admin_get_achievement_stats()
`;
