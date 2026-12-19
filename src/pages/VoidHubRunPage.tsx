import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Gem,
  Loader2,
  Magnet,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_CHARACTER_ID,
  type RunAnimRole,
  type RunCustomCharacterMeta,
  type RunGraphicsQuality,
  type RunHudSnapshot,
  type RunProgress,
  type RunScreenMode,
  type RunSettings,
  type RunSummary,
} from '../lib/runTypes';
import {
  deleteCustomRunCharacter,
  loadCustomCharacterMetas,
  loadRunSettings,
  saveCustomRunCharacter,
  saveRunProgressRaw,
  saveRunSettings,
  updateCustomCharacterMeta,
} from '../lib/runStorage';
import {
  RUN_ACHIEVEMENTS,
  RUN_COSMETICS_CATALOG,
  applyRunResultToProgress,
  claimMissionReward,
  claimRunAchievement,
  equipCosmetic,
  getAchievementMetricValue,
  loadRunProgress,
  pushRunProgressToCloud,
  syncRunProgressFromCloud,
  unlockCosmetic,
} from '../lib/runProgression';
import { runAudio } from '../lib/runAudio';
import { formatBytes } from '../utils/storage';
import type { VoidHubRunHandle } from '../components/VoidHubRunViewport';

const LazyRunViewport = React.lazy(() => import('../components/VoidHubRunViewport'));
const LazyCharacterPreview = React.lazy(() => import('../components/RunCharacterPreview'));

type OverlayTab = 'none' | 'characters' | 'armory' | 'missions' | 'settings';

