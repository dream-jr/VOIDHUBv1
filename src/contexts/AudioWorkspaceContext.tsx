import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  ChillChannelSettings,
  ChillSoundId,
  MusicTrack,
  PersistedChillState,
  PersistedMusicState,
  RepeatMode,
  ToastMessage,
} from '../types/voidhub';
import {
  BUILTIN_MUSIC_TRACKS,
  createId,
  loadChillStateFromLocal,
  loadMusicStateFromLocal,
  saveChillStateToLocal,
  saveMusicStateToLocal,
} from '../utils/storage';
import {
  deleteAudioBlob,
  isSupportedAudioFile,
  loadAudioBlob,
  readAudioFileDuration,
  saveAudioBlob,
  stripFileExtension,
} from '../lib/audioStorage';
import { getOrCreatePresetAudioUrl } from '../lib/musicSynth';
import { ChillAmbienceEngine } from '../lib/chillAmbienceEngine';

export interface ChillPreset {
  id: string;
  name: string;
  description: string;
  scene: ChillSoundId;
  channels: Partial<Record<ChillSoundId, { enabled: boolean; volume: number }>>;
}

export const CHILL_PRESETS: ChillPreset[] = [
  {
    id: 'stormy-coding',
    name: 'Midnight Hearth',
    description: 'Gentle rain against dark glass with a warm crackling fire',
    scene: 'rain',
    channels: {
      rain: { enabled: true, volume: 0.68 },
      fireplace: { enabled: true, volume: 0.48 },
      night: { enabled: true, volume: 0.22 },
      ocean: { enabled: false, volume: 0.4 },
      forest: { enabled: false, volume: 0.4 },
    },
  },
  {
    id: 'coastal-void',
    name: 'Coastal Drift',
    description: 'Deep nocturnal ocean swells under a quiet starry sky',
    scene: 'ocean',
    channels: {
      ocean: { enabled: true, volume: 0.72 },
      night: { enabled: true, volume: 0.35 },
      rain: { enabled: false, volume: 0.4 },
      fireplace: { enabled: false, volume: 0.4 },
      forest: { enabled: false, volume: 0.4 },
    },
  },
  {
    id: 'misty-pine',
    name: 'Misty Pines',
    description: 'Soft woodland canopy wind with distant rain mist',
    scene: 'forest',
    channels: {
      forest: { enabled: true, volume: 0.7 },
      rain: { enabled: true, volume: 0.36 },
      fireplace: { enabled: false, volume: 0.4 },
      ocean: { enabled: false, volume: 0.4 },
      night: { enabled: false, volume: 0.3 },
    },
  },
  {
    id: 'ember-cabin',
    name: 'Ember Cabin',
    description: 'Focused indoor hearth crackle while night settles outside',
    scene: 'fireplace',
    channels: {
      fireplace: { enabled: true, volume: 0.76 },
      night: { enabled: true, volume: 0.3 },
      rain: { enabled: false, volume: 0.4 },
      ocean: { enabled: false, volume: 0.4 },
      forest: { enabled: false, volume: 0.4 },
    },
  },
];

interface AudioWorkspaceContextValue {
  // Music Player
  tracks: MusicTrack[];
  currentTrack: MusicTrack;
  isPlaying: boolean;
  isLoadingTrack: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  miniPlayerHidden: boolean;
  musicDrawerExpanded: boolean;
  musicError: string | null;
  resumePrompt: boolean;
  togglePlayPause: () => Promise<void>;
  playTrack: (trackId: string, startAtZero?: boolean) => Promise<void>;
  pauseMusic: () => void;
  nextTrack: (fromEnded?: boolean) => Promise<void>;
  prevTrack: () => Promise<void>;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setMiniPlayerHidden: (hidden: boolean) => void;
  setMusicDrawerExpanded: (expanded: boolean) => void;
  addLocalAudioFiles: (files: FileList | File[]) => Promise<number>;
  removeCustomTrack: (trackId: string) => Promise<void>;
  clearMusicError: () => void;

