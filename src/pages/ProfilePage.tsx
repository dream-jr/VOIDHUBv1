import React, { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Bell,
  Check,
  CheckCheck,
  Cloud,
  CloudOff,
  Copy,
  Flame,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
  Wifi,
} from 'lucide-react';
import type {
  AchievementDefinition,
  CloudNotification,
  LocalProfile,
  LuaScript,
  PageId,
  ThemeId,
  UserProgression,
} from '../types/voidhub';
import { getLevelProgress } from '../lib/progression';
import { AchievementIcon } from '../components/AchievementIcon';
import {
  isSupabaseConfigured,
  resendConfirmationEmail,
  saveUserProfile,
  signInSupabase,
  signOutSupabase,
  signUpSupabase,
  testSupabaseConnection,
} from '../lib/supabase';
import { copyToClipboard, DEFAULT_AVATAR_URL, formatRelativeTime } from '../utils/storage';

interface ProfilePageProps {
  profile: LocalProfile;
  preferredTheme: ThemeId;
  onUpdateProfile: (next: LocalProfile) => void;
  onProfileSynced?: () => void;
  progression: UserProgression;
  onToggleShowcase: (achievementId: string) => Promise<void>;
  onNavigate: (page: PageId) => void;
  cloudUser: User | null;
  scripts: LuaScript[];
  notifications: CloudNotification[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onDeleteNotification: (id: string) => void;
  lastSync: string | null;
  syncing: boolean;
  cloudError: string | null;
  onSyncNow: () => Promise<void>;
  onToast: (title: string, tone?: 'info' | 'success' | 'error') => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  profile,
  preferredTheme,
  onUpdateProfile,
  onProfileSynced,
  progression,
  onToggleShowcase,
  onNavigate,
  cloudUser,
  scripts,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onDeleteNotification,
  lastSync,
  syncing,
  cloudError,
  onSyncNow,
  onToast,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio);
  const [savingProfile, setSavingProfile] = useState(false);

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [connStatus, setConnStatus] = useState<{ ok: boolean; error?: string } | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setHandle(profile.handle);
    setBio(profile.bio);
  }, [profile.displayName, profile.handle, profile.bio]);

  const ownedScripts = scripts.filter((s) => !cloudUser || !s.ownerId || s.ownerId === cloudUser.id);
  const syncedCount = ownedScripts.filter((s) => Boolean(s.syncedAt)).length;
  const localOnlyCount = ownedScripts.length - syncedCount;
  const unreadNotifs = notifications.filter((n) => !n.isRead).length;

  const levelInfo = useMemo(() => getLevelProgress(progression.totalXp), [progression.totalXp]);

  const unlockedBadges = useMemo(() => {
    const defMap = new Map(progression.achievements.map((a) => [a.id, a]));
    return [...progression.unlockedAchievements]
      .sort((a, b) => new Date(b.unlockedAt).getTime() - new Date(a.unlockedAt).getTime())
      .map((ua) => {
        const achievement = defMap.get(ua.achievementId);
        return achievement ? { achievement, unlockedAt: ua.unlockedAt } : null;
      })
      .filter((x): x is { achievement: AchievementDefinition; unlockedAt: string } => x !== null);
  }, [progression.achievements, progression.unlockedAchievements]);

  const showcaseBadges = useMemo(() => {
    const unlockedMap = new Map(unlockedBadges.map((u) => [u.achievement.id, u.achievement]));
    return progression.showcaseIds
      .map((id) => unlockedMap.get(id))
      .filter((a): a is AchievementDefinition => Boolean(a))
      .slice(0, 5);
  }, [progression.showcaseIds, unlockedBadges]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedHandle = handle.trim().replace(/^@/, '') || 'void_scripter';
    const updated: LocalProfile = {
      ...profile,
      displayName: displayName.trim() || 'Void Developer',
      handle: cleanedHandle,
      bio: bio.trim(),
    };

    if (cloudUser && isSupabaseConfigured) {
      setSavingProfile(true);
      try {
        const saved = await saveUserProfile(cloudUser.id, {
          displayName: updated.displayName,
          username: cleanedHandle,
          bio: updated.bio,
          avatarUrl: updated.avatarUrl,
          preferredTheme,
        });
        onUpdateProfile({
          ...updated,
          displayName: saved.displayName,
          handle: saved.username || cleanedHandle,
          bio: saved.bio,
        });
        onProfileSynced?.();
        onToast('Profile saved to Supabase & LocalStorage', 'success');
      } catch (err) {
        onUpdateProfile(updated);
        onToast(
          err instanceof Error ? err.message : 'Saved locally, cloud profile update failed',
          'error'
        );
      } finally {
        setSavingProfile(false);
      }
    } else {
      onUpdateProfile(updated);
      onToast('Developer profile saved locally', 'success');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthMessage(null);
    setAuthLoading(true);
    try {
      if (authMode === 'signin') {
        await signInSupabase(email.trim(), password);
        onToast('Signed in with Supabase', 'success');
      } else {
        const res = await signUpSupabase(
          email.trim(),
          password,
          displayName.trim() || 'VOIDHUB Developer'
        );
        if (res.session) {
          onToast('Email verified and account signed in', 'success');
        } else {
          setAuthMessage(
            'Account created. Check your inbox and click the confirmation link — you will be redirected back to VOIDHUB automatically.'
          );
        }
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    setAuthError(null);
    setResendLoading(true);
    try {
      await resendConfirmationEmail(email);
      const msg = `Confirmation email resent to ${email.trim()}. Check your inbox (and spam folder).`;
      setAuthMessage(msg);
      onToast('Confirmation email resent', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resend confirmation email.';
      setAuthError(msg);
      onToast(msg, 'error');
    } finally {
      setResendLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutSupabase();
      onToast('Signed out from Supabase', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to sign out', 'error');
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    const res = await testSupabaseConnection();
    setConnStatus(res);
    setTestingConn(false);
    onToast(res.ok ? 'Supabase connection verified' : res.error || 'Connection check failed', res.ok ? 'success' : 'error');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)]">
          User Profile & Cloud Sync
        </h1>
        <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
          Manage your VOIDHUB developer profile, Supabase authentication, cloud sync, and notifications.
        </p>
      </div>

      {cloudError && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-950/35 p-4 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div>
            <p className="font-semibold">Supabase Connection Notice</p>
            <p className="mt-0.5 text-amber-100/85">{cloudError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Developer Profile */}
        <section className="glass-panel rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-center gap-4 border-b border-[var(--vh-border)] pb-5">
            <img
              src={profile.avatarUrl || DEFAULT_AVATAR_URL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-2xl border border-[var(--vh-border-strong)] object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-display text-lg font-semibold text-[var(--vh-text)]">
                  {profile.displayName}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-lg border border-violet-500/35 bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                  Lv.{levelInfo.level}
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-violet-300">
                  {levelInfo.title}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-xs text-violet-300">@{profile.handle}</p>
              <p className="mt-1 truncate text-xs text-[var(--vh-text-muted)]">
                {cloudUser ? `Authenticated: ${cloudUser.email}` : 'Offline LocalStorage Profile'}
              </p>
            </div>
          </div>

          {/* XP & Rank Progress Strip */}
          <div className="mt-4 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-violet-400" />
                <span className="font-semibold text-[var(--vh-text)]">
                  Level {levelInfo.level} · {levelInfo.title}
                </span>
              </div>
              <span className="font-mono font-semibold text-violet-300 tabular-nums">
                {levelInfo.totalXp.toLocaleString()} XP
              </span>
            </div>

            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-purple-400 to-fuchsia-400 transition-all duration-700"
                style={{ width: `${Math.max(4, levelInfo.percent)}%` }}
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--vh-text-muted)]">
              <span className="tabular-nums">
                {levelInfo.percent}% to Lv.{levelInfo.level + 1} ({levelInfo.xpRemaining.toLocaleString()} XP needed)
              </span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums">
                  <Flame className="h-3 w-3" />
                  {progression.streak.currentStreak}d streak
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('achievements')}
                  className="inline-flex items-center gap-1 font-medium text-violet-300 hover:text-violet-200"
                >
                  Achievements
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {cloudUser && (
            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-xs">
              <div className="min-w-0">
                <span className="text-[var(--vh-text-muted)]">User ID (for direct shares): </span>
                <span className="font-mono text-[var(--vh-text)]">{cloudUser.id}</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(cloudUser.id);
                  onToast(ok ? 'User ID copied' : 'Unable to copy User ID', ok ? 'success' : 'error');
                }}
                className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs text-[var(--vh-text)] hover:bg-white/5"
              >
                <Copy className="h-3 w-3" />
                Copy ID
              </button>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
                Username / Handle (3–32 chars: letters, numbers, _, ., -)
              </label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 font-mono text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
                Bio / Specialization
              </label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full resize-none rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="accent-glow-btn flex min-h-[42px] items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingProfile ? 'Saving Profile…' : 'Save Profile'}
            </button>
          </form>
        </section>

        {/* Real Supabase Auth & Sync Panel */}
        <section className="glass-panel rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--vh-border)] pb-4">
            <div className="flex items-center gap-2.5">
              {isSupabaseConfigured ? (
                <Cloud className="h-5 w-5 text-violet-400" />
              ) : (
                <CloudOff className="h-5 w-5 text-amber-400" />
              )}
              <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
                Supabase Authentication & Sync
              </h2>
            </div>

            {isSupabaseConfigured && (
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConn}
                className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs font-medium text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
              >
                <Wifi className={`h-3.5 w-3.5 ${testingConn ? 'animate-pulse text-violet-400' : ''}`} />
                {testingConn ? 'Checking…' : 'Test Connection'}
              </button>
            )}
          </div>

          {connStatus && (
            <div
              className={`mt-4 rounded-xl border p-3 text-xs ${
                connStatus.ok
                  ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
                  : 'border-red-500/35 bg-red-950/35 text-red-200'
              }`}
            >
              {connStatus.ok
                ? 'Connected cleanly to Supabase PostgreSQL & Row Level Security.'
                : connStatus.error}
            </div>
          )}

          {!isSupabaseConfigured ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                  <div>
                    <p className="font-semibold">Supabase environment variables not configured</p>
                    <p className="mt-1 text-xs leading-relaxed text-amber-100/80">
                      VOIDHUB never simulates fake authentication. Add your public project URL and publishable key to enable real Supabase login and PostgreSQL sync.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : cloudUser ? (
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-3.5">
                  <div className="text-xs text-[var(--vh-text-muted)]">Cloud Synced</div>
                  <div className="mt-1 font-display text-xl font-bold text-[var(--vh-text)] tabular-nums">
                    {syncedCount}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-3.5">
                  <div className="text-xs text-[var(--vh-text-muted)]">Pending Push</div>
                  <div className="mt-1 font-display text-xl font-bold text-[var(--vh-text)] tabular-nums">
                    {localOnlyCount}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-3.5">
                  <div className="text-xs text-[var(--vh-text-muted)]">Last Sync</div>
                  <div className="mt-1 truncate font-mono text-xs font-medium text-violet-300">
                    {lastSync ? formatRelativeTime(lastSync) : 'Never'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onSyncNow}
                  disabled={syncing}
                  className="accent-glow-btn flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Synchronizing…' : 'Sync Cloud Workspace Now'}
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--vh-border)] px-4 py-2.5 text-sm font-medium text-[var(--vh-text)] hover:bg-white/5"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-1">
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
                    authMode === 'signin'
                      ? 'bg-[var(--vh-accent)] text-white'
                      : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className={`flex-1 rounded-lg py-2 text-xs font-medium transition-colors ${
                    authMode === 'signup'
                      ? 'bg-[var(--vh-accent)] text-white'
                      : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--vh-text-muted)]">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="developer@example.com"
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--vh-text-muted)]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  />
                </div>

                {authError && (
                  <p className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-300">
                    {authError}
                  </p>
                )}
                {authMessage && (
                  <p className="rounded-xl border border-violet-500/30 bg-violet-950/40 p-3 text-xs text-violet-200">
                    {authMessage}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="accent-glow-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {authMode === 'signin' ? (
                    <>
                      <LogIn className="h-4 w-4" />
                      {authLoading ? 'Signing In…' : 'Sign In with Supabase'}
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" />
                      {authLoading ? 'Creating Account…' : 'Create Supabase Account'}
                    </>
                  )}
                </button>

                {(authMessage ||
                  (authError &&
                    (authError.toLowerCase().includes('confirm') ||
                      authError.toLowerCase().includes('expired') ||
                      authError.toLowerCase().includes('verif')))) && (
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={resendLoading || !email.trim()}
                    className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--vh-text)] transition-colors hover:border-[var(--vh-border-strong)] hover:bg-white/5 disabled:opacity-50"
                  >
                    <Mail className="h-3.5 w-3.5 text-violet-400" />
                    {resendLoading ? 'Sending Verification Link…' : 'Resend Confirmation Email'}
                  </button>
                )}
              </form>
            </div>
          )}

          {/* Notifications Inbox (Cloud or Offline Progression) */}
          {(cloudUser || notifications.length > 0) && (
            <div className="mt-6 border-t border-[var(--vh-border)] pt-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-violet-400" />
                  <h3 className="font-display text-sm font-semibold text-[var(--vh-text)]">
                    {cloudUser ? 'Cloud Notifications' : 'Activity Notifications'} ({unreadNotifs} unread)
                  </h3>
                </div>
                {unreadNotifs > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllNotificationsRead}
                    className="flex items-center gap-1 text-xs font-medium text-violet-400 hover:text-violet-300"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--vh-border)] p-4 text-center text-xs text-[var(--vh-text-muted)]">
                  No notifications yet.
                </p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-3 text-xs ${
                        n.isRead
                          ? 'border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/50 text-[var(--vh-text-muted)]'
                          : 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/12 text-[var(--vh-text)]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-[var(--vh-text)]">{n.title}</div>
                        {n.body && <p className="mt-0.5 text-[var(--vh-text-muted)]">{n.body}</p>}
                        <p className="mt-1 text-[11px] text-[var(--vh-text-subtle)]">
                          {formatRelativeTime(n.createdAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationRead(n.id)}
                            title="Mark read"
                            className="rounded-lg p-1.5 text-violet-300 hover:bg-white/10"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteNotification(n.id)}
                          title="Delete notification"
                          className="rounded-lg p-1.5 text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Achievement Showcase & Recently Unlocked Badges */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--vh-border)] pb-4">
          <div className="flex items-center gap-2.5">
            <Award className="h-5 w-5 text-violet-400" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
                Achievement Showcase
              </h2>
              <p className="text-xs text-[var(--vh-text-muted)]">
                Pin up to 5 unlocked badges to display on your developer profile ({showcaseBadges.length}/5 selected).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('achievements')}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)]"
          >
            <Trophy className="h-3.5 w-3.5 text-violet-400" />
            All Achievements ({unlockedBadges.length}/{progression.achievements.filter((a) => a.isActive).length})
          </button>
        </div>

        {/* Pinned Showcase Slots */}
        <div className="mt-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-muted)]">
            Pinned Showcase Badges
          </h3>
          {showcaseBadges.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--vh-border)] p-5 text-center text-xs text-[var(--vh-text-muted)]">
              {unlockedBadges.length === 0
                ? 'Unlock achievements by completing your profile, publishing scripts, or maintaining a daily streak.'
                : 'No badges pinned yet. Click "Pin to Showcase" on any unlocked badge below.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {showcaseBadges.map((badge) => (
                <div
                  key={badge.id}
                  className="flex flex-col justify-between rounded-xl border border-violet-500/35 bg-gradient-to-br from-violet-950/35 via-[var(--vh-bg-elevated)] to-[var(--vh-bg-elevated)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-500/15 text-violet-300">
                      <AchievementIcon icon={badge.icon} className="h-5 w-5" />
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleShowcase(badge.id)}
                      className="rounded-lg border border-[var(--vh-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                    >
                      Unpin
                    </button>
                  </div>
                  <div className="mt-3">
                    <div className="truncate font-display text-sm font-semibold text-[var(--vh-text)]">
                      {badge.name}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-violet-300">
                      <span>{badge.category}</span>
                      <span className="font-mono">+{badge.xpReward} XP</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recently Unlocked Badges */}
        <div className="mt-6 border-t border-[var(--vh-border)] pt-5">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-muted)]">
              Recently Unlocked Badges
            </h3>
          </div>

          {unlockedBadges.length === 0 ? (
            <p className="text-xs text-[var(--vh-text-muted)]">
              No unlocked badges yet. Open the Achievements page to see what you can earn next.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {unlockedBadges.slice(0, 6).map(({ achievement, unlockedAt }) => {
                const isPinned = progression.showcaseIds.includes(achievement.id);
                return (
                  <div
                    key={achievement.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
                        <AchievementIcon icon={achievement.icon} className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-display text-sm font-semibold text-[var(--vh-text)]">
                          {achievement.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--vh-text-muted)]">
                          <span className="font-mono text-violet-300">+{achievement.xpReward} XP</span>
                          <span>·</span>
                          <span>{formatRelativeTime(unlockedAt)}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleShowcase(achievement.id)}
                      className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        isPinned
                          ? 'border-violet-500/45 bg-violet-500/20 text-violet-200'
                          : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:border-[var(--vh-border-strong)] hover:text-[var(--vh-text)]'
                      }`}
                    >
                      {isPinned ? 'Showcased' : 'Pin'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
