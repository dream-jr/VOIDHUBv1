/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2, Copy, Download, ExternalLink, X } from 'lucide-react';
import type {
  CloudNotification,
  LocalProfile,
  LuaScript,
  PageId,
  ScriptCategory,
  ScriptShare,
  ScriptVersion,
  ToastMessage,
  UserProgression,
  VoidHubSettings,
} from './types/voidhub';
import {
  clearAiConversationsFromLocal,
  clearVaultPasscode,
  copyToClipboard,
  createId,
  createShareSlug,
  decodeSharePayload,
  downloadLuaFile,
  exportBackupJson,
  getStarterScripts,
  loadInitialWorkspace,
  parseBackupJson,
  saveLastSyncToLocal,
  saveProfileToLocal,
  saveScriptsToLocal,
  saveSettingsToLocal,
  saveVersionsToLocal,
  setVaultPasscode,
  verifyVaultPasscode,
} from './utils/storage';
import {
  evaluateLocalProgression,
  getLevelTitle,
  loadLocalNotifications,
  saveLocalNotifications,
  setLocalShowcaseBadges,
} from './lib/progression';
import {
  captureAuthRedirectSnapshot,
  claimDailyLoginStreakRpc,
  createCloudVersion,
  deleteCloudScript,
  deleteCloudVersion,
  deleteNotificationRow,
  fetchCloudProgression,
  fetchNotifications,
  fetchOwnerShares,
  fetchPublicScriptBySlug,
  fetchPublicScriptByToken,
  fetchSharedWithMeScripts,
  fetchUserFavoriteIds,
  fetchUserProfile,
  forkScriptByTokenRpc,
  forkSharedScriptRpc,
  getActiveSession,
  isSupabaseConfigured,
  markAllNotificationsRead,
  markNotificationRead,
  processAuthRedirectFromUrl,
  saveCloudScript,
  saveUserProfile,
  setCloudFavorite,
  setProfileShowcaseBadgesRpc,
  supabase,
  syncUserProgressionRpc,
  syncWithSupabase,
} from './lib/supabase';
import { Layout } from './components/Layout';
import { ConfirmModal, NewScriptModal } from './components/Modals';
import { LuaCodePreview } from './components/LuaCodePreview';
import { AudioWorkspaceProvider, useAudioWorkspace } from './contexts/AudioWorkspaceContext';
import { FloatingMusicPlayer } from './components/FloatingMusicPlayer';
import { ChillAmbientBackdrop } from './components/ChillAmbientBackdrop';
import { DashboardPage } from './pages/DashboardPage';
import { ScriptsLibraryPage } from './pages/ScriptsLibraryPage';
import { EditorPage } from './pages/EditorPage';
import { VaultPage } from './pages/VaultPage';
import { SharedPage } from './pages/SharedPage';
import { HistoryPage } from './pages/HistoryPage';
import { AchievementsPage } from './pages/AchievementsPage';
import { MusicPage } from './pages/MusicPage';
import { ChillModePage } from './pages/ChillModePage';
import { Studio3DPage } from './pages/Studio3DPage';
import { VoidHubRunPage } from './pages/VoidHubRunPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';

function GlobalAudioLayers({
  activePage,
  onNavigate,
}: {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
}) {
  const { chillState } = useAudioWorkspace();
  return (
    <>
      <ChillAmbientBackdrop
        scene={chillState.activeAmbience}
        active={chillState.enabled && chillState.backdropAcrossApp && activePage !== 'chill'}
        variant="global"
      />
      <FloatingMusicPlayer activePage={activePage} onNavigate={onNavigate} />
    </>
  );
}

interface ResolvedPublicShare {
  id?: string;
  title: string;
  description: string;
  gameName: string;
  category: ScriptCategory;
  code: string;
  authorName?: string;
  allowFork: boolean;
  shareToken?: string;
}

