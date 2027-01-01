import type { BloomSaveData, BotanicalTierDef, ConservatoryOrder, UpgradeDef, WingDef } from '../types';

export const GAME_SLUG = 'bloom-spire';

export const REWARD_IDS = {
  doubleShipment: 'double_shipment_tokens_v1',
  sunburstRush: 'sunburst_rush_boost_v1',
  mysteryCrate: 'mystery_bloom_crate_v1',
  gardenTidy: 'garden_tidy_boost_v1',
} as const;

export const MONETIZATION_CONFIG = {
  interstitialCooldownMs: 105_000,
  postRewardedGraceMs: 45_000,
  skipFirstShipment: true,
  rushDurationSec: 60,
} as const;

// 19-tile radius-2 axial hexagonal honeycomb (q, r)
export const HEX_COORDS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1],
  [2, 0], [2, -1], [2, -2], [1, -2], [0, -2], [-1, -1],
  [-2, 0], [-2, 1], [-2, 2], [-1, 2], [0, 2], [1, 1],
];

export const HEX_NEIGHBORS: ReadonlyArray<readonly number[]> = HEX_COORDS.map(([q, r]) => {
  const dirs = [
    [1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1],
  ];
  const out: number[] = [];
  for (const [dq, dr] of dirs) {
    const idx = HEX_COORDS.findIndex(([nq, nr]) => nq === q + dq && nr === r + dr);
    if (idx >= 0) out.push(idx);
  }
  return out;
});

export const BOTANICAL_TIERS: readonly BotanicalTierDef[] = [
  { tier: 1, id: 'dewdrop', key: 'tier_1', nectarValue: 4, harvestCycleSec: 13, scoreValue: 10, color: 0x32c5c9, colorHex: '#32C5C9' },
  { tier: 2, id: 'twin_sprout', key: 'tier_2', nectarValue: 10, harvestCycleSec: 11.5, scoreValue: 30, color: 0x2d9e64, colorHex: '#2D9E64' },
  { tier: 3, id: 'clover_cup', key: 'tier_3', nectarValue: 24, harvestCycleSec: 10.5, scoreValue: 75, color: 0x52b788, colorHex: '#52B788' },
  { tier: 4, id: 'marigold_bud', key: 'tier_4', nectarValue: 55, harvestCycleSec: 9.5, scoreValue: 180, color: 0xf4a226, colorHex: '#F4A226' },
  { tier: 5, id: 'terracotta_fern', key: 'tier_5', nectarValue: 120, harvestCycleSec: 8.8, scoreValue: 420, color: 0x268b59, colorHex: '#268B59' },
  { tier: 6, id: 'lantern_lotus', key: 'tier_6', nectarValue: 260, harvestCycleSec: 8.2, scoreValue: 950, color: 0xe85d75, colorHex: '#E85D75' },
  { tier: 7, id: 'sunburst_bonsai', key: 'tier_7', nectarValue: 560, harvestCycleSec: 7.6, scoreValue: 2100, color: 0xd97736, colorHex: '#D97736' },
  { tier: 8, id: 'amber_orchid', key: 'tier_8', nectarValue: 1200, harvestCycleSec: 7.0, scoreValue: 4600, color: 0xb54896, colorHex: '#B54896' },
  { tier: 9, id: 'crystal_grove', key: 'tier_9', nectarValue: 2600, harvestCycleSec: 6.5, scoreValue: 10000, color: 0x24a8c4, colorHex: '#24A8C4' },
  { tier: 10, id: 'solar_world_tree', key: 'tier_10', nectarValue: 6000, harvestCycleSec: 5.8, scoreValue: 25000, color: 0xf6b926, colorHex: '#F6B926' },
];

export const WINGS: readonly WingDef[] = [
  { wing: 1, nameKey: 'wing_1', radianceRequired: 120, orderTierRange: [2, 3], tokenBonus: 40 },
  { wing: 2, nameKey: 'wing_2', radianceRequired: 380, orderTierRange: [3, 5], tokenBonus: 85 },
  { wing: 3, nameKey: 'wing_3', radianceRequired: 920, orderTierRange: [4, 6], tokenBonus: 150 },
  { wing: 4, nameKey: 'wing_4', radianceRequired: 2100, orderTierRange: [5, 7], tokenBonus: 260 },
  { wing: 5, nameKey: 'wing_5', radianceRequired: 4600, orderTierRange: [6, 8], tokenBonus: 420 },
  { wing: 6, nameKey: 'wing_6', radianceRequired: 9500, orderTierRange: [7, 10], tokenBonus: 750 },
];

export const UPGRADE_DEFS: readonly UpgradeDef[] = [
  { id: 'sprinklerSpeed', nameKey: 'upg_sprinkler', descKey: 'upg_sprinkler_desc', maxLevel: 8, costs: [35, 75, 140, 240, 400, 640, 980, 1450] },
  { id: 'sunbeamBrilliance', nameKey: 'upg_sunbeam', descKey: 'upg_sunbeam_desc', maxLevel: 6, costs: [45, 95, 180, 320, 540, 880] },
  { id: 'pollenRipple', nameKey: 'upg_pollen', descKey: 'upg_pollen_desc', maxLevel: 6, costs: [50, 110, 210, 360, 600, 960] },
  { id: 'nectarHarvest', nameKey: 'upg_nectar', descKey: 'upg_nectar_desc', maxLevel: 8, costs: [40, 85, 160, 280, 460, 740, 1120, 1650] },
  { id: 'seedlingTier', nameKey: 'upg_seedling', descKey: 'upg_seedling_desc', maxLevel: 4, costs: [90, 220, 480, 950] },
];

