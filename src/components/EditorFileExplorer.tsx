import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  FileCode2,
  Folder,
  FolderOpen,
  FolderPlus,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { LuaScript, ScriptCategory } from '../types/voidhub';
import {
  formatRelativeTime,
  SCRIPT_CATEGORIES,
  type ScriptFolderState,
} from '../utils/storage';

interface EditorFileExplorerProps {
  scripts: LuaScript[];
  activeScriptId: string | null;
  cloudUserId: string | null;
  dirtyIds: Set<string>;
  folderState: ScriptFolderState;
  onSelectScript: (scriptId: string) => void;
  onCreateNew: () => void;
  onRenameScript: (scriptId: string, nextTitle: string) => void;
  onDeleteScript: (script: LuaScript) => void;
  onCreateFolder: (folderName: string) => void;
  onDeleteFolder: (folderName: string) => void;
  onAssignFolder: (scriptId: string, folderName: string | null) => void;
  onCloseDrawer?: () => void;
}

type SortMode = 'updated' | 'name' | 'category';

export const EditorFileExplorer: React.FC<EditorFileExplorerProps> = ({
  scripts,
  activeScriptId,
  cloudUserId,
  dirtyIds,
  folderState,
  onSelectScript,
  onCreateNew,
  onRenameScript,
  onDeleteScript,
  onCreateFolder,
  onDeleteFolder,
  onAssignFolder,
  onCloseDrawer,
}) => {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ScriptCategory>('All');
  const [sortMode, setSortMode] = useState<SortMode>('updated');
  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderInput, setShowFolderInput] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = scripts.filter((s) => {
      if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.gameName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'name') return a.title.localeCompare(b.title);
      if (sortMode === 'category') return a.category.localeCompare(b.category);
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [scripts, query, categoryFilter, sortMode]);

  const grouped = useMemo(() => {
    const folderMap = new Map<string, LuaScript[]>();
    for (const f of folderState.folders) {
      folderMap.set(f, []);
    }
    const unfiled: LuaScript[] = [];

    for (const script of filtered) {
      const assigned = folderState.assignments[script.id];
      if (assigned && folderMap.has(assigned)) {
        folderMap.get(assigned)!.push(script);
      } else {
        unfiled.push(script);
      }
    }

    return { folderMap, unfiled };
  }, [filtered, folderState]);

  const toggleFolder = (name: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const commitRename = (scriptId: string) => {
    const trimmed = renameValue.trim();
    if (trimmed) {
      onRenameScript(scriptId, trimmed);
    }
    setRenamingId(null);
  };

  const renderScriptItem = (script: LuaScript) => {
    const isActive = script.id === activeScriptId;
    const isDirty = dirtyIds.has(script.id);
    const isCollaborator = Boolean(
      script.ownerId && cloudUserId && script.ownerId !== cloudUserId
    );

    return (
      <div
        key={script.id}
        className={`group flex flex-col gap-1 rounded-xl border px-2.5 py-2 transition-colors ${
          isActive
            ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15 text-[var(--vh-text)]'
            : 'border-transparent hover:border-[var(--vh-border)] hover:bg-white/[0.04]'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onSelectScript(script.id);
              onCloseDrawer?.();
            }}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            {script.isVault ? (
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-violet-400" />
            )}

            {renamingId === script.id ? (
              <input
                type="text"
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => commitRename(script.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(script.id);
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full rounded border border-[var(--vh-accent)] bg-[var(--vh-bg)] px-1.5 py-0.5 text-xs text-[var(--vh-text)] focus:outline-none"
              />
            ) : (
              <span className="truncate text-xs font-medium text-[var(--vh-text)]">
                {script.title}
              </span>
            )}
          </button>

          {isDirty && (
            <span className="text-[10px] font-semibold text-amber-300" title="Unsaved draft">
              *
            </span>
          )}

          {!isCollaborator && renamingId !== script.id && (
            <div className="flex shrink-0 items-center gap-0.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100">
              <button
                type="button"
                title="Rename file"
                onClick={() => {
                  setRenamingId(script.id);
                  setRenameValue(script.title);
                }}
                className="rounded p-1 text-[var(--vh-text-muted)] hover:bg-white/10 hover:text-[var(--vh-text)]"
              >
                <Edit3 className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Delete file"
                onClick={() => onDeleteScript(script)}
                className="rounded p-1 text-[var(--vh-text-muted)] hover:bg-red-500/15 hover:text-red-400"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pl-5 text-[10px] text-[var(--vh-text-subtle)]">
          <span className="truncate">
            Luau · {script.category}
          </span>
          <span className="shrink-0 tabular-nums">{formatRelativeTime(script.updatedAt)}</span>
        </div>

        {folderState.folders.length > 0 && (
          <div className="pl-5 pt-0.5">
            <select
              aria-label={`Assign folder for ${script.title}`}
              value={folderState.assignments[script.id] || ''}
              onChange={(e) => onAssignFolder(script.id, e.target.value || null)}
              className="w-full rounded border border-[var(--vh-border)] bg-[var(--vh-bg)] px-1.5 py-0.5 text-[10px] text-[var(--vh-text-muted)] focus:outline-none"
            >
              <option value="">Workspace Root</option>
              {folderState.folders.map((f) => (
                <option key={f} value={f}>
                  Folder: {f}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="glass-panel flex h-full flex-col rounded-2xl p-3">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--vh-border)] pb-2.5">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-violet-400" />
          <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--vh-text)]">
            Explorer ({filtered.length})
          </h2>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowFolderInput((v) => !v)}
            title="New Folder"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onCreateNew}
            title="New Script"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Close Explorer"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)] lg:hidden"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {showFolderInput && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = newFolderName.trim();
            if (cleaned) {
              onCreateFolder(cleaned);
              setNewFolderName('');
              setShowFolderInput(false);
            }
          }}
          className="mt-2.5 flex items-center gap-1.5"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name…"
            className="min-h-[32px] flex-1 rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2.5 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[32px] rounded-lg bg-[var(--vh-accent)] px-2.5 text-xs font-semibold text-white"
          >
            Add
          </button>
        </form>
      )}

      {/* Search, Sort & Category Filters */}
      <div className="mt-2.5 space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--vh-text-subtle)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search scripts…"
            aria-label="Search explorer scripts"
            className="min-h-[34px] w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] pl-8 pr-2.5 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Filter explorer by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | ScriptCategory)}
            className="min-h-[32px] rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-2 text-[11px] text-[var(--vh-text)] focus:outline-none"
          >
            <option value="All">All Categories</option>
            {SCRIPT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort explorer scripts"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="min-h-[32px] rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-2 text-[11px] text-[var(--vh-text)] focus:outline-none"
          >
            <option value="updated">Sort: Modified</option>
            <option value="name">Sort: Name A–Z</option>
            <option value="category">Sort: Category</option>
          </select>
        </div>
      </div>

      {/* Script Tree List */}
      <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {Array.from(grouped.folderMap.entries()).map(([folderName, items]) => {
          const isCollapsed = collapsedFolders.has(folderName);
          return (
            <div key={folderName} className="space-y-1">
              <div className="flex items-center justify-between gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-[var(--vh-text-muted)] hover:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => toggleFolder(folderName)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <Folder className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                  <span className="truncate">{folderName}</span>
                  <span className="text-[10px] text-[var(--vh-text-subtle)] tabular-nums">
                    ({items.length})
                  </span>
                </button>
                <button
                  type="button"
                  title="Remove folder"
                  onClick={() => onDeleteFolder(folderName)}
                  className="rounded p-0.5 text-[var(--vh-text-subtle)] hover:text-red-400"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              {!isCollapsed && (
                <div className="space-y-1 pl-2">
                  {items.length === 0 ? (
                    <p className="px-2 py-1 text-[11px] text-[var(--vh-text-subtle)]">Empty folder</p>
                  ) : (
                    items.map(renderScriptItem)
                  )}
                </div>
              )}
            </div>
          );
        })}

        {grouped.unfiled.length === 0 && filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--vh-border)] p-4 text-center text-xs text-[var(--vh-text-muted)]">
            No matching scripts found.
          </div>
        ) : (
          <div className="space-y-1">{grouped.unfiled.map(renderScriptItem)}</div>
        )}
      </div>
    </aside>
  );
};
