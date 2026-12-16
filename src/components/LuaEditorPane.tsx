import React, { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type BeforeMount } from '@monaco-editor/react';
import { Monitor, Smartphone } from 'lucide-react';
import type { EditorEngine, ThemeId } from '../types/voidhub';
import { tokenizeLuaLine } from '../utils/luaHighlighter';
import { TOKEN_CLASSES } from './LuaCodePreview';

interface LuaEditorPaneProps {
  value: string;
  onChange: (nextCode: string) => void;
  engine: EditorEngine;
  onEngineChange: (engine: EditorEngine) => void;
  theme: ThemeId;
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
}

const ROBLOX_SNIPPETS = [
  { label: 'GetService', code: 'local Players = game:GetService("Players")\n' },
  { label: 'LocalPlayer', code: 'local LocalPlayer = Players.LocalPlayer\n' },
  { label: 'task.spawn', code: 'task.spawn(function()\n  \nend)\n' },
  { label: 'RenderStepped', code: 'RunService.RenderStepped:Connect(function(dt)\n  \nend)\n' },
  { label: 'Instance.new', code: 'local part = Instance.new("Part")\npart.Parent = workspace\n' },
  { label: 'pcall', code: 'local ok, err = pcall(function()\n  \nend)\n' },
];

const handleMonacoMount: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('voidhub-obsidian', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6e678c', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c084fc', fontStyle: 'bold' },
      { token: 'string', foreground: 'a5f3fc' },
      { token: 'number', foreground: 'f9a8d4' },
      { token: 'delimiter', foreground: 'a78bfa' },
      { token: 'identifier', foreground: 'e4e0f5' },
    ],
    colors: {
      'editor.background': '#090710',
      'editor.foreground': '#e4e0f5',
      'editorLineNumber.foreground': '#524b70',
      'editorLineNumber.activeForeground': '#c084fc',
      'editor.selectionBackground': '#6d28d955',
      'editor.lineHighlightBackground': '#16112880',
      'editorCursor.foreground': '#a855f7',
      'editorWidget.background': '#0e0a18',
      'editorWidget.border': '#2e244d',
    },
  });

  monaco.editor.defineTheme('voidhub-mist', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7c7399', fontStyle: 'italic' },
      { token: 'keyword', foreground: '7c3aed', fontStyle: 'bold' },
      { token: 'string', foreground: '0e7490' },
      { token: 'number', foreground: 'be185d' },
    ],
    colors: {
      'editor.background': '#fbfaff',
      'editor.foreground': '#161124',
      'editorLineNumber.foreground': '#9d93bd',
      'editorLineNumber.activeForeground': '#6d28d9',
      'editor.selectionBackground': '#ddd6fe',
      'editor.lineHighlightBackground': '#f3efff',
      'editorCursor.foreground': '#7c3aed',
    },
  });
};

