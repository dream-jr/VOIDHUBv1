import React, { useMemo, useState } from 'react';
import {
  Code2,
  Copy,
  CopyPlus,
  Download,
  FileCode2,
  Globe,
  Lock,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type { LuaScript, ScriptCategory } from '../types/voidhub';
import { formatRelativeTime, SCRIPT_CATEGORIES } from '../utils/storage';
import { LuaCodePreview } from '../components/LuaCodePreview';

interface ScriptsLibraryPageProps {
  mode: 'scripts' | 'favorites';
  scripts: LuaScript[];
  favoriteIds: Set<string>;
  cloudUserId: string | null;
  globalQuery: string;
  onGlobalQueryChange: (q: string) => void;
  onOpenEditor: (scriptId: string) => void;
  onOpenNewModal: () => void;
  onCopyScript: (script: LuaScript) => void;
  onDownloadScript: (script: LuaScript) => void;
  onToggleFavorite: (script: LuaScript) => void;
  onTogglePublic: (scriptId: string) => void;
  onToggleVault: (scriptId: string) => void;
  onDuplicateScript: (scriptId: string) => void;
  onRequestDelete: (script: LuaScript) => void;
}

export const ScriptsLibraryPage: React.FC<ScriptsLibraryPageProps> = ({
  mode,
  scripts,
  favoriteIds,
  cloudUserId,
  globalQuery,
  onGlobalQueryChange,
  onOpenEditor,
  onOpenNewModal,
  onCopyScript,
  onDownloadScript,
  onToggleFavorite,
  onTogglePublic,
  onToggleVault,
  onDuplicateScript,
  onRequestDelete,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | ScriptCategory>('All');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'public' | 'private'>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'lines'>('updated');
  const [expandedPreviewId, setExpandedPreviewId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();

    return scripts
      .filter((s) => {
        const isFav = s.isFavorite || favoriteIds.has(s.id);
        if (mode === 'favorites') {
          if (!isFav || s.isVault) return false;
        } else {
          if (s.isVault) return false;
        }

        if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
        if (visibilityFilter === 'public' && !s.isPublic) return false;
        if (visibilityFilter === 'private' && s.isPublic) return false;

        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.gameName.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.tags.some((t) => t.toLowerCase().includes(q)) ||
          s.code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'lines') return b.code.split('\n').length - a.code.split('\n').length;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [scripts, favoriteIds, mode, globalQuery, categoryFilter, visibilityFilter, sortBy]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)]">
            {mode === 'favorites' ? 'Favorite Scripts' : 'My Scripts'}
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            {mode === 'favorites'
              ? 'Starred Roblox Lua modules pinned for fast editing and copying.'
              : 'Browse, filter, copy, and manage your local and cloud-synced Lua library.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewModal}
          className="accent-glow-btn flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Script
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--vh-text-subtle)]" />
            <input
              type="search"
              value={globalQuery}
              onChange={(e) => onGlobalQueryChange(e.target.value)}
              placeholder="Filter by title, game, tag, or Lua code…"
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] py-2.5 pl-9 pr-3 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | ScriptCategory)}
              className="min-h-[40px] rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            >
              <option value="All">All Categories</option>
              {SCRIPT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="flex items-center rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-0.5">
              {(['all', 'public', 'private'] as const).map((vis) => (
                <button
                  key={vis}
                  type="button"
                  onClick={() => setVisibilityFilter(vis)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    visibilityFilter === vis
                      ? 'bg-[var(--vh-accent)] text-white'
                      : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  {vis === 'all' ? 'All' : vis === 'public' ? 'Shared' : 'Local Only'}
                </button>
              ))}
            </div>

            <select
              aria-label="Sort scripts"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'lines')}
              className="min-h-[40px] rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            >
              <option value="updated">Sort: Last Updated</option>
              <option value="title">Sort: Alphabetical</option>
              <option value="lines">Sort: Most Lines</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results List */}
      {filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center">
          <FileCode2 className="mx-auto h-10 w-10 text-[var(--vh-text-subtle)]" />
          <h3 className="mt-3 font-display text-base font-semibold text-[var(--vh-text)]">
            {mode === 'favorites' ? 'No favorite scripts found' : 'No scripts match your filters'}
          </h3>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            {mode === 'favorites'
              ? 'Star any script in My Scripts or Shared Scripts to pin it here for instant access.'
              : 'Try clearing your search query or create a new Lua script.'}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            {globalQuery && (
              <button
                type="button"
                onClick={() => onGlobalQueryChange('')}
                className="rounded-xl border border-[var(--vh-border)] px-4 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
              >
                Clear Search
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewModal}
              className="accent-glow-btn rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Create New Script
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filtered.map((script) => {
            const lineCount = script.code.split('\n').length;
            const isPreviewOpen = expandedPreviewId === script.id;
            const isFav = script.isFavorite || favoriteIds.has(script.id);
            const isOwned = !cloudUserId || !script.ownerId || script.ownerId === cloudUserId;
            const canEdit = isOwned || script.sharedPermission === 'edit';

            return (
              <article
                key={script.id}
                className="glass-panel-interactive flex flex-col justify-between rounded-2xl p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => (canEdit ? onOpenEditor(script.id) : setExpandedPreviewId(isPreviewOpen ? null : script.id))}
                        className="block truncate text-left font-display text-base font-semibold text-[var(--vh-text)] hover:text-violet-300"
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
                        <span>
                          {!isOwned
                            ? `Shared (${script.sharedPermission || 'read'})`
                            : script.isPublic
                            ? 'Public Link Active'
                            : 'Private'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatRelativeTime(script.updatedAt)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleFavorite(script)}
                      aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                        isFav
                          ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                          : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                      }`}
                    >
                      <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  {script.description && (
                    <p className="mt-2.5 line-clamp-2 text-sm text-[var(--vh-text-muted)]">
                      {script.description}
                    </p>
                  )}

                  {script.tags.length > 0 && (
                    <p className="mt-2 font-mono text-xs text-[var(--vh-text-subtle)]">
                      {script.tags.map((t) => `#${t}`).join('  ')}
                    </p>
                  )}

                  {isPreviewOpen && (
                    <div className="mt-3">
                      <LuaCodePreview code={script.code} maxLines={16} fontSize={12} />
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vh-border)] pt-3.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onOpenEditor(script.id)}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--vh-accent)]/18 px-3 py-1.5 text-xs font-semibold text-violet-200 transition-colors hover:bg-[var(--vh-accent)]/30 whitespace-nowrap"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPreviewId(isPreviewOpen ? null : script.id)
                      }
                      className="flex min-h-[38px] items-center rounded-lg border border-[var(--vh-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--vh-text-muted)] hover:text-[var(--vh-text)] whitespace-nowrap"
                    >
                      {isPreviewOpen ? 'Hide Code' : 'Preview'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onCopyScript(script)}
                      title="Copy Lua code"
                      aria-label="Copy Lua code"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadScript(script)}
                      title="Download .lua"
                      aria-label="Download .lua"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    {isOwned && (
                      <>
                        <button
                          type="button"
                          onClick={() => onTogglePublic(script.id)}
                          title={script.isPublic ? 'Make private' : 'Enable public share'}
                          aria-label="Toggle public sharing"
                          className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/5 ${
                            script.isPublic ? 'text-violet-400' : 'text-[var(--vh-text-muted)]'
                          }`}
                        >
                          <Globe className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleVault(script.id)}
                          title="Move to Private Vault"
                          aria-label="Move to Private Vault"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                        >
                          <Lock className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateScript(script.id)}
                          title="Duplicate script"
                          aria-label="Duplicate script"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                        >
                          <CopyPlus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDelete(script)}
                          title="Delete script"
                          aria-label="Delete script"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
