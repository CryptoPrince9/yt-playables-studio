import type {
  EvolutionTierDef,
  PrismSaveData,
  RewardPlacementId,
  SectorDefinition,
  UpgradeDefinition,
  UpgradeId,
} from '../types';

export const GAME_SLUG = 'prism-orbit';

export const REWARD_IDS: Record<'REVIVE' | 'DOUBLE_DUST' | 'OVERDRIVE_START', RewardPlacementId> = {
  REVIVE: 'revive_phase_shield_v1',
  DOUBLE_DUST: 'double_prism_dust_v1',
  OVERDRIVE_START: 'overdrive_start_boost_v1',
};

export const MONETIZATION_CONFIG = {
  interstitialCooldownMs: 90_000,
  skipFirstRun: true,
  minRunDurationSec: 30,
  postRewardedGraceMs: 45_000,
  doubleDustMinRaw: 40,
} as const;

export const ARENA_CONSTANTS = {
  safeTopInsetPx: 56,
  safeBottomInsetPx: 24,
  safeSideInsetPx: 16,
  outerRingRadiusRatio: 0.36,
  innerToOuterRatio: 0.56,
  coreRadiusRatio: 0.0684,
  spawnPerimeterRadiusRatio: 0.54,
  despawnPerimeterRadiusRatio: 0.66,
  referenceOuterRadiusPx: 220,
} as const;

export const KINEMATICS = {
  outerRingBaseAngularSpeedRadPerSec: 1.65,
  innerRingBaseAngularSpeedRadPerSec: 2.15,
  sectorAngularSpeedStepRadPerSec: 0.045,
  maxBaseAngularSpeedRadPerSec: 2.75,
  prestigeAngularSpeedBonusPerAscension: 0.08,
  phaseDriftMaxDeltaRadPerSec: 1.15,
  phaseDriftAcceleration: 8.5,
  phaseDriftDamping: 7.0,
  ringSnapDurationMs: 115,
  ringSnapCooldownMs: 120,
  ringSnapInputBufferMs: 90,
  snapStretchRadial: 1.24,
  snapStretchTangential: 0.82,
} as const;

export const PULSE_MATH = {
  shockwaveDurationMs: 280,
  shockwaveBaseRadiusRatio: 0.26,
  shockwaveArcSpreadRad: (95 * Math.PI) / 180,
  shockwaveBaseDamage: 1.0,
  shockwaveBaseKnockbackPxAtRef: 84,
  shockwaveHitStopMs: 35,
  magnetDurationMs: 320,
  passivePickupRadiusRatio: 0.075,
  magnetBaseRadiusRatio: 0.24,
  magnetSurgeMultiplier: 2.4,
  bezierPullSpeedStartPxPerSec: 540,
  bezierPullSpeedAccelPxPerSec2: 1450,
} as const;

export const COLLISION_MATH = {
  facetVisualRadiusRatio: 0.052,
  hurtboxScaleOfVisual: 0.72,
  grazeHaloRatio: 0.11,
  grazeHaloMinPx: 20,
  grazeHaloMaxPx: 32,
  grazePerHazardCooldownMs: 420,
  hazardTelegraphMinMs: 850,
  hazardTelegraphMaxMs: 1200,
  shieldBreakPurgeRadiusRatio: 0.55,
  lethalSlowMoDurationMs: 350,
  lethalSlowMoTimeScale: 0.22,
} as const;

export const CHORD_MATH = {
  minEvolutionTier: 2,
  internalCooldownMs: 320,
  baseDurationMs: 450,
  tierDurationBonusMs: [0, 0, 70, 150, 230] as const,
  baseBeamWidthPxAtRef: 14,
  solarAnchorBeamWidthPxAtRef: 24,
  damagePerSweep: 2.5,
  bossLockDamage: 1.0,
  hitStopMultiKillMs: 48,
} as const;

