/**
 * Procedural Rally Arcade Web Audio Engine for Drift Canyon.
 * Synthesizes coins, near-miss whooshes, Nitro Surge ignition, barricade smash,
 * shield deflect, upgrade clicks, and stage fanfare with zero external files.
 * Strictly obeys YouTube Playables mute and pause state.
 */
import type { BaseSaveData, YTGameBridge } from './YTGameBridge';

export type SoundEffect =
  | 'tap'
  | 'coin'
  | 'nearMiss'
  | 'nitro'
  | 'smash'
  | 'boostPad'
  | 'shield'
  | 'crash'
  | 'stageUp'
  | 'upgrade'
  | 'reward';

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ytAudioEnabled: boolean;
  private paused = false;
  private sfxEnabled = true;

  constructor(bridge: Pick<YTGameBridge<BaseSaveData>, 'isAudioEnabled' | 'onAudioChange' | 'onPause' | 'onResume'>) {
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

  public unlock(): void {
    if (!this.ytAudioEnabled || this.paused) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.canEmitSound ? 0.32 : 0;
      this.masterGain.connect(this.ctx.destination);
    }
    this.syncAudioState();
  }

  private syncAudioState(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (this.canEmitSound) {
      this.masterGain.gain.setTargetAtTime(0.32, now, 0.015);
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } else {
      this.masterGain.gain.setTargetAtTime(0, now, 0.01);
      if (this.ctx.state === 'running') void this.ctx.suspend().catch(() => undefined);
    }
  }

  public play(sfx: SoundEffect, pitchScale = 1): void {
    if (!this.canEmitSound) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const tone = (
      type: OscillatorType,
      f0: number,
      f1: number,
      dur: number,
      vol: number,
      delay = 0
    ) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0 * pitchScale, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1 * pitchScale), now + delay + dur);
      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.linearRampToValueAtTime(vol, now + delay + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    switch (sfx) {
      case 'tap':
        tone('triangle', 480, 340, 0.06, 0.22);
        break;
      case 'coin':
        tone('sine', 660, 990, 0.09, 0.3);
        tone('triangle', 990, 1320, 0.08, 0.2, 0.035);
        break;
      case 'nearMiss':
        tone('triangle', 420, 860, 0.12, 0.3);
        tone('sine', 860, 1280, 0.1, 0.22, 0.04);
        break;
      case 'nitro':
        tone('sawtooth', 120, 520, 0.26, 0.34, 0);
        tone('triangle', 260, 780, 0.28, 0.28, 0.05);
        break;
      case 'smash':
        tone('square', 220, 75, 0.14, 0.36);
        tone('triangle', 540, 960, 0.12, 0.24, 0.04);
        break;
      case 'boostPad':
        tone('sine', 520, 1040, 0.16, 0.32);
        break;
      case 'shield':
        tone('triangle', 320, 180, 0.18, 0.34);
        tone('sine', 640, 440, 0.15, 0.24, 0.04);
        break;
      case 'crash':
        tone('sawtooth', 180, 52, 0.32, 0.42);
        tone('square', 110, 42, 0.28, 0.3, 0.04);
        break;
      case 'stageUp':
        tone('triangle', 523, 659, 0.12, 0.32, 0);
        tone('triangle', 659, 784, 0.12, 0.32, 0.08);
        tone('triangle', 784, 1046, 0.22, 0.36, 0.16);
        break;
      case 'upgrade':
        tone('sine', 440, 660, 0.1, 0.28, 0);
        tone('triangle', 660, 990, 0.16, 0.32, 0.06);
        break;
      case 'reward':
        tone('sine', 587, 880, 0.12, 0.32, 0);
        tone('triangle', 880, 1320, 0.22, 0.36, 0.08);
        break;
    }
  }
}
