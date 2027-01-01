import type { DriftSaveData, StageDef, UpgradeDef } from '../types';

export const GAME_SLUG = 'drift-canyon';

export const REWARD_IDS = {
  pitRepair: 'revive_pit_repair_v1',
  doubleCoins: 'double_race_coins_v1',
  nitroLaunch: 'nitro_launch_v1',
} as const;

export const MONETIZATION_CONFIG = {
  interstitialCooldownMs: 90_000,
  postRewardedGraceMs: 45_000,
  skipFirstRun: true,
  minRunDurationSec: 25,
} as const;

export const STAGES: readonly StageDef[] = [
  { stage: 1, nameKey: 'st_1', targetDistanceM: 450, baseSpeed: 370, spawnIntervalSec: 0.92, hasOil: false, hasCrosswind: false, hasConvoy: false },
  { stage: 2, nameKey: 'st_2', targetDistanceM: 1000, baseSpeed: 415, spawnIntervalSec: 0.84, hasOil: false, hasCrosswind: false, hasConvoy: false },
  { stage: 3, nameKey: 'st_3', targetDistanceM: 1650, baseSpeed: 460, spawnIntervalSec: 0.78, hasOil: true, hasCrosswind: false, hasConvoy: false },
  { stage: 4, nameKey: 'st_4', targetDistanceM: 2400, baseSpeed: 505, spawnIntervalSec: 0.72, hasOil: true, hasCrosswind: false, hasConvoy: false },
  { stage: 5, nameKey: 'st_5', targetDistanceM: 3250, baseSpeed: 550, spawnIntervalSec: 0.67, hasOil: true, hasCrosswind: false, hasConvoy: true },
  { stage: 6, nameKey: 'st_6', targetDistanceM: 4200, baseSpeed: 590, spawnIntervalSec: 0.63, hasOil: true, hasCrosswind: true, hasConvoy: true },
  { stage: 7, nameKey: 'st_7', targetDistanceM: 5250, baseSpeed: 630, spawnIntervalSec: 0.59, hasOil: true, hasCrosswind: true, hasConvoy: true },
  { stage: 8, nameKey: 'st_8', targetDistanceM: 6400, baseSpeed: 670, spawnIntervalSec: 0.55, hasOil: true, hasCrosswind: true, hasConvoy: true },
  { stage: 9, nameKey: 'st_9', targetDistanceM: 7700, baseSpeed: 710, spawnIntervalSec: 0.51, hasOil: true, hasCrosswind: true, hasConvoy: true },
  { stage: 10, nameKey: 'st_10', targetDistanceM: 9200, baseSpeed: 750, spawnIntervalSec: 0.47, hasOil: true, hasCrosswind: true, hasConvoy: true },
];

export const CHASSIS_KEYS = [
  'chassis_1',
  'chassis_2',
  'chassis_3',
  'chassis_4',
  'chassis_5',
] as const;

export const GARAGE_UPGRADES: readonly UpgradeDef[] = [
  { id: 'engineSpeed', nameKey: 'upg_engine', descKey: 'upg_engine_desc', maxLevel: 8, costs: [35, 75, 140, 240, 390, 620, 950, 1400] },
  { id: 'driftCharge', nameKey: 'upg_drift', descKey: 'upg_drift_desc', maxLevel: 6, costs: [40, 85, 160, 280, 460, 740] },
  { id: 'nitroSurge', nameKey: 'upg_nitro', descKey: 'upg_nitro_desc', maxLevel: 6, costs: [45, 95, 180, 320, 520, 850] },
  { id: 'bumperArmor', nameKey: 'upg_armor', descKey: 'upg_armor_desc', maxLevel: 5, costs: [55, 120, 240, 450, 820] },
  { id: 'coinMagnet', nameKey: 'upg_magnet', descKey: 'upg_magnet_desc', maxLevel: 6, costs: [35, 80, 150, 260, 430, 700] },
];

export const DEFAULT_DRIFT_SAVE: DriftSaveData = {
  version: 1,
  bestScore: 0,
  coins: 0,
  bestDistanceM: 0,
  highestStage: 1,
  runsCompleted: 0,
  campaignCompleted: false,
  prestigeLevel: 0,
  upgrades: {
    engineSpeed: 0,
    driftCharge: 0,
    nitroSurge: 0,
    bumperArmor: 0,
    coinMagnet: 0,
  },
  dailyStreak: {
    count: 0,
    lastClaimDayUtc: '',
    day1Awarded: false,
  },
  settings: {
    reducedMotion: false,
    highContrast: false,
  },
  stats: {
    totalNearMisses: 0,
    totalSmashes: 0,
    totalPlaytimeSec: 0,
  },
};

export function migrateDriftSave(raw: Partial<DriftSaveData>): DriftSaveData {
  const base = structuredClone(DEFAULT_DRIFT_SAVE);
  const merged: DriftSaveData = {
    ...base,
    ...raw,
    version: 1,
    upgrades: { ...base.upgrades, ...(raw.upgrades ?? {}) },
    dailyStreak: { ...base.dailyStreak, ...(raw.dailyStreak ?? {}) },
    settings: { ...base.settings, ...(raw.settings ?? {}) },
    stats: { ...base.stats, ...(raw.stats ?? {}) },
  };
  merged.bestScore = Math.max(0, Math.floor(merged.bestScore || 0));
  merged.coins = Math.max(0, Math.floor(merged.coins || 0));
  merged.bestDistanceM = Math.max(0, Math.floor(merged.bestDistanceM || 0));
  merged.highestStage = Math.max(1, Math.floor(merged.highestStage || 1));
  merged.runsCompleted = Math.max(0, Math.floor(merged.runsCompleted || 0));
  merged.prestigeLevel = Math.max(0, Math.floor(merged.prestigeLevel || 0));
  return merged;
}

export function getUtcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getChassisTier(save: DriftSaveData): number {
  const totalUpgrades =
    save.upgrades.engineSpeed +
    save.upgrades.driftCharge +
    save.upgrades.nitroSurge +
    save.upgrades.bumperArmor +
    save.upgrades.coinMagnet;
  if (totalUpgrades >= 18) return 5;
  if (totalUpgrades >= 12) return 4;
  if (totalUpgrades >= 7) return 3;
  if (totalUpgrades >= 3) return 2;
  return 1;
}

export function getStageForDistance(distanceM: number, prestigeLevel: number): StageDef {
  for (const st of STAGES) {
    if (distanceM < st.targetDistanceM) return st;
  }
  const extraStage = 10 + Math.floor((distanceM - STAGES[9].targetDistanceM) / 1600) + 1;
  return {
    stage: extraStage,
    nameKey: 'st_endless',
    targetDistanceM: STAGES[9].targetDistanceM + (extraStage - 10) * 1600,
    baseSpeed: Math.min(980, 770 + (extraStage - 10) * 25 + prestigeLevel * 18),
    spawnIntervalSec: Math.max(0.36, 0.45 - (extraStage - 10) * 0.015),
    hasOil: true,
    hasCrosswind: true,
    hasConvoy: true,
  };
}

export function getCheapestUpgradeCost(save: DriftSaveData): number | null {
  let cheapest: number | null = null;
  for (const u of GARAGE_UPGRADES) {
    const lvl = save.upgrades[u.id] ?? 0;
    if (lvl >= u.maxLevel) continue;
    const c = u.costs[lvl];
    if (cheapest === null || c < cheapest) cheapest = c;
  }
  return cheapest;
}
