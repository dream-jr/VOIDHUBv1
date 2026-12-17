import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Globe,
  History,
  Lock,
  PanelLeft,
  Plus,
  Redo2,
  RefreshCw,
  Replace,
  Save,
  Search,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AiActionType,
  AiContextMode,
  EditorFontFamily,
  EditorThemeId,
  LuaScript,
  PageId,
  ScriptCategory,
  ScriptVersion,
  VoidHubSettings,
} from '../types/voidhub';
import { EDITOR_THEMES } from '../lib/luaLanguage';
import { validateAndFormatLua } from '../utils/luaFormatter';
import {
  fetchCloudScriptById,
  fetchScriptVersionsByScriptId,
  isSupabaseConfigured,
} from '../lib/supabase';
import {
  copyToClipboard,
  createId,
  formatRelativeTime,
  loadEditorDraftsFromLocal,
  loadEditorTabsFromLocal,
  loadScriptFoldersFromLocal,
  saveEditorDraftsToLocal,
  saveEditorTabsToLocal,
  saveScriptFoldersToLocal,
  SCRIPT_CATEGORIES,
  type EditorDraftRecord,
  type ScriptFolderState,
} from '../utils/storage';
import {
  LuaCodeEditor,
  type CursorMetrics,
  type LuaCodeEditorHandle,
} from '../components/LuaCodeEditor';
import { EditorFileExplorer } from '../components/EditorFileExplorer';
import { EditorVersionDrawer } from '../components/EditorVersionDrawer';
import {
  AiAssistantPanel,
  type AiQuickTrigger,
} from '../components/AiAssistantPanel';
import { ConfirmModal } from '../components/Modals';

type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'failed';

interface EditorPageProps {
  scripts: LuaScript[];
  versions: ScriptVersion[];
  activeScriptId: string | null;
  cloudUserId: string | null;
  settings: VoidHubSettings;
  onSelectScript: (scriptId: string) => void;
  onCreateScript: (input: {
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
  }) => LuaScript;
  onUpdateScript: (
    scriptId: string,
    patch: Partial<LuaScript>,
    options?: { saveSnapshot?: boolean; snapshotNote?: string }
  ) => Promise<LuaScript | null>;
  onDuplicateScript: (scriptId: string) => void;
  onToggleFavorite: (script: LuaScript) => void;
  onUpdateSettings: (patch: Partial<VoidHubSettings>) => void;
  onOpenNewModal: () => void;
  onCopyScript: (script: LuaScript) => void;
  onDownloadScript: (script: LuaScript) => void;
  onRequestDelete: (script: LuaScript) => void;
  onRestoreVersion: (version: ScriptVersion) => void;
  onMergeCloudVersions: (scriptId: string, incoming: ScriptVersion[]) => void;
  onCloudScriptLoaded: (remote: LuaScript) => void;
  onToast: (title: string, tone?: 'info' | 'success' | 'error') => void;
  onNavigate: (page: PageId) => void;
}

const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB source limit