export default function App() {
  const initial = useRef(loadInitialWorkspace()).current;
  const initialLocalProg = useRef(
    evaluateLocalProgression(initial.profile, initial.scripts, { claimDailyStreak: true })
  ).current;
  const authRedirectSnapshot = useRef(captureAuthRedirectSnapshot()).current;

  const [scripts, setScripts] = useState<LuaScript[]>(initial.scripts);
  const [sharedWithMe, setSharedWithMe] = useState<LuaScript[]>([]);
  const [versions, setVersions] = useState<ScriptVersion[]>(initial.versions);
  const [settings, setSettings] = useState<VoidHubSettings>(initial.settings);
  const [profile, setProfile] = useState<LocalProfile>(initial.profile);
  const [lastSync, setLastSync] = useState<string | null>(initial.lastSync);

  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(
    () => new Set(initial.scripts.filter((s) => s.isFavorite).map((s) => s.id))
  );
  const [ownerShares, setOwnerShares] = useState<ScriptShare[]>([]);
  const [notifications, setNotifications] = useState<CloudNotification[]>(() =>
    loadLocalNotifications()
  );
  const [progression, setProgression] = useState<UserProgression>(initialLocalProg.progression);
  const [progressionLoading, setProgressionLoading] = useState(false);
  const [progressionError, setProgressionError] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);

  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [activeScriptId, setActiveScriptId] = useState<string | null>(
    initial.scripts[0]?.id ?? null
  );
  const [globalQuery, setGlobalQuery] = useState('');

  const [hasVaultPasscode, setHasVaultPasscode] = useState(initial.hasVaultPasscode);
  const [vaultUnlocked, setVaultUnlocked] = useState(!initial.hasVaultPasscode);

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newModalDefaultVault, setNewModalDefaultVault] = useState(false);
  const [scriptPendingDelete, setScriptPendingDelete] = useState<LuaScript | null>(null);
  const [confirmClearWorkspace, setConfirmClearWorkspace] = useState(false);

  const [sharedViewer, setSharedViewer] = useState<ResolvedPublicShare | null>(null);
  const [verificationBanner, setVerificationBanner] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scriptsRef = useRef(scripts);
  const versionsRef = useRef(versions);
  const profileRef = useRef(profile);
  const cloudUserRef = useRef<User | null>(cloudUser);
  const progressionLevelRef = useRef(progression.level);
  const claimedCloudStreakUserRef = useRef<string | null>(null);
  scriptsRef.current = scripts;
  versionsRef.current = versions;
  profileRef.current = profile;
  cloudUserRef.current = cloudUser;
  progressionLevelRef.current = progression.level;

  const pushToast = useCallback((title: string, tone: ToastMessage['tone'] = 'info') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Persist workspace slices to LocalStorage
  useEffect(() => {
    saveScriptsToLocal(scripts);
  }, [scripts]);

  useEffect(() => {
    saveVersionsToLocal(versions);
  }, [versions]);

  useEffect(() => {
    saveSettingsToLocal(settings);
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    if (settings.theme === 'amethyst-mist') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [settings]);

  useEffect(() => {
    saveProfileToLocal(profile);
  }, [profile]);

  // Evaluate offline progression cleanly whenever local profile or scripts change while signed out (or pre-migration)
  useEffect(() => {
    if (cloudUser && isSupabaseConfigured && !migrationPending) return;
    const res = evaluateLocalProgression(profile, scripts);
    setProgression(res.progression);

    if (res.newlyUnlocked.length > 0) {
      for (const ach of res.newlyUnlocked) {
        pushToast(`Achievement Unlocked: ${ach.name} (+${ach.xpReward} XP)`, 'success');
      }
    }
    if (res.newNotifications.length > 0) {
      setNotifications((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        const merged = [
          ...res.newNotifications.filter((n) => !seen.has(n.id)),
          ...prev,
        ].slice(0, 50);
        saveLocalNotifications(merged);
        return merged;
      });
    }
  }, [cloudUser, migrationPending, profile, scripts, pushToast]);

  const refreshCloudProgression = useCallback(
    async (userId: string, options?: { claimDaily?: boolean; sync?: boolean }) => {
      if (!isSupabaseConfigured) return;
      setProgressionLoading(true);
      setProgressionError(null);

      try {
        const prevLevel = progressionLevelRef.current;
        let newlyUnlockedIds: string[] = [];

        if (options?.claimDaily && claimedCloudStreakUserRef.current !== userId) {
          claimedCloudStreakUserRef.current = userId;
          try {
            const streakRes = await claimDailyLoginStreakRpc();
            newlyUnlockedIds = [...newlyUnlockedIds, ...streakRes.newlyUnlocked];
            if (streakRes.dailyXpAwarded) {
              pushToast(
                `+10 XP · ${streakRes.currentStreak}-day login streak`,
                'success'
              );
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (
              msg.includes('does not exist') ||
              msg.includes('PGRST202') ||
              msg.includes('42883') ||
              msg.includes('42P01')
            ) {
              setMigrationPending(true);
            }
          }
        } else if (options?.sync) {
          try {
            const syncRes = await syncUserProgressionRpc();
            newlyUnlockedIds = [...newlyUnlockedIds, ...syncRes.newlyUnlocked];
          } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (
              msg.includes('does not exist') ||
              msg.includes('PGRST202') ||
              msg.includes('42883') ||
              msg.includes('42P01')
            ) {
              setMigrationPending(true);
            }
          }
        }

        const [progRes, notifRes] = await Promise.allSettled([
          fetchCloudProgression(userId),
          fetchNotifications(userId),
        ]);

        if (progRes.status === 'fulfilled') {
          if (progRes.value.migrationPending) {
            setMigrationPending(true);
            const fallback = evaluateLocalProgression(profileRef.current, scriptsRef.current);
            setProgression(fallback.progression);
          } else {
            setMigrationPending(false);
            const nextProg = progRes.value.progression;
            setProgression(nextProg);

            if (newlyUnlockedIds.length > 0) {
              const defMap = new Map(nextProg.achievements.map((a) => [a.id, a]));
              for (const id of Array.from(new Set(newlyUnlockedIds))) {
                const def = defMap.get(id);
                if (def) {
                  pushToast(`Achievement Unlocked: ${def.name} (+${def.xpReward} XP)`, 'success');
                }
              }
            }
            if (nextProg.level > prevLevel && prevLevel >= 1) {
              pushToast(
                `Level Up! Reached Level ${nextProg.level} · ${getLevelTitle(nextProg.level)}`,
                'success'
              );
            }
          }
        } else {
          setProgressionError(
            progRes.reason instanceof Error ? progRes.reason.message : 'Failed to load achievements'
          );
        }

        if (notifRes.status === 'fulfilled') {
          setNotifications(notifRes.value);
        }
      } finally {
        setProgressionLoading(false);
      }
    },
    [pushToast]
  );

  const refreshProgressionAfterAction = useCallback(async () => {
    const user = cloudUserRef.current;
    if (!user || !isSupabaseConfigured) return;
    await refreshCloudProgression(user.id, { sync: true });
  }, [refreshCloudProgression]);

  const handleToggleShowcase = useCallback(
    async (achievementId: string) => {
      const unlockedSet = new Set(progression.unlockedAchievements.map((u) => u.achievementId));
      if (!unlockedSet.has(achievementId)) {
        pushToast('Unlock this achievement before showcasing it', 'info');
        return;
      }

      const current = progression.showcaseIds;
      const exists = current.includes(achievementId);
      if (!exists && current.length >= 5) {
        pushToast('Showcase limit reached (max 5 badges). Unpin one first.', 'info');
        return;
      }

      const nextIds = exists
        ? current.filter((id) => id !== achievementId)
        : [...current, achievementId];

      if (cloudUser && isSupabaseConfigured && !migrationPending) {
        try {
          const savedIds = await setProfileShowcaseBadgesRpc(nextIds);
          setProgression((prev) => ({ ...prev, showcaseIds: savedIds }));
          setProfile((prev) => ({ ...prev, showcaseAchievementIds: savedIds }));
          pushToast(exists ? 'Badge removed from showcase' : 'Badge pinned to profile showcase', 'success');
        } catch (err) {
          pushToast(
            err instanceof Error ? err.message : 'Failed to update showcase badges',
            'error'
          );
        }
      } else {
        const savedIds = setLocalShowcaseBadges(nextIds);
        setProgression((prev) => ({ ...prev, showcaseIds: savedIds }));
        setProfile((prev) => ({ ...prev, showcaseAchievementIds: savedIds }));
        pushToast(exists ? 'Badge removed from showcase' : 'Badge pinned to profile showcase', 'success');
      }
    },
    [cloudUser, migrationPending, progression.showcaseIds, progression.unlockedAchievements, pushToast]
  );

  const refreshOwnerShares = useCallback(async () => {
    if (!cloudUser || !isSupabaseConfigured) return;
    try {
      const shares = await fetchOwnerShares(cloudUser.id);
      setOwnerShares(shares);
      refreshCloudProgression(cloudUser.id, { sync: true });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to refresh shares', 'error');
    }
  }, [cloudUser, pushToast, refreshCloudProgression]);

  const hydrateCloudWorkspace = useCallback(
    async (user: User, silent = false) => {
      if (!isSupabaseConfigured) return;
      setSyncing(true);
      setCloudError(null);
      try {
        const [
          profileRes,
          syncRes,
          sharedRes,
          favRes,
          sharesRes,
          notifRes,
        ] = await Promise.allSettled([
          fetchUserProfile(user.id),
          syncWithSupabase(
            user.id,
            profileRef.current.displayName,
            scriptsRef.current,
            versionsRef.current
          ),
          fetchSharedWithMeScripts(user.id),
          fetchUserFavoriteIds(user.id),
          fetchOwnerShares(user.id),
          fetchNotifications(user.id),
        ]);

        const errors: string[] = [];

        if (profileRes.status === 'fulfilled' && profileRes.value) {
          const cp = profileRes.value;
          setProfile((prev) => ({
            ...prev,
            displayName: cp.displayName || prev.displayName,
            handle: cp.username || prev.handle,
            bio: cp.bio ?? prev.bio,
            avatarUrl: cp.avatarUrl || prev.avatarUrl,
            showcaseAchievementIds: cp.showcaseAchievementIds ?? prev.showcaseAchievementIds,
          }));
          setSettings((prev) => ({
            ...prev,
            theme: cp.preferredTheme || prev.theme,
          }));
        } else if (profileRes.status === 'rejected') {
          errors.push(profileRes.reason instanceof Error ? profileRes.reason.message : 'Profile load failed');
        }

        if (syncRes.status === 'fulfilled') {
          const res = syncRes.value;
          setScripts(res.mergedScripts);
          setVersions(res.mergedVersions);
          setLastSync(res.syncedAt);
          saveLastSyncToLocal(res.syncedAt);
          if (!silent) {
            pushToast(
              `Synced with Supabase (${res.pushed} pushed, ${res.pulled} pulled)`,
              'success'
            );
          }
        } else {
          errors.push(syncRes.reason instanceof Error ? syncRes.reason.message : 'Scripts sync failed');
        }

        if (sharedRes.status === 'fulfilled') {
          setSharedWithMe(sharedRes.value);
        } else {
          errors.push(sharedRes.reason instanceof Error ? sharedRes.reason.message : 'Shared scripts load failed');
        }

        if (favRes.status === 'fulfilled') {
          const cloudFavs = favRes.value;
          setFavoriteIds(cloudFavs);
          setScripts((prev) =>
            prev.map((s) =>
              cloudFavs.has(s.id) && !s.isFavorite ? { ...s, isFavorite: true } : s
            )
          );
        }

        if (sharesRes.status === 'fulfilled') {
          setOwnerShares(sharesRes.value);
        }

        if (notifRes.status === 'fulfilled') {
          setNotifications(notifRes.value);
        }

        await refreshCloudProgression(user.id, { claimDaily: true, sync: true });

        if (errors.length > 0) {
          const msg = errors[0];
          setCloudError(msg);
          if (!silent) pushToast(msg, 'error');
        }
      } finally {
        setSyncing(false);
      }
    },
    [pushToast, refreshCloudProgression]
  );

  // Supabase Auth session listener & email confirmation callback handler
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;
    let processingAuthCallback = authRedirectSnapshot.hasAuthParams;
    let handledBootUserId: string | null = null;

    const bootAuth = async () => {
      try {
        if (authRedirectSnapshot.hasAuthParams) {
          const outcome = await processAuthRedirectFromUrl(authRedirectSnapshot);
          if (!active) return;

          if (outcome.kind === 'verified') {
            handledBootUserId = outcome.user.id;
            setCloudUser(outcome.user);
            setActivePage('dashboard');
            setVerificationBanner({
              tone: 'success',
              message: 'Email verified successfully',
            });
            pushToast('Email verified successfully', 'success');
            hydrateCloudWorkspace(outcome.user, true);
            return;
          }

          if (outcome.kind === 'error') {
            setActivePage('profile');
            setVerificationBanner({
              tone: 'error',
              message: outcome.message,
            });
            pushToast(outcome.message, 'error');
          }
        }

        const { user } = await getActiveSession();
        if (!active) return;
        setCloudUser(user);
        if (user) {
          handledBootUserId = user.id;
          hydrateCloudWorkspace(user, true);
        }
      } catch (err) {
        if (!active) return;
        setCloudUser(null);
        setCloudError(err instanceof Error ? err.message : 'Failed to restore Supabase session.');
      } finally {
        processingAuthCallback = false;
      }
    };

    bootAuth();

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user ?? null;
      setCloudUser(nextUser);
      if (event === 'SIGNED_IN' && nextUser) {
        if (processingAuthCallback || handledBootUserId === nextUser.id) {
          return;
        }
        handledBootUserId = nextUser.id;
        hydrateCloudWorkspace(nextUser, true);
      } else if (event === 'SIGNED_OUT') {
        handledBootUserId = null;
        claimedCloudStreakUserRef.current = null;
        setSharedWithMe([]);
        setOwnerShares([]);
        setMigrationPending(false);
        setNotifications(loadLocalNotifications());
        setProgression(evaluateLocalProgression(profileRef.current, scriptsRef.current).progression);
        setCloudError(null);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [authRedirectSnapshot, hydrateCloudWorkspace, pushToast]);

  // Resolve ?token=<share_token>, ?share=<slug>, or ?payload=<base64> links on boot
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token');
    const payloadParam = params.get('payload');
    const shareSlug = params.get('share');

    if (tokenParam && isSupabaseConfigured) {
      fetchPublicScriptByToken(tokenParam)
        .then((remote) => {
          if (remote) {
            setSharedViewer({
              id: remote.id,
              title: remote.title,
              description: remote.description,
              gameName: remote.gameName,
              category: remote.category,
              code: remote.code,
              authorName: remote.authorName,
              allowFork: remote.allowFork,
              shareToken: tokenParam,
            });
          } else {
            pushToast('Share link is invalid, revoked, or expired.', 'error');
          }
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'Could not resolve share token from Supabase',
            'error'
          );
        });
      return;
    }

    if (payloadParam) {
      const decoded = decodeSharePayload(payloadParam);
      if (decoded) {
        setSharedViewer({ ...decoded, authorName: 'Shared VOIDHUB Link', allowFork: true });
      }
      return;
    }

    if (shareSlug) {
      const localMatch = scripts.find((s) => s.shareSlug === shareSlug && s.isPublic && !s.isVault);
      if (localMatch) {
        setSharedViewer({
          id: localMatch.id,
          title: localMatch.title,
          description: localMatch.description,
          gameName: localMatch.gameName,
          category: localMatch.category,
          code: localMatch.code,
          authorName: profile.displayName,
          allowFork: Boolean(localMatch.allowFork),
        });
      } else if (isSupabaseConfigured) {
        fetchPublicScriptBySlug(shareSlug)
          .then((remote) => {
            if (remote) {
              setSharedViewer({
                id: remote.id,
                title: remote.title,
                description: remote.description,
                gameName: remote.gameName,
                category: remote.category,
                code: remote.code,
                authorName: remote.authorName || 'VOIDHUB Author',
                allowFork: Boolean(remote.allowFork),
              });
            } else {
              pushToast('Shared script not found or no longer public.', 'error');
            }
          })
          .catch((err) => {
            pushToast(
              err instanceof Error ? err.message : 'Could not load shared script from Supabase',
              'error'
            );
          });
      }
    }
  }, []);

  const dismissSharedViewer = () => {
    setSharedViewer(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('share');
    url.searchParams.delete('payload');
    url.searchParams.delete('token');
    window.history.replaceState({}, '', url.toString());
  };

  // All editable scripts (owned + direct_user shared with edit permission)
  const allAccessibleScripts = useMemo(() => {
    const ownedIds = new Set(scripts.map((s) => s.id));
    const extraShared = sharedWithMe.filter((s) => !ownedIds.has(s.id));
    return [...scripts, ...extraShared];
  }, [scripts, sharedWithMe]);

  const editableScripts = useMemo(
    () =>
      allAccessibleScripts.filter(
        (s) =>
          !cloudUser ||
          !s.ownerId ||
          s.ownerId === cloudUser.id ||
          s.sharedPermission === 'edit'
      ),
    [allAccessibleScripts, cloudUser]
  );

  // Script CRUD
  const createScript = (input: {
    title: string;
    description: string;
    gameName: string;
    category: ScriptCategory;
    tags: string[];
    isVault: boolean;
    isPublic?: boolean;
    allowFork?: boolean;
    isFavorite?: boolean;
    code: string;
  }) => {
    const now = new Date().toISOString();
    const id = createId('vh');
    const created: LuaScript = {
      id,
      ownerId: cloudUser?.id ?? null,
      title: input.title,
      description: input.description,
      gameName: input.gameName,
      category: input.category,
      tags: input.tags,
      code: input.code,
      isFavorite: Boolean(input.isFavorite),
      isVault: input.isVault,
      isPublic: input.isVault ? false : Boolean(input.isPublic),
      allowFork: input.isVault ? false : Boolean(input.allowFork),
      shareSlug: createShareSlug(input.title),
      authorName: profile.displayName,
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    };

    const initialVersion: ScriptVersion = {
      id: createId('ver'),
      scriptId: id,
      userId: cloudUser?.id ?? null,
      createdBy: cloudUser?.id ?? null,
      versionNumber: 1,
      code: input.code,
      note: 'Initial script created',
      createdAt: now,
      lineCount: input.code.split('\n').length,
    };

    setScripts((prev) => [created, ...prev]);
    setVersions((prev) => [initialVersion, ...prev]);
    if (created.isFavorite) {
      setFavoriteIds((prev) => new Set(prev).add(created.id));
    }
    setActiveScriptId(id);
    setActivePage('editor');
    pushToast(`Created "${created.title}"`, 'success');

    if (cloudUser && isSupabaseConfigured) {
      saveCloudScript(cloudUser.id, created, profile.displayName)
        .then(async (saved) => {
          setScripts((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
          await createCloudVersion(cloudUser.id, initialVersion);
          if (saved.isFavorite) {
            await setCloudFavorite(cloudUser.id, saved.id, true, true);
          }
          refreshProgressionAfterAction();
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'Saved locally; Supabase sync failed',
            'error'
          );
        });
    }

    return created;
  };

  const createSnapshot = useCallback(
    (scriptId: string, code: string, note: string) => {
      const verId = createId('ver');
      const now = new Date().toISOString();
      let createdVer: ScriptVersion | null = null;

      setVersions((prev) => {
        const existing = prev.filter((v) => v.scriptId === scriptId);
        const latest = existing.sort((a, b) => b.versionNumber - a.versionNumber)[0];
        if (latest && latest.code === code && note === 'Saved edit') {
          return prev;
        }
        const nextNumber = latest ? latest.versionNumber + 1 : 1;
        createdVer = {
          id: verId,
          scriptId,
          userId: cloudUser?.id ?? null,
          createdBy: cloudUser?.id ?? null,
          versionNumber: nextNumber,
          code,
          note,
          createdAt: now,
          lineCount: code.split('\n').length,
        };
        return [createdVer, ...prev];
      });

      window.setTimeout(() => {
        if (createdVer && cloudUser && isSupabaseConfigured) {
          createCloudVersion(cloudUser.id, createdVer)
            .then((savedVer) => {
              setVersions((prev) =>
                prev.map((v) => (v.id === savedVer.id ? savedVer : v))
              );
            })
            .catch((err) => {
              pushToast(
                err instanceof Error ? err.message : 'Snapshot saved locally; cloud failed',
                'error'
              );
            });
        }
      }, 0);
    },
    [cloudUser, pushToast]
  );

  const updateScript = async (
    scriptId: string,
    patch: Partial<LuaScript>,
    options?: { saveSnapshot?: boolean; snapshotNote?: string }
  ): Promise<LuaScript | null> => {
    const now = new Date().toISOString();
    const existingTarget = allAccessibleScripts.find((s) => s.id === scriptId);
    if (!existingTarget) return null;

    const isSharedTarget = Boolean(
      cloudUser && existingTarget.ownerId && existingTarget.ownerId !== cloudUser.id
    );

    const nextScript: LuaScript = {
      ...existingTarget,
      ...patch,
      isPublic: patch.isVault ? false : (patch.isPublic ?? existingTarget.isPublic),
      allowFork: patch.isVault ? false : (patch.allowFork ?? existingTarget.allowFork),
      updatedAt: now,
    };

    if (isSharedTarget) {
      setSharedWithMe((prev) => prev.map((s) => (s.id === scriptId ? nextScript : s)));
    } else {
      setScripts((prev) => prev.map((s) => (s.id === scriptId ? nextScript : s)));
    }

    if (options?.saveSnapshot) {
      createSnapshot(scriptId, nextScript.code, options.snapshotNote || 'Saved edit');
      pushToast('Script & version snapshot saved', 'success');
    }

    if (cloudUser && isSupabaseConfigured) {
      const saved = await saveCloudScript(cloudUser.id, nextScript, profile.displayName);
      if (isSharedTarget) {
        setSharedWithMe((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
      } else {
        setScripts((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
      }
      if (patch.isPublic !== undefined || patch.isVault !== undefined) {
        refreshProgressionAfterAction();
      }
      return saved;
    }

    return nextScript;
  };

  const handleMergeCloudVersions = useCallback(
    (_scriptId: string, incoming: ScriptVersion[]) => {
      if (incoming.length === 0) return;
      setVersions((prev) => {
        const map = new Map(prev.map((v) => [v.id, v]));
        for (const v of incoming) {
          map.set(v.id, v);
        }
        return Array.from(map.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
    },
    []
  );

  const handleCloudScriptLoaded = useCallback(
    (remote: LuaScript) => {
      const isShared = Boolean(cloudUser && remote.ownerId && remote.ownerId !== cloudUser.id);
      if (isShared) {
        setSharedWithMe((prev) => prev.map((s) => (s.id === remote.id ? remote : s)));
      } else {
        setScripts((prev) => prev.map((s) => (s.id === remote.id ? remote : s)));
      }
    },
    [cloudUser]
  );

  const handleToggleFavorite = async (script: LuaScript) => {
    const isOwned = !cloudUser || !script.ownerId || script.ownerId === cloudUser.id;
    const currentFav = script.isFavorite || favoriteIds.has(script.id);
    const nextFav = !currentFav;

    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (nextFav) next.add(script.id);
      else next.delete(script.id);
      return next;
    });

    if (isOwned) {
      setScripts((prev) =>
        prev.map((s) => (s.id === script.id ? { ...s, isFavorite: nextFav } : s))
      );
    }

    if (cloudUser && isSupabaseConfigured) {
      try {
        await setCloudFavorite(cloudUser.id, script.id, nextFav, isOwned);
        refreshProgressionAfterAction();
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Could not update favorite in Supabase',
          'error'
        );
      }
    }
  };

  const duplicateScript = (scriptId: string) => {
    const source = scripts.find((s) => s.id === scriptId);
    if (!source) return;
    createScript({
      title: `${source.title} (Copy)`,
      description: source.description,
      gameName: source.gameName,
      category: source.category,
      tags: source.tags,
      isVault: source.isVault,
      isPublic: false,
      allowFork: false,
      isFavorite: false,
      code: source.code,
    });
  };

  const handleForkCloudScript = async (source: LuaScript, token?: string) => {
    if (cloudUser && isSupabaseConfigured) {
      try {
        const forked = token
          ? await forkScriptByTokenRpc(token, createId('fork'))
          : await forkSharedScriptRpc(source.id, createId('fork'));

        setScripts((prev) => [forked, ...prev]);
        setVersions((prev) => [
          {
            id: createId('ver'),
            scriptId: forked.id,
            userId: cloudUser.id,
            createdBy: cloudUser.id,
            versionNumber: 1,
            code: forked.code,
            note: `Forked from ${source.title}`,
            createdAt: forked.createdAt,
            lineCount: forked.code.split('\n').length,
          },
          ...prev,
        ]);
        setActiveScriptId(forked.id);
        setActivePage('editor');
        pushToast(`Forked "${source.title}" to your cloud workspace`, 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to fork script', 'error');
      }
      return;
    }

    createScript({
      title: `${source.title} (Fork)`,
      description: source.description,
      gameName: source.gameName,
      category: source.category,
      tags: source.tags,
      isVault: false,
      isPublic: false,
      allowFork: false,
      code: source.code,
    });
  };

  const confirmDeleteScript = async () => {
    if (!scriptPendingDelete) return;
    const target = scriptPendingDelete;
    setScriptPendingDelete(null);

    setScripts((prev) => {
      const remaining = prev.filter((s) => s.id !== target.id);
      if (activeScriptId === target.id) {
        setActiveScriptId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
    setVersions((prev) => prev.filter((v) => v.scriptId !== target.id));

    if (cloudUser && isSupabaseConfigured) {
      try {
        await deleteCloudScript(cloudUser.id, target.id);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Deleted locally, cloud delete failed',
          'error'
        );
        return;
      }
    }
    pushToast(`Deleted "${target.title}"`, 'info');
  };

  const handleCopyText = async (text: string, label = 'Copied to clipboard') => {
    const ok = await copyToClipboard(text);
    pushToast(ok ? label : 'Unable to copy to clipboard', ok ? 'success' : 'error');
  };

  const handleRestoreVersion = (version: ScriptVersion) => {
    const target = allAccessibleScripts.find((s) => s.id === version.scriptId);
    if (!target) return;

    if (target.code !== version.code) {
      createSnapshot(
        target.id,
        target.code,
        `Auto-backup before restoring v${version.versionNumber}`
      );
    }

    updateScript(
      target.id,
      { code: version.code },
      { saveSnapshot: true, snapshotNote: `Restored from v${version.versionNumber}` }
    ).catch((err) => {
      pushToast(
        err instanceof Error ? err.message : 'Restored locally; cloud save failed',
        'error'
      );
    });
    setActiveScriptId(target.id);
    setActivePage('editor');
  };

  const handleDeleteVersion = async (verId: string) => {
    setVersions((prev) => prev.filter((v) => v.id !== verId));
    if (cloudUser && isSupabaseConfigured) {
      try {
        await deleteCloudVersion(verId);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Deleted locally, cloud delete failed',
          'error'
        );
        return;
      }
    }
    pushToast('Snapshot deleted', 'info');
  };

  // Notifications handlers
  const handleMarkNotificationRead = async (id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      if (!cloudUser) saveLocalNotifications(next);
      return next;
    });
    if (cloudUser && isSupabaseConfigured) {
      try {
        await markNotificationRead(id, true);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to update notification', 'error');
      }
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, isRead: true }));
      if (!cloudUser) saveLocalNotifications(next);
      return next;
    });
    if (cloudUser && isSupabaseConfigured) {
      try {
        await markAllNotificationsRead(cloudUser.id);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to mark notifications read', 'error');
      }
    }
  };

  const handleDeleteNotification = async (id: string) => {
    setNotifications((prev) => {
      const next = prev.filter((n) => n.id !== id);
      if (!cloudUser) saveLocalNotifications(next);
      return next;
    });
    if (cloudUser && isSupabaseConfigured) {
      try {
        await deleteNotificationRow(id);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to delete notification', 'error');
      }
    }
  };

  // JSON Backup Import
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const backup = parseBackupJson(text);

      setScripts((prev) => {
        const map = new Map(prev.map((s) => [s.id, s]));
        for (const incoming of backup.scripts) {
          map.set(incoming.id, { ...incoming, ownerId: cloudUser?.id ?? incoming.ownerId ?? null });
        }
        return Array.from(map.values()).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      });

      setVersions((prev) => {
        const map = new Map(prev.map((v) => [v.id, v]));
        for (const v of backup.versions) {
          map.set(v.id, v);
        }
        return Array.from(map.values());
      });

      if (backup.settings) {
        setSettings((prev) => ({ ...prev, ...backup.settings }));
      }
      pushToast(`Imported ${backup.scripts.length} scripts from JSON backup`, 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to parse JSON backup',
        'error'
      );
    }
  };

  // Manual Cloud Sync
  const handleSyncNow = async () => {
    if (!cloudUser || !isSupabaseConfigured) return;
    await hydrateCloudWorkspace(cloudUser, false);
  };

  // Vault Passcode Controls
  const handleUnlockVault = async (pin: string) => {
    const ok = await verifyVaultPasscode(pin);
    if (ok) {
      setVaultUnlocked(true);
      pushToast('Private Vault unlocked', 'success');
    }
    return ok;
  };

  const handleSetPasscode = async (pin: string) => {
    await setVaultPasscode(pin);
    setHasVaultPasscode(true);
    setVaultUnlocked(true);
    pushToast('Vault passcode enabled', 'success');
  };

  const handleRemovePasscode = () => {
    clearVaultPasscode();
    setHasVaultPasscode(false);
    setVaultUnlocked(true);
    pushToast('Vault passcode removed', 'info');
  };

  const counts = {
    scripts: scripts.filter((s) => !s.isVault).length,
    favorites: allAccessibleScripts.filter(
      (s) => !s.isVault && (s.isFavorite || favoriteIds.has(s.id))
    ).length,
    vault: scripts.filter((s) => s.isVault).length,
    shared: scripts.filter((s) => s.isPublic && !s.isVault).length + sharedWithMe.length,
    history: versions.length,
    achievements: progression.unlockedAchievements.length,
  };

  return (
    <AudioWorkspaceProvider onToast={pushToast}>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportFile}
        className="hidden"
      />

      <GlobalAudioLayers activePage={activePage} onNavigate={setActivePage} />

      <Layout
        activePage={activePage}
        onNavigate={setActivePage}
        onOpenNewModal={() => {
          setNewModalDefaultVault(activePage === 'vault');
          setNewModalOpen(true);
        }}
        globalQuery={globalQuery}
        onGlobalQueryChange={setGlobalQuery}
        counts={counts}
        profile={profile}
        levelSummary={{ level: progression.level, title: progression.levelTitle }}
        cloudUserEmail={cloudUser?.email ?? null}
        notifications={notifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onDeleteNotification={handleDeleteNotification}
        toasts={toasts}
        onDismissToast={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      >
        {verificationBanner && (
          <div
            role="status"
            className={`mb-5 flex items-start justify-between gap-3 rounded-2xl border p-4 backdrop-blur-md ${
              verificationBanner.tone === 'success'
                ? 'border-emerald-500/35 bg-emerald-950/40 text-emerald-100'
                : 'border-red-500/35 bg-red-950/45 text-red-100'
            }`}
          >
            <div className="flex items-start gap-3">
              {verificationBanner.tone === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              )}
              <div className="text-sm">
                <p className="font-semibold">
                  {verificationBanner.tone === 'success'
                    ? verificationBanner.message
                    : 'Email Verification Failed'}
                </p>
                <p
                  className={`mt-0.5 text-xs ${
                    verificationBanner.tone === 'success'
                      ? 'text-emerald-200/85'
                      : 'text-red-200/85'
                  }`}
                >
                  {verificationBanner.tone === 'success'
                    ? 'Your VOIDHUB developer account is confirmed and connected to Supabase cloud sync.'
                    : verificationBanner.message}
                </p>
                {verificationBanner.tone === 'error' && activePage !== 'profile' && (
                  <button
                    type="button"
                    onClick={() => setActivePage('profile')}
                    className="mt-2 inline-flex items-center rounded-lg border border-red-400/35 bg-red-900/40 px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-red-900/60"
                  >
                    Go to Sign In / Resend Verification
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setVerificationBanner(null)}
              aria-label="Dismiss verification notice"
              className="rounded-lg p-1 text-current/70 hover:bg-white/10 hover:text-current"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {activePage === 'dashboard' && (
          <DashboardPage
            scripts={scripts}
            versions={versions}
            lastSync={lastSync}
            cloudUserEmail={cloudUser?.email ?? null}
            isSupabaseConfigured={isSupabaseConfigured}
            theme={settings.theme}
            onChangeTheme={(nextTheme) => {
              setSettings((prev) => ({ ...prev, theme: nextTheme }));
              if (cloudUser && isSupabaseConfigured) {
                saveUserProfile(cloudUser.id, {
                  displayName: profile.displayName,
                  bio: profile.bio,
                  preferredTheme: nextTheme,
                }).catch(() => {});
              }
            }}
            onNavigate={setActivePage}
            onOpenEditor={(id) => {
              setActiveScriptId(id);
              setActivePage('editor');
            }}
            onOpenNewModal={() => {
              setNewModalDefaultVault(false);
              setNewModalOpen(true);
            }}
            onCopyScript={(s) => handleCopyText(s.code, `Copied "${s.title}"`)}
            onDownloadScript={(s) => {
              downloadLuaFile(s);
              pushToast(`Downloaded ${s.title}.lua`, 'success');
            }}
            onExportBackup={() => {
              exportBackupJson(scripts, versions, settings, profile);
              pushToast('Exported VOIDHUB JSON backup', 'success');
            }}
            onTriggerImport={() => fileInputRef.current?.click()}
          />
        )}

        {(activePage === 'scripts' || activePage === 'favorites') && (
          <ScriptsLibraryPage
            mode={activePage}
            scripts={activePage === 'favorites' ? allAccessibleScripts : scripts}
            favoriteIds={favoriteIds}
            cloudUserId={cloudUser?.id ?? null}
            globalQuery={globalQuery}
            onGlobalQueryChange={setGlobalQuery}
            onOpenEditor={(id) => {
              setActiveScriptId(id);
              setActivePage('editor');
            }}
            onOpenNewModal={() => {
              setNewModalDefaultVault(false);
              setNewModalOpen(true);
            }}
            onCopyScript={(s) => handleCopyText(s.code, `Copied "${s.title}"`)}
            onDownloadScript={(s) => {
              downloadLuaFile(s);
              pushToast(`Downloaded ${s.title}.lua`, 'success');
            }}
            onToggleFavorite={handleToggleFavorite}
            onTogglePublic={(id) => {
              const target = scripts.find((s) => s.id === id);
              if (target) {
                updateScript(id, { isPublic: !target.isPublic }).catch((err) =>
                  pushToast(
                    err instanceof Error ? err.message : 'Updated locally; cloud save failed',
                    'error'
                  )
                );
                pushToast(
                  target.isPublic ? 'Script set to private' : 'Public share link enabled',
                  'info'
                );
              }
            }}
            onToggleVault={(id) => {
              const target = scripts.find((s) => s.id === id);
              if (target) {
                updateScript(id, { isVault: !target.isVault, isPublic: false, allowFork: false }).catch(
                  (err) =>
                    pushToast(
                      err instanceof Error ? err.message : 'Updated locally; cloud save failed',
                      'error'
                    )
                );
                pushToast(
                  target.isVault ? 'Moved out of Vault' : 'Moved to Private Vault',
                  'info'
                );
              }
            }}
            onDuplicateScript={duplicateScript}
            onRequestDelete={setScriptPendingDelete}
          />
        )}

        {activePage === 'editor' && (
          <EditorPage
            scripts={
              hasVaultPasscode && !vaultUnlocked
                ? editableScripts.filter((s) => !s.isVault)
                : editableScripts
            }
            versions={versions}
            activeScriptId={activeScriptId}
            cloudUserId={cloudUser?.id ?? null}
            settings={settings}
            onSelectScript={setActiveScriptId}
            onCreateScript={createScript}
            onUpdateScript={updateScript}
            onDuplicateScript={duplicateScript}
            onToggleFavorite={handleToggleFavorite}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onOpenNewModal={() => {
              setNewModalDefaultVault(false);
              setNewModalOpen(true);
            }}
            onCopyScript={(s) => handleCopyText(s.code, `Copied "${s.title}"`)}
            onDownloadScript={(s) => {
              downloadLuaFile(s);
              pushToast(`Downloaded ${s.title}.lua`, 'success');
            }}
            onRequestDelete={setScriptPendingDelete}
            onRestoreVersion={handleRestoreVersion}
            onMergeCloudVersions={handleMergeCloudVersions}
            onCloudScriptLoaded={handleCloudScriptLoaded}
            onToast={pushToast}
            onNavigate={setActivePage}
          />
        )}

        {activePage === 'vault' && (
          <VaultPage
            scripts={scripts}
            hasPasscode={hasVaultPasscode}
            isUnlocked={vaultUnlocked}
            onUnlock={handleUnlockVault}
            onLock={() => {
              setVaultUnlocked(false);
              pushToast('Private Vault locked', 'info');
            }}
            onSetPasscode={handleSetPasscode}
            onRemovePasscode={handleRemovePasscode}
            onOpenNewVaultScript={() => {
              setNewModalDefaultVault(true);
              setNewModalOpen(true);
            }}
            onOpenEditor={(id) => {
              setActiveScriptId(id);
              setActivePage('editor');
            }}
            onCopyScript={(s) => handleCopyText(s.code, `Copied "${s.title}"`)}
            onDownloadScript={(s) => {
              downloadLuaFile(s);
              pushToast(`Downloaded ${s.title}.lua`, 'success');
            }}
            onMoveOutOfVault={(id) => {
              updateScript(id, { isVault: false }).catch((err) =>
                pushToast(
                  err instanceof Error ? err.message : 'Updated locally; cloud save failed',
                  'error'
                )
              );
              pushToast('Moved script back to My Scripts', 'info');
            }}
            onRequestDelete={setScriptPendingDelete}
          />
        )}

        {activePage === 'shared' && (
          <SharedPage
            scripts={scripts}
            sharedWithMe={sharedWithMe}
            ownerShares={ownerShares}
            favoriteIds={favoriteIds}
            cloudUserId={cloudUser?.id ?? null}
            cloudUserEmail={cloudUser?.email ?? null}
            authorDisplayName={profile.displayName}
            onTogglePublic={(id) => {
              const target = scripts.find((s) => s.id === id);
              if (target) {
                updateScript(id, { isPublic: !target.isPublic }).catch((err) =>
                  pushToast(
                    err instanceof Error ? err.message : 'Updated locally; cloud save failed',
                    'error'
                  )
                );
                pushToast(
                  target.isPublic ? 'Public link revoked' : 'Public share link activated',
                  'info'
                );
              }
            }}
            onToggleAllowFork={(id) => {
              const target = scripts.find((s) => s.id === id);
              if (target) {
                updateScript(id, { allowFork: !target.allowFork }).catch((err) =>
                  pushToast(
                    err instanceof Error ? err.message : 'Updated locally; cloud save failed',
                    'error'
                  )
                );
                pushToast(
                  target.allowFork ? 'Community forking disabled' : 'Community forking enabled',
                  'info'
                );
              }
            }}
            onToggleFavorite={handleToggleFavorite}
            onOpenEditor={(id) => {
              setActiveScriptId(id);
              setActivePage('editor');
            }}
            onCopyText={handleCopyText}
            onDownloadScript={(s) => {
              downloadLuaFile(s);
              pushToast(`Downloaded ${s.title}.lua`, 'success');
            }}
            onForkCloudScript={(s) => handleForkCloudScript(s)}
            onSharesChanged={refreshOwnerShares}
            onToast={pushToast}
          />
        )}

        {activePage === 'history' && (
          <HistoryPage
            scripts={
              hasVaultPasscode && !vaultUnlocked
                ? allAccessibleScripts.filter((s) => !s.isVault)
                : allAccessibleScripts
            }
            versions={versions}
            selectedScriptId={activeScriptId}
            cloudUserId={cloudUser?.id ?? null}
            onSelectScript={setActiveScriptId}
            onCreateSnapshot={(scriptId, note) => {
              const target = allAccessibleScripts.find((s) => s.id === scriptId);
              if (!target) return;
              createSnapshot(scriptId, target.code, note);
              pushToast('Version snapshot created', 'success');
            }}
            onRestoreVersion={handleRestoreVersion}
            onDeleteVersion={handleDeleteVersion}
            onCopyCode={handleCopyText}
          />
        )}

        {activePage === 'achievements' && (
          <AchievementsPage
            progression={progression}
            loading={progressionLoading}
            error={progressionError}
            migrationPending={migrationPending}
            cloudUserId={cloudUser?.id ?? null}
            onSyncProgression={async () => {
              if (cloudUser && isSupabaseConfigured) {
                await refreshCloudProgression(cloudUser.id, { claimDaily: true, sync: true });
                pushToast('Progression synchronized', 'success');
              } else {
                const localRes = evaluateLocalProgression(profile, scripts, { claimDailyStreak: true });
                setProgression(localRes.progression);
                pushToast('Local progression checked', 'success');
              }
            }}
            onToggleShowcase={handleToggleShowcase}
            onRefreshProgression={async () => {
              if (cloudUser && isSupabaseConfigured) {
                await refreshCloudProgression(cloudUser.id, { sync: true });
              }
            }}
            onToast={pushToast}
          />
        )}

        {activePage === 'music' && <MusicPage onNavigate={setActivePage} />}

        {activePage === 'chill' && <ChillModePage onNavigate={setActivePage} />}

        {activePage === 'studio3d' && <Studio3DPage onToast={pushToast} />}

        {activePage === 'run' && (
          <VoidHubRunPage cloudUserId={cloudUser?.id ?? null} onToast={pushToast} />
        )}

        {activePage === 'profile' && (
          <ProfilePage
            profile={profile}
            preferredTheme={settings.theme}
            onUpdateProfile={setProfile}
            onProfileSynced={refreshProgressionAfterAction}
            progression={progression}
            onToggleShowcase={handleToggleShowcase}
            onNavigate={setActivePage}
            cloudUser={cloudUser}
            scripts={scripts}
            notifications={notifications}
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onDeleteNotification={handleDeleteNotification}
            lastSync={lastSync}
            syncing={syncing}
            cloudError={cloudError}
            onSyncNow={handleSyncNow}
            onToast={pushToast}
          />
        )}

        {activePage === 'settings' && (
          <SettingsPage
            settings={settings}
            scriptCount={scripts.length}
            versionCount={versions.length}
            onUpdateSettings={(patch) => {
              setSettings((prev) => {
                const next = { ...prev, ...patch };
                if (patch.theme && cloudUser && isSupabaseConfigured) {
                  saveUserProfile(cloudUser.id, {
                    displayName: profile.displayName,
                    username: profile.handle,
                    bio: profile.bio,
                    preferredTheme: patch.theme,
                  }).catch(() => {});
                }
                return next;
              });
            }}
            onExportBackup={() => {
              exportBackupJson(scripts, versions, settings, profile);
              pushToast('Exported VOIDHUB JSON backup', 'success');
            }}
            onTriggerImport={() => fileInputRef.current?.click()}
            onResetStarters={() => {
              const starter = getStarterScripts();
              setScripts((prev) => {
                const existingIds = new Set(prev.map((s) => s.id));
                const additions = starter.scripts.filter((s) => !existingIds.has(s.id));
                return [...additions, ...prev];
              });
              setVersions((prev) => {
                const existingIds = new Set(prev.map((v) => v.id));
                const additions = starter.versions.filter((v) => !existingIds.has(v.id));
                return [...additions, ...prev];
              });
              pushToast('Starter Lua scripts restored', 'success');
            }}
            onRequestClearAll={() => setConfirmClearWorkspace(true)}
            onClearAiHistory={() => {
              clearAiConversationsFromLocal();
              pushToast('AI conversation history cleared', 'info');
            }}
            onCopyText={handleCopyText}
          />
        )}
      </Layout>

      {/* Modals */}
      <NewScriptModal
        open={newModalOpen}
        defaultVault={newModalDefaultVault}
        onClose={() => setNewModalOpen(false)}
        onCreate={(input) => createScript(input)}
      />

      <ConfirmModal
        open={Boolean(scriptPendingDelete)}
        title="Delete Lua Script?"
        description={
          scriptPendingDelete
            ? `Permanently delete "${scriptPendingDelete.title}" and all of its version history snapshots?`
            : ''
        }
        confirmLabel="Delete Script"
        destructive
        onCancel={() => setScriptPendingDelete(null)}
        onConfirm={confirmDeleteScript}
      />

      <ConfirmModal
        open={confirmClearWorkspace}
        title="Clear Local Workspace?"
        description="This removes all scripts and version history stored in this browser's LocalStorage. Export a JSON backup first if you want to keep a copy."
        confirmLabel="Clear Workspace"
        destructive
        onCancel={() => setConfirmClearWorkspace(false)}
        onConfirm={() => {
          setScripts([]);
          setVersions([]);
          setActiveScriptId(null);
          setConfirmClearWorkspace(false);
          pushToast('Local workspace cleared', 'info');
        }}
      />

      {/* Shared Link Viewer Modal */}
      {sharedViewer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel flex max-h-[90dvh] w-full max-w-3xl flex-col rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--vh-border)] pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--vh-text)]">
                  {sharedViewer.title}
                </h2>
                <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
                  Shared by {sharedViewer.authorName || 'VOIDHUB Author'} · {sharedViewer.category} · {sharedViewer.gameName}
                </p>
                {sharedViewer.description && (
                  <p className="mt-2 text-sm text-[var(--vh-text-muted)]">
                    {sharedViewer.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={dismissSharedViewer}
                aria-label="Close shared script viewer"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="my-4 flex-1 overflow-y-auto">
              <LuaCodePreview code={sharedViewer.code} fontSize={13} />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--vh-border)] pt-4">
              <button
                type="button"
                onClick={() => handleCopyText(sharedViewer.code, 'Shared Lua code copied')}
                className="flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--vh-border)] px-4 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
              >
                <Copy className="h-4 w-4" />
                Copy Code
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadLuaFile({ title: sharedViewer.title, code: sharedViewer.code })
                }
                className="flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--vh-border)] px-4 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
              >
                <Download className="h-4 w-4" />
                Download .lua
              </button>
              {sharedViewer.allowFork ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (cloudUser && isSupabaseConfigured && sharedViewer.id) {
                      await handleForkCloudScript(
                        {
                          id: sharedViewer.id,
                          title: sharedViewer.title,
                          description: sharedViewer.description,
                          gameName: sharedViewer.gameName,
                          category: sharedViewer.category,
                          tags: ['shared'],
                          code: sharedViewer.code,
                          isFavorite: false,
                          isVault: false,
                          isPublic: true,
                          allowFork: sharedViewer.allowFork,
                          shareSlug: '',
                          createdAt: new Date().toISOString(),
                          updatedAt: new Date().toISOString(),
                        },
                        sharedViewer.shareToken
                      );
                    } else {
                      createScript({
                        title: `${sharedViewer.title} (Fork)`,
                        description: sharedViewer.description,
                        gameName: sharedViewer.gameName,
                        category: sharedViewer.category,
                        tags: ['shared'],
                        isVault: false,
                        code: sharedViewer.code,
                      });
                    }
                    dismissSharedViewer();
                  }}
                  className="accent-glow-btn flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <ExternalLink className="h-4 w-4" />
                  Fork to My Scripts
                </button>
              ) : (
                <span className="rounded-xl border border-[var(--vh-border)] px-4 py-2 text-xs text-[var(--vh-text-muted)]">
                  Read-Only Share
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </AudioWorkspaceProvider>
  );
}
