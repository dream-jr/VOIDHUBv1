import type { ChillChannelSettings, ChillSoundId } from '../types/voidhub';
import { loadAudioBlob } from './audioStorage';

export interface ChillSoundMetadata {
  id: ChillSoundId;
  label: string;
  subtitle: string;
  accentHex: string;
}

export const CHILL_SOUNDS: ChillSoundMetadata[] = [
  {
    id: 'rain',
    label: 'Rain Ambience',
    subtitle: 'Soft midnight downpour & glass droplets',
    accentHex: '#8b5cf6',
  },
  {
    id: 'ocean',
    label: 'Ocean Waves',
    subtitle: 'Deep rhythmic surf & coastal swells',
    accentHex: '#6366f1',
  },
  {
    id: 'fireplace',
    label: 'Fireplace',
    subtitle: 'Warm crackling hearth & glowing embers',
    accentHex: '#a855f7',
  },
  {
    id: 'night',
    label: 'Night Ambience',
    subtitle: 'Distant crickets & calm nocturnal breeze',
    accentHex: '#7c3aed',
  },
  {
    id: 'forest',
    label: 'Forest Ambience',
    subtitle: 'Rustling pine canopy & woodland mist',
    accentHex: '#9333ea',
  },
];

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSeamlessAmbientBuffer(ctx: AudioContext, id: ChillSoundId): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const durationSeconds = 12;
  const length = Math.floor(sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const rng = createPrng(id.charCodeAt(0) * 7919 + id.length * 997);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let r0 = 0;
  let r1 = 0;
  let brownL = 0;
  let brownR = 0;

  // Deterministic droplets / crackles / chirps schedules
  const droplets: Array<{ start: number; freq: number; pan: number; amp: number; decay: number }> = [];
  if (id === 'rain') {
    for (let k = 0; k < 58; k++) {
      droplets.push({
        start: Math.floor(rng() * (length - 4000)),
        freq: 1450 + rng() * 2100,
        pan: rng(),
        amp: 0.03 + rng() * 0.055,
        decay: 38 + rng() * 45,
      });
    }
  } else if (id === 'fireplace') {
    for (let k = 0; k < 72; k++) {
      droplets.push({
        start: Math.floor(rng() * (length - 3000)),
        freq: 900 + rng() * 2600,
        pan: rng(),
        amp: 0.06 + rng() * 0.14,
        decay: 65 + rng() * 90,
      });
    }
  }

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const wL = rng() * 2 - 1;
    const wR = rng() * 2 - 1;

    // Pink-ish noise filters
    b0 = 0.997 * b0 + wL * 0.029;
    b1 = 0.985 * b1 + wL * 0.032;
    b2 = 0.95 * b2 + wL * 0.048;
    const pinkL = (b0 + b1 + b2 + wL * 0.08) * 0.45;

    r0 = 0.997 * r0 + wR * 0.029;
    r1 = 0.985 * r1 + wR * 0.032;
    const pinkR = (r0 + r1 + b2 * 0.6 + wR * 0.08) * 0.45;

    brownL = (brownL + 0.025 * wL) / 1.025;
    brownR = (brownR + 0.025 * wR) / 1.025;

    let sampleL = 0;
    let sampleR = 0;

    if (id === 'rain') {
      const surge = 0.88 + 0.12 * Math.sin((2 * Math.PI * t) / 6);
      sampleL = (pinkL * 0.65 + brownL * 1.15) * surge * 0.48;
      sampleR = (pinkR * 0.65 + brownR * 1.15) * surge * 0.48;
    } else if (id === 'ocean') {
      // Smooth wave swell cycle every 6 seconds (2 full cycles in 12s buffer)
      const wavePhase = (2 * Math.PI * t) / 6;
      const waveSwell = Math.pow(0.5 + 0.5 * Math.sin(wavePhase - Math.PI / 2), 1.6);
      const crestHiss = Math.pow(0.5 + 0.5 * Math.sin(wavePhase - 0.6), 4.0);
      sampleL = brownL * (0.45 + 1.15 * waveSwell) + pinkL * crestHiss * 0.28;
      sampleR = brownR * (0.45 + 1.15 * waveSwell) + pinkR * crestHiss * 0.28;
    } else if (id === 'fireplace') {
      const flicker = 0.78 + 0.22 * Math.sin(2 * Math.PI * 0.833 * t) * Math.cos(2 * Math.PI * 0.416 * t);
      sampleL = brownL * 1.35 * flicker + pinkL * 0.14;
      sampleR = brownR * 1.35 * flicker + pinkR * 0.14;
    } else if (id === 'night') {
      const breeze = 0.75 + 0.25 * Math.sin((2 * Math.PI * t) / 4);
      // Soft nocturnal crickets in 4.1kHz pulse trains
      const cycle = t % 1.5;
      const chirpBurst =
        cycle < 0.36 && Math.floor(cycle / 0.06) % 2 === 0
          ? Math.sin(2 * Math.PI * ((cycle % 0.06) / 0.06) * 0.5)
          : 0;
      const cricket =
        chirpBurst *
        (0.55 * Math.sin(2 * Math.PI * 4080 * t) + 0.45 * Math.sin(2 * Math.PI * 4240 * t)) *
        0.045;
      sampleL = brownL * 0.45 * breeze + pinkL * 0.08 + cricket * 0.85;
      sampleR = brownR * 0.45 * breeze + pinkR * 0.08 + cricket * 0.45;
    } else {
      // Forest: rustling leaves + soft distant wind + subtle brook
      const canopy = Math.pow(0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 4), 1.4);
      const birdWindow = (t % 6) > 1.8 && (t % 6) < 2.35;
      const birdPhase = ((t % 6) - 1.8) / 0.55;
      const birdEnv = birdWindow ? Math.sin(Math.PI * birdPhase) * Math.sin(Math.PI * ((birdPhase * 3) % 1)) : 0;
      const birdFreq = 2250 + 420 * Math.sin(birdPhase * Math.PI * 2);
      const bird = birdWindow ? Math.sin(2 * Math.PI * birdFreq * t) * birdEnv * 0.032 : 0;
      sampleL = (pinkL * (0.18 + 0.24 * canopy) + brownL * 0.52) + bird * 0.4;
      sampleR = (pinkR * (0.18 + 0.24 * canopy) + brownR * 0.52) + bird * 0.85;
    }

    left[i] = Math.max(-0.95, Math.min(0.95, sampleL));
    right[i] = Math.max(-0.95, Math.min(0.95, sampleR));
  }

  // Layer deterministic droplets / fire crackles
  for (const d of droplets) {
    const len = Math.min(Math.floor(sampleRate * 0.14), length - d.start);
    for (let j = 0; j < len; j++) {
      const dt = j / sampleRate;
      const env = Math.exp(-dt * d.decay);
      const val =
        id === 'rain'
          ? Math.sin(2 * Math.PI * (d.freq + dt * 1100) * dt) * env * d.amp
          : ((rng() * 2 - 1) * 0.7 + Math.sin(2 * Math.PI * d.freq * dt) * 0.3) * env * d.amp;
      const idx = d.start + j;
      left[idx] = Math.max(-0.95, Math.min(0.95, left[idx] + val * (1 - d.pan)));
      right[idx] = Math.max(-0.95, Math.min(0.95, right[idx] + val * d.pan));
    }
  }

  // Seamless crossfade overlap at loop boundaries (first & last 0.35s)
  const fadeSamples = Math.floor(sampleRate * 0.35);
  for (let i = 0; i < fadeSamples; i++) {
    const alpha = i / fadeSamples;
    const tailIdx = length - fadeSamples + i;
    const lBlend = left[i] * alpha + left[tailIdx] * (1 - alpha);
    const rBlend = right[i] * alpha + right[tailIdx] * (1 - alpha);
    left[i] = lBlend;
    right[i] = rBlend;
    left[tailIdx] = lBlend;
    right[tailIdx] = rBlend;
  }

  return buffer;
}

