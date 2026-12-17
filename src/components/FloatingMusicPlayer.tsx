import React, { useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ListMusic,
  Loader2,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { PageId } from '../types/voidhub';
import { useAudioWorkspace } from '../contexts/AudioWorkspaceContext';
import { formatDurationSeconds } from '../utils/storage';

interface FloatingMusicPlayerProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
}

export const FloatingMusicPlayer: React.FC<FloatingMusicPlayerProps> = ({
  activePage,
  onNavigate,
}) => {
  const {
    tracks,
    currentTrack,
    isPlaying,
    isLoadingTrack,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    miniPlayerHidden,
    musicDrawerExpanded,
    musicError,
    resumePrompt,
    togglePlayPause,
    playTrack,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setMiniPlayerHidden,
    setMusicDrawerExpanded,
    addLocalAudioFiles,
    clearMusicError,
  } = useAudioWorkspace();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // On the dedicated Music page, hide the floating bar unless expanded drawer is explicitly opened
  if (activePage === 'music' && !musicDrawerExpanded) {
    return null;
  }

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat;

  // Compact docked launcher when hidden/minimized (keeps mobile sticky height minimal)
  if (miniPlayerHidden && !musicDrawerExpanded) {
    return (
      <div className="fixed bottom-16 right-3 z-40 lg:bottom-5 lg:right-5">
        <button
          type="button"
          onClick={() => setMiniPlayerHidden(false)}
          aria-label="Show floating music player"
          className="glass-panel-interactive flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--vh-border-strong)] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
          title={`Now selected: ${currentTrack.title}`}
        >
          <div className="relative h-full w-full overflow-hidden rounded-xl">
            <img
              src={currentTrack.artworkUrl}
              alt={currentTrack.title}
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
              {isPlaying ? <Music2 className="h-4 w-4 text-violet-300" /> : <Play className="h-4 w-4" />}
            </span>
          </div>
        </button>
      </div>
    );
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void addLocalAudioFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Expanded Floating Player Panel / Mobile Bottom Sheet */}
      {musicDrawerExpanded ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-end sm:justify-end sm:bg-transparent sm:p-5 sm:pointer-events-none"
          role="dialog"
          aria-label="Expanded music player"
        >
          <div
            className="sm:hidden fixed inset-0"
            onClick={() => setMusicDrawerExpanded(false)}
            aria-hidden="true"
          />
          <section className="glass-panel pointer-events-auto relative z-10 flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[var(--vh-border-strong)] bg-[var(--vh-bg-elevated)]/95 shadow-[0_24px_64px_rgba(0,0,0,0.75)] sm:w-[390px] sm:rounded-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--vh-border)] px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
                <Music2 className="h-4 w-4" />
                <span>VOIDHUB Audio</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMusicDrawerExpanded(false);
                    onNavigate('music');
                  }}
                  title="Open full Music Library"
                  className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                >
                  <ListMusic className="h-3.5 w-3.5" />
                  <span>Library</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMusicDrawerExpanded(false)}
                  aria-label="Collapse floating player"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                >
                  <Minimize2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {musicError && (
                <div className="flex items-start justify-between gap-2 rounded-xl border border-red-500/35 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                  <span>{musicError}</span>
                  <button
                    type="button"
                    onClick={clearMusicError}
                    className="shrink-0 text-red-300 hover:text-white"
                    aria-label="Dismiss error"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Artwork + Track Metadata */}
              <div className="flex items-center gap-4">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[var(--vh-border-strong)] shadow-lg">
                  <img
                    src={currentTrack.artworkUrl}
                    alt={currentTrack.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-display text-base font-bold text-[var(--vh-text)]">
                    {currentTrack.title}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-[var(--vh-text-muted)]">
                    {currentTrack.artist} · {currentTrack.album}
                  </p>
                  {resumePrompt && !isPlaying && (
                    <p className="mt-1.5 text-[11px] font-medium text-violet-300">
                      Tap Play to resume from {formatDurationSeconds(currentTime)}
                    </p>
                  )}
                </div>
              </div>

              {/* Seekable Progress Bar */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.1}
                  value={Math.min(currentTime, Math.max(1, duration))}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Seek track position"
                  className="vh-slider w-full"
                />
                <div className="flex items-center justify-between font-mono text-[11px] text-[var(--vh-text-muted)] tabular-nums">
                  <span>{formatDurationSeconds(currentTime)}</span>
                  <span>{formatDurationSeconds(duration)}</span>
                </div>
              </div>

              {/* Primary Transport Controls */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                  aria-pressed={shuffle}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                    shuffle
                      ? 'bg-[var(--vh-accent)]/20 text-violet-300 border border-[var(--vh-border-strong)]'
                      : 'text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]'
                  }`}
                >
                  <Shuffle className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void prevTrack()}
                    aria-label="Previous track"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text)] hover:bg-white/10"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void togglePlayPause()}
                    aria-label={isPlaying ? 'Pause music' : 'Play music'}
                    className="accent-glow-btn flex h-12 w-12 items-center justify-center rounded-2xl"
                  >
                    {isLoadingTrack ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="h-5 w-5" />
                    ) : (
                      <Play className="h-5 w-5 translate-x-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void nextTrack(false)}
                    aria-label="Next track"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text)] hover:bg-white/10"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={cycleRepeat}
                  aria-label={`Repeat mode: ${repeat}`}
                  title={`Repeat: ${repeat}`}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                    repeat !== 'off'
                      ? 'bg-[var(--vh-accent)]/20 text-violet-300 border border-[var(--vh-border-strong)]'
                      : 'text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]'
                  }`}
                >
                  <RepeatIcon className="h-4 w-4" />
                </button>
              </div>

              {/* Volume Control */}
              <div className="flex items-center gap-3 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] px-3 py-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-violet-400" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Music volume"
                  className="vh-slider flex-1"
                />
                <span className="w-9 text-right font-mono text-xs text-[var(--vh-text-muted)] tabular-nums">
                  {Math.round((muted ? 0 : volume) * 100)}%
                </span>
              </div>

              {/* Quick Queue */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--vh-text-subtle)]">
                    Up Next · {tracks.length} tracks
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-violet-300 hover:bg-violet-500/15"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Audio
                  </button>
                </div>

                <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                  {tracks.map((track) => {
                    const active = track.id === currentTrack.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => void playTrack(track.id, true)}
                        className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                          active
                            ? 'border border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15'
                            : 'border border-transparent hover:bg-white/5'
                        }`}
                      >
                        <img
                          src={track.artworkUrl}
                          alt={track.title}
                          className="h-8 w-8 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`truncate text-xs font-medium ${
                              active ? 'text-violet-200' : 'text-[var(--vh-text)]'
                            }`}
                          >
                            {track.title}
                          </div>
                          <div className="truncate text-[11px] text-[var(--vh-text-subtle)]">
                            {track.artist}
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--vh-text-subtle)] tabular-nums">
                          {track.durationSeconds > 0
                            ? formatDurationSeconds(track.durationSeconds)
                            : '--:--'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* Compact Persistent Floating Mini-Player */
        <>
          {/* Mobile Mini-Dock (compact corner dock <= 15% mobile height budget & never blocks Editor keyboard) */}
          <div className="fixed bottom-16 right-3 z-40 flex items-center gap-1 rounded-2xl border border-[var(--vh-border-strong)] bg-[var(--vh-bg-elevated)]/95 p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-xl lg:hidden">
            <button
              type="button"
              onClick={() => setMusicDrawerExpanded(true)}
              className="flex min-h-[40px] max-w-[165px] items-center gap-2 rounded-xl px-1.5 text-left"
              aria-label={`Open music player for ${currentTrack.title}`}
            >
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-8 w-8 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[var(--vh-text)]">
                  {currentTrack.title}
                </div>
                <div className="font-mono text-[10px] text-violet-300 tabular-nums">
                  {formatDurationSeconds(currentTime)} / {formatDurationSeconds(duration)}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void togglePlayPause()}
              aria-label={isPlaying ? 'Pause music' : 'Play music'}
              className="accent-glow-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            >
              {isLoadingTrack ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMusicDrawerExpanded(true)}
              aria-label="Expand music player"
              className="flex h-10 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--vh-text-muted)] hover:bg-white/5"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
          </div>

          {/* Desktop Persistent Floating Mini-Player */}
          <aside
            aria-label="Floating music mini-player"
            className="glass-panel fixed bottom-5 right-5 z-40 hidden w-[364px] flex-col overflow-hidden rounded-2xl border border-[var(--vh-border-strong)] bg-[var(--vh-bg-elevated)]/92 shadow-[0_20px_50px_rgba(0,0,0,0.65)] lg:flex"
          >
            {/* Top thin progress bar */}
            <div className="h-1 w-full bg-white/10">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-purple-400 transition-[width] duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="flex items-center gap-3 px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setMusicDrawerExpanded(true)}
                className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[var(--vh-border)]"
                title="Expand floating player"
              >
                <img
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  className="h-full w-full object-cover transition-transform group-hover:scale-105"
                />
              </button>

              <button
                type="button"
                onClick={() => setMusicDrawerExpanded(true)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="truncate text-sm font-semibold text-[var(--vh-text)]">
                  {currentTrack.title}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--vh-text-muted)]">
                  <span className="truncate">{currentTrack.artist}</span>
                  <span>·</span>
                  <span className="font-mono text-[11px] text-violet-300 tabular-nums shrink-0">
                    {formatDurationSeconds(currentTime)}/{formatDurationSeconds(duration)}
                  </span>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void prevTrack()}
                  aria-label="Previous track"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void togglePlayPause()}
                  aria-label={isPlaying ? 'Pause music' : 'Play music'}
                  className="accent-glow-btn flex h-9 w-9 items-center justify-center rounded-xl"
                >
                  {isLoadingTrack ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4 translate-x-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void nextTrack(false)}
                  aria-label="Next track"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMusicDrawerExpanded(true)}
                  aria-label="Expand music player"
                  title="Expand controls"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setMiniPlayerHidden(true)}
                  aria-label="Minimize to corner icon"
                  title="Minimize player"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
};
