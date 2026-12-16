import React, { useEffect, useState } from 'react';
import { Lock, X } from 'lucide-react';
import type { ScriptCategory } from '../types/voidhub';
import { SCRIPT_CATEGORIES } from '../utils/storage';

interface NewScriptModalProps {
  open: boolean;
  defaultVault?: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    description: string;
    gameName: string;
    category: ScriptCategory;
    tags: string[];
    isVault: boolean;
    code: string;
  }) => void;
}

const DEFAULT_NEW_CODE = `-- New VOIDHUB Roblox Script
local Players = game:GetService("Players")
local LocalPlayer = Players.LocalPlayer

print("VOIDHUB script initialized for:", LocalPlayer.Name)
`;

export const NewScriptModal: React.FC<NewScriptModalProps> = ({
  open,
  defaultVault = false,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [gameName, setGameName] = useState('Universal');
  const [category, setCategory] = useState<ScriptCategory>('Utility');
  const [tagsRaw, setTagsRaw] = useState('');
  const [isVault, setIsVault] = useState(defaultVault);

  useEffect(() => {
    if (open) {
      setTitle('');
      setDescription('');
      setGameName('Universal');
      setCategory('Utility');
      setTagsRaw('');
      setIsVault(defaultVault);
    }
  }, [open, defaultVault]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || 'Untitled Lua Script';
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    onCreate({
      title: cleanTitle,
      description: description.trim(),
      gameName: gameName.trim() || 'Universal',
      category,
      tags,
      isVault,
      code: DEFAULT_NEW_CODE.replace('New VOIDHUB Roblox Script', cleanTitle),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-script-modal-title"
    >
      <div className="glass-panel w-full max-w-lg rounded-2xl p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id="new-script-modal-title" className="font-display text-xl font-semibold text-[var(--vh-text)]">
            Create New Script
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--vh-text-muted)] transition-colors hover:bg-white/10 hover:text-[var(--vh-text)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Script Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Custom WalkSpeed Controller"
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
                Target Game / Scope
              </label>
              <input
                type="text"
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                placeholder="Universal"
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ScriptCategory)}
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
              >
                {SCRIPT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short note on what this Lua module handles..."
              className="w-full resize-none rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="client, movement, module"
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3">
            <span className="flex items-center gap-2.5 text-sm text-[var(--vh-text)]">
              <Lock className="h-4 w-4 text-violet-400" />
              Store in Private Vault
            </span>
            <input
              type="checkbox"
              checked={isVault}
              onChange={(e) => setIsVault(e.target.checked)}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-[var(--vh-border)] px-4 py-2 text-sm font-medium text-[var(--vh-text-muted)] transition-colors hover:bg-white/5 hover:text-[var(--vh-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="accent-glow-btn min-h-[42px] rounded-xl px-5 py-2 text-sm font-semibold"
            >
              Create & Open Editor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl">
        <h3 className="font-display text-lg font-semibold text-[var(--vh-text)]">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-[var(--vh-text-muted)]">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] rounded-xl border border-[var(--vh-border)] px-4 py-2 text-sm font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold text-white transition-colors ${
              destructive
                ? 'bg-red-600 hover:bg-red-500'
                : 'accent-glow-btn'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