export const SCORING = {
  comboDecayBaseSec: 3.8,
  comboDecayMinSec: 2.9,
  maxComboMultiplier: 16,
  overdriveMax: 100,
  overdriveDurationSec: 10.0,
  overdriveExitInvulnMs: 1500,
  comboGains: {
    lightMote: 1,
    supernovaMote: 2,
    grazeSnap: 2,
    polarityAbsorb: 2,
    voidShatter: 1,
    bossLockBreak: 6,
  },
  overdriveGains: {
    lightMote: 2.0,
    supernovaMote: 6.5,
    grazeSnap: 9.0,
    polarityAbsorb: 11.0,
    harmonicGatePass: 16.0,
    solarAnchor: 35.0,
    voidShatter: 4.0,
  },
  baseScore: {
    lightMote: 10,
    supernovaMote: 45,
    grazeSnap: 35,
    polarityAbsorb: 40,
    voidDrifterShatter: 60,
    voidSplitterShatter: 110,
    counterHunterShatter: 160,
    harmonicGatePass: 150,
    bossLockBreak: 600,
    bossDefeat: 2500,
  },
  evoXp: {
    lightMote: 8,
    supernovaMote: 22,
    voidCrystalShatter: 20,
    voidSplitterShatter: 30,
    counterHunterShatter: 40,
    polarityAbsorb: 14,
    grazeSnap: 12,
    harmonicGatePass: 28,
  },
  dust: {
    motesPerDust: 4,
    supernovaMoteDust: 3,
    voidDrifterDust: 3,
    voidSplitterDust: 5,
    counterHunterDust: 7,
    bossLockBreakDust: 40,
    firstRunTier2Bonus: 15,
  },
} as const;

export const EVOLUTION_TIERS: readonly EvolutionTierDef[] = [
  {
    tier: 1,
    id: 'prism_shard',
    nameKey: 'tier1',
    evoXpRequired: 0,
    satelliteCount: 1,
    shockwaveRadiusMult: 1.0,
    magnetRadiusMult: 1.0,
    scoreMultiplierBonus: 0.0,
  },
  {
    tier: 2,
    id: 'twin_refraction',
    nameKey: 'tier2',
    evoXpRequired: 75,
    satelliteCount: 2,
    shockwaveRadiusMult: 1.12,
    magnetRadiusMult: 1.1,
    scoreMultiplierBonus: 0.15,
  },
  {
    tier: 3,
    id: 'tri_orbit_delta',
    nameKey: 'tier3',
    evoXpRequired: 320,
    satelliteCount: 3,
    shockwaveRadiusMult: 1.24,
    magnetRadiusMult: 1.22,
    scoreMultiplierBonus: 0.35,
  },
  {
    tier: 4,
    id: 'hex_lattice',
    nameKey: 'tier4',
    evoXpRequired: 780,
    satelliteCount: 6,
    shockwaveRadiusMult: 1.38,
    magnetRadiusMult: 1.35,
    scoreMultiplierBonus: 0.65,
  },
  {
    tier: 5,
    id: 'hyper_prism_crown',
    nameKey: 'tier5',
    evoXpRequired: null,
    satelliteCount: 8,
    shockwaveRadiusMult: 1.75,
    magnetRadiusMult: 1.85,
    scoreMultiplierBonus: 1.5,
    durationSec: 10.0,
  },
];

export const UPGRADE_DEFS: readonly UpgradeDefinition[] = [
  {
    id: 'magnet_radius',
    saveKey: 'magnetRadius',
    nameKey: 'upg_magnet_name',
    descKey: 'upg_magnet_desc',
    maxLevel: 8,
    costCurve: [40, 85, 150, 240, 360, 520, 720, 980],
    accentHex: 0x2cf6ff,
  },
  {
    id: 'shockwave_force',
    saveKey: 'shockwaveForce',
    nameKey: 'upg_shock_name',
    descKey: 'upg_shock_desc',
    maxLevel: 8,
    costCurve: [45, 95, 170, 270, 410, 590, 820, 1100],
    accentHex: 0xffb830,
  },
  {
    id: 'prism_yield',
    saveKey: 'prismYield',
    nameKey: 'upg_yield_name',
    descKey: 'upg_yield_desc',
    maxLevel: 8,
    costCurve: [45, 100, 185, 300, 460, 660, 920, 1250],
    accentHex: 0xfff6d6,
  },
  {
    id: 'shield_core',
    saveKey: 'shieldCore',
    nameKey: 'upg_shield_name',
    descKey: 'upg_shield_desc',
    maxLevel: 6,
    costCurve: [60, 140, 260, 440, 680, 1000],
    accentHex: 0x7df9ff,
  },
  {
    id: 'starting_phase',
    saveKey: 'startingPhase',
    nameKey: 'upg_phase_name',
    descKey: 'upg_phase_desc',
    maxLevel: 5,
    costCurve: [110, 240, 450, 760, 1200],
    accentHex: 0xffd166,
  },
];

