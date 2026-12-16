import React, { useEffect, useState } from 'react';
import { MessageCircle, Send, Trash2 } from 'lucide-react';
import type { ScriptComment } from '../types/voidhub';
import {
  deleteScriptComment,
  fetchScriptComments,
  isSupabaseConfigured,
  postScriptComment,
} from '../lib/supabase';
import { formatRelativeTime } from '../utils/storage';

interface ScriptCommentsPanelProps {
  scriptId: string;
  scriptOwnerId?: string | null;
  cloudUserId: string | null;
  authorDisplayName: string;
  onToast: (title: string, tone?: 'info' | 'success' | 'error') => void;
}

export const ScriptCommentsPanel: React.FC<ScriptCommentsPanelProps> = ({
  scriptId,
  scriptOwnerId,
  cloudUserId,
  authorDisplayName,
  onToast,
}) => {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<ScriptComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !isSupabaseConfigured) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchScriptComments(scriptId)
      .then((rows) => {
        if (active) setComments(rows);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load comments.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, scriptId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudUserId) {
      onToast('Sign in on User Profile to post comments', 'error');
      return;
    }
    setPosting(true);
    setError(null);
    try {
      const created = await postScriptComment(scriptId, cloudUserId, authorDisplayName, body);
      setComments((prev) => [created, ...prev]);
      setBody('');
      onToast('Comment posted', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to post comment.';
      setError(msg);
      onToast(msg, 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    try {
      await deleteScriptComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onToast('Comment removed', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove comment', 'error');
    }
  };

  return (
    <div className="mt-3 border-t border-[var(--vh-border)] pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-xs font-medium text-[var(--vh-text-muted)] transition-colors hover:text-violet-300"
      >
        <MessageCircle className="h-3.5 w-3.5 text-violet-400" />
        <span>
          {open ? 'Hide Comments' : `Comments${comments.length > 0 ? ` (${comments.length})` : ''}`}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          {cloudUserId ? (
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={800}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Leave feedback or Lua tips..."
                className="min-w-0 flex-1 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-surface)] px-3 py-2 text-xs text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={posting || !body.trim()}
                className="accent-glow-btn flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{posting ? 'Sending…' : 'Post'}</span>
              </button>
            </form>
          ) : (
            <p className="text-[11px] text-[var(--vh-text-muted)]">
              Sign in via User Profile to post comments on community scripts.
            </p>
          )}

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          {loading ? (
            <p className="text-xs text-[var(--vh-text-subtle)]">Loading comments…</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-[var(--vh-text-subtle)]">No comments yet. Be the first to leave feedback.</p>
          ) : (
            <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
              {comments.map((c) => {
                const canDelete = Boolean(
                  cloudUserId && (c.userId === cloudUserId || scriptOwnerId === cloudUserId)
                );
                return (
                  <div
                    key={c.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[var(--vh-border)] bg-[var(--vh-surface)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--vh-text)]">{c.authorName}</span>
                        <span className="text-[10px] text-[var(--vh-text-subtle)]">
                          {formatRelativeTime(c.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-[var(--vh-text-muted)]">{c.body}</p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(c.id)}
                        title="Delete comment"
                        className="rounded-lg p-1 text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
