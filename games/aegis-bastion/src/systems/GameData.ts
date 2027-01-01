import type {
  ArmoryUpgradeId,
  BastionSaveData,
  ChapterDef,
  EnemyKind,
  TurretKind,
  TurretSpec,
} from '../types';

export const GAME_SLUG = 'aegis-bastion';

export const MONETIZATION_CONFIG = {
  interstitialCooldownMs: 90_000,
  skipFirstRunInterstitial: true,
  rewardIds: {
    fortifyRevive: 'bastion_fortify_revive',
    warChest2x: 'bastion_war_chest_2x',
    supplyDrop: 'bastion_supply_drop',
  },
  supplyDropShards: 90,
};

export const DEFAULT_BASTION_SAVE: BastionSaveData = {
  version: 1,
  bestScore: 0,
  crownShards: 0,
  highestChapter: 1,
  endlessUnlocked: false,
  prestigeLevel: 0,
  totalChaptersCleared: 0,
  runsCompleted: 0,
  totalKills: 0,
  dailyStreak: 0,
  lastClaimDay: '',
  armory: {
    foundry_reserves: 0,
    brass_calibration: 0,
    resonance_amp: 0,
    keep_wardens: 0,
    bounty_ledger: 0,
  },
  settings: {
    reducedMotion: false,
    highContrast: false,
  },
};

export function migrateBastionSave(raw: Partial<BastionSaveData>): BastionSaveData {
  const base = structuredClone(DEFAULT_BASTION_SAVE);
  const armory = { ...base.armory, ...(raw.armory ?? {}) };
  for (const k of Object.keys(armory) as ArmoryUpgradeId[]) {
    armory[k] = Math.max(0, Math.min(8, Math.floor(Number(armory[k]) || 0)));
  }
  return {
    version: 1,
    bestScore: Math.max(0, Math.floor(Number(raw.bestScore) || 0)),
    crownShards: Math.max(0, Math.floor(Number(raw.crownShards) || 0)),
    highestChapter: Math.max(1, Math.min(10, Math.floor(Number(raw.highestChapter) || 1))),
    endlessUnlocked: Boolean(raw.endlessUnlocked),
    prestigeLevel: Math.max(0, Math.floor(Number(raw.prestigeLevel) || 0)),
    totalChaptersCleared: Math.max(0, Math.floor(Number(raw.totalChaptersCleared) || 0)),
    runsCompleted: Math.max(0, Math.floor(Number(raw.runsCompleted) || 0)),
    totalKills: Math.max(0, Math.floor(Number(raw.totalKills) || 0)),
    dailyStreak: Math.max(0, Math.min(7, Math.floor(Number(raw.dailyStreak) || 0))),
    lastClaimDay: typeof raw.lastClaimDay === 'string' ? raw.lastClaimDay : '',
    armory,
    settings: {
      reducedMotion: Boolean(raw.settings?.reducedMotion),
      highContrast: Boolean(raw.settings?.highContrast),
    },
  };
}

export const TURRET_ORDER: TurretKind[] = ['ballista', 'frost', 'mortar'];

export const TURRET_SPECS: Record<TurretKind, TurretSpec> = {
  ballista: {
    kind: 'ballista',
    color: 0xf5c542,
    accentColor: 0xfff3c4,
    cost: 40,
    upgradeCosts: [50, 85],
    baseDamage: 16,
    baseRangeNorm: 0.34,
    baseCooldown: 0.44,
    splashNorm: 0,
    slowFactor: 1,
    slowDuration: 0,
  },
  frost: {
    kind: 'frost',
    color: 0x4ce8ff,
    accentColor: 0xdffbff,
    cost: 55,
    upgradeCosts: [65, 105],
    baseDamage: 11,
    baseRangeNorm: 0.29,
    baseCooldown: 0.72,
    splashNorm: 0.11,
    slowFactor: 0.56,
    slowDuration: 2.6,
  },
  mortar: {
    kind: 'mortar',
    color: 0xff6b35,
    accentColor: 0xffd7ba,
    cost: 70,
    upgradeCosts: [80, 125],
    baseDamage: 36,
    baseRangeNorm: 0.37,
    baseCooldown: 1.38,
    splashNorm: 0.15,
    slowFactor: 1,
    slowDuration: 0,
  },
};