interface ActiveChannelNodes {
  gain: GainNode;
  sourceNode?: AudioBufferSourceNode;
  mediaElement?: HTMLAudioElement;
  mediaSourceNode?: MediaElementAudioSourceNode;
  objectUrl?: string;
  customName: string | null;
}

export class ChillAmbienceEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private builtinBuffers = new Map<ChillSoundId, AudioBuffer>();
  private channels = new Map<ChillSoundId, ActiveChannelNodes>();
  private disposed = false;

  private ensureContext(): AudioContext {
    if (this.ctx) {
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.masterGain = master;
    return ctx;
  }

  private teardownChannel(id: ChillSoundId): void {
    const active = this.channels.get(id);
    if (!active) return;

    try {
      active.sourceNode?.stop();
      active.sourceNode?.disconnect();
    } catch {
      // Ignore already stopped
    }
    if (active.mediaElement) {
      try {
        active.mediaElement.pause();
        active.mediaElement.removeAttribute('src');
        active.mediaElement.load();
      } catch {
        // Ignore cleanup
      }
    }
    if (active.mediaSourceNode) {
      try {
        active.mediaSourceNode.disconnect();
      } catch {
        // Ignore disconnect
      }
    }
    if (active.objectUrl) {
      URL.revokeObjectURL(active.objectUrl);
    }
    try {
      active.gain.disconnect();
    } catch {
      // Ignore disconnect
    }
    this.channels.delete(id);
  }

  private async startChannel(
    id: ChillSoundId,
    settings: ChillChannelSettings,
    onMissingCustomAudio?: (id: ChillSoundId, message: string) => void
  ): Promise<void> {
    if (this.disposed || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;

    const existing = this.channels.get(id);
    if (existing && existing.customName === settings.customAudioName) {
      existing.gain.gain.setTargetAtTime(settings.volume, ctx.currentTime, 0.06);
      if (existing.mediaElement && existing.mediaElement.paused) {
        existing.mediaElement.play().catch(() => {});
      }
      return;
    }

    this.teardownChannel(id);

    const gain = ctx.createGain();
    gain.gain.value = settings.volume;
    gain.connect(this.masterGain);

    // Check for user-provided custom audio file override in IndexedDB
    if (settings.customAudioName) {
      const stored = await loadAudioBlob(`chill:${id}`);
      if (stored && stored.blob.size > 0) {
        const objectUrl = URL.createObjectURL(stored.blob);
        const audio = new Audio(objectUrl);
        audio.loop = true;
        audio.crossOrigin = 'anonymous';
        audio.preload = 'auto';

        try {
          const mediaSource = ctx.createMediaElementSource(audio);
          mediaSource.connect(gain);
          await audio.play();
          this.channels.set(id, {
            gain,
            mediaElement: audio,
            mediaSourceNode: mediaSource,
            objectUrl,
            customName: settings.customAudioName,
          });
          return;
        } catch {
          URL.revokeObjectURL(objectUrl);
          onMissingCustomAudio?.(
            id,
            `Could not play custom audio "${settings.customAudioName}". Switched back to built-in ${id} ambience.`
          );
        }
      } else {
        onMissingCustomAudio?.(
          id,
          `Custom audio file for ${id} is missing locally. Using built-in ambience instead.`
        );
      }
    }

    // Built-in seamless procedural stereo loop
    let buffer = this.builtinBuffers.get(id);
    if (!buffer) {
      buffer = buildSeamlessAmbientBuffer(ctx, id);
      this.builtinBuffers.set(id, buffer);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start(0);

    this.channels.set(id, {
      gain,
      sourceNode: source,
      customName: null,
    });
  }

  async syncState(
    params: {
      enabled: boolean;
      masterVolume: number;
      channels: Record<ChillSoundId, ChillChannelSettings>;
      allowAudioStart: boolean;
    },
    onMissingCustomAudio?: (id: ChillSoundId, message: string) => void
  ): Promise<void> {
    if (this.disposed) return;

    const anyChannelEnabled = Object.values(params.channels).some(
      (ch) => ch.enabled && ch.volume > 0.001
    );

    if (!params.enabled || !anyChannelEnabled) {
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        for (const ch of this.channels.values()) {
          ch.mediaElement?.pause();
        }
        if (this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }
      return;
    }

    // Never force-create AudioContext outside user gesture unless context already exists
    if (!this.ctx && !params.allowAudioStart) {
      return;
    }

    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0, Math.min(1, params.masterVolume)),
        ctx.currentTime,
        0.05
      );
    }

    const ids: ChillSoundId[] = ['rain', 'ocean', 'fireplace', 'night', 'forest'];
    await Promise.all(
      ids.map(async (id) => {
        const cfg = params.channels[id];
        if (!cfg.enabled || cfg.volume <= 0.001) {
          this.teardownChannel(id);
          return;
        }
        await this.startChannel(id, cfg, onMissingCustomAudio);
      })
    );
  }

  reloadChannel(id: ChillSoundId): void {
    this.teardownChannel(id);
  }

  stopAll(): void {
    const ids: ChillSoundId[] = ['rain', 'ocean', 'fireplace', 'night', 'forest'];
    for (const id of ids) {
      this.teardownChannel(id);
    }
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stopAll();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
