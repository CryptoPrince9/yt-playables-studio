import type { ProceduralAudioEngine } from './yt/AudioEngine';
import type { I18nManager } from './yt/I18n';
import type { BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

export type ClubUpgradeId =
  | 'power_driver'
  | 'aim_sight'
  | 'cup_magnet'
  | 'sand_wedge'
  | 'coin_purse';

export interface LinksSaveData extends BaseSaveData {
  version: number;
  bestScore: number;
  sunCoins: number;
  highestHole: number; // 1..18
  endlessUnlocked: boolean;
  prestigeLevel: number;
  runsCompleted: number;
  holesInOne: number;
  dailyStreak: number;
  lastClaimDay: string;
  upgrades: Record<ClubUpgradeId, number>;
  settings: {
    reducedMotion: boolean;
    highContrast: boolean;
  };
}

export interface GameServices {
  bridge: YTGameBridge<LinksSaveData>;
  audio: ProceduralAudioEngine;
  i18n: I18nManager;
  initPromise: Promise<{ save: LinksSaveData; locale: string }>;
}

export interface NormRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number;
  h: number;
}

export interface MovingWallDef {
  cx: number;
  cy: number;
  w: number;
  h: number;
  axis: 'x' | 'y';
  amp: number;
  speed: number;
  phase: number;
}

export interface WindZoneDef {
  x: number;
  y: number;
  w: number;
  h: number;
  fx: number; // normalized accel direction
  fy: number;
}

export interface BumperDef {
  x: number;
  y: number;
  r: number; // normalized fraction of minDim
}

export interface PortalPairDef {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface HoleDef {
  hole: number;
  par: number;
  maxStrokes: number;
  tee: { x: number; y: number };
  cup: { x: number; y: number };
  walls: NormRect[];
  movingWalls?: MovingWallDef[];
  sand?: NormRect[];
  wind?: WindZoneDef[];
  bumpers?: BumperDef[];
  portals?: PortalPairDef[];
  coins: Array<{ x: number; y: number }>;
  coinReward: number;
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
