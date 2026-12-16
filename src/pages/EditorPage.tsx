import React, { useEffect, useState } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  Globe,
  History,
  Lock,
  Plus,
  Save,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  EditorEngine,
  LuaScript,
  PageId,
  ScriptCategory,
  VoidHubSettings,
} from '../types/voidhub';
import { formatLuaCode } from '../utils/luaHighlighter';
import { formatRelativeTime, SCRIPT_CATEGORIES } from '../utils/storage';
import { LuaEditorPane } from '../components/LuaEditorPane';

interface EditorPageProps {
  scripts: LuaScript[];
  activeScriptId: string | null;
  cloudUserId: string | null;
  settings: VoidHubSettings;
  onSelectScript: (scriptId: string) => void;
  onUpdateScript: (
    scriptId: string,
    patch: Partial<LuaScript>,
    options?: { saveSnapshot?: boolean; snapshotNote?: string }
  ) => void;
  onToggleFavorite: (script: LuaScript) => void;
  onEngineChange: (engine: EditorEngine) => void;
  onOpenNewModal: () => void;
  onCopyScript: (script: LuaScript) => void;
  onDownloadScript: (script: LuaScript) => void;
  onRequestDelete: (script: LuaScript) => void;
  onNavigate: (page: PageId) => void;
}

