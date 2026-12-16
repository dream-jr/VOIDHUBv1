import React, { useState } from 'react';
import {
  ArrowUpRight,
  Code2,
  Copy,
  Download,
  KeyRound,
  Lock,
  LockOpen,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { LuaScript } from '../types/voidhub';
import { formatRelativeTime } from '../utils/storage';
import { LuaCodePreview } from '../components/LuaCodePreview';

interface VaultPageProps {
  scripts: LuaScript[];
  hasPasscode: boolean;
  isUnlocked: boolean;
  onUnlock: (pin: string) => Promise<boolean>;
  onLock: () => void;
  onSetPasscode: (pin: string) => Promise<void>;
  onRemovePasscode: () => void;
  onOpenNewVaultScript: () => void;
  onOpenEditor: (scriptId: string) => void;
  onCopyScript: (script: LuaScript) => void;
  onDownloadScript: (script: LuaScript) => void;
  onMoveOutOfVault: (scriptId: string) => void;
  onRequestDelete: (script: LuaScript) => void;
}

export const VaultPage: React.FC<VaultPageProps> = ({
  scripts,
  hasPasscode,
  isUnlocked,
  onUnlock,
  onLock,
  onSetPasscode,
  onRemovePasscode,
  onOpenNewVaultScript,
  onOpenEditor,
  onCopyScript,
  onDownloadScript,
  onMoveOutOfVault,
  onRequestDelete,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [newPin, setNewPin] = useState('');
  const [showPinSetup, setShowPinSetup] = useState(false);

  const vaultScripts = scripts.filter((s) => s.isVault);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    const ok = await onUnlock(pinInput);
    if (!ok) {
      setPinError('Incorrect Vault passcode. Please try again.');
    } else {
      setPinInput('');
    }
  };

  const handleSaveNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.trim().length < 4) {
      setPinError('Passcode must be at least 4 characters.');
      return;
    }
    await onSetPasscode(newPin.trim());
    setNewPin('');
    setShowPinSetup(false);
    setPinError('');
  };

  if (hasPasscode && !isUnlocked) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="glass-panel rounded-2xl p-6 text-center sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15 text-violet-300">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[var(--vh-text)]">
            Private Vault Locked
          </h1>
          <p className="mt-2 text-sm text-[var(--vh-text-muted)]">
            Enter your Vault passcode to reveal your {vaultScripts.length} protected Lua script{vaultScripts.length === 1 ? '' : 's'}.
          </p>

          <form onSubmit={handleUnlockSubmit} className="mt-6 space-y-3 text-left">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter Vault passcode"
              autoFocus
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-center font-mono text-sm tracking-widest text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            />
            {pinError && <p className="text-xs text-red-400">{pinError}</p>}
            <button
              type="submit"
              className="accent-glow-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              <LockOpen className="h-4 w-4" />
              Unlock Vault
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)]">
            Private Vault
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Isolated storage for sensitive scripts. Vault items are never publicly shared and stay protected by Row Level Security in Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPinSetup((v) => !v)}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--vh-border)] px-3.5 py-2 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/5 whitespace-nowrap"
          >
            <KeyRound className="h-4 w-4 text-violet-400" />
            {hasPasscode ? 'Manage Passcode' : 'Set Passcode Lock'}
          </button>

          {hasPasscode && (
            <button
              type="button"
              onClick={onLock}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--vh-border)] px-3.5 py-2 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5 whitespace-nowrap"
            >
              <Lock className="h-4 w-4 text-violet-400" />
              Lock Now
            </button>
          )}

          <button
            type="button"
            onClick={onOpenNewVaultScript}
            className="accent-glow-btn flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New Vault Script
          </button>
        </div>
      </div>

      {/* Passcode Management Panel */}
      {showPinSetup && (
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
                Vault Passcode Protection (SHA-256)
              </h2>
              <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
                Your passcode is hashed locally using Web Crypto SHA-256 before saving.
              </p>
            </div>
            {hasPasscode && (
              <button
                type="button"
                onClick={() => {
                  onRemovePasscode();
                  setShowPinSetup(false);
                }}
                className="rounded-xl border border-red-500/30 px-3.5 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10 whitespace-nowrap"
              >
                Remove Passcode
              </button>
            )}
          </div>

          <form onSubmit={handleSaveNewPin} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="Enter new passcode (min 4 characters)"
              className="flex-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            />
            <button
              type="submit"
              className="accent-glow-btn min-h-[42px] rounded-xl px-5 py-2 text-sm font-semibold whitespace-nowrap"
            >
              {hasPasscode ? 'Update Passcode' : 'Enable Vault Lock'}
            </button>
          </form>
          {pinError && <p className="mt-2 text-xs text-red-400">{pinError}</p>}
        </div>
      )}

      {/* Vault Script Cards */}
      {vaultScripts.length === 0 ? (
        <div className="glass-panel rounded-2xl p-10 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-violet-400" />
          <h3 className="mt-3 font-display text-base font-semibold text-[var(--vh-text)]">
            Your Private Vault is empty
          </h3>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Move confidential scripts here from My Scripts or create a new Vault script directly.
          </p>
          <button
            type="button"
            onClick={onOpenNewVaultScript}
            className="accent-glow-btn mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            Create Vault Script
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {vaultScripts.map((script) => (
            <article key={script.id} className="glass-panel flex flex-col justify-between rounded-2xl p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenEditor(script.id)}
                      className="truncate text-left font-display text-base font-semibold text-[var(--vh-text)] hover:text-violet-300"
                    >
                      {script.title}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[var(--vh-text-muted)]">
                      <span>Private Vault</span>
                      <span aria-hidden="true">·</span>
                      <span>{script.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {script.code.split('\n').length} lines
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(script.updatedAt)}</span>
                    </div>
                  </div>
                  <Lock className="h-4 w-4 shrink-0 text-violet-400" />
                </div>

                {script.description && (
                  <p className="mt-2.5 text-sm text-[var(--vh-text-muted)]">{script.description}</p>
                )}

                <div className="mt-3">
                  <LuaCodePreview code={script.code} maxLines={8} fontSize={12} />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vh-border)] pt-3.5">
                <button
                  type="button"
                  onClick={() => onOpenEditor(script.id)}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--vh-accent)]/18 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-[var(--vh-accent)]/30"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Edit in Vault
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onCopyScript(script)}
                    title="Copy code"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDownloadScript(script)}
                    title="Download .lua"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveOutOfVault(script.id)}
                    title="Move back to My Scripts"
                    className="flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    Unvault
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDelete(script)}
                    title="Delete permanently"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-red-500/15 hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
