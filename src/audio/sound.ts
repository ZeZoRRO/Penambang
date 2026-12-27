class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      const length = Math.floor(ctx.sampleRate * 0.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume = 0.12,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(
    duration: number,
    freqStart: number,
    freqEnd: number,
    filterType: BiquadFilterType,
    q: number,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, now);
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playStep(): void {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone(130 * jitter, 75 * jitter, 0.055, 'triangle', 0.06);
  }

  playInvestigate(success: boolean): void {
    if (success) {
      this.playTone(523.25, 659.25, 0.09, 'sine', 0.11, 0);
      this.playTone(659.25, 783.99, 0.14, 'sine', 0.11, 0.08);
    } else {
      this.playTone(290, 210, 0.14, 'triangle', 0.09, 0);
    }
  }

  /** Tactile pickaxe-on-stone impact with metallic clink, rock chip crunch, and cave thud */
  playMineHit(): void {
    const jitter = 0.92 + Math.random() * 0.16;
    // Metallic pickaxe clink
    this.playTone(1680 * jitter, 980 * jitter, 0.075, 'triangle', 0.095, 0);
    this.playTone(2480 * jitter, 1750 * jitter, 0.045, 'sine', 0.045, 0);
    // Crisp rock chip noise
    this.playNoiseBurst(0.07, 2400 * jitter, 720 * jitter, 'bandpass', 1.4, 0.16, 0);
    // Heavy stone thud
    this.playTone(150 * jitter, 52 * jitter, 0.1, 'triangle', 0.13, 0);
  }

  playCrack(isNat1 = false): void {
    this.playMineHit();
    // Gritty stone crack crunch
    this.playTone(180, 62, 0.11, 'square', 0.055, 0.015);
    this.playNoiseBurst(0.09, 900, 260, 'lowpass', 0.9, 0.1, 0.03);
    if (isNat1) {
      // Lantern sputter / extra fuel loss warning
      this.playNoiseBurst(0.18, 1200, 240, 'bandpass', 2.0, 0.09, 0.09);
      this.playTone(140, 55, 0.22, 'sawtooth', 0.095, 0.08);
    }
  }

  playBreak(): void {
    this.playMineHit();
    // Rock shatter & tumbling rubble scatter
    this.playNoiseBurst(0.19, 1400, 180, 'lowpass', 0.8, 0.19, 0.04);
    this.playTone(195, 58, 0.14, 'sawtooth', 0.065, 0.035);
    this.playNoiseBurst(0.08, 1900, 620, 'bandpass', 1.8, 0.09, 0.1);
    this.playTone(340, 185, 0.06, 'triangle', 0.05, 0.11);
    this.playTone(255, 120, 0.07, 'triangle', 0.04, 0.155);
  }

  /** Layered rock shatter followed by shimmering rare crystal discovery chime */
  playRareCrystal(isExtraRare = false): void {
    this.playBreak();

    // Main crystalline arpeggio (warm bell tones)
    const notes = isExtraRare
      ? [587.33, 739.99, 880, 1174.66, 1479.98, 1760]
      : [523.25, 659.25, 783.99, 1046.5, 1318.51];

    const startDelay = 0.09;
    notes.forEach((n, idx) => {
      const t = startDelay + idx * 0.06;
      this.playTone(n, n * 1.01, 0.28, 'sine', isExtraRare ? 0.12 : 0.11, t);
      // Delicate harmonic overtone sparkle
      this.playTone(n * 2, n * 2.02, 0.15, 'triangle', 0.035, t + 0.015);
    });

    // High crystalline glint shimmer
    this.playNoiseBurst(0.16, 4800, 7200, 'highpass', 1.2, isExtraRare ? 0.04 : 0.025, startDelay + 0.05);

    if (isExtraRare) {
      // Resonant glowing chord tail for Rich Crystal Vein / Nat 20 bonus
      const tailAt = startDelay + notes.length * 0.06;
      this.playTone(1174.66, 1174.66, 0.45, 'sine', 0.08, tailAt);
      this.playTone(1760, 1760, 0.5, 'sine', 0.06, tailAt + 0.03);
      this.playTone(2349.32, 2349.32, 0.42, 'sine', 0.04, tailAt + 0.06);
    }
  }

  playShardDrop(): void {
    this.playRareCrystal(false);
  }

  playTurnEnd(): void {
    this.playTone(392, 330, 0.1, 'triangle', 0.08, 0);
  }

  playUpgrade(): void {
    this.playTone(440, 554.37, 0.09, 'triangle', 0.1, 0);
    this.playTone(554.37, 659.25, 0.14, 'triangle', 0.1, 0.08);
  }

  playPing(): void {
    this.playTone(740, 987.77, 0.11, 'sine', 0.09, 0);
  }

  playShare(): void {
    this.playTone(493.88, 659.25, 0.1, 'sine', 0.09, 0);
  }
}

export const soundEngine = new ProceduralSoundEngine();