  // Chill Mode
  chillState: PersistedChillState;
  chillNeedsResumeGesture: boolean;
  activeChillChannelCount: number;
  toggleChillMode: () => Promise<void>;
  setChillEnabled: (enabled: boolean) => Promise<void>;
  resumeChillAudio: () => Promise<void>;
  setChillMasterVolume: (volume: number) => void;
  setChillBackdropAcrossApp: (enabled: boolean) => void;
  setActiveAmbienceScene: (scene: ChillSoundId) => void;
  toggleChillChannel: (id: ChillSoundId) => Promise<void>;
  setChillChannelVolume: (id: ChillSoundId, volume: number) => void;
  applyChillPreset: (preset: ChillPreset) => Promise<void>;
  uploadChillChannelAudio: (id: ChillSoundId, file: File) => Promise<void>;
  resetChillChannelAudio: (id: ChillSoundId) => Promise<void>;
  muteAllChillChannels: () => void;
  stopAllAudio: () => void;
}

const AudioWorkspaceContext = createContext<AudioWorkspaceContextValue | null>(null);

interface AudioWorkspaceProviderProps {
  onToast: (title: string, tone?: ToastMessage['tone']) => void;
  children: React.ReactNode;
}

export const AudioWorkspaceProvider: React.FC<AudioWorkspaceProviderProps> = ({
  onToast,
  children,
}) => {
  const initialMusic = useRef(loadMusicStateFromLocal()).current;
  const initialChill = useRef(loadChillStateFromLocal()).current;

  const [musicState, setMusicState] = useState<PersistedMusicState>(initialMusic);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialMusic.currentTime);
  const [duration, setDuration] = useState<number>(0);
  const [musicDrawerExpanded, setMusicDrawerExpanded] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [resumePrompt, setResumePrompt] = useState(initialMusic.wasPlaying);

  const [chillState, setChillState] = useState<PersistedChillState>(initialChill);
  const [chillNeedsResumeGesture, setChillNeedsResumeGesture] = useState(initialChill.enabled);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const customBlobUrlsRef = useRef<Map<string, string>>(new Map());
  const loadedTrackIdRef = useRef<string | null>(null);
  const pendingSeekRef = useRef<number | null>(initialMusic.currentTime > 0 ? initialMusic.currentTime : null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const chillEngineRef = useRef<ChillAmbienceEngine | null>(null);
  const chillAudioUnlockedRef = useRef(false);

  const tracks = useMemo<MusicTrack[]>(
    () => [...BUILTIN_MUSIC_TRACKS, ...musicState.customTracks],
    [musicState.customTracks]
  );

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  const currentTrack = useMemo<MusicTrack>(() => {
    return (
      tracks.find((t) => t.id === musicState.currentTrackId) ||
      BUILTIN_MUSIC_TRACKS[0]
    );
  }, [tracks, musicState.currentTrackId]);

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;

  const musicStateRef = useRef(musicState);
  musicStateRef.current = musicState;

  // Persist music state cleanly (throttled time updates handled below)
  useEffect(() => {
    saveMusicStateToLocal(musicState);
  }, [musicState]);

  useEffect(() => {
    saveChillStateToLocal(chillState);
  }, [chillState]);

  // Initialize hidden <audio> element once
  if (typeof window !== 'undefined' && !audioElRef.current) {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.crossOrigin = 'anonymous';
    audioElRef.current = audio;
  }

  // Initialize Chill Ambience Engine once
  if (typeof window !== 'undefined' && !chillEngineRef.current) {
    chillEngineRef.current = new ChillAmbienceEngine();
  }

  // Cleanup on unmount
  useEffect(() => {
    const urlsMap = customBlobUrlsRef.current;
    const engine = chillEngineRef.current;
    const audio = audioElRef.current;
    return () => {
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      for (const url of urlsMap.values()) {
        URL.revokeObjectURL(url);
      }
      urlsMap.clear();
      engine?.dispose();
    };
  }, []);

  const resolveTrackSource = useCallback(
    async (track: MusicTrack): Promise<{ url: string; fallbackDuration: number } | null> => {
      if (track.source === 'builtin') {
        const presetId = track.presetId || 'obsidian-drift';
        const { url, durationSeconds } = getOrCreatePresetAudioUrl(presetId);
        return { url, fallbackDuration: durationSeconds };
      }

      const cachedUrl = customBlobUrlsRef.current.get(track.id);
      if (cachedUrl) {
        return { url: cachedUrl, fallbackDuration: track.durationSeconds };
      }

      const stored = await loadAudioBlob(`track:${track.id}`);
      if (!stored) {
        return null;
      }

      const url = URL.createObjectURL(stored.blob);
      customBlobUrlsRef.current.set(track.id, url);
      return { url, fallbackDuration: track.durationSeconds };
    },
    []
  );

  const loadTrackIntoElement = useCallback(
    async (track: MusicTrack, autoPlay: boolean, seekSeconds?: number) => {
      const audio = audioElRef.current;
      if (!audio) return;

      setIsLoadingTrack(true);
      setMusicError(null);

      try {
        const resolved = await resolveTrackSource(track);
        if (!resolved) {
          audio.pause();
          audio.removeAttribute('src');
          setIsPlaying(false);
          setIsLoadingTrack(false);
          setMusicError(
            `Audio file for "${track.title}" could not be found in local storage. Re-upload the file or choose another track.`
          );
          onToast(`Missing audio file: ${track.title}`, 'error');
          return;
        }

        if (loadedTrackIdRef.current !== track.id || audio.src !== resolved.url) {
          loadedTrackIdRef.current = track.id;
          audio.src = resolved.url;
          audio.load();
        }

        if (typeof seekSeconds === 'number' && Number.isFinite(seekSeconds)) {
          pendingSeekRef.current = Math.max(0, seekSeconds);
          if (audio.readyState >= 1 && Number.isFinite(audio.duration) && audio.duration > 0) {
            audio.currentTime = Math.min(seekSeconds, Math.max(0, audio.duration - 0.1));
            setCurrentTime(audio.currentTime);
            pendingSeekRef.current = null;
          }
        }

        if (resolved.fallbackDuration > 0) {
          setDuration(resolved.fallbackDuration);
        }

        audio.volume = musicStateRef.current.muted ? 0 : musicStateRef.current.volume;

        if (autoPlay) {
          await audio.play();
          setIsPlaying(true);
          setResumePrompt(false);
          setMusicState((prev) => ({ ...prev, wasPlaying: true }));
        }
      } catch (err) {
        const isNotAllowed =
          err instanceof DOMException && err.name === 'NotAllowedError';
        setIsPlaying(false);
        if (isNotAllowed) {
          setResumePrompt(true);
        } else {
          setMusicError(
            `Unable to play "${track.title}". The file format may be unsupported on this browser.`
          );
          onToast(`Playback failed for ${track.title}`, 'error');
        }
      } finally {
        setIsLoadingTrack(false);
      }
    },
    [onToast, resolveTrackSource]
  );

  // Sync volume & mute to <audio>
  useEffect(() => {
    const audio = audioElRef.current;
    if (!audio) return;
    audio.volume = musicState.muted ? 0 : musicState.volume;
    audio.muted = musicState.muted;
  }, [musicState.volume, musicState.muted]);

  // Preload initial track metadata smoothly (no forced autoplay until interaction)
  useEffect(() => {
    loadTrackIntoElement(currentTrack, false, initialMusic.currentTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickNextTrackId = useCallback(
    (fromEnded: boolean): string | null => {
      const list = tracksRef.current;
      if (list.length === 0) return null;
      const curId = currentTrackRef.current.id;
      const curIndex = Math.max(0, list.findIndex((t) => t.id === curId));

      if (fromEnded && musicStateRef.current.repeat === 'one') {
        return curId;
      }

      if (musicStateRef.current.shuffle && list.length > 1) {
        const candidates = list.filter((t) => t.id !== curId);
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        return pick?.id || list[0].id;
      }

      const isLast = curIndex >= list.length - 1;
      if (fromEnded && isLast && musicStateRef.current.repeat === 'off') {
        return null;
      }

      const nextIdx = (curIndex + 1) % list.length;
      return list[nextIdx].id;
    },
    []
  );

  const playTrack = useCallback(
    async (trackId: string, startAtZero = true) => {
      const target = tracksRef.current.find((t) => t.id === trackId);
      if (!target) return;

      setMusicState((prev) => ({
        ...prev,
        currentTrackId: target.id,
        currentTime: startAtZero ? 0 : prev.currentTime,
      }));
      if (startAtZero) {
        setCurrentTime(0);
      }
      await loadTrackIntoElement(target, true, startAtZero ? 0 : undefined);
    },
    [loadTrackIntoElement]
  );

  const nextTrack = useCallback(
    async (fromEnded = false) => {
      const nextId = pickNextTrackId(fromEnded);
      if (!nextId) {
        const audio = audioElRef.current;
        if (audio) {
          audio.pause();
          audio.currentTime = 0;
        }
        setIsPlaying(false);
        setCurrentTime(0);
        setMusicState((prev) => ({ ...prev, wasPlaying: false, currentTime: 0 }));
        return;
      }

      if (nextId === currentTrackRef.current.id) {
        const audio = audioElRef.current;
        if (audio) {
          audio.currentTime = 0;
          setCurrentTime(0);
          try {
            await audio.play();
            setIsPlaying(true);
          } catch {
            setIsPlaying(false);
          }
        }
        return;
      }

      await playTrack(nextId, true);
    },
    [pickNextTrackId, playTrack]
  );

  const prevTrack = useCallback(async () => {
    const audio = audioElRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const list = tracksRef.current;
    if (list.length === 0) return;
    const curIndex = Math.max(
      0,
      list.findIndex((t) => t.id === currentTrackRef.current.id)
    );
    const prevIdx = (curIndex - 1 + list.length) % list.length;
    await playTrack(list[prevIdx].id, true);
  }, [playTrack]);

  const togglePlayPause = useCallback(async () => {
    const audio = audioElRef.current;
    if (!audio) return;

    if (isPlayingRef.current) {
      audio.pause();
      setIsPlaying(false);
      setMusicState((prev) => ({
        ...prev,
        wasPlaying: false,
        currentTime: audio.currentTime || prev.currentTime,
      }));
      return;
    }

    if (!audio.src || loadedTrackIdRef.current !== currentTrackRef.current.id) {
      await loadTrackIntoElement(currentTrackRef.current, true, currentTime);
      return;
    }

    try {
      await audio.play();
      setIsPlaying(true);
      setResumePrompt(false);
      setMusicError(null);
      setMusicState((prev) => ({ ...prev, wasPlaying: true }));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to start audio playback.';
      setMusicError(msg);
      setIsPlaying(false);
    }
  }, [currentTime, loadTrackIntoElement]);

  const pauseMusic = useCallback(() => {
    const audio = audioElRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setIsPlaying(false);
    setMusicState((prev) => ({
      ...prev,
      wasPlaying: false,
      currentTime: audio?.currentTime ?? prev.currentTime,
    }));
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioElRef.current;
    const clamped = Math.max(0, seconds);
    setCurrentTime(clamped);
    setMusicState((prev) => ({ ...prev, currentTime: clamped }));
    if (audio && audio.readyState >= 1) {
      const maxTime = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : clamped;
      audio.currentTime = Math.min(clamped, maxTime);
    } else {
      pendingSeekRef.current = clamped;
    }
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setMusicState((prev) => ({
      ...prev,
      volume: clamped,
      muted: clamped === 0 ? true : false,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    setMusicState((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const toggleShuffle = useCallback(() => {
    setMusicState((prev) => ({ ...prev, shuffle: !prev.shuffle }));
  }, []);

  const cycleRepeat = useCallback(() => {
    setMusicState((prev) => {
      const next: RepeatMode =
        prev.repeat === 'off' ? 'all' : prev.repeat === 'all' ? 'one' : 'off';
      return { ...prev, repeat: next };
    });
  }, []);

  const setMiniPlayerHidden = useCallback((hidden: boolean) => {
    setMusicState((prev) => ({ ...prev, miniPlayerHidden: hidden }));
  }, []);

  const addLocalAudioFiles = useCallback(
    async (fileList: FileList | File[]): Promise<number> => {
      const files = Array.from(fileList);
      if (files.length === 0) return 0;

      const added: MusicTrack[] = [];
      let rejectedCount = 0;

      for (const file of files) {
        if (!isSupportedAudioFile(file)) {
          rejectedCount++;
          continue;
        }

        try {
          const trackId = createId('track');
          await saveAudioBlob(`track:${trackId}`, file, file.name);
          const measuredDuration = await readAudioFileDuration(file);
          const artworkIndex = added.length % BUILTIN_MUSIC_TRACKS.length;

          added.push({
            id: trackId,
            title: stripFileExtension(file.name),
            artist: 'Personal Library',
            album: 'Uploaded Audio',
            durationSeconds: measuredDuration,
            artworkUrl: BUILTIN_MUSIC_TRACKS[artworkIndex].artworkUrl,
            source: 'local-file',
            mimeType: file.type || 'audio/mpeg',
            fileName: file.name,
            fileSize: file.size,
            addedAt: new Date().toISOString(),
          });
        } catch {
          rejectedCount++;
        }
      }

      if (added.length > 0) {
        setMusicState((prev) => ({
          ...prev,
          customTracks: [...added, ...prev.customTracks],
          currentTrackId: added[0].id,
          currentTime: 0,
        }));
        await loadTrackIntoElement(added[0], true, 0);
        onToast(
          added.length === 1
            ? `Added "${added[0].title}" to playlist`
            : `Added ${added.length} tracks to playlist`,
          'success'
        );
      }

      if (rejectedCount > 0) {
        onToast(
          `${rejectedCount} file(s) skipped — use .mp3, .wav, .ogg, .m4a, or .flac audio files.`,
          'error'
        );
      }

      return added.length;
    },
    [loadTrackIntoElement, onToast]
  );

  const removeCustomTrack = useCallback(
    async (trackId: string) => {
      const target = musicStateRef.current.customTracks.find((t) => t.id === trackId);
      if (!target) return;

      const blobUrl = customBlobUrlsRef.current.get(trackId);
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        customBlobUrlsRef.current.delete(trackId);
      }
      await deleteAudioBlob(`track:${trackId}`);

      const wasActive = currentTrackRef.current.id === trackId;
      const remainingCustom = musicStateRef.current.customTracks.filter((t) => t.id !== trackId);
      const nextTrackCandidate =
        remainingCustom[0] || BUILTIN_MUSIC_TRACKS[0];

      setMusicState((prev) => ({
        ...prev,
        customTracks: prev.customTracks.filter((t) => t.id !== trackId),
        currentTrackId: wasActive ? nextTrackCandidate.id : prev.currentTrackId,
        currentTime: wasActive ? 0 : prev.currentTime,
      }));

      if (wasActive) {
        await loadTrackIntoElement(nextTrackCandidate, isPlayingRef.current, 0);
      }

      onToast(`Removed "${target.title}" from playlist`, 'info');
    },
    [loadTrackIntoElement, onToast]
  );

  const clearMusicError = useCallback(() => setMusicError(null), []);

  // Wire HTMLAudioElement lifecycle events
  useEffect(() => {
    const audio = audioElRef.current;
    if (!audio) return;

    let lastSavedAt = 0;

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      if (pendingSeekRef.current !== null) {
        const targetTime = Math.min(
          pendingSeekRef.current,
          Number.isFinite(audio.duration) && audio.duration > 0 ? Math.max(0, audio.duration - 0.1) : pendingSeekRef.current
        );
        audio.currentTime = targetTime;
        setCurrentTime(targetTime);
        pendingSeekRef.current = null;
      }
    };

    const handleTimeUpdate = () => {
      const time = audio.currentTime || 0;
      setCurrentTime(time);
      const now = Date.now();
      if (now - lastSavedAt > 1500) {
        lastSavedAt = now;
        setMusicState((prev) =>
          Math.abs(prev.currentTime - time) > 0.8 ? { ...prev, currentTime: time } : prev
        );
      }
    };

    const handleEnded = () => {
      void nextTrack(true);
    };

    const handlePause = () => {
      if (!audio.ended) {
        setIsPlaying(false);
      }
    };

    const handlePlay = () => {
      setIsPlaying(true);
      setResumePrompt(false);
    };

    const handleError = () => {
      const track = currentTrackRef.current;
      setIsPlaying(false);
      setIsLoadingTrack(false);
      setMusicError(
        `Playback interrupted: "${track.title}" could not be decoded cleanly.`
      );
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('error', handleError);
    };
  }, [nextTrack]);

  // Android / Desktop hardware Media Session integration
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: [
          {
            src: currentTrack.artworkUrl,
            sizes: '512x512',
            type: 'image/jpeg',
          },
        ],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        void togglePlayPause();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        pauseMusic();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        void prevTrack();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        void nextTrack(false);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          seekTo(details.seekTime);
        }
      });
    } catch {
      // Ignore unsupported Media Session handlers
    }
  }, [currentTrack, isPlaying, nextTrack, pauseMusic, prevTrack, seekTo, togglePlayPause]);

  // ---- CHILL MODE ENGINE SYNC ----
  const syncChillEngine = useCallback(
    async (state: PersistedChillState, allowAudioStart: boolean) => {
      const engine = chillEngineRef.current;
      if (!engine) return;
      try {
        await engine.syncState(
          {
            enabled: state.enabled,
            masterVolume: state.masterVolume,
            channels: state.channels,
            allowAudioStart,
          },
          (missingId, msg) => {
            onToast(msg, 'error');
            setChillState((prev) => ({
              ...prev,
              channels: {
                ...prev.channels,
                [missingId]: { ...prev.channels[missingId], customAudioName: null },
              },
            }));
          }
        );
        if (allowAudioStart && state.enabled) {
          chillAudioUnlockedRef.current = true;
          setChillNeedsResumeGesture(false);
        }
      } catch {
        setChillNeedsResumeGesture(true);
      }
    },
    [onToast]
  );

  useEffect(() => {
    void syncChillEngine(chillState, chillAudioUnlockedRef.current);
  }, [chillState, syncChillEngine]);

  const activeChillChannelCount = useMemo(
    () =>
      (Object.values(chillState.channels) as ChillChannelSettings[]).filter(
        (c) => c.enabled && c.volume > 0.001
      ).length,
    [chillState.channels]
  );

  const setChillEnabled = useCallback(
    async (enabled: boolean) => {
      chillAudioUnlockedRef.current = enabled;
      const next: PersistedChillState = { ...chillState, enabled };
      if (enabled) {
        const anyOn = (Object.values(next.channels) as ChillChannelSettings[]).some(
          (c) => c.enabled && c.volume > 0.001
        );
        if (!anyOn) {
          next.channels = {
            ...next.channels,
            rain: { ...next.channels.rain, enabled: true, volume: Math.max(0.55, next.channels.rain.volume) },
          };
        }
      } else {
        setChillNeedsResumeGesture(false);
      }
      setChillState(next);
      await syncChillEngine(next, enabled);
    },
    [chillState, syncChillEngine]
  );

  const toggleChillMode = useCallback(async () => {
    await setChillEnabled(!chillState.enabled);
  }, [chillState.enabled, setChillEnabled]);

  const resumeChillAudio = useCallback(async () => {
    chillAudioUnlockedRef.current = true;
    await syncChillEngine({ ...chillState, enabled: true }, true);
  }, [chillState, syncChillEngine]);

  const setChillMasterVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    setChillState((prev) => ({ ...prev, masterVolume: clamped }));
  }, []);

  const setChillBackdropAcrossApp = useCallback((backdropAcrossApp: boolean) => {
    setChillState((prev) => ({ ...prev, backdropAcrossApp }));
  }, []);

  const setActiveAmbienceScene = useCallback((activeAmbience: ChillSoundId) => {
    setChillState((prev) => ({ ...prev, activeAmbience }));
  }, []);

  const toggleChillChannel = useCallback(
    async (id: ChillSoundId) => {
      chillAudioUnlockedRef.current = true;
      const wasEnabled = chillState.channels[id].enabled;
      const nextEnabled = !wasEnabled;
      const next: PersistedChillState = {
        ...chillState,
        enabled: nextEnabled ? true : chillState.enabled,
        activeAmbience: nextEnabled ? id : chillState.activeAmbience,
        channels: {
          ...chillState.channels,
          [id]: {
            ...chillState.channels[id],
            enabled: nextEnabled,
            volume:
              nextEnabled && chillState.channels[id].volume < 0.05
                ? 0.55
                : chillState.channels[id].volume,
          },
        },
      };
      setChillState(next);
      await syncChillEngine(next, true);
    },
    [chillState, syncChillEngine]
  );

  const setChillChannelVolume = useCallback((id: ChillSoundId, volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    chillAudioUnlockedRef.current = true;
    setChillState((prev) => ({
      ...prev,
      channels: {
        ...prev.channels,
        [id]: {
          ...prev.channels[id],
          volume: clamped,
          enabled: clamped > 0.001 ? true : prev.channels[id].enabled,
        },
      },
    }));
  }, []);

  const applyChillPreset = useCallback(
    async (preset: ChillPreset) => {
      chillAudioUnlockedRef.current = true;
      const nextChannels = { ...chillState.channels };
      (['rain', 'ocean', 'fireplace', 'night', 'forest'] as ChillSoundId[]).forEach((id) => {
        const override = preset.channels[id];
        if (override) {
          nextChannels[id] = {
            ...nextChannels[id],
            enabled: override.enabled,
            volume: override.volume,
          };
        }
      });
      const next: PersistedChillState = {
        ...chillState,
        enabled: true,
        activeAmbience: preset.scene,
        channels: nextChannels,
      };
      setChillState(next);
      await syncChillEngine(next, true);
      onToast(`Applied "${preset.name}" ambience mix`, 'success');
    },
    [chillState, onToast, syncChillEngine]
  );

  const uploadChillChannelAudio = useCallback(
    async (id: ChillSoundId, file: File) => {
      if (!isSupportedAudioFile(file)) {
        onToast('Unsupported file. Please choose an .mp3, .wav, .ogg, or .m4a audio file.', 'error');
        return;
      }
      try {
        await saveAudioBlob(`chill:${id}`, file, file.name);
        chillAudioUnlockedRef.current = true;
        chillEngineRef.current?.reloadChannel(id);
        const next: PersistedChillState = {
          ...chillState,
          enabled: true,
          activeAmbience: id,
          channels: {
            ...chillState.channels,
            [id]: {
              ...chillState.channels[id],
              enabled: true,
              volume: Math.max(0.5, chillState.channels[id].volume),
              customAudioName: file.name,
            },
          },
        };
        setChillState(next);
        await syncChillEngine(next, true);
        onToast(`Loaded custom ${id} sound: ${file.name}`, 'success');
      } catch {
        onToast('Failed to store custom ambient audio in browser storage.', 'error');
      }
    },
    [chillState, onToast, syncChillEngine]
  );

  const resetChillChannelAudio = useCallback(
    async (id: ChillSoundId) => {
      await deleteAudioBlob(`chill:${id}`);
      chillEngineRef.current?.reloadChannel(id);
      setChillState((prev) => ({
        ...prev,
        channels: {
          ...prev.channels,
          [id]: {
            ...prev.channels[id],
            customAudioName: null,
          },
        },
      }));
      onToast(`Restored built-in ${id} ambience`, 'info');
    },
    [onToast]
  );

  const muteAllChillChannels = useCallback(() => {
    setChillState((prev) => ({
      ...prev,
      enabled: false,
    }));
    chillEngineRef.current?.stopAll();
    onToast('Chill Mode paused', 'info');
  }, [onToast]);

  const stopAllAudio = useCallback(() => {
    pauseMusic();
    chillEngineRef.current?.stopAll();
    setChillState((prev) => ({ ...prev, enabled: false }));
    onToast('Stopped all music and ambient audio', 'info');
  }, [onToast, pauseMusic]);

  const value: AudioWorkspaceContextValue = {
    tracks,
    currentTrack,
    isPlaying,
    isLoadingTrack,
    currentTime,
    duration: duration || currentTrack.durationSeconds,
    volume: musicState.volume,
    muted: musicState.muted,
    shuffle: musicState.shuffle,
    repeat: musicState.repeat,
    miniPlayerHidden: musicState.miniPlayerHidden,
    musicDrawerExpanded,
    musicError,
    resumePrompt,
    togglePlayPause,
    playTrack,
    pauseMusic,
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
    removeCustomTrack,
    clearMusicError,

    chillState,
    chillNeedsResumeGesture,
    activeChillChannelCount,
    toggleChillMode,
    setChillEnabled,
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
  };

  return (
    <AudioWorkspaceContext.Provider value={value}>
      {children}
    </AudioWorkspaceContext.Provider>
  );
};

export function useAudioWorkspace(): AudioWorkspaceContextValue {
  const ctx = useContext(AudioWorkspaceContext);
  if (!ctx) {
    throw new Error('useAudioWorkspace must be used inside AudioWorkspaceProvider');
  }
  return ctx;
}
