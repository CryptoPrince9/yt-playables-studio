/**
 * Zero-asset Procedural Web Audio Engine strictly governed by YouTube Playables audio rules.
 * - Never outputs audio when YouTube mute is active (ytAudioEnabled === false) or paused.
 * - Granular SFX / Music toggles may reduce volume when YouTube audio is enabled,
 *   but NEVER override YouTube's master mute state.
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
      this.masterGain.gain.value = this.canEmitSound ? 0.35 : 0;
      this.masterGain.connect(this.ctx.destination);
    }
    this.syncAudioState();
  }

  private syncAudioState(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (this.canEmitSound) {
      this.masterGain.gain.setTargetAtTime(0.35, now, 0.015);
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

  public play(sfx: SoundEffect, pitchScale = 1): void {
    if (!this.canEmitSound) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;

    const tone = (
      type: OscillatorType,
      freqStart: number,
      freqEnd: number,
      duration: number,
      volume: number,
      delay = 0
    ) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart * pitchScale, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd * pitchScale), now + delay + duration);

      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.linearRampToValueAtTime(volume, now + delay + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + duration);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.02);
    };

    switch (sfx) {
      case 'tap':
        tone('triangle', 520, 340, 0.07, 0.25);
        break;
      case 'collect':
        tone('sine', 587, 880, 0.11, 0.35);
        tone('triangle', 880, 1175, 0.09, 0.2, 0.04);
        break;
      case 'combo':
        tone('triangle', 523, 784, 0.12, 0.35, 0);
        tone('triangle', 659, 1046, 0.14, 0.35, 0.05);
        tone('sine', 1046, 1318, 0.16, 0.28, 0.1);
        break;
      case 'upgrade':
        tone('sine', 440, 660, 0.1, 0.3, 0);
        tone('sine', 660, 880, 0.1, 0.3, 0.06);
        tone('triangle', 880, 1320, 0.18, 0.35, 0.12);
        break;
      case 'hit':
        tone('sawtooth', 190, 65, 0.18, 0.4);
        tone('square', 130, 50, 0.14, 0.25, 0.02);
        break;
      case 'levelup':
        tone('triangle', 523, 659, 0.12, 0.35, 0);
        tone('triangle', 659, 784, 0.12, 0.35, 0.09);
        tone('triangle', 784, 1046, 0.22, 0.4, 0.18);
        break;
      case 'gameover':
        tone('sawtooth', 330, 220, 0.18, 0.3, 0);
        tone('sawtooth', 220, 130, 0.28, 0.3, 0.16);
        break;
      case 'reward':
        tone('sine', 587, 880, 0.12, 0.35, 0);
        tone('sine', 784, 1175, 0.14, 0.35, 0.08);
        tone('triangle', 1175, 1568, 0.24, 0.4, 0.16);
        break;
    }
  }
}
