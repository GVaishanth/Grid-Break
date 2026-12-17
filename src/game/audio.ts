// Procedural Web Audio API synthesizer for cyberpunk SFX and ambient synthwave loop.
// Zero external audio dependencies; respects Sound and Music toggles cleanly.

class SoundEngine {
  private ctx: AudioContext | null = null;
  private soundEnabled = true;
  private musicEnabled = false;
  private musicTimer: number | null = null;
  private stepIndex = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (enabled) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    freqEnd?: number,
    delay = 0
  ): void {
    if (!this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playRotate(): void {
    this.playTone(420, 0.07, 'triangle', 0.11, 620);
    this.playTone(840, 0.04, 'sine', 0.05, 520, 0.02);
  }

  public playSwitch(isOn: boolean): void {
    if (isOn) {
      this.playTone(280, 0.09, 'sawtooth', 0.08, 660);
      this.playTone(660, 0.12, 'sine', 0.1, 880, 0.05);
    } else {
      this.playTone(520, 0.09, 'sawtooth', 0.07, 220);
    }
  }

  public playHint(): void {
    this.playTone(587.33, 0.12, 'sine', 0.1, 880);
    this.playTone(880, 0.16, 'triangle', 0.09, 1174.66, 0.08);
  }

  public playClick(): void {
    this.playTone(540, 0.045, 'sine', 0.07, 720);
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.24, 'triangle', 0.11, n * 1.01, idx * 0.085);
      this.playTone(n / 2, 0.26, 'sine', 0.06, n / 2, idx * 0.085);
    });
  }

  public playFail(): void {
    const notes = [330, 261.63, 196];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'sawtooth', 0.07, n * 0.92, idx * 0.12);
    });
  }

  public startMusic(): void {
    if (!this.musicEnabled || typeof window === 'undefined') return;
    if (this.musicTimer !== null) return;

    const bassPattern = [65.41, 65.41, 77.78, 87.31, 65.41, 65.41, 98.0, 87.31];
    const arpPattern = [261.63, 311.13, 392.0, 523.25, 392.0, 311.13, 349.23, 392.0];

    const playStep = () => {
      if (!this.musicEnabled) {
        this.stopMusic();
        return;
      }
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;

      const now = ctx.currentTime;
      const bassFreq = bassPattern[this.stepIndex % bassPattern.length];
      const arpFreq = arpPattern[this.stepIndex % arpPattern.length];

      // Soft pulsing sub-bass
      const bassOsc = ctx.createOscillator();
      const bassFilter = ctx.createBiquadFilter();
      const bassGain = ctx.createGain();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(bassFreq, now);
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(220, now);
      bassGain.gain.setValueAtTime(0.0001, now);
      bassGain.gain.linearRampToValueAtTime(0.045, now + 0.03);
      bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

      bassOsc.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(ctx.destination);
      bassOsc.start(now);
      bassOsc.stop(now + 0.36);

      // Subtle cyberpunk arpeggio shimmer
      const arpOsc = ctx.createOscillator();
      const arpGain = ctx.createGain();
      arpOsc.type = 'triangle';
      arpOsc.frequency.setValueAtTime(arpFreq, now);
      arpGain.gain.setValueAtTime(0.0001, now);
      arpGain.gain.linearRampToValueAtTime(0.022, now + 0.02);
      arpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      arpOsc.connect(arpGain);
      arpGain.connect(ctx.destination);
      arpOsc.start(now);
      arpOsc.stop(now + 0.3);

      this.stepIndex = (this.stepIndex + 1) % 16;
    };

    this.musicTimer = window.setInterval(playStep, 380);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