export const SECTORS: readonly SectorDefinition[] = [
  {
    sector: 1,
    nameKey: 'sec_1',
    durationSec: 24,
    isBossSector: false,
    newMechanicId: 'dual_ring_slingshot',
    backdropTintHex: 0x070914,
    enemyPool: ['void_crystal_slow', 'void_drifter'],
    spawnIntervalMs: 1450,
    angularSpeedBonusRad: 0.0,
    hazardSpeedMult: 1.0,
    clearDustBonus: 28,
    clearScoreBonus: 400,
  },
  {
    sector: 2,
    nameKey: 'sec_2',
    durationSec: 26,
    isBossSector: false,
    newMechanicId: 'spectral_polarity_chords',
    backdropTintHex: 0x080c1c,
    enemyPool: ['void_drifter', 'polarized_node_cyan', 'polarized_node_amber', 'polarized_barrier'],
    spawnIntervalMs: 1320,
    angularSpeedBonusRad: 0.045,
    hazardSpeedMult: 1.06,
    clearDustBonus: 36,
    clearScoreBonus: 800,
  },
  {
    sector: 3,
    nameKey: 'sec_3',
    durationSec: 28,
    isBossSector: false,
    newMechanicId: 'void_splitters',
    backdropTintHex: 0x0b0e22,
    enemyPool: ['void_drifter', 'polarized_barrier', 'void_splitter'],
    spawnIntervalMs: 1220,
    angularSpeedBonusRad: 0.09,
    hazardSpeedMult: 1.12,
    clearDustBonus: 44,
    clearScoreBonus: 1200,
  },
  {
    sector: 4,
    nameKey: 'sec_4',
    durationSec: 30,
    isBossSector: false,
    newMechanicId: 'radial_sweep_lasers',
    backdropTintHex: 0x0e1028,
    enemyPool: ['void_drifter', 'void_splitter', 'radial_sweep_laser'],
    spawnIntervalMs: 1150,
    angularSpeedBonusRad: 0.135,
    hazardSpeedMult: 1.18,
    clearDustBonus: 52,
    clearScoreBonus: 1600,
  },
  {
    sector: 5,
    nameKey: 'sec_5',
    durationSec: 30,
    isBossSector: false,
    newMechanicId: 'harmonic_gate_arches',
    backdropTintHex: 0x12122e,
    enemyPool: ['polarized_barrier', 'void_splitter', 'radial_sweep_laser', 'harmonic_gate_arch'],
    spawnIntervalMs: 1080,
    angularSpeedBonusRad: 0.18,
    hazardSpeedMult: 1.24,
    clearDustBonus: 60,
    clearScoreBonus: 2000,
  },
  {
    sector: 6,
    nameKey: 'sec_6',
    durationSec: 40,
    isBossSector: true,
    newMechanicId: 'boss_refracted_monolith',
    backdropTintHex: 0x171133,
    enemyPool: ['boss_refracted_monolith', 'polarized_node_cyan', 'polarized_node_amber'],
    spawnIntervalMs: 1020,
    angularSpeedBonusRad: 0.225,
    hazardSpeedMult: 1.28,
    clearDustBonus: 68,
    clearScoreBonus: 2400,
    bossSpec: {
      bossId: 'refracted_monolith',
      phases: 1,
      armorLocksPerPhase: 3,
      hitsPerLock: 3,
      defeatDustBonus: 120,
      defeatScoreBonus: 2500,
    },
  },
  {
    sector: 7,
    nameKey: 'sec_7',
    durationSec: 32,
    isBossSector: false,
    newMechanicId: 'orbital_gravity_wells',
    backdropTintHex: 0x111636,
    enemyPool: ['void_splitter', 'polarized_barrier', 'gravity_well', 'harmonic_gate_arch'],
    spawnIntervalMs: 980,
    angularSpeedBonusRad: 0.27,
    hazardSpeedMult: 1.34,
    clearDustBonus: 76,
    clearScoreBonus: 2800,
  },
  {
    sector: 8,
    nameKey: 'sec_8',
    durationSec: 32,
    isBossSector: false,
    newMechanicId: 'counter_orbit_hunters',
    backdropTintHex: 0x0e1a38,
    enemyPool: ['void_splitter', 'gravity_well', 'counter_orbit_hunter', 'radial_sweep_laser'],
    spawnIntervalMs: 930,
    angularSpeedBonusRad: 0.315,
    hazardSpeedMult: 1.4,
    clearDustBonus: 84,
    clearScoreBonus: 3200,
  },
  {
    sector: 9,
    nameKey: 'sec_9',
    durationSec: 34,
    isBossSector: false,
    newMechanicId: 'eclipse_pulse_rings',
    backdropTintHex: 0x181236,
    enemyPool: ['counter_orbit_hunter', 'polarized_barrier', 'eclipse_pulse_ring', 'harmonic_gate_arch'],
    spawnIntervalMs: 890,
    angularSpeedBonusRad: 0.36,
    hazardSpeedMult: 1.46,
    clearDustBonus: 92,
    clearScoreBonus: 3600,
  },
  {
    sector: 10,
    nameKey: 'sec_10',
    durationSec: 34,
    isBossSector: false,
    newMechanicId: 'solar_anchor_nodes',
    backdropTintHex: 0x1c1430,
    enemyPool: ['void_splitter', 'counter_orbit_hunter', 'eclipse_pulse_ring', 'solar_anchor_node'],
    spawnIntervalMs: 850,
    angularSpeedBonusRad: 0.405,
    hazardSpeedMult: 1.52,
    clearDustBonus: 100,
    clearScoreBonus: 4000,
  },
  {
    sector: 11,
    nameKey: 'sec_11',
    durationSec: 36,
    isBossSector: false,
    newMechanicId: 'hybrid_eclipse_formations',
    backdropTintHex: 0x1e102c,
    enemyPool: [
      'void_splitter',
      'radial_sweep_laser',
      'gravity_well',
      'counter_orbit_hunter',
      'eclipse_pulse_ring',
      'solar_anchor_node',
    ],
    spawnIntervalMs: 810,
    angularSpeedBonusRad: 0.45,
    hazardSpeedMult: 1.58,
    clearDustBonus: 108,
    clearScoreBonus: 4400,
  },
  {
    sector: 12,
    nameKey: 'sec_12',
    durationSec: 48,
    isBossSector: true,
    newMechanicId: 'boss_obsidian_eclipse',
    backdropTintHex: 0x200e2e,
    enemyPool: ['boss_obsidian_eclipse', 'counter_orbit_hunter', 'solar_anchor_node', 'eclipse_pulse_ring'],
    spawnIntervalMs: 780,
    angularSpeedBonusRad: 0.495,
    hazardSpeedMult: 1.64,
    clearDustBonus: 116,
    clearScoreBonus: 4800,
    bossSpec: {
      bossId: 'obsidian_eclipse',
      phases: 3,
      armorLocksPerPhase: 2,
      hitsPerLock: 3,
      defeatDustBonus: 260,
      defeatScoreBonus: 5000,
    },
  },
];