export const LuaEditorPane: React.FC<LuaEditorPaneProps> = ({
  value,
  onChange,
  engine,
  onEngineChange,
  theme,
  fontSize,
  tabSize,
  wordWrap,
  minimap,
}) => {
  const [monacoFailed, setMonacoFailed] = useState(false);
  const [monacoReady, setMonacoReady] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const useMonaco = engine === 'monaco' && !monacoFailed;

  // Automatically fallback if Monaco CDN cannot load (e.g. offline mode) within 4.5s
  useEffect(() => {
    if (!useMonaco || monacoReady) return;
    const timer = window.setTimeout(() => {
      if (!monacoReady) {
        setMonacoFailed(true);
      }
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [useMonaco, monacoReady]);

  const lines = useMemo(() => value.replace(/\r\n/g, '\n').split('\n'), [value]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = ta.scrollTop;
      highlightRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const insertAtCursor = (snippet: string) => {
    const ta = textareaRef.current;
    if (!ta) {
      onChange(value + (value.endsWith('\n') || !value ? '' : '\n') + snippet);
      return;
    }
    const start = ta.selectionStart ?? value.length;
    const end = ta.selectionEnd ?? value.length;
    const next = value.slice(0, start) + snippet + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      ta.focus();
      const cursor = start + snippet.length;
      ta.setSelectionRange(cursor, cursor);
    });
  };

  const handleTouchKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      insertAtCursor(' '.repeat(tabSize));
    }
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--vh-border)] bg-[var(--vh-code-bg)]">
      {/* Engine Switch & Mobile Roblox Snippet Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2">
        <div className="flex items-center gap-1 rounded-lg border border-[var(--vh-border)] bg-[var(--vh-code-bg)] p-0.5">
          <button
            type="button"
            onClick={() => {
              setMonacoFailed(false);
              onEngineChange('monaco');
            }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              useMonaco
                ? 'bg-[var(--vh-accent)] text-white'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            Monaco IDE
          </button>
          <button
            type="button"
            onClick={() => onEngineChange('touch')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              !useMonaco
                ? 'bg-[var(--vh-accent)] text-white'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Offline / Touch
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
          {!useMonaco &&
            ROBLOX_SNIPPETS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => insertAtCursor(s.code)}
                className="rounded-md border border-[var(--vh-border)] bg-white/5 px-2 py-1 font-mono text-[11px] text-[#d8b4fe] transition-colors hover:border-[var(--vh-border-strong)] hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                + {s.label}
              </button>
            ))}
          {monacoFailed && engine === 'monaco' && (
            <span className="text-xs text-amber-400 whitespace-nowrap">
              Offline fallback active
            </span>
          )}
        </div>
      </div>

      {/* Editor Surface */}
      {useMonaco ? (
        <div className="h-[460px] w-full sm:h-[540px]">
          <Editor
            height="100%"
            language="lua"
            value={value}
            theme={theme === 'amethyst-mist' ? 'voidhub-mist' : 'voidhub-obsidian'}
            beforeMount={handleMonacoMount}
            onMount={() => setMonacoReady(true)}
            onChange={(val) => onChange(val ?? '')}
            loading={
              <div className="flex h-full items-center justify-center text-sm text-[var(--vh-text-muted)]">
                Loading Monaco Lua editor…
              </div>
            }
            options={{
              fontSize,
              tabSize,
              insertSpaces: true,
              wordWrap: wordWrap ? 'on' : 'off',
              minimap: { enabled: minimap },
              fontFamily: '"JetBrains Mono", ui-monospace, monospace',
              fontLigatures: true,
              smoothScrolling: true,
              padding: { top: 14, bottom: 14 },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              renderLineHighlight: 'line',
              cursorBlinking: 'smooth',
            }}
          />
        </div>
      ) : (
        <div className="relative flex h-[460px] w-full overflow-hidden bg-[var(--vh-code-bg)] text-[#e4e0f5] sm:h-[540px]">
          {/* Line numbers gutter */}
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-11 shrink-0 select-none overflow-hidden border-r border-white/10 bg-black/25 py-3.5 pr-2.5 text-right font-mono text-[#5b537a] tabular-nums"
            style={{ fontSize: `${fontSize}px`, lineHeight: '1.6' }}
          >
            {lines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>

          {/* Layered Syntax Highlighter + Native Textarea for flawless mobile/offline editing */}
          <div className="relative flex-1 overflow-hidden">
            <div
              ref={highlightRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden p-3.5 font-mono"
              style={{
                fontSize: `${fontSize}px`,
                lineHeight: '1.6',
                whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
                wordBreak: wordWrap ? 'break-word' : 'normal',
              }}
            >
              {lines.map((line, idx) => {
                const tokens = tokenizeLuaLine(line);
                return (
                  <div key={idx} className="min-h-[1.6em]">
                    {tokens.length === 0 ? (
                      ' '
                    ) : (
                      tokens.map((tok, tIdx) => (
                        <span key={tIdx} className={TOKEN_CLASSES[tok.type]}>
                          {tok.value}
                        </span>
                      ))
                    )}
                  </div>
                );
              })}
            </div>

            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onScroll={syncScroll}
              onKeyDown={handleTouchKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-label="Lua script code editor"
              className="absolute inset-0 h-full w-full resize-none bg-transparent p-3.5 font-mono text-transparent caret-[#c084fc] selection:bg-violet-500/35 focus:outline-none"
              style={{
                fontSize: `${fontSize}px`,
                lineHeight: '1.6',
                whiteSpace: wordWrap ? 'pre-wrap' : 'pre',
                wordBreak: wordWrap ? 'break-word' : 'normal',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
