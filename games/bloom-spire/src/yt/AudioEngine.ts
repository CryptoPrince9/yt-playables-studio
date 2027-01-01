/**
 * Sunlit Botanical Conservatory Procedural Web Audio Synthesizer.
 * Warm pentatonic marimba, harp, and dewdrop chimes with zero external assets.
 * Strictly governed by YouTube Playables mute and pause state.
 */
import type { BaseSaveData, YTGameBridge } from './YTGameBridge';

export type SoundEffect =
  | 'tap'
  | 'sprout'
  | 'merge'
  | 'solarBloom'
  | 'chainBloom'
  | 'nectar'
  | 'ship'
  | 'upgrade'
  | 'wingUp'
  | 'compost'
  | 'reward';

// C Major Pentatonic frequencies for warm, never-fatiguing cozy combos
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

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

  public play(sfx: SoundEffect, stepIndex = 0): void {
    if (!this.canEmitSound) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const note = (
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
      osc.frequency.setValueAtTime(freqStart, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), now + delay + duration);
      gain.gain.setValueAtTime(0.0008, now + delay);
      gain.gain.linearRampToValueAtTime(volume, now + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.025);
    };

    const baseFreq = PENTATONIC[Math.max(0, Math.min(PENTATONIC.length - 1, Math.floor(stepIndex)))];

    switch (sfx) {
      case 'tap':
        note('sine', 440, 392, 0.06, 0.22);
        break;
      case 'sprout':
        note('sine', 540, 740, 0.09, 0.28, 0);
        note('triangle', 820, 960, 0.07, 0.16, 0.035);
        break;
      case 'merge':
        note('triangle', baseFreq, baseFreq * 1.01, 0.14, 0.34, 0);
        note('sine', baseFreq * 1.5, baseFreq * 1.51, 0.16, 0.22, 0.045);
        break;
      case 'solarBloom':
        note('triangle', baseFreq, baseFreq * 1.01, 0.16, 0.35, 0);
        note('sine', baseFreq * 1.25, baseFreq * 1.26, 0.18, 0.3, 0.05);
        note('sine', baseFreq * 1.5, baseFreq * 1.52, 0.24, 0.32, 0.1);
        note('triangle', baseFreq * 2.0, baseFreq * 2.02, 0.28, 0.22, 0.15);
        break;
      case 'chainBloom':
        note('triangle', 587.33, 592, 0.13, 0.32, 0);
        note('triangle', 783.99, 790, 0.14, 0.32, 0.055);
        note('sine', 1046.5, 1052, 0.18, 0.34, 0.11);
        note('sine', 1318.51, 1326, 0.24, 0.28, 0.165);
        break;
      case 'nectar':
        note('sine', 880, 1174.66, 0.09, 0.24, 0);
        break;
      case 'ship':
        note('triangle', 523.25, 526, 0.14, 0.3, 0);
        note('triangle', 659.25, 663, 0.15, 0.32, 0.07);
        note('sine', 783.99, 788, 0.18, 0.34, 0.14);
        note('sine', 1046.5, 1055, 0.28, 0.36, 0.21);
        break;
      case 'upgrade':
        note('sine', 440, 554.37, 0.1, 0.26, 0);
        note('triangle', 659.25, 880, 0.18, 0.32, 0.07);
        break;
      case 'wingUp':
        [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
          note('triangle', f, f * 1.01, 0.26, 0.3, idx * 0.075);
        });
        break;
      case 'compost':
        note('sine', 340, 250, 0.11, 0.24);
        break;
      case 'reward':
        [587.33, 783.99, 880, 1174.66].forEach((f, idx) => {
          note('sine', f, f * 1.01, 0.22, 0.32, idx * 0.065);
        });
        break;
    }
  }
}