export function getSectorConfig(sectorNumber: number, prestigeLevel: number): SectorDefinition {
  if (sectorNumber <= 12) {
    const base = SECTORS[Math.max(0, Math.min(11, sectorNumber - 1))];
    if (prestigeLevel <= 0) return base;
    const speedMult = base.hazardSpeedMult + 0.12 * prestigeLevel;
    const spawnMs = Math.max(520, Math.round(base.spawnIntervalMs * Math.pow(0.93, prestigeLevel)));
    return {
      ...base,
      hazardSpeedMult: speedMult,
      spawnIntervalMs: spawnMs,
      angularSpeedBonusRad: base.angularSpeedBonusRad + KINEMATICS.prestigeAngularSpeedBonusPerAscension * prestigeLevel,
    };
  }

  // Endless Prestige Sector 13+: cycles remix waves of Sectors 4-11 with Prestige Boss every 6 sectors
  const endlessDepth = sectorNumber - 12;
  const isPrestigeBoss = sectorNumber % 6 === 0;
  const templateIndex = isPrestigeBoss ? 11 : 3 + ((endlessDepth - 1) % 8);
  const template = SECTORS[templateIndex];
  const ascensionScale = Math.max(1, prestigeLevel) + Math.floor((sectorNumber - 13) / 6);

  return {
    ...template,
    sector: sectorNumber,
    nameKey: isPrestigeBoss ? 'sec_12' : 'sec_endless',
    isBossSector: isPrestigeBoss,
    durationSec: isPrestigeBoss ? 48 : 34,
    spawnIntervalMs: Math.max(520, Math.round(780 * Math.pow(0.93, ascensionScale))),
    angularSpeedBonusRad: Math.min(
      1.1,
      0.5 + 0.04 * endlessDepth + KINEMATICS.prestigeAngularSpeedBonusPerAscension * prestigeLevel
    ),
    hazardSpeedMult: 1.64 + 0.08 * endlessDepth + 0.12 * prestigeLevel,
    clearDustBonus: 20 + 8 * sectorNumber,
    clearScoreBonus: 400 * sectorNumber,
    bossSpec: isPrestigeBoss
      ? {
          bossId: 'obsidian_eclipse',
          phases: 3,
          armorLocksPerPhase: 2,
          hitsPerLock: 3 + Math.min(2, Math.floor(ascensionScale / 2)),
          defeatDustBonus: 260 + 40 * ascensionScale,
          defeatScoreBonus: 5000 + 1000 * ascensionScale,
        }
      : undefined,
  };
}

