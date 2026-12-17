import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Bot,
  Bug,
  Check,
  Copy,
  Eraser,
  FileCode2,
  GitCompareArrows,
  History,
  ListOrdered,
  MessageSquarePlus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type {
  AiActionType,
  AiChatMessage,
  AiContextMode,
  AiConversation,
  AiResponseStyle,
  AiSavedNote,
  VoidHubSettings,
} from '../types/voidhub';
import { askLuaAssistant } from '../lib/aiAssistant';
import { computeLineDiff } from '../utils/luaHighlighter';
import { validateAndFormatLua } from '../utils/luaFormatter';
import {
  clearAiConversationsFromLocal,
  createId,
  formatRelativeTime,
  loadAiConversationsFromLocal,
  loadAiNotesFromLocal,
  saveAiConversationsToLocal,
  saveAiNotesToLocal,
} from '../utils/storage';
import { AiMessageContent } from './AiMessageContent';

export interface AiQuickTrigger {
  id: string;
  action: AiActionType;
  contextMode: AiContextMode;
  prompt?: string;
}

interface AiAssistantPanelProps {
  scriptId: string;
  scriptTitle: string;
  currentCode: string;
  hasSelection: boolean;
  selectionCharCount: number;
  readOnly: boolean;
  settings: VoidHubSettings;
  pendingTrigger: AiQuickTrigger | null;
  onConsumeTrigger: () => void;
  onGetSelectedCode: () => string;
  onInsertAtCursor: (snippet: string) => void;
  onReplaceSelection: (snippet: string) => void;
  onReplaceDocument: (nextCode: string) => void;
  onCopyText: (text: string, label?: string) => void;
  onUpdateSettings: (patch: Partial<VoidHubSettings>) => void;
  onToast: (title: string, tone?: 'info' | 'success' | 'error') => void;
  onClose: () => void;
}

type PanelTab = 'chat' | 'history' | 'notes';

const CONVERT_PRESETS = [
  'Modern Roblox Luau with type annotations and task library',
  'Standard Lua 5.1 compatible syntax (no Luau types or compound operators)',
  'Reusable Roblox ModuleScript pattern',
];

