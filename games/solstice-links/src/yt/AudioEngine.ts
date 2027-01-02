/**
 * Zero-asset Procedural Web Audio Engine for Solstice Links.
 * Strictly governed by YouTube Playables & Playgama host audio rules:
 * - Never outputs audio when host mute is active or gameplay is paused.
 */
import type { BaseSaveData, YTGameBridge } from './YTGameBridge';

export type SoundEffect =
  | 'tap'
  | 'collect'
  | 'combo'
  | 'upgrade'
  | 'hit'
  | 'levelup'
  | 'gameover'
  | 'reward';

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ytAudioEnabled: boolean;
  private paused = false;
  private sfxEnabled = true;

  constructor(bridge: YTGameBridge<BaseSaveData>) {
    this.ytAudioEnabled = bridge.isAudioEnabled;

    bridge.onAudioChange((enabled) => {
      this.ytAudioEnabled = enabled;
      this.syncAudioState();
    });

    bridge.onPause(() => {
      this.paused = true;
      this.syncAudioState();
    });

    bridge.onResume(() => {
      this.paused = false;
      this.syncAudioState();
    });
  }

  public get canEmitSound(): boolean {
    return this.ytAudioEnabled && !this.paused && this.sfxEnabled;
  }

  public get audioContextState(): string {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    this.syncAudioState();
  }

  public unlock(): void {
    if (!this.ytAudioEnabled || this.paused) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.canEmitSound ? 0.36 : 0;
      this.masterGain.connect(this.ctx.destination);
    }
    this.syncAudioState();
  }

  private syncAudioState(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (this.canEmitSound) {
      this.masterGain.gain.setTargetAtTime(0.36, now, 0.015);
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
    } else {
      this.masterGain.gain.setTargetAtTime(0, now, 0.01);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => undefined);
      }
    }
  }

  private tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    delay = 0
  ): void {
    if (!this.canEmitSound) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now + delay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + delay + duration);

    gain.gain.setValueAtTime(0.001, now + delay);
    gain.gain.linearRampToValueAtTime(volume, now + delay + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now + delay);
    osc.stop(now + delay + duration + 0.02);
  }

  public playClick(): void {
    this.tone('triangle', 540, 380, 0.055, 0.22);
  }

  public playPutt(power01: number): void {
    const p = Math.max(0.15, Math.min(1, power01));
    this.tone('triangle', 190 + p * 140, 88, 0.085, 0.24 + p * 0.2);
    this.tone('sine', 420 + p * 220, 180, 0.045, 0.16 + p * 0.12, 0.004);
  }

  public playWallBounce(speed01: number): void {
    const s = Math.max(0.2, Math.min(1, speed01));
    this.tone('triangle', 320 + s * 220, 170, 0.06, 0.14 + s * 0.18);
  }

  public playBumperHit(): void {
    this.tone('sine', 660, 1046, 0.11, 0.3);
    this.tone('triangle', 988, 1318, 0.12, 0.22, 0.03);
  }

  public playPortalWarp(): void {
    this.tone('sine', 340, 880, 0.14, 0.26);
    this.tone('triangle', 520, 1240, 0.16, 0.2, 0.05);
  }

  public playCoin(): void {
    this.tone('sine', 880, 1175, 0.09, 0.26);
    this.tone('triangle', 1175, 1568, 0.11, 0.22, 0.045);
  }

  public playCupDrop(isSpecial: boolean): void {
    // Wooden cup rattle
    this.tone('triangle', 260, 150, 0.05, 0.22, 0);
    this.tone('triangle', 310, 175, 0.05, 0.24, 0.06);
    // Victory arpeggio
    const notes = isSpecial ? [523, 659, 784, 1046, 1318] : [523, 659, 784, 1046];
    notes.forEach((f, idx) => {
      this.tone('triangle', f, f * 1.03, 0.16, 0.28, 0.12 + idx * 0.065);
    });
  }

  public playOutOfShots(): void {
    this.tone('triangle', 330, 246, 0.16, 0.24, 0);
    this.tone('triangle', 246, 174, 0.24, 0.24, 0.14);
  }

  public playUpgrade(): void {
    this.tone('sine', 440, 659, 0.09, 0.26, 0);
    this.tone('sine', 659, 880, 0.1, 0.28, 0.06);
    this.tone('triangle', 880, 1318, 0.16, 0.3, 0.12);
  }

  public playReward(): void {
    this.tone('sine', 587, 880, 0.11, 0.28, 0);
    this.tone('sine', 784, 1175, 0.13, 0.3, 0.07);
    this.tone('triangle', 1175, 1568, 0.22, 0.34, 0.14);
  }

  public play(sfx: SoundEffect, pitchScale = 1): void {
    switch (sfx) {
      case 'tap':
        this.playClick();
        break;
      case 'collect':
        this.playCoin();
        break;
      case 'combo':
        this.playBumperHit();
        break;
      case 'upgrade':
        this.playUpgrade();
        break;
      case 'hit':
        this.playWallBounce(pitchScale);
        break;
      case 'levelup':
        this.playCupDrop(true);
        break;
      case 'gameover':
        this.playOutOfShots();
        break;
      case 'reward':
        this.playReward();
        break;
    }
  }
}