export function getUpgradeDef(id: UpgradeId): UpgradeDefinition {
  const found = UPGRADE_DEFS.find((u) => u.id === id);
  return found ?? UPGRADE_DEFS[0];
}

export function getUpgradeCost(def: UpgradeDefinition, currentLevel: number): number | null {
  if (currentLevel >= def.maxLevel) return null;
  return def.costCurve[currentLevel] ?? null;
}

export function getMagnetMetrics(level: number): {
  baseMagnetRadiusRatio: number;
  activeSurgeRadiusRatio: number;
  pullSpeedMult: number;
} {
  const baseMagnetRadiusRatio = PULSE_MATH.magnetBaseRadiusRatio * (1 + 0.14 * level);
  return {
    baseMagnetRadiusRatio,
    activeSurgeRadiusRatio: baseMagnetRadiusRatio * PULSE_MATH.magnetSurgeMultiplier,
    pullSpeedMult: 1 + 0.08 * level,
  };
}

export function getShockwaveMetrics(level: number): {
  radiusRatio: number;
  damage: number;
  knockbackPxAtRef: number;
} {
  return {
    radiusRatio: PULSE_MATH.shockwaveBaseRadiusRatio * (1 + 0.12 * level),
    damage: PULSE_MATH.shockwaveBaseDamage + 0.25 * level,
    knockbackPxAtRef: PULSE_MATH.shockwaveBaseKnockbackPxAtRef * (1 + 0.15 * level),
  };
}

