import React from 'react';
import {
  ArrowRight,
  Cloud,
  Code2,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  Globe,
  HardDrive,
  History,
  Lock,
  Plus,
  Star,
  Upload,
} from 'lucide-react';
import type { LuaScript, PageId, ScriptVersion } from '../types/voidhub';
import { formatBytes, formatRelativeTime, getLocalStorageUsageBytes, HERO_BACKDROP_URL } from '../utils/storage';

interface DashboardPageProps {
  scripts: LuaScript[];
  versions: ScriptVersion[];
  lastSync: string | null;
  cloudUserEmail: string | null;
  isSupabaseConfigured: boolean;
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
  onNavigate,
  onOpenEditor,
  onOpenNewModal,
  onCopyScript,
  onDownloadScript,
  onExportBackup,
  onTriggerImport,
}) => {
  const totalScripts = scripts.length;
  const favoriteCount = scripts.filter((s) => s.isFavorite).length;
  const vaultCount = scripts.filter((s) => s.isVault).length;
  const sharedCount = scripts.filter((s) => s.isPublic && !s.isVault).length;
  const storageBytes = getLocalStorageUsageBytes();

  const recentScripts = [...scripts]
    .filter((s) => !s.isVault)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);

  const metrics = [
    { label: 'Total Scripts', value: totalScripts, sub: `${versions.length} saved versions`, page: 'scripts' as PageId },
    { label: 'Favorites', value: favoriteCount, sub: 'Starred for quick access', page: 'favorites' as PageId },
    { label: 'Private Vault', value: vaultCount, sub: 'Protected local storage', page: 'vault' as PageId },
    { label: 'Public Shared', value: sharedCount, sub: 'Shareable script links', page: 'shared' as PageId },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="glass-panel relative overflow-hidden rounded-2xl">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
            <div>
              <p className="text-xs font-medium text-violet-300">
                Roblox Lua Workspace
              </p>
              <h1 className="mt-2 max-w-xl font-display text-2xl font-bold tracking-tight text-[var(--vh-text)] [text-wrap:balance] sm:text-4xl">
                Your Scripts. Your Space. Your Control.
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--vh-text-muted)] sm:text-base">
                Organize Luau modules, track version snapshots with line diffs, lock sensitive scripts in your Private Vault, and sync offline-first with Supabase.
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

          <div className="relative min-h-[180px] overflow-hidden border-t border-[var(--vh-border)] bg-gradient-to-br from-[#160e2a] via-[#0c0817] to-[#06040b] lg:col-span-5 lg:border-l lg:border-t-0">
            <img
              src={HERO_BACKDROP_URL}
              alt="VOIDHUB obsidian and violet glass workstation"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent lg:bg-gradient-to-r lg:from-black/60 lg:via-transparent lg:to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-white/85">
              <span>{cloudUserEmail ? `Synced as ${cloudUserEmail}` : 'Offline LocalStorage Active'}</span>
              <span className="font-mono tabular-nums">{formatBytes(storageBytes)}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {metrics.map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={() => onNavigate(m.page)}
            className="glass-panel-interactive flex flex-col items-start rounded-2xl p-5 text-left"
          >
            <span className="text-xs font-medium text-[var(--vh-text-muted)]">{m.label}</span>
            <span className="mt-2 font-display text-3xl font-bold text-[var(--vh-text)] tabular-nums">
              {m.value}
            </span>
            <span className="mt-1 text-xs text-[var(--vh-text-subtle)]">{m.sub}</span>
          </button>
        ))}
      </section>

      {/* Main Grid: Recent Scripts + Workspace Controls */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Scripts */}
        <div className="glass-panel rounded-2xl p-5 sm:p-6 lg:col-span-8">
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
              <p className="mt-3 text-sm font-medium text-[var(--vh-text)]">No standard scripts yet</p>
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
        </div>

        {/* Workspace Quick Tools & Sync State */}
        <div className="glass-panel flex flex-col justify-between rounded-2xl p-5 sm:p-6 lg:col-span-4">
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
      </section>
    </div>
  );
};
