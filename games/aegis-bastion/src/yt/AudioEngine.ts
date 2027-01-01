import type { BaseSaveData, YTGameBridge } from './YTGameBridge';

/**
 * 100% Procedural Web Audio Engine for Aegis Bastion.
 * Strictly obeys host master audio state (isAudioEnabled / onAudioChange).
 */
export class ProceduralAudioEngine {
  private readonly bridge: YTGameBridge<BaseSaveData>;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private unlocked = false;
  private lastShotAt = 0;

  constructor(bridge: YTGameBridge<BaseSaveData>) {
    this.bridge = bridge;
    this.bridge.onAudioChange((enabled) => {
      this.syncMasterGain(enabled);
    });
    this.bridge.onPause(() => {
      this.suspend();
    });
    this.bridge.onResume(() => {
      this.resume();
    });
  }

  public unlock(): void {
    if (!this.bridge.isAudioEnabled) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.014, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick(): void {
    this.tone(540, 740, 0.055, 'triangle', 0.25);
  }

  public playBuild(): void {
    this.tone(240, 360, 0.08, 'triangle', 0.32, 0);
    this.tone(480, 720, 0.12, 'sine', 0.26, 0.05);
  }

  public playUpgrade(): void {
    this.tone(440, 440, 0.08, 'triangle', 0.26, 0);
    this.tone(554.37, 554.37, 0.09, 'triangle', 0.26, 0.06);
    this.tone(659.25, 880, 0.16, 'sine', 0.32, 0.12);
  }

  public playConduitLink(): void {
    this.tone(523.25, 659.25, 0.14, 'sine', 0.24, 0);
    this.tone(783.99, 1046.5, 0.2, 'triangle', 0.26, 0.06);
  }

  public playShot(kind: 'ballista' | 'frost' | 'mortar'): void {
    const nowMs = performance.now();
    if (nowMs - this.lastShotAt < 45) return;
    this.lastShotAt = nowMs;
    if (kind === 'ballista') {
      this.tone(720, 290, 0.055, 'triangle', 0.14);
    } else if (kind === 'frost') {
      this.tone(1120, 1480, 0.08, 'sine', 0.13);
    } else {
      this.tone(160, 62, 0.16, 'sawtooth', 0.18);
    }
  }

  public playMortarHit(): void {
    this.tone(125, 44, 0.18, 'triangle', 0.24);
  }

  public playKill(isBoss = false): void {
    if (isBoss) {
      this.tone(180, 60, 0.25, 'sawtooth', 0.3, 0);
      this.tone(523.25, 783.99, 0.22, 'triangle', 0.3, 0.12);
      this.tone(1046.5, 1318.5, 0.32, 'sine', 0.32, 0.24);
    } else {
      this.tone(660, 990, 0.07, 'sine', 0.14);
    }
  }

  public playAegisPulse(): void {
    this.tone(220, 660, 0.34, 'triangle', 0.35, 0);
    this.tone(329.63, 987.77, 0.38, 'sine', 0.28, 0.05);
    this.tone(523.25, 1567.98, 0.44, 'sine', 0.24, 0.11);
  }

  public playKeepHit(): void {
    this.tone(190, 82, 0.22, 'sawtooth', 0.34);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, n * 1.02, 0.22, 'triangle', 0.28, i * 0.08);
    });
  }

  public playDefeat(): void {
    this.tone(340, 260, 0.18, 'sawtooth', 0.25, 0);
    this.tone(250, 140, 0.32, 'triangle', 0.26, 0.16);
  }
}
