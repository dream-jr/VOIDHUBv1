/**
 * Procedural Web Audio API synthesizer for VOIDHUB RUN.
 * Zero external audio URLs so playback always works offline and on GitHub Pages.
 */

class VoidHubRunAudio {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;

  private musicEnabled = true;
  private sfxEnabled = true;
  private musicVolume = 0.45;
  private sfxVolume = 0.65;

  private noiseBuffer: AudioBuffer | null = null;

  configure(opts: {
    musicEnabled: boolean;
    sfxEnabled: boolean;
    musicVolume: number;
    sfxVolume: number;
  }): void {
    this.musicEnabled = opts.musicEnabled;
    this.sfxEnabled = opts.sfxEnabled;
    this.musicVolume = Math.max(0, Math.min(1, opts.musicVolume));
    this.sfxVolume = Math.max(0, Math.min(1, opts.sfxVolume));

    if (!this.musicEnabled && this.musicPlaying) {
      this.stopMusic();
    }
  }

  unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.noiseBuffer && this.ctx) {
        const len = Math.floor(this.ctx.sampleRate * 0.35);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
    } catch {
      // Ignore environments blocking Web Audio
    }
  }

  startMusic(): void {
    if (!this.musicEnabled) return;
    this.unlock();
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    this.musicStep = 0;

    // Dreamy D-minor / Dorian fantasy arpeggio sequence (MIDI notes)
    const pattern = [
      62, 69, 74, 72, 69, 65, 69, 74,
      60, 67, 72, 71, 67, 64, 67, 72,
      58, 65, 70, 69, 65, 62, 65, 70,
      57, 64, 69, 72, 74, 72, 69, 64,
    ];
    const bass = [38, 38, 36, 36, 34, 34, 33, 33];

    const scheduleStep = () => {
      if (!this.musicPlaying || !this.musicEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const note = pattern[this.musicStep % pattern.length];
      const freq = 440 * Math.pow(2, (note - 69) / 12);
      const vol = this.musicVolume * 0.085;

      // Harp/crystal pluck
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);

      // Soft warm bass pad every 4 steps
      if (this.musicStep % 4 === 0) {
        const bNote = bass[Math.floor(this.musicStep / 4) % bass.length];
        const bFreq = 440 * Math.pow(2, (bNote - 69) / 12);
        const bOsc = this.ctx.createOscillator();
        const bFilter = this.ctx.createBiquadFilter();
        const bGain = this.ctx.createGain();
        bOsc.type = 'sawtooth';
        bOsc.frequency.setValueAtTime(bFreq, now);
        bFilter.type = 'lowpass';
        bFilter.frequency.setValueAtTime(320, now);
        bGain.gain.setValueAtTime(0.0001, now);
        bGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.72), now + 0.14);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
        bOsc.connect(bFilter);
        bFilter.connect(bGain);
        bGain.connect(this.ctx.destination);
        bOsc.start(now);
        bOsc.stop(now + 0.96);
      }

      // Shimmer accent on downbeats
      if (this.musicStep % 8 === 0) {
        const sOsc = this.ctx.createOscillator();
        const sGain = this.ctx.createGain();
        sOsc.type = 'sine';
        sOsc.frequency.setValueAtTime(freq * 2, now);
        sGain.gain.setValueAtTime(0.0001, now);
        sGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.35), now + 0.04);
        sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        sOsc.connect(sGain);
        sGain.connect(this.ctx.destination);
        sOsc.start(now);
        sOsc.stop(now + 0.9);
      }

      this.musicStep++;
    };

    scheduleStep();
    this.musicTimer = window.setInterval(scheduleStep, 235);
  }

  stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volumeScale: number,
    delay = 0
  ): void {
    if (!this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    const peak = Math.max(0.0002, this.sfxVolume * volumeScale);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoise(duration: number, filterFreq: number, volumeScale: number): void {
    if (!this.sfxEnabled || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(1.1, now);
    const gain = this.ctx.createGain();
    const peak = Math.max(0.0002, this.sfxVolume * volumeScale);
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playCoin(): void {
    this.playTone(987, 1318, 0.11, 'sine', 0.14);
    this.playTone(1318, 1760, 0.14, 'triangle', 0.09, 0.04);
  }

  playGem(): void {
    this.playTone(880, 1320, 0.14, 'triangle', 0.14);
    this.playTone(1320, 1760, 0.16, 'sine', 0.12, 0.06);
    this.playTone(1760, 2217, 0.2, 'sine', 0.1, 0.12);
  }

  playRelic(): void {
    this.playTone(587, 880, 0.16, 'triangle', 0.15);
    this.playTone(880, 1174, 0.18, 'triangle', 0.15, 0.07);
    this.playTone(1174, 1760, 0.34, 'sine', 0.16, 0.14);
  }

  playJump(): void {
    this.playTone(210, 520, 0.17, 'sine', 0.12);
    this.playNoise(0.11, 1400, 0.05);
  }

  playSlide(): void {
    this.playNoise(0.24, 620, 0.11);
    this.playTone(220, 110, 0.18, 'triangle', 0.07);
  }

  playLaneSwitch(): void {
    this.playNoise(0.07, 1800, 0.045);
    this.playTone(300, 420, 0.06, 'sine', 0.04);
  }

  playFootstep(alt: boolean): void {
    this.playNoise(0.045, alt ? 380 : 460, 0.045);
  }

  playPowerUp(): void {
    this.playTone(440, 660, 0.12, 'triangle', 0.15);
    this.playTone(660, 880, 0.14, 'triangle', 0.15, 0.08);
    this.playTone(880, 1320, 0.25, 'sine', 0.15, 0.16);
  }

  playShieldBreak(): void {
    this.playNoise(0.22, 2400, 0.16);
    this.playTone(720, 180, 0.26, 'sawtooth', 0.1);
  }

  playHit(): void {
    this.playNoise(0.28, 320, 0.22);
    this.playTone(165, 52, 0.34, 'sawtooth', 0.18);
  }

  dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.noiseBuffer = null;
  }
}

export const runAudio = new VoidHubRunAudio();
