import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  MoonStar,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { PageId } from '../types/voidhub';
import { useAudioWorkspace } from '../contexts/AudioWorkspaceContext';
import { formatBytes, formatDurationSeconds } from '../utils/storage';

interface MusicPageProps {
  onNavigate: (page: PageId) => void;
}

export const MusicPage: React.FC<MusicPageProps> = ({ onNavigate }) => {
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
    musicError,
    resumePrompt,
    chillState,
    activeChillChannelCount,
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
    addLocalAudioFiles,
    removeCustomTrack,
    clearMusicError,
    toggleChillMode,
  } = useAudioWorkspace();

  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'builtin' | 'local-file'>('all');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks.filter((t) => {
      if (sourceFilter !== 'all' && t.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
      );
    });
  }, [tracks, query, sourceFilter]);

  const customCount = useMemo(
    () => tracks.filter((t) => t.source === 'local-file').length,
    [tracks]
  );

  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void addLocalAudioFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-6">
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

      {/* Top Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)] sm:text-3xl">
            Music Studio
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Royalty-free focus sessions and your private local audio playlist, synced across all pages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMiniPlayerHidden(!miniPlayerHidden)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/[0.06]"
          >
            {miniPlayerHidden ? <EyeOff className="h-4 w-4 text-[var(--vh-text-muted)]" /> : <Eye className="h-4 w-4 text-violet-400" />}
            <span>{miniPlayerHidden ? 'Mini-Player Docked' : 'Mini-Player Active'}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="accent-glow-btn flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Add Audio Files</span>
          </button>
        </div>
      </div>

      {musicError && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-500/35 bg-red-950/45 px-4 py-3 text-sm text-red-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{musicError}</span>
          </div>
          <button
            type="button"
            onClick={clearMusicError}
            aria-label="Dismiss audio error"
            className="rounded-lg p-1 text-red-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Split Deck */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Now Playing Deck */}
        <section className="glass-panel flex flex-col justify-between rounded-2xl p-5 sm:p-6 lg:col-span-5">
          <div className="space-y-5">
            <div className="relative mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-2xl border border-[var(--vh-border-strong)] shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white/90">
                <span className="truncate font-medium">
                  {currentTrack.source === 'builtin' ? 'Built-in Session' : 'Personal File'}
                </span>
                <span className="font-mono tabular-nums">
                  {isPlaying ? 'Playing' : resumePrompt ? 'Paused' : 'Ready'}
                </span>
              </div>
            </div>

            <div className="text-center">
              <h2 className="truncate font-display text-xl font-bold text-[var(--vh-text)]">
                {currentTrack.title}
              </h2>
              <p className="mt-1 truncate text-sm text-[var(--vh-text-muted)]">
                {currentTrack.artist} · {currentTrack.album}
              </p>
            </div>

            {/* Seek Slider & Timestamps */}
            <div className="space-y-2">
              <input
                type="range"
                min={0}
                max={Math.max(1, duration)}
                step={0.1}
                value={Math.min(currentTime, Math.max(1, duration))}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="Track progress"
                className="vh-slider w-full"
              />
              <div className="flex items-center justify-between font-mono text-xs text-[var(--vh-text-muted)] tabular-nums">
                <span>{formatDurationSeconds(currentTime)}</span>
                <span>{formatDurationSeconds(duration)}</span>
              </div>
            </div>

            {/* Playback Controls */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={toggleShuffle}
                aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                aria-pressed={shuffle}
                className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                  shuffle
                    ? 'border border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/20 text-violet-300'
                    : 'text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]'
                }`}
              >
                <Shuffle className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void prevTrack()}
                  aria-label="Previous track"
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/10"
                >
                  <SkipBack className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={() => void togglePlayPause()}
                  aria-label={isPlaying ? 'Pause music' : 'Play music'}
                  className="accent-glow-btn flex h-14 w-14 items-center justify-center rounded-2xl"
                >
                  {isLoadingTrack ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-6 w-6" />
                  ) : (
                    <Play className="h-6 w-6 translate-x-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void nextTrack(false)}
                  aria-label="Next track"
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text)] hover:border-[var(--vh-border-strong)] hover:bg-white/10"
                >
                  <SkipForward className="h-5 w-5" />
                </button>
              </div>

              <button
                type="button"
                onClick={cycleRepeat}
                aria-label={`Repeat mode: ${repeat}`}
                title={`Repeat: ${repeat}`}
                className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                  repeat !== 'off'
                    ? 'border border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/20 text-violet-300'
                    : 'text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]'
                }`}
              >
                <RepeatIcon className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Volume & Chill Bridge */}
          <div className="mt-6 space-y-3 border-t border-[var(--vh-border)] pt-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute volume' : 'Mute volume'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]"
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
                aria-label="Master music volume"
                className="vh-slider flex-1"
              />
              <span className="w-10 text-right font-mono text-xs text-[var(--vh-text-muted)] tabular-nums">
                {Math.round((muted ? 0 : volume) * 100)}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--vh-text)]">
                  <MoonStar className="h-3.5 w-3.5 text-violet-400" />
                  <span>Chill Mode Ambience</span>
                </div>
                <div className="truncate text-[11px] text-[var(--vh-text-muted)]">
                  {chillState.enabled
                    ? `Active · ${activeChillChannelCount} ambient layer${activeChillChannelCount === 1 ? '' : 's'} mixed`
                    : 'Layer rain, waves, or fireplace behind your music'}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleChillMode()}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                    chillState.enabled
                      ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
                      : 'border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  {chillState.enabled ? 'On' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('chill')}
                  className="min-h-[36px] rounded-lg border border-[var(--vh-border)] px-2.5 text-xs font-medium text-[var(--vh-text-muted)] hover:bg-white/5 hover:text-[var(--vh-text)]"
                >
                  Mixer
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Playlist & Local Uploads */}
        <section className="glass-panel flex flex-col rounded-2xl p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-col gap-3 border-b border-[var(--vh-border)] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--vh-text)]">
                Playlist & Personal Tracks
              </h2>
              <p className="text-xs text-[var(--vh-text-muted)] tabular-nums">
                {tracks.length} total tracks · {customCount} uploaded locally
              </p>
            </div>

            {/* Filter Segments */}
            <div className="flex items-center gap-1 rounded-xl border border-[var(--vh-border)] bg-white/[0.02] p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'builtin', label: 'Built-in' },
                  { id: 'local-file', label: 'Uploaded' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceFilter(tab.id)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors ${
                    sourceFilter === tab.id
                      ? 'bg-[var(--vh-accent)]/25 text-violet-200'
                      : 'text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Search + Drop Zone */}
          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--vh-text-subtle)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter playlist by title, artist, or album…"
                className="w-full rounded-xl border border-[var(--vh-border)] bg-[var(--vh-bg-elevated)]/80 py-2.5 pl-9 pr-3 text-sm text-[var(--vh-text)] placeholder:text-[var(--vh-text-subtle)] focus:border-[var(--vh-accent)] focus:outline-none"
              />
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-center transition-colors sm:flex-row sm:text-left ${
                isDragging
                  ? 'border-violet-400 bg-violet-500/15'
                  : 'border-[var(--vh-border-strong)] bg-white/[0.02]'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                  <Upload className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--vh-text)]">
                    Import personal audio files
                  </div>
                  <div className="text-[11px] text-[var(--vh-text-muted)]">
                    Supports MP3, WAV, OGG, M4A, and FLAC — saved privately in your browser.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] shrink-0 rounded-xl border border-[var(--vh-border-strong)] bg-white/[0.04] px-3.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/20"
              >
                Choose Files
              </button>
            </div>
          </div>

          {/* Track List */}
          <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
            {filteredTracks.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--vh-border)] bg-white/[0.015] px-4 py-10 text-center">
                <Music2 className="h-8 w-8 text-[var(--vh-text-subtle)]" />
                <p className="mt-3 text-sm font-medium text-[var(--vh-text)]">
                  No matching tracks found
                </p>
                <p className="mt-1 text-xs text-[var(--vh-text-muted)]">
                  {sourceFilter === 'local-file'
                    ? 'Upload your own MP3 or WAV audio files to build a custom coding playlist.'
                    : 'Try clearing your search filter or adding a new local audio track.'}
                </p>
              </div>
            ) : (
              filteredTracks.map((track, idx) => {
                const active = track.id === currentTrack.id;
                const rowPlaying = active && isPlaying;
                return (
                  <div
                    key={track.id}
                    className={`flex min-h-[60px] items-center gap-3 rounded-xl border px-3 py-2 transition-colors ${
                      active
                        ? 'border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/14'
                        : 'border-[var(--vh-border)] bg-white/[0.02] hover:border-[var(--vh-border-strong)] hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        active ? void togglePlayPause() : void playTrack(track.id, true)
                      }
                      aria-label={rowPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                      className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[var(--vh-border)]"
                    >
                      <img
                        src={track.artworkUrl}
                        alt={track.title}
                        className="h-full w-full object-cover"
                      />
                      <span
                        className={`absolute inset-0 flex items-center justify-center bg-black/50 text-white transition-opacity ${
                          active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {rowPlaying ? (
                          <Pause className="h-4 w-4 text-violet-300" />
                        ) : (
                          <Play className="h-4 w-4 translate-x-0.5" />
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        active ? void togglePlayPause() : void playTrack(track.id, true)
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[var(--vh-text-subtle)] tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={`truncate text-sm font-semibold ${
                            active ? 'text-violet-200' : 'text-[var(--vh-text)]'
                          }`}
                        >
                          {track.title}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-xs text-[var(--vh-text-muted)]">
                        {track.artist} · {track.album}
                        {track.fileSize ? ` · ${formatBytes(track.fileSize)}` : ''}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-xs text-[var(--vh-text-muted)] tabular-nums">
                        {track.durationSeconds > 0
                          ? formatDurationSeconds(track.durationSeconds)
                          : '--:--'}
                      </span>

                      {track.source === 'local-file' && (
                        <button
                          type="button"
                          onClick={() => void removeCustomTrack(track.id)}
                          aria-label={`Delete ${track.title}`}
                          title="Remove track"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--vh-text-subtle)] hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
