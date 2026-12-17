import React, { useRef } from 'react';
import {
  CloudRain,
  Flame,
  Moon,
  Music2,
  Pause,
  Play,
  Power,
  RotateCcw,
  Sparkles,
  Trees,
  Upload,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import type { ChillSoundId, PageId } from '../types/voidhub';
import { CHILL_PRESETS, useAudioWorkspace } from '../contexts/AudioWorkspaceContext';
import { CHILL_SOUNDS } from '../lib/chillAmbienceEngine';
import { ChillAmbientBackdrop } from '../components/ChillAmbientBackdrop';

interface ChillModePageProps {
  onNavigate: (page: PageId) => void;
}

const SOUND_ICONS: Record<ChillSoundId, React.ComponentType<{ className?: string }>> = {
  rain: CloudRain,
  ocean: Waves,
  fireplace: Flame,
  night: Moon,
  forest: Trees,
};

export const ChillModePage: React.FC<ChillModePageProps> = ({ onNavigate }) => {
  const {
    chillState,
    chillNeedsResumeGesture,
    activeChillChannelCount,
    toggleChillMode,
    resumeChillAudio,
    setChillMasterVolume,
    setChillBackdropAcrossApp,
    setActiveAmbienceScene,
    toggleChillChannel,
    setChillChannelVolume,
    applyChillPreset,
    uploadChillChannelAudio,
    resetChillChannelAudio,
    muteAllChillChannels,
    stopAllAudio,
    currentTrack,
    isPlaying,
    togglePlayPause,
  } = useAudioWorkspace();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<ChillSoundId>('rain');

  const triggerChannelUpload = (id: ChillSoundId) => {
    uploadTargetRef.current = id;
    fileInputRef.current?.click();
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void uploadChillChannelAudio(uploadTargetRef.current, file);
          }
          e.target.value = '';
        }}
      />

      {/* Page Header & Master Power Switch */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vh-text)] sm:text-3xl">
            Chill Mode
          </h1>
          <p className="mt-1 text-sm text-[var(--vh-text-muted)]">
            Mix multiple ambient soundscapes with reactive obsidian-purple backgrounds while coding.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {(chillState.enabled || isPlaying) && (
            <button
              type="button"
              onClick={stopAllAudio}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-[var(--vh-text-muted)] hover:border-red-500/40 hover:text-red-300"
            >
              <VolumeX className="h-4 w-4" />
              <span>Stop All Audio</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void toggleChillMode()}
            aria-pressed={chillState.enabled}
            className={`flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold sm:text-sm transition-all ${
              chillState.enabled
                ? 'accent-glow-btn'
                : 'border border-[var(--vh-border-strong)] bg-white/[0.05] text-[var(--vh-text)] hover:bg-white/10'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>{chillState.enabled ? 'Chill Mode Enabled' : 'Enable Chill Mode'}</span>
          </button>
        </div>
      </div>

      {/* Browser Autoplay Resume Prompt */}
      {chillState.enabled && chillNeedsResumeGesture && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[var(--vh-border-strong)] bg-[var(--vh-accent)]/15 px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="text-sm text-[var(--vh-text)]">
            Your previous Chill Mode mix is ready. Tap Resume to start browser audio playback.
          </div>
          <button
            type="button"
            onClick={() => void resumeChillAudio()}
            className="accent-glow-btn flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-4 text-xs font-semibold"
          >
            <Play className="h-4 w-4" />
            <span>Resume Ambience</span>
          </button>
        </div>
      )}

      {/* Animated Atmospheric Stage + Master Volume */}
      <section className="glass-panel relative overflow-hidden rounded-2xl border border-[var(--vh-border-strong)] p-5 sm:p-6">
        <ChillAmbientBackdrop
          scene={chillState.activeAmbience}
          active={true}
          variant="preview"
        />

        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
                <Sparkles className="h-4 w-4" />
                <span>
                  {chillState.enabled
                    ? `Active Atmosphere · ${activeChillChannelCount} sound${activeChillChannelCount === 1 ? '' : 's'} mixed`
                    : 'Atmosphere Preview · Paused'}
                </span>
              </div>
              <h2 className="mt-1 font-display text-xl font-bold text-[var(--vh-text)] sm:text-2xl">
                {CHILL_SOUNDS.find((s) => s.id === chillState.activeAmbience)?.label || 'Rain Ambience'}
              </h2>
              <p className="mt-0.5 text-sm text-[var(--vh-text-muted)]">
                {CHILL_SOUNDS.find((s) => s.id === chillState.activeAmbience)?.subtitle}
              </p>
            </div>

            {/* Scene Visual Selector */}
            <div className="flex flex-wrap gap-2">
              {CHILL_SOUNDS.map((sound) => {
                const Icon = SOUND_ICONS[sound.id];
                const isScene = chillState.activeAmbience === sound.id;
                return (
                  <button
                    key={sound.id}
                    type="button"
                    onClick={() => setActiveAmbienceScene(sound.id)}
                    className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                      isScene
                        ? 'border-violet-400/60 bg-violet-500/25 text-white shadow-[0_0_20px_-4px_rgba(139,92,246,0.5)]'
                        : 'border-[var(--vh-border)] bg-black/35 text-[var(--vh-text-muted)] hover:border-[var(--vh-border-strong)] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{sound.label.replace(' Ambience', '')}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Master Mixer Bar */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--vh-border)] bg-black/35 p-4 backdrop-blur-md md:grid-cols-12 md:items-center">
            <div className="flex items-center gap-3 md:col-span-6">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
                <Volume2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-[var(--vh-text)]">Master Ambience Volume</span>
                  <span className="font-mono text-violet-300 tabular-nums">
                    {Math.round(chillState.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={chillState.masterVolume}
                  onChange={(e) => setChillMasterVolume(Number(e.target.value))}
                  aria-label="Master Chill Mode volume"
                  className="vh-slider w-full"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-6 md:justify-end">
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--vh-border)] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[var(--vh-text)]">
                <input
                  type="checkbox"
                  checked={chillState.backdropAcrossApp}
                  onChange={(e) => setChillBackdropAcrossApp(e.target.checked)}
                  className="h-4 w-4 accent-violet-500"
                />
                <span>Show animated background across workspace</span>
              </label>

              {chillState.enabled && (
                <button
                  type="button"
                  onClick={muteAllChillChannels}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--vh-border)] bg-white/[0.04] px-3 text-xs font-medium text-[var(--vh-text-muted)] hover:text-white"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause Chill</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Curated Quick Mix Presets */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[var(--vh-text)]">
            Atmospheric Presets
          </h2>
          <span className="text-xs text-[var(--vh-text-muted)]">
            Tap any preset to blend channels & switch background
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {CHILL_PRESETS.map((preset) => {
            const Icon = SOUND_ICONS[preset.scene];
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => void applyChillPreset(preset)}
                className="glass-panel-interactive flex min-h-[82px] flex-col justify-between rounded-2xl p-4 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-[var(--vh-text)]">
                    {preset.name}
                  </span>
                  <Icon className="h-4 w-4 shrink-0 text-violet-400" />
                </div>
                <p className="mt-1.5 text-xs text-[var(--vh-text-muted)]">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5-Channel Sound Mixer Grid */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--vh-text)]">
          Ambient Sound Mixer
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {CHILL_SOUNDS.map((sound) => {
            const channel = chillState.channels[sound.id];
            const Icon = SOUND_ICONS[sound.id];
            const isActive = chillState.enabled && channel.enabled && channel.volume > 0.001;

            return (
              <article
                key={sound.id}
                className={`glass-panel flex flex-col justify-between rounded-2xl p-5 transition-all ${
                  channel.enabled
                    ? 'border-[var(--vh-border-strong)] bg-[var(--vh-surface-hover)]'
                    : 'opacity-85'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <button
                      type="button"
                      onClick={() => void toggleChillChannel(sound.id)}
                      aria-label={`Toggle ${sound.label}`}
                      aria-pressed={channel.enabled}
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition-all ${
                        isActive
                          ? 'accent-glow-btn border-transparent'
                          : channel.enabled
                          ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                          : 'border-[var(--vh-border)] bg-white/[0.03] text-[var(--vh-text-muted)] hover:text-white'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </button>
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-[var(--vh-text)]">
                        {sound.label}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--vh-text-muted)]">
                        {sound.subtitle}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void toggleChillChannel(sound.id)}
                    className={`min-h-[36px] shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      channel.enabled
                        ? 'border border-violet-400/40 bg-violet-500/20 text-violet-200'
                        : 'border border-[var(--vh-border)] text-[var(--vh-text-muted)] hover:text-[var(--vh-text)]'
                    }`}
                  >
                    {channel.enabled ? 'Active' : 'Off'}
                  </button>
                </div>

                {/* Individual Volume Slider */}
                <div className="mt-5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--vh-text-muted)]">Channel Level</span>
                    <span className="font-mono text-violet-300 tabular-nums">
                      {Math.round(channel.volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={channel.volume}
                    onChange={(e) => setChillChannelVolume(sound.id, Number(e.target.value))}
                    aria-label={`${sound.label} volume`}
                    className="vh-slider w-full"
                  />
                </div>

                {/* Custom Audio Override Footer */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--vh-border)] pt-3">
                  <span className="truncate text-[11px] text-[var(--vh-text-subtle)]">
                    {channel.customAudioName
                      ? `Custom: ${channel.customAudioName}`
                      : 'Built-in procedural ambience'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {channel.customAudioName && (
                      <button
                        type="button"
                        onClick={() => void resetChillChannelAudio(sound.id)}
                        title="Restore built-in sound"
                        className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2 text-[11px] text-[var(--vh-text-muted)] hover:text-white"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => triggerChannelUpload(sound.id)}
                      className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--vh-border)] px-2.5 text-[11px] font-medium text-violet-300 hover:bg-violet-500/15"
                    >
                      <Upload className="h-3 w-3" />
                      <span>Custom Audio</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {/* Layer with Music Card */}
          <article className="glass-panel flex flex-col justify-between rounded-2xl border-dashed p-5">
            <div className="flex items-start gap-3">
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-12 w-12 shrink-0 rounded-2xl border border-[var(--vh-border-strong)] object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-300">
                  <Music2 className="h-3.5 w-3.5" />
                  <span>Layer With Music</span>
                </div>
                <h3 className="mt-0.5 truncate font-display text-base font-bold text-[var(--vh-text)]">
                  {currentTrack.title}
                </h3>
                <p className="truncate text-xs text-[var(--vh-text-muted)]">
                  {currentTrack.artist} · Plays alongside Chill Mode
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void togglePlayPause()}
                className="accent-glow-btn flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl text-xs font-semibold"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                <span>{isPlaying ? 'Pause Music' : 'Play Music'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('music')}
                className="flex min-h-[42px] items-center justify-center rounded-xl border border-[var(--vh-border)] px-3.5 text-xs font-medium text-[var(--vh-text)] hover:bg-white/5"
              >
                Open Playlist
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
};
