import type { I18nManager } from './yt/I18n';
import type { ProceduralAudioEngine } from './yt/AudioEngine';
import type { BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

export type Polarity = 'cyan' | 'amber';
export type RingIndex = 0 | 1; // 0 = Inner (Cyan Diamond), 1 = Outer (Amber Hexagon)

export type UpgradeId =
  | 'magnet_radius'
  | 'shockwave_force'
  | 'prism_yield'
  | 'shield_core'
  | 'starting_phase';

export interface UpgradeLevels {
  magnetRadius: number;
  shockwaveForce: number;
  prismYield: number;
  shieldCore: number;
  startingPhase: number;
}

export type UpgradeSaveKey = keyof UpgradeLevels;

export interface DailyStreakData {
  count: number;
  lastClaimDayUtc: string;
}

export interface AccessibilitySettings {
  reducedMotion: boolean;
  highContrastLines: boolean;
}

export interface LifetimeStats {
  totalPlaytimeSec: number;
  totalShatters: number;
  bestCombo: number;
  highestEvoTier: number;
}

export interface PrismSaveData extends BaseSaveData {
  version: number;
  bestScore: number;
  prismDust: number;
  lifetimeDust: number;
  runsCompleted: number;
  highestSector: number;
  campaignCompleted: boolean;
  prestigeLevel: number;
  upgrades: UpgradeLevels;
  unlockedMilestones: string[];
  dailyStreak: DailyStreakData;
  settings: AccessibilitySettings;
  stats: LifetimeStats;
}

export interface UpgradeDefinition {
  readonly id: UpgradeId;
  readonly saveKey: UpgradeSaveKey;
  readonly nameKey: string;
  readonly descKey: string;
  readonly maxLevel: number;
  readonly costCurve: readonly number[];
  readonly accentHex: number;
}

export interface EvolutionTierDef {
  readonly tier: 1 | 2 | 3 | 4 | 5;
  readonly id: string;
  readonly nameKey: string;
  readonly evoXpRequired: number | null;
  readonly satelliteCount: number;
  readonly shockwaveRadiusMult: number;
  readonly magnetRadiusMult: number;
  readonly scoreMultiplierBonus: number;
  readonly durationSec?: number;
}

export type EnemyType =
  | 'void_crystal_slow'
  | 'void_drifter'
  | 'polarized_node_cyan'
  | 'polarized_node_amber'
  | 'polarized_barrier'
  | 'void_splitter'
  | 'radial_sweep_laser'
  | 'harmonic_gate_arch'
  | 'gravity_well'
  | 'counter_orbit_hunter'
  | 'eclipse_pulse_ring'
  | 'solar_anchor_node'
  | 'boss_refracted_monolith'
  | 'boss_obsidian_eclipse';

export interface BossSpec {
  readonly bossId: 'refracted_monolith' | 'obsidian_eclipse';
  readonly phases: number;
  readonly armorLocksPerPhase: number;
  readonly hitsPerLock: number;
  readonly defeatDustBonus: number;
  readonly defeatScoreBonus: number;
}

export interface SectorDefinition {
  readonly sector: number;
  readonly nameKey: string;
  readonly durationSec: number;
  readonly isBossSector: boolean;
  readonly newMechanicId: string;
  readonly backdropTintHex: number;
  readonly enemyPool: readonly EnemyType[];
  readonly spawnIntervalMs: number;
  readonly angularSpeedBonusRad: number;
  readonly hazardSpeedMult: number;
  readonly clearDustBonus: number;
  readonly clearScoreBonus: number;
  readonly bossSpec?: BossSpec;
}

export type RewardPlacementId =
  | 'revive_phase_shield_v1'
  | 'double_prism_dust_v1'
  | 'overdrive_start_boost_v1';

export type GameModeState =
  | 'title'
  | 'playing'
  | 'revive_offer'
  | 'summary'
  | 'forge'
  | 'campaign_complete';

export interface RunTelemetryState {
  active: boolean;
  runStartMs: number;
  elapsedSec: number;
  score: number;
  rawDust: number;
  finalDustAwarded: number;
  motesCollected: number;
  supernovaCollected: number;
  shatters: number;
  grazes: number;
  polarityAbsorbs: number;
  comboCount: number;
  comboTimerSec: number;
  bestCombo: number;
  evoXp: number;
  permanentTier: 1 | 2 | 3 | 4;
  activeTier: 1 | 2 | 3 | 4 | 5;
  overdriveMeter: number;
  overdriveActiveSec: number;
  solarAnchorBuffSec: number;
  overdriveBoostScoreSec: number;
  sector: number;
  sectorElapsedSec: number;
  shields: number;
  maxShields: number;
  shieldRechargeTimerSec: number;
  reviveUsed: boolean;
  doubleDustClaimed: boolean;
  overdriveStartBoostUsed: boolean;
  firstRunTier2BonusGranted: boolean;
  hitStopMs: number;
  invulnMs: number;
  prestigeRun: boolean;
  newBestAchieved: boolean;
  firstRunStreakBonusDust: number;
}

export interface GameServices {
  bridge: YTGameBridge<PrismSaveData>;
  audio: ProceduralAudioEngine;
  i18n: I18nManager;
  initPromise: Promise<{ save: PrismSaveData; locale: string }>;
}
