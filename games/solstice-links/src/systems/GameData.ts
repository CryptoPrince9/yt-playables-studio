import type { ClubUpgradeId, HoleDef, LinksSaveData } from '../types';

export const GAME_SLUG = 'solstice-links';

export const MONETIZATION_CONFIG = {
  interstitialCooldownMs: 90_000,
  skipFirstRunInterstitial: true,
  rewardIds: {
    mulliganUndo: 'links_mulligan_undo',
    purse2x: 'links_purse_2x',
    proBagBonus: 'links_pro_bag_bonus',
  },
  proBagCoins: 85,
};

export const DEFAULT_LINKS_SAVE: LinksSaveData = {
  version: 1,
  bestScore: 0,
  sunCoins: 0,
  highestHole: 1,
  endlessUnlocked: false,
  prestigeLevel: 0,
  runsCompleted: 0,
  holesInOne: 0,
  dailyStreak: 0,
  lastClaimDay: '',
  upgrades: {
    power_driver: 0,
    aim_sight: 0,
    cup_magnet: 0,
    sand_wedge: 0,
    coin_purse: 0,
  },
  settings: {
    reducedMotion: false,
    highContrast: false,
  },
};

export function migrateLinksSave(raw: Partial<LinksSaveData>): LinksSaveData {
  const base = structuredClone(DEFAULT_LINKS_SAVE);
  const upgrades = { ...base.upgrades, ...(raw.upgrades ?? {}) };
  for (const k of Object.keys(upgrades) as ClubUpgradeId[]) {
    upgrades[k] = Math.max(0, Math.min(8, Math.floor(Number(upgrades[k]) || 0)));
  }
  return {
    version: 1,
    bestScore: Math.max(0, Math.floor(Number(raw.bestScore) || 0)),
    sunCoins: Math.max(0, Math.floor(Number(raw.sunCoins) || 0)),
    highestHole: Math.max(1, Math.min(18, Math.floor(Number(raw.highestHole) || 1))),
    endlessUnlocked: Boolean(raw.endlessUnlocked),
    prestigeLevel: Math.max(0, Math.floor(Number(raw.prestigeLevel) || 0)),
    runsCompleted: Math.max(0, Math.floor(Number(raw.runsCompleted) || 0)),
    holesInOne: Math.max(0, Math.floor(Number(raw.holesInOne) || 0)),
    dailyStreak: Math.max(0, Math.min(7, Math.floor(Number(raw.dailyStreak) || 0))),
    lastClaimDay: typeof raw.lastClaimDay === 'string' ? raw.lastClaimDay : '',
    upgrades,
    settings: {
      reducedMotion: Boolean(raw.settings?.reducedMotion),
      highContrast: Boolean(raw.settings?.highContrast),
    },
  };
}

export interface ClubUpgradeDef {
  id: ClubUpgradeId;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  perLevelLabel: string;
}

export const CLUB_UPGRADES: ClubUpgradeDef[] = [
  { id: 'power_driver', maxLevel: 8, baseCost: 30, costStep: 28, perLevelLabel: '+6% Power' },
  { id: 'aim_sight', maxLevel: 8, baseCost: 35, costStep: 30, perLevelLabel: '+15% Arc' },
  { id: 'cup_magnet', maxLevel: 8, baseCost: 40, costStep: 32, perLevelLabel: '+10% Pull' },
  { id: 'sand_wedge', maxLevel: 8, baseCost: 35, costStep: 28, perLevelLabel: '-10% Drag' },
  { id: 'coin_purse', maxLevel: 8, baseCost: 45, costStep: 35, perLevelLabel: '+15% Coins' },
];

export function getClubUpgradeCost(def: ClubUpgradeDef, lvl: number): number {
  return def.baseCost + lvl * def.costStep;
}

export function getUtcDayKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

export function getDailyCoins(nextStreak: number): number {
  const table = [35, 50, 70, 90, 115, 145, 200];
  return table[Math.max(0, Math.min(table.length - 1, nextStreak - 1))];
}

/**
 * 18 Handcrafted Sky-Island Mini-Golf Courses in normalized [0..1] x [0..1] coordinates.
 * Cleanly navigable with zero impossible geometry across both portrait and desktop!
 */