interface VoidHubRunPageProps {
  cloudUserId?: string | null;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

const EMPTY_HUD: RunHudSnapshot = {
  score: 0,
  distance: 0,
  coins: 0,
  gems: 0,
  relics: 0,
  speed: 16.5,
  multiplier: 1,
  hasShield: false,
  activePowerUps: { magnet: 0, shield: 0, boost: 0, multiplier: 0 },
  biomeName: 'Whispering Mana Forest',
};

export const VoidHubRunPage: React.FC<VoidHubRunPageProps> = ({
  cloudUserId = null,
  onToast,
}) => {
  const viewportRef = useRef<VoidHubRunHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<RunScreenMode>('menu');
  const [activeTab, setActiveTab] = useState<OverlayTab>('none');
  const [settings, setSettings] = useState<RunSettings>(() => loadRunSettings());
  const [progress, setProgress] = useState<RunProgress>(() => loadRunProgress());
  const progressRef = useRef<RunProgress>(progress);
  progressRef.current = progress;
  const [customChars, setCustomChars] = useState<RunCustomCharacterMeta[]>(() =>
    loadCustomCharacterMetas()
  );
  const [hud, setHud] = useState<RunHudSnapshot>(EMPTY_HUD);
  const [lastSummary, setLastSummary] = useState<RunSummary | null>(null);
  const [loadStatus, setLoadStatus] = useState<{ loading: boolean; error: string | null }>({
    loading: false,
    error: null,
  });

  // Character upload/preview state
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewCharId, setPreviewCharId] = useState<string>(progress.selectedCharacterId);
  const [previewClip, setPreviewClip] = useState<string | null>(null);
  const [previewStats, setPreviewStats] = useState<{ height: number; tris: number } | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);

  const selectedCustomMeta = useMemo(
    () => customChars.find((c) => c.id === progress.selectedCharacterId) || null,
    [customChars, progress.selectedCharacterId]
  );

  const previewCustomMeta = useMemo(
    () => customChars.find((c) => c.id === previewCharId) || null,
    [customChars, previewCharId]
  );

  // Stop audio when navigating away from the game page
  useEffect(() => {
    return () => {
      runAudio.stopMusic();
    };
  }, []);

  // Optional Supabase cloud sync when authenticated
  useEffect(() => {
    if (!cloudUserId) {
      setCloudSynced(false);
      return;
    }
    let cancelled = false;
    void syncRunProgressFromCloud(cloudUserId, progress).then(({ progress: merged, synced }) => {
      if (cancelled) return;
      if (synced) {
        setProgress(merged);
        setCloudSynced(true);
      }
    });
    return () => {
      cancelled = true;
    };
    // Sync once when cloudUserId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudUserId]);

  const updateSettings = useCallback((patch: Partial<RunSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveRunSettings(next);
      return next;
    });
  }, []);

  const persistProgress = useCallback(
    (next: RunProgress) => {
      setProgress(next);
      saveRunProgressRaw(next);
      if (cloudUserId && cloudSynced) {
        void pushRunProgressToCloud(cloudUserId, next);
      }
    },
    [cloudUserId, cloudSynced]
  );

  const handlePlay = useCallback(() => {
    runAudio.unlock();
    setActiveTab('none');
    setLastSummary(null);
    setMode('playing');
  }, []);

  const handlePauseToggle = useCallback(() => {
    setMode((prev) => {
      if (prev === 'playing') return 'paused';
      if (prev === 'paused') return 'playing';
      return prev;
    });
  }, []);

  const handleRestart = useCallback(() => {
    runAudio.unlock();
    setActiveTab('none');
    setLastSummary(null);
    viewportRef.current?.restart();
    setMode('playing');
  }, []);

  const handleBackToMenu = useCallback(() => {
    setMode('menu');
    setActiveTab('none');
    runAudio.stopMusic();
  }, []);

  const handleGameOver = useCallback(
    (summary: RunSummary) => {
      const { next, newlyCompletedMissionIds } = applyRunResultToProgress(
        progressRef.current,
        summary
      );
      progressRef.current = next;
      setProgress(next);
      setLastSummary(summary);
      setMode('gameover');
      if (cloudUserId && cloudSynced) {
        void pushRunProgressToCloud(cloudUserId, next);
      }
      if (newlyCompletedMissionIds.length > 0) {
        onToast(
          `${newlyCompletedMissionIds.length} daily mission${newlyCompletedMissionIds.length > 1 ? 's' : ''} ready to claim!`,
          'success'
        );
      } else if (summary.isNewBest) {
        onToast(`New personal best: ${summary.score.toLocaleString()}!`, 'success');
      }
    },
    [cloudSynced, cloudUserId, onToast]
  );

  const handleCharacterUpload = async (file: File | null | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const { meta } = await saveCustomRunCharacter(file);
      const updatedList = loadCustomCharacterMetas();
      setCustomChars(updatedList);
      setPreviewCharId(meta.id);
      setPreviewClip(null);
      setPreviewStats(null);
      const nextProg: RunProgress = {
        ...progress,
        selectedCharacterId: meta.id,
        updatedAt: new Date().toISOString(),
      };
      persistProgress(nextProg);
      onToast(`Imported "${meta.name}" for VOIDHUB RUN`, 'success');
      if (meta.externalAssetWarning) {
        onToast(meta.externalAssetWarning, 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to import 3D character.';
      setUploadError(msg);
      onToast(msg, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSelectCharacter = (id: string) => {
    setPreviewCharId(id);
    setPreviewClip(null);
    setPreviewStats(null);
    persistProgress({
      ...progress,
      selectedCharacterId: id,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteCharacter = async (id: string) => {
    await deleteCustomRunCharacter(id);
    const updated = loadCustomCharacterMetas();
    setCustomChars(updated);
    if (progress.selectedCharacterId === id) {
      persistProgress({
        ...progress,
        selectedCharacterId: DEFAULT_CHARACTER_ID,
        updatedAt: new Date().toISOString(),
      });
    }
    if (previewCharId === id) {
      setPreviewCharId(DEFAULT_CHARACTER_ID);
      setPreviewClip(null);
      setPreviewStats(null);
    }
    onToast('Removed custom character', 'info');
  };

  const handleAnimRoleChange = (charId: string, role: RunAnimRole, clipName: string) => {
    const target = customChars.find((c) => c.id === charId);
    if (!target) return;
    const nextMap = { ...target.animMap };
    if (clipName) nextMap[role] = clipName;
    else delete nextMap[role];
    const updated = updateCustomCharacterMeta(charId, { animMap: nextMap });
    setCustomChars(updated);
  };

  const handleCosmeticAction = (cosmeticId: string) => {
    const unlocked = progress.unlockedCosmeticIds.includes(cosmeticId);
    if (unlocked) {
      persistProgress(equipCosmetic(progress, cosmeticId));
    } else {
      const res = unlockCosmetic(progress, cosmeticId);
      if (!res.ok) {
        onToast(res.error, 'error');
      } else {
        persistProgress(res.next);
        onToast('Cosmetic unlocked and equipped!', 'success');
      }
    }
  };

  const claimableMissionsCount = useMemo(
    () => progress.missions.filter((m) => !m.claimed && m.progress >= m.target).length,
    [progress.missions]
  );

  const claimableAchievementsCount = useMemo(
    () =>
      RUN_ACHIEVEMENTS.filter(
        (a) =>
          !progress.claimedAchievementIds.includes(a.id) &&
          getAchievementMetricValue(progress, a.metric, customChars.length) >= a.target
      ).length,
    [progress, customChars.length]
  );

  const showTouchButtons =
    mode === 'playing' && (settings.controlMode === 'buttons' || settings.controlMode === 'both');

  return (
    <div className="relative h-[calc(100dvh-7.5rem)] min-h-[540px] w-full overflow-hidden rounded-2xl border border-[var(--vh-border)] bg-[#090617] shadow-2xl md:h-[calc(100dvh-5.5rem)]">
      {/* Live 3D Fantasy Kingdom Canvas */}
      <Suspense
        fallback={
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#090617] text-purple-200">
            <Loader2 className="h-7 w-7 animate-spin text-purple-400" />
            <span className="text-sm font-medium">Entering the Fantasy Kingdom…</span>
          </div>
        }
      >
        <LazyRunViewport
          ref={viewportRef}
          mode={mode}
          settings={settings}
          selectedCharacterId={progress.selectedCharacterId}
          customCharacterMeta={selectedCustomMeta}
          equippedCosmetics={progress.equippedCosmetics}
          previousBestScore={progress.bestScore}
          onHudUpdate={setHud}
          onGameOver={handleGameOver}
          onPauseRequest={handlePauseToggle}
          onLoadStatus={setLoadStatus}
        />
      </Suspense>

      {/* Non-blocking custom character loading badge */}
      {loadStatus.loading && (
        <div className="pointer-events-none absolute left-1/2 top-4 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-purple-500/40 bg-[#0d081c]/95 px-3.5 py-1.5 text-xs font-medium text-purple-100">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-400" />
          Loading custom character…
        </div>
      )}

      {/* ---------------- ACTIVE GAMEPLAY HUD ---------------- */}
      {mode === 'playing' && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:p-4">
            {/* Left score & distance cluster */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 rounded-xl border border-purple-400/25 bg-[#0a0714]/90 px-3 py-1.5">
                <span className="font-mono text-lg font-bold tabular-nums text-white sm:text-xl">
                  {hud.score.toLocaleString()}
                </span>
                {hud.multiplier > 1 && (
                  <span className="rounded-md bg-amber-500/25 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                    {hud.multiplier}×
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-medium text-purple-100/90">
                <span className="rounded-lg border border-white/10 bg-[#0a0714]/88 px-2 py-0.5 font-mono tabular-nums">
                  {hud.distance}m
                </span>
                <span className="hidden rounded-lg border border-white/10 bg-[#0a0714]/88 px-2 py-0.5 text-purple-200/80 sm:inline">
                  {hud.biomeName}
                </span>
              </div>
            </div>

            {/* Right currency & pause cluster */}
            <div className="pointer-events-auto flex items-center gap-2">
              <div className="flex items-center gap-3 rounded-xl border border-purple-400/25 bg-[#0a0714]/90 px-3 py-1.5 text-xs font-semibold tabular-nums">
                <span className="flex items-center gap-1 text-amber-300">
                  <Coins className="h-3.5 w-3.5" />
                  {hud.coins}
                </span>
                <span className="flex items-center gap-1 text-cyan-300">
                  <Gem className="h-3.5 w-3.5" />
                  {hud.gems}
                </span>
              </div>
              <button
                type="button"
                onClick={handlePauseToggle}
                aria-label="Pause game"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-400/30 bg-[#0a0714]/90 text-white active:scale-95"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Active power-up timers */}
          <div className="pointer-events-none absolute left-3 top-[5.4rem] z-20 flex flex-col gap-1.5 sm:left-4">
            {hud.hasShield && (
              <div className="flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-[#0a1426]/92 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                <Shield className="h-3.5 w-3.5 text-cyan-300" />
                Shield Active
              </div>
            )}
            {hud.activePowerUps.magnet > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-purple-400/40 bg-[#140a26]/92 px-2.5 py-1 text-[11px] font-semibold text-purple-200">
                <Magnet className="h-3.5 w-3.5 text-purple-300" />
                Magnet {hud.activePowerUps.magnet.toFixed(1)}s
              </div>
            )}
            {hud.activePowerUps.boost > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-[#1d1305]/92 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                <Zap className="h-3.5 w-3.5 text-amber-300" />
                Boost {hud.activePowerUps.boost.toFixed(1)}s
              </div>
            )}
            {hud.activePowerUps.multiplier > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-[#081c18]/92 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                2× Score {hud.activePowerUps.multiplier.toFixed(1)}s
              </div>
            )}
          </div>

          {/* Optional Mobile On-Screen Directional Buttons (>= 48px touch targets) */}
          {showTouchButtons && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex items-end justify-between px-3 sm:bottom-4 sm:px-5">
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    viewportRef.current?.moveLeft();
                  }}
                  aria-label="Move left"
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-400/30 bg-[#0a0714]/82 text-white active:bg-purple-600/60"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    viewportRef.current?.moveRight();
                  }}
                  aria-label="Move right"
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-400/30 bg-[#0a0714]/82 text-white active:bg-purple-600/60"
                >
                  <ArrowRight className="h-5 w-5" />
                </button>
              </div>
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    viewportRef.current?.slide();
                  }}
                  aria-label="Slide"
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-400/30 bg-[#0a0714]/82 text-white active:bg-purple-600/60"
                >
                  <ArrowDown className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    viewportRef.current?.jump();
                  }}
                  aria-label="Jump"
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-400/40 bg-purple-600/75 text-white active:bg-purple-500"
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ---------------- MAIN MENU OVERLAY ---------------- */}
      {mode === 'menu' && activeTab === 'none' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
          {/* Top Stats Strip */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-purple-400/25 bg-[#0a0714]/90 px-3 py-1.5 text-xs font-semibold">
              <Trophy className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-purple-200/80">Best</span>
              <span className="font-mono tabular-nums text-white">
                {progress.bestScore.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-3 rounded-xl border border-purple-400/25 bg-[#0a0714]/90 px-3 py-1.5 text-xs font-semibold tabular-nums">
                <span className="flex items-center gap-1 text-amber-300">
                  <Coins className="h-3.5 w-3.5" />
                  {progress.coinsBalance}
                </span>
                <span className="flex items-center gap-1 text-cyan-300">
                  <Gem className="h-3.5 w-3.5" />
                  {progress.gemsBalance}
                </span>
              </div>
              <button
                type="button"
                onClick={() => updateSettings({ musicEnabled: !settings.musicEnabled })}
                aria-label="Toggle music"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-400/25 bg-[#0a0714]/90 text-purple-100 hover:border-purple-400/60"
              >
                {settings.musicEnabled ? (
                  <Volume2 className="h-4 w-4 text-purple-300" />
                ) : (
                  <VolumeX className="h-4 w-4 text-slate-400" />
                )}
              </button>
            </div>
          </div>

          {/* Center Title & Play CTA */}
          <div className="flex flex-col items-center text-center">
            <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-purple-400/35 bg-[#120b24]/92 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-purple-200">
              <Gamepad2 className="h-3.5 w-3.5 text-purple-400" />
              Fantasy Endless Runner
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_4px_18px_rgba(124,58,237,0.65)] sm:text-5xl">
              VOIDHUB <span className="text-purple-400">RUN</span>
            </h1>
            <p className="mt-1.5 max-w-md text-xs text-purple-100/85 sm:text-sm">
              Sprint through glowing forests, starfall bridges, and ancient citadels — play as the
              Void Knight or upload your own 3D character.
            </p>
            <button
              type="button"
              onClick={handlePlay}
              className="pointer-events-auto accent-glow-btn mt-5 flex h-12 items-center gap-2.5 rounded-2xl px-8 text-sm font-bold tracking-wide text-white active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              PLAY RUN
            </button>
            <div className="mt-2.5 text-[11px] font-medium text-purple-200/75">
              Active Hero:{' '}
              <span className="text-white">
                {selectedCustomMeta ? selectedCustomMeta.name : 'Void Knight'}
              </span>
            </div>
          </div>

          {/* Bottom Menu Action Bar */}
          <div className="pointer-events-auto mx-auto grid w-full max-w-xl grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                setPreviewCharId(progress.selectedCharacterId);
                setActiveTab('characters');
              }}
              className="flex flex-col items-center gap-1 rounded-xl border border-purple-400/25 bg-[#0a0714]/92 px-2 py-2.5 text-[11px] font-semibold text-purple-100 hover:border-purple-400/60"
            >
              <UserCheck className="h-4 w-4 text-purple-400" />
              Hero
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('armory')}
              className="flex flex-col items-center gap-1 rounded-xl border border-purple-400/25 bg-[#0a0714]/92 px-2 py-2.5 text-[11px] font-semibold text-purple-100 hover:border-purple-400/60"
            >
              <Crown className="h-4 w-4 text-amber-300" />
              Armory
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('missions')}
              className="relative flex flex-col items-center gap-1 rounded-xl border border-purple-400/25 bg-[#0a0714]/92 px-2 py-2.5 text-[11px] font-semibold text-purple-100 hover:border-purple-400/60"
            >
              <Flame className="h-4 w-4 text-emerald-400" />
              Missions
              {claimableMissionsCount + claimableAchievementsCount > 0 && (
                <span className="absolute right-2 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-black">
                  {claimableMissionsCount + claimableAchievementsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="flex flex-col items-center gap-1 rounded-xl border border-purple-400/25 bg-[#0a0714]/92 px-2 py-2.5 text-[11px] font-semibold text-purple-100 hover:border-purple-400/60"
            >
              <Settings className="h-4 w-4 text-cyan-300" />
              Settings
            </button>
          </div>
        </div>
      )}

      {/* ---------------- PAUSE MENU ---------------- */}
      {mode === 'paused' && activeTab === 'none' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070510]/82 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-purple-400/35 bg-[#100a20] p-5 text-center shadow-2xl">
            <h2 className="text-xl font-bold text-white">Paused</h2>
            <p className="mt-1 font-mono text-xs text-purple-200/80">
              {hud.score.toLocaleString()} pts • {hud.distance}m
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handlePauseToggle}
                className="accent-glow-btn flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold text-white"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-purple-400/30 bg-white/5 text-sm font-semibold text-white hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" />
                Restart Run
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-purple-400/20 bg-white/5 text-sm font-semibold text-purple-100 hover:bg-white/10"
              >
                <Settings className="h-4 w-4" />
                Settings
              </button>
              <button
                type="button"
                onClick={handleBackToMenu}
                className="h-10 rounded-xl text-xs font-semibold text-purple-300 hover:text-white"
              >
                Return to Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- GAME OVER ---------------- */}
      {mode === 'gameover' && lastSummary && activeTab === 'none' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#070510]/86 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-purple-400/40 bg-[#100a20] p-5 text-center shadow-2xl">
            {lastSummary.isNewBest && (
              <div className="mb-2 inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Trophy className="h-3.5 w-3.5" />
                New Best Score!
              </div>
            )}
            <h2 className="text-2xl font-extrabold text-white">Run Complete</h2>
            <div className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-purple-300">
              {lastSummary.score.toLocaleString()}
            </div>
            <p className="mt-0.5 text-xs text-purple-200/75">
              Best: {progress.bestScore.toLocaleString()} • {lastSummary.distance}m traveled
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-[#080512] p-3 text-xs">
              <div>
                <div className="flex items-center justify-center gap-1 text-amber-300">
                  <Coins className="h-3.5 w-3.5" />
                  <span className="font-mono font-bold">+{lastSummary.coins}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">Coins</div>
              </div>
              <div>
                <div className="flex items-center justify-center gap-1 text-cyan-300">
                  <Gem className="h-3.5 w-3.5" />
                  <span className="font-mono font-bold">+{lastSummary.gems}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">Gems</div>
              </div>
              <div>
                <div className="flex items-center justify-center gap-1 text-purple-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="font-mono font-bold">+{lastSummary.relics}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">Relics</div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRestart}
                className="accent-glow-btn flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold text-white"
              >
                <RotateCcw className="h-4 w-4" />
                Play Again
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('missions')}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-purple-400/25 bg-white/5 text-xs font-semibold text-purple-100 hover:bg-white/10"
                >
                  <Flame className="h-3.5 w-3.5 text-emerald-400" />
                  Missions
                </button>
                <button
                  type="button"
                  onClick={handleBackToMenu}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-purple-400/25 bg-white/5 text-xs font-semibold text-purple-100 hover:bg-white/10"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODAL PANELS (Characters / Armory / Missions / Settings) ---------------- */}
      {activeTab !== 'none' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#060410]/88 p-2.5 sm:p-5">
          <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-purple-400/35 bg-[#0e091b] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                {activeTab === 'characters' && (
                  <>
                    <UserCheck className="h-4 w-4 text-purple-400" /> Character Select & 3D Upload
                  </>
                )}
                {activeTab === 'armory' && (
                  <>
                    <Crown className="h-4 w-4 text-amber-300" /> Royal Armory & Cosmetics
                  </>
                )}
                {activeTab === 'missions' && (
                  <>
                    <Trophy className="h-4 w-4 text-emerald-400" /> Daily Missions & Achievements
                  </>
                )}
                {activeTab === 'settings' && (
                  <>
                    <Settings className="h-4 w-4 text-cyan-300" /> Game Settings
                  </>
                )}
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('none')}
                aria-label="Close panel"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-purple-200 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {/* ---------- CHARACTERS & CUSTOM UPLOAD ---------- */}
              {activeTab === 'characters' && (
                <div className="grid gap-4 md:grid-cols-[1.05fr_1fr]">
                  <div className="flex flex-col gap-3">
                    <Suspense
                      fallback={
                        <div className="flex h-64 items-center justify-center rounded-2xl border border-white/10 bg-[#080512] text-xs text-purple-200">
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading 3D preview…
                        </div>
                      }
                    >
                      <LazyCharacterPreview
                        characterId={previewCharId}
                        activeClipName={previewClip}
                        equippedCosmetics={progress.equippedCosmetics}
                        onCharacterLoaded={(info) => {
                          setPreviewStats({ height: info.measuredHeight, tris: info.triangleCount });
                          if (previewCustomMeta && previewCustomMeta.animationNames.length === 0) {
                            const updated = updateCustomCharacterMeta(previewCustomMeta.id, {
                              animationNames: info.animationNames,
                              animMap: info.animMap,
                            });
                            setCustomChars(updated);
                          }
                        }}
                        className="h-64 w-full sm:h-72"
                      />
                    </Suspense>

                    {/* Animation Preview & Mapping Controls for Custom Character */}
                    {previewCustomMeta && (
                      <div className="rounded-xl border border-white/10 bg-[#090614] p-3 text-xs">
                        <div className="flex items-center justify-between text-purple-200">
                          <span className="font-semibold">Detected Animations</span>
                          {previewStats && (
                            <span className="font-mono text-[10px] text-slate-400">
                              {previewStats.height.toFixed(2)}m • {previewStats.tris.toLocaleString()} tris
                            </span>
                          )}
                        </div>
                        {previewCustomMeta.animationNames.length === 0 ? (
                          <p className="mt-1.5 text-[11px] text-slate-400">
                            No embedded animation clips found. Procedural running bounce, jump lean,
                            and slide tilt will automatically animate this character.
                          </p>
                        ) : (
                          <>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {previewCustomMeta.animationNames.map((name) => (
                                <button
                                  key={name}
                                  type="button"
                                  onClick={() => setPreviewClip(name)}
                                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                                    previewClip === name
                                      ? 'border-purple-400 bg-purple-600/35 text-white'
                                      : 'border-white/10 bg-white/5 text-purple-200 hover:border-purple-400/40'
                                  }`}
                                >
                                  {name}
                                </button>
                              ))}
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              {(['run', 'jump', 'slide', 'idle'] as RunAnimRole[]).map((role) => (
                                <label key={role} className="flex flex-col gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                                  {role} clip
                                  <select
                                    value={previewCustomMeta.animMap[role] || ''}
                                    onChange={(e) =>
                                      handleAnimRoleChange(previewCustomMeta.id, role, e.target.value)
                                    }
                                    className="rounded-lg border border-white/15 bg-[#120c24] px-2 py-1 text-[11px] font-medium normal-case text-white"
                                  >
                                    <option value="">Procedural fallback</option>
                                    {previewCustomMeta.animationNames.map((n) => (
                                      <option key={n} value={n}>
                                        {n}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Upload & Character Roster */}
                  <div className="flex flex-col gap-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".glb,.gltf"
                      className="hidden"
                      onChange={(e) => void handleCharacterUpload(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="accent-glow-btn flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white disabled:opacity-60"
                    >
                      {uploading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      {uploading ? 'Validating 3D Model…' : 'Upload Custom Character (.GLB / .GLTF)'}
                    </button>
                    <p className="text-[11px] text-slate-400">
                      Models are stored privately in your browser (IndexedDB), auto-scaled to runner
                      height, and keep their embedded textures & materials.
                    </p>
                    {uploadError && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                        {uploadError}
                      </div>
                    )}
                    {loadStatus.error && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
                        {loadStatus.error}
                      </div>
                    )}

                    <div className="flex flex-col gap-2">
                      {/* Built-in Void Knight */}
                      <div
                        onClick={() => handleSelectCharacter(DEFAULT_CHARACTER_ID)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && handleSelectCharacter(DEFAULT_CHARACTER_ID)}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 ${
                          progress.selectedCharacterId === DEFAULT_CHARACTER_ID
                            ? 'border-purple-400 bg-purple-600/20'
                            : 'border-white/10 bg-white/5 hover:border-purple-400/40'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-bold text-white">Void Knight</div>
                          <div className="text-[11px] text-purple-200/75">
                            Built-in Fantasy Hero • Supports Armory cosmetics
                          </div>
                        </div>
                        {progress.selectedCharacterId === DEFAULT_CHARACTER_ID && (
                          <span className="flex items-center gap-1 rounded-lg bg-purple-500/30 px-2 py-1 text-[10px] font-bold text-purple-100">
                            <Check className="h-3 w-3" /> Active
                          </span>
                        )}
                      </div>

                      {/* Custom Uploaded Models */}
                      {customChars.map((ch) => {
                        const isSelected = progress.selectedCharacterId === ch.id;
                        return (
                          <div
                            key={ch.id}
                            onClick={() => handleSelectCharacter(ch.id)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => e.key === 'Enter' && handleSelectCharacter(ch.id)}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 ${
                              isSelected
                                ? 'border-purple-400 bg-purple-600/20'
                                : 'border-white/10 bg-white/5 hover:border-purple-400/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-white">{ch.name}</div>
                              <div className="truncate text-[11px] text-slate-400">
                                .{ch.format.toUpperCase()} • {formatBytes(ch.size)}
                                {ch.animationNames.length > 0
                                  ? ` • ${ch.animationNames.length} clips`
                                  : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {isSelected && (
                                <span className="flex items-center gap-1 rounded-lg bg-purple-500/30 px-2 py-1 text-[10px] font-bold text-purple-100">
                                  <Check className="h-3 w-3" /> Active
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteCharacter(ch.id);
                                }}
                                aria-label={`Delete ${ch.name}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ---------- ARMORY / COSMETICS ---------- */}
              {activeTab === 'armory' && (
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#080512] px-3 py-2 text-xs">
                    <span className="text-purple-200/80">
                      Cosmetics appear live on the built-in <strong>Void Knight</strong>.
                    </span>
                    <div className="flex items-center gap-3 font-mono font-bold">
                      <span className="flex items-center gap-1 text-amber-300">
                        <Coins className="h-3.5 w-3.5" /> {progress.coinsBalance}
                      </span>
                      <span className="flex items-center gap-1 text-cyan-300">
                        <Gem className="h-3.5 w-3.5" /> {progress.gemsBalance}
                      </span>
                    </div>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {RUN_COSMETICS_CATALOG.map((item) => {
                      const unlocked = progress.unlockedCosmeticIds.includes(item.id);
                      const equipped = progress.equippedCosmetics[item.slot] === item.id;
                      const canAfford =
                        progress.coinsBalance >= item.costCoins &&
                        progress.gemsBalance >= item.costGems;
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3"
                        >
                          <div className="flex items-start gap-2.5">
                            <span
                              className="mt-0.5 h-5 w-5 shrink-0 rounded-full border border-white/25"
                              style={{ backgroundColor: item.accentHex }}
                            />
                            <div>
                              <div className="text-sm font-bold text-white">{item.name}</div>
                              <div className="text-[10px] uppercase tracking-wider text-purple-300">
                                {item.slot}
                              </div>
                              <p className="mt-1 text-[11px] text-slate-400">{item.description}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!unlocked && !canAfford}
                            onClick={() => handleCosmeticAction(item.id)}
                            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold ${
                              equipped
                                ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                                : unlocked
                                  ? 'border border-purple-400/40 bg-purple-600/25 text-purple-100 hover:bg-purple-600/40'
                                  : canAfford
                                    ? 'accent-glow-btn text-white'
                                    : 'cursor-not-allowed border border-white/10 bg-white/5 text-slate-500'
                            }`}
                          >
                            {equipped ? (
                              <>
                                <Check className="h-3.5 w-3.5" /> Equipped
                              </>
                            ) : unlocked ? (
                              'Equip'
                            ) : (
                              <>
                                <Coins className="h-3.5 w-3.5 text-amber-300" /> {item.costCoins}
                                {item.costGems > 0 && (
                                  <>
                                    <span className="opacity-40">+</span>
                                    <Gem className="h-3.5 w-3.5 text-cyan-300" /> {item.costGems}
                                  </>
                                )}
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ---------- DAILY MISSIONS & ACHIEVEMENTS ---------- */}
              {activeTab === 'missions' && (
                <div className="flex flex-col gap-5">
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-purple-300">
                      Daily Missions ({progress.missionsDate})
                    </h3>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      {progress.missions.map((m) => {
                        const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                        const ready = !m.claimed && m.progress >= m.target;
                        return (
                          <div
                            key={m.id}
                            className="flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3"
                          >
                            <div>
                              <div className="text-sm font-bold text-white">{m.title}</div>
                              <p className="mt-0.5 text-[11px] text-slate-400">{m.description}</p>
                              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                                <div
                                  className="h-full bg-purple-500 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-purple-200/80">
                                <span>
                                  {m.progress} / {m.target}
                                </span>
                                <span>
                                  +{m.rewardCoins}c • +{m.rewardGems}g
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!ready}
                              onClick={() => {
                                persistProgress(claimMissionReward(progress, m.id));
                                onToast(`Claimed +${m.rewardCoins} coins & +${m.rewardGems} gems!`, 'success');
                              }}
                              className={`h-8 rounded-lg text-[11px] font-bold ${
                                m.claimed
                                  ? 'border border-white/10 bg-white/5 text-slate-500'
                                  : ready
                                    ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                                    : 'border border-white/10 bg-white/5 text-slate-400'
                              }`}
                            >
                              {m.claimed ? 'Claimed' : ready ? 'Claim Reward' : 'In Progress'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-purple-300">
                      Runner Achievements
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {RUN_ACHIEVEMENTS.map((ach) => {
                        const val = getAchievementMetricValue(
                          progress,
                          ach.metric,
                          customChars.length
                        );
                        const claimed = progress.claimedAchievementIds.includes(ach.id);
                        const ready = !claimed && val >= ach.target;
                        return (
                          <div
                            key={ach.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-white">
                                {ach.title}
                              </div>
                              <div className="text-[11px] text-slate-400">{ach.description}</div>
                              <div className="mt-0.5 font-mono text-[10px] text-purple-300">
                                {Math.min(val, ach.target)} / {ach.target} • +{ach.rewardCoins}c +{ach.rewardGems}g
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!ready}
                              onClick={() => {
                                persistProgress(
                                  claimRunAchievement(progress, ach.id, customChars.length)
                                );
                                onToast(`Achievement claimed: ${ach.title}`, 'success');
                              }}
                              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                                claimed
                                  ? 'bg-white/5 text-emerald-300'
                                  : ready
                                    ? 'bg-emerald-500 text-black'
                                    : 'bg-white/5 text-slate-500'
                              }`}
                            >
                              {claimed ? 'Done' : ready ? 'Claim' : 'Locked'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ---------- SETTINGS ---------- */}
              {activeTab === 'settings' && (
                <div className="flex flex-col gap-4 text-sm">
                  <div>
                    <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-purple-300">
                      Graphics Quality (Android Battery & FPS)
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['low', 'medium', 'high'] as RunGraphicsQuality[]).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => updateSettings({ graphicsQuality: q })}
                          className={`h-10 rounded-xl border text-xs font-bold capitalize ${
                            settings.graphicsQuality === q
                              ? 'border-purple-400 bg-purple-600/35 text-white'
                              : 'border-white/10 bg-white/5 text-slate-300'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-purple-300">
                      Controls Mode
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ['swipe', 'Swipe Only'],
                          ['buttons', 'Buttons Only'],
                          ['both', 'Swipe + Buttons'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => updateSettings({ controlMode: id })}
                          className={`h-10 rounded-xl border text-xs font-bold ${
                            settings.controlMode === id
                              ? 'border-purple-400 bg-purple-600/35 text-white'
                              : 'border-white/10 bg-white/5 text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">Fantasy Music</span>
                        <input
                          type="checkbox"
                          checked={settings.musicEnabled}
                          onChange={(e) => updateSettings({ musicEnabled: e.target.checked })}
                          className="h-4 w-4 accent-purple-500"
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={settings.musicVolume}
                        onChange={(e) =>
                          updateSettings({ musicVolume: parseFloat(e.target.value) })
                        }
                        className="vh-slider mt-3 w-full"
                      />
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">Sound Effects</span>
                        <input
                          type="checkbox"
                          checked={settings.sfxEnabled}
                          onChange={(e) => updateSettings({ sfxEnabled: e.target.checked })}
                          className="h-4 w-4 accent-purple-500"
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={settings.sfxVolume}
                        onChange={(e) => updateSettings({ sfxVolume: parseFloat(e.target.value) })}
                        className="vh-slider mt-3 w-full"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs font-semibold text-white">
                    <span>Reduce camera shake & lane tilt</span>
                    <input
                      type="checkbox"
                      checked={settings.reduceMotion}
                      onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
                      className="h-4 w-4 accent-purple-500"
                    />
                  </label>

                  <div className="rounded-xl border border-white/10 bg-[#080512] p-3 text-[11px] text-slate-400">
                    Cloud sync:{' '}
                    {cloudSynced ? (
                      <span className="font-semibold text-emerald-300">Connected to Supabase</span>
                    ) : (
                      <span className="font-semibold text-purple-200">
                        Saved locally on this device
                      </span>
                    )}{' '}
                    • Runs played: {progress.runsPlayed} • Total distance:{' '}
                    {progress.totalDistance.toLocaleString()}m
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VoidHubRunPage;