export function getPrismYieldMetrics(level: number): {
  dustMultiplier: number;
  overdriveGainMult: number;
} {
  return {
    dustMultiplier: 1 + 0.18 * level,
    overdriveGainMult: 1 + 0.05 * level,
  };
}

const MAX_SHIELD_CHARGES = [1, 1, 2, 2, 3, 3, 4] as const;
const SHIELD_AUTO_RECHARGE_SEC = [0, 45, 42, 36, 33, 29, 26] as const;

export function getShieldCoreMetrics(level: number): {
  maxShieldCharges: number;
  autoRechargeSec: number;
  invulnMs: number;
} {
  const idx = Math.max(0, Math.min(MAX_SHIELD_CHARGES.length - 1, level));
  return {
    maxShieldCharges: MAX_SHIELD_CHARGES[idx],
    autoRechargeSec: SHIELD_AUTO_RECHARGE_SEC[idx],
    invulnMs: 1100 + 100 * idx,
  };
}

const STARTING_PHASE_TABLE: readonly {
  startTier: 1 | 2 | 3;
  startEvoXp: number;
  startOverdrive: number;
}[] = [
  { startTier: 1, startEvoXp: 0, startOverdrive: 0 },
  { startTier: 1, startEvoXp: 30, startOverdrive: 10 },
  { startTier: 2, startEvoXp: 75, startOverdrive: 15 },
  { startTier: 2, startEvoXp: 195, startOverdrive: 20 },
  { startTier: 3, startEvoXp: 320, startOverdrive: 25 },
  { startTier: 3, startEvoXp: 550, startOverdrive: 35 },
];

export function getStartingPhaseMetrics(level: number): {
  startTier: 1 | 2 | 3;
  startEvoXp: number;
  startOverdrive: number;
} {
  const idx = Math.max(0, Math.min(STARTING_PHASE_TABLE.length - 1, level));
  return STARTING_PHASE_TABLE[idx];
}

export const DAILY_STREAK_REWARDS = [60, 90, 125, 165, 210, 275, 360] as const;

export function getTodayUtcString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function evaluateDailyStreakBonus(save: PrismSaveData): {
  granted: boolean;
  day: number;
  rewardDust: number;
} {
  const today = getTodayUtcString();
  if (save.dailyStreak.lastClaimDayUtc === today) {
    return { granted: false, day: save.dailyStreak.count, rewardDust: 0 };
  }

  let nextCount = 1;
  if (save.dailyStreak.lastClaimDayUtc.length === 10) {
    const prevMs = Date.parse(`${save.dailyStreak.lastClaimDayUtc}T00:00:00Z`);
    const todayMs = Date.parse(`${today}T00:00:00Z`);
    const diffDays = Math.round((todayMs - prevMs) / 86_400_000);
    if (diffDays === 1) {
      nextCount = save.dailyStreak.count >= 7 ? 1 : save.dailyStreak.count + 1;
    } else if (diffDays <= 0) {
      return { granted: false, day: save.dailyStreak.count, rewardDust: 0 };
    }
  }

  const rewardDust = DAILY_STREAK_REWARDS[Math.max(0, Math.min(6, nextCount - 1))];
  save.dailyStreak.count = nextCount;
  save.dailyStreak.lastClaimDayUtc = today;
  save.prismDust += rewardDust;
  save.lifetimeDust += rewardDust;

  return { granted: true, day: nextCount, rewardDust };
}

export function getCheapestAffordableDelta(save: PrismSaveData): {
  canAffordAny: boolean;
  cheapestDelta: number | null;
} {
  let cheapestCost: number | null = null;
  for (const def of UPGRADE_DEFS) {
    const lvl = save.upgrades[def.saveKey];
    const cost = getUpgradeCost(def, lvl);
    if (cost !== null) {
      if (save.prismDust >= cost) {
        return { canAffordAny: true, cheapestDelta: 0 };
      }
      if (cheapestCost === null || cost < cheapestCost) {
        cheapestCost = cost;
      }
    }
  }
  if (cheapestCost === null) {
    return { canAffordAny: false, cheapestDelta: null };
  }
  return { canAffordAny: false, cheapestDelta: Math.max(1, cheapestCost - save.prismDust) };
}