export const HOLES: HoleDef[] = [
  // 1: Sunlit Straightaway
  {
    hole: 1, par: 2, maxStrokes: 5,
    tee: { x: 0.5, y: 0.84 }, cup: { x: 0.5, y: 0.16 },
    walls: [],
    coins: [{ x: 0.5, y: 0.62 }, { x: 0.5, y: 0.44 }, { x: 0.5, y: 0.30 }],
    coinReward: 28,
  },
  // 2: Ivory Center Pillar (Bank Left or Right)
  {
    hole: 2, par: 2, maxStrokes: 5,
    tee: { x: 0.5, y: 0.85 }, cup: { x: 0.5, y: 0.15 },
    walls: [{ x: 0.32, y: 0.45, w: 0.36, h: 0.08 }],
    coins: [{ x: 0.20, y: 0.49 }, { x: 0.80, y: 0.49 }, { x: 0.5, y: 0.30 }],
    coinReward: 32,
  },
  // 3: Dogleg Terrace
  {
    hole: 3, par: 3, maxStrokes: 6,
    tee: { x: 0.22, y: 0.84 }, cup: { x: 0.78, y: 0.16 },
    walls: [
      { x: 0.0, y: 0.52, w: 0.58, h: 0.07 },
      { x: 0.42, y: 0.28, w: 0.58, h: 0.07 },
    ],
    coins: [{ x: 0.74, y: 0.66 }, { x: 0.28, y: 0.41 }, { x: 0.74, y: 0.21 }],
    coinReward: 36,
  },
  // 4: Golden Bumper Diamond
  {
    hole: 4, par: 2, maxStrokes: 5,
    tee: { x: 0.5, y: 0.86 }, cup: { x: 0.5, y: 0.14 },
    walls: [],
    bumpers: [
      { x: 0.5, y: 0.50, r: 0.065 },
      { x: 0.26, y: 0.36, r: 0.055 },
      { x: 0.74, y: 0.36, r: 0.055 },
    ],
    coins: [{ x: 0.32, y: 0.56 }, { x: 0.68, y: 0.56 }, { x: 0.5, y: 0.28 }],
    coinReward: 40,
  },
  // 5: Oasis Sand Bunkers
  {
    hole: 5, par: 3, maxStrokes: 6,
    tee: { x: 0.20, y: 0.84 }, cup: { x: 0.80, y: 0.16 },
    walls: [{ x: 0.44, y: 0.36, w: 0.08, h: 0.34 }],
    sand: [
      { x: 0.10, y: 0.34, w: 0.28, h: 0.22 },
      { x: 0.58, y: 0.54, w: 0.30, h: 0.20 },
    ],
    coins: [{ x: 0.52, y: 0.76 }, { x: 0.68, y: 0.42 }, { x: 0.72, y: 0.24 }],
    coinReward: 44,
  },
  // 6: Pinball Corridor
  {
    hole: 6, par: 3, maxStrokes: 6,
    tee: { x: 0.5, y: 0.87 }, cup: { x: 0.5, y: 0.13 },
    walls: [
      { x: 0.0, y: 0.64, w: 0.30, h: 0.06 },
      { x: 0.70, y: 0.64, w: 0.30, h: 0.06 },
      { x: 0.0, y: 0.32, w: 0.30, h: 0.06 },
      { x: 0.70, y: 0.32, w: 0.30, h: 0.06 },
    ],
    bumpers: [
      { x: 0.36, y: 0.48, r: 0.055 },
      { x: 0.64, y: 0.48, r: 0.055 },
    ],
    coins: [{ x: 0.5, y: 0.64 }, { x: 0.5, y: 0.48 }, { x: 0.5, y: 0.32 }],
    coinReward: 48,
  },
  // 7: Azure Tradewinds
  {
    hole: 7, par: 3, maxStrokes: 6,
    tee: { x: 0.22, y: 0.85 }, cup: { x: 0.78, y: 0.16 },
    walls: [{ x: 0.38, y: 0.56, w: 0.62, h: 0.07 }],
    wind: [{ x: 0.10, y: 0.18, w: 0.78, h: 0.26, fx: 1, fy: 0 }],
    coins: [{ x: 0.22, y: 0.42 }, { x: 0.50, y: 0.30 }, { x: 0.74, y: 0.28 }],
    coinReward: 52,
  },
  // 8: Moving Marble Gate
  {
    hole: 8, par: 2, maxStrokes: 5,
    tee: { x: 0.5, y: 0.86 }, cup: { x: 0.5, y: 0.14 },
    walls: [
      { x: 0.0, y: 0.47, w: 0.20, h: 0.07 },
      { x: 0.80, y: 0.47, w: 0.20, h: 0.07 },
    ],
    movingWalls: [
      { cx: 0.5, cy: 0.50, w: 0.28, h: 0.06, axis: 'x', amp: 0.22, speed: 1.8, phase: 0 },
    ],
    coins: [{ x: 0.5, y: 0.66 }, { x: 0.34, y: 0.30 }, { x: 0.66, y: 0.30 }],
    coinReward: 56,
  },
  // 9: Twin Tailwinds
  {
    hole: 9, par: 3, maxStrokes: 6,
    tee: { x: 0.80, y: 0.85 }, cup: { x: 0.20, y: 0.15 },
    walls: [
      { x: 0.36, y: 0.60, w: 0.64, h: 0.07 },
      { x: 0.0, y: 0.32, w: 0.64, h: 0.07 },
    ],
    wind: [
      { x: 0.12, y: 0.68, w: 0.56, h: 0.18, fx: -1, fy: 0 },
      { x: 0.26, y: 0.40, w: 0.58, h: 0.16, fx: 1, fy: 0 },
    ],
    coins: [{ x: 0.20, y: 0.72 }, { x: 0.78, y: 0.48 }, { x: 0.50, y: 0.18 }],
    coinReward: 60,
  },
  // 10: First Solstice Warp Portal!
  {
    hole: 10, par: 2, maxStrokes: 5,
    tee: { x: 0.24, y: 0.82 }, cup: { x: 0.76, y: 0.18 },
    walls: [{ x: 0.0, y: 0.47, w: 1.0, h: 0.07 }],
    portals: [{ ax: 0.74, ay: 0.76, bx: 0.24, by: 0.22 }],
    coins: [{ x: 0.52, y: 0.78 }, { x: 0.50, y: 0.20 }, { x: 0.64, y: 0.19 }],
    coinReward: 65,
  },
  // 11: Portal & Bumper Vault
  {
    hole: 11, par: 3, maxStrokes: 6,
    tee: { x: 0.5, y: 0.86 }, cup: { x: 0.5, y: 0.14 },
    walls: [{ x: 0.0, y: 0.48, w: 1.0, h: 0.07 }],
    portals: [{ ax: 0.22, ay: 0.68, bx: 0.78, by: 0.30 }],
    bumpers: [
      { x: 0.50, y: 0.70, r: 0.06 },
      { x: 0.52, y: 0.28, r: 0.06 },
    ],
    coins: [{ x: 0.34, y: 0.76 }, { x: 0.68, y: 0.22 }, { x: 0.38, y: 0.18 }],
    coinReward: 70,
  },
  // 12: Double Gate Gauntlet
  {
    hole: 12, par: 3, maxStrokes: 6,
    tee: { x: 0.5, y: 0.88 }, cup: { x: 0.5, y: 0.12 },
    walls: [],
    movingWalls: [
      { cx: 0.5, cy: 0.64, w: 0.34, h: 0.06, axis: 'x', amp: 0.26, speed: 2.1, phase: 0 },
      { cx: 0.5, cy: 0.36, w: 0.34, h: 0.06, axis: 'x', amp: 0.26, speed: 2.1, phase: Math.PI },
    ],
    sand: [{ x: 0.34, y: 0.45, w: 0.32, h: 0.10 }],
    coins: [{ x: 0.24, y: 0.50 }, { x: 0.76, y: 0.50 }, { x: 0.5, y: 0.24 }],
    coinReward: 76,
  },
  // 13: Vertical Uplift Canyon
  {
    hole: 13, par: 3, maxStrokes: 6,
    tee: { x: 0.20, y: 0.84 }, cup: { x: 0.80, y: 0.84 },
    walls: [{ x: 0.46, y: 0.32, w: 0.08, h: 0.68 }],
    wind: [
      { x: 0.10, y: 0.34, w: 0.28, h: 0.38, fx: 0, fy: -1 },
      { x: 0.62, y: 0.34, w: 0.28, h: 0.38, fx: 0, fy: 1 },
    ],
    bumpers: [{ x: 0.50, y: 0.16, r: 0.06 }],
    coins: [{ x: 0.24, y: 0.22 }, { x: 0.76, y: 0.22 }, { x: 0.76, y: 0.62 }],
    coinReward: 82,
  },
  // 14: Solstice Crossroad Portals
  {
    hole: 14, par: 3, maxStrokes: 6,
    tee: { x: 0.20, y: 0.84 }, cup: { x: 0.82, y: 0.82 },
    walls: [
      { x: 0.46, y: 0.0, w: 0.08, h: 1.0 },
      { x: 0.0, y: 0.46, w: 1.0, h: 0.08 },
    ],
    portals: [
      { ax: 0.22, ay: 0.64, bx: 0.76, by: 0.22 },
      { ax: 0.76, ay: 0.34, bx: 0.24, by: 0.22 },
    ],
    bumpers: [{ x: 0.78, y: 0.66, r: 0.055 }],
    coins: [{ x: 0.24, y: 0.72 }, { x: 0.76, y: 0.28 }, { x: 0.66, y: 0.74 }],
    coinReward: 88,
  },
  // 15: Marble Spiral
  {
    hole: 15, par: 4, maxStrokes: 7,
    tee: { x: 0.16, y: 0.86 }, cup: { x: 0.50, y: 0.48 },
    walls: [
      { x: 0.28, y: 0.68, w: 0.56, h: 0.06 },
      { x: 0.78, y: 0.24, w: 0.06, h: 0.50 },
      { x: 0.22, y: 0.24, w: 0.62, h: 0.06 },
      { x: 0.22, y: 0.24, w: 0.06, h: 0.34 },
    ],
    sand: [{ x: 0.58, y: 0.76, w: 0.30, h: 0.16 }],
    coins: [{ x: 0.88, y: 0.50 }, { x: 0.52, y: 0.14 }, { x: 0.36, y: 0.48 }],
    coinReward: 94,
  },
  // 16: Crown Bumper Arena
  {
    hole: 16, par: 3, maxStrokes: 6,
    tee: { x: 0.5, y: 0.88 }, cup: { x: 0.5, y: 0.14 },
    walls: [],
    bumpers: [
      { x: 0.50, y: 0.52, r: 0.07 },
      { x: 0.24, y: 0.62, r: 0.055 },
      { x: 0.76, y: 0.62, r: 0.055 },
      { x: 0.28, y: 0.32, r: 0.055 },
      { x: 0.72, y: 0.32, r: 0.055 },
    ],
    movingWalls: [
      { cx: 0.5, cy: 0.24, w: 0.28, h: 0.05, axis: 'x', amp: 0.26, speed: 2.3, phase: 0.6 },
    ],
    coins: [{ x: 0.5, y: 0.68 }, { x: 0.22, y: 0.46 }, { x: 0.78, y: 0.46 }],
    coinReward: 100,
  },
  // 17: Sky-Bridge Wind & Portal
  {
    hole: 17, par: 3, maxStrokes: 6,
    tee: { x: 0.82, y: 0.84 }, cup: { x: 0.18, y: 0.16 },
    walls: [{ x: 0.0, y: 0.48, w: 1.0, h: 0.07 }],
    portals: [{ ax: 0.20, ay: 0.74, bx: 0.80, by: 0.26 }],
    wind: [
      { x: 0.32, y: 0.62, w: 0.42, h: 0.24, fx: -1, fy: 0 },
      { x: 0.28, y: 0.14, w: 0.40, h: 0.22, fx: -1, fy: 0 },
    ],
    sand: [{ x: 0.42, y: 0.32, w: 0.22, h: 0.12 }],
    coins: [{ x: 0.52, y: 0.74 }, { x: 0.52, y: 0.22 }, { x: 0.30, y: 0.18 }],
    coinReward: 110,
  },
  // 18: Grand Solstice Summit
  {
    hole: 18, par: 4, maxStrokes: 7,
    tee: { x: 0.5, y: 0.88 }, cup: { x: 0.5, y: 0.12 },
    walls: [
      { x: 0.0, y: 0.64, w: 0.34, h: 0.06 },
      { x: 0.66, y: 0.64, w: 0.34, h: 0.06 },
      { x: 0.32, y: 0.36, w: 0.36, h: 0.06 },
    ],
    movingWalls: [
      { cx: 0.5, cy: 0.50, w: 0.26, h: 0.055, axis: 'x', amp: 0.28, speed: 2.4, phase: 0 },
    ],
    bumpers: [
      { x: 0.20, y: 0.36, r: 0.055 },
      { x: 0.80, y: 0.36, r: 0.055 },
    ],
    wind: [{ x: 0.32, y: 0.18, w: 0.36, h: 0.14, fx: 0, fy: -0.9 }],
    coins: [{ x: 0.5, y: 0.64 }, { x: 0.20, y: 0.22 }, { x: 0.80, y: 0.22 }],
    coinReward: 145,
  },
];

// Make Hole 14 fully traversable into bottom-right quadrant via portal #2 -> bottom-right!
HOLES[13].portals = [
  { ax: 0.22, ay: 0.64, bx: 0.76, by: 0.22 },
  { ax: 0.76, ay: 0.34, bx: 0.64, by: 0.64 },
];

export function getHoleDef(holeNum: number): HoleDef {
  const idx = ((Math.max(1, holeNum) - 1) % HOLES.length);
  const base = HOLES[idx];
  if (holeNum <= HOLES.length) return base;
  return {
    ...base,
    hole: holeNum,
    coinReward: Math.round(base.coinReward * 1.35),
  };
}
