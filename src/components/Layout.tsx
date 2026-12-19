import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Box,
  Check,
  CheckCheck,
  Code2,
  FileCode2,
  Gamepad2,
  Globe,
  History,
  LayoutDashboard,
  Lock,
  Menu,
  MoonStar,
  Music2,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  Trophy,
  User,
  X,
} from 'lucide-react';
import type { CloudNotification, LocalProfile, PageId, ToastMessage } from '../types/voidhub';
import { DEFAULT_AVATAR_URL, formatRelativeTime } from '../utils/storage';
import { useAudioWorkspace } from '../contexts/AudioWorkspaceContext';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
}

interface LayoutProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  onOpenNewModal: () => void;
  globalQuery: string;
  onGlobalQueryChange: (q: string) => void;
  counts: {
    scripts: number;
    favorites: number;
    vault: number;
    shared: number;
    achievements: number;
    history: number;
  };
  levelSummary: {
    level: number;
    title: string;
  };
  profile: LocalProfile;
  cloudUserEmail: string | null;
  notifications: CloudNotification[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onDeleteNotification: (id: string) => void;
  toasts: ToastMessage[];
  onDismissToast: (id: string) => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activePage,
  onNavigate,
  onOpenNewModal,
  globalQuery,
  onGlobalQueryChange,
  counts,
  levelSummary,
  profile,
  cloudUserEmail,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onDeleteNotification,
  toasts,
  onDismissToast,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const { isPlaying: isMusicPlaying, chillState } = useAudioWorkspace();

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    if (notifOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'scripts', label: 'My Scripts', icon: FileCode2, count: counts.scripts },
    { id: 'favorites', label: 'Favorites', icon: Star, count: counts.favorites },
    { id: 'editor', label: 'Script Editor', icon: Code2 },
    { id: 'vault', label: 'Private Vault', icon: Lock, count: counts.vault },
    { id: 'shared', label: 'Shared Scripts', icon: Globe, count: counts.shared },
    { id: 'achievements', label: 'Achievements', icon: Trophy, count: counts.achievements },
    { id: 'history', label: 'Version History', icon: History, count: counts.history },
    { id: 'music', label: 'Music Player', icon: Music2 },
    { id: 'chill', label: 'Chill Mode', icon: MoonStar },
    { id: 'studio3d', label: '3D Studio', icon: Box },
    { id: 'run', label: 'VOIDHUB Run', icon: Gamepad2 },
    { id: 'profile', label: 'User Profile', icon: User },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const activeTitle = navItems.find((n) => n.id === activePage)?.label || 'Dashboard';

  const handleSelectNav = (page: PageId) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="void-ambient-bg relative flex min-h-dvh w-full text-[var(--vh-text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[252px] shrink-0 flex-col border-r border-[var(--vh-border)] bg-[var(--vh-surface)] backdrop-blur-xl lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-[var(--vh-border)] px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--vh-accent)] text-white shadow-[0_0_20px_-2px_var(--vh-accent-glow)]">
            <Code2 className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            VOIDHUB
          </span>
        </div>

        <nav className="vh-nav-3d-rail flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`vh-nav-item-3d flex min-h-[42px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm font-medium whitespace-nowrap ${
                  active
                    ? 'vh-nav-item-3d-active bg-[var(--vh-accent)]/18 text-[var(--vh-text)] border border-[var(--vh-border-strong)]'
                    : 'text-[var(--vh-text-muted)] border border-transparent hover:bg-white/[0.06] hover:border-[var(--vh-border)] hover:text-[var(--vh-text)]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[var(--vh-accent)] shadow-[0_0_12px_var(--vh-accent)]"
                  />
                )}
                <span className="flex items-center gap-3 truncate">
                  <Icon className={`h-4 w-4 shrink-0 transition-transform duration-200 ${active ? 'scale-110 text-violet-400' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' ? (
                  <span className="font-mono text-xs text-[var(--vh-text-subtle)] tabular-nums">
                    {item.count}
                  </span>
                ) : item.id === 'music' && isMusicPlaying ? (
                  <span className="text-[11px] font-medium text-violet-300">Playing</span>
                ) : item.id === 'chill' && chillState.enabled ? (
                  <span className="text-[11px] font-medium text-violet-300">On</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Bottom Profile Link */}
        <div className="border-t border-[var(--vh-border)] p-3">
          <button
            type="button"
            onClick={() => handleSelectNav('profile')}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/5"
          >
            <img
              src={profile.avatarUrl || DEFAULT_AVATAR_URL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="h-9 w-9 shrink-0 rounded-lg border border-[var(--vh-border)] object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-[var(--vh-text)]">
                {profile.displayName}
              </div>
              <div className="truncate text-xs text-violet-300">
                Lv.{levelSummary.level} · {levelSummary.title}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col border-r border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]">
            <div className="flex h-14 items-center justify-between border-b border-[var(--vh-border)] px-4">
              <span className="font-display text-base font-bold tracking-tight">VOIDHUB</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--vh-text-muted)] hover:bg-white/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="vh-nav-3d-rail flex-1 space-y-1 overflow-y-auto p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`vh-nav-item-3d flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? 'vh-nav-item-3d-active bg-[var(--vh-accent)]/18 text-[var(--vh-text)] border border-[var(--vh-border-strong)]'
                        : 'text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-[var(--vh-accent)] shadow-[0_0_12px_var(--vh-accent)]"
                      />
                    )}
                    <span className="flex items-center gap-3">
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-violet-400' : ''}`} />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' ? (
                      <span className="font-mono text-xs text-[var(--vh-text-subtle)] tabular-nums">
                        {item.count}
                      </span>
                    ) : item.id === 'music' && isMusicPlaying ? (
                      <span className="text-[11px] font-medium text-violet-300">Playing</span>
                    ) : item.id === 'chill' && chillState.enabled ? (
                      <span className="text-[11px] font-medium text-violet-300">On</span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--vh-border)] bg-[var(--vh-surface)] px-4 backdrop-blur-xl sm:h-16 sm:gap-6 sm:px-6">
          {/* Zone 1: Menu + Breadcrumb */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--vh-border)] text-[var(--vh-text)] hover:bg-white/5 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="font-display font-bold tracking-tight text-[var(--vh-text)] lg:hidden whitespace-nowrap">
                VOIDHUB
              </span>
              <span className="text-[var(--vh-text-subtle)] lg:hidden">/</span>
              <span className="truncate font-display font-semibold text-[var(--vh-text)]">
                {activeTitle}
              </span>
            </div>
          </div>

          {/* Zone 2: Quick Search */}
          <div className="hidden max-w-md flex-1 sm:block">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--vh-text-subtle)]" />
              <input
                type="search"
                value={globalQuery}
                onChange={(e) => {
                  onGlobalQueryChange(e.target.value);
                  if (
                    e.target.value.trim() &&
                    activePage !== 'scripts' &&
                    activePage !== 'favorites' &&
                    activePage !== 'vault' &&
                    activePage !== 'shared'
                  ) {
                    onNavigate('scripts');
                  }
                }}
                placeholder="Search Lua scripts, tags, or games…"
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/80 py-2 pl-9 pr-3 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>
          </div>

          {/* Zone 3: Notifications + Primary Action */}
          <div className="flex shrink-0 items-center gap-2">
            {(cloudUserEmail || notifications.length > 0) && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label="Notifications"
                  className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text-muted)] transition-colors hover:border-[var(--vh-border-strong)] hover:text-[var(--vh-text)]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--vh-accent)] px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="glass-panel absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl p-3 shadow-2xl">
                    <div className="flex items-center justify-between border-b border-[var(--vh-border)] pb-2.5">
                      <span className="font-display text-sm font-semibold text-[var(--vh-text)]">
                        Notifications
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={onMarkAllNotificationsRead}
                          className="flex items-center gap-1 text-xs font-medium text-violet-400 hover:text-violet-300"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="py-6 text-center text-xs text-[var(--vh-text-muted)]">
                          No notifications yet. Achievements, level-ups, and share alerts will appear here.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`rounded-xl border p-2.5 text-xs transition-colors ${
                              n.isRead
                                ? 'border-[var(--vh-border)] bg-white/[0.02] text-[var(--vh-text-muted)]'
                                : 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/12 text-[var(--vh-text)]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!n.isRead) onMarkNotificationRead(n.id);
                                  if (n.type === 'script_shared' || n.type === 'script_comment') {
                                    onNavigate('shared');
                                    setNotifOpen(false);
                                  } else if (
                                    n.type === 'achievement_unlocked' ||
                                    n.type === 'level_up' ||
                                    n.type === 'title_unlocked'
                                  ) {
                                    onNavigate('achievements');
                                    setNotifOpen(false);
                                  }
                                }}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="font-medium text-[var(--vh-text)]">{n.title}</div>
                                {n.body && (
                                  <div className="mt-0.5 text-[11px] text-[var(--vh-text-muted)]">
                                    {n.body}
                                  </div>
                                )}
                                <div className="mt-1 text-[10px] text-[var(--vh-text-subtle)]">
                                  {formatRelativeTime(n.createdAt)}
                                </div>
                              </button>
                              <div className="flex shrink-0 items-center gap-1">
                                {!n.isRead && (
                                  <button
                                    type="button"
                                    onClick={() => onMarkNotificationRead(n.id)}
                                    title="Mark read"
                                    className="rounded-lg p-1 text-violet-300 hover:bg-white/10"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDeleteNotification(n.id)}
                                  title="Delete notification"
                                  className="rounded-lg p-1 text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenNewModal}
              className="accent-glow-btn flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>New Script</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 pb-24 pt-5 sm:px-6 sm:pb-10 sm:pt-6">
          <div key={activePage} className="animate-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Compact Mobile Bottom Quick Nav */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/95 px-2 backdrop-blur-xl lg:hidden"
      >
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'scripts', label: 'Scripts', icon: FileCode2 },
            { id: 'editor', label: 'Editor', icon: Code2 },
            { id: 'vault', label: 'Vault', icon: Lock },
            { id: 'profile', label: 'Profile', icon: User },
          ] as Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activePage === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectNav(tab.id)}
              className={`flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium transition-colors ${
                active ? 'text-violet-400' : 'text-[var(--vh-text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Stack */}
      <div className="pointer-events-none fixed bottom-16 right-4 z-50 flex flex-col gap-2 lg:bottom-5">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl backdrop-blur-xl ${
              toast.tone === 'error'
                ? 'border-red-500/40 bg-red-950/90 text-red-100'
                : toast.tone === 'success'
                ? 'border-violet-500/40 bg-[var(--vh-bg-elevated)]/95 text-[var(--vh-text)]'
                : 'border-[var(--vh-border-strong)] bg-[var(--vh-bg-elevated)]/95 text-[var(--vh-text)]'
            }`}
          >
            <span>{toast.title}</span>
            <button
              type="button"
              onClick={() => onDismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