export const EditorPage: React.FC<EditorPageProps> = ({
  scripts,
  activeScriptId,
  cloudUserId,
  settings,
  onSelectScript,
  onUpdateScript,
  onToggleFavorite,
  onEngineChange,
  onOpenNewModal,
  onCopyScript,
  onDownloadScript,
  onRequestDelete,
  onNavigate,
}) => {
  const activeScript =
    scripts.find((s) => s.id === activeScriptId) || scripts[0] || null;

  const [title, setTitle] = useState(activeScript?.title || '');
  const [description, setDescription] = useState(activeScript?.description || '');
  const [gameName, setGameName] = useState(activeScript?.gameName || 'Universal');
  const [category, setCategory] = useState<ScriptCategory>(activeScript?.category || 'Utility');
  const [tagsRaw, setTagsRaw] = useState(activeScript?.tags.join(', ') || '');
  const [code, setCode] = useState(activeScript?.code || '');
  const [snapshotNote, setSnapshotNote] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!activeScript) return;
    setTitle(activeScript.title);
    setDescription(activeScript.description);
    setGameName(activeScript.gameName);
    setCategory(activeScript.category);
    setTagsRaw(activeScript.tags.join(', '));
    setCode(activeScript.code);
    setSnapshotNote('');
    setDirty(false);
  }, [activeScript?.id]);

  if (!activeScript) {
    return (
      <div className="glass-panel rounded-2xl p-10 text-center">
        <h2 className="font-display text-xl font-semibold text-[var(--vh-text)]">
          No Script Selected
        </h2>
        <p className="mt-2 text-sm text-[var(--vh-text-muted)]">
          Create a new Roblox Lua script to launch the editor.
        </p>
        <button
          type="button"
          onClick={onOpenNewModal}
          className="accent-glow-btn mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          <Plus className="h-4 w-4" />
          New Script
        </button>
      </div>
    );
  }

  const isCollaborator = Boolean(
    activeScript.ownerId && cloudUserId && activeScript.ownerId !== cloudUserId
  );

  const parsedTags = tagsRaw
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  const handleSave = (forceSnapshot = false) => {
    onUpdateScript(
      activeScript.id,
      {
        title: title.trim() || 'Untitled Lua Script',
        description: description.trim(),
        gameName: gameName.trim() || 'Universal',
        category,
        tags: parsedTags,
        code,
      },
      {
        saveSnapshot: forceSnapshot || settings.autoSnapshot,
        snapshotNote: snapshotNote.trim() || (forceSnapshot ? 'Manual editor snapshot' : 'Saved edit'),
      }
    );
    setSnapshotNote('');
    setDirty(false);
  };

  const handleFormat = () => {
    const next = formatLuaCode(code, settings.tabSize);
    setCode(next);
    setDirty(true);
  };

  const lineCount = code.replace(/\r\n/g, '\n').split('\n').length;
  const charCount = code.length;

  return (
    <div className="space-y-4">
      {/* Script Switcher & Primary Toolbar */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <select
              aria-label="Select script to edit"
              value={activeScript.id}
              onChange={(e) => onSelectScript(e.target.value)}
              className="min-h-[42px] max-w-full flex-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none sm:max-w-xs"
            >
              {scripts.map((s) => {
                const sharedTag =
                  s.ownerId && cloudUserId && s.ownerId !== cloudUserId ? '[Shared] ' : '';
                return (
                  <option key={s.id} value={s.id}>
                    {s.isVault ? `[Vault] ${s.title}` : `${sharedTag}${s.title}`}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={onOpenNewModal}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 py-2 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/5 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>

            <span className="text-xs text-[var(--vh-text-muted)]">
              {isCollaborator && 'Collaborator Edit · '}
              {dirty ? 'Unsaved changes' : `Saved ${formatRelativeTime(activeScript.updatedAt)}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleFormat}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              Format Lua
            </button>

            <button
              type="button"
              onClick={() => onCopyScript({ ...activeScript, code })}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy
            </button>

            <button
              type="button"
              onClick={() => onDownloadScript({ ...activeScript, title, code })}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download .lua
            </button>

            <button
              type="button"
              onClick={() => handleSave(false)}
              className="accent-glow-btn flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              Save Script
            </button>
          </div>
        </div>

        {/* Metadata Fields */}
        <div className="grid grid-cols-1 gap-3 border-t border-[var(--vh-border)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            placeholder="Script Title"
            aria-label="Script title"
            className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-sm font-medium text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
          />
          <input
            type="text"
            value={gameName}
            onChange={(e) => {
              setGameName(e.target.value);
              setDirty(true);
            }}
            placeholder="Target Game"
            aria-label="Target game"
            className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
          />
          <select
            aria-label="Script category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as ScriptCategory);
              setDirty(true);
            }}
            className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
          >
            {SCRIPT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={tagsRaw}
            onChange={(e) => {
              setTagsRaw(e.target.value);
              setDirty(true);
            }}
            placeholder="Tags (comma separated)"
            aria-label="Script tags"
            className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <input
            type="text"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setDirty(true);
            }}
            placeholder="Short description of this script…"
            aria-label="Script description"
            className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none lg:col-span-6"
          />
          <input
            type="text"
            value={snapshotNote}
            onChange={(e) => setSnapshotNote(e.target.value)}
            placeholder="Optional version snapshot note (e.g. Fixed CFrame offset)…"
            aria-label="Version snapshot note"
            className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none lg:col-span-4"
          />
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/5 px-3 py-2 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] lg:col-span-2 whitespace-nowrap"
          >
            <History className="h-3.5 w-3.5 text-violet-400" />
            Save Snapshot
          </button>
        </div>
      </div>

      {/* Main Lua Code Editor */}
      <LuaEditorPane
        value={code}
        onChange={(next) => {
          setCode(next);
          setDirty(true);
        }}
        engine={settings.editorEngine}
        onEngineChange={onEngineChange}
        theme={settings.theme}
        fontSize={settings.fontSize}
        tabSize={settings.tabSize}
        wordWrap={settings.wordWrap}
        minimap={settings.minimap}
      />

      {/* Editor Footer Flags & Quick Toggles */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--vh-text-muted)]">
          <span className="font-mono tabular-nums">{lineCount} lines</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{charCount} chars</span>
          <span aria-hidden="true">·</span>
          <span>Luau / Roblox</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleFavorite(activeScript)}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors ${
              activeScript.isFavorite
                ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${activeScript.isFavorite ? 'fill-current' : ''}`} />
            {activeScript.isFavorite ? 'Favorited' : 'Favorite'}
          </button>

          {!isCollaborator && (
            <>
              <button
                type="button"
                onClick={() =>
                  onUpdateScript(activeScript.id, {
                    isVault: !activeScript.isVault,
                    isPublic: activeScript.isVault ? activeScript.isPublic : false,
                    allowFork: activeScript.isVault ? activeScript.allowFork : false,
                  })
                }
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                  activeScript.isVault
                    ? 'border-violet-400/40 bg-violet-500/15 text-violet-200'
                    : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                {activeScript.isVault ? 'In Vault' : 'Move to Vault'}
              </button>

              {!activeScript.isVault && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateScript(activeScript.id, { isPublic: !activeScript.isPublic })
                    }
                    className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                      activeScript.isPublic
                        ? 'border-violet-400/40 bg-violet-500/15 text-violet-200'
                        : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {activeScript.isPublic ? 'Public' : 'Share'}
                  </button>

                  {activeScript.isPublic && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateScript(activeScript.id, { allowFork: !activeScript.allowFork })
                      }
                      className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                        activeScript.allowFork
                          ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                      }`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {activeScript.allowFork ? 'Forkable' : 'Fork Off'}
                    </button>
                  )}
                </>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--vh-border)] px-3 py-1.5 font-medium text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
          >
            <History className="h-3.5 w-3.5" />
            History
          </button>

          {!isCollaborator && (
            <button
              type="button"
              onClick={() => onRequestDelete(activeScript)}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-1.5 font-medium text-red-400 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
