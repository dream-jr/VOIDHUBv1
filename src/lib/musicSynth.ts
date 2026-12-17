import type { BuiltinTrackPresetId } from '../types/voidhub';

interface PresetDefinition {
  presetId: BuiltinTrackPresetId;
  bpm: number;
  bars: number;
  chords: number[][];
  bassRoots: number[];
  melodyPattern: number[];
  hasDrums: boolean;
  padBrightness: number;
  warmthDrive: number;
}

const PRESET_DEFINITIONS: Record<BuiltinTrackPresetId, PresetDefinition> = {
  'obsidian-drift': {
    presetId: 'obsidian-drift',
    bpm: 74,
    bars: 8,
    // Fm9 -> Dbmaj7 -> Bbm7 -> C7sus4
    chords: [
      [174.61, 207.65, 261.63, 311.13, 392.0],
      [138.59, 174.61, 207.65, 261.63, 329.63],
      [116.54, 138.59, 174.61, 207.65, 261.63],
      [130.81, 174.61, 196.0, 233.08, 293.66],
    ],
    bassRoots: [87.31, 69.3, 58.27, 65.41],
    melodyPattern: [523.25, 0, 622.25, 587.33, 523.25, 0, 415.3, 466.16],
    hasDrums: true,
    padBrightness: 0.42,
    warmthDrive: 1.3,
  },
  'amethyst-nocturne': {
    presetId: 'amethyst-nocturne',
    bpm: 84,
    bars: 8,
    // Am9 -> Fmaj7 -> Dm9 -> Em7
    chords: [
      [220.0, 261.63, 329.63, 392.0, 493.88],
      [174.61, 220.0, 261.63, 329.63, 392.0],
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66, 392.0],
    ],
    bassRoots: [110.0, 87.31, 73.42, 82.41],
    melodyPattern: [440.0, 523.25, 659.25, 587.33, 523.25, 493.88, 440.0, 392.0],
    hasDrums: true,
    padBrightness: 0.65,
    warmthDrive: 1.45,
  },
  'midnight-compiler': {
    presetId: 'midnight-compiler',
    bpm: 68,
    bars: 8,
    // Cm9 -> Abmaj7 -> Fm9 -> G7alt
    chords: [
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [103.83, 130.81, 155.56, 196.0, 233.08],
      [174.61, 207.65, 261.63, 311.13, 392.0],
      [196.0, 246.94, 293.66, 349.23, 415.3],
    ],
    bassRoots: [65.41, 51.91, 87.31, 98.0],
    melodyPattern: [392.0, 0, 466.16, 0, 587.33, 523.25, 466.16, 392.0],
    hasDrums: true,
    padBrightness: 0.35,
    warmthDrive: 1.25,
  },
  'velvet-horizon': {
    presetId: 'velvet-horizon',
    bpm: 62,
    bars: 8,
    // Ebmaj9 -> Cm11 -> Abmaj9 -> Bb6/9
    chords: [
      [155.56, 196.0, 233.08, 293.66, 349.23],
      [130.81, 155.56, 196.0, 233.08, 349.23],
      [207.65, 261.63, 311.13, 392.0, 466.16],
      [116.54, 146.83, 174.61, 233.08, 261.63],
    ],
    bassRoots: [77.78, 65.41, 103.83, 58.27],
    melodyPattern: [466.16, 587.33, 0, 698.46, 622.25, 0, 523.25, 466.16],
    hasDrums: false,
    padBrightness: 0.55,
    warmthDrive: 1.15,
  },
};

function createDeterministicRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function encodeWavPcm16Stereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array {
  const frameCount = Math.min(left.length, right.length);
  const dataSize = frameCount * 4; // 2 channels * 2 bytes per sample
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 2, true); // Stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true); // Byte rate
  view.setUint16(32, 4, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Uint8Array(buffer);
}

