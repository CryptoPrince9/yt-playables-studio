import type { ProceduralAudioEngine } from './yt/AudioEngine';
import type { I18nManager } from './yt/I18n';
import type { BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

export type TurretKind = 'ballista' | 'frost' | 'mortar';
export type EnemyKind = 'scout' | 'trooper' | 'golem' | 'wisp' | 'boss';
export type ArmoryUpgradeId =
  | 'foundry_reserves'
  | 'brass_calibration'
  | 'resonance_amp'
  | 'keep_wardens'
  | 'bounty_ledger';

export interface BastionSaveData extends BaseSaveData {
  version: number;
  bestScore: number;
  crownShards: number;
  highestChapter: number; // 1..10
  endlessUnlocked: boolean;
  prestigeLevel: number;
  totalChaptersCleared: number;
  runsCompleted: number;
  totalKills: number;
  dailyStreak: number;
  lastClaimDay: string;
  armory: Record<ArmoryUpgradeId, number>;
  settings: {
    reducedMotion: boolean;
    highContrast: boolean;
  };
}

export interface GameServices {
  bridge: YTGameBridge<BastionSaveData>;
  audio: ProceduralAudioEngine;
  i18n: I18nManager;
  initPromise: Promise<{ save: BastionSaveData; locale: string }>;
}

export interface TurretSpec {
  kind: TurretKind;
  color: number;
  accentColor: number;
  cost: number;
  upgradeCosts: [number, number]; // T1->T2, T2->T3
  baseDamage: number;
  baseRangeNorm: number; // normalized fraction of arena min dimension
  baseCooldown: number; // seconds
  splashNorm: number;
  slowFactor: number;
  slowDuration: number;
}

export interface TurretInstance {
  socketIndex: number;
  kind: TurretKind;
  tier: 1 | 2 | 3;
  cooldownLeft: number;
  angle: number;
  recoil: number;
  synergyLinks: number; // count of distinct neighboring elements
  totalInvested: number;
}

export interface EnemyInstance {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  speedNorm: number; // normalized path distance per second
  pathT: number; // 0..1 progress along path
  bounty: number;
  scoreValue: number;
  keepDamage: number;
  radiusScale: number;
  slowTimer: number;
  brittleTimer: number;
  burnTimer: number;
  burnDps: number;
  stunTimer: number;
  hitFlash: number;
  wobblePhase: number;
}

export interface ProjectileInstance {
  kind: TurretKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetId: number;
  targetX: number;
  targetY: number;
  damage: number;
  splashRadiusPx: number;
  isCrit: boolean;
  life: number;
  maxLife: number;
  arcHeight: number;
  startX: number;
  startY: number;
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
  ringEndRadius?: number;
}

export interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface WaveDef {
  spawns: Array<{ kind: EnemyKind; count: number; interval: number }>;
  clearBonusGold: number;
}

export interface ChapterDef {
  chapter: number;
  nameKey: string;
  startGold: number;
  waves: WaveDef[];
  shardReward: number;
  hasBoss: boolean;
}
