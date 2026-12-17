import React from 'react';
import {
  Bot,
  Copy,
  Database,
  Download,
  Palette,
  RotateCcw,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AiResponseStyle,
  EditorFontFamily,
  EditorThemeId,
  ThemeId,
  VoidHubSettings,
} from '../types/voidhub';
import { EDITOR_THEMES } from '../lib/luaLanguage';
import { SUPABASE_SCHEMA_SQL } from '../lib/supabase';
import { formatBytes, getLocalStorageUsageBytes } from '../utils/storage';

interface SettingsPageProps {
  settings: VoidHubSettings;
  scriptCount: number;
  versionCount: number;
  onUpdateSettings: (patch: Partial<VoidHubSettings>) => void;
  onExportBackup: () => void;
  onTriggerImport: () => void;
  onResetStarters: () => void;
  onRequestClearAll: () => void;
  onClearAiHistory: () => void;
  onCopyText: (text: string, label: string) => void;
}

const THEMES: Array<{ id: ThemeId; name: string; desc: string; swatch: string }> = [
  {
    id: 'obsidian-violet',
    name: 'Obsidian Violet',
    desc: 'Deep black & dark purple glassmorphism (Default)',
    swatch: 'from-[#07050c] via-[#1c1033] to-[#8b5cf6]',
  },
  {
    id: 'midnight-amethyst',
    name: 'Midnight Amethyst',
    desc: 'Deep indigo-obsidian canvas with cool violet glow',
    swatch: 'from-[#050510] via-[#151842] to-[#7c3aed]',
  },
  {
    id: 'eclipse-noir',
    name: 'Eclipse Noir',
    desc: 'Ultra-matte carbon neutral with focused purple rim',
    swatch: 'from-[#060608] via-[#18181f] to-[#a855f7]',
  },
  {
    id: 'amethyst-mist',
    name: 'Amethyst Mist',
    desc: 'High-clarity frosted light glass theme',
    swatch: 'from-[#f6f4fb] via-[#e9e2fb] to-[#7c3aed]',
  },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  scriptCount,
  versionCount,
  onUpdateSettings,
  onExportBackup,
  onTriggerImport,
  onResetStarters,
  onRequestClearAll,
  onClearAiHistory,
  onCopyText,
}) => {
  const storageBytes = getLocalStorageUsageBytes();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
          Customize VOIDHUB themes, Lua editor behavior, JSON backups, and Supabase SQL setup.
        </p>
      </div>

      {/* Custom Themes */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <Palette className="h-5 w-5 text-violet-400" />
          <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
            Custom Themes
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {THEMES.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdateSettings({ theme: t.id })}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15'
                    : 'border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/60 hover:border-[var(--vh-border-strong)]'
                }`}
              >
                <div className={`h-8 w-full rounded-lg bg-gradient-to-r ${t.swatch} border border-white/10`} />
                <span className="mt-3 font-display text-sm font-semibold text-[var(--vh-text)]">
                  {t.name}
                </span>
                <span className="mt-1 text-xs leading-relaxed text-[var(--vh-text-muted)]">
                  {t.desc}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Editor Preferences */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <Sliders className="h-5 w-5 text-violet-400" />
          <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
            Lua Editor Preferences
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Syntax Theme
            </label>
            <select
              value={settings.editorTheme}
              onChange={(e) =>
                onUpdateSettings({ editorTheme: e.target.value as EditorThemeId })
              }
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            >
              {(Object.keys(EDITOR_THEMES) as EditorThemeId[]).map((themeKey) => (
                <option key={themeKey} value={themeKey}>
                  {EDITOR_THEMES[themeKey].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Monospace Font Family
            </label>
            <select
              value={settings.fontFamily}
              onChange={(e) =>
                onUpdateSettings({ fontFamily: e.target.value as EditorFontFamily })
              }
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            >
              <option value="jetbrains-mono">JetBrains Mono</option>
              <option value="fira-code">Fira Code</option>
              <option value="cascadia-code">Cascadia Code</option>
              <option value="system-mono">System Monospace</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Editor Font Size ({settings.fontSize}px)
            </label>
            <input
              type="range"
              min={12}
              max={20}
              value={settings.fontSize}
              onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
              className="mt-2 w-full accent-violet-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Indentation
            </label>
            <select
              value={
                settings.indentUsingTabs
                  ? 'tabs'
                  : settings.tabSize === 4
                    ? 'spaces-4'
                    : 'spaces-2'
              }
              onChange={(e) => {
                if (e.target.value === 'tabs') {
                  onUpdateSettings({ indentUsingTabs: true, tabSize: 4 });
                } else if (e.target.value === 'spaces-4') {
                  onUpdateSettings({ indentUsingTabs: false, tabSize: 4 });
                } else {
                  onUpdateSettings({ indentUsingTabs: false, tabSize: 2 });
                }
              }}
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            >
              <option value="spaces-2">2 Spaces</option>
              <option value="spaces-4">4 Spaces</option>
              <option value="tabs">Tabs</option>
            </select>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
            <span>Line Numbers</span>
            <input
              type="checkbox"
              checked={settings.showLineNumbers}
              onChange={(e) => onUpdateSettings({ showLineNumbers: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
            <span>Word Wrap</span>
            <input
              type="checkbox"
              checked={settings.wordWrap}
              onChange={(e) => onUpdateSettings({ wordWrap: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
            <span>Code Minimap</span>
            <input
              type="checkbox"
              checked={settings.minimap}
              onChange={(e) => onUpdateSettings({ minimap: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
            <span>Auto-Save Edits</span>
            <input
              type="checkbox"
              checked={settings.autoSave}
              onChange={(e) => onUpdateSettings({ autoSave: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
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

      {/* Personal AI Lua Assistant Settings */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Bot className="h-5 w-5 text-violet-400" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
                Personal AI Lua Assistant
              </h2>
              <p className="text-xs text-[var(--vh-text-muted)]">
                Private Roblox Studio coding assistant inside your editor. API credentials remain strictly server-side.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearAiHistory}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-500/30 px-3.5 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Conversation History
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
            <span>Enable AI Assistant</span>
            <input
              type="checkbox"
              checked={settings.aiEnabled}
              onChange={(e) => onUpdateSettings({ aiEnabled: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--vh-text-muted)]">
              Response Style
            </label>
            <select
              value={settings.aiResponseStyle}
              onChange={(e) =>
                onUpdateSettings({ aiResponseStyle: e.target.value as AiResponseStyle })
              }
              className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
            >
              <option value="short">Short (Concise bullets & code)</option>
              <option value="balanced">Balanced (Default)</option>
              <option value="detailed">Detailed (Step-by-step & Luau types)</option>
            </select>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
            <span>Include Code Explanations</span>
            <input
              type="checkbox"
              checked={settings.aiIncludeExplanations}
              onChange={(e) =>
                onUpdateSettings({ aiIncludeExplanations: e.target.checked })
              }
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-4 py-3 text-sm text-[var(--vh-text)]">
            <span>Save Conversation History</span>
            <input
              type="checkbox"
              checked={settings.aiSaveHistory}
              onChange={(e) => onUpdateSettings({ aiSaveHistory: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
          </label>
        </div>
      </section>

      {/* JSON Backup & Storage */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-violet-400" />
            <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
              JSON Backups & Local Storage
            </h2>
          </div>
          <span className="font-mono text-xs text-[var(--vh-text-muted)] tabular-nums">
            {scriptCount} scripts · {versionCount} versions · {formatBytes(storageBytes)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="accent-glow-btn flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            <Download className="h-4 w-4" />
            Export JSON Backup
          </button>

          <button
            type="button"
            onClick={onTriggerImport}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-white/5 px-4 py-2 text-sm font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/10"
          >
            <Upload className="h-4 w-4 text-violet-400" />
            Import JSON Backup
          </button>

          <button
            type="button"
            onClick={onResetStarters}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--vh-border)] px-4 py-2 text-sm font-medium text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
          >
            <RotateCcw className="h-4 w-4" />
            Restore Starter Scripts
          </button>

          <button
            type="button"
            onClick={onRequestClearAll}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-red-500/30 px-4 py-2 text-sm font-medium text-red-400 hover:bg-red-500/10"
          >
            <Trash2 className="h-4 w-4" />
            Clear Local Workspace
          </button>
        </div>
      </section>

      {/* Supabase SQL Migration Reference */}
      <section className="glass-panel rounded-2xl p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--vh-text)]">
              Supabase PostgreSQL Schema & RLS Policies
            </h2>
            <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
              Run this SQL once in your Supabase SQL Editor to enable real cloud synchronization, private vault isolation, and public script sharing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCopyText(SUPABASE_SCHEMA_SQL, 'Supabase SQL schema copied')}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/5 px-3.5 py-1.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)]"
          >
            <Copy className="h-3.5 w-3.5 text-violet-400" />
            Copy SQL
          </button>
        </div>

        <pre className="max-h-72 overflow-auto rounded-xl border border-[var(--vh-border)] bg-[var(--vh-code-bg)] p-4 font-mono text-xs leading-relaxed text-[#d8d3eb]">
          {SUPABASE_SCHEMA_SQL}
        </pre>
      </section>
    </div>
  );
};
