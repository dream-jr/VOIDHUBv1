import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Check,
  Edit3,
  Flame,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type {
  AchievementCategory,
  AchievementDefinition,
  AdminAchievementStat,
  UserProgression,
} from '../types/voidhub';
import { getAchievementProgress, getLevelProgress } from '../lib/progression';
import { adminGetAchievementStatsRpc, adminUpsertAchievementRpc } from '../lib/supabase';
import { AchievementIcon } from '../components/AchievementIcon';
import { formatRelativeTime } from '../utils/storage';

interface AchievementsPageProps {
  progression: UserProgression;
  loading: boolean;
  error: string | null;
  migrationPending: boolean;
  cloudUserId: string | null;
  onSyncProgression: () => Promise<void>;
  onToggleShowcase: (achievementId: string) => Promise<void>;
  onRefreshProgression: () => Promise<void>;
  onToast: (title: string, tone?: 'info' | 'success' | 'error') => void;
}

const CATEGORIES: Array<'All' | AchievementCategory> = [
  'All',
  'Beginner',
  'Creator',
  'Community',
  'Dedication',
];

const ICON_CHOICES = [
  'trophy',
  'user-check',
  'code',
  'rocket',
  'crown',
  'heart',
  'message-circle',
  'sparkles',
  'share-2',
  'flame',
  'zap',
  'shield',
];

const CONDITION_TYPES = [
  { value: 'published_scripts', label: 'Published Scripts Count' },
  { value: 'favorites_received', label: 'Favorites Received' },
  { value: 'comments_received', label: 'Comments Received' },
  { value: 'scripts_shared', label: 'Scripts Shared' },
  { value: 'login_streak', label: 'Daily Login Streak' },
  { value: 'profile_complete', label: 'Profile Complete (1)' },
  { value: 'account_created', label: 'Account Created (1)' },
  { value: 'manual', label: 'Manual / Special Event' },
];