const QUICK_PROMPT_SUGGESTIONS: Array<{ label: string; prompt: string; action: AiActionType }> = [
  {
    label: 'ModuleScript Cooldown',
    action: 'generate',
    prompt: 'Create a typed Roblox Luau ModuleScript for per-player action cooldown tracking with cleanup on PlayerRemoving.',
  },
  {
    label: 'Tween Button Hover',
    action: 'generate',
    prompt: 'Write a Roblox LocalScript helper using TweenService to animate UI button hover and click states cleanly.',
  },
  {
    label: 'Audit Remote Security',
    action: 'find-bugs',
    prompt: 'Check this script for server/client trust boundary issues, nil checks, and memory leaks.',
  },
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  scriptId,
  scriptTitle,
  currentCode,
  hasSelection,
  selectionCharCount,
  readOnly,
  settings,
  pendingTrigger,
  onConsumeTrigger,
  onGetSelectedCode,
  onInsertAtCursor,
  onReplaceSelection,
  onReplaceDocument,
  onCopyText,
  onUpdateSettings,
  onToast,
  onClose,
}) => {
  const [panelTab, setPanelTab] = useState<PanelTab>('chat');
  const [contextMode, setContextMode] = useState<AiContextMode>(
    hasSelection ? 'selection' : 'file'
  );
  const [promptInput, setPromptInput] = useState('');
  const [convertOpen, setConvertOpen] = useState(false);
  const [convertTarget, setConvertTarget] = useState(CONVERT_PRESETS[0]);
  const [showQuickPrefs, setShowQuickPrefs] = useState(false);

  const [conversations, setConversations] = useState<AiConversation[]>(() =>
    settings.aiSaveHistory ? loadAiConversationsFromLocal() : []
  );
  const [activeConvId, setActiveConvId] = useState<string>(() => {
    const initial = settings.aiSaveHistory ? loadAiConversationsFromLocal() : [];
    return initial[0]?.id || createId('ai_conv');
  });
  const [notes, setNotes] = useState<AiSavedNote[]>(() => loadAiNotesFromLocal());

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastBackendUsed, setLastBackendUsed] = useState<string | null>(null);

  const [retryState, setRetryState] = useState<{
    action: AiActionType;
    contextMode: AiContextMode;
    prompt: string;
    codeContext: string;
    convertTarget?: string;
    convId: string;
  } | null>(null);

  // Pending Diff Review state (never overwrite editor contents without explicit confirmation)
  const [pendingDiff, setPendingDiff] = useState<{
    proposedCode: string;
    originalCode: string;
    mode: 'selection' | 'file';
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeConversation: AiConversation = useMemo(() => {
    return (
      conversations.find((c) => c.id === activeConvId) || {
        id: activeConvId,
        title: `Chat · ${scriptTitle}`,
        scriptId,
        scriptTitle,
        updatedAt: new Date().toISOString(),
        messages: [],
      }
    );
  }, [activeConvId, conversations, scriptId, scriptTitle]);

  // Automatically prefer Selection context whenever user highlights code if they haven't picked 'none'
  useEffect(() => {
    if (hasSelection && contextMode === 'file') {
      setContextMode('selection');
    } else if (!hasSelection && contextMode === 'selection') {
      setContextMode('file');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSelection]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeConversation.messages.length, isLoading]);

  // Persist private conversations only when aiSaveHistory is enabled
  useEffect(() => {
    if (settings.aiSaveHistory) {
      saveAiConversationsToLocal(conversations);
    }
  }, [conversations, settings.aiSaveHistory]);

  // Persist private saved notes
  useEffect(() => {
    saveAiNotesToLocal(notes);
  }, [notes]);

  const upsertConversationMessages = (
    convId: string,
    titleHint: string,
    updater: (prevMessages: AiChatMessage[]) => AiChatMessage[]
  ) => {
    const now = new Date().toISOString();
    setConversations((prev) => {
      const existing = prev.find((c) => c.id === convId);
      const nextMessages = updater(existing?.messages || []);
      const updatedConv: AiConversation = {
        id: convId,
        title:
          existing && existing.messages.length > 0
            ? existing.title
            : titleHint.slice(0, 64) || `Chat · ${scriptTitle}`,
        scriptId,
        scriptTitle,
        updatedAt: now,
        messages: nextMessages,
      };
      const others = prev.filter((c) => c.id !== convId);
      return [updatedConv, ...others].slice(0, 25);
    });
  };

  const executeRequest = async (opts: {
    action: AiActionType;
    mode: AiContextMode;
    promptText: string;
    explicitCode?: string;
    convertTo?: string;
    skipUserBubble?: boolean;
    targetConvId?: string;
  }) => {
    if (!settings.aiEnabled) {
      onToast('AI Assistant is disabled in Settings.', 'info');
      return;
    }
    if (isLoading) return;

    const convId = opts.targetConvId || activeConvId;
    const selectedSnippet = opts.explicitCode ?? onGetSelectedCode();
    let codeContext = '';
    if (opts.mode === 'selection') {
      codeContext = selectedSnippet || currentCode;
    } else if (opts.mode === 'file') {
      codeContext = currentCode;
    }

    const effectiveMode: AiContextMode =
      opts.mode === 'selection' && !selectedSnippet && currentCode
        ? 'file'
        : opts.mode;

    if (
      (opts.action === 'explain' ||
        opts.action === 'explain-lines' ||
        opts.action === 'find-bugs' ||
        opts.action === 'fix' ||
        opts.action === 'optimize' ||
        opts.action === 'convert') &&
      !codeContext.trim() &&
      !opts.promptText.trim()
    ) {
      setErrorMessage('Select code or open a non-empty Lua script to analyze.');
      return;
    }

    if ((opts.action === 'chat' || opts.action === 'generate') && !opts.promptText.trim()) {
      textareaRef.current?.focus();
      onToast('Type your prompt or coding instruction first.', 'info');
      return;
    }

    // Optional deterministic syntax pre-check when finding bugs / fixing code
    let syntaxCheckNote = '';
    if ((opts.action === 'find-bugs' || opts.action === 'fix') && codeContext.trim()) {
      const check = validateAndFormatLua(codeContext, {
        tabSize: settings.tabSize,
        useTabs: settings.indentUsingTabs,
      });
      if (!check.ok && 'error' in check) {
        syntaxCheckNote = `Client Lua parser flagged syntax error: ${check.error}`;
      }
    }

    const actionDisplayLabel: Record<AiActionType, string> = {
      chat: opts.promptText.trim(),
      explain: opts.promptText.trim() || 'Explain this Lua code in simple terms.',
      'explain-lines':
        opts.promptText.trim() || 'Explain this Lua code line by line.',
      'find-bugs':
        opts.promptText.trim() || 'Find syntax errors and logical bugs in this code.',
      fix:
        opts.promptText.trim() || 'Fix bugs in this code and return corrected Lua.',
      generate: opts.promptText.trim(),
      optimize:
        opts.promptText.trim() || 'Optimize this Lua code for readability and performance.',
      convert:
        opts.promptText.trim() ||
        `Convert this code (${opts.convertTo || convertTarget}).`,
    };

    const existingMsgs =
      conversations.find((c) => c.id === convId)?.messages || [];
    const historyForApi = existingMsgs
      .filter((m) => !m.error)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    if (!opts.skipUserBubble) {
      const userMsg: AiChatMessage = {
        id: createId('msg'),
        role: 'user',
        action: opts.action,
        contextMode: effectiveMode,
        contextSnippet: codeContext ? codeContext.slice(0, 180) : undefined,
        text: actionDisplayLabel[opts.action],
        createdAt: new Date().toISOString(),
      };
      upsertConversationMessages(convId, actionDisplayLabel[opts.action], (prev) => [
        ...prev,
        userMsg,
      ]);
      if (opts.action === 'chat' || opts.action === 'generate') {
        setPromptInput('');
      }
    }

    setErrorMessage(null);
    setRetryState({
      action: opts.action,
      contextMode: effectiveMode,
      prompt: opts.promptText,
      codeContext,
      convertTarget: opts.convertTo || convertTarget,
      convId,
    });
    setIsLoading(true);
    setPanelTab('chat');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await askLuaAssistant({
        action: opts.action,
        contextMode: effectiveMode,
        responseStyle: settings.aiResponseStyle,
        includeExplanations: settings.aiIncludeExplanations,
        prompt: opts.promptText,
        codeContext,
        fileName: scriptTitle,
        convertTarget: opts.action === 'convert' ? opts.convertTo || convertTarget : undefined,
        syntaxCheckNote,
        history: historyForApi,
        signal: controller.signal,
      });

      const assistantMsg: AiChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        action: opts.action,
        text: result.text,
        createdAt: new Date().toISOString(),
      };

      upsertConversationMessages(convId, actionDisplayLabel[opts.action], (prev) => [
        ...prev,
        assistantMsg,
      ]);
      setRetryState(null);
      setLastBackendUsed(result.backend === 'supabase-edge' ? 'Supabase Edge' : 'Server API');
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setErrorMessage('AI request cancelled.');
      } else {
        const msg =
          err instanceof Error ? err.message : 'Unable to get response from AI assistant.';
        setErrorMessage(msg);
      }
    } finally {
      abortRef.current = null;
      setIsLoading(false);
    }
  };

  // Handle quick triggers initiated from EditorPage (e.g., code selection toolbar)
  useEffect(() => {
    if (!pendingTrigger) return;
    const trig = pendingTrigger;
    onConsumeTrigger();
    setContextMode(trig.contextMode);
    if (trig.action === 'chat' && !trig.prompt) {
      textareaRef.current?.focus();
      return;
    }
    void executeRequest({
      action: trig.action,
      mode: trig.contextMode,
      promptText: trig.prompt || '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingTrigger?.id]);

  const handleStartNewChat = () => {
    const nextId = createId('ai_conv');
    setActiveConvId(nextId);
    setErrorMessage(null);
    setRetryState(null);
    setPanelTab('chat');
  };

  const handleClearCurrentChat = () => {
    setConversations((prev) => prev.filter((c) => c.id !== activeConvId));
    handleStartNewChat();
    onToast('Conversation cleared', 'info');
  };

  const handleClearAllHistory = () => {
    setConversations([]);
    clearAiConversationsFromLocal();
    handleStartNewChat();
    onToast('Cleared all saved AI conversations', 'info');
  };

  const handleSaveAsNote = (msg: AiChatMessage) => {
    const firstLine = msg.text
      .split('\n')
      .map((l) => l.replace(/^[#*\-\s`]+/, '').trim())
      .find(Boolean);
    const note: AiSavedNote = {
      id: createId('note'),
      title: (firstLine || `${scriptTitle} AI Note`).slice(0, 64),
      scriptTitle,
      content: msg.text,
      createdAt: new Date().toISOString(),
    };
    setNotes((prev) => [note, ...prev]);
    onToast('Saved AI response to Private Notes', 'success');
  };

  const openDiffReview = (proposedCode: string) => {
    const selected = onGetSelectedCode();
    if (selected && hasSelection) {
      setPendingDiff({
        proposedCode,
        originalCode: selected,
        mode: 'selection',
      });
    } else {
      setPendingDiff({
        proposedCode,
        originalCode: currentCode,
        mode: 'file',
      });
    }
  };

  const diffLines = useMemo(() => {
    if (!pendingDiff) return [];
    return computeLineDiff(pendingDiff.originalCode, pendingDiff.proposedCode);
  }, [pendingDiff]);

  return (
    <aside
      aria-label="Personal AI Lua Assistant"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/95 shadow-2xl backdrop-blur-md"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--vh-border)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-purple-500 text-white shadow-sm shadow-violet-600/30">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-display text-xs font-semibold text-[var(--vh-text)]">
              Lua AI Assistant
            </h2>
            <p className="truncate text-[10px] text-[var(--vh-text-muted)]">
              Private Luau Copilot{lastBackendUsed ? ` · ${lastBackendUsed}` : ''}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleStartNewChat}
            title="New Conversation"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:border-[var(--vh-border-strong)] hover:text-[var(--vh-text)]"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowQuickPrefs((v) => !v)}
            title="AI Preferences"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              showQuickPrefs
                ? 'border-[var(--vh-accent)] bg-[var(--vh-accent)]/20 text-violet-200'
                : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs: Chat / History / Notes */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--vh-border)] bg-white/[0.02] px-3 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPanelTab('chat')}
            className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              panelTab === 'chat'
                ? 'bg-[var(--vh-accent)]/20 text-violet-200'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            Assistant
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('history')}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              panelTab === 'history'
                ? 'bg-[var(--vh-accent)]/20 text-violet-200'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            <History className="h-3 w-3" />
            <span>Recent ({conversations.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('notes')}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              panelTab === 'notes'
                ? 'bg-[var(--vh-accent)]/20 text-violet-200'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            <Bookmark className="h-3 w-3" />
            <span>Notes ({notes.length})</span>
          </button>
        </div>

        {panelTab === 'chat' && activeConversation.messages.length > 0 && (
          <button
            type="button"
            onClick={handleClearCurrentChat}
            title="Clear current chat"
            className="inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[11px] text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-red-300 whitespace-nowrap"
          >
            <Eraser className="h-3 w-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Quick Inline AI Preferences Popover */}
      {showQuickPrefs && (
        <div className="space-y-2.5 border-b border-[var(--vh-border)] bg-black/25 p-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-[var(--vh-text-muted)]">
                Response Style
              </label>
              <select
                value={settings.aiResponseStyle}
                onChange={(e) =>
                  onUpdateSettings({ aiResponseStyle: e.target.value as AiResponseStyle })
                }
                className="min-h-[34px] w-full rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              >
                <option value="short">Short</option>
                <option value="balanced">Balanced</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
            <div className="flex flex-col justify-end gap-1.5">
              <label className="flex cursor-pointer items-center justify-between text-[11px] text-[var(--vh-text)]">
                <span>Code Explanations</span>
                <input
                  type="checkbox"
                  checked={settings.aiIncludeExplanations}
                  onChange={(e) =>
                    onUpdateSettings({ aiIncludeExplanations: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-violet-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-[11px] text-[var(--vh-text)]">
                <span>Save History</span>
                <input
                  type="checkbox"
                  checked={settings.aiSaveHistory}
                  onChange={(e) => onUpdateSettings({ aiSaveHistory: e.target.checked })}
                  className="h-3.5 w-3.5 accent-violet-500"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 1: CHAT */}
      {panelTab === 'chat' && (
        <>
          {/* Context Scope & Quick Coding Actions */}
          <div className="space-y-2 border-b border-[var(--vh-border)] p-3">
            {/* Context Selector */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium text-[var(--vh-text-muted)]">
                Context
              </span>
              <div className="flex items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] p-0.5">
                <button
                  type="button"
                  onClick={() => setContextMode('selection')}
                  disabled={!hasSelection}
                  title={
                    hasSelection
                      ? `Use ${selectionCharCount} selected characters`
                      : 'Highlight code in the editor to enable selection mode'
                  }
                  className={`rounded-md px-2 py-1 text-[10px] font-medium whitespace-nowrap transition-colors disabled:opacity-40 ${
                    contextMode === 'selection'
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  Selection{hasSelection ? ` (${selectionCharCount})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setContextMode('file')}
                  className={`rounded-md px-2 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                    contextMode === 'file'
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  Current File
                </button>
                <button
                  type="button"
                  onClick={() => setContextMode('none')}
                  className={`rounded-md px-2 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                    contextMode === 'none'
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  No Code
                </button>
              </div>
            </div>

            {/* Functional Action Buttons */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={isLoading || !settings.aiEnabled}
                onClick={() =>
                  void executeRequest({
                    action: 'explain',
                    mode: contextMode === 'none' ? 'file' : contextMode,
                    promptText: promptInput.trim(),
                  })
                }
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-white/[0.03] px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50 hover:bg-violet-500/10 disabled:opacity-45 whitespace-nowrap"
              >
                <Sparkles className="h-3 w-3 text-violet-400" />
                <span>Explain</span>
              </button>

              <button
                type="button"
                disabled={isLoading || !settings.aiEnabled}
                onClick={() =>
                  void executeRequest({
                    action: 'explain-lines',
                    mode: contextMode === 'none' ? 'file' : contextMode,
                    promptText: promptInput.trim(),
                  })
                }
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-white/[0.03] px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50 hover:bg-violet-500/10 disabled:opacity-45 whitespace-nowrap"
              >
                <ListOrdered className="h-3 w-3 text-violet-400" />
                <span>Line by Line</span>
              </button>

              <button
                type="button"
                disabled={isLoading || !settings.aiEnabled}
                onClick={() =>
                  void executeRequest({
                    action: 'find-bugs',
                    mode: contextMode === 'none' ? 'file' : contextMode,
                    promptText: promptInput.trim(),
                  })
                }
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-white/[0.03] px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50 hover:bg-violet-500/10 disabled:opacity-45 whitespace-nowrap"
              >
                <Bug className="h-3 w-3 text-amber-300" />
                <span>Find Bugs</span>
              </button>

              <button
                type="button"
                disabled={isLoading || !settings.aiEnabled}
                onClick={() =>
                  void executeRequest({
                    action: 'fix',
                    mode: contextMode === 'none' ? 'file' : contextMode,
                    promptText: promptInput.trim(),
                  })
                }
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-white/[0.03] px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50 hover:bg-violet-500/10 disabled:opacity-45 whitespace-nowrap"
              >
                <Wrench className="h-3 w-3 text-emerald-300" />
                <span>Fix Code</span>
              </button>

              <button
                type="button"
                disabled={isLoading || !settings.aiEnabled}
                onClick={() => {
                  if (!promptInput.trim()) {
                    setContextMode('none');
                    setPromptInput('Generate a Roblox Luau ');
                    textareaRef.current?.focus();
                    return;
                  }
                  void executeRequest({
                    action: 'generate',
                    mode: contextMode,
                    promptText: promptInput.trim(),
                  });
                }}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-white/[0.03] px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50 hover:bg-violet-500/10 disabled:opacity-45 whitespace-nowrap"
              >
                <Wand2 className="h-3 w-3 text-violet-300" />
                <span>Generate</span>
              </button>

              <button
                type="button"
                disabled={isLoading || !settings.aiEnabled}
                onClick={() =>
                  void executeRequest({
                    action: 'optimize',
                    mode: contextMode === 'none' ? 'file' : contextMode,
                    promptText: promptInput.trim(),
                  })
                }
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-white/[0.03] px-2 text-[11px] font-medium text-[var(--vh-text)] hover:border-violet-400/50 hover:bg-violet-500/10 disabled:opacity-45 whitespace-nowrap"
              >
                <Zap className="h-3 w-3 text-violet-300" />
                <span>Optimize</span>
              </button>

              <button
                type="button"
                disabled={isLoading || !settings.aiEnabled}
                onClick={() => setConvertOpen((v) => !v)}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2 text-[11px] font-medium whitespace-nowrap ${
                  convertOpen
                    ? 'border-violet-400 bg-violet-500/20 text-violet-100'
                    : 'border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text)] hover:border-violet-400/50'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3 text-violet-300" />
                <span>Convert</span>
              </button>
            </div>

            {convertOpen && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg)] p-2">
                <select
                  aria-label="Convert target style"
                  value={convertTarget}
                  onChange={(e) => setConvertTarget(e.target.value)}
                  className="min-h-[32px] min-w-0 flex-1 rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-2 text-[11px] text-[var(--vh-text)] focus:outline-none"
                >
                  {CONVERT_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    setConvertOpen(false);
                    void executeRequest({
                      action: 'convert',
                      mode: contextMode === 'none' ? 'file' : contextMode,
                      promptText: promptInput.trim(),
                      convertTo: convertTarget,
                    });
                  }}
                  className="accent-glow-btn min-h-[32px] shrink-0 rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap"
                >
                  Run Convert
                </button>
              </div>
            )}
          </div>

          {/* Conversation Messages Viewport */}
          <div
            ref={chatScrollRef}
            className="flex-1 space-y-3 overflow-y-auto p-3.5"
          >
            {!settings.aiEnabled ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-4 text-center text-xs text-amber-100">
                <p className="font-semibold">AI Assistant is Paused</p>
                <p className="mt-1 text-amber-100/80">
                  Enable the assistant below or inside VOIDHUB Settings to resume coding help.
                </p>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ aiEnabled: true })}
                  className="accent-glow-btn mt-3 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                >
                  Enable AI Assistant
                </button>
              </div>
            ) : activeConversation.messages.length === 0 ? (
              <div className="space-y-3 py-2">
                <div className="rounded-2xl border border-[var(--vh-border)] bg-white/[0.02] p-3.5">
                  <p className="font-display text-xs font-semibold text-[var(--vh-text)]">
                    Personal Roblox Luau Copilot
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--vh-text-muted)]">
                    Select code or use the active script tab to explain logic, hunt down bugs, optimize performance, or generate new Roblox Studio modules. Edits are always previewed before applying.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--vh-text-muted)]">
                    Starter prompts
                  </p>
                  {QUICK_PROMPT_SUGGESTIONS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() =>
                        void executeRequest({
                          action: item.action,
                          mode: item.action === 'find-bugs' ? 'file' : 'none',
                          promptText: item.prompt,
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] px-3 py-2 text-left text-xs text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-violet-500/10"
                    >
                      <span className="font-medium">{item.label}</span>
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeConversation.messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[96%] rounded-2xl border px-3.5 py-2.5 ${
                        isUser
                          ? 'border-violet-500/35 bg-violet-600/20 text-[var(--vh-text)]'
                          : 'border-[var(--vh-border)] bg-[var(--vh-bg)]/85 text-[var(--vh-text)]'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-3 text-[10px] text-[var(--vh-text-muted)]">
                        <span className="font-medium text-violet-300">
                          {isUser ? 'You' : 'VOIDHUB AI'}
                          {msg.contextMode === 'selection'
                            ? ' · Selection'
                            : msg.contextMode === 'file'
                              ? ' · Current file'
                              : ''}
                        </span>
                        <span className="tabular-nums">
                          {formatRelativeTime(msg.createdAt)}
                        </span>
                      </div>

                      {isUser ? (
                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                          {msg.text}
                        </p>
                      ) : (
                        <>
                          <AiMessageContent
                            text={msg.text}
                            hasSelection={hasSelection}
                            readOnly={readOnly}
                            onCopyCode={(code) => onCopyText(code, 'Lua snippet copied')}
                            onInsertAtCursor={(code) => {
                              onInsertAtCursor(code);
                              onToast('Inserted snippet at cursor', 'success');
                            }}
                            onReviewReplace={openDiffReview}
                          />

                          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-2">
                            <button
                              type="button"
                              onClick={() => onCopyText(msg.text, 'Copied AI response')}
                              className="inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[10px] font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                            >
                              <Copy className="h-3 w-3" />
                              <span>Copy Response</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveAsNote(msg)}
                              className="inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[10px] font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-violet-300"
                            >
                              <Bookmark className="h-3 w-3" />
                              <span>Save Private Note</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isLoading && (
              <div className="flex items-start">
                <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--vh-border)] bg-[var(--vh-bg)]/90 px-3.5 py-2.5 text-xs text-violet-200">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-violet-400" />
                  <span>Analyzing Luau code…</span>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="ml-1 rounded px-1.5 py-0.5 text-[10px] text-[var(--vh-text-muted)] hover:bg-white/10 hover:text-white"
                  >
                    Stop
                  </button>
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="rounded-xl border border-red-500/35 bg-red-950/40 p-3 text-xs text-red-100">
                <p className="leading-relaxed">{errorMessage}</p>
                {retryState && (
                  <button
                    type="button"
                    onClick={() =>
                      void executeRequest({
                        action: retryState.action,
                        mode: retryState.contextMode,
                        promptText: retryState.prompt,
                        explicitCode: retryState.codeContext,
                        convertTo: retryState.convertTarget,
                        skipUserBubble: true,
                        targetConvId: retryState.convId,
                      })
                    }
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-900/40 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-900/60"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry Failed Request
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executeRequest({
                action: 'chat',
                mode: contextMode,
                promptText: promptInput.trim(),
              });
            }}
            className="border-t border-[var(--vh-border)] bg-[var(--vh-bg)]/70 p-3"
          >
            <div className="flex flex-col gap-2">
              <textarea
                ref={textareaRef}
                rows={2}
                disabled={!settings.aiEnabled || isLoading}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void executeRequest({
                      action: 'chat',
                      mode: contextMode,
                      promptText: promptInput.trim(),
                    });
                  }
                }}
                placeholder="Ask a Lua / Roblox Luau question or follow-up…"
                aria-label="Ask Lua AI Assistant"
                className="w-full resize-none rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-xs text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none disabled:opacity-50"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-[var(--vh-text-subtle)]">
                  Enter to send · Shift+Enter newline
                </span>
                <button
                  type="submit"
                  disabled={!settings.aiEnabled || isLoading || !promptInput.trim()}
                  className="accent-glow-btn inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Ask AI</span>
                </button>
              </div>
            </div>
          </form>
        </>
      )}

      {/* VIEW 2: RECENT PRIVATE CONVERSATIONS */}
      {panelTab === 'history' && (
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--vh-text-muted)]">
              {settings.aiSaveHistory
                ? 'Private conversations (stored locally)'
                : 'History saving is off (session only)'}
            </span>
            {conversations.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllHistory}
                className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/10"
              >
                <Trash2 className="h-3 w-3" />
                Clear All
              </button>
            )}
          </div>

          {conversations.length === 0 ? (
            <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-6 text-center text-xs text-[var(--vh-text-muted)]">
              No recent AI conversations yet. Ask a question in the Assistant tab to begin.
            </div>
          ) : (
            conversations.map((conv) => {
              const isActive = conv.id === activeConvId;
              return (
                <div
                  key={conv.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition-colors ${
                    isActive
                      ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/12'
                      : 'border-[var(--vh-border)] bg-white/[0.02] hover:border-[var(--vh-border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConvId(conv.id);
                      setErrorMessage(null);
                      setPanelTab('chat');
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-semibold text-[var(--vh-text)]">
                      {conv.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--vh-text-muted)] tabular-nums">
                      {conv.messages.length} msgs · {formatRelativeTime(conv.updatedAt)}
                      {conv.scriptTitle ? ` · ${conv.scriptTitle}` : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConversations((prev) => prev.filter((c) => c.id !== conv.id))
                    }
                    aria-label="Delete conversation"
                    className="rounded-lg p-1.5 text-[var(--vh-text-muted)] hover:bg-white/10 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* VIEW 3: SAVED PRIVATE NOTES */}
      {panelTab === 'notes' && (
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
          <p className="text-xs text-[var(--vh-text-muted)]">
            Private saved AI notes stay on your device and are never shared publicly.
          </p>

          {notes.length === 0 ? (
            <div className="rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-6 text-center text-xs text-[var(--vh-text-muted)]">
              No saved notes yet. Click <strong>Save Private Note</strong> under any AI response.
            </div>
          ) : (
            notes.map((note) => (
              <div
                key={note.id}
                className="space-y-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--vh-text)]">
                      {note.title}
                    </p>
                    <p className="text-[10px] text-[var(--vh-text-muted)] tabular-nums">
                      {note.scriptTitle ? `${note.scriptTitle} · ` : ''}
                      {formatRelativeTime(note.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotes((prev) => prev.filter((n) => n.id !== note.id))}
                    aria-label="Delete private note"
                    className="rounded-lg p-1 text-[var(--vh-text-muted)] hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="max-h-48 overflow-y-auto rounded-lg border border-white/5 bg-[var(--vh-bg)] p-2">
                  <AiMessageContent
                    text={note.content}
                    hasSelection={hasSelection}
                    readOnly={readOnly}
                    onCopyCode={(c) => onCopyText(c, 'Note code copied')}
                    onInsertAtCursor={(c) => {
                      onInsertAtCursor(c);
                      onToast('Inserted snippet from note', 'success');
                    }}
                    onReviewReplace={openDiffReview}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Before / After Diff Review Modal (Explicit confirmation before replacing editor code) */}
      {pendingDiff && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--vh-border)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <GitCompareArrows className="h-4 w-4 text-violet-400" />
                <div>
                  <h3 className="font-display text-sm font-semibold text-[var(--vh-text)]">
                    Review Proposed Lua Changes
                  </h3>
                  <p className="text-[11px] text-[var(--vh-text-muted)]">
                    Target:{' '}
                    {pendingDiff.mode === 'selection'
                      ? 'Currently Selected Code'
                      : `Full File (${scriptTitle})`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingDiff(null)}
                className="rounded-lg p-1 text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[var(--vh-code-bg)] p-3 font-mono text-xs leading-relaxed">
              {diffLines.map((line, i) => (
                <div
                  key={i}
                  className={`flex gap-2 px-2 py-0.5 whitespace-pre ${
                    line.type === 'added'
                      ? 'bg-emerald-500/15 text-emerald-200'
                      : line.type === 'removed'
                        ? 'bg-red-500/15 text-red-200 line-through decoration-red-400/60'
                        : 'text-[#b7b0d0]'
                  }`}
                >
                  <span className="w-4 shrink-0 select-none text-center font-bold">
                    {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                  </span>
                  <span>{line.text || ' '}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vh-border)] px-5 py-3.5">
              <span className="text-[11px] text-[var(--vh-text-muted)]">
                Review carefully — nothing changes until you confirm.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDiff(null)}
                  className="min-h-[38px] rounded-xl border border-[var(--vh-border)] px-3.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingDiff.mode === 'selection') {
                      onReplaceSelection(pendingDiff.proposedCode);
                      onToast('Applied changes to selected code', 'success');
                    } else {
                      onReplaceDocument(pendingDiff.proposedCode);
                      onToast('Applied AI changes to script', 'success');
                    }
                    setPendingDiff(null);
                  }}
                  className="accent-glow-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    {pendingDiff.mode === 'selection' ? 'Apply to Selection' : 'Apply to File'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
