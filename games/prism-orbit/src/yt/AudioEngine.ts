/**
 * Zero-asset Procedural Web Audio Engine strictly governed by YouTube Playables audio rules.
 * - Never outputs audio when YouTube mute is active (ytAudioEnabled === false) or paused.
 * - Granular SFX toggles may reduce volume when YouTube audio is enabled,
 *   but NEVER override YouTube's master mute state.
 * - Tuned for Prism Orbit's Refractive Celestial Observatory aesthetic:
 *   crystalline D-Lydian / D-Major pentatonic celesta harmonics, sculpted filtered
 *   shockwave & magnet whooshes, electric graze arcs, and soft-knee peak limiting.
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
  | 'reward'
  | 'snapOut'
  | 'snapIn'
  | 'graze'
  | 'overdrive'
  | 'sectorClear';

type AudioControlBridge = Pick<
  YTGameBridge<BaseSaveData>,
  'isAudioEnabled' | 'onAudioChange' | 'onPause' | 'onResume'
>;

const MASTER_VOLUME = 0.36;

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private mixBus: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ytAudioEnabled: boolean;
  private paused = false;
  private sfxEnabled = true;
  private readonly lastPlayedAt = new Map<SoundEffect, number>();

  constructor(bridge: YTGameBridge<BaseSaveData> | AudioControlBridge) {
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
      this.mixBus = this.ctx.createGain();
      this.mixBus.gain.value = 1;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.12;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.canEmitSound ? MASTER_VOLUME : 0;

      // Keep masterGain as the final stage right before destination for hard-zero mute
      this.mixBus.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    this.syncAudioState();
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic xorshift PRNG for clean broadband texture
    let seed = 0x51a7c391;
    for (let i = 0; i < length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      data[i] = ((seed >>> 0) / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private syncAudioState(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    if (this.canEmitSound) {
      this.masterGain.gain.setTargetAtTime(MASTER_VOLUME, now, 0.014);
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
    } else {
      this.masterGain.gain.setValueAtTime(0, now);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => undefined);
      }
    }
  }

  public play(sfx: SoundEffect, pitchScale = 1): void {
    if (!this.canEmitSound) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.mixBus || !this.masterGain || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;

    // Gentle polyphony guard for dense multi-pickup frames
    const minInterval = sfx === 'collect' ? 0.018 : sfx === 'graze' ? 0.025 : 0;
    if (minInterval > 0) {
      const prev = this.lastPlayedAt.get(sfx) ?? -1;
      if (now - prev < minInterval) return;
    }
    this.lastPlayedAt.set(sfx, now);

    const scale = Number.isFinite(pitchScale) ? Math.max(0.45, Math.min(2.4, pitchScale)) : 1;
    const ctx = this.ctx;
    const bus = this.mixBus;

    const clampFreq = (f: number): number => Math.max(36, Math.min(14000, f));

    const tone = (
      type: OscillatorType,
      freqStart: number,
      freqEnd: number,
      duration: number,
      volume: number,
      delay = 0,
      attack = 0.008,
      detuneCents = 0
    ): void => {
      const t0 = now + delay;
      const tEnd = t0 + duration;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.detune.setValueAtTime(detuneCents, t0);
      osc.frequency.setValueAtTime(clampFreq(freqStart * scale), t0);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(freqEnd * scale), tEnd);

      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + Math.min(attack, duration * 0.45));
      gain.gain.exponentialRampToValueAtTime(0.0008, tEnd);

      osc.connect(gain);
      gain.connect(bus);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(tEnd + 0.025);
    };

    const filteredTone = (
      type: OscillatorType,
      freqStart: number,
      freqEnd: number,
      filterType: BiquadFilterType,
      filterStart: number,
      filterEnd: number,
      q: number,
      duration: number,
      volume: number,
      delay = 0
    ): void => {
      const t0 = now + delay;
      const tEnd = t0 + duration;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(clampFreq(freqStart * scale), t0);
      osc.frequency.exponentialRampToValueAtTime(clampFreq(freqEnd * scale), tEnd);

      filter.type = filterType;
      filter.Q.setValueAtTime(q, t0);
      filter.frequency.setValueAtTime(clampFreq(filterStart), t0);
      filter.frequency.exponentialRampToValueAtTime(clampFreq(filterEnd), tEnd);

      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.01, duration * 0.35));
      gain.gain.exponentialRampToValueAtTime(0.0008, tEnd);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      osc.start(t0);
      osc.stop(tEnd + 0.025);
    };

    const noiseBurst = (
      filterType: BiquadFilterType,
      filterStart: number,
      filterEnd: number,
      q: number,
      duration: number,
      volume: number,
      delay = 0
    ): void => {
      if (!this.noiseBuffer) return;
      const t0 = now + delay;
      const tEnd = t0 + duration;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q, t0);
      filter.frequency.setValueAtTime(clampFreq(filterStart), t0);
      filter.frequency.exponentialRampToValueAtTime(clampFreq(filterEnd), tEnd);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.012, duration * 0.3));
      gain.gain.exponentialRampToValueAtTime(0.0008, tEnd);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(bus);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      src.start(t0);
      src.stop(tEnd + 0.02);
    };

    switch (sfx) {
      case 'tap':
        // Crisp crystal facet UI click
        tone('sine', 660, 880, 0.055, 0.24, 0, 0.004);
        tone('triangle', 1320, 990, 0.04, 0.12, 0.008, 0.004);
        noiseBurst('highpass', 4200, 6400, 1.2, 0.022, 0.08, 0);
        break;

      case 'snapOut':
        // Outward Centrifugal Shockwave (Amber Hexagon): warm sub-punch + golden expansion burst
        tone('sine', 196, 62, 0.15, 0.42, 0, 0.005);
        filteredTone('triangle', 294, 588, 'bandpass', 520, 2100, 1.6, 0.12, 0.28, 0);
        noiseBurst('bandpass', 720, 2900, 1.8, 0.135, 0.22, 0.006);
        tone('sine', 880, 1175, 0.085, 0.16, 0.022, 0.006);
        break;

      case 'snapIn':
        // Inward Centripetal Magnet Surge (Cyan Diamond): sleek inward vacuum pull + icy lock-in chime
        noiseBurst('bandpass', 3000, 580, 2.6, 0.155, 0.2, 0);
        tone('sine', 740, 370, 0.125, 0.24, 0, 0.006);
        tone('triangle', 1109, 587, 0.105, 0.15, 0.005, 0.006, 7);
        tone('sine', 587.3, 880, 0.08, 0.22, 0.055, 0.005);
        break;

      case 'collect':
        // Crystalline celesta mote droplet (scales cleanly with combo pitchScale)
        tone('sine', 587.3, 604, 0.125, 0.3, 0, 0.005);
        tone('triangle', 1174.7, 1480, 0.095, 0.16, 0.016, 0.004, 4);
        tone('sine', 1760, 1785, 0.07, 0.09, 0.03, 0.004);
        break;

      case 'graze':
        // Razor-close 24px electric refraction spark
        noiseBurst('bandpass', 3400, 7200, 4.5, 0.075, 0.22, 0);
        tone('triangle', 987.8, 1975.5, 0.095, 0.2, 0, 0.004, -6);
        tone('triangle', 1002, 2004, 0.095, 0.16, 0.004, 0.004, 6);
        tone('sine', 1480, 1760, 0.09, 0.22, 0.02, 0.004);
        break;

      case 'combo':
        // Resonant Refractive Chord Beam shimmer triad
        tone('triangle', 587.3, 740, 0.14, 0.26, 0, 0.006);
        tone('sine', 880, 1174.7, 0.165, 0.28, 0.035, 0.006);
        tone('sine', 1174.7, 1480, 0.19, 0.24, 0.07, 0.008, 5);
        noiseBurst('highpass', 3200, 5800, 1.4, 0.13, 0.1, 0.025);
        break;

      case 'overdrive': {
        // Hyper-Prism Crown: deep solar swell + radiant ascending D-Major-9th arpeggio
        tone('sine', 146.8, 293.7, 0.34, 0.34, 0, 0.015);
        noiseBurst('bandpass', 1100, 5200, 1.8, 0.32, 0.22, 0.01);
        const notes = [587.3, 740.0, 880.0, 1108.7, 1318.5, 1760.0];
        notes.forEach((freq, idx) => {
          const delay = idx * 0.042;
          const dur = idx === notes.length - 1 ? 0.34 : 0.17;
          tone('triangle', freq, freq * 1.012, dur, 0.22, delay, 0.006);
          tone('sine', freq * 2, freq * 2.01, dur * 0.85, 0.11, delay + 0.008, 0.006, 5);
        });
        break;
      }

      case 'levelup': {
        // Mid-run Evolution Tier Morph: luminous D-Lydian crystalline metamorphosis fanfare
        tone('sine', 293.7, 293.7, 0.32, 0.24, 0, 0.01);
        const notes = [587.3, 880.0, 987.8, 1174.7, 1480.0];
        notes.forEach((freq, idx) => {
          const delay = idx * 0.055;
          const dur = idx === notes.length - 1 ? 0.32 : 0.15;
          tone('triangle', freq, freq * 1.008, dur, 0.26, delay, 0.006);
          tone('sine', freq * 1.5, freq * 1.51, dur * 0.8, 0.1, delay + 0.01, 0.006);
        });
        break;
      }

      case 'sectorClear': {
        // Majestic observatory resonance fanfare for Sector Clear / Boss Lock defeat
        tone('sine', 293.7, 293.7, 0.42, 0.28, 0, 0.012);
        const chord = [440.0, 587.3, 740.0, 1174.7];
        chord.forEach((freq, idx) => {
          const delay = idx * 0.068;
          const isTop = idx === chord.length - 1;
          tone('sine', freq, freq * 1.005, isTop ? 0.38 : 0.22, isTop ? 0.32 : 0.25, delay, 0.008);
          tone('triangle', freq * 2, freq * 2.008, isTop ? 0.3 : 0.14, 0.11, delay + 0.012, 0.006);
        });
        tone('sine', 1480, 1486, 0.34, 0.16, 0.205, 0.01, 4);
        noiseBurst('highpass', 3600, 6400, 1.2, 0.22, 0.09, 0.18);
        break;
      }

      case 'upgrade':
        // Prism Forge crystal anvil chime + harmonic lock-in
        noiseBurst('bandpass', 2400, 1100, 2.2, 0.055, 0.16, 0);
        tone('triangle', 587.3, 440, 0.06, 0.18, 0, 0.004);
        tone('sine', 587.3, 590, 0.14, 0.26, 0.032, 0.006);
        tone('sine', 880, 884, 0.16, 0.28, 0.088, 0.006);
        tone('triangle', 1318.5, 1326, 0.25, 0.3, 0.145, 0.008, 4);
        break;

      case 'reward': {
        // Joyful sparkling Prism Dust treasure cascade
        tone('sine', 293.7, 440, 0.28, 0.22, 0, 0.012);
        const cascade = [587.3, 740.0, 880.0, 1174.7, 1760.0];
        cascade.forEach((freq, idx) => {
          const delay = idx * 0.052;
          tone('sine', freq, freq * 1.015, 0.22, 0.26, delay, 0.005);
          tone('triangle', freq * 1.5, freq * 1.52, 0.14, 0.11, delay + 0.01, 0.005);
        });
        break;
      }

      case 'hit':
        // Visceral crystal fracture + low void impact punch
        tone('sine', 160, 44, 0.22, 0.45, 0, 0.004);
        filteredTone('sawtooth', 235, 68, 'lowpass', 1300, 190, 1.8, 0.2, 0.32, 0);
        noiseBurst('bandpass', 2700, 720, 2.2, 0.16, 0.28, 0.005);
        tone('triangle', 415, 290, 0.11, 0.18, 0.012, 0.004);
        break;

      case 'gameover':
        // Graceful resonant celestial power-down sigh
        tone('sine', 146.8, 73.4, 0.48, 0.28, 0, 0.015);
        filteredTone('sawtooth', 493.9, 440, 'lowpass', 1400, 520, 1.2, 0.18, 0.22, 0);
        filteredTone('sawtooth', 370.0, 329.6, 'lowpass', 1100, 380, 1.2, 0.2, 0.22, 0.14);
        filteredTone('triangle', 293.7, 196.0, 'lowpass', 900, 240, 1.0, 0.34, 0.26, 0.29);
        break;
    }
  }
}