export const AchievementsPage: React.FC<AchievementsPageProps> = ({
  progression,
  loading,
  error,
  migrationPending,
  cloudUserId,
  onSyncProgression,
  onToggleShowcase,
  onRefreshProgression,
  onToast,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | AchievementCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [syncing, setSyncing] = useState(false);

  // Admin panel state (only shown when server-verified profiles.role === 'admin')
  const [showAdmin, setShowAdmin] = useState(false);
  const [adminStats, setAdminStats] = useState<AdminAchievementStat[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState<AchievementCategory>('Creator');
  const [formIcon, setFormIcon] = useState('trophy');
  const [formXp, setFormXp] = useState(100);
  const [formConditionType, setFormConditionType] = useState('published_scripts');
  const [formConditionTarget, setFormConditionTarget] = useState(1);
  const [formConditionLabel, setFormConditionLabel] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);

  const isAdmin = Boolean(cloudUserId && progression.role === 'admin');

  const levelInfo = useMemo(() => getLevelProgress(progression.totalXp), [progression.totalXp]);

  const unlockedById = useMemo(() => {
    const map = new Map<string, string>();
    for (const ua of progression.unlockedAchievements) {
      map.set(ua.achievementId, ua.unlockedAt);
    }
    return map;
  }, [progression.unlockedAchievements]);

  const visibleCatalog = useMemo(() => {
    return progression.achievements.filter((a) => isAdmin || a.isActive);
  }, [progression.achievements, isAdmin]);

  const unlockedCount = useMemo(
    () => visibleCatalog.filter((a) => unlockedById.has(a.id)).length,
    [visibleCatalog, unlockedById]
  );

  const recentUnlocks = useMemo(() => {
    const defMap = new Map(progression.achievements.map((a) => [a.id, a]));
    return [...progression.unlockedAchievements]
      .sort((a, b) => new Date(b.unlockedAt).getTime() - new Date(a.unlockedAt).getTime())
      .map((ua) => {
        const def = defMap.get(ua.achievementId);
        return def ? { ...def, unlockedAt: ua.unlockedAt } : null;
      })
      .filter((item): item is AchievementDefinition & { unlockedAt: string } => Boolean(item))
      .slice(0, 4);
  }, [progression.achievements, progression.unlockedAchievements]);

  const filteredAchievements = useMemo(() => {
    return visibleCatalog.filter((ach) => {
      if (categoryFilter !== 'All' && ach.category !== categoryFilter) return false;
      const unlocked = unlockedById.has(ach.id);
      if (statusFilter === 'unlocked' && !unlocked) return false;
      if (statusFilter === 'locked' && unlocked) return false;
      return true;
    });
  }, [visibleCatalog, categoryFilter, statusFilter, unlockedById]);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await onSyncProgression();
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (!showAdmin || !isAdmin) return;
    setLoadingStats(true);
    adminGetAchievementStatsRpc()
      .then((rows) => setAdminStats(rows))
      .catch((err) => {
        onToast(err instanceof Error ? err.message : 'Unable to load achievement stats', 'error');
      })
      .finally(() => setLoadingStats(false));
  }, [showAdmin, isAdmin, onToast]);

  const startEditAchievement = (ach: AchievementDefinition) => {
    setEditingId(ach.id);
    setFormName(ach.name);
    setFormDesc(ach.description);
    setFormCategory(ach.category);
    setFormIcon(ach.icon);
    setFormXp(ach.xpReward);
    setFormConditionType(ach.conditionType);
    setFormConditionTarget(ach.conditionTarget);
    setFormConditionLabel(ach.conditionLabel);
    setFormIsActive(ach.isActive);
    setShowAdmin(true);
  };

  const resetAdminForm = () => {
    setEditingId('');
    setFormName('');
    setFormDesc('');
    setFormCategory('Creator');
    setFormIcon('trophy');
    setFormXp(100);
    setFormConditionType('published_scripts');
    setFormConditionTarget(1);
    setFormConditionLabel('');
    setFormIsActive(true);
  };

  const handleSaveAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const rawId = (editingId || formName)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (rawId.length < 2) {
      onToast('Provide a valid badge ID or name (at least 2 characters).', 'error');
      return;
    }

    setSavingAdmin(true);
    try {
      await adminUpsertAchievementRpc({
        id: rawId,
        name: formName.trim(),
        description: formDesc.trim(),
        category: formCategory,
        icon: formIcon,
        xpReward: Number(formXp) || 0,
        conditionType: formConditionType,
        conditionTarget: Math.max(1, Number(formConditionTarget) || 1),
        conditionLabel: formConditionLabel.trim() || formDesc.trim(),
        isActive: formIsActive,
      });
      await onRefreshProgression();
      const updatedStats = await adminGetAchievementStatsRpc();
      setAdminStats(updatedStats);
      onToast(`Saved achievement "${formName.trim()}"`, 'success');
      resetAdminForm();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save achievement', 'error');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAchievementActive = async (ach: AchievementDefinition) => {
    if (!isAdmin) return;
    try {
      await adminUpsertAchievementRpc({
        ...ach,
        isActive: !ach.isActive,
      });
      await onRefreshProgression();
      const updatedStats = await adminGetAchievementStatsRpc();
      setAdminStats(updatedStats);
      onToast(
        `${ach.name} ${ach.isActive ? 'disabled' : 'enabled'}`,
        'info'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update achievement', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)]">
            VOIDHUB Achievements
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Earn verified XP from scripting, community feedback, and daily dedication to climb ranks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowAdmin((v) => !v)}
              className={`flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                showAdmin
                  ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/20 text-violet-200'
                  : 'border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] text-[var(--vh-text)] hover:border-[var(--vh-border-strong)]'
              }`}
            >
              <ShieldCheck className="h-4 w-4 text-violet-400" />
              Admin Studio
            </button>
          )}
          <button
            type="button"
            onClick={handleManualSync}
            disabled={syncing || loading}
            className="flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--vh-text)] transition-colors hover:border-[var(--vh-border-strong)] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-violet-400 ${syncing || loading ? 'animate-spin' : ''}`} />
            {syncing ? 'Checking…' : 'Sync Progression'}
          </button>
        </div>
      </div>

      {migrationPending && cloudUserId && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-950/35 p-4 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div>
            <p className="font-semibold">Supabase Achievements SQL Migration Required</p>
            <p className="mt-1 text-amber-100/85">
              Run <span className="font-mono">supabase_achievements_migration.sql</span> in your Supabase SQL Editor to activate server-verified XP, badges, comments, and login streaks in the cloud.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-500/35 bg-red-950/35 p-4 text-xs text-red-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
          <div>
            <p className="font-semibold">Progression Sync Issue</p>
            <p className="mt-0.5 text-red-100/85">{error}</p>
          </div>
        </div>
      )}

      {/* Hero Level & Animated XP Progress Card */}
      <section className="glass-panel relative overflow-hidden rounded-2xl p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 text-xs font-medium text-[var(--vh-text-muted)]">
              <span>{cloudUserId ? 'Verified Cloud Progression' : 'Offline Local Workspace'}</span>
              <span aria-hidden="true">·</span>
              <span>Level {levelInfo.level}</span>
            </div>
            <h2 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-violet-300 sm:text-4xl">
              {levelInfo.title}
            </h2>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-xs font-medium text-[var(--vh-text-muted)]">Total XP</div>
            <div className="mt-1 font-display text-3xl font-bold text-[var(--vh-text)] tabular-nums sm:text-4xl">
              {levelInfo.totalXp.toLocaleString()} XP
            </div>
          </div>
        </div>

        {/* Animated XP Bar */}
        <div className="mt-6">
          <div className="relative h-3.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full origin-left rounded-full bg-gradient-to-r from-violet-600 via-purple-500 to-fuchsia-400 shadow-[0_0_20px_rgba(168,85,247,0.55)] transition-transform duration-500 ease-out"
              style={{ transform: `scaleX(${Math.max(0.02, levelInfo.percent / 100)})` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--vh-text-muted)]">
            <span className="tabular-nums">
              <strong className="font-semibold text-[var(--vh-text)]">{levelInfo.percent}%</strong> progress to Level {levelInfo.level + 1}
            </span>
            <span className="font-mono tabular-nums text-[var(--vh-text-subtle)]">
              {levelInfo.xpIntoLevel.toLocaleString()} / {levelInfo.xpNeededForNext.toLocaleString()} XP ({levelInfo.xpRemaining.toLocaleString()} XP remaining)
            </span>
          </div>
        </div>

        {/* 3-Column Gaming Summary Strip */}
        <div className="mt-6 grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/85 p-4 text-center">
            <div className="font-display text-2xl font-bold text-[var(--vh-text)] tabular-nums sm:text-3xl">
              {unlockedCount}
            </div>
            <div className="mt-1 text-xs text-[var(--vh-text-muted)]">Unlocked</div>
          </div>
          <div className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/85 p-4 text-center">
            <div className="font-display text-2xl font-bold text-[var(--vh-text)] tabular-nums sm:text-3xl">
              {visibleCatalog.length}
            </div>
            <div className="mt-1 text-xs text-[var(--vh-text-muted)]">Total Badges</div>
          </div>
          <div className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/85 p-4 text-center">
            <div className="flex items-center justify-center gap-1.5 font-display text-2xl font-bold text-[var(--vh-text)] tabular-nums sm:text-3xl">
              <Flame className={`h-5 w-5 ${progression.streak.currentStreak > 0 ? 'text-amber-400' : 'text-[var(--vh-text-subtle)]'}`} />
              <span>{progression.streak.currentStreak}</span>
            </div>
            <div className="mt-1 text-xs text-[var(--vh-text-muted)]">
              Day Streak · Best {progression.streak.longestStreak}
            </div>
          </div>
        </div>
      </section>

      {/* Admin Management Studio (Server-Verified Admin Role Only) */}
      {isAdmin && showAdmin && (
        <section className="glass-panel rounded-2xl p-6">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--vh-border)] pb-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-violet-400" />
              <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
                Admin Achievement Management
              </h2>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetAdminForm}
                className="text-xs font-medium text-violet-400 hover:text-violet-300"
              >
                Switch to Create New
              </button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Create / Edit Achievement Form */}
            <form onSubmit={handleSaveAchievement} className="space-y-3 lg:col-span-5">
              <h3 className="text-sm font-semibold text-[var(--vh-text)]">
                {editingId ? `Edit Badge: ${editingId}` : 'Create New Achievement'}
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Badge ID</label>
                  <input
                    type="text"
                    value={editingId}
                    disabled={Boolean(editingId && progression.achievements.some((a) => a.id === editingId))}
                    onChange={(e) => setEditingId(e.target.value)}
                    placeholder="e.g. lua_architect"
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as AchievementCategory)}
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Creator">Creator</option>
                    <option value="Community">Community</option>
                    <option value="Dedication">Dedication</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Name</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Badge Title"
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Icon</label>
                  <select
                    value={formIcon}
                    onChange={(e) => setFormIcon(e.target.value)}
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  >
                    {ICON_CHOICES.map((ic) => (
                      <option key={ic} value={ic}>{ic}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Description</label>
                <textarea
                  rows={2}
                  required
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Explain what unlocks this badge"
                  className="w-full resize-none rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">XP Reward</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={formXp}
                    onChange={(e) => setFormXp(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Rule</label>
                  <select
                    value={formConditionType}
                    onChange={(e) => setFormConditionType(e.target.value)}
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-2 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  >
                    {CONDITION_TYPES.map((ct) => (
                      <option key={ct.value} value={ct.value}>{ct.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Target</label>
                  <input
                    type="number"
                    min={1}
                    value={formConditionTarget}
                    onChange={(e) => setFormConditionTarget(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[var(--vh-text-muted)]">Condition Label</label>
                <input
                  type="text"
                  value={formConditionLabel}
                  onChange={(e) => setFormConditionLabel(e.target.value)}
                  placeholder="e.g. Publish 10 public scripts"
                  className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--vh-text)]">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="accent-violet-500"
                />
                Active & visible to users
              </label>

              <button
                type="submit"
                disabled={savingAdmin}
                className="accent-glow-btn flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {savingAdmin ? 'Saving…' : editingId ? 'Update Achievement' : 'Create Achievement'}
              </button>
            </form>

            {/* Achievement Statistics Table */}
            <div className="lg:col-span-7">
              <div className="mb-3 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-violet-400" />
                <h3 className="text-sm font-semibold text-[var(--vh-text)]">
                  Achievement Unlock Statistics
                </h3>
              </div>

              {loadingStats ? (
                <p className="text-xs text-[var(--vh-text-muted)]">Loading analytics…</p>
              ) : (
                <div className="max-h-80 overflow-y-auto rounded-xl border border-[var(--vh-border)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] text-[var(--vh-text-muted)]">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Badge</th>
                        <th className="px-3 py-2.5 font-medium">Category</th>
                        <th className="px-3 py-2.5 font-medium text-right">Unlocks</th>
                        <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--vh-border)]">
                      {adminStats.map((st) => {
                        const achDef = progression.achievements.find((a) => a.id === st.achievementId);
                        const pct = Math.round((st.unlockCount / st.totalUsers) * 100);
                        return (
                          <tr key={st.achievementId} className="hover:bg-white/[0.02]">
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-[var(--vh-text)]">{st.name}</div>
                              <div className="text-[11px] text-[var(--vh-text-subtle)]">
                                +{st.xpReward} XP · {st.isActive ? 'Enabled' : 'Disabled'}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-[var(--vh-text-muted)]">{st.category}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--vh-text)]">
                              {st.unlockCount} ({pct}%)
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              {achDef && (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => startEditAchievement(achDef)}
                                    className="rounded-lg border border-[var(--vh-border)] px-2 py-1 text-[11px] text-[var(--vh-text)] hover:bg-white/5"
                                  >
                                    <Edit3 className="inline h-3 w-3" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAchievementActive(achDef)}
                                    className="rounded-lg border border-[var(--vh-border)] px-2 py-1 text-[11px] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                                  >
                                    {achDef.isActive ? 'Disable' : 'Enable'}
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Recent Achievement Unlocks */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-400" />
            <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
              Recent Achievement Unlocks
            </h2>
          </div>
          <span className="text-xs text-[var(--vh-text-muted)] tabular-nums">
            {progression.showcaseIds.length}/5 showcased on profile
          </span>
        </div>

        {recentUnlocks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--vh-border)] p-6 text-center">
            <Trophy className="mx-auto h-8 w-8 text-[var(--vh-text-subtle)]" />
            <p className="mt-2 text-sm font-medium text-[var(--vh-text)]">No badges unlocked yet</p>
            <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
              Complete your profile, publish a public Lua script, or check in daily to unlock your first badge.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentUnlocks.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/10 p-3.5"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--vh-accent)]/25 text-violet-300 shadow-[0_0_16px_var(--vh-accent-glow)]">
                  <AchievementIcon icon={item.icon} unlocked className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-sm font-semibold text-[var(--vh-text)]">
                    {item.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[var(--vh-text-muted)]">
                    +{item.xpReward} XP · {formatRelativeTime(item.unlockedAt)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Achievement Collection + Filters */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-[var(--vh-accent)] text-white shadow-sm'
                    : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-1">
            {(['all', 'unlocked', 'locked'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white/10 text-[var(--vh-text)]'
                    : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {loading && visibleCatalog.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="glass-panel h-44 animate-pulse rounded-2xl p-5"
              />
            ))}
          </div>
        ) : filteredAchievements.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center">
            <Award className="mx-auto h-9 w-9 text-[var(--vh-text-subtle)]" />
            <h3 className="mt-3 font-display text-base font-semibold text-[var(--vh-text)]">
              No matching achievements
            </h3>
            <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
              Try switching category or status filters to view all badges.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredAchievements.map((ach) => {
              const unlockedAt = unlockedById.get(ach.id) || null;
              const isUnlocked = Boolean(unlockedAt);
              const prog = getAchievementProgress(ach, progression.stats, isUnlocked);
              const isShowcased = progression.showcaseIds.includes(ach.id);

              return (
                <article
                  key={ach.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 transition-all duration-200 ${
                    isUnlocked
                      ? 'glass-panel-interactive border-[var(--vh-border-strong)] shadow-[0_0_24px_-10px_var(--vh-accent-glow)]'
                      : 'glass-panel opacity-85'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                          isUnlocked
                            ? 'border-violet-400/40 bg-[var(--vh-accent)]/20 text-violet-300 shadow-[0_0_18px_-2px_var(--vh-accent-glow)]'
                            : 'border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] text-[var(--vh-text-subtle)]'
                        }`}
                      >
                        <AchievementIcon icon={ach.icon} unlocked={isUnlocked} className="h-6 w-6" />
                      </div>

                      <div className="text-right">
                        <div className="font-mono text-xs font-semibold text-violet-300 tabular-nums">
                          +{ach.xpReward} XP
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--vh-text-subtle)]">
                          {ach.category}{!ach.isActive ? ' · Disabled' : ''}
                        </div>
                      </div>
                    </div>

                    <h3 className="mt-4 font-display text-base font-bold text-[var(--vh-text)]">
                      {ach.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--vh-text-muted)]">
                      {ach.description}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-[var(--vh-border)] pt-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--vh-text-muted)]">
                      <span className="truncate">{ach.conditionLabel || ach.description}</span>
                      <span className="shrink-0 font-mono tabular-nums">
                        {isUnlocked ? 'Unlocked' : `${prog.current}/${prog.target}`}
                      </span>
                    </div>

                    {!isUnlocked ? (
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full origin-left rounded-full bg-violet-500/80 transition-transform duration-300"
                          style={{ transform: `scaleX(${Math.max(0.03, prog.percent / 100)})` }}
                        />
                      </div>
                    ) : (
                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-emerald-300">
                          Unlocked {formatRelativeTime(unlockedAt!)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleShowcase(ach.id)}
                          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            isShowcased
                              ? 'border-violet-400/50 bg-[var(--vh-accent)]/25 text-violet-200'
                              : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:border-[var(--vh-border-strong)] hover:text-[var(--vh-text)]'
                          }`}
                        >
                          {isShowcased && <Check className="h-3 w-3" />}
                          {isShowcased ? 'Showcased' : 'Showcase'}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Verified XP History Ledger */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
            Recent XP Activity
          </h2>
          <span className="text-xs text-[var(--vh-text-muted)] tabular-nums">
            {progression.transactions.length} recorded awards
          </span>
        </div>

        {progression.transactions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--vh-border)] p-5 text-center text-xs text-[var(--vh-text-muted)]">
            XP awards from profile completion, script publishing, favorites, comments, and daily streaks will appear here.
          </p>
        ) : (
          <div className="divide-y divide-[var(--vh-border)]">
            {progression.transactions.slice(0, 10).map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-3 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-[var(--vh-text)]">
                    {tx.description || tx.actionType}
                  </div>
                  <div className="text-[11px] text-[var(--vh-text-subtle)]">
                    {formatRelativeTime(tx.createdAt)}
                  </div>
                </div>
                <span className="shrink-0 font-mono font-semibold text-emerald-300 tabular-nums">
                  +{tx.xpAmount} XP
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
