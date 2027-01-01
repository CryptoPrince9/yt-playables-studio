import type { ProceduralAudioEngine } from './yt/AudioEngine';
import type { I18nManager } from './yt/I18n';
import type { BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

export type UpgradeKey =
  | 'sprinklerSpeed'
  | 'sunbeamBrilliance'
  | 'pollenRipple'
  | 'nectarHarvest'
  | 'seedlingTier';

export interface UpgradeLevels {
  sprinklerSpeed: number;
  sunbeamBrilliance: number;
  pollenRipple: number;
  nectarHarvest: number;
  seedlingTier: number;
}

export interface ConservatoryOrder {
  id: number;
  requiredTiers: number[];
  tokenReward: number;
  radianceReward: number;
}

export interface BloomSaveData extends BaseSaveData {
  version: number;
  bestScore: number;
  sunTokens: number;
  nectar: number;
  spireRadiance: number;
  currentWing: number;
  campaignCompleted: boolean;
  prestigeLevel: number;
  shipmentsCompleted: number;
  highestTierUnlocked: number;
  board: number[]; // 19 hexes: 0=empty, 1..10=botanical tier
  upgrades: UpgradeLevels;
  dailyStreak: {
    count: number;
    lastClaimDayUtc: string;
    day1Awarded: boolean;
  };
  settings: {
    reducedMotion: boolean;
    highContrast: boolean;
  };
  stats: {
    totalMerges: number;
    totalSolarBlooms: number;
    totalPlaytimeSec: number;
    bankedPlaytimeSec: number;
  };
}

export interface GameServices {
  bridge: YTGameBridge<BloomSaveData>;
  audio: ProceduralAudioEngine;
  i18n: I18nManager;
  initPromise: Promise<{ save: BloomSaveData; locale: string }>;
}

export interface BotanicalTierDef {
  tier: number;
  id: string;
  key: string;
  nectarValue: number;
  harvestCycleSec: number;
  scoreValue: number;
  color: number;
  colorHex: string;
}

export interface WingDef {
  wing: number;
  nameKey: string;
  radianceRequired: number;
  orderTierRange: [number, number];
  tokenBonus: number;
}

export interface UpgradeDef {
  id: UpgradeKey;
  nameKey: string;
  descKey: string;
  maxLevel: number;
  costs: number[];
}

export type ActiveModal =
  | 'none'
  | 'title'
  | 'bench'
  | 'codex'
  | 'shipment'
  | 'campaign_complete';