export function synthesizePresetTrackWavBytes(
  presetId: BuiltinTrackPresetId,
  sampleRate = 22050
): { wavBytes: Uint8Array; durationSeconds: number } {
  const def = PRESET_DEFINITIONS[presetId] || PRESET_DEFINITIONS['obsidian-drift'];
  const secondsPerBeat = 60 / def.bpm;
  const beatsPerBar = 4;
  const totalBeats = def.bars * beatsPerBar;
  const durationSeconds = totalBeats * secondsPerBeat;
  const totalSamples = Math.floor(durationSeconds * sampleRate);

  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = createDeterministicRng(presetId.length * 9173 + def.bpm * 31);

  const samplesPerBeat = secondsPerBeat * sampleRate;
  const samplesPerBar = samplesPerBeat * beatsPerBar;
  const samplesPerEighth = samplesPerBeat / 2;

  let pinkNoise = 0;
  let lpLeft = 0;
  let lpRight = 0;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barFloat = i / samplesPerBar;
    const barIndex = Math.floor(barFloat) % def.chords.length;
    const chord = def.chords[barIndex];
    const bassFreq = def.bassRoots[barIndex];
    const beatInBar = (barFloat - Math.floor(barFloat)) * beatsPerBar;

    // Cross-fade smoothly at bar boundaries so chord transitions never click
    const barPos = barFloat - Math.floor(barFloat);
    const chordEnv =
      Math.min(1, barPos / 0.04) *
      Math.exp(-barPos * 1.45) *
      Math.min(1, (1 - barPos) / 0.025);

    // 1. Lush warm electric piano / synth pad chord with gentle stereo detune
    let chordL = 0;
    let chordR = 0;
    const tremolo = 0.88 + 0.12 * Math.sin(2 * Math.PI * 1.4 * t);
    for (let n = 0; n < chord.length; n++) {
      const f = chord[n];
      const detune = (n % 2 === 0 ? 1 : -1) * 0.0022;
      const phL = 2 * Math.PI * f * (1 + detune) * t;
      const phR = 2 * Math.PI * f * (1 - detune) * t;
      const toneL =
        Math.sin(phL) +
        0.24 * def.padBrightness * Math.sin(phL * 2) +
        0.08 * def.padBrightness * Math.sin(phL * 3);
      const toneR =
        Math.sin(phR) +
        0.24 * def.padBrightness * Math.sin(phR * 2) +
        0.08 * def.padBrightness * Math.sin(phR * 3);
      const panL = n % 2 === 0 ? 0.68 : 0.42;
      const panR = n % 2 === 0 ? 0.42 : 0.68;
      chordL += toneL * panL;
      chordR += toneR * panR;
    }
    chordL *= (0.14 * chordEnv * tremolo) / chord.length * 2.1;
    chordR *= (0.14 * chordEnv * tremolo) / chord.length * 2.1;

    // 2. Deep sub-bass pulse
    const bassBeatPos = beatInBar % 2;
    const bassEnv =
      Math.min(1, bassBeatPos / 0.05) *
      Math.exp(-bassBeatPos * 1.1) *
      Math.min(1, (2 - bassBeatPos) / 0.05);
    const bassSample =
      (Math.sin(2 * Math.PI * bassFreq * t) + 0.22 * Math.sin(2 * Math.PI * bassFreq * 2 * t)) *
      0.22 *
      bassEnv;

    // 3. Soft bell / Rhodes top melody every eighth note
    const eighthIndex = Math.floor(i / samplesPerEighth) % def.melodyPattern.length;
    const eighthPos = (i % samplesPerEighth) / samplesPerEighth;
    const melodyFreq = def.melodyPattern[eighthIndex];
    let melodyL = 0;
    let melodyR = 0;
    if (melodyFreq > 0) {
      const mEnv = Math.min(1, eighthPos / 0.04) * Math.exp(-eighthPos * 3.1);
      const vibrato = 1 + 0.0028 * Math.sin(2 * Math.PI * 4.8 * t);
      const mWave =
        Math.sin(2 * Math.PI * melodyFreq * vibrato * t) +
        0.18 * Math.sin(2 * Math.PI * melodyFreq * 2 * t);
      const pan = eighthIndex % 2 === 0 ? 0.62 : 0.38;
      melodyL = mWave * mEnv * 0.095 * pan;
      melodyR = mWave * mEnv * 0.095 * (1 - pan);
    }

    // 4. Optional soft lo-fi kick / snare / hat
    let drumL = 0;
    let drumR = 0;
    const white = rng() * 2 - 1;
    pinkNoise = 0.96 * pinkNoise + 0.04 * white;

    if (def.hasDrums) {
      const beatFract = beatInBar - Math.floor(beatInBar);
      const beatNum = Math.floor(beatInBar);

      // Soft Kick on beat 0 & 2 (+ subtle syncopation)
      if (beatNum === 0 || beatNum === 2) {
        const kickTime = (beatFract * secondsPerBeat);
        if (kickTime < 0.24) {
          const kEnv = Math.exp(-kickTime * 19);
          const kFreq = 46 + 90 * Math.exp(-kickTime * 36);
          const kick = Math.sin(2 * Math.PI * kFreq * kickTime) * kEnv * 0.34;
          drumL += kick;
          drumR += kick;
        }
      }

      // Soft Snare brush on beat 1 & 3
      if (beatNum === 1 || beatNum === 3) {
        const snareTime = beatFract * secondsPerBeat;
        if (snareTime < 0.16) {
          const sEnv = Math.exp(-snareTime * 26);
          const snareBody = Math.sin(2 * Math.PI * 175 * snareTime) * 0.07;
          const snareNoise = (white * 0.35 + pinkNoise * 0.65) * 0.14;
          drumL += (snareBody + snareNoise) * sEnv;
          drumR += (snareBody + snareNoise * 0.95) * sEnv;
        }
      }

      // Quiet closed hi-hat shimmer on eighths
      const hatTime = eighthPos * (secondsPerBeat / 2);
      if (hatTime < 0.055) {
        const hEnv = Math.exp(-hatTime * 75);
        const hat = (white - pinkNoise) * hEnv * 0.042;
        drumL += hat * 0.85;
        drumR += hat * 1.0;
      }
    }

    // Subtle analog air floor
    const air = pinkNoise * 0.012;

    // Combine + warm tape saturation + smooth global fade-in/out for seamless looping
    const loopFadeSamples = Math.floor(0.06 * sampleRate);
    const loopEnv =
      Math.min(1, i / loopFadeSamples) *
      Math.min(1, (totalSamples - 1 - i) / loopFadeSamples);

    const rawL = (chordL + bassSample + melodyL + drumL + air) * def.warmthDrive;
    const rawR = (chordR + bassSample + melodyR + drumR + air) * def.warmthDrive;

    // Mild low-pass warmth smoothing
    lpLeft = lpLeft + 0.48 * (rawL - lpLeft);
    lpRight = lpRight + 0.48 * (rawR - lpRight);

    left[i] = Math.tanh(lpLeft) * 0.84 * loopEnv;
    right[i] = Math.tanh(lpRight) * 0.84 * loopEnv;
  }

  return {
    wavBytes: encodeWavPcm16Stereo(left, right, sampleRate),
    durationSeconds,
  };
}

const presetBlobUrlCache = new Map<BuiltinTrackPresetId, { url: string; durationSeconds: number }>();

export function getOrCreatePresetAudioUrl(presetId: BuiltinTrackPresetId): {
  url: string;
  durationSeconds: number;
} {
  const existing = presetBlobUrlCache.get(presetId);
  if (existing) {
    return existing;
  }
  const { wavBytes, durationSeconds } = synthesizePresetTrackWavBytes(presetId);
  const copy = new Uint8Array(wavBytes.length);
  copy.set(wavBytes);
  const blob = new Blob([copy.buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const entry = { url, durationSeconds };
  presetBlobUrlCache.set(presetId, entry);
  return entry;
}