export const DEFAULT_PRISM_SAVE: PrismSaveData = {
  version: 1,
  bestScore: 0,
  prismDust: 0,
  lifetimeDust: 0,
  runsCompleted: 0,
  highestSector: 1,
  campaignCompleted: false,
  prestigeLevel: 0,
  upgrades: {
    magnetRadius: 0,
    shockwaveForce: 0,
    prismYield: 0,
    shieldCore: 0,
    startingPhase: 0,
  },
  unlockedMilestones: [],
  dailyStreak: {
    count: 0,
    lastClaimDayUtc: '',
  },
  settings: {
    reducedMotion: false,
    highContrastLines: false,
  },
  stats: {
    totalPlaytimeSec: 0,
    totalShatters: 0,
    bestCombo: 0,
    highestEvoTier: 1,
  },
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

export function migratePrismSave(raw: Partial<PrismSaveData>): PrismSaveData {
  const base = structuredClone(DEFAULT_PRISM_SAVE);
  if (!raw || typeof raw !== 'object') return base;

  const rawUpgrades = (raw.upgrades ?? {}) as Partial<PrismSaveData['upgrades']>;
  const rawStreak = (raw.dailyStreak ?? {}) as Partial<PrismSaveData['dailyStreak']>;
  const rawSettings = (raw.settings ?? {}) as Partial<PrismSaveData['settings']>;
  const rawStats = (raw.stats ?? {}) as Partial<PrismSaveData['stats']>;

  const milestones: string[] = [];
  if (Array.isArray(raw.unlockedMilestones)) {
    const seen = new Set<string>();
    for (const item of raw.unlockedMilestones) {
      if (typeof item === 'string' && item.length > 0 && item.length <= 24 && !seen.has(item)) {
        seen.add(item);
        milestones.push(item);
        if (milestones.length >= 32) break;
      }
    }
  }

  const lastClaim =
    typeof rawStreak.lastClaimDayUtc === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawStreak.lastClaimDayUtc)
      ? rawStreak.lastClaimDayUtc
      : '';

  return {
    version: 1,
    bestScore: clampInt(raw.bestScore, 0, Number.MAX_SAFE_INTEGER, 0),
    prismDust: clampInt(raw.prismDust, 0, 999_999_999, 0),
    lifetimeDust: clampInt(raw.lifetimeDust, 0, 999_999_999, 0),
    runsCompleted: clampInt(raw.runsCompleted, 0, 999_999, 0),
    highestSector: clampInt(raw.highestSector, 1, 999, 1),
    campaignCompleted: Boolean(raw.campaignCompleted),
    prestigeLevel: clampInt(raw.prestigeLevel, 0, 99, 0),
    upgrades: {
      magnetRadius: clampInt(rawUpgrades.magnetRadius, 0, 8, 0),
      shockwaveForce: clampInt(rawUpgrades.shockwaveForce, 0, 8, 0),
      prismYield: clampInt(rawUpgrades.prismYield, 0, 8, 0),
      shieldCore: clampInt(rawUpgrades.shieldCore, 0, 6, 0),
      startingPhase: clampInt(rawUpgrades.startingPhase, 0, 5, 0),
    },
    unlockedMilestones: milestones,
    dailyStreak: {
      count: clampInt(rawStreak.count, 0, 7, 0),
      lastClaimDayUtc: lastClaim,
    },
    settings: {
      reducedMotion: Boolean(rawSettings.reducedMotion),
      highContrastLines: Boolean(rawSettings.highContrastLines),
    },
    stats: {
      totalPlaytimeSec: clampInt(rawStats.totalPlaytimeSec, 0, 999_999_999, 0),
      totalShatters: clampInt(rawStats.totalShatters, 0, 999_999_999, 0),
      bestCombo: clampInt(rawStats.bestCombo, 0, 999_999, 0),
      highestEvoTier: clampInt(rawStats.highestEvoTier, 1, 5, 1),
    },
  };
}
