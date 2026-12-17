import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  acceptCompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  selectAll,
  undo,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
} from '@codemirror/language';
import {
  findNext,
  findPrevious,
  highlightSelectionMatches,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search';
import { Compartment, EditorState } from '@codemirror/state';
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import {
  ArrowDown,
  ArrowUp,
  CaseSensitive,
  Regex,
  Replace,
  Search,
  X,
} from 'lucide-react';
import type { EditorFontFamily, EditorThemeId } from '../types/voidhub';
import {
  createEditorThemeExtension,
  EDITOR_THEMES,
  luauAutocompleteExtension,
  luauFoldService,
  luauStreamParser,
} from '../lib/luaLanguage';

export interface CursorMetrics {
  line: number;
  col: number;
  selectionChars: number;
}

export interface SelectionRangeInfo {
  from: number;
  to: number;
  lineStart: number;
  lineEnd: number;
  empty: boolean;
}

export interface LuaCodeEditorHandle {
  undo: () => void;
  redo: () => void;
  selectAll: () => void;
  openFind: () => void;
  openReplace: () => void;
  focus: () => void;
  insertText: (snippet: string) => void;
  getSelectedText: () => string;
  getSelectionRange: () => SelectionRangeInfo;
  replaceSelection: (snippet: string) => void;
  replaceDocument: (nextDoc: string) => void;
}

interface LuaCodeEditorProps {
  value: string;
  scriptId: string;
  onChange: (nextCode: string) => void;
  onCursorChange?: (metrics: CursorMetrics) => void;
  onSaveShortcut?: () => void;
  onFormatShortcut?: () => void;
  editorTheme: EditorThemeId;
  fontSize: number;
  fontFamily: EditorFontFamily;
  tabSize: number;
  indentUsingTabs: boolean;
  wordWrap: boolean;
  showLineNumbers: boolean;
  minimap: boolean;
  readOnly?: boolean;
}

const TOUCH_QUICK_KEYS: Array<{ label: string; insert: string }> = [
  { label: 'local ', insert: 'local ' },
  { label: '()', insert: '()' },
  { label: '{}', insert: '{}' },
  { label: '""', insert: '""' },
  { label: ' = ', insert: ' = ' },
  { label: ' -> ', insert: ' -> ' },
  { label: 'function', insert: 'function()\n  \nend' },
  { label: 'end', insert: 'end' },
];

export const LuaCodeEditor = forwardRef<LuaCodeEditorHandle, LuaCodeEditorProps>(
  (
    {
      value,
      scriptId,
      onChange,
      onCursorChange,
      onSaveShortcut,
      onFormatShortcut,
      editorTheme,
      fontSize,
      fontFamily,
      tabSize,
      indentUsingTabs,
      wordWrap,
      showLineNumbers,
      minimap,
      readOnly = false,
    },
    ref
  ) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const findInputRef = useRef<HTMLInputElement | null>(null);

    // Keep latest callbacks in refs so CodeMirror extensions never go stale
    const onChangeRef = useRef(onChange);
    const onCursorRef = useRef(onCursorChange);
    const onSaveRef = useRef(onSaveShortcut);
    const onFormatRef = useRef(onFormatShortcut);
    onChangeRef.current = onChange;
    onCursorRef.current = onCursorChange;
    onSaveRef.current = onSaveShortcut;
    onFormatRef.current = onFormatShortcut;

    // CodeMirror Compartments for glitch-free live reconfiguration
    const compartments = useMemo(
      () => ({
        theme: new Compartment(),
        tabSize: new Compartment(),
        indentUnit: new Compartment(),
        wrap: new Compartment(),
        lineNumbers: new Compartment(),
        readOnly: new Compartment(),
      }),
      []
    );

    const [searchOpen, setSearchOpen] = useState(false);
    const [replaceOpen, setReplaceOpen] = useState(false);
    const [findTerm, setFindTerm] = useState('');
    const [replaceTerm, setReplaceTerm] = useState('');
    const [caseSensitive, setCaseSensitive] = useState(false);
    const [useRegex, setUseRegex] = useState(false);
    const [matchStats, setMatchStats] = useState<{ current: number; total: number }>({
      current: 0,
      total: 0,
    });

    const openFindBar = (withReplace: boolean) => {
      const view = viewRef.current;
      if (view) {
        const sel = view.state.selection.main;
        if (!sel.empty && sel.to - sel.from < 120) {
          const selectedText = view.state.sliceDoc(sel.from, sel.to);
          if (!selectedText.includes('\n')) {
            setFindTerm(selectedText);
          }
        }
      }
      setSearchOpen(true);
      setReplaceOpen(withReplace);
      window.setTimeout(() => findInputRef.current?.focus(), 20);
    };

    const openFindRef = useRef(openFindBar);
    openFindRef.current = openFindBar;

    useImperativeHandle(ref, () => ({
      undo: () => {
        const view = viewRef.current;
        if (view) {
          undo(view);
          view.focus();
        }
      },
      redo: () => {
        const view = viewRef.current;
        if (view) {
          redo(view);
          view.focus();
        }
      },
      selectAll: () => {
        const view = viewRef.current;
        if (view) {
          selectAll(view);
          view.focus();
        }
      },
      openFind: () => openFindRef.current(false),
      openReplace: () => openFindRef.current(true),
      focus: () => viewRef.current?.focus(),
      insertText: (snippet: string) => {
        const view = viewRef.current;
        if (!view) return;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: snippet },
          selection: { anchor: sel.from + snippet.length },
        });
        view.focus();
      },
      getSelectedText: () => {
        const view = viewRef.current;
        if (!view) return '';
        const sel = view.state.selection.main;
        if (sel.empty) return '';
        return view.state.sliceDoc(sel.from, sel.to);
      },
      getSelectionRange: () => {
        const view = viewRef.current;
        if (!view) {
          return { from: 0, to: 0, lineStart: 1, lineEnd: 1, empty: true };
        }
        const sel = view.state.selection.main;
        const lineStart = view.state.doc.lineAt(sel.from).number;
        const lineEnd = view.state.doc.lineAt(sel.to).number;
        return {
          from: sel.from,
          to: sel.to,
          lineStart,
          lineEnd,
          empty: sel.empty,
        };
      },
      replaceSelection: (snippet: string) => {
        const view = viewRef.current;
        if (!view) return;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: snippet },
          selection: { anchor: sel.from, head: sel.from + snippet.length },
        });
        view.focus();
      },
      replaceDocument: (nextDoc: string) => {
        const view = viewRef.current;
        if (!view) return;
        const len = view.state.doc.length;
        view.dispatch({
          changes: { from: 0, to: len, insert: nextDoc },
          selection: { anchor: 0 },
        });
        view.focus();
      },
    }));

    const palette = EDITOR_THEMES[editorTheme] || EDITOR_THEMES['voidhub-dark'];

    // Draw lightweight Canvas Minimap synced to code & scroll
    const renderMinimap = () => {
      const canvas = minimapCanvasRef.current;
      const view = viewRef.current;
      if (!canvas || !view || !minimap) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 72;
      const height = canvas.clientHeight || 480;
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const doc = view.state.doc;
      const totalLines = Math.max(1, doc.lines);
      const lineStep = Math.max(1.5, Math.min(3, (height - 8) / totalLines));
      const scaleY = totalLines * lineStep > height - 8 ? (height - 8) / (totalLines * lineStep) : 1;

      for (let ln = 1; ln <= totalLines; ln++) {
        const text = doc.line(ln).text;
        const trimmed = text.trim();
        if (!trimmed) continue;
        const y = 4 + (ln - 1) * lineStep * scaleY;
        const leadSpaces = text.length - text.trimStart().length;
        const x = Math.min(width - 10, 4 + leadSpaces * 1.1);
        const w = Math.max(3, Math.min(width - x - 4, trimmed.length * 0.85));

        if (trimmed.startsWith('--')) {
          ctx.fillStyle = palette.comment;
        } else if (/\b(local|function|if|then|end|return|for|while)\b/.test(trimmed)) {
          ctx.fillStyle = palette.keyword;
        } else {
          ctx.fillStyle = palette.fg;
        }
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x, y, w, Math.max(1, lineStep * scaleY * 0.72));
      }

      // Draw current viewport window indicator
      ctx.globalAlpha = 1;
      const scroller = view.scrollDOM;
      const scrollFrac =
        scroller.scrollHeight > scroller.clientHeight
          ? scroller.scrollTop / scroller.scrollHeight
          : 0;
      const viewFrac = Math.min(1, scroller.clientHeight / Math.max(1, scroller.scrollHeight));
      const totalDrawnH = Math.min(height - 8, totalLines * lineStep * scaleY);
      const indicatorTop = 4 + scrollFrac * totalDrawnH;
      const indicatorH = Math.max(18, viewFrac * totalDrawnH);

      ctx.fillStyle = palette.isDark ? 'rgba(139, 92, 246, 0.22)' : 'rgba(124, 58, 237, 0.16)';
      ctx.fillRect(0, indicatorTop, width, indicatorH);
      ctx.strokeStyle = palette.isDark ? 'rgba(167, 139, 250, 0.45)' : 'rgba(109, 40, 217, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, indicatorTop + 0.5, width - 1, indicatorH - 1);
    };

    // Initialize CodeMirror instance whenever switching scriptId (gives clean isolated undo stack per tab!)
    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const customShortcuts = keymap.of([
        {
          key: 'Mod-s',
          preventDefault: true,
          run: () => {
            onSaveRef.current?.();
            return true;
          },
        },
        {
          key: 'Mod-Shift-f',
          preventDefault: true,
          run: () => {
            onFormatRef.current?.();
            return true;
          },
        },
        {
          key: 'Mod-f',
          preventDefault: true,
          run: () => {
            openFindRef.current(false);
            return true;
          },
        },
        {
          key: 'Mod-h',
          preventDefault: true,
          run: () => {
            openFindRef.current(true);
            return true;
          },
        },
        {
          key: 'Tab',
          run: acceptCompletion,
        },
        indentWithTab,
      ]);

      const state = EditorState.create({
        doc: value,
        extensions: [
          compartments.lineNumbers.of(showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
          highlightActiveLine(),
          history(),
          foldGutter({
            openText: '▾',
            closedText: '▸',
          }),
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          rectangularSelection(),
          crosshairCursor(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          highlightSelectionMatches(),
          search({ top: false }),
          luauStreamParser,
          luauFoldService,
          luauAutocompleteExtension,
          compartments.tabSize.of(EditorState.tabSize.of(tabSize)),
          compartments.indentUnit.of(indentUnit.of(indentUsingTabs ? '\t' : ' '.repeat(tabSize))),
          compartments.wrap.of(wordWrap ? EditorView.lineWrapping : []),
          compartments.readOnly.of(EditorState.readOnly.of(readOnly)),
          compartments.theme.of(createEditorThemeExtension(editorTheme, fontSize, fontFamily)),
          keymap.of([
            ...closeBracketsKeymap,
            ...completionKeymap,
            ...foldKeymap,
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          customShortcuts,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
            if (update.docChanged || update.selectionSet) {
              const sel = update.state.selection.main;
              const lineObj = update.state.doc.lineAt(sel.head);
              onCursorRef.current?.({
                line: lineObj.number,
                col: sel.head - lineObj.from + 1,
                selectionChars: Math.abs(sel.to - sel.from),
              });
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: host,
      });

      viewRef.current = view;

      // Initial cursor telemetry
      const initLine = view.state.doc.lineAt(0);
      onCursorRef.current?.({
        line: initLine.number,
        col: 1,
        selectionChars: 0,
      });

      const onScroll = () => renderMinimap();
      view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
      renderMinimap();

      return () => {
        view.scrollDOM.removeEventListener('scroll', onScroll);
        view.destroy();
        viewRef.current = null;
      };
      // Re-create only when switching tabs/scripts so each tab preserves a clean independent undo history
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scriptId]);

    // Sync external value updates (e.g., Format Code, Restore Version, Cloud Pull) without destroying undo stack
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current !== value) {
        const sel = view.state.selection.main;
        const clampedHead = Math.min(sel.head, value.length);
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
          selection: { anchor: clampedHead },
        });
      }
      renderMinimap();
    });

    // Live-reconfigure theme, fontSize, fontFamily
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: compartments.theme.reconfigure(
          createEditorThemeExtension(editorTheme, fontSize, fontFamily)
        ),
      });
      renderMinimap();
    }, [compartments, editorTheme, fontSize, fontFamily]);

    // Live-reconfigure indentation
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: [
          compartments.tabSize.reconfigure(EditorState.tabSize.of(tabSize)),
          compartments.indentUnit.reconfigure(
            indentUnit.of(indentUsingTabs ? '\t' : ' '.repeat(tabSize))
          ),
        ],
      });
    }, [compartments, tabSize, indentUsingTabs]);

    // Live-reconfigure word wrapping
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: compartments.wrap.reconfigure(wordWrap ? EditorView.lineWrapping : []),
      });
    }, [compartments, wordWrap]);

    // Live-reconfigure line numbers
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: compartments.lineNumbers.reconfigure(
          showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []
        ),
      });
    }, [compartments, showLineNumbers]);

    // Live-reconfigure readOnly
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: compartments.readOnly.reconfigure(EditorState.readOnly.of(readOnly)),
      });
    }, [compartments, readOnly]);

    // Sync SearchQuery to CodeMirror + count matches
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      if (!searchOpen || !findTerm) {
        view.dispatch({
          effects: setSearchQuery.of(new SearchQuery({ search: '' })),
        });
        setMatchStats({ current: 0, total: 0 });
        return;
      }

      try {
        const query = new SearchQuery({
          search: findTerm,
          replace: replaceTerm,
          caseSensitive,
          regexp: useRegex,
        });
        view.dispatch({ effects: setSearchQuery.of(query) });

        // Count matches accurately
        const cursor = query.getCursor(view.state.doc);
        let total = 0;
        let current = 0;
        const head = view.state.selection.main.from;
        for (let step = cursor.next(); !step.done; step = cursor.next()) {
          total += 1;
          if (step.value.from <= head && head <= step.value.to) {
            current = total;
          }
          if (total >= 2000) break;
        }
        setMatchStats({ current, total });
      } catch {
        setMatchStats({ current: 0, total: 0 });
      }
    }, [searchOpen, findTerm, replaceTerm, caseSensitive, useRegex, value]);

    const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const view = viewRef.current;
      const canvas = minimapCanvasRef.current;
      if (!view || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const frac = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
      const targetScroll = frac * Math.max(0, view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight);
      view.scrollDOM.scrollTo({ top: targetScroll, behavior: 'smooth' });
    };

    const handleFindKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        viewRef.current?.focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const view = viewRef.current;
        if (!view) return;
        if (e.shiftKey) findPrevious(view);
        else findNext(view);
      }
    };

    return (
      <div
        className="flex flex-col overflow-hidden rounded-xl border border-[var(--vh-border)]"
        style={{ backgroundColor: palette.bg }}
      >
        {/* Interactive Find & Replace Bar */}
        {searchOpen && (
          <div className="flex flex-col gap-2 border-b border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex min-w-[180px] flex-1 items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--vh-text-subtle)]" />
                <input
                  ref={findInputRef}
                  type="text"
                  value={findTerm}
                  onChange={(e) => setFindTerm(e.target.value)}
                  onKeyDown={handleFindKeyDown}
                  placeholder="Find in script…"
                  aria-label="Find in script"
                  className="min-h-[34px] w-full rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] pl-8 pr-20 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                />
                <span className="pointer-events-none absolute right-2.5 font-mono text-[11px] text-[var(--vh-text-muted)] tabular-nums">
                  {findTerm ? `${matchStats.current}/${matchStats.total}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCaseSensitive((v) => !v)}
                  title="Match Case"
                  aria-pressed={caseSensitive}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                    caseSensitive
                      ? 'border-[var(--vh-accent)] bg-[var(--vh-accent)]/20 text-violet-200'
                      : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  <CaseSensitive className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setUseRegex((v) => !v)}
                  title="Use Regular Expression"
                  aria-pressed={useRegex}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                    useRegex
                      ? 'border-[var(--vh-accent)] bg-[var(--vh-accent)]/20 text-violet-200'
                      : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  <Regex className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => viewRef.current && findPrevious(viewRef.current)}
                  title="Previous Match (Shift+Enter)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => viewRef.current && findNext(viewRef.current)}
                  title="Next Match (Enter)"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setReplaceOpen((v) => !v)}
                  title="Toggle Replace"
                  className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium ${
                    replaceOpen
                      ? 'border-[var(--vh-accent)] bg-[var(--vh-accent)]/20 text-violet-200'
                      : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  <Replace className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Replace</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    viewRef.current?.focus();
                  }}
                  aria-label="Close find bar"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {replaceOpen && !readOnly && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={replaceTerm}
                  onChange={(e) => setReplaceTerm(e.target.value)}
                  placeholder="Replace with…"
                  aria-label="Replace with"
                  className="min-h-[34px] min-w-[180px] flex-1 rounded-lg border border-[var(--vh-border)] bg-[var(--vh-bg)] px-3 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => viewRef.current && replaceNext(viewRef.current)}
                  disabled={!findTerm}
                  className="min-h-[34px] rounded-lg border border-[var(--vh-border)] bg-white/5 px-3 font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] disabled:opacity-40"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => viewRef.current && replaceAll(viewRef.current)}
                  disabled={!findTerm}
                  className="min-h-[34px] rounded-lg border border-[var(--vh-accent)]/40 bg-[var(--vh-accent)]/20 px-3 font-medium text-violet-200 hover:bg-[var(--vh-accent)]/30 disabled:opacity-40"
                >
                  Replace All
                </button>
              </div>
            )}
          </div>
        )}

        {/* CodeMirror 6 Editing Viewport + Optional Minimap */}
        <div className="relative flex h-[430px] w-full min-w-0 sm:h-[540px]">
          <div
            ref={hostRef}
            className="h-full min-w-0 flex-1 overflow-hidden"
            aria-label="Lua Code Editor"
          />

          {minimap && (
            <div
              className="hidden h-full w-[76px] shrink-0 border-l border-white/10 sm:block"
              style={{ backgroundColor: palette.gutterBg }}
            >
              <canvas
                ref={minimapCanvasRef}
                onClick={handleMinimapClick}
                title="Click to jump in file"
                className="h-full w-full cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* Mobile Quick-Symbol Accessory Bar (Touch-friendly coding on Android) */}
        {!readOnly && (
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-2.5 py-1.5 sm:hidden">
            <button
              type="button"
              onClick={() => {
                const view = viewRef.current;
                if (!view) return;
                const indent = indentUsingTabs ? '\t' : ' '.repeat(tabSize);
                const sel = view.state.selection.main;
                view.dispatch({
                  changes: { from: sel.from, to: sel.to, insert: indent },
                  selection: { anchor: sel.from + indent.length },
                });
                view.focus();
              }}
              className="min-h-[32px] shrink-0 rounded-md border border-[var(--vh-border)] bg-white/5 px-2.5 font-mono text-[11px] font-semibold text-violet-300"
            >
              Tab
            </button>
            {TOUCH_QUICK_KEYS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  const view = viewRef.current;
                  if (!view) return;
                  const sel = view.state.selection.main;
                  view.dispatch({
                    changes: { from: sel.from, to: sel.to, insert: item.insert },
                    selection: { anchor: sel.from + item.insert.length },
                  });
                  view.focus();
                }}
                className="min-h-[32px] shrink-0 rounded-md border border-[var(--vh-border)] bg-white/[0.03] px-2.5 font-mono text-[11px] text-[var(--vh-text)]"
              >
                {item.label.trim() || item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
);

LuaCodeEditor.displayName = 'LuaCodeEditor';
