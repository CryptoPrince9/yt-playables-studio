import type { ProceduralAudioEngine } from './yt/AudioEngine';
import type { I18nManager } from './yt/I18n';
import type { BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

export type ForgeUpgradeId =
  | 'starting_orbs'
  | 'orb_power'
  | 'crit_anvil'
  | 'furnace_heat'
  | 'ingot_yield';

export type RelicId =
  | 'split_spark'
  | 'chain_arc'
  | 'molten_core'
  | 'twin_foundry'
  | 'furnace_surge';

export type BrickKind = 'rune' | 'bomb' | 'prism' | 'boss';

export interface ForgeSaveData extends BaseSaveData {
  version: number;
  bestScore: number;
  ingots: number;
  highestFloor: number; // 1..12
  endlessUnlocked: boolean;
  prestigeLevel: number;
  runsCompleted: number;
  totalBricksBroken: number;
  dailyStreak: number;
  lastClaimDay: string;
  upgrades: Record<ForgeUpgradeId, number>;
  settings: {
    reducedMotion: boolean;
    highContrast: boolean;
  };
}

export interface GameServices {
  bridge: YTGameBridge<ForgeSaveData>;
  audio: ProceduralAudioEngine;
  i18n: I18nManager;
  initPromise: Promise<{ save: ForgeSaveData; locale: string }>;
}

export interface BrickItem {
  id: number;
  col: number;
  row: number;
  colSpan: number; // 1 or 2 (boss)
  kind: BrickKind;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

export interface OrbPickup {
  id: number;
  col: number;
  row: number;
  pulse: number;
}

export interface ActiveOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  isBonus: boolean;
  canSplit: boolean;
  trail: Array<{ x: number; y: number }>;
}

export interface ParticleFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  alpha: number;
  life: number;
  maxLife: number;
  ring?: boolean;
  ringEnd?: number;
}

export interface ArcFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: number;
  life: number;
  maxLife: number;
}