export interface ArmoryUpgradeDef {
  id: ArmoryUpgradeId;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  perLevelLabel: string;
}

export const ARMORY_UPGRADES: ArmoryUpgradeDef[] = [
  {
    id: 'foundry_reserves',
    maxLevel: 8,
    baseCost: 35,
    costStep: 30,
    perLevelLabel: '+20g',
  },
  {
    id: 'brass_calibration',
    maxLevel: 8,
    baseCost: 45,
    costStep: 35,
    perLevelLabel: '+12%',
  },
  {
    id: 'resonance_amp',
    maxLevel: 8,
    baseCost: 50,
    costStep: 40,
    perLevelLabel: '+8%',
  },
  {
    id: 'keep_wardens',
    maxLevel: 8,
    baseCost: 40,
    costStep: 35,
    perLevelLabel: '+2 HP',
  },
  {
    id: 'bounty_ledger',
    maxLevel: 8,
    baseCost: 45,
    costStep: 38,
    perLevelLabel: '+14%',
  },
];

export function getArmoryCost(def: ArmoryUpgradeDef, currentLevel: number): number {
  return def.baseCost + currentLevel * def.costStep;
}

export function getUtcDayKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyRewardShards(nextStreak: number): number {
  const table = [40, 55, 75, 95, 120, 150, 210];
  const idx = Math.max(0, Math.min(table.length - 1, nextStreak - 1));
  return table[idx];
}

/**
 * Normalized tactical map layout in [0..1] x [0..1] inside the safe playable arena.
 * Designed as a clean 3-tier S-curve alpine bastion so both portrait (9:16) and
 * landscape (16:9 / 21:9) display every waypoint and socket clearly with zero panning.
 */
export const PATH_WAYPOINTS_PORTRAIT: Array<{ x: number; y: number }> = [
  { x: 0.14, y: 0.06 },
  { x: 0.84, y: 0.14 },
  { x: 0.84, y: 0.34 },
  { x: 0.16, y: 0.42 },
  { x: 0.16, y: 0.64 },
  { x: 0.82, y: 0.72 },
  { x: 0.82, y: 0.88 },
  { x: 0.50, y: 0.92 },
];

export const PATH_WAYPOINTS_LANDSCAPE: Array<{ x: number; y: number }> = [
  { x: 0.05, y: 0.22 },
  { x: 0.26, y: 0.22 },
  { x: 0.26, y: 0.78 },
  { x: 0.52, y: 0.78 },
  { x: 0.52, y: 0.22 },
  { x: 0.78, y: 0.22 },
  { x: 0.78, y: 0.72 },
  { x: 0.93, y: 0.72 },
];

/**
 * 10 Brass Rampart Sockets + tactical adjacency graph for Resonance Conduits!
 * Indices 0..9 stay invariant across orientation changes so placed turrets never lose state on resize!
 */
export const SOCKET_COORDS_PORTRAIT: Array<{ x: number; y: number }> = [
  { x: 0.34, y: 0.21 },
  { x: 0.62, y: 0.23 },
  { x: 0.34, y: 0.31 },
  { x: 0.62, y: 0.45 },
  { x: 0.34, y: 0.51 },
  { x: 0.74, y: 0.56 },
  { x: 0.36, y: 0.77 },
  { x: 0.60, y: 0.79 },
  { x: 0.16, y: 0.80 },
  { x: 0.52, y: 0.56 },
];

export const SOCKET_COORDS_LANDSCAPE: Array<{ x: number; y: number }> = [
  { x: 0.14, y: 0.44 },
  { x: 0.14, y: 0.70 },
  { x: 0.39, y: 0.36 },
  { x: 0.39, y: 0.61 },
  { x: 0.65, y: 0.38 },
  { x: 0.65, y: 0.63 },
  { x: 0.39, y: 0.13 },
  { x: 0.65, y: 0.88 },
  { x: 0.89, y: 0.43 },
  { x: 0.39, y: 0.90 },
];

/** Symmetric adjacency pairs for Resonance Conduits (stable across portrait/landscape!). */
export const SOCKET_EDGES: Array<[number, number]> = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4],
  [2, 3],
  [3, 5],
  [3, 9],
  [4, 9],
  [4, 6],
  [5, 9],
  [5, 7],
  [6, 7],
  [6, 8],
  [7, 9],
  [1, 7],
];

