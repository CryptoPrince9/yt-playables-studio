import type { BaseSaveData, YTGameBridge } from './YTGameBridge';

/**
 * Procedural Volcanic Foundry Web Audio Engine for Ricochet Forge.
 * Strictly governed by host audio authority (isAudioEnabled / onAudioChange).
 */
export class ProceduralAudioEngine {
  private readonly bridge: YTGameBridge<BaseSaveData>;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private unlocked = false;
  private lastBounceAt = 0;

  constructor(bridge: YTGameBridge<BaseSaveData>) {
    this.bridge = bridge;
    this.bridge.onAudioChange((enabled) => this.syncMasterGain(enabled));
    this.bridge.onPause(() => this.suspend());
    this.bridge.onResume(() => this.resume());
  }

  public unlock(): void {
    if (!this.bridge.isAudioEnabled) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.bridge.isAudioEnabled ? 0.28 : 0;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && this.bridge.isAudioEnabled) {
      void this.ctx.resume().catch(() => undefined);
    }
    this.unlocked = true;
  }

  private syncMasterGain(enabled: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(enabled ? 0.28 : 0, now);
    if (!enabled && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => undefined);
    } else if (enabled && this.unlocked && this.ctx.state === 'suspended' && !this.bridge.isPaused) {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => undefined);
    }
  }

  public resume(): void {
    if (this.ctx && this.unlocked && this.bridge.isAudioEnabled && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (!this.bridge.isAudioEnabled || this.bridge.isPaused || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick(): void {
    this.tone(520, 740, 0.05, 'triangle', 0.22);
  }

  public playLaunch(): void {
    this.tone(280, 560, 0.075, 'triangle', 0.24);
  }

  public playBounce(combo: number): void {
    const now = performance.now();
    if (now - this.lastBounceAt < 28) return;
    this.lastBounceAt = now;
    const base = 340 * Math.pow(1.045, Math.min(18, combo));
    this.tone(base, base * 1.18, 0.055, 'sine', 0.14);
  }

  public playBrickBreak(isBomb = false): void {
    if (isBomb) {
      this.tone(160, 48, 0.24, 'sawtooth', 0.34, 0);
      this.tone(420, 120, 0.18, 'triangle', 0.22, 0.03);
    } else {
      this.tone(620, 980, 0.08, 'triangle', 0.18);
    }
  }

  public playPrismSplit(): void {
    this.tone(780, 1320, 0.11, 'sine', 0.2);
  }

  public playOverdrive(): void {
    this.tone(140, 520, 0.32, 'sawtooth', 0.32, 0);
    this.tone(440, 1180, 0.36, 'triangle', 0.26, 0.06);
  }

  public playRelic(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, i) => this.tone(n, n * 1.03, 0.18, 'triangle', 0.24, i * 0.06));
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone(n, n * 1.02, 0.22, 'triangle', 0.28, i * 0.08));
  }

  public playDefeat(): void {
    this.tone(300, 190, 0.2, 'sawtooth', 0.24, 0);
    this.tone(190, 95, 0.32, 'triangle', 0.25, 0.16);
  }
}
