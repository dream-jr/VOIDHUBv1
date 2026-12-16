import React, { useMemo, useState } from 'react';
import { Copy, History, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { LuaScript, ScriptVersion } from '../types/voidhub';
import { computeLineDiff } from '../utils/luaHighlighter';
import { formatRelativeTime } from '../utils/storage';
import { LuaCodePreview } from '../components/LuaCodePreview';

interface HistoryPageProps {
  scripts: LuaScript[];
  versions: ScriptVersion[];
  selectedScriptId: string | null;
  cloudUserId: string | null;
  onSelectScript: (scriptId: string) => void;
  onCreateSnapshot: (scriptId: string, note: string) => void;
  onRestoreVersion: (version: ScriptVersion) => void;
  onDeleteVersion: (versionId: string) => void;
  onCopyCode: (code: string, label: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  scripts,
  versions,
  selectedScriptId,
  cloudUserId,
  onSelectScript,
  onCreateSnapshot,
  onRestoreVersion,
  onDeleteVersion,
  onCopyCode,
}) => {
  const activeScript =
    scripts.find((s) => s.id === selectedScriptId) || scripts[0] || null;

  const scriptVersions = useMemo(() => {
    if (!activeScript) return [];
    return versions
      .filter((v) => v.scriptId === activeScript.id)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }, [versions, activeScript]);

  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'diff' | 'code'>('diff');
  const [manualNote, setManualNote] = useState('');

  const activeVersion =
    scriptVersions.find((v) => v.id === selectedVersionId) || scriptVersions[0] || null;

  const diffLines = useMemo(() => {
    if (!activeScript || !activeVersion) return [];
    return computeLineDiff(activeVersion.code, activeScript.code);
  }, [activeScript, activeVersion]);

  const isOwner = Boolean(
    activeScript && (!cloudUserId || !activeScript.ownerId || activeScript.ownerId === cloudUserId)
  );
  const canEdit = Boolean(activeScript && (isOwner || activeScript.sharedPermission === 'edit'));

  const canDeleteSelectedVersion = Boolean(
    activeVersion &&
      (isOwner ||
        (canEdit && activeVersion.createdBy && cloudUserId && activeVersion.createdBy === cloudUserId))
  );

  const handleManualSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScript || !canEdit) return;
    onCreateSnapshot(
      activeScript.id,
      manualNote.trim() || 'Manual checkpoint'
    );
    setManualNote('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)]">
            Version History
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Compare historical snapshots line-by-line against your current script and restore any revision safely.
          </p>
        </div>

        {scripts.length > 0 && activeScript && (
          <select
            aria-label="Select script for version history"
            value={activeScript.id}
            onChange={(e) => {
              onSelectScript(e.target.value);
              setSelectedVersionId(null);
            }}
            className="min-h-[42px] rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none sm:w-72"
          >
            {scripts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.isVault
                  ? `[Vault] ${s.title}`
                  : s.ownerId && cloudUserId && s.ownerId !== cloudUserId
                  ? `[Shared] ${s.title}`
                  : s.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {!activeScript ? (
        <div className="glass-panel rounded-2xl p-10 text-center text-sm text-[var(--vh-text-muted)]">
          Create a script first to track version snapshots.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Snapshot Timeline & Manual Save */}
          <div className="space-y-4 lg:col-span-4">
            {canEdit && (
              <form onSubmit={handleManualSnapshot} className="glass-panel rounded-2xl p-4 space-y-3">
                <label className="block text-xs font-medium text-[var(--vh-text-muted)]">
                  Create Snapshot of Current Script
                </label>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Snapshot note (e.g. Before refactor)"
                  className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="accent-glow-btn flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save New Snapshot
                </button>
              </form>
            )}

            <div className="glass-panel rounded-2xl p-4">
              <h2 className="mb-3 font-display text-sm font-semibold text-[var(--vh-text)]">
                Saved Revisions ({scriptVersions.length})
              </h2>
              {scriptVersions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--vh-border)] p-6 text-center text-xs text-[var(--vh-text-muted)]">
                  No snapshots saved for this script yet. Save an edit or create a snapshot above.
                </div>
              ) : (
                <div className="space-y-2">
                  {scriptVersions.map((ver) => {
                    const isSelected = activeVersion?.id === ver.id;
                    return (
                      <div
                        key={ver.id}
                        className={`rounded-xl border p-3 transition-colors ${
                          isSelected
                            ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/14'
                            : 'border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/60 hover:border-[var(--vh-border-strong)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedVersionId(ver.id)}
                          className="w-full text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-violet-300 tabular-nums">
                              v{ver.versionNumber}
                            </span>
                            <span className="text-[11px] text-[var(--vh-text-subtle)] tabular-nums">
                              {formatRelativeTime(ver.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-medium text-[var(--vh-text)]">
                            {ver.note || 'Saved revision'}
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-[var(--vh-text-muted)] tabular-nums">
                            {ver.lineCount} lines
                          </p>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Diff / Code Inspector */}
          <div className="glass-panel rounded-2xl p-5 lg:col-span-8">
            {!activeVersion ? (
              <div className="flex h-64 flex-col items-center justify-center text-center">
                <History className="h-9 w-9 text-[var(--vh-text-subtle)]" />
                <p className="mt-3 text-sm font-medium text-[var(--vh-text)]">
                  No snapshot selected
                </p>
                <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
                  Create a snapshot to inspect line-by-line diffs and restore points.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--vh-border)] pb-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
                      Revision v{activeVersion.versionNumber} — {activeVersion.note}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--vh-text-muted)] tabular-nums">
                      Captured {new Date(activeVersion.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode('diff')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          viewMode === 'diff'
                            ? 'bg-[var(--vh-accent)] text-white'
                            : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                        }`}
                      >
                        Diff vs Current
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('code')}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          viewMode === 'code'
                            ? 'bg-[var(--vh-accent)] text-white'
                            : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                        }`}
                      >
                        Snapshot Code
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onCopyCode(activeVersion.code, 'Snapshot Lua copied')}
                      className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 py-1.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </button>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onRestoreVersion(activeVersion)}
                        className="accent-glow-btn flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </button>
                    )}

                    {canDeleteSelectedVersion && (
                      <button
                        type="button"
                        onClick={() => onDeleteVersion(activeVersion.id)}
                        title="Delete snapshot"
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {viewMode === 'code' ? (
                  <LuaCodePreview code={activeVersion.code} fontSize={13} />
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[var(--vh-border)] bg-[var(--vh-code-bg)] font-mono text-xs">
                    <div className="border-b border-white/10 px-3.5 py-2 text-[11px] text-[#9e97b8]">
                      Comparing v{activeVersion.versionNumber} (removed) → Current Editor Version (added)
                    </div>
                    <div className="max-h-[460px] overflow-y-auto p-2">
                      {diffLines.map((line, idx) => (
                        <div
                          key={idx}
                          className={`flex items-start px-2 py-0.5 leading-relaxed ${
                            line.type === 'added'
                              ? 'bg-emerald-500/12 text-emerald-200'
                              : line.type === 'removed'
                              ? 'bg-rose-500/14 text-rose-200'
                              : 'text-[#d8d3eb]'
                          }`}
                        >
                          <span className="w-8 shrink-0 select-none text-right text-[#6b6388] tabular-nums">
                            {line.oldLine ?? ''}
                          </span>
                          <span className="w-8 shrink-0 select-none text-right text-[#6b6388] tabular-nums">
                            {line.newLine ?? ''}
                          </span>
                          <span className="mx-2 w-4 shrink-0 select-none text-center font-bold">
                            {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                          </span>
                          <span className="whitespace-pre">{line.text || ' '}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
