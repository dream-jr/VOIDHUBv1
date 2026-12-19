import React, { Suspense, useCallback, useState } from 'react';
import {
  ArrowRight,
  Box,
  Cloud,
  Code2,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDrive,
  History,
  Lock,
  MoonStar,
  Music2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import type { LuaScript, PageId, ScriptVersion, ThemeId } from '../types/voidhub';
import {
  formatBytes,
  formatRelativeTime,
  getLocalStorageUsageBytes,
} from '../utils/storage';
import {
  DASHBOARD_THEMES,
  loadDashboard3DSettings,
  saveDashboard3DSettings,
  type Dashboard3DSettings,
  type DashboardGraphicsQuality,
} from '../lib/dashboard3dSettings';
import { Dashboard3DCard } from '../components/Dashboard3DCard';

const LazyDashboard3DBackground = React.lazy(
  () => import('../components/Dashboard3DBackground')
);
const LazyDashboard3DOrbitalPreview = React.lazy(
  () => import('../components/Dashboard3DOrbitalPreview')
);

interface DashboardPageProps {
  scripts: LuaScript[];
  versions: ScriptVersion[];
  lastSync: string | null;
  cloudUserEmail: string | null;
  isSupabaseConfigured: boolean;
  theme?: ThemeId;
  onChangeTheme?: (theme: ThemeId) => void;
  onNavigate: (page: PageId) => void;
  onOpenEditor: (scriptId: string) => void;
  onOpenNewModal: () => void;
  onCopyScript: (script: LuaScript) => void;
  onDownloadScript: (script: LuaScript) => void;
  onExportBackup: () => void;
  onTriggerImport: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  scripts,
  versions,
  lastSync,
  cloudUserEmail,
  isSupabaseConfigured,
  theme = 'obsidian-violet',
  onChangeTheme,
  onNavigate,
  onOpenEditor,
  onOpenNewModal,
  onCopyScript,
  onDownloadScript,
  onExportBackup,
  onTriggerImport,
}) => {
  const [settings3d, setSettings3d] = useState<Dashboard3DSettings>(() =>
    loadDashboard3DSettings()
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const update3d = useCallback((patch: Partial<Dashboard3DSettings>) => {
    setSettings3d((prev) => {
      const next = { ...prev, ...patch };
      saveDashboard3DSettings(next);
      return next;
    });
  }, []);

  const totalScripts = scripts.length;
  const favoriteCount = scripts.filter((s) => s.isFavorite).length;
  const vaultCount = scripts.filter((s) => s.isVault).length;
  const sharedCount = scripts.filter((s) => s.isPublic && !s.isVault).length;
  const storageBytes = getLocalStorageUsageBytes();

  const recentScripts = [...scripts]
    .filter((s) => !s.isVault)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);

  const cards3dActive = settings3d.animationsEnabled && !settings3d.reducedMotion;
  const motionScale = settings3d.motionIntensity;

  const metrics: Array<{
    label: string;
    value: number;
    sub: string;
    page: PageId;
    icon: React.ComponentType<{ className?: string }>;
    glow: string;
  }> = [
    {
      label: 'Total Scripts',
      value: totalScripts,
      sub: `${versions.length} saved versions`,
      page: 'scripts',
      icon: FileCode2,
      glow: 'rgba(139, 92, 246, 0.34)',
    },
    {
      label: 'Favorites',
      value: favoriteCount,
      sub: 'Starred for quick access',
      page: 'favorites',
      icon: Star,
      glow: 'rgba(250, 204, 21, 0.24)',
    },
    {
      label: 'Private Vault',
      value: vaultCount,
      sub: 'Protected local storage',
      page: 'vault',
      icon: Lock,
      glow: 'rgba(168, 85, 247, 0.32)',
    },
    {
      label: 'Public Shared',
      value: sharedCount,
      sub: 'Shareable script links',
      page: 'shared',
      icon: Globe,
      glow: 'rgba(56, 189, 248, 0.26)',
    },
  ];

  const workspaceDeck: Array<{
    title: string;
    desc: string;
    page: PageId;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    glow: string;
  }> = [
    {
      title: 'Script Editor',
      desc: 'Lua syntax editor, AI assistant & live tabs',
      page: 'editor',
      icon: Code2,
      accent: 'text-violet-300',
      glow: 'rgba(139, 92, 246, 0.34)',
    },
    {
      title: '3D Studio',
      desc: 'GLB/GLTF viewer, PBR materials & texture paint',
      page: 'studio3d',
      icon: Box,
      accent: 'text-indigo-300',
      glow: 'rgba(129, 140, 248, 0.34)',
    },
    {
      title: 'VOIDHUB Run',
      desc: '3D fantasy endless runner & custom avatars',
      page: 'run',
      icon: Gamepad2,
      accent: 'text-fuchsia-300',
      glow: 'rgba(217, 70, 239, 0.3)',
    },
    {
      title: 'Music Player',
      desc: 'Floating player, playlists & persistent queue',
      page: 'music',
      icon: Music2,
      accent: 'text-purple-300',
      glow: 'rgba(168, 85, 247, 0.3)',
    },
    {
      title: 'Chill Mode',
      desc: 'Mix rain, ocean, fireplace & forest ambience',
      page: 'chill',
      icon: MoonStar,
      accent: 'text-cyan-300',
      glow: 'rgba(56, 189, 248, 0.26)',
    },
    {
      title: 'Achievements',
      desc: 'Track XP, levels, streaks & badge showcase',
      page: 'achievements',
      icon: Trophy,
      accent: 'text-amber-300',
      glow: 'rgba(251, 191, 36, 0.24)',
    },
  ];

  return (
    <div className="vh-3d-stage relative space-y-6">
      {/* Lightweight non-blocking interactive 3D background */}
      {settings3d.graphicsQuality !== 'low' && (
        <Suspense fallback={null}>
          <LazyDashboard3DBackground settings={settings3d} theme={theme} />
        </Suspense>
      )}

      {/* Hero Banner with Interactive 3D Core */}
      <section className="glass-panel relative z-10 overflow-hidden rounded-2xl shadow-[0_20px_60px_-28px_rgba(124,58,237,0.45)]">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300">
                  <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                  Roblox Lua & Interactive 3D Workspace
                </span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/[0.04] px-3 py-1 text-xs font-medium text-[var(--vh-text-muted)] transition-colors hover:border-[var(--vh-border-strong)] hover:text-[var(--vh-text)]"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-violet-400" />
                  3D Customize
                </button>
              </div>
              <h1 className="mt-2.5 max-w-xl font-display text-2xl font-bold tracking-tight text-[var(--vh-text)] [text-wrap:balance] sm:text-4xl">
                Your Scripts. Your Space. Your Control.
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--vh-text-muted)] sm:text-base">
                Organize Luau modules, track version snapshots with line diffs, lock sensitive scripts in your Private Vault, and launch your 3D tools from one responsive workspace.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenNewModal}
                className="accent-glow-btn flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Create Script
              </button>
              <button
                type="button"
                onClick={() => onNavigate('editor')}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-white/5 px-4 py-2.5 text-sm font-medium text-[var(--vh-text)] transition-colors hover:border-[var(--vh-border-strong)] hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Code2 className="h-4 w-4 text-violet-400" />
                Open Lua Editor
              </button>
            </div>
          </div>

          {/* Interactive 3D Hero Orbital Core */}
          <div className="relative flex min-h-[210px] flex-col justify-between overflow-hidden border-t border-[var(--vh-border)] bg-gradient-to-br from-[#160e2a]/90 via-[#0c0817]/90 to-[#06040b]/95 lg:col-span-5 lg:border-l lg:border-t-0">
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center text-xs text-violet-300/75">
                  Initializing 3D Core…
                </div>
              }
            >
              <LazyDashboard3DOrbitalPreview
                settings={settings3d}
                theme={theme}
                className="h-[210px] w-full flex-1 lg:h-full"
              />
            </Suspense>
            <div className="pointer-events-none absolute left-4 top-3 text-[10px] font-medium uppercase tracking-wider text-violet-200/70">
              {settings3d.graphicsQuality === 'low'
                ? 'Lightweight Mode'
                : 'Drag to rotate · Tap to slash'}
            </div>
            <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white/85">
              <span className="truncate pr-2">
                {cloudUserEmail ? `Synced as ${cloudUserEmail}` : 'Offline LocalStorage Active'}
              </span>
              <span className="font-mono tabular-nums shrink-0">{formatBytes(storageBytes)}</span>
            </div>
          </div>
        </div>

        {/* Collapsible 3D Customization Panel */}
        {settingsOpen && (
          <div className="border-t border-[var(--vh-border)] bg-[#090612]/90 p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  Dashboard 3D & Theme Settings
                </h2>
                <p className="text-xs text-[var(--vh-text-muted)]">
                  Tune performance, depth motion, lighting, and color theme for your device.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close 3D settings"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-[var(--vh-text-muted)] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {/* Graphics Quality */}
              <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  Graphics Quality
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['low', 'medium', 'high'] as DashboardGraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => update3d({ graphicsQuality: q })}
                      className={`min-h-[36px] rounded-lg border text-xs font-medium capitalize transition-colors ${
                        settings3d.graphicsQuality === q
                          ? 'border-violet-400 bg-violet-600/35 text-white'
                          : 'border-white/10 bg-white/[0.03] text-[var(--vh-text-muted)] hover:text-white'
                      }`}
                    >
                      {q === 'low' ? 'Light' : q}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--vh-text-subtle)]">
                  Light disables WebGL shaders for best Android battery life.
                </p>
              </div>

              {/* Toggles */}
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  Motion Controls
                </div>
                <label className="flex cursor-pointer items-center justify-between text-white">
                  <span>3D Animations</span>
                  <input
                    type="checkbox"
                    checked={settings3d.animationsEnabled}
                    onChange={(e) => update3d({ animationsEnabled: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between text-white">
                  <span>Parallax Depth</span>
                  <input
                    type="checkbox"
                    checked={settings3d.parallaxEnabled}
                    onChange={(e) => update3d({ parallaxEnabled: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between text-white">
                  <span>Reduced Motion</span>
                  <input
                    type="checkbox"
                    checked={settings3d.reducedMotion}
                    onChange={(e) => update3d({ reducedMotion: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>
              </div>

              {/* Sliders */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  Intensity
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-white">
                    <span>Motion Intensity</span>
                    <span className="font-mono text-violet-300">
                      {Math.round(settings3d.motionIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.5}
                    step={0.05}
                    value={settings3d.motionIntensity}
                    onChange={(e) =>
                      update3d({ motionIntensity: parseFloat(e.target.value) })
                    }
                    className="vh-slider w-full"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-white">
                    <span>Lighting Intensity</span>
                    <span className="font-mono text-violet-300">
                      {Math.round(settings3d.lightingIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.6}
                    step={0.05}
                    value={settings3d.lightingIntensity}
                    onChange={(e) =>
                      update3d({ lightingIntensity: parseFloat(e.target.value) })
                    }
                    className="vh-slider w-full"
                  />
                </div>
              </div>

              {/* Theme Selection */}
              <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  Theme Selection
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DASHBOARD_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChangeTheme?.(t.id)}
                      className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2 text-left text-[11px] font-medium transition-colors ${
                        theme === t.id
                          ? 'border-violet-400 bg-violet-600/30 text-white'
                          : 'border-white/10 bg-white/[0.03] text-[var(--vh-text-muted)] hover:text-white'
                      }`}
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-full border border-white/30"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <span className="truncate">{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4-Column Interactive 3D KPI Strip */}
      <section className="relative z-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {metrics.map((m, idx) => {
          const Icon = m.icon;
          return (
            <Dashboard3DCard
              key={m.label}
              onClick={() => onNavigate(m.page)}
              ariaLabel={`${m.label}: ${m.value}`}
              enabled={cards3dActive}
              motionScale={motionScale}
              glowColor={m.glow}
              floatDelayMs={idx * 420}
              className="glass-panel-interactive rounded-2xl p-5 text-left shadow-[0_14px_34px_-18px_rgba(0,0,0,0.65)]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-[var(--vh-text-muted)]">
                  {m.label}
                </span>
                <Icon className="h-4 w-4 shrink-0 text-violet-400/90" />
              </div>
              <div className="mt-2 font-display text-3xl font-bold text-[var(--vh-text)] tabular-nums">
                {m.value}
              </div>
              <div className="mt-1 text-xs text-[var(--vh-text-subtle)]">{m.sub}</div>
            </Dashboard3DCard>
          );
        })}
      </section>

      {/* Interactive 3D Workspace Launch Deck */}
      <section className="relative z-10">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
            Interactive Workspace Deck
          </h2>
          <span className="text-xs text-[var(--vh-text-subtle)]">
            Tap or tilt any card to launch
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {workspaceDeck.map((item, idx) => {
            const Icon = item.icon;
            return (
              <Dashboard3DCard
                key={item.page}
                onClick={() => onNavigate(item.page)}
                ariaLabel={`Open ${item.title}`}
                enabled={cards3dActive}
                motionScale={motionScale}
                maxTilt={11}
                glowColor={item.glow}
                floatDelayMs={idx * 300}
                className="glass-panel-interactive flex flex-col justify-between rounded-2xl p-4 text-left"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
                  <Icon className={`h-5 w-5 ${item.accent}`} />
                </div>
                <div className="mt-3">
                  <div className="font-display text-sm font-semibold text-[var(--vh-text)]">
                    {item.title}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--vh-text-muted)]">
                    {item.desc}
                  </p>
                </div>
              </Dashboard3DCard>
            );
          })}
        </div>
      </section>

      {/* Main Grid: Recent Scripts + Workspace Controls (100% preserved) */}
      <section className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Scripts */}
        <Dashboard3DCard
          enabled={cards3dActive}
          maxTilt={2.2}
          motionScale={motionScale}
          glowColor="rgba(139, 92, 246, 0.12)"
          className="glass-panel rounded-2xl p-5 sm:p-6 lg:col-span-8"
        >
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
              Recently Updated Scripts
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('scripts')}
              className="flex items-center gap-1.5 text-xs font-medium text-violet-400 hover:text-violet-300 whitespace-nowrap shrink-0"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentScripts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--vh-border)] p-8 text-center">
              <FileCode2 className="mx-auto h-8 w-8 text-[var(--vh-text-subtle)]" />
              <p className="mt-3 text-sm font-medium text-[var(--vh-text)]">
                No standard scripts yet
              </p>
              <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
                Create your first Roblox Lua script or import a JSON backup.
              </p>
              <button
                type="button"
                onClick={onOpenNewModal}
                className="accent-glow-btn mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Script
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--vh-border)]">
              {recentScripts.map((script) => {
                const lineCount = script.code.split('\n').length;
                return (
                  <div
                    key={script.id}
                    className="flex flex-col justify-between gap-3 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenEditor(script.id)}
                        className="truncate text-left font-display text-sm font-semibold text-[var(--vh-text)] hover:text-violet-300"
                      >
                        {script.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--vh-text-muted)]">
                        <span>{script.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{script.gameName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{lineCount} lines</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatRelativeTime(script.updatedAt)}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onCopyScript(script)}
                        title="Copy Lua code"
                        aria-label={`Copy ${script.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] transition-colors hover:border-[var(--vh-border-strong)] hover:text-[var(--vh-text)]"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadScript(script)}
                        title="Download .lua file"
                        aria-label={`Download ${script.title}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] transition-colors hover:border-[var(--vh-border-strong)] hover:text-[var(--vh-text)]"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenEditor(script.id)}
                        className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--vh-border)] bg-white/5 px-3 text-xs font-medium text-[var(--vh-text)] transition-colors hover:border-[var(--vh-border-strong)] hover:bg-white/10 whitespace-nowrap shrink-0"
                      >
                        <FolderOpen className="h-3.5 w-3.5 text-violet-400" />
                        Edit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Dashboard3DCard>

        {/* Workspace Quick Tools & Sync State */}
        <Dashboard3DCard
          enabled={cards3dActive}
          maxTilt={3.2}
          motionScale={motionScale}
          glowColor="rgba(167, 139, 250, 0.16)"
          className="glass-panel flex flex-col justify-between rounded-2xl p-5 sm:p-6 lg:col-span-4"
        >
          <div className="flex h-full flex-col justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
                Workspace & Backups
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--vh-text-muted)]">
                All edits persist instantly in browser LocalStorage and sync when connected to Supabase.
              </p>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-[var(--vh-text)] transition-colors hover:border-[var(--vh-border-strong)] hover:bg-white/[0.06]"
                >
                  <span className="flex items-center gap-2.5">
                    <Download className="h-4 w-4 text-violet-400" />
                    Export JSON Backup
                  </span>
                  <span className="font-mono text-xs text-[var(--vh-text-subtle)] tabular-nums">
                    {totalScripts} scripts
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerImport}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-[var(--vh-text)] transition-colors hover:border-[var(--vh-border-strong)] hover:bg-white/[0.06]"
                >
                  <span className="flex items-center gap-2.5">
                    <Upload className="h-4 w-4 text-violet-400" />
                    Import JSON Backup
                  </span>
                  <span className="text-xs text-[var(--vh-text-subtle)]">.json</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('history')}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-4 py-2.5 text-sm font-medium text-[var(--vh-text)] transition-colors hover:border-[var(--vh-border-strong)] hover:bg-white/[0.06]"
                >
                  <span className="flex items-center gap-2.5">
                    <History className="h-4 w-4 text-violet-400" />
                    Version History
                  </span>
                  <span className="font-mono text-xs text-[var(--vh-text-subtle)] tabular-nums">
                    {versions.length} snapshots
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-6 border-t border-[var(--vh-border)] pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-[var(--vh-text-muted)]">
                  <HardDrive className="h-3.5 w-3.5" />
                  Local Storage
                </span>
                <span className="font-mono text-[var(--vh-text)] tabular-nums">
                  {formatBytes(storageBytes)}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-[var(--vh-text-muted)]">
                  <Cloud className="h-3.5 w-3.5" />
                  Supabase Cloud
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="font-medium text-violet-400 hover:text-violet-300"
                >
                  {cloudUserEmail
                    ? lastSync
                      ? `Synced ${formatRelativeTime(lastSync)}`
                      : 'Connected'
                    : isSupabaseConfigured
                      ? 'Sign In to Sync'
                      : 'Setup Required'}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] text-[var(--vh-text-subtle)]">
                <button
                  type="button"
                  onClick={() => onNavigate('favorites')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--vh-border)] py-1.5 hover:text-[var(--vh-text)]"
                >
                  <Star className="h-3 w-3" /> Favorites
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('vault')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--vh-border)] py-1.5 hover:text-[var(--vh-text)]"
                >
                  <Lock className="h-3 w-3" /> Vault
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('shared')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--vh-border)] py-1.5 hover:text-[var(--vh-text)]"
                >
                  <Globe className="h-3 w-3" /> Shared
                </button>
              </div>
            </div>
          </div>
        </Dashboard3DCard>
      </section>
    </div>
  );
};