export function createStarterBoard(): number[] {
  const board = new Array<number>(19).fill(0);
  // Instant <3s FTUE: two Dewdrops on center (0) and adjacent (1) poised for Solar Bloom!
  board[0] = 1;
  board[1] = 1;
  board[4] = 1;
  return board;
}

export const DEFAULT_BLOOM_SAVE: BloomSaveData = {
  version: 1,
  bestScore: 0,
  sunTokens: 0,
  nectar: 0,
  spireRadiance: 0,
  currentWing: 1,
  campaignCompleted: false,
  prestigeLevel: 0,
  shipmentsCompleted: 0,
  highestTierUnlocked: 1,
  board: createStarterBoard(),
  upgrades: {
    sprinklerSpeed: 0,
    sunbeamBrilliance: 0,
    pollenRipple: 0,
    nectarHarvest: 0,
    seedlingTier: 0,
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
    totalMerges: 0,
    totalSolarBlooms: 0,
    totalPlaytimeSec: 0,
    bankedPlaytimeSec: 0,
  },
};

export function migrateBloomSave(raw: Partial<BloomSaveData>): BloomSaveData {
  const base = structuredClone(DEFAULT_BLOOM_SAVE);
  const merged: BloomSaveData = {
    ...base,
    ...raw,
    version: 1,
    upgrades: { ...base.upgrades, ...(raw.upgrades ?? {}) },
    dailyStreak: { ...base.dailyStreak, ...(raw.dailyStreak ?? {}) },
    settings: { ...base.settings, ...(raw.settings ?? {}) },
    stats: { ...base.stats, ...(raw.stats ?? {}) },
  };
  if (!Array.isArray(merged.board) || merged.board.length !== 19) {
    merged.board = createStarterBoard();
  } else {
    merged.board = merged.board.map((v) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(10, Math.floor(v))) : 0
    );
  }
  merged.currentWing = Math.max(1, Math.min(6, Math.floor(merged.currentWing || 1)));
  merged.highestTierUnlocked = Math.max(1, Math.min(10, Math.floor(merged.highestTierUnlocked || 1)));
  merged.bestScore = Math.max(0, Math.floor(merged.bestScore || 0));
  merged.sunTokens = Math.max(0, Math.floor(merged.sunTokens || 0));
  merged.nectar = Math.max(0, Math.floor(merged.nectar || 0));
  merged.spireRadiance = Math.max(0, Math.floor(merged.spireRadiance || 0));
  merged.prestigeLevel = Math.max(0, Math.floor(merged.prestigeLevel || 0));
  merged.shipmentsCompleted = Math.max(0, Math.floor(merged.shipmentsCompleted || 0));
  return merged;
}

export function getUtcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getTierDef(tier: number): BotanicalTierDef {
  return BOTANICAL_TIERS[Math.max(0, Math.min(BOTANICAL_TIERS.length - 1, tier - 1))];
}

export function getWingDef(wing: number): WingDef {
  return WINGS[Math.max(0, Math.min(WINGS.length - 1, wing - 1))];
}

export function getPrestigeMultiplier(prestigeLevel: number): number {
  return 1 + Math.max(0, prestigeLevel) * 0.35;
}

export function getWingTargetRadiance(wing: number, prestigeLevel: number): number {
  const base = getWingDef(wing).radianceRequired;
  return Math.round(base * (1 + prestigeLevel * 0.45));
}

export function getCheapestAffordableUpgrade(save: BloomSaveData): number | null {
  let cheapest: number | null = null;
  for (const def of UPGRADE_DEFS) {
    const lvl = save.upgrades[def.id] ?? 0;
    if (lvl >= def.maxLevel) continue;
    const cost = def.costs[lvl];
    if (cheapest === null || cost < cheapest) cheapest = cost;
  }
  return cheapest;
}

export function generateOrder(
  id: number,
  wing: number,
  highestTier: number,
  shipmentsCompleted: number,
  nectarUpgradeLvl: number,
  prestigeLevel: number
): ConservatoryOrder {
  // First order is ALWAYS a single Tier-2 Twin Sprout so FTUE finishes in <10 seconds!
  if (shipmentsCompleted === 0 && id === 1) {
    return { id, requiredTiers: [2], tokenReward: 25, radianceReward: 40 };
  }
  const wingDef = getWingDef(wing);
  const [minT, maxT] = wingDef.orderTierRange;
  const cap = Math.min(maxT, Math.max(minT, highestTier + 1), 10);
  const t1 = Math.max(2, Math.min(cap, minT + (id % Math.max(1, cap - minT + 1))));
  const twoItem = wing >= 3 && id % 2 === 0;
  const req = twoItem ? [t1, Math.max(2, t1 - 1)] : [t1];

  const baseSum = req.reduce((s, t) => s + Math.round(12 * Math.pow(1.68, t - 1)), 0);
  const mult = (1 + nectarUpgradeLvl * 0.22) * getPrestigeMultiplier(prestigeLevel);
  return {
    id,
    requiredTiers: req,
    tokenReward: Math.max(15, Math.round(baseSum * 0.85 * mult)),
    radianceReward: Math.max(25, Math.round(baseSum * 1.15 * mult)),
  };
}
