import type { ProceduralAudioEngine } from './yt/AudioEngine';
import type { I18nManager } from './yt/I18n';
import type { BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

export type GarageUpgradeKey =
  | 'engineSpeed'
  | 'driftCharge'
  | 'nitroSurge'
  | 'bumperArmor'
  | 'coinMagnet';

export interface GarageUpgrades {
  engineSpeed: number;
  driftCharge: number;
  nitroSurge: number;
  bumperArmor: number;
  coinMagnet: number;
}

export interface DriftSaveData extends BaseSaveData {
  version: number;
  bestScore: number;
  coins: number;
  bestDistanceM: number;
  highestStage: number;
  runsCompleted: number;
  campaignCompleted: boolean;
  prestigeLevel: number;
  upgrades: GarageUpgrades;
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
    totalNearMisses: number;
    totalSmashes: number;
    totalPlaytimeSec: number;
  };
}

export interface GameServices {
  bridge: YTGameBridge<DriftSaveData>;
  audio: ProceduralAudioEngine;
  i18n: I18nManager;
  initPromise: Promise<{ save: DriftSaveData; locale: string }>;
}

export interface StageDef {
  stage: number;
  nameKey: string;
  targetDistanceM: number;
  baseSpeed: number;
  spawnIntervalSec: number;
  hasOil: boolean;
  hasCrosswind: boolean;
  hasConvoy: boolean;
}

export interface UpgradeDef {
  id: GarageUpgradeKey;
  nameKey: string;
  descKey: string;
  maxLevel: number;
  costs: number[];
}

export type GameMode =
  | 'title'
  | 'playing'
  | 'garage'
  | 'revive_offer'
  | 'summary'
  | 'cup_complete';
