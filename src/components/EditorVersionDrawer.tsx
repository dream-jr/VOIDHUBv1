import React, { useMemo, useState } from 'react';
import { History, RefreshCw, RotateCcw, X } from 'lucide-react';
import type { ScriptVersion } from '../types/voidhub';
import { computeLineDiff } from '../utils/luaHighlighter';
import { formatRelativeTime } from '../utils/storage';

interface EditorVersionDrawerProps {
  scriptTitle: string;
  currentCode: string;
  versions: ScriptVersion[];
  loadingCloud: boolean;
  isCloudConnected: boolean;
  onRefreshFromCloud: () => Promise<void>;
  onRestoreVersion: (version: ScriptVersion) => void;
  onClose: () => void;
}

export const EditorVersionDrawer: React.FC<EditorVersionDrawerProps> = ({
  scriptTitle,
  currentCode,
  versions,
  loadingCloud,
  isCloudConnected,
  onRefreshFromCloud,
  onRestoreVersion,
  onClose,
}) => {
  const sorted = useMemo(
    () => [...versions].sort((a, b) => b.versionNumber - a.versionNumber),
    [versions]
  );

  const [selectedId, setSelectedId] = useState<string | null>(sorted[0]?.id ?? null);
  const selected = sorted.find((v) => v.id === selectedId) || sorted[0] || null;

  const diffLines = useMemo(() => {
    if (!selected) return [];
    return computeLineDiff(currentCode, selected.code);
  }, [currentCode, selected]);

  return (
    <section className="glass-panel rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vh-border)] pb-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-violet-400" />
          <div>
            <h3 className="font-display text-sm font-semibold text-[var(--vh-text)]">
              Version History · {scriptTitle}
            </h3>
            <p className="text-[11px] text-[var(--vh-text-muted)]">
              {sorted.length} saved snapshot{sorted.length === 1 ? '' : 's'} (diff compared against current editor buffer)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isCloudConnected && (
            <button
              type="button"
              onClick={onRefreshFromCloud}
              disabled={loadingCloud}
              className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
              Refresh Cloud
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history panel"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-[var(--vh-border)] p-6 text-center text-xs text-[var(--vh-text-muted)]">
          No version snapshots yet. Save a snapshot from the editor toolbar to track revisions.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1 lg:col-span-5">
            {sorted.map((ver) => {
              const active = selected?.id === ver.id;
              return (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => setSelectedId(ver.id)}
                  className={`flex w-full items-start justify-between gap-2 rounded-xl border p-2.5 text-left text-xs transition-colors ${
                    active
                      ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15'
                      : 'border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] hover:border-[var(--vh-border-strong)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-violet-300">
                      v{ver.versionNumber} · {ver.lineCount} lines
                    </div>
                    <div className="mt-0.5 truncate text-[var(--vh-text)]">
                      {ver.note || 'Saved snapshot'}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--vh-text-subtle)] tabular-nums">
                    {formatRelativeTime(ver.createdAt)}
                  </span>
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="flex flex-col gap-2.5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--vh-text-muted)]">
                  Previewing v{selected.versionNumber} diff vs current code
                </span>
                <button
                  type="button"
                  onClick={() => onRestoreVersion(selected)}
                  className="accent-glow-btn flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore v{selected.versionNumber}
                </button>
              </div>

              <div className="max-h-56 overflow-auto rounded-xl border border-[var(--vh-border)] bg-[var(--vh-code-bg)] p-2.5 font-mono text-[11px] leading-relaxed">
                {diffLines.map((line, i) => (
                  <div
                    key={i}
                    className={`whitespace-pre px-1.5 ${
                      line.type === 'added'
                        ? 'bg-emerald-500/15 text-emerald-200'
                        : line.type === 'removed'
                        ? 'bg-red-500/15 text-red-200'
                        : 'text-[#b5aed1]'
                    }`}
                  >
                    <span className="mr-2 inline-block w-3 select-none opacity-70">
                      {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                    </span>
                    {line.text || ' '}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