export interface EnemyBaseStats {
  hp: number;
  speedNorm: number;
  bounty: number;
  scoreValue: number;
  keepDamage: number;
  radiusScale: number;
  color: number;
  trimColor: number;
}

export const ENEMY_STATS: Record<EnemyKind, EnemyBaseStats> = {
  scout: {
    hp: 34,
    speedNorm: 0.105,
    bounty: 9,
    scoreValue: 25,
    keepDamage: 1,
    radiusScale: 0.86,
    color: 0xffd15c,
    trimColor: 0x3b2609,
  },
  trooper: {
    hp: 62,
    speedNorm: 0.072,
    bounty: 12,
    scoreValue: 35,
    keepDamage: 1,
    radiusScale: 1.0,
    color: 0xff5a6e,
    trimColor: 0x450d1a,
  },
  golem: {
    hp: 165,
    speedNorm: 0.047,
    bounty: 24,
    scoreValue: 75,
    keepDamage: 2,
    radiusScale: 1.28,
    color: 0xa674ff,
    trimColor: 0x26124c,
  },
  wisp: {
    hp: 86,
    speedNorm: 0.094,
    bounty: 17,
    scoreValue: 55,
    keepDamage: 1,
    radiusScale: 0.96,
    color: 0x3cf0b5,
    trimColor: 0x0a382b,
  },
  boss: {
    hp: 680,
    speedNorm: 0.036,
    bounty: 95,
    scoreValue: 360,
    keepDamage: 4,
    radiusScale: 1.62,
    color: 0xff4238,
    trimColor: 0xffe26a,
  },
};

export function getChapterDef(chapterNum: number, prestigeLevel = 0): ChapterDef {
  const c = Math.max(1, chapterNum);
  const isEndless = c > 10;
  const effectiveIdx = isEndless ? c + prestigeLevel * 3 : c;
  const hasBoss = c % 3 === 0 || c === 10 || (isEndless && c % 2 === 0);
  const waveCount = Math.min(6, 3 + Math.floor((c + 1) / 3));

  const waves: ChapterDef['waves'] = [];
  for (let w = 0; w < waveCount; w++) {
    const waveScale = effectiveIdx + w * 0.65;
    const isFinalWave = w === waveCount - 1;
    const spawns: Array<{ kind: EnemyKind; count: number; interval: number }> = [];

    if (w === 0) {
      spawns.push({ kind: 'trooper', count: 5 + Math.floor(c * 0.8), interval: 0.82 });
      if (c >= 2) {
        spawns.push({ kind: 'scout', count: 3 + Math.floor(c * 0.6), interval: 0.62 });
      }
    } else if (isFinalWave && hasBoss) {
      spawns.push({ kind: 'trooper', count: 4 + Math.floor(c * 0.5), interval: 0.72 });
      spawns.push({ kind: 'golem', count: 2 + Math.floor(c / 3), interval: 1.2 });
      spawns.push({ kind: 'boss', count: c >= 10 ? 2 : 1, interval: 2.8 });
    } else {
      spawns.push({ kind: 'scout', count: 4 + Math.floor(waveScale * 0.6), interval: 0.54 });
      spawns.push({ kind: 'trooper', count: 4 + Math.floor(waveScale * 0.5), interval: 0.72 });
      if (c >= 2) {
        spawns.push({ kind: 'golem', count: 1 + Math.floor(waveScale * 0.35), interval: 1.15 });
      }
      if (c >= 4) {
        spawns.push({ kind: 'wisp', count: 2 + Math.floor(waveScale * 0.35), interval: 0.68 });
      }
    }

    waves.push({
      spawns,
      clearBonusGold: 22 + c * 6 + w * 5,
    });
  }

  return {
    chapter: c,
    nameKey: isEndless ? 'endless_siege' : `chapter_${c}`,
    startGold: 115 + Math.min(80, (c - 1) * 10),
    waves,
    shardReward: 42 + c * 14 + (hasBoss ? 30 : 0) + prestigeLevel * 18,
    hasBoss,
  };
}
