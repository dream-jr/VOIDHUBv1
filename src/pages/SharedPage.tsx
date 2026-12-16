import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Link2,
  Lock,
  RefreshCw,
  Share2,
  Star,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { LuaScript, ScriptShare, SharePermission } from '../types/voidhub';
import {
  createDirectUserShare,
  createPublicLinkShare,
  deleteShareRow,
  fetchCommunitySharedScripts,
  isSupabaseConfigured,
  lookupPublicProfileByUsername,
  updateShareRow,
} from '../lib/supabase';
import { encodeSharePayload, formatRelativeTime } from '../utils/storage';
import { LuaCodePreview } from '../components/LuaCodePreview';
import { ScriptCommentsPanel } from '../components/ScriptCommentsPanel';

interface SharedPageProps {
  scripts: LuaScript[];
  sharedWithMe: LuaScript[];
  ownerShares: ScriptShare[];
  favoriteIds: Set<string>;
  cloudUserId: string | null;
  cloudUserEmail: string | null;
  authorDisplayName: string;
  onTogglePublic: (scriptId: string) => void;
  onToggleAllowFork: (scriptId: string) => void;
  onToggleFavorite: (script: LuaScript) => void;
  onOpenEditor: (scriptId: string) => void;
  onCopyText: (text: string, label: string) => void;
  onDownloadScript: (script: LuaScript) => void;
  onForkCloudScript: (script: LuaScript) => Promise<void>;
  onSharesChanged: () => Promise<void>;
  onToast: (title: string, tone?: 'info' | 'success' | 'error') => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SharedPage: React.FC<SharedPageProps> = ({
  scripts,
  sharedWithMe,
  ownerShares,
  favoriteIds,
  cloudUserId,
  cloudUserEmail,
  authorDisplayName,
  onTogglePublic,
  onToggleAllowFork,
  onToggleFavorite,
  onOpenEditor,
  onCopyText,
  onDownloadScript,
  onForkCloudScript,
  onSharesChanged,
  onToast,
}) => {
  const [tab, setTab] = useState<'mine' | 'direct' | 'community'>('mine');
  const [communityScripts, setCommunityScripts] = useState<
    Array<LuaScript & { authorName?: string }>
  >([]);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [communityError, setCommunityError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Share Manager Drawer State
  const [managingScriptId, setManagingScriptId] = useState<string | null>(null);
  const [tokenPerm, setTokenPerm] = useState<'read' | 'fork'>('read');
  const [recipientInput, setRecipientInput] = useState('');
  const [directPerm, setDirectPerm] = useState<SharePermission>('read');
  const [shareBusy, setShareBusy] = useState(false);
  const [forkingId, setForkingId] = useState<string | null>(null);

  const ownedNonVault = scripts.filter(
    (s) => !s.isVault && (!cloudUserId || !s.ownerId || s.ownerId === cloudUserId)
  );
  const mySharedScripts = ownedNonVault.filter((s) => s.isPublic);
  const shareableCandidates = ownedNonVault.filter((s) => !s.isPublic);

  const managedScript = ownedNonVault.find((s) => s.id === managingScriptId) || null;
  const managedScriptShares = ownerShares.filter((sh) => sh.scriptId === managingScriptId);

  const loadCommunity = async () => {
    if (!isSupabaseConfigured) return;
    setLoadingCommunity(true);
    setCommunityError(null);
    try {
      const list = await fetchCommunitySharedScripts();
      setCommunityScripts(list);
    } catch (err) {
      setCommunityError(
        err instanceof Error ? err.message : 'Unable to fetch community shared scripts.'
      );
    } finally {
      setLoadingCommunity(false);
    }
  };

  useEffect(() => {
    if (tab === 'community' && isSupabaseConfigured && communityScripts.length === 0) {
      loadCommunity();
    }
  }, [tab]);

  const buildShareLink = (script: LuaScript) => {
    const base = `${window.location.origin}${window.location.pathname}`;
    if (isSupabaseConfigured && cloudUserEmail) {
      return `${base}?share=${encodeURIComponent(script.shareSlug)}`;
    }
    const payload = encodeSharePayload(script);
    return `${base}?payload=${encodeURIComponent(payload)}`;
  };

  const buildTokenShareUrl = (token: string) => {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?token=${encodeURIComponent(token)}`;
  };

  const handleCopyShareLink = (script: LuaScript) => {
    const link = buildShareLink(script);
    onCopyText(link, 'Shareable link copied');
    setCopiedId(script.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCreateTokenLink = async () => {
    if (!cloudUserId || !managedScript) return;
    setShareBusy(true);
    try {
      const created = await createPublicLinkShare(managedScript.id, cloudUserId, tokenPerm);
      await onSharesChanged();
      if (created.shareToken) {
        onCopyText(buildTokenShareUrl(created.shareToken), 'Secret token link created & copied');
      } else {
        onToast('Public token link created', 'success');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create token share', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleCreateDirectShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudUserId || !managedScript) return;

    const raw = recipientInput.trim();
    if (!raw) return;

    setShareBusy(true);
    try {
      let targetUserId = raw;
      if (!UUID_REGEX.test(raw)) {
        const found = await lookupPublicProfileByUsername(raw);
        if (!found) {
          throw new Error(
            'User not found via public username search. Ask the recipient for their User ID from their Profile page.'
          );
        }
        targetUserId = found.id;
      }

      await createDirectUserShare(managedScript.id, cloudUserId, targetUserId, directPerm);
      setRecipientInput('');
      await onSharesChanged();
      onToast(`Shared "${managedScript.title}" (${directPerm} access)`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to share with user', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleToggleShareRow = async (share: ScriptShare) => {
    setShareBusy(true);
    try {
      await updateShareRow(share.id, { isActive: !share.isActive });
      await onSharesChanged();
      onToast(share.isActive ? 'Share deactivated' : 'Share reactivated', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update share', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleDeleteShare = async (shareId: string) => {
    setShareBusy(true);
    try {
      await deleteShareRow(shareId);
      await onSharesChanged();
      onToast('Share removed', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to delete share', 'error');
    } finally {
      setShareBusy(false);
    }
  };

  const handleFork = async (script: LuaScript) => {
    setForkingId(script.id);
    try {
      await onForkCloudScript(script);
    } finally {
      setForkingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)]">
            Shared Scripts
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Publish public links, issue secret token links, share directly with collaborators, and fork community Lua scripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-1">
          <button
            type="button"
            onClick={() => setTab('mine')}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'mine'
                ? 'bg-[var(--vh-accent)] text-white'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            My Shares ({mySharedScripts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('direct')}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'direct'
                ? 'bg-[var(--vh-accent)] text-white'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            Shared With Me ({sharedWithMe.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('community')}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'community'
                ? 'bg-[var(--vh-accent)] text-white'
                : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
            }`}
          >
            Cloud Community
          </button>
        </div>
      </div>

      {/* Share Manager Modal/Panel for Selected Script */}
      {managedScript && cloudUserId && (
        <section className="glass-panel rounded-2xl border border-[var(--vh-border-strong)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vh-border)] pb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
                Access & Share Manager — {managedScript.title}
              </h2>
              <p className="text-xs text-[var(--vh-text-muted)]">
                Create secret token links (read/fork) or invite specific Supabase users (read/fork/edit).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setManagingScriptId(null)}
              className="rounded-lg border border-[var(--vh-border)] px-3 py-1.5 text-xs text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Create Public-Link Token */}
            <div className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--vh-text)]">
                <KeyRound className="h-4 w-4 text-violet-400" />
                Create Secret Token Link
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={tokenPerm}
                  onChange={(e) => setTokenPerm(e.target.value as 'read' | 'fork')}
                  className="flex-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                >
                  <option value="read">Read Only</option>
                  <option value="fork">Read & Allow Fork</option>
                </select>
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={handleCreateTokenLink}
                  className="accent-glow-btn min-h-[38px] rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  Generate Token URL
                </button>
              </div>
            </div>

            {/* Share Directly With User */}
            <form
              onSubmit={handleCreateDirectShare}
              className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--vh-text)]">
                <UserPlus className="h-4 w-4 text-violet-400" />
                Share Directly With Collaborator
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                  placeholder="Recipient User UUID or @username"
                  className="min-w-[180px] flex-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                />
                <select
                  value={directPerm}
                  onChange={(e) => setDirectPerm(e.target.value as SharePermission)}
                  className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg)] px-3 py-2 text-xs text-[var(--vh-text)] focus:border-[var(--vh-accent)] focus:outline-none"
                >
                  <option value="read">Read</option>
                  <option value="fork">Fork</option>
                  <option value="edit">Edit</option>
                </select>
                <button
                  type="submit"
                  disabled={shareBusy}
                  className="accent-glow-btn min-h-[38px] rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
                >
                  Share
                </button>
              </div>
            </form>
          </div>

          {/* Existing Shares List */}
          {managedScriptShares.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-medium text-[var(--vh-text-muted)]">
                Configured Shares ({managedScriptShares.length})
              </h3>
              <div className="divide-y divide-[var(--vh-border)] rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/60">
                {managedScriptShares.map((sh) => (
                  <div
                    key={sh.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--vh-text)]">
                        {sh.shareType === 'public_link'
                          ? `Secret Link (${sh.permission})`
                          : `Direct User (${sh.permission})`}
                      </span>
                      <span className="mx-2 text-[var(--vh-text-subtle)]">·</span>
                      <span className="font-mono text-[11px] text-[var(--vh-text-muted)]">
                        {sh.shareType === 'public_link' && sh.shareToken
                          ? `${sh.shareToken.slice(0, 12)}…`
                          : sh.sharedWithUserId}
                      </span>
                      {!sh.isActive && (
                        <span className="ml-2 text-[11px] text-amber-400">Revoked</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {sh.shareType === 'public_link' && sh.shareToken && sh.isActive && (
                        <button
                          type="button"
                          onClick={() =>
                            onCopyText(buildTokenShareUrl(sh.shareToken!), 'Token share link copied')
                          }
                          className="rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-[11px] text-[var(--vh-text)] hover:bg-white/5"
                        >
                          Copy URL
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={shareBusy}
                        onClick={() => handleToggleShareRow(sh)}
                        className="rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-[11px] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                      >
                        {sh.isActive ? 'Revoke' : 'Restore'}
                      </button>
                      <button
                        type="button"
                        disabled={shareBusy}
                        onClick={() => handleDeleteShare(sh.id)}
                        title="Delete share"
                        className="rounded-lg p-1.5 text-[var(--vh-text-muted)] hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'mine' ? (
        <div className="space-y-6">
          {/* Active Public Shares */}
          {mySharedScripts.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center">
              <Globe className="mx-auto h-9 w-9 text-[var(--vh-text-subtle)]" />
              <h2 className="mt-3 font-display text-base font-semibold text-[var(--vh-text)]">
                No publicly shared scripts yet
              </h2>
              <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
                Enable public sharing on any script below, or use Manage Shares to create secret token links and collaborator access.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {mySharedScripts.map((script) => {
                const shareUrl = buildShareLink(script);
                return (
                  <article key={script.id} className="glass-panel flex flex-col justify-between rounded-2xl p-5">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-semibold text-[var(--vh-text)]">
                            {script.title}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[var(--vh-text-muted)]">
                            <span>{script.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{script.gameName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-violet-300">/{script.shareSlug}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {cloudUserId && (
                            <button
                              type="button"
                              onClick={() =>
                                setManagingScriptId(managingScriptId === script.id ? null : script.id)
                              }
                              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs text-[var(--vh-text)] hover:border-[var(--vh-border-strong)]"
                            >
                              <Share2 className="h-3.5 w-3.5 text-violet-400" />
                              Shares
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onTogglePublic(script.id)}
                            title="Revoke public share"
                            className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs text-[var(--vh-text-muted)] hover:border-red-500/40 hover:text-red-400 whitespace-nowrap"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Unpublish
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] px-3 py-2">
                        <Link2 className="h-4 w-4 shrink-0 text-violet-400" />
                        <input
                          type="text"
                          readOnly
                          value={shareUrl}
                          aria-label={`Share URL for ${script.title}`}
                          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-[var(--vh-text-muted)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleCopyShareLink(script)}
                          className="flex min-h-[32px] items-center gap-1 rounded-lg bg-[var(--vh-accent)] px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap"
                        >
                          {copiedId === script.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy Link
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-3">
                        <LuaCodePreview code={script.code} maxLines={7} fontSize={12} />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vh-border)] pt-3">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--vh-text-muted)]">
                        <input
                          type="checkbox"
                          checked={Boolean(script.allowFork)}
                          onChange={() => onToggleAllowFork(script.id)}
                          className="h-3.5 w-3.5 accent-violet-500"
                        />
                        <span>Allow Community Forking</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onDownloadScript(script)}
                          className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--vh-border)] px-3 py-1.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
                        >
                          <Download className="h-3.5 w-3.5" />
                          .lua
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenEditor(script.id)}
                          className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/10"
                        >
                          <Code2 className="h-3.5 w-3.5 text-violet-400" />
                          Edit
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Quick Publish & Share List */}
          {shareableCandidates.length > 0 && (
            <div className="glass-panel rounded-2xl p-5">
              <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
                Private Scripts — Quick Publish & Token Sharing
              </h2>
              <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
                Vault scripts remain isolated and cannot be shared.
              </p>
              <div className="mt-4 divide-y divide-[var(--vh-border)]">
                {shareableCandidates.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col justify-between gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[var(--vh-text)]">
                        {s.title}
                      </div>
                      <div className="text-xs text-[var(--vh-text-muted)]">
                        {s.category} · {s.gameName} · Updated {formatRelativeTime(s.updatedAt)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {cloudUserId && (
                        <button
                          type="button"
                          onClick={() =>
                            setManagingScriptId(managingScriptId === s.id ? null : s.id)
                          }
                          className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 py-1.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)]"
                        >
                          <Share2 className="h-3.5 w-3.5 text-violet-400" />
                          Token / Collaborators
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onTogglePublic(s.id)}
                        className="flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/5 px-3.5 py-1.5 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/10 whitespace-nowrap"
                      >
                        <Globe className="h-3.5 w-3.5 text-violet-400" />
                        Make Public
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : tab === 'direct' ? (
        /* Shared With Me Tab */
        <div className="glass-panel rounded-2xl p-6">
          {!cloudUserId ? (
            <div className="py-6 text-center">
              <Users className="mx-auto h-10 w-10 text-violet-400" />
              <h2 className="mt-3 font-display text-lg font-semibold text-[var(--vh-text)]">
                Sign In to View Shared Collaborations
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[var(--vh-text-muted)]">
                Sign in with Supabase on the User Profile page to view scripts shared directly with your account.
              </p>
            </div>
          ) : sharedWithMe.length === 0 ? (
            <div className="py-6 text-center">
              <Users className="mx-auto h-10 w-10 text-[var(--vh-text-subtle)]" />
              <h2 className="mt-3 font-display text-base font-semibold text-[var(--vh-text)]">
                No scripts shared directly with you yet
              </h2>
              <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
                Share your User ID from your Profile page so teammates can grant you read, fork, or edit access.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {sharedWithMe.map((sh) => {
                const isFav = favoriteIds.has(sh.id) || sh.isFavorite;
                const canFork = sh.sharedPermission === 'fork' || sh.sharedPermission === 'edit' || Boolean(sh.allowFork);
                const canEdit = sh.sharedPermission === 'edit';

                return (
                  <article
                    key={sh.id}
                    className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-semibold text-[var(--vh-text)]">
                          {sh.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-[var(--vh-text-muted)]">
                          By {sh.authorName || 'Collaborator'} · {sh.category} · Access: {sh.sharedPermission || 'read'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(sh)}
                          aria-label="Favorite shared script"
                          className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                            isFav
                              ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                              : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                          }`}
                        >
                          <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onOpenEditor(sh.id)}
                            className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--vh-accent)]/20 px-3 py-1 text-xs font-semibold text-violet-200 hover:bg-[var(--vh-accent)]/35"
                          >
                            <Code2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                        {canFork && (
                          <button
                            type="button"
                            disabled={forkingId === sh.id}
                            onClick={() => handleFork(sh)}
                            className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--vh-accent)] px-3 py-1 text-xs font-semibold text-white disabled:opacity-60"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {forkingId === sh.id ? 'Forking…' : 'Fork'}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-3">
                      <LuaCodePreview code={sh.code} maxLines={8} fontSize={12} />
                    </div>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onCopyText(sh.code, 'Lua script copied')}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadScript(sh)}
                        className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                      >
                        <Download className="h-3.5 w-3.5" /> .lua
                      </button>
                    </div>
                    <ScriptCommentsPanel
                      scriptId={sh.id}
                      scriptOwnerId={sh.ownerId}
                      cloudUserId={cloudUserId}
                      authorDisplayName={authorDisplayName}
                      onToast={onToast}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Cloud Community Tab */
        <div className="glass-panel rounded-2xl p-6">
          {!isSupabaseConfigured ? (
            <div className="py-6 text-center">
              <Globe className="mx-auto h-10 w-10 text-violet-400" />
              <h2 className="mt-3 font-display text-lg font-semibold text-[var(--vh-text)]">
                Supabase Cloud Required for Community Feed
              </h2>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-base font-semibold text-[var(--vh-text)]">
                  Public Supabase Scripts
                </h2>
                <button
                  type="button"
                  onClick={loadCommunity}
                  disabled={loadingCommunity}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] px-3 py-1.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingCommunity ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {communityError && (
                <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-300">
                  {communityError}
                </div>
              )}

              {!loadingCommunity && communityScripts.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--vh-text-muted)]">
                  No public scripts have been synced to Supabase yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {communityScripts.map((cs) => {
                    const isOwner = Boolean(cloudUserId && cs.ownerId === cloudUserId);
                    const canFork = isOwner || Boolean(cs.allowFork);
                    const isFav = favoriteIds.has(cs.id);

                    return (
                      <article
                        key={cs.id}
                        className="rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)] p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-base font-semibold text-[var(--vh-text)]">
                              {cs.title}
                            </h3>
                            <p className="mt-0.5 text-xs text-[var(--vh-text-muted)]">
                              By {cs.authorName || 'VOIDHUB Author'} · {cs.category} · {cs.gameName}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {cloudUserId && (
                              <button
                                type="button"
                                onClick={() => onToggleFavorite(cs)}
                                aria-label="Favorite public script"
                                className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                                  isFav
                                    ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                                    : 'border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                                }`}
                              >
                                <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                              </button>
                            )}
                            {canFork ? (
                              <button
                                type="button"
                                disabled={forkingId === cs.id}
                                onClick={() => handleFork(cs)}
                                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--vh-accent)] px-3 py-1 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                {forkingId === cs.id ? 'Forking…' : 'Fork'}
                              </button>
                            ) : (
                              <span className="rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-[11px] text-[var(--vh-text-subtle)] whitespace-nowrap">
                                Fork Disabled
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="mt-3">
                          <LuaCodePreview code={cs.code} maxLines={8} fontSize={12} />
                        </div>
                        <div className="mt-3 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onCopyText(cs.code, 'Lua script copied')}
                            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                          >
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadScript(cs)}
                            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2.5 py-1 text-xs text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                          >
                            <Download className="h-3.5 w-3.5" /> .lua
                          </button>
                        </div>
                        <ScriptCommentsPanel
                          scriptId={cs.id}
                          scriptOwnerId={cs.ownerId}
                          cloudUserId={cloudUserId}
                          authorDisplayName={authorDisplayName}
                          onToast={onToast}
                        />
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
