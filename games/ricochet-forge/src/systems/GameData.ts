import type { ForgeSaveData, ForgeUpgradeId, RelicId } from '../types';

export const GAME_SLUG = 'ricochet-forge';
export const GRID_COLS = 7;
export const GRID_ROWS = 9; // Row 8 is the breach danger line

export const MONETIZATION_CONFIG = {
  interstitialCooldownMs: 90_000,
  skipFirstRunInterstitial: true,
  rewardIds: {
    anvilRevive: 'forge_anvil_revive',
    ingots2x: 'forge_ingots_2x',
    ingotCrate: 'forge_ingot_crate',
  },
  crateIngots: 95,
};

export const DEFAULT_FORGE_SAVE: ForgeSaveData = {
  version: 1,
  bestScore: 0,
  ingots: 0,
  highestFloor: 1,
  endlessUnlocked: false,
  prestigeLevel: 0,
  runsCompleted: 0,
  totalBricksBroken: 0,
  dailyStreak: 0,
  lastClaimDay: '',
  upgrades: {
    starting_orbs: 0,
    orb_power: 0,
    crit_anvil: 0,
    furnace_heat: 0,
    ingot_yield: 0,
  },
  settings: {
    reducedMotion: false,
    highContrast: false,
  },
};

export function migrateForgeSave(raw: Partial<ForgeSaveData>): ForgeSaveData {
  const base = structuredClone(DEFAULT_FORGE_SAVE);
  const upgrades = { ...base.upgrades, ...(raw.upgrades ?? {}) };
  for (const k of Object.keys(upgrades) as ForgeUpgradeId[]) {
    upgrades[k] = Math.max(0, Math.min(8, Math.floor(Number(upgrades[k]) || 0)));
  }
  return {
    version: 1,
    bestScore: Math.max(0, Math.floor(Number(raw.bestScore) || 0)),
    ingots: Math.max(0, Math.floor(Number(raw.ingots) || 0)),
    highestFloor: Math.max(1, Math.min(12, Math.floor(Number(raw.highestFloor) || 1))),
    endlessUnlocked: Boolean(raw.endlessUnlocked),
    prestigeLevel: Math.max(0, Math.floor(Number(raw.prestigeLevel) || 0)),
    runsCompleted: Math.max(0, Math.floor(Number(raw.runsCompleted) || 0)),
    totalBricksBroken: Math.max(0, Math.floor(Number(raw.totalBricksBroken) || 0)),
    dailyStreak: Math.max(0, Math.min(7, Math.floor(Number(raw.dailyStreak) || 0))),
    lastClaimDay: typeof raw.lastClaimDay === 'string' ? raw.lastClaimDay : '',
    upgrades,
    settings: {
      reducedMotion: Boolean(raw.settings?.reducedMotion),
      highContrast: Boolean(raw.settings?.highContrast),
    },
  };
}

export interface ForgeUpgradeDef {
  id: ForgeUpgradeId;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  perLevelLabel: string;
}

export const FORGE_UPGRADES: ForgeUpgradeDef[] = [
  { id: 'starting_orbs', maxLevel: 8, baseCost: 35, costStep: 30, perLevelLabel: '+1 Orb' },
  { id: 'orb_power', maxLevel: 8, baseCost: 45, costStep: 35, perLevelLabel: '+14% DMG' },
  { id: 'crit_anvil', maxLevel: 8, baseCost: 40, costStep: 35, perLevelLabel: '+5% Crit' },
  { id: 'furnace_heat', maxLevel: 8, baseCost: 40, costStep: 32, perLevelLabel: '+15% Heat' },
  { id: 'ingot_yield', maxLevel: 8, baseCost: 45, costStep: 38, perLevelLabel: '+15% Ingots' },
];

export function getUpgradeCost(def: ForgeUpgradeDef, lvl: number): number {
  return def.baseCost + lvl * def.costStep;
}

export const RELIC_POOL: Array<{ id: RelicId; color: number; icon: string }> = [
  { id: 'split_spark', color: 0xc86bff, icon: '✦' },
  { id: 'chain_arc', color: 0x4ce8ff, icon: '⚡' },
  { id: 'molten_core', color: 0xff7a30, icon: '🔥' },
  { id: 'twin_foundry', color: 0xffe066, icon: '◎' },
  { id: 'furnace_surge', color: 0x62f5bc, icon: '▲' },
];

export function getFloorTargetWaves(floor: number): number {
  if (floor > 12) return 999; // Endless Furnace
  return 6 + Math.min(6, Math.floor((floor - 1) * 0.55));
}

export function getFloorIngotReward(floor: number, prestigeLevel: number): number {
  const hasBoss = floor % 4 === 0;
  return 38 + floor * 12 + (hasBoss ? 35 : 0) + prestigeLevel * 18;
}

export function getUtcDayKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

export function getDailyIngots(nextStreak: number): number {
  const table = [40, 55, 75, 95, 120, 155, 220];
  return table[Math.max(0, Math.min(table.length - 1, nextStreak - 1))];
}