export const EditorPage: React.FC<EditorPageProps> = ({
  scripts,
  versions,
  activeScriptId,
  cloudUserId,
  settings,
  onSelectScript,
  onCreateScript,
  onUpdateScript,
  onDuplicateScript,
  onToggleFavorite,
  onUpdateSettings,
  onOpenNewModal,
  onCopyScript,
  onDownloadScript,
  onRequestDelete,
  onRestoreVersion,
  onMergeCloudVersions,
  onCloudScriptLoaded,
  onToast,
  onNavigate,
}) => {
  const activeScript =
    scripts.find((s) => s.id === activeScriptId) || scripts[0] || null;

  const [openTabIds, setOpenTabIds] = useState<string[]>(() => {
    const stored = loadEditorTabsFromLocal();
    const valid = stored.filter((id) => scripts.some((s) => s.id === id));
    if (activeScript && !valid.includes(activeScript.id)) {
      return [activeScript.id, ...valid];
    }
    return valid.length > 0 ? valid : activeScript ? [activeScript.id] : [];
  });

  const [drafts, setDrafts] = useState<Record<string, EditorDraftRecord>>(() =>
    loadEditorDraftsFromLocal()
  );
  const [folderState, setFolderState] = useState<ScriptFolderState>(() =>
    loadScriptFoldersFromLocal()
  );

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [gameName, setGameName] = useState('Universal');
  const [category, setCategory] = useState<ScriptCategory>('Utility');
  const [tagsRaw, setTagsRaw] = useState('');
  const [code, setCode] = useState('');
  const [baseUpdatedAt, setBaseUpdatedAt] = useState('');
  const [snapshotNote, setSnapshotNote] = useState('');

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveErrorText, setSaveErrorText] = useState<string | null>(null);
  const [formatError, setFormatError] = useState<string | null>(null);
  const [recoveredNotice, setRecoveredNotice] = useState(false);
  const [cloudConflict, setCloudConflict] = useState<LuaScript | null>(null);

  const [explorerDesktopOpen, setExplorerDesktopOpen] = useState(true);
  const [explorerMobileOpen, setExplorerMobileOpen] = useState(false);
  const [aiDesktopOpen, setAiDesktopOpen] = useState(false);
  const [aiMobileOpen, setAiMobileOpen] = useState(false);
  const [aiPendingTrigger, setAiPendingTrigger] = useState<AiQuickTrigger | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [loadingCloudVersions, setLoadingCloudVersions] = useState(false);
  const [loadingCloudScript, setLoadingCloudScript] = useState(false);

  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [saveAsTitle, setSaveAsTitle] = useState('');
  const [saveAsVault, setSaveAsVault] = useState(false);

  const [pendingTabCloseId, setPendingTabCloseId] = useState<string | null>(null);
  const [pendingRestoreVersion, setPendingRestoreVersion] = useState<ScriptVersion | null>(null);
  const [pendingUploadDiscard, setPendingUploadDiscard] = useState<{
    filename: string;
    content: string;
  } | null>(null);

  const [cursor, setCursor] = useState<CursorMetrics>({
    line: 1,
    col: 1,
    selectionChars: 0,
  });

  const editorRef = useRef<LuaCodeEditorHandle | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const isDirtyRef = useRef(false);

  // Sync open tabs list against available scripts & persist
  useEffect(() => {
    setOpenTabIds((prev) => {
      const validIds = new Set(scripts.map((s) => s.id));
      const filtered = prev.filter((id) => validIds.has(id));
      if (activeScript && !filtered.includes(activeScript.id)) {
        filtered.push(activeScript.id);
      }
      if (filtered.length === 0 && scripts[0]) {
        filtered.push(scripts[0].id);
      }
      saveEditorTabsToLocal(filtered);
      return filtered;
    });
  }, [scripts, activeScript?.id]);

  // Persist folder state
  useEffect(() => {
    saveScriptFoldersToLocal(folderState);
  }, [folderState]);

  // Hydrate editor form & recover local draft when switching activeScriptId
  useEffect(() => {
    if (!activeScript) return;
    const savedDraft = drafts[activeScript.id];
    const hasRecoverableDraft =
      Boolean(savedDraft) &&
      (savedDraft.code !== activeScript.code ||
        savedDraft.title !== activeScript.title ||
        savedDraft.description !== activeScript.description ||
        savedDraft.gameName !== activeScript.gameName ||
        savedDraft.category !== activeScript.category ||
        savedDraft.tagsRaw !== activeScript.tags.join(', '));

    if (hasRecoverableDraft && savedDraft) {
      setTitle(savedDraft.title);
      setDescription(savedDraft.description);
      setGameName(savedDraft.gameName);
      setCategory(savedDraft.category);
      setTagsRaw(savedDraft.tagsRaw);
      setCode(savedDraft.code);
      setBaseUpdatedAt(savedDraft.baseUpdatedAt || activeScript.updatedAt);
      setSaveStatus('unsaved');
      setRecoveredNotice(true);
      isDirtyRef.current = true;
    } else {
      setTitle(activeScript.title);
      setDescription(activeScript.description);
      setGameName(activeScript.gameName);
      setCategory(activeScript.category);
      setTagsRaw(activeScript.tags.join(', '));
      setCode(activeScript.code);
      setBaseUpdatedAt(activeScript.updatedAt);
      setSaveStatus('saved');
      setRecoveredNotice(false);
      isDirtyRef.current = false;
    }

    setSnapshotNote('');
    setFormatError(null);
    setSaveErrorText(null);
    setCloudConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScript?.id]);

  // Persist draft edits into LocalStorage while typing
  const persistDraftForScript = useCallback(
    (
      script: LuaScript,
      nextFields: {
        title: string;
        description: string;
        gameName: string;
        category: ScriptCategory;
        tagsRaw: string;
        code: string;
      }
    ) => {
      setDrafts((prev) => {
        const next: Record<string, EditorDraftRecord> = {
          ...prev,
          [script.id]: {
            ...nextFields,
            baseUpdatedAt: baseUpdatedAt || script.updatedAt,
            savedAt: new Date().toISOString(),
          },
        };
        saveEditorDraftsToLocal(next);
        return next;
      });
    },
    [baseUpdatedAt]
  );

  const clearDraftForScript = useCallback((scriptId: string) => {
    setDrafts((prev) => {
      if (!prev[scriptId]) return prev;
      const copy = { ...prev };
      delete copy[scriptId];
      saveEditorDraftsToLocal(copy);
      return copy;
    });
  }, []);

  const dirtyIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of scripts) {
      const d = drafts[s.id];
      if (d && d.code !== s.code) {
        set.add(s.id);
      }
    }
    if (activeScript && saveStatus !== 'saved') {
      set.add(activeScript.id);
    }
    return set;
  }, [scripts, drafts, activeScript, saveStatus]);

  const isReadOnly = Boolean(
    activeScript &&
      activeScript.ownerId &&
      cloudUserId &&
      activeScript.ownerId !== cloudUserId &&
      activeScript.sharedPermission !== 'edit'
  );

  const isCollaborator = Boolean(
    activeScript && activeScript.ownerId && cloudUserId && activeScript.ownerId !== cloudUserId
  );

  const parsedTags = useMemo(
    () =>
      tagsRaw
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    [tagsRaw]
  );

  const performSave = useCallback(
    async (options?: { forceSnapshot?: boolean; forceOverwriteCloud?: boolean }) => {
      if (!activeScript || isReadOnly) return false;
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }

      setSaveStatus('saving');
      setSaveErrorText(null);

      // Cloud conflict detection before overwriting an authenticated synced script
      if (
        cloudUserId &&
        isSupabaseConfigured &&
        activeScript.syncedAt &&
        !options?.forceOverwriteCloud
      ) {
        try {
          const remote = await fetchCloudScriptById(activeScript.id);
          if (
            remote &&
            baseUpdatedAt &&
            new Date(remote.updatedAt).getTime() > new Date(baseUpdatedAt).getTime() &&
            remote.code !== code
          ) {
            setCloudConflict(remote);
            setSaveStatus('failed');
            setSaveErrorText('Newer cloud version detected');
            onToast('Cloud conflict detected — choose how to resolve edits', 'error');
            return false;
          }
        } catch {
          // If offline / transient network check error, proceed cleanly with save error handling below
        }
      }

      try {
        const shouldSnapshot = Boolean(options?.forceSnapshot || settings.autoSnapshot);
        const saved = await onUpdateScript(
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
            saveSnapshot: shouldSnapshot,
            snapshotNote:
              snapshotNote.trim() ||
              (options?.forceSnapshot ? 'Manual editor snapshot' : 'Saved edit'),
          }
        );

        clearDraftForScript(activeScript.id);
        setBaseUpdatedAt(saved?.updatedAt || new Date().toISOString());
        setSnapshotNote('');
        setSaveStatus('saved');
        setRecoveredNotice(false);
        setCloudConflict(null);
        isDirtyRef.current = false;
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Save failed';
        setSaveStatus('failed');
        setSaveErrorText(msg);
        onToast(msg, 'error');
        return false;
      }
    },
    [
      activeScript,
      baseUpdatedAt,
      category,
      clearDraftForScript,
      cloudUserId,
      code,
      description,
      gameName,
      isReadOnly,
      onToast,
      onUpdateScript,
      parsedTags,
      settings.autoSnapshot,
      snapshotNote,
      title,
    ]
  );

  // Debounced Auto-Save while typing
  useEffect(() => {
    if (!activeScript || isReadOnly || !settings.autoSave) return;
    if (saveStatus !== 'unsaved' || cloudConflict) return;

    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      void performSave({ forceSnapshot: false });
    }, 1500);

    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [activeScript, cloudConflict, code, description, gameName, category, tagsRaw, title, isReadOnly, performSave, saveStatus, settings.autoSave]);

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      if (!activeScript || isReadOnly) return;
      setCode(nextCode);
      setFormatError(null);
      setSaveStatus('unsaved');
      isDirtyRef.current = true;
      persistDraftForScript(activeScript, {
        title,
        description,
        gameName,
        category,
        tagsRaw,
        code: nextCode,
      });
    },
    [activeScript, category, description, gameName, isReadOnly, persistDraftForScript, tagsRaw, title]
  );

  const handleMetadataChange = (patch: Partial<{
    title: string;
    description: string;
    gameName: string;
    category: ScriptCategory;
    tagsRaw: string;
  }>) => {
    if (!activeScript || isReadOnly) return;
    const nextState = {
      title: patch.title ?? title,
      description: patch.description ?? description,
      gameName: patch.gameName ?? gameName,
      category: patch.category ?? category,
      tagsRaw: patch.tagsRaw ?? tagsRaw,
      code,
    };
    if (patch.title !== undefined) setTitle(patch.title);
    if (patch.description !== undefined) setDescription(patch.description);
    if (patch.gameName !== undefined) setGameName(patch.gameName);
    if (patch.category !== undefined) setCategory(patch.category);
    if (patch.tagsRaw !== undefined) setTagsRaw(patch.tagsRaw);

    setSaveStatus('unsaved');
    isDirtyRef.current = true;
    persistDraftForScript(activeScript, nextState);
  };

  const handleFormat = useCallback(() => {
    if (!activeScript || isReadOnly) return;
    const result = validateAndFormatLua(code, {
      tabSize: settings.tabSize,
      useTabs: settings.indentUsingTabs,
    });
    if (!result.ok) {
      const errMsg = 'error' in result ? result.error : 'Unable to parse Lua syntax';
      setFormatError(errMsg);
      onToast(errMsg, 'error');
      return;
    }
    setFormatError(null);
    if (result.code !== code) {
      handleCodeChange(result.code);
      onToast('Lua code formatted cleanly', 'success');
    } else {
      onToast('Code is already properly formatted', 'info');
    }
  }, [activeScript, code, handleCodeChange, isReadOnly, onToast, settings.indentUsingTabs, settings.tabSize]);

  const handleRefreshFromCloud = async () => {
    if (!activeScript || !cloudUserId || !isSupabaseConfigured) return;
    setLoadingCloudScript(true);
    try {
      const remote = await fetchCloudScriptById(activeScript.id);
      if (!remote) {
        onToast('Script not found in Supabase (or still local-only)', 'info');
        return;
      }
      clearDraftForScript(activeScript.id);
      onCloudScriptLoaded(remote);
      setTitle(remote.title);
      setDescription(remote.description);
      setGameName(remote.gameName);
      setCategory(remote.category);
      setTagsRaw(remote.tags.join(', '));
      setCode(remote.code);
      setBaseUpdatedAt(remote.updatedAt);
      setSaveStatus('saved');
      setRecoveredNotice(false);
      setCloudConflict(null);
      onToast('Loaded latest script from Supabase', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load script from Supabase', 'error');
    } finally {
      setLoadingCloudScript(false);
    }
  };

  const handleRefreshVersionsFromCloud = async () => {
    if (!activeScript || !cloudUserId || !isSupabaseConfigured) return;
    setLoadingCloudVersions(true);
    try {
      const remoteVers = await fetchScriptVersionsByScriptId(activeScript.id);
      onMergeCloudVersions(activeScript.id, remoteVers);
      onToast(`Loaded ${remoteVers.length} cloud version(s)`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to fetch version history', 'error');
    } finally {
      setLoadingCloudVersions(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.lua') && !lower.endsWith('.luau') && !lower.endsWith('.txt')) {
      onToast('Please select a .lua, .luau, or .txt source file.', 'error');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onToast('Lua file exceeds the 1 MB editor safety limit.', 'error');
      return;
    }

    try {
      const text = await file.text();
      if (text.includes('\u0000')) {
        onToast('Binary files are not supported in the Lua editor.', 'error');
        return;
      }
      const cleanName = file.name.replace(/\.(luau|lua|txt)$/i, '').trim() || 'Uploaded Script';
      if (activeScript && isDirtyRef.current) {
        setPendingUploadDiscard({ filename: cleanName, content: text });
      } else {
        const created = onCreateScript({
          title: cleanName,
          description: `Imported from ${file.name}`,
          gameName: 'Universal',
          category: 'Utility',
          tags: ['imported'],
          isVault: false,
          code: text,
        });
        setOpenTabIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
        onToast(`Imported "${file.name}" into new editor tab`, 'success');
      }
    } catch {
      onToast('Could not read uploaded Lua file.', 'error');
    }
  };

  const handleTabSwitch = (scriptId: string) => {
    if (!openTabIds.includes(scriptId)) {
      const next = [...openTabIds, scriptId];
      setOpenTabIds(next);
      saveEditorTabsToLocal(next);
    }
    onSelectScript(scriptId);
  };

  const finalizeTabClose = (tabId: string) => {
    setOpenTabIds((prev) => {
      const remaining = prev.filter((id) => id !== tabId);
      saveEditorTabsToLocal(remaining);
      if (activeScript?.id === tabId && remaining.length > 0) {
        onSelectScript(remaining[remaining.length - 1]);
      }
      return remaining;
    });
  };

  const requestTabClose = (tabId: string) => {
    if (openTabIds.length <= 1) {
      onToast('Keep at least one script tab open (or create a new script).', 'info');
      return;
    }
    if (dirtyIds.has(tabId)) {
      setPendingTabCloseId(tabId);
      return;
    }
    finalizeTabClose(tabId);
  };

  const handleSaveAsConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScript) return;
    const nextTitle = saveAsTitle.trim() || `${title || activeScript.title} (Copy)`;
    const created = onCreateScript({
      title: nextTitle,
      description: description.trim(),
      gameName: gameName.trim() || 'Universal',
      category,
      tags: parsedTags,
      isVault: saveAsVault,
      isPublic: false,
      allowFork: false,
      code,
    });
    setOpenTabIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
    setSaveAsOpen(false);
    onToast(`Saved copy as "${nextTitle}"`, 'success');
  };

  if (!activeScript) {
    return (
      <div className="glass-panel rounded-2xl p-10 text-center">
        <h2 className="font-display text-xl font-semibold text-[var(--vh-text)]">
          No Script Open in Editor
        </h2>
        <p className="mt-2 text-sm text-[var(--vh-text-muted)]">
          Create a new Roblox Luau script or upload a `.lua` file to begin coding.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenNewModal}
            className="accent-glow-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" />
            New Script
          </button>
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-white/5 px-4 py-2.5 text-sm font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)]"
          >
            <Upload className="h-4 w-4 text-violet-400" />
            Upload .lua
          </button>
        </div>
        <input
          ref={uploadInputRef}
          type="file"
          accept=".lua,.luau,.txt"
          onChange={handleUploadFile}
          className="hidden"
        />
      </div>
    );
  }

  const lineCount = code.replace(/\r\n/g, '\n').split('\n').length;
  const charCount = code.length;
  const activeVersions = versions.filter((v) => v.scriptId === activeScript.id);
  const openTabScripts = openTabIds
    .map((id) => scripts.find((s) => s.id === id))
    .filter((s): s is LuaScript => Boolean(s));

  return (
    <div className="min-w-0 space-y-3">
      <input
        ref={uploadInputRef}
        type="file"
        accept=".lua,.luau,.txt"
        onChange={handleUploadFile}
        className="hidden"
      />

      {/* Top IDE Toolbar */}
      <header className="glass-panel rounded-2xl p-2.5 sm:p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* File & Workspace Actions */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setExplorerMobileOpen((v) => !v);
                } else {
                  setExplorerDesktopOpen((v) => !v);
                }
              }}
              title="Toggle Script Explorer"
              className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                explorerDesktopOpen || explorerMobileOpen
                  ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15 text-[var(--vh-text)]'
                  : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5 text-violet-400" />
              <span className="hidden sm:inline">Explorer</span>
            </button>

            <button
              type="button"
              onClick={onOpenNewModal}
              title="New Script"
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/5 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-violet-400" />
              <span>New Script</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) setExplorerMobileOpen(true);
                else setExplorerDesktopOpen(true);
              }}
              title="Open Script from Explorer"
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/5 whitespace-nowrap"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Open</span>
            </button>

            <button
              type="button"
              onClick={() => void performSave({ forceSnapshot: false })}
              disabled={isReadOnly || saveStatus === 'saving'}
              title="Save (Ctrl+S)"
              className="accent-glow-btn flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saveStatus === 'saving' ? 'Saving…' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSaveAsTitle(`${title || activeScript.title} (Copy)`);
                setSaveAsVault(activeScript.isVault);
                setSaveAsOpen(true);
              }}
              title="Save As New Script"
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/5 whitespace-nowrap"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Save As</span>
            </button>
          </div>

          {/* Code Editing, Format, I/O & Settings Actions */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => editorRef.current?.undo()}
              disabled={isReadOnly}
              title="Undo (Ctrl+Z)"
              className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Undo</span>
            </button>

            <button
              type="button"
              onClick={() => editorRef.current?.redo()}
              disabled={isReadOnly}
              title="Redo (Ctrl+Shift+Z)"
              className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
            >
              <Redo2 className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Redo</span>
            </button>

            <button
              type="button"
              onClick={handleFormat}
              disabled={isReadOnly}
              title="Format Lua Code (Ctrl+Shift+F)"
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
            >
              <Wand2 className="h-3.5 w-3.5 text-violet-400" />
              <span>Format</span>
            </button>

            <button
              type="button"
              onClick={() => editorRef.current?.openFind()}
              title="Find (Ctrl+F)"
              className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Find</span>
            </button>

            <button
              type="button"
              onClick={() => editorRef.current?.openReplace()}
              disabled={isReadOnly}
              title="Find & Replace (Ctrl+H)"
              className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
            >
              <Replace className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Replace</span>
            </button>

            <button
              type="button"
              onClick={() => onCopyScript({ ...activeScript, code })}
              title="Copy Lua Code"
              className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Copy</span>
            </button>

            <button
              type="button"
              onClick={() => onDownloadScript({ ...activeScript, title, code })}
              title="Download .lua"
              className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Download .lua</span>
            </button>

            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              title="Upload .lua"
              className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Upload .lua</span>
            </button>

            <button
              type="button"
              onClick={() => setVersionsOpen((v) => !v)}
              title="Version History"
              className={`flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium whitespace-nowrap ${
                versionsOpen
                  ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15 text-[var(--vh-text)]'
                  : 'border-[var(--vh-border)] text-[var(--vh-text)] hover:bg-white/5'
              }`}
            >
              <History className="h-3.5 w-3.5 text-violet-400" />
              <span className="hidden md:inline">Versions</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setAiMobileOpen((v) => !v);
                } else {
                  setAiDesktopOpen((v) => !v);
                }
              }}
              title="Toggle Personal AI Lua Assistant"
              className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium whitespace-nowrap ${
                aiDesktopOpen || aiMobileOpen
                  ? 'border-violet-400 bg-[var(--vh-accent)]/25 text-violet-100'
                  : 'border-[var(--vh-border)] text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/5'
              }`}
            >
              <Bot className="h-3.5 w-3.5 text-violet-400" />
              <span>AI</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              title="Editor Settings"
              className={`flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium whitespace-nowrap ${
                settingsOpen
                  ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15 text-[var(--vh-text)]'
                  : 'border-[var(--vh-border)] text-[var(--vh-text)] hover:bg-white/5'
              }`}
            >
              <Sliders className="h-3.5 w-3.5 text-violet-400" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>

      {/* Collapsible Editor Settings Panel */}
      {settingsOpen && (
        <section className="glass-panel rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[var(--vh-text)]">
              Editor Preferences & Themes
            </h3>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close editor settings"
              className="rounded-lg p-1 text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--vh-text-muted)]">
                Editor Theme
              </label>
              <select
                value={settings.editorTheme}
                onChange={(e) =>
                  onUpdateSettings({ editorTheme: e.target.value as EditorThemeId })
                }
                className="min-h-[38px] w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              >
                {Object.values(EDITOR_THEMES).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--vh-text-muted)]">
                Font Family
              </label>
              <select
                value={settings.fontFamily}
                onChange={(e) =>
                  onUpdateSettings({ fontFamily: e.target.value as EditorFontFamily })
                }
                className="min-h-[38px] w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              >
                <option value="jetbrains-mono">JetBrains Mono</option>
                <option value="fira-code">Fira Code</option>
                <option value="cascadia-code">Cascadia Code</option>
                <option value="system-mono">System Monospace</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--vh-text-muted)]">
                Font Size ({settings.fontSize}px)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ fontSize: Math.max(11, settings.fontSize - 1) })
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--vh-border)] text-sm font-semibold text-[var(--vh-text)] hover:bg-white/5"
                >
                  -
                </button>
                <input
                  type="range"
                  min={11}
                  max={22}
                  value={settings.fontSize}
                  onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
                  className="flex-1 accent-violet-500"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ fontSize: Math.min(22, settings.fontSize + 1) })
                  }
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--vh-border)] text-sm font-semibold text-[var(--vh-text)] hover:bg-white/5"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--vh-text-muted)]">
                Indentation
              </label>
              <select
                value={settings.indentUsingTabs ? 'tabs' : String(settings.tabSize)}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'tabs') {
                    onUpdateSettings({ indentUsingTabs: true, tabSize: 4 });
                  } else {
                    onUpdateSettings({ indentUsingTabs: false, tabSize: Number(v) });
                  }
                }}
                className="min-h-[38px] w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              >
                <option value="2">Spaces: 2</option>
                <option value="4">Spaces: 4</option>
                <option value="tabs">Tabs</option>
              </select>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)]">
              <span>Word Wrap</span>
              <input
                type="checkbox"
                checked={settings.wordWrap}
                onChange={(e) => onUpdateSettings({ wordWrap: e.target.checked })}
                className="h-4 w-4 accent-violet-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)]">
              <span>Line Numbers</span>
              <input
                type="checkbox"
                checked={settings.showLineNumbers}
                onChange={(e) => onUpdateSettings({ showLineNumbers: e.target.checked })}
                className="h-4 w-4 accent-violet-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)]">
              <span>Minimap</span>
              <input
                type="checkbox"
                checked={settings.minimap}
                onChange={(e) => onUpdateSettings({ minimap: e.target.checked })}
                className="h-4 w-4 accent-violet-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)]">
              <span>Auto-Save</span>
              <input
                type="checkbox"
                checked={settings.autoSave}
                onChange={(e) => onUpdateSettings({ autoSave: e.target.checked })}
                className="h-4 w-4 accent-violet-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)]">
              <span>Auto-Snapshot</span>
              <input
                type="checkbox"
                checked={settings.autoSnapshot}
                onChange={(e) => onUpdateSettings({ autoSnapshot: e.target.checked })}
                className="h-4 w-4 accent-violet-500"
              />
            </label>
          </div>
        </section>
      )}

      {/* Alerts: Unsaved Draft Recovery, Cloud Conflict, Parse Error, Read-only Shared */}
      {recoveredNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/35 bg-violet-950/35 px-3.5 py-2.5 text-xs text-violet-100">
          <span>
            Recovered unsaved LocalStorage edits from your previous session. Save to commit or discard to revert.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void performSave({ forceSnapshot: false })}
              className="rounded-lg bg-violet-600 px-2.5 py-1 font-semibold text-white hover:bg-violet-500"
            >
              Save Recovered
            </button>
            <button
              type="button"
              onClick={() => {
                clearDraftForScript(activeScript.id);
                setTitle(activeScript.title);
                setDescription(activeScript.description);
                setGameName(activeScript.gameName);
                setCategory(activeScript.category);
                setTagsRaw(activeScript.tags.join(', '));
                setCode(activeScript.code);
                setSaveStatus('saved');
                setRecoveredNotice(false);
                isDirtyRef.current = false;
                onToast('Discarded unsaved local draft', 'info');
              }}
              className="rounded-lg border border-white/15 px-2.5 py-1 text-violet-200 hover:bg-white/10"
            >
              Discard Draft
            </button>
          </div>
        </div>
      )}

      {cloudConflict && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <p className="font-semibold">
                Cloud Version Conflict ({formatRelativeTime(cloudConflict.updatedAt)})
              </p>
              <p className="mt-0.5 text-amber-100/85">
                A newer version of "{cloudConflict.title}" exists in Supabase. Choose how to proceed without losing edits:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                clearDraftForScript(activeScript.id);
                onCloudScriptLoaded(cloudConflict);
                setCode(cloudConflict.code);
                setTitle(cloudConflict.title);
                setDescription(cloudConflict.description);
                setGameName(cloudConflict.gameName);
                setCategory(cloudConflict.category);
                setTagsRaw(cloudConflict.tags.join(', '));
                setBaseUpdatedAt(cloudConflict.updatedAt);
                setCloudConflict(null);
                setSaveStatus('saved');
                onToast('Loaded newer Supabase version', 'info');
              }}
              className="rounded-lg border border-amber-400/40 px-3 py-1.5 font-medium text-amber-100 hover:bg-white/10"
            >
              Load Cloud Version
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveAsTitle(`${title} (Local Merge)`);
                setSaveAsVault(activeScript.isVault);
                setSaveAsOpen(true);
              }}
              className="rounded-lg border border-white/20 px-3 py-1.5 font-medium text-white hover:bg-white/10"
            >
              Save As Copy
            </button>
            <button
              type="button"
              onClick={() => void performSave({ forceOverwriteCloud: true })}
              className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-black hover:bg-amber-400"
            >
              Overwrite Cloud
            </button>
          </div>
        </div>
      )}

      {formatError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-300" />
            <span>
              <strong>Format skipped:</strong> {formatError}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFormatError(null)}
            className="rounded p-1 hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {isReadOnly && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-500/30 bg-violet-950/30 px-3.5 py-2 text-xs text-violet-200">
          <span>
            Read-only shared script. Fork or use <strong>Save As</strong> to create your own editable copy.
          </span>
        </div>
      )}

      {/* Main Split IDE Layout: Collapsible Explorer + Tabs + CodeMirror Viewport */}
      <div className="flex min-w-0 gap-3">
        {/* Desktop Collapsible Explorer */}
        {explorerDesktopOpen && (
          <div className="hidden w-64 shrink-0 lg:block">
            <div className="h-[660px]">
              <EditorFileExplorer
                scripts={scripts}
                activeScriptId={activeScript.id}
                cloudUserId={cloudUserId}
                dirtyIds={dirtyIds}
                folderState={folderState}
                onSelectScript={handleTabSwitch}
                onCreateNew={onOpenNewModal}
                onRenameScript={(id, nextTitle) => {
                  if (id === activeScript.id) setTitle(nextTitle);
                  void onUpdateScript(id, { title: nextTitle });
                  onToast(`Renamed to "${nextTitle}"`, 'success');
                }}
                onDeleteScript={onRequestDelete}
                onCreateFolder={(folderName) => {
                  setFolderState((prev) =>
                    prev.folders.includes(folderName)
                      ? prev
                      : { ...prev, folders: [...prev.folders, folderName] }
                  );
                }}
                onDeleteFolder={(folderName) => {
                  setFolderState((prev) => {
                    const nextAssignments = { ...prev.assignments };
                    for (const [sid, fn] of Object.entries(nextAssignments)) {
                      if (fn === folderName) delete nextAssignments[sid];
                    }
                    return {
                      folders: prev.folders.filter((f) => f !== folderName),
                      assignments: nextAssignments,
                    };
                  });
                }}
                onAssignFolder={(sid, fn) => {
                  setFolderState((prev) => {
                    const next = { ...prev.assignments };
                    if (!fn) delete next[sid];
                    else next[sid] = fn;
                    return { ...prev, assignments: next };
                  });
                }}
              />
            </div>
          </div>
        )}

        {/* Mobile Overlay Explorer Drawer (Never covers code unless toggled open) */}
        {explorerMobileOpen && (
          <div className="fixed inset-0 z-50 flex bg-black/70 backdrop-blur-xs lg:hidden">
            <div className="h-full w-72 max-w-[85vw] p-2">
              <EditorFileExplorer
                scripts={scripts}
                activeScriptId={activeScript.id}
                cloudUserId={cloudUserId}
                dirtyIds={dirtyIds}
                folderState={folderState}
                onSelectScript={handleTabSwitch}
                onCreateNew={() => {
                  setExplorerMobileOpen(false);
                  onOpenNewModal();
                }}
                onRenameScript={(id, nextTitle) => {
                  if (id === activeScript.id) setTitle(nextTitle);
                  void onUpdateScript(id, { title: nextTitle });
                }}
                onDeleteScript={(s) => {
                  setExplorerMobileOpen(false);
                  onRequestDelete(s);
                }}
                onCreateFolder={(folderName) => {
                  setFolderState((prev) =>
                    prev.folders.includes(folderName)
                      ? prev
                      : { ...prev, folders: [...prev.folders, folderName] }
                  );
                }}
                onDeleteFolder={(folderName) => {
                  setFolderState((prev) => {
                    const nextAssignments = { ...prev.assignments };
                    for (const [sid, fn] of Object.entries(nextAssignments)) {
                      if (fn === folderName) delete nextAssignments[sid];
                    }
                    return {
                      folders: prev.folders.filter((f) => f !== folderName),
                      assignments: nextAssignments,
                    };
                  });
                }}
                onAssignFolder={(sid, fn) => {
                  setFolderState((prev) => {
                    const next = { ...prev.assignments };
                    if (!fn) delete next[sid];
                    else next[sid] = fn;
                    return { ...prev, assignments: next };
                  });
                }}
                onCloseDrawer={() => setExplorerMobileOpen(false)}
              />
            </div>
            <div className="flex-1" onClick={() => setExplorerMobileOpen(false)} />
          </div>
        )}

        {/* Right Primary Editor Column */}
        <div className="min-w-0 flex-1 space-y-3">
          {/* Horizontally Scrollable File Tabs Bar */}
          <div className="glass-panel flex items-center justify-between gap-2 rounded-2xl p-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              {openTabScripts.map((tab) => {
                const active = tab.id === activeScript.id;
                const isDirty = dirtyIds.has(tab.id);
                return (
                  <div
                    key={tab.id}
                    className={`group flex min-h-[36px] max-w-[200px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs transition-colors ${
                      active
                        ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/18 text-[var(--vh-text)]'
                        : 'border-transparent bg-white/[0.02] text-[var(--vh-text-muted)] hover:border-[var(--vh-border)] hover:text-[var(--vh-text)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleTabSwitch(tab.id)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      {tab.isVault ? (
                        <Lock className="h-3 w-3 shrink-0 text-amber-300" />
                      ) : (
                        <FileCode2 className="h-3 w-3 shrink-0 text-violet-400" />
                      )}
                      <span className="truncate font-medium">
                        {active ? title || tab.title : tab.title}
                      </span>
                      {isDirty && (
                        <span className="shrink-0 font-bold text-amber-300" title="Unsaved changes">
                          *
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => requestTabClose(tab.id)}
                      aria-label={`Close tab ${tab.title}`}
                      className="rounded p-0.5 opacity-75 hover:bg-white/10 hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1 pr-1">
              {cloudUserId && isSupabaseConfigured && (
                <button
                  type="button"
                  onClick={handleRefreshFromCloud}
                  disabled={loadingCloudScript}
                  title="Pull latest from Supabase"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingCloudScript ? 'animate-spin' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => onDuplicateScript(activeScript.id)}
                title="Duplicate Script"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
              >
                <CopyPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMetadataOpen((v) => !v)}
                title="Script Details & Snapshot"
                className="flex h-8 items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2 text-[11px] font-medium text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
              >
                <span>Details</span>
                {metadataOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Collapsible Metadata & Sharing Strip */}
          {metadataOpen && (
            <div className="glass-panel space-y-3 rounded-2xl p-3.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  value={title}
                  disabled={isReadOnly}
                  onChange={(e) => handleMetadataChange({ title: e.target.value })}
                  placeholder="Script Title"
                  aria-label="Script title"
                  className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-60"
                />
                <input
                  type="text"
                  value={gameName}
                  disabled={isReadOnly}
                  onChange={(e) => handleMetadataChange({ gameName: e.target.value })}
                  placeholder="Target Game"
                  aria-label="Target game"
                  className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-60"
                />
                <select
                  aria-label="Script category"
                  value={category}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    handleMetadataChange({ category: e.target.value as ScriptCategory })
                  }
                  className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-60"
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
                  disabled={isReadOnly}
                  onChange={(e) => handleMetadataChange({ tagsRaw: e.target.value })}
                  placeholder="Tags (comma separated)"
                  aria-label="Script tags"
                  className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
                <input
                  type="text"
                  value={description}
                  disabled={isReadOnly}
                  onChange={(e) => handleMetadataChange({ description: e.target.value })}
                  placeholder="Short description of this script…"
                  aria-label="Script description"
                  className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-60 lg:col-span-6"
                />
                <input
                  type="text"
                  value={snapshotNote}
                  disabled={isReadOnly}
                  onChange={(e) => setSnapshotNote(e.target.value)}
                  placeholder="Version snapshot note (e.g. Fixed CFrame lerp)…"
                  aria-label="Version snapshot note"
                  className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-60 lg:col-span-4"
                />
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => void performSave({ forceSnapshot: true })}
                  className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/5 px-3 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] disabled:opacity-50 lg:col-span-2 whitespace-nowrap"
                >
                  <History className="h-3.5 w-3.5 text-violet-400" />
                  Save Snapshot
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--vh-border)] pt-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => onToggleFavorite(activeScript)}
                  className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 font-medium ${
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
                        void onUpdateScript(activeScript.id, {
                          isVault: !activeScript.isVault,
                          isPublic: activeScript.isVault ? activeScript.isPublic : false,
                          allowFork: activeScript.isVault ? activeScript.allowFork : false,
                        })
                      }
                      className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 font-medium ${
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
                            void onUpdateScript(activeScript.id, {
                              isPublic: !activeScript.isPublic,
                            })
                          }
                          className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 font-medium ${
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
                              void onUpdateScript(activeScript.id, {
                                allowFork: !activeScript.allowFork,
                              })
                            }
                            className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 font-medium ${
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

                    <button
                      type="button"
                      onClick={() => onRequestDelete(activeScript)}
                      className="ml-auto flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-500/30 px-2.5 font-medium text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Inline Selection AI Quick Bar (shown only when text is selected & AI enabled) */}
          {cursor.selectionChars > 0 && settings.aiEnabled && (
            <div className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs">
              <span className="font-mono text-[11px] text-violet-300 tabular-nums">
                {cursor.selectionChars} chars selected
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { label: 'Ask AI', action: 'chat' as AiActionType, icon: Bot },
                    { label: 'Explain', action: 'explain' as AiActionType, icon: Sparkles },
                    { label: 'Debug', action: 'find-bugs' as AiActionType, icon: Bug },
                    { label: 'Improve', action: 'optimize' as AiActionType, icon: Zap },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.action}
                      type="button"
                      onClick={() => {
                        const mode: AiContextMode = 'selection';
                        setAiPendingTrigger({
                          id: createId('trig'),
                          action: item.action,
                          contextMode: mode,
                        });
                        if (window.innerWidth < 1024) setAiMobileOpen(true);
                        else setAiDesktopOpen(true);
                      }}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/12 px-2.5 text-[11px] font-medium text-violet-100 hover:bg-violet-500/25 whitespace-nowrap"
                    >
                      <Icon className="h-3 w-3 text-violet-300" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* CodeMirror 6 Luau IDE Surface */}
          <LuaCodeEditor
            ref={editorRef}
            scriptId={activeScript.id}
            value={code}
            onChange={handleCodeChange}
            onCursorChange={setCursor}
            onSaveShortcut={() => void performSave({ forceSnapshot: false })}
            onFormatShortcut={handleFormat}
            editorTheme={settings.editorTheme}
            fontSize={settings.fontSize}
            fontFamily={settings.fontFamily}
            tabSize={settings.tabSize}
            indentUsingTabs={settings.indentUsingTabs}
            wordWrap={settings.wordWrap}
            showLineNumbers={settings.showLineNumbers}
            minimap={settings.minimap}
            readOnly={isReadOnly}
          />

          {/* Collapsible Version History Drawer */}
          {versionsOpen && (
            <EditorVersionDrawer
              scriptTitle={title || activeScript.title}
              currentCode={code}
              versions={activeVersions}
              loadingCloud={loadingCloudVersions}
              isCloudConnected={Boolean(cloudUserId && isSupabaseConfigured)}
              onRefreshFromCloud={handleRefreshVersionsFromCloud}
              onRestoreVersion={(ver) => setPendingRestoreVersion(ver)}
              onClose={() => setVersionsOpen(false)}
            />
          )}

          {/* Bottom Status Bar */}
          <footer className="glass-panel flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-[11px] text-[var(--vh-text-muted)]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
              <span>
                Ln {cursor.line}, Col {cursor.col}
                {cursor.selectionChars > 0 ? ` (${cursor.selectionChars} sel)` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span>{lineCount} lines</span>
              <span aria-hidden="true">·</span>
              <span>{charCount} chars</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Roblox Luau</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {settings.indentUsingTabs ? 'Tabs' : `Spaces: ${settings.tabSize}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">UTF-8</span>
              <span aria-hidden="true">·</span>

              {/* Save Indicator */}
              {saveStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 font-medium text-violet-300">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Saving…
                </span>
              )}
              {saveStatus === 'saved' && (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Saved
                </span>
              )}
              {saveStatus === 'unsaved' && (
                <span className="inline-flex items-center gap-1 font-medium text-amber-300">
                  Unsaved Draft
                </span>
              )}
              {saveStatus === 'failed' && (
                <button
                  type="button"
                  onClick={() => void performSave({ forceSnapshot: false })}
                  className="inline-flex items-center gap-1 font-medium text-red-400 underline hover:text-red-300"
                >
                  <AlertTriangle className="h-3 w-3" />
                  Save Failed{saveErrorText ? ` (${saveErrorText})` : ''} · Retry
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="hidden text-violet-300 hover:text-violet-200 sm:inline"
              >
                Full Diff History
              </button>
            </div>
          </footer>
        </div>

        {/* Desktop Collapsible Personal AI Assistant Panel */}
        {aiDesktopOpen && (
          <div className="hidden w-[385px] shrink-0 xl:w-[420px] lg:block">
            <div className="h-[660px]">
              <AiAssistantPanel
                scriptId={activeScript.id}
                scriptTitle={title || activeScript.title}
                currentCode={code}
                hasSelection={cursor.selectionChars > 0}
                selectionCharCount={cursor.selectionChars}
                readOnly={isReadOnly}
                settings={settings}
                pendingTrigger={aiPendingTrigger}
                onConsumeTrigger={() => setAiPendingTrigger(null)}
                onGetSelectedCode={() => editorRef.current?.getSelectedText() || ''}
                onInsertAtCursor={(snippet) => editorRef.current?.insertText(snippet)}
                onReplaceSelection={(snippet) => editorRef.current?.replaceSelection(snippet)}
                onReplaceDocument={(nextDoc) => editorRef.current?.replaceDocument(nextDoc)}
                onCopyText={async (txt, label = 'Copied to clipboard') => {
                  const ok = await copyToClipboard(txt);
                  onToast(ok ? label : 'Unable to copy to clipboard', ok ? 'success' : 'error');
                }}
                onUpdateSettings={onUpdateSettings}
                onToast={onToast}
                onClose={() => setAiDesktopOpen(false)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Mobile Full-Width AI Assistant Drawer */}
      {aiMobileOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs lg:hidden">
          <div className="flex-1 sm:block" onClick={() => setAiMobileOpen(false)} />
          <div className="h-full w-full max-w-full p-2 sm:max-w-md">
            <AiAssistantPanel
              scriptId={activeScript.id}
              scriptTitle={title || activeScript.title}
              currentCode={code}
              hasSelection={cursor.selectionChars > 0}
              selectionCharCount={cursor.selectionChars}
              readOnly={isReadOnly}
              settings={settings}
              pendingTrigger={aiPendingTrigger}
              onConsumeTrigger={() => setAiPendingTrigger(null)}
              onGetSelectedCode={() => editorRef.current?.getSelectedText() || ''}
              onInsertAtCursor={(snippet) => {
                editorRef.current?.insertText(snippet);
                setAiMobileOpen(false);
              }}
              onReplaceSelection={(snippet) => {
                editorRef.current?.replaceSelection(snippet);
                setAiMobileOpen(false);
              }}
              onReplaceDocument={(nextDoc) => {
                editorRef.current?.replaceDocument(nextDoc);
                setAiMobileOpen(false);
              }}
              onCopyText={async (txt, label = 'Copied to clipboard') => {
                const ok = await copyToClipboard(txt);
                onToast(ok ? label : 'Unable to copy to clipboard', ok ? 'success' : 'error');
              }}
              onUpdateSettings={onUpdateSettings}
              onToast={onToast}
              onClose={() => setAiMobileOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Save As Modal */}
      {saveAsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveAsConfirm}
            className="glass-panel w-full max-w-md space-y-4 rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[var(--vh-text)]">
                Save Script As Copy
              </h3>
              <button
                type="button"
                onClick={() => setSaveAsOpen(false)}
                className="rounded-lg p-1 text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
                New Script Title
              </label>
              <input
                type="text"
                autoFocus
                required
                value={saveAsTitle}
                onChange={(e) => setSaveAsTitle(e.target.value)}
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--vh-text)]">
              <span>Save into Private Vault</span>
              <input
                type="checkbox"
                checked={saveAsVault}
                onChange={(e) => setSaveAsVault(e.target.checked)}
                className="h-4 w-4 accent-violet-500"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSaveAsOpen(false)}
                className="rounded-xl border border-[var(--vh-border)] px-4 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="accent-glow-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Check className="h-3.5 w-3.5" />
                Create Copy
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Close Tab with Unsaved Edits */}
      {pendingTabCloseId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel w-full max-w-md space-y-4 rounded-2xl p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold text-[var(--vh-text)]">
              Unsaved Edits in Tab
            </h3>
            <p className="text-sm text-[var(--vh-text-muted)]">
              Save your changes before closing this tab, or discard the unsaved draft?
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingTabCloseId(null)}
                className="rounded-xl border border-[var(--vh-border)] px-3.5 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = pendingTabCloseId;
                  setPendingTabCloseId(null);
                  clearDraftForScript(id);
                  if (id === activeScript.id) {
                    setSaveStatus('saved');
                    isDirtyRef.current = false;
                  }
                  finalizeTabClose(id);
                }}
                className="rounded-xl border border-red-500/35 px-3.5 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10"
              >
                Discard Edits
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = pendingTabCloseId;
                  setPendingTabCloseId(null);
                  if (id === activeScript.id) {
                    const ok = await performSave({ forceSnapshot: false });
                    if (ok) finalizeTabClose(id);
                  } else {
                    const d = drafts[id];
                    if (d) {
                      await onUpdateScript(id, {
                        title: d.title,
                        description: d.description,
                        gameName: d.gameName,
                        category: d.category,
                        code: d.code,
                      });
                      clearDraftForScript(id);
                    }
                    finalizeTabClose(id);
                  }
                }}
                className="accent-glow-btn rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Save & Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Version Restore */}
      <ConfirmModal
        open={Boolean(pendingRestoreVersion)}
        title={
          pendingRestoreVersion
            ? `Restore Version v${pendingRestoreVersion.versionNumber}?`
            : ''
        }
        description="Your current code will be backed up as a snapshot automatically before restoring this earlier version."
        confirmLabel="Restore Version"
        onCancel={() => setPendingRestoreVersion(null)}
        onConfirm={() => {
          if (pendingRestoreVersion) {
            const restoredCode = pendingRestoreVersion.code;
            clearDraftForScript(activeScript.id);
            setCode(restoredCode);
            setBaseUpdatedAt(new Date().toISOString());
            setSaveStatus('saved');
            setRecoveredNotice(false);
            setCloudConflict(null);
            isDirtyRef.current = false;
            onRestoreVersion(pendingRestoreVersion);
            setPendingRestoreVersion(null);
          }
        }}
      />

      {/* Confirm Uploaded .lua Open in New Tab */}
      <ConfirmModal
        open={Boolean(pendingUploadDiscard)}
        title={
          pendingUploadDiscard
            ? `Import "${pendingUploadDiscard.filename}.lua" into New Tab?`
            : ''
        }
        description="Your current tab has unsaved edits. Keep them in your current tab and open the uploaded Lua file in a new tab?"
        confirmLabel="Open in New Tab"
        onCancel={() => setPendingUploadDiscard(null)}
        onConfirm={() => {
          if (pendingUploadDiscard) {
            const created = onCreateScript({
              title: pendingUploadDiscard.filename,
              description: `Imported from ${pendingUploadDiscard.filename}.lua`,
              gameName: 'Universal',
              category: 'Utility',
              tags: ['imported'],
              isVault: false,
              code: pendingUploadDiscard.content,
            });
            setOpenTabIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
            setPendingUploadDiscard(null);
            onToast(`Opened "${created.title}" in new tab`, 'success');
          }
        }}
      />
    </div>
  );
};
