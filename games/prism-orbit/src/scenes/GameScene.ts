import Phaser from 'phaser';
import {
  ARENA_CONSTANTS,
  CHORD_MATH,
  COLLISION_MATH,
  EVOLUTION_TIERS,
  KINEMATICS,
  MONETIZATION_CONFIG,
  PULSE_MATH,
  REWARD_IDS,
  SCORING,
  UPGRADE_DEFS,
  evaluateDailyStreakBonus,
  getCheapestAffordableDelta,
  getMagnetMetrics,
  getPrismYieldMetrics,
  getSectorConfig,
  getShieldCoreMetrics,
  getShockwaveMetrics,
  getStartingPhaseMetrics,
  getUpgradeCost,
} from '../systems/GameData';
import { PALETTE, TEXTURE_KEYS } from '../systems/VisualArt';
import type {
  BossSpec,
  EnemyType,
  GameModeState,
  GameServices,
  Polarity,
  PrismSaveData,
  RingIndex,
  RunTelemetryState,
  SectorDefinition,
  UpgradeDefinition,
} from '../types';
import type { I18nManager } from '../yt/I18n';
import type { ProceduralAudioEngine } from '../yt/AudioEngine';
import type { YTGameBridge } from '../yt/YTGameBridge';

const FONT_FAMILY =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

interface BgStar {
  nx: number;
  ny: number;
  size: number;
  phase: number;
  layer: 0 | 1;
}

interface MoteEntity {
  active: boolean;
  sprite: Phaser.GameObjects.Image;
  angle: number;
  rNorm: number; // Normalized to outerRadius
  radialVelNorm: number;
  angularVel: number;
  supernova: boolean;
  polarity: Polarity;
  pulling: boolean;
  pullSpeedNorm: number;
  age: number;
  maxAge: number;
}

type HazardKind =
  | 'void_drifter'
  | 'void_splitter'
  | 'void_micro'
  | 'polarized_node'
  | 'radial_sweep'
  | 'harmonic_gate'
  | 'gravity_well'
  | 'counter_hunter'
  | 'eclipse_ring'
  | 'solar_anchor';

interface HazardEntity {
  active: boolean;
  kind: HazardKind;
  sprite: Phaser.GameObjects.Image;
  angle: number;
  rNorm: number;
  radialVelNorm: number;
  angularVel: number;
  targetRing: RingIndex;
  polarity: Polarity | 'void';
  hp: number;
  maxHp: number;
  telegraphLeft: number;
  telegraphTotal: number;
  age: number;
  maxAge: number;
  grazeCooldownMs: number;
  triggered: boolean;
  scaleFactor: number;
}

interface BossLockEntity {
  active: boolean;
  sprite: Phaser.GameObjects.Image;
  angle: number;
  rNorm: number;
  polarity: Polarity;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

interface BossState {
  active: boolean;
  spec: BossSpec;
  phase: number;
  totalPhases: number;
  orbitAngle: number;
  attackTimer: number;
  attackIndex: number;
  locks: BossLockEntity[];
}

interface ShockwaveRingFx {
  xNorm: number;
  yNorm: number;
  radiusNorm: number;
  maxRadiusNorm: number;
  color: number;
  age: number;
  duration: number;
  inward: boolean;
}

interface ParticleEntity {
  active: boolean;
  sprite: Phaser.GameObjects.Image;
  xNorm: number;
  yNorm: number;
  vxNorm: number;
  vyNorm: number;
  age: number;
  maxAge: number;
  startScale: number;
}

interface FloatingTextEntity {
  active: boolean;
  text: Phaser.GameObjects.Text;
  xNorm: number;
  yNorm: number;
  vyNorm: number;
  age: number;
  maxAge: number;
}

interface ButtonSpec {
  id: string;
  label: string;
  sublabel?: string;
  bgColor: number;
  borderColor: number;
  textColor: string;
  onClick: () => void;
  disabled?: boolean;
}

export class GameScene extends Phaser.Scene {
  private services!: GameServices;
  private bridge!: YTGameBridge<PrismSaveData>;
  private audio!: ProceduralAudioEngine;
  private i18n!: I18nManager;

  // Responsive arena geometry
  private viewW = 390;
  private viewH = 844;
  private cx = 195;
  private cy = 422;
  private minDim = 358;
  private outerRadius = 130;
  private innerRadius = 73;
  private coreRadius = 24;
  private scaleRatio = 0.6;

  // Visual layers
  private bgGfx!: Phaser.GameObjects.Graphics;
  private arenaGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private coreSprite!: Phaser.GameObjects.Image;
  private shieldRingSprite!: Phaser.GameObjects.Image;
  private satSprites: Phaser.GameObjects.Image[] = [];

  // Pools
  private bgStars: BgStar[] = [];
  private motes: MoteEntity[] = [];
  private hazards: HazardEntity[] = [];
  private particles: ParticleEntity[] = [];
  private floatingTexts: FloatingTextEntity[] = [];
  private shockwaves: ShockwaveRingFx[] = [];
  private boss: BossState | null = null;

  // HUD elements
  private hudContainer!: Phaser.GameObjects.Container;
  private hudSectorText!: Phaser.GameObjects.Text;
  private hudScoreText!: Phaser.GameObjects.Text;
  private hudComboText!: Phaser.GameObjects.Text;
  private hudTierText!: Phaser.GameObjects.Text;
  private hudDustText!: Phaser.GameObjects.Text;
  private hudBestText!: Phaser.GameObjects.Text;
  private hudCueText!: Phaser.GameObjects.Text;
  private hudBarGfx!: Phaser.GameObjects.Graphics;
  private hudPauseBtn!: Phaser.GameObjects.Container;
  private hudPauseBg!: Phaser.GameObjects.Graphics;
  private hudPauseLabel!: Phaser.GameObjects.Text;

  // Banner & Toast overlays
  private bannerText!: Phaser.GameObjects.Text;
  private bannerTimer = 0;
  private toastContainer!: Phaser.GameObjects.Container;
  private toastBg!: Phaser.GameObjects.Graphics;
  private toastText!: Phaser.GameObjects.Text;
  private toastTimer = 0;

  // Active modal container
  private modalContainer!: Phaser.GameObjects.Container;
  private modalTweens: Phaser.Tweens.Tween[] = [];
  private summaryShownAtMs = 0;
  private pauseScrimContainer!: Phaser.GameObjects.Container;
  private pauseScrimBg!: Phaser.GameObjects.Graphics;
  private pauseScrimTitle!: Phaser.GameObjects.Text;
  private pauseResumeBtn!: Phaser.GameObjects.Container;

  // Lifecycle & Pause state
  private mode: GameModeState = 'title';
  private previousModalReturn: 'title' | 'summary' = 'title';
  private systemPaused = false;
  private manualPaused = false;
  private unsubPause: (() => void) | null = null;
  private unsubResume: (() => void) | null = null;
  private adPending = false;
  private uiConsumedPointer = false;

  // Session & monetization trackers
  private sessionRunsCompleted = 0;
  private lastRunDurationSec = 0;
  private lastRewardedAtMs = -999_999;
  private bankedPlaytimeSec = 0;

  // Orbital kinematics
  private orbitAngle = -Math.PI * 0.5;
  private phaseDriftVel = 0;
  private activeRing: RingIndex = 1; // Starts Outer (Amber) so first tap snaps Inward for FTUE Magnet Surge!
  private currentRadiusNorm = 1.0;
  private snapFromNorm = 1.0;
  private snapToNorm = 1.0;
  private snapProgress = 1.0;
  private snapCooldownMs = 0;
  private snapBufferMs = 0;
  private snapStretch = 0;
  private magnetSurgeLeftMs = 0;
  private chordBeamLeftMs = 0;
  private chordCooldownMs = 0;
  private chordHitIds = new Set<number>();
  private snapCountInRun = 0;

  // Spawner & FTUE state
  private spawnTimerMs = 0;
  private moteSpawnTimerMs = 0;
  private ftueStep = 0;
  private globalTimeSec = 0;
  private lethalSlowMoLeftMs = 0;
  private screenShakeIntensity = 0;
  private flashAlpha = 0;
  private flashColor: number = PALETTE.white;

  // Keyboard / Pointer drift state
  private keyLeftHeld = false;
  private keyRightHeld = false;
  private pointerDown = false;
  private pointerDragActive = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerAngleBias = 0;

  // Active Run Telemetry
  private run!: RunTelemetryState;

  // Bound DOM handler
  private readonly boundWindowKeyDown = (ev: KeyboardEvent): void => this.onWindowKeyDown(ev);
  private readonly boundWindowKeyUp = (ev: KeyboardEvent): void => this.onWindowKeyUp(ev);

  constructor() {
    super('GameScene');
  }

  public create(): void {
    this.services = this.registry.get('services') as GameServices;
    this.bridge = this.services.bridge;
    this.audio = this.services.audio;
    this.i18n = this.services.i18n;

    this.run = this.createEmptyRunState();

    this.initStarfield();
    this.createWorldLayers();
    this.createPools();
    this.createHud();
    this.createOverlays();
    this.bindInputs();
    this.bindBridgeLifecycle();

    this.handleResize(this.scale.gameSize);
    this.scale.on('resize', this.handleResize, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanup();
    });

    // Award returning-day streaks on Day 2+ boot (pure UTC date, zero external calls).
    // Brand-new Run #1 players receive their Day-1 Welcome/Streak Dust on Run #1 completion
    // so the payout immediately powers their first Prism Forge "aha!" upgrade moment.
    if (this.bridge.save.runsCompleted >= 1) {
      let streakReward: { granted: boolean; day: number; rewardDust: number } = {
        granted: false,
        day: 0,
        rewardDust: 0,
      };
      this.bridge.updateSave((draft) => {
        streakReward = evaluateDailyStreakBonus(draft);
      });
      if (streakReward.granted) {
        void this.bridge.saveProgress();
        this.showToast(
          this.i18n.t('dailyStreak', { d: streakReward.day, n: streakReward.rewardDust }),
          3.4
        );
      }
    }

    this.enterTitleMode();

    // Remove the HTML boot splash once the interactive Phaser canvas & title overlay are live
    document.getElementById('boot-splash')?.remove();

    // Signal interactive readiness ONLY now that title play button & animated canvas are live
    this.bridge.notifyGameReady();
    this.bridge.setTelemetryState('mode', this.mode);
  }

  private cleanup(): void {
    for (const tw of this.modalTweens) {
      tw.stop();
      tw.remove();
    }
    this.modalTweens = [];
    this.scale.off('resize', this.handleResize, this);
    window.removeEventListener('keydown', this.boundWindowKeyDown);
    window.removeEventListener('keyup', this.boundWindowKeyUp);
    this.unsubPause?.();
    this.unsubResume?.();
    this.unsubPause = null;
    this.unsubResume = null;
  }

  private createEmptyRunState(): RunTelemetryState {
    return {
      active: false,
      runStartMs: 0,
      elapsedSec: 0,
      score: 0,
      rawDust: 0,
      finalDustAwarded: 0,
      motesCollected: 0,
      supernovaCollected: 0,
      shatters: 0,
      grazes: 0,
      polarityAbsorbs: 0,
      comboCount: 0,
      comboTimerSec: 0,
      bestCombo: 0,
      evoXp: 0,
      permanentTier: 1,
      activeTier: 1,
      overdriveMeter: 0,
      overdriveActiveSec: 0,
      solarAnchorBuffSec: 0,
      overdriveBoostScoreSec: 0,
      sector: 1,
      sectorElapsedSec: 0,
      shields: 1,
      maxShields: 1,
      shieldRechargeTimerSec: 0,
      reviveUsed: false,
      doubleDustClaimed: false,
      overdriveStartBoostUsed: false,
      firstRunTier2BonusGranted: false,
      hitStopMs: 0,
      invulnMs: 0,
      prestigeRun: false,
      newBestAchieved: false,
      firstRunStreakBonusDust: 0,
    };
  }

  private initStarfield(): void {
    this.bgStars = [];
    let seed = 42071;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 96; i++) {
      this.bgStars.push({
        nx: rand(),
        ny: rand(),
        size: 0.7 + rand() * 1.9,
        phase: rand() * Math.PI * 2,
        layer: i % 3 === 0 ? 1 : 0,
      });
    }
  }

  private createWorldLayers(): void {
    this.bgGfx = this.add.graphics().setDepth(0);
    this.arenaGfx = this.add.graphics().setDepth(10);
    this.fxGfx = this.add.graphics().setDepth(35);

    this.shieldRingSprite = this.add
      .image(0, 0, TEXTURE_KEYS.shield)
      .setDepth(18)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.75);

    this.coreSprite = this.add.image(0, 0, TEXTURE_KEYS.core).setDepth(20);

    // Pre-allocate 8 satellite sprites (max for Tier 5 Hyper-Prism Crown)
    this.satSprites = [];
    for (let i = 0; i < 8; i++) {
      const s = this.add
        .image(0, 0, TEXTURE_KEYS.satAmber)
        .setDepth(30)
        .setVisible(false);
      this.satSprites.push(s);
    }
  }

  private createPools(): void {
    // 120 pooled Light Motes
    this.motes = [];
    for (let i = 0; i < 120; i++) {
      const sprite = this.add
        .image(-500, -500, TEXTURE_KEYS.moteCyan)
        .setDepth(22)
        .setVisible(false);
      this.motes.push({
        active: false,
        sprite,
        angle: 0,
        rNorm: 1,
        radialVelNorm: 0,
        angularVel: 0,
        supernova: false,
        polarity: 'cyan',
        pulling: false,
        pullSpeedNorm: 0,
        age: 0,
        maxAge: 10,
      });
    }

    // 64 pooled Hazards & Special Nodes
    this.hazards = [];
    for (let i = 0; i < 64; i++) {
      const sprite = this.add
        .image(-500, -500, TEXTURE_KEYS.hazardVoid)
        .setDepth(26)
        .setVisible(false);
      this.hazards.push({
        active: false,
        kind: 'void_drifter',
        sprite,
        angle: 0,
        rNorm: 1.5,
        radialVelNorm: 0,
        angularVel: 0,
        targetRing: 1,
        polarity: 'void',
        hp: 1,
        maxHp: 1,
        telegraphLeft: 0,
        telegraphTotal: 1,
        age: 0,
        maxAge: 12,
        grazeCooldownMs: 0,
        triggered: false,
        scaleFactor: 1,
      });
    }

    // 180 pooled additive Spark Particles
    this.particles = [];
    for (let i = 0; i < 180; i++) {
      const sprite = this.add
        .image(-500, -500, TEXTURE_KEYS.spark)
        .setDepth(42)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(false);
      this.particles.push({
        active: false,
        sprite,
        xNorm: 0,
        yNorm: 0,
        vxNorm: 0,
        vyNorm: 0,
        age: 0,
        maxAge: 0.4,
        startScale: 0.5,
      });
    }

    // 24 pooled Floating Combat Texts
    this.floatingTexts = [];
    for (let i = 0; i < 24; i++) {
      const text = this.add
        .text(-500, -500, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '16px',
          fontStyle: 'bold',
          color: PALETTE.whiteHex,
          stroke: '#070B18',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(55)
        .setVisible(false);
      this.floatingTexts.push({
        active: false,
        text,
        xNorm: 0,
        yNorm: 0,
        vyNorm: 0,
        age: 0,
        maxAge: 0.8,
      });
    }
  }

  private createHud(): void {
    this.hudContainer = this.add.container(0, 0).setDepth(60);
    this.hudBarGfx = this.add.graphics();
    this.hudContainer.add(this.hudBarGfx);

    const textBase = {
      fontFamily: FONT_FAMILY,
      fontStyle: 'bold',
      stroke: '#070B18',
      strokeThickness: 4,
    };

    this.hudSectorText = this.add
      .text(0, 0, '', { ...textBase, fontSize: '14px', color: PALETTE.cyanHex })
      .setOrigin(0, 0);

    this.hudScoreText = this.add
      .text(0, 0, '0', { ...textBase, fontSize: '28px', color: PALETTE.whiteHex })
      .setOrigin(0.5, 0);

    this.hudComboText = this.add
      .text(0, 0, '', { ...textBase, fontSize: '15px', color: PALETTE.goldHex })
      .setOrigin(0.5, 0);

    this.hudTierText = this.add
      .text(0, 0, '', { ...textBase, fontSize: '12px', color: PALETTE.cyanHex })
      .setOrigin(0.5, 0);

    this.hudDustText = this.add
      .text(0, 0, '', { ...textBase, fontSize: '15px', color: PALETTE.amberHex })
      .setOrigin(1, 0);

    this.hudBestText = this.add
      .text(0, 0, '', { ...textBase, fontSize: '12px', color: PALETTE.textMuted })
      .setOrigin(1, 0);

    this.hudCueText = this.add
      .text(0, 0, '', { ...textBase, fontSize: '14px', color: PALETTE.whiteHex })
      .setOrigin(0.5, 0.5);

    // Bottom-right unobtrusive Pause button (>= 48x48 tap target, far from YouTube top chrome)
    this.hudPauseBtn = this.add.container(0, 0);
    this.hudPauseBg = this.add.graphics();
    this.hudPauseLabel = this.add
      .text(0, 0, 'II', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        fontStyle: 'bold',
        color: PALETTE.whiteHex,
      })
      .setOrigin(0.5);
    this.hudPauseBtn.add([this.hudPauseBg, this.hudPauseLabel]);
    this.hudPauseBtn.setSize(50, 50);
    this.hudPauseBtn.setInteractive({ useHandCursor: true });
    this.hudPauseBtn.on('pointerdown', () => {
      this.uiConsumedPointer = true;
      if (this.mode === 'playing' && !this.systemPaused) {
        this.audio.unlock();
        this.audio.play('tap');
        this.toggleManualPause();
      }
    });

    this.hudContainer.add([
      this.hudSectorText,
      this.hudScoreText,
      this.hudComboText,
      this.hudTierText,
      this.hudDustText,
      this.hudBestText,
      this.hudCueText,
      this.hudPauseBtn,
    ]);
  }

  private createOverlays(): void {
    this.bannerText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '26px',
        fontStyle: 'bold',
        color: PALETTE.goldHex,
        stroke: '#070B18',
        strokeThickness: 6,
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(75)
      .setVisible(false);

    this.toastContainer = this.add.container(0, 0).setDepth(85).setVisible(false);
    this.toastBg = this.add.graphics();
    this.toastText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        fontStyle: 'bold',
        color: PALETTE.goldHex,
        align: 'center',
      })
      .setOrigin(0.5);
    this.toastContainer.add([this.toastBg, this.toastText]);

    this.modalContainer = this.add.container(0, 0).setDepth(80);

    // Pause Scrim (used for both system pause and manual pause)
    this.pauseScrimContainer = this.add.container(0, 0).setDepth(90).setVisible(false);
    this.pauseScrimBg = this.add.graphics();
    this.pauseScrimTitle = this.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '34px',
        fontStyle: 'bold',
        color: PALETTE.whiteHex,
        stroke: '#070B18',
        strokeThickness: 6,
      })
      .setOrigin(0.5);
    this.pauseResumeBtn = this.add.container(0, 0);
    this.pauseScrimContainer.add([this.pauseScrimBg, this.pauseScrimTitle, this.pauseResumeBtn]);
  }

  private bindInputs(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.systemPaused || this.adPending) return;
      this.audio.unlock();

      if (this.uiConsumedPointer) {
        this.uiConsumedPointer = false;
        return;
      }

      if (this.mode !== 'playing' || this.manualPaused) return;

      this.pointerDown = true;
      this.pointerDragActive = false;
      this.pointerDownX = pointer.x;
      this.pointerDownY = pointer.y;
      this.requestRingSnap();
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.pointerDown || this.mode !== 'playing' || this.systemPaused || this.manualPaused) {
        return;
      }
      const dx = pointer.x - this.pointerDownX;
      const dy = pointer.y - this.pointerDownY;
      if (Math.hypot(dx, dy) > 18) {
        this.pointerDragActive = true;
        const targetAngle = Math.atan2(pointer.y - this.cy, pointer.x - this.cx);
        const diff = Phaser.Math.Angle.Wrap(targetAngle - this.orbitAngle);
        this.pointerAngleBias = Phaser.Math.Clamp(diff * 1.4, -1, 1);
      }
    });

    this.input.on('pointerup', () => {
      this.pointerDown = false;
      this.pointerDragActive = false;
      this.pointerAngleBias = 0;
    });

    window.addEventListener('keydown', this.boundWindowKeyDown);
    window.addEventListener('keyup', this.boundWindowKeyUp);
  }

  private onWindowKeyDown(event: KeyboardEvent): void {
    if (this.systemPaused || this.adPending) return;

    // HARD REQUIREMENT: Escape closes modals / toggles pause WITHOUT EVER calling preventDefault()!
    if (event.key === 'Escape') {
      if (event.repeat) return;
      if (this.mode === 'forge') {
        this.audio.play('tap');
        if (this.previousModalReturn === 'summary') {
          this.showSummaryModal();
        } else {
          this.enterTitleMode();
        }
      } else if (this.mode === 'revive_offer') {
        this.audio.play('tap');
        this.finalizeRunAndShowSummary();
      } else if (this.mode === 'playing') {
        this.audio.play('tap');
        this.toggleManualPause();
      }
      return;
    }

    this.audio.unlock();

    if (event.repeat) return;

    const code = event.code;
    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.keyLeftHeld = true;
      return;
    }
    if (code === 'ArrowRight' || code === 'KeyD') {
      this.keyRightHeld = true;
      return;
    }

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'KeyW' ||
      code === 'KeyS' ||
      code === 'Enter'
    ) {
      if (this.mode === 'title') {
        this.audio.play('tap');
        this.startNewRun(false, this.bridge.save.prestigeLevel > 0 && this.bridge.save.campaignCompleted);
      } else if (this.mode === 'summary' && (code === 'Enter' || code === 'Space')) {
        // Brief 400ms anti-accidental-tap guard prevents skipping Run Summary right after death
        if (performance.now() - this.summaryShownAtMs >= 400) {
          void this.handlePostSummaryLaunch(false);
        }
      } else if (this.mode === 'playing') {
        if (this.manualPaused) {
          this.toggleManualPause();
        } else {
          this.requestRingSnap();
        }
      }
    }
  }

  private onWindowKeyUp(event: KeyboardEvent): void {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      this.keyLeftHeld = false;
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      this.keyRightHeld = false;
    }
  }

  private bindBridgeLifecycle(): void {
    this.unsubPause = this.bridge.onPause(() => {
      this.systemPaused = true;
      this.keyLeftHeld = false;
      this.keyRightHeld = false;
      this.pointerDown = false;
      this.pointerAngleBias = 0;
      this.tweens.pauseAll();
      this.time.paused = true;
      this.bridge.setTelemetryState('frozenOnPause', true);
      if (this.mode === 'playing') {
        this.refreshPauseScrim(true);
      }
    });

    this.unsubResume = this.bridge.onResume(() => {
      this.systemPaused = false;
      this.tweens.resumeAll();
      this.time.paused = false;
      this.bridge.setTelemetryState('frozenOnPause', false);
      if (!this.manualPaused) {
        this.hidePauseScrim();
      } else {
        this.refreshPauseScrim(false);
      }
    });
  }

  private toggleManualPause(): void {
    if (this.systemPaused || this.mode !== 'playing') return;
    this.manualPaused = !this.manualPaused;
    if (this.manualPaused) {
      this.tweens.pauseAll();
      this.time.paused = true;
      this.refreshPauseScrim(false);
    } else {
      this.tweens.resumeAll();
      this.time.paused = false;
      this.hidePauseScrim();
    }
  }

  private hidePauseScrim(): void {
    this.pauseScrimContainer.setVisible(false);
    if (this.bannerTimer > 0 && this.mode === 'playing') {
      this.bannerText.setVisible(true);
    }
    if (this.toastTimer > 0) {
      this.toastContainer.setVisible(true);
      this.layoutToast();
    }
  }

  private refreshPauseScrim(isSystem: boolean): void {
    this.pauseScrimContainer.setVisible(true);
    // Keep banner and toast hidden behind pause scrim so PAUSED renders cleanly
    this.bannerText.setVisible(false);
    this.toastContainer.setVisible(false);

    this.pauseScrimBg.clear();
    this.pauseScrimBg.fillStyle(PALETTE.bgDeep, 0.72);
    this.pauseScrimBg.fillRect(0, 0, this.viewW, this.viewH);

    this.pauseScrimTitle.setText(this.i18n.t('paused'));
    this.pauseScrimTitle.setPosition(this.cx, this.cy - 34);

    this.pauseResumeBtn.removeAll(true);
    if (!isSystem) {
      const btn = this.buildButton(
        {
          id: 'resume',
          label: this.i18n.t('resume'),
          bgColor: PALETTE.cyan,
          borderColor: PALETTE.white,
          textColor: '#070B18',
          onClick: () => {
            this.audio.play('tap');
            this.toggleManualPause();
          },
        },
        Math.min(240, this.viewW - 48),
        54
      );
      btn.setPosition(this.cx, this.cy + 36);
      this.pauseResumeBtn.add(btn);
    }
  }

  // =========================================================================
  // RESPONSIVE LAYOUT ENGINE (9:16, 1:1, 16:9, 21:9 — ZERO BLACK BARS)
  // =========================================================================

  private handleResize(gameSize: Phaser.Structs.Size): void {
    this.viewW = Math.max(320, gameSize.width);
    this.viewH = Math.max(320, gameSize.height);

    const safeTop = ARENA_CONSTANTS.safeTopInsetPx;
    const safeBottom = ARENA_CONSTANTS.safeBottomInsetPx;
    const safeSide = ARENA_CONSTANTS.safeSideInsetPx;

    this.minDim = Math.max(
      240,
      Math.min(this.viewW - safeSide * 2, this.viewH - safeTop - safeBottom)
    );
    this.cx = this.viewW * 0.5;
    this.cy = safeTop + (this.viewH - safeTop - safeBottom) * 0.5;

    this.outerRadius = this.minDim * ARENA_CONSTANTS.outerRingRadiusRatio;
    this.innerRadius = this.outerRadius * ARENA_CONSTANTS.innerToOuterRatio;
    this.coreRadius = this.minDim * ARENA_CONSTANTS.coreRadiusRatio;
    this.scaleRatio = this.outerRadius / ARENA_CONSTANTS.referenceOuterRadiusPx;

    this.coreSprite.setPosition(this.cx, this.cy);
    this.shieldRingSprite.setPosition(this.cx, this.cy);
    this.bannerText.setPosition(this.cx, Math.max(safeTop + 96, this.cy - this.outerRadius * 0.42));

    this.layoutHud();
    this.syncAllEntityScreenPositions();
    this.fitBannerText();

    // Always re-render observatory graphics & HUD bars at new viewport dimensions (even while paused!)
    this.renderObservatory(0);
    if (this.hudContainer.visible) {
      this.updateHudReadouts();
    }

    // Re-layout active modal cleanly without losing state
    if (this.mode !== 'playing') {
      this.renderCurrentModal();
    }
    if (this.pauseScrimContainer.visible) {
      this.refreshPauseScrim(this.systemPaused);
    }
    if (this.toastContainer.visible) {
      this.layoutToast();
    }
  }

  private layoutHud(): void {
    const safeTop = ARENA_CONSTANTS.safeTopInsetPx;
    const marginX = Math.max(16, Math.min(34, this.viewW * 0.03));
    const compact = this.viewW < 600;

    this.hudSectorText.setFontSize(compact ? 12 : 14);
    this.hudSectorText.setPosition(marginX, safeTop + 6);

    this.hudScoreText.setFontSize(compact ? 24 : 30);
    this.hudScoreText.setPosition(this.cx, safeTop + 2);

    this.hudComboText.setFontSize(compact ? 13 : 16);
    this.hudComboText.setPosition(this.cx, safeTop + (compact ? 31 : 37));

    this.hudTierText.setFontSize(compact ? 11 : 13);
    this.hudTierText.setPosition(this.cx, safeTop + (compact ? 49 : 57));

    this.hudDustText.setFontSize(compact ? 13 : 15);
    this.hudDustText.setPosition(this.viewW - marginX, safeTop + 6);

    this.hudBestText.setFontSize(compact ? 11 : 12);
    this.hudBestText.setPosition(this.viewW - marginX, safeTop + (compact ? 25 : 28));

    this.hudCueText.setFontSize(compact ? 12 : 14);
    this.hudCueText.setPosition(this.cx, Math.min(this.viewH - 64, this.cy + this.outerRadius + 34));

    // Bottom-right pause pill (50x50 hit target, clear of top corners)
    const pauseX = this.viewW - marginX - 25;
    const pauseY = this.viewH - 36;
    this.hudPauseBtn.setPosition(pauseX, pauseY);
    this.hudPauseBg.clear();
    this.hudPauseBg.fillStyle(PALETTE.panelBg, 0.85);
    this.hudPauseBg.lineStyle(1.6, PALETTE.panelBorder, 0.9);
    this.hudPauseBg.fillRoundedRect(-24, -24, 48, 48, 12);
    this.hudPauseBg.strokeRoundedRect(-24, -24, 48, 48, 12);
  }

  private layoutToast(): void {
    const padX = 18;
    const w = Math.min(this.viewW - 32, Math.max(210, this.toastText.width + padX * 2));
    const h = 36;
    this.toastBg.clear();
    this.toastBg.fillStyle(PALETTE.panelBg, 0.95);
    this.toastBg.lineStyle(1.8, PALETTE.gold, 0.95);
    this.toastBg.fillRoundedRect(-w / 2, -h / 2, w, h, 18);
    this.toastBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 18);

    // Anchor below top HUD strip during active gameplay; anchor cleanly at bottom margin on title/modals
    const y =
      this.mode === 'playing'
        ? ARENA_CONSTANTS.safeTopInsetPx + 96
        : Math.max(ARENA_CONSTANTS.safeTopInsetPx + 24, this.viewH - 26);
    this.toastContainer.setPosition(this.cx, y);
  }

  private fitBannerText(): void {
    const baseFont = Math.round(Phaser.Math.Clamp(this.minDim * 0.056, 17, 26));
    this.bannerText.setFontSize(baseFont);
    this.bannerText.setScale(1);
    const maxW = this.viewW - 32;
    if (this.bannerText.width > maxW && this.bannerText.width > 0) {
      this.bannerText.setScale(maxW / this.bannerText.width);
    }
  }

  private showToast(msg: string, durationSec = 2.6): void {
    this.toastText.setText(msg);
    this.toastTimer = durationSec;
    this.toastContainer.setVisible(!this.pauseScrimContainer.visible);
    this.layoutToast();
  }

  private showBanner(msg: string, colorHex: string = PALETTE.goldHex, durationSec = 1.6): void {
    this.bannerText.setText(msg);
    this.bannerText.setColor(colorHex);
    this.bannerText.setVisible(!this.pauseScrimContainer.visible);
    this.bannerText.setAlpha(1);
    this.fitBannerText();
    const targetScale = this.bannerText.scaleX;
    this.bannerTimer = durationSec;
    if (!this.bridge.save.settings.reducedMotion) {
      this.bannerText.setScale(targetScale * 0.86);
      this.tweens.add({
        targets: this.bannerText,
        scale: targetScale,
        duration: 180,
        ease: 'Back.easeOut',
      });
    }
  }

  // =========================================================================
  // MODES & RESPONSIVE MODAL UI
  // =========================================================================

  private clearModal(): void {
    for (const tw of this.modalTweens) {
      tw.stop();
      tw.remove();
    }
    this.modalTweens = [];
    this.modalContainer.removeAll(true);
  }

  private enterTitleMode(): void {
    this.mode = 'title';
    this.manualPaused = false;
    this.pauseScrimContainer.setVisible(false);
    this.hudContainer.setVisible(false);
    this.clearActiveEntities();
    this.seedAttractMotes();
    this.renderCurrentModal();
    this.bridge.setTelemetryState('mode', this.mode);
  }

  private seedAttractMotes(): void {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rNorm = i % 2 === 0 ? 1.0 : ARENA_CONSTANTS.innerToOuterRatio;
      this.spawnMoteAt(a, rNorm, i % 5 === 0, i % 2 === 0 ? 'amber' : 'cyan');
    }
  }

  private renderCurrentModal(): void {
    this.clearModal();
    switch (this.mode) {
      case 'title':
        this.renderTitleModal();
        break;
      case 'revive_offer':
        this.renderReviveModal();
        break;
      case 'summary':
        this.renderSummaryModal();
        break;
      case 'forge':
        this.renderForgeModal();
        break;
      case 'campaign_complete':
        this.renderCampaignCompleteModal();
        break;
      default:
        break;
    }
    if (this.toastContainer.visible) {
      this.layoutToast();
    }
  }

  private buildButton(spec: ButtonSpec, width: number, height: number): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0);
    const bg = this.add.graphics();
    const alpha = spec.disabled ? 0.45 : 1;

    const drawState = (hover: boolean): void => {
      bg.clear();
      bg.fillStyle(spec.bgColor, hover && !spec.disabled ? 1 : 0.92 * alpha);
      bg.lineStyle(2, spec.borderColor, hover ? 1 : 0.85 * alpha);
      bg.fillRoundedRect(-width / 2, -height / 2, width, height, 14);
      bg.strokeRoundedRect(-width / 2, -height / 2, width, height, 14);
    };
    drawState(false);

    const fontSize = Math.round(Phaser.Math.Clamp(height * 0.34, 14, 21));
    const label = this.add
      .text(0, spec.sublabel ? -7 : 0, spec.label, {
        fontFamily: FONT_FAMILY,
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color: spec.textColor,
        align: 'center',
      })
      .setOrigin(0.5);
    if (label.width > width - 20) {
      label.setScale((width - 20) / label.width);
    }

    container.add([bg, label]);

    if (spec.sublabel) {
      const sub = this.add
        .text(0, 11, spec.sublabel, {
          fontFamily: FONT_FAMILY,
          fontSize: '11px',
          fontStyle: '600',
          color: spec.textColor,
          align: 'center',
        })
        .setOrigin(0.5)
        .setAlpha(0.88);
      if (sub.width > width - 20) {
        sub.setScale((width - 20) / sub.width);
      }
      container.add(sub);
    }

    container.setSize(width, height);
    if (!spec.disabled) {
      container.setInteractive({ useHandCursor: true });
      container.on('pointerover', () => drawState(true));
      container.on('pointerout', () => drawState(false));
      container.on('pointerdown', () => {
        this.uiConsumedPointer = true;
        if (this.systemPaused || this.adPending) return;
        this.audio.unlock();
        spec.onClick();
      });
    }

    return container;
  }

  /**
   * Attaches a glowing gold aura + pulsing corner badge to the PRISM FORGE button
   * whenever save.prismDust >= cheapestUpgradeCost to pull players into meta-progression.
   */
  private attachUpgradeReadyAffordance(
    btn: Phaser.GameObjects.Container,
    width: number,
    height: number
  ): void {
    const reducedMotion = this.bridge.save.settings.reducedMotion;

    const glowRing = this.add.graphics();
    glowRing.lineStyle(3.2, PALETTE.gold, 0.72);
    glowRing.strokeRoundedRect(-width / 2 - 2, -height / 2 - 2, width + 4, height + 4, 16);
    glowRing.setAlpha(reducedMotion ? 0.65 : 0.35);
    btn.addAt(glowRing, 0);

    const badgeX = width / 2 - 14;
    const badgeY = -height / 2 + 2;

    const halo = this.add.graphics();
    halo.fillStyle(PALETTE.gold, 0.42);
    halo.fillCircle(0, 0, 14);
    halo.setPosition(badgeX, badgeY);

    const pill = this.add.graphics();
    pill.fillStyle(PALETTE.amber, 1);
    pill.lineStyle(1.8, PALETTE.white, 0.95);
    pill.fillCircle(0, 0, 10.5);
    pill.strokeCircle(0, 0, 10.5);
    pill.setPosition(badgeX, badgeY);

    const star = this.add
      .text(badgeX, badgeY - 0.5, '★', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#070B18',
      })
      .setOrigin(0.5);

    btn.add([halo, pill, star]);

    if (!reducedMotion) {
      this.modalTweens.push(
        this.tweens.add({
          targets: glowRing,
          alpha: { from: 0.28, to: 0.85 },
          scaleX: { from: 1.0, to: 1.028 },
          scaleY: { from: 1.0, to: 1.075 },
          duration: 1050,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        }),
        this.tweens.add({
          targets: halo,
          scale: { from: 0.92, to: 1.48 },
          alpha: { from: 0.55, to: 0.08 },
          duration: 1050,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        })
      );
    }
  }

  private renderTitleModal(): void {
    const safeTop = ARENA_CONSTANTS.safeTopInsetPx;
    const save = this.bridge.save;
    const compactH = this.viewH < 640;

    // Header title floating cleanly over live animated Prism Observatory
    const titleSize = Math.round(Phaser.Math.Clamp(this.minDim * 0.095, 28, 52));
    const titleY = Math.max(safeTop + 42, this.viewH * (compactH ? 0.19 : 0.21));
    const titleText = this.add
      .text(this.cx, titleY, this.i18n.t('title'), {
        fontFamily: FONT_FAMILY,
        fontSize: `${titleSize}px`,
        fontStyle: 'bold',
        color: PALETTE.whiteHex,
        stroke: '#070B18',
        strokeThickness: 7,
        letterSpacing: 4,
      })
      .setOrigin(0.5);

    const subText = this.add
      .text(this.cx, titleY + titleSize * 0.68, this.i18n.t('subtitle'), {
        fontFamily: FONT_FAMILY,
        fontSize: `${Math.round(Phaser.Math.Clamp(this.minDim * 0.028, 11, 15))}px`,
        fontStyle: '600',
        color: PALETTE.cyanHex,
        stroke: '#070B18',
        strokeThickness: 3,
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    this.modalContainer.add([titleText, subText]);

    // Prestige or Best stats pill below subtitle
    if (save.bestScore > 0 || save.prismDust > 0 || save.prestigeLevel > 0) {
      const parts: string[] = [];
      if (save.bestScore > 0) parts.push(`${this.i18n.t('best')}: ${save.bestScore.toLocaleString()}`);
      parts.push(`${this.i18n.t('dust')}: ${save.prismDust.toLocaleString()}`);
      if (save.prestigeLevel > 0) {
        parts.push(this.i18n.t('prestigeBadge', { n: save.prestigeLevel }));
      }
      const statLine = this.add
        .text(this.cx, titleY + titleSize * 1.15, parts.join('   •   '), {
          fontFamily: FONT_FAMILY,
          fontSize: '13px',
          fontStyle: 'bold',
          color: PALETTE.goldHex,
          stroke: '#070B18',
          strokeThickness: 4,
        })
        .setOrigin(0.5);
      this.modalContainer.add(statLine);
    }

    // Primary PLAY button anchored around y = viewH * 0.62 (ergonomic thumb zone + automated check)
    const btnW = Math.min(280, this.viewW - 48);
    const playY = Math.min(this.viewH - 134, Math.max(this.cy + 36, this.viewH * 0.62));
    const playBtn = this.buildButton(
      {
        id: 'play',
        label: this.i18n.t('play'),
        bgColor: PALETTE.cyan,
        borderColor: PALETTE.white,
        textColor: '#070B18',
        onClick: () => {
          this.audio.play('tap');
          this.startNewRun(
            false,
            this.bridge.save.campaignCompleted && this.bridge.save.prestigeLevel > 0
          );
        },
      },
      btnW,
      58
    );
    playBtn.setPosition(this.cx, playY);

    // Secondary PRISM FORGE button right below PLAY
    const affordable = getCheapestAffordableDelta(save).canAffordAny;
    const forgeBtn = this.buildButton(
      {
        id: 'forge',
        label: this.i18n.t('forge'),
        bgColor: PALETTE.panelBg,
        borderColor: affordable ? PALETTE.amber : PALETTE.panelBorder,
        textColor: affordable ? PALETTE.goldHex : PALETTE.whiteHex,
        onClick: () => {
          this.audio.play('tap');
          this.previousModalReturn = 'title';
          this.mode = 'forge';
          this.renderCurrentModal();
        },
      },
      btnW,
      50
    );
    forgeBtn.setPosition(this.cx, playY + 66);
    if (affordable) {
      this.attachUpgradeReadyAffordance(forgeBtn, btnW, 50);
    }

    const cue = this.add
      .text(this.cx, Math.min(this.viewH - 54, playY + 108), this.i18n.t('tapCue'), {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        fontStyle: '600',
        color: PALETTE.textMuted,
        stroke: '#070B18',
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    this.modalContainer.add([playBtn, forgeBtn, cue]);
  }

  private renderReviveModal(): void {
    const scrim = this.add.graphics();
    scrim.fillStyle(PALETTE.bgDeep, 0.78);
    scrim.fillRect(0, 0, this.viewW, this.viewH);

    const cardW = Math.min(400, this.viewW - 32);
    const cardH = 266;
    const cardX = this.cx - cardW / 2;
    const cardY = Math.max(ARENA_CONSTANTS.safeTopInsetPx + 14, this.cy - cardH / 2);

    const card = this.add.graphics();
    card.fillStyle(PALETTE.panelBg, 0.96);
    card.lineStyle(2.2, PALETTE.danger, 0.95);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 18);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 18);

    const title = this.add
      .text(this.cx, cardY + 34, this.i18n.t('lethalTitle'), {
        fontFamily: FONT_FAMILY,
        fontSize: '26px',
        fontStyle: 'bold',
        color: PALETTE.dangerHex,
      })
      .setOrigin(0.5);

    const hint = this.add
      .text(
        this.cx,
        cardY + 74,
        this.i18n.t('lethalHint', {
          s: this.run.sector,
          c: Math.max(1, this.getComboMultiplier()),
        }),
        {
          fontFamily: FONT_FAMILY,
          fontSize: '14px',
          fontStyle: '600',
          color: PALETTE.whiteHex,
          align: 'center',
          wordWrap: { width: cardW - 36 },
        }
      )
      .setOrigin(0.5);

    const btnW = cardW - 44;

    // Strictly opt-in Rewarded Ad button beside equally clear unblocked Continue button
    const reviveBtn = this.buildButton(
      {
        id: 'revive_ad',
        label: this.i18n.t('reviveAd'),
        bgColor: PALETTE.amber,
        borderColor: PALETTE.gold,
        textColor: '#070B18',
        onClick: () => {
          void this.handleReviveAdClick();
        },
      },
      btnW,
      54
    );
    reviveBtn.setPosition(this.cx, cardY + 142);

    const continueBtn = this.buildButton(
      {
        id: 'end_run',
        label: this.i18n.t('endRun'),
        bgColor: PALETTE.bgMid,
        borderColor: PALETTE.cyan,
        textColor: PALETTE.whiteHex,
        onClick: () => {
          this.audio.play('tap');
          this.finalizeRunAndShowSummary();
        },
      },
      btnW,
      52
    );
    continueBtn.setPosition(this.cx, cardY + 210);

    this.modalContainer.add([scrim, card, title, hint, reviveBtn, continueBtn]);
  }

  private async handleReviveAdClick(): Promise<void> {
    if (this.adPending || this.run.reviveUsed) return;
    this.adPending = true;
    this.audio.play('tap');

    const earned = await this.bridge.requestRewardedOptIn(REWARD_IDS.REVIVE);
    this.adPending = false;

    if (earned) {
      this.lastRewardedAtMs = performance.now();
      this.run.reviveUsed = true;
      this.run.shields = Math.max(1, this.run.shields + 1);
      this.run.invulnMs = 2500;
      this.run.active = true;
      this.mode = 'playing';
      this.clearModal();
      this.hudContainer.setVisible(true);
      this.purgeHazardsInRadius(2.4, true);
      this.audio.play('reward');
      this.spawnRingFx(0, 0, 0.1, 1.8, PALETTE.gold, 0.45, false);
      this.showBanner(this.i18n.t('shield'), PALETTE.cyanHex, 1.3);
      this.bridge.setTelemetryState('mode', this.mode);
    } else {
      this.showToast(this.i18n.t('adUnavailable'), 2.5);
    }
  }

  private showSummaryModal(): void {
    this.mode = 'summary';
    this.summaryShownAtMs = performance.now();
    this.hudContainer.setVisible(false);
    this.renderCurrentModal();
    this.bridge.setTelemetryState('mode', this.mode);
  }

  private renderSummaryModal(): void {
    const save = this.bridge.save;
    const scrim = this.add.graphics();
    scrim.fillStyle(PALETTE.bgDeep, 0.78);
    scrim.fillRect(0, 0, this.viewW, this.viewH);

    const canOfferDouble =
      !this.run.doubleDustClaimed && this.run.finalDustAwarded >= MONETIZATION_CONFIG.doubleDustMinRaw;
    const hasFirstRunBonus = this.run.firstRunStreakBonusDust > 0;
    const bonusExtraH = hasFirstRunBonus ? 28 : 0;

    const cardW = Math.min(430, this.viewW - 28);
    const cardH = (canOfferDouble ? 392 : 330) + bonusExtraH;
    const cardX = this.cx - cardW / 2;
    const cardY = Math.max(ARENA_CONSTANTS.safeTopInsetPx + 8, this.cy - cardH / 2);

    const card = this.add.graphics();
    card.fillStyle(PALETTE.panelBg, 0.96);
    card.lineStyle(2, PALETTE.cyan, 0.9);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 18);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 18);

    const header = this.add
      .text(this.cx, cardY + 30, this.i18n.t('runSummary'), {
        fontFamily: FONT_FAMILY,
        fontSize: '23px',
        fontStyle: 'bold',
        color: PALETTE.whiteHex,
      })
      .setOrigin(0.5);

    const finalScore = this.computeFinalScore();
    const scoreTxt = this.add
      .text(this.cx, cardY + 72, finalScore.toLocaleString(), {
        fontFamily: FONT_FAMILY,
        fontSize: '36px',
        fontStyle: 'bold',
        color: this.run.newBestAchieved ? PALETTE.goldHex : PALETTE.cyanHex,
      })
      .setOrigin(0.5);

    const items: Phaser.GameObjects.GameObject[] = [scrim, card, header, scoreTxt];

    if (this.run.newBestAchieved) {
      const nb = this.add
        .text(this.cx, cardY + 102, `★ ${this.i18n.t('newBest')} ★`, {
          fontFamily: FONT_FAMILY,
          fontSize: '13px',
          fontStyle: 'bold',
          color: PALETTE.goldHex,
        })
        .setOrigin(0.5);
      items.push(nb);
    }

    const dustDisplayed = this.run.doubleDustClaimed
      ? this.run.finalDustAwarded * 2
      : this.run.finalDustAwarded;

    const statsRow = this.add
      .text(
        this.cx,
        cardY + 130,
        `${this.i18n.t('sector')} ${this.run.sector}   •   ${this.i18n.t('combo')} ${Math.max(1, Math.min(SCORING.maxComboMultiplier, 1 + Math.floor(this.run.bestCombo / 4)))}x   •   +${dustDisplayed} ${this.i18n.t('dust')}`,
        {
          fontFamily: FONT_FAMILY,
          fontSize: '13px',
          fontStyle: 'bold',
          color: PALETTE.whiteHex,
          align: 'center',
          wordWrap: { width: cardW - 28 },
        }
      )
      .setOrigin(0.5);
    items.push(statsRow);

    if (hasFirstRunBonus) {
      const pillY = cardY + 158;
      const pillW = cardW - 32;
      const pillBg = this.add.graphics();
      pillBg.fillStyle(PALETTE.bgMid, 0.95);
      pillBg.lineStyle(1.4, PALETTE.gold, 0.9);
      pillBg.fillRoundedRect(this.cx - pillW / 2, pillY - 12, pillW, 24, 12);
      pillBg.strokeRoundedRect(this.cx - pillW / 2, pillY - 12, pillW, 24, 12);

      const bonusTxt = this.add
        .text(
          this.cx,
          pillY,
          `★ ${this.i18n.t('firstRunStreakBonus', { n: this.run.firstRunStreakBonusDust })} ★`,
          {
            fontFamily: FONT_FAMILY,
            fontSize: '12px',
            fontStyle: 'bold',
            color: PALETTE.goldHex,
          }
        )
        .setOrigin(0.5);
      if (bonusTxt.width > pillW - 18 && bonusTxt.width > 0) {
        bonusTxt.setScale((pillW - 18) / bonusTxt.width);
      }
      items.push(pillBg, bonusTxt);
    }

    const deltaInfo = getCheapestAffordableDelta(save);
    const goalMsg = deltaInfo.canAffordAny
      ? this.i18n.t('upgradeReadyHint')
      : deltaInfo.cheapestDelta !== null
        ? this.i18n.t('nextUpgradeHint', { n: deltaInfo.cheapestDelta })
        : `${this.i18n.t('dust')}: ${save.prismDust.toLocaleString()}`;

    const goalTxt = this.add
      .text(this.cx, cardY + (hasFirstRunBonus ? 188 : 160), goalMsg, {
        fontFamily: FONT_FAMILY,
        fontSize: '13px',
        fontStyle: '600',
        color: deltaInfo.canAffordAny ? PALETTE.goldHex : PALETTE.textMuted,
      })
      .setOrigin(0.5);
    if (goalTxt.width > cardW - 32 && goalTxt.width > 0) {
      goalTxt.setScale((cardW - 32) / goalTxt.width);
    }
    items.push(goalTxt);

    let nextBtnY = cardY + (hasFirstRunBonus ? 240 : 212);
    const fullBtnW = cardW - 44;

    if (canOfferDouble) {
      const doubleUnlocksUpgrade =
        !deltaInfo.canAffordAny &&
        deltaInfo.cheapestDelta !== null &&
        this.run.finalDustAwarded >= deltaInfo.cheapestDelta;
      const doubleBtn = this.buildButton(
        {
          id: 'double_dust_ad',
          label: `${this.i18n.t('doubleDustAd')}  (+${this.run.finalDustAwarded})`,
          sublabel: doubleUnlocksUpgrade ? this.i18n.t('upgradeReadyHint') : undefined,
          bgColor: PALETTE.amber,
          borderColor: PALETTE.gold,
          textColor: '#070B18',
          onClick: () => {
            void this.handleDoubleDustAdClick();
          },
        },
        fullBtnW,
        52
      );
      doubleBtn.setPosition(this.cx, nextBtnY);
      items.push(doubleBtn);
      nextBtnY += 64;
    }

    const playAgainBtn = this.buildButton(
      {
        id: 'play_again',
        label: this.i18n.t('claimDust'),
        bgColor: PALETTE.cyan,
        borderColor: PALETTE.white,
        textColor: '#070B18',
        onClick: () => {
          void this.handlePostSummaryLaunch(false);
        },
      },
      fullBtnW,
      54
    );
    playAgainBtn.setPosition(this.cx, nextBtnY);
    items.push(playAgainBtn);

    const forgeBtn = this.buildButton(
      {
        id: 'open_forge',
        label: `${this.i18n.t('forge')} (${save.prismDust.toLocaleString()})`,
        bgColor: PALETTE.bgMid,
        borderColor: deltaInfo.canAffordAny ? PALETTE.amber : PALETTE.panelBorder,
        textColor: deltaInfo.canAffordAny ? PALETTE.goldHex : PALETTE.whiteHex,
        onClick: () => {
          this.audio.play('tap');
          this.previousModalReturn = 'summary';
          this.mode = 'forge';
          this.renderCurrentModal();
        },
      },
      fullBtnW,
      50
    );
    forgeBtn.setPosition(this.cx, nextBtnY + 62);
    if (deltaInfo.canAffordAny) {
      this.attachUpgradeReadyAffordance(forgeBtn, fullBtnW, 50);
    }
    items.push(forgeBtn);

    this.modalContainer.add(items);
  }

  private async handleDoubleDustAdClick(): Promise<void> {
    if (this.adPending || this.run.doubleDustClaimed) return;
    this.adPending = true;
    this.audio.play('tap');

    const earned = await this.bridge.requestRewardedOptIn(REWARD_IDS.DOUBLE_DUST);
    this.adPending = false;

    if (earned) {
      this.lastRewardedAtMs = performance.now();
      this.run.doubleDustClaimed = true;
      const bonus = this.run.finalDustAwarded;
      this.bridge.updateSave((draft) => {
        draft.prismDust += bonus;
        draft.lifetimeDust += bonus;
      });
      await this.bridge.saveProgress();
      this.audio.play('reward');
      this.showToast(`+${bonus} ${this.i18n.t('dust')}!`, 2.2);
      this.renderCurrentModal();
    } else {
      this.showToast(this.i18n.t('adUnavailable'), 2.4);
    }
  }

  private async handlePostSummaryLaunch(withOverdriveBoost: boolean): Promise<void> {
    if (this.adPending) return;
    this.audio.play('tap');
    await this.maybeRequestInterstitial();
    this.startNewRun(
      withOverdriveBoost,
      this.bridge.save.campaignCompleted && this.bridge.save.prestigeLevel > 0
    );
  }

  private renderForgeModal(): void {
    const save = this.bridge.save;
    const scrim = this.add.graphics();
    scrim.fillStyle(PALETTE.bgDeep, 0.84);
    scrim.fillRect(0, 0, this.viewW, this.viewH);

    const safeTop = ARENA_CONSTANTS.safeTopInsetPx;
    const availH = this.viewH - safeTop - 16;
    const panelW = Math.min(560, this.viewW - 24);
    // Reserve clean bottom strip so bottom-anchored toasts never overlap the Forge panel
    const maxPanelH = Math.max(460, availH - 42);
    const panelH = Math.min(maxPanelH, 586);
    const panelX = this.cx - panelW / 2;
    const panelY = safeTop + Math.max(4, (maxPanelH - panelH) * 0.5);

    const panel = this.add.graphics();
    panel.fillStyle(PALETTE.panelBg, 0.97);
    panel.lineStyle(2, PALETTE.panelBorder, 0.95);
    panel.fillRoundedRect(panelX, panelY, panelW, panelH, 18);
    panel.strokeRoundedRect(panelX, panelY, panelW, panelH, 18);

    const items: Phaser.GameObjects.GameObject[] = [scrim, panel];

    // Header bar (>= 44px BACK tap target) with responsive localized width clamping
    const headerY = panelY + 30;
    const availHeaderW = panelW - 128; // Between panelX + 20 and dustLabel right edge (panelX + panelW - 108)
    const title = this.add
      .text(panelX + 20, headerY, this.i18n.t('forge'), {
        fontFamily: FONT_FAMILY,
        fontSize: '20px',
        fontStyle: 'bold',
        color: PALETTE.whiteHex,
      })
      .setOrigin(0, 0.5);

    const dustLabel = this.add
      .text(panelX + panelW - 108, headerY, `${this.i18n.t('dust')}: ${save.prismDust.toLocaleString()}`, {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        fontStyle: 'bold',
        color: PALETTE.goldHex,
      })
      .setOrigin(1, 0.5);

    // Clamp dustLabel first for 5+ digit balances & long localized labels (e.g. French POUSSIÈRE),
    // then clamp title cleanly against dustLabel's rendered width so PRISMASCHMIEDE never collides on 390px!
    const maxDustW = Math.max(96, availHeaderW * 0.46);
    if (dustLabel.width > maxDustW && dustLabel.width > 0) {
      dustLabel.setScale(maxDustW / dustLabel.width);
    }
    const maxTitleW = Math.max(80, availHeaderW - dustLabel.displayWidth - 12);
    if (title.width > maxTitleW && title.width > 0) {
      title.setScale(maxTitleW / title.width);
    }

    const backBtn = this.buildButton(
      {
        id: 'forge_back',
        label: this.i18n.t('close'),
        bgColor: PALETTE.bgMid,
        borderColor: PALETTE.panelBorder,
        textColor: PALETTE.whiteHex,
        onClick: () => {
          this.audio.play('tap');
          if (this.previousModalReturn === 'summary') {
            this.showSummaryModal();
          } else {
            this.enterTitleMode();
          }
        },
      },
      84,
      44
    );
    backBtn.setPosition(panelX + panelW - 56, headerY);
    items.push(title, dustLabel, backBtn);

    // 5 Upgrade rows dynamically fitted to panelH
    const rowsTop = panelY + 60;
    const footerReserved = 116;
    const rowsAvail = Math.max(240, panelH - 64 - footerReserved);
    const rowH = Math.min(66, Math.floor((rowsAvail - 20) / UPGRADE_DEFS.length));
    const rowGap = Math.max(4, Math.floor((rowsAvail - rowH * UPGRADE_DEFS.length) / 5));

    UPGRADE_DEFS.forEach((def: UpgradeDefinition, idx: number) => {
      const y = rowsTop + idx * (rowH + rowGap);
      const lvl = save.upgrades[def.saveKey];
      const cost = getUpgradeCost(def, lvl);
      const canBuy = cost !== null && save.prismDust >= cost;

      const rowGfx = this.add.graphics();
      rowGfx.fillStyle(PALETTE.bgMid, 0.88);
      rowGfx.lineStyle(1.4, canBuy ? def.accentHex : PALETTE.panelBorder, 0.85);
      rowGfx.fillRoundedRect(panelX + 14, y, panelW - 28, rowH, 12);
      rowGfx.strokeRoundedRect(panelX + 14, y, panelW - 28, rowH, 12);

      // Accent strip
      rowGfx.fillStyle(def.accentHex, 0.9);
      rowGfx.fillRoundedRect(panelX + 14, y + 6, 5, rowH - 12, 3);

      const maxRowTextW = panelW - 165;
      const nameTxt = this.add
        .text(panelX + 28, y + rowH * 0.3, `${this.i18n.t(def.nameKey)}  (${lvl}/${def.maxLevel})`, {
          fontFamily: FONT_FAMILY,
          fontSize: rowH < 54 ? '13px' : '15px',
          fontStyle: 'bold',
          color: PALETTE.whiteHex,
        })
        .setOrigin(0, 0.5);
      if (nameTxt.width > maxRowTextW && nameTxt.width > 0) {
        nameTxt.setScale(maxRowTextW / nameTxt.width);
      }

      const descTxt = this.add
        .text(panelX + 28, y + rowH * 0.72, this.i18n.t(def.descKey), {
          fontFamily: FONT_FAMILY,
          fontSize: rowH < 54 ? '11px' : '12px',
          color: PALETTE.textMuted,
        })
        .setOrigin(0, 0.5);
      if (descTxt.width > maxRowTextW && descTxt.width > 0) {
        descTxt.setScale(maxRowTextW / descTxt.width);
      }

      const buyBtnW = 104;
      const buyBtnH = Math.max(44, rowH - 10);
      const buyBtn = this.buildButton(
        {
          id: `buy_${def.id}`,
          label: cost === null ? this.i18n.t('maxed') : `${cost}`,
          sublabel: cost === null ? undefined : this.i18n.t('dust'),
          bgColor: cost === null ? PALETTE.bgDeep : canBuy ? PALETTE.amber : PALETTE.panelBg,
          borderColor: cost === null ? PALETTE.panelBorder : canBuy ? PALETTE.gold : PALETTE.panelBorder,
          textColor: cost === null ? PALETTE.textMuted : canBuy ? '#070B18' : PALETTE.textMuted,
          disabled: !canBuy,
          onClick: () => {
            void this.purchaseUpgrade(def);
          },
        },
        buyBtnW,
        buyBtnH
      );
      buyBtn.setPosition(panelX + panelW - 22 - buyBtnW / 2, y + rowH * 0.5);

      items.push(rowGfx, nameTxt, descTxt, buyBtn);
    });

    // Accessibility settings toggles (>= 44px tap targets; Visual only — NEVER audio override!)
    const toggleY = panelY + panelH - 86;
    const toggleW = (panelW - 40) / 2;
    const rmBtn = this.buildButton(
      {
        id: 'toggle_rm',
        label: `${this.i18n.t('reducedMotion')}: ${this.i18n.t(save.settings.reducedMotion ? 'on' : 'off')}`,
        bgColor: PALETTE.bgMid,
        borderColor: save.settings.reducedMotion ? PALETTE.cyan : PALETTE.panelBorder,
        textColor: PALETTE.whiteHex,
        onClick: () => {
          this.audio.play('tap');
          this.bridge.updateSave((d) => {
            d.settings.reducedMotion = !d.settings.reducedMotion;
          });
          void this.bridge.saveProgress();
          this.renderCurrentModal();
        },
      },
      toggleW,
      44
    );
    rmBtn.setPosition(panelX + 16 + toggleW / 2, toggleY);

    const hcBtn = this.buildButton(
      {
        id: 'toggle_hc',
        label: `${this.i18n.t('highContrast')}: ${this.i18n.t(save.settings.highContrastLines ? 'on' : 'off')}`,
        bgColor: PALETTE.bgMid,
        borderColor: save.settings.highContrastLines ? PALETTE.cyan : PALETTE.panelBorder,
        textColor: PALETTE.whiteHex,
        onClick: () => {
          this.audio.play('tap');
          this.bridge.updateSave((d) => {
            d.settings.highContrastLines = !d.settings.highContrastLines;
          });
          void this.bridge.saveProgress();
          this.renderCurrentModal();
        },
      },
      toggleW,
      44
    );
    hcBtn.setPosition(panelX + panelW - 16 - toggleW / 2, toggleY);
    items.push(rmBtn, hcBtn);

    // Pre-run Launch Bar: Always unblocked LAUNCH ORBIT + optional OVERDRIVE LAUNCH (AD) after Run #1
    const launchY = panelY + panelH - 33;
    if (save.runsCompleted >= 1) {
      const halfW = (panelW - 40) / 2;
      const launchBtn = this.buildButton(
        {
          id: 'launch_std',
          label: this.i18n.t('launch'),
          bgColor: PALETTE.cyan,
          borderColor: PALETTE.white,
          textColor: '#070B18',
          onClick: () => {
            this.audio.play('tap');
            this.startNewRun(false, save.campaignCompleted && save.prestigeLevel > 0);
          },
        },
        halfW,
        50
      );
      launchBtn.setPosition(panelX + 16 + halfW / 2, launchY);

      const boostBtn = this.buildButton(
        {
          id: 'launch_overdrive_ad',
          label: this.i18n.t('overdriveAd'),
          bgColor: PALETTE.amber,
          borderColor: PALETTE.gold,
          textColor: '#070B18',
          onClick: () => {
            void this.handleOverdriveLaunchAdClick();
          },
        },
        halfW,
        50
      );
      boostBtn.setPosition(panelX + panelW - 16 - halfW / 2, launchY);
      items.push(launchBtn, boostBtn);
    } else {
      const launchBtn = this.buildButton(
        {
          id: 'launch_std',
          label: this.i18n.t('launch'),
          bgColor: PALETTE.cyan,
          borderColor: PALETTE.white,
          textColor: '#070B18',
          onClick: () => {
            this.audio.play('tap');
            this.startNewRun(false, false);
          },
        },
        panelW - 32,
        50
      );
      launchBtn.setPosition(this.cx, launchY);
      items.push(launchBtn);
    }

    this.modalContainer.add(items);
  }

  private async purchaseUpgrade(def: UpgradeDefinition): Promise<void> {
    const lvl = this.bridge.save.upgrades[def.saveKey];
    const cost = getUpgradeCost(def, lvl);
    if (cost === null || this.bridge.save.prismDust < cost) return;

    this.bridge.updateSave((draft) => {
      draft.prismDust -= cost;
      draft.upgrades[def.saveKey] = Math.min(def.maxLevel, draft.upgrades[def.saveKey] + 1);
    });
    this.audio.play('upgrade');
    this.bridge.logCoreEvent('upgrade_purchased', {
      upgrade: def.id,
      level: this.bridge.save.upgrades[def.saveKey],
      cost,
    });
    await this.bridge.saveProgress();
    this.renderCurrentModal();
  }

  private async handleOverdriveLaunchAdClick(): Promise<void> {
    if (this.adPending) return;
    this.adPending = true;
    this.audio.play('tap');

    const earned = await this.bridge.requestRewardedOptIn(REWARD_IDS.OVERDRIVE_START);
    this.adPending = false;

    if (earned) {
      this.lastRewardedAtMs = performance.now();
      this.audio.play('reward');
      this.startNewRun(true, this.bridge.save.campaignCompleted && this.bridge.save.prestigeLevel > 0);
    } else {
      this.showToast(this.i18n.t('adUnavailable'), 2.4);
    }
  }

  private renderCampaignCompleteModal(): void {
    const scrim = this.add.graphics();
    scrim.fillStyle(PALETTE.bgDeep, 0.82);
    scrim.fillRect(0, 0, this.viewW, this.viewH);

    const cardW = Math.min(440, this.viewW - 28);
    const cardH = 340;
    const cardX = this.cx - cardW / 2;
    const cardY = Math.max(ARENA_CONSTANTS.safeTopInsetPx + 12, this.cy - cardH / 2);

    const card = this.add.graphics();
    card.fillStyle(PALETTE.panelBg, 0.97);
    card.lineStyle(2.5, PALETTE.gold, 1);
    card.fillRoundedRect(cardX, cardY, cardW, cardH, 18);
    card.strokeRoundedRect(cardX, cardY, cardW, cardH, 18);

    const headline = this.add
      .text(this.cx, cardY + 38, this.i18n.t('complete'), {
        fontFamily: FONT_FAMILY,
        fontSize: '23px',
        fontStyle: 'bold',
        color: PALETTE.goldHex,
        align: 'center',
        wordWrap: { width: cardW - 32 },
      })
      .setOrigin(0.5);

    const subhead = this.add
      .text(this.cx, cardY + 80, this.i18n.t('completeSub'), {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        fontStyle: '600',
        color: PALETTE.whiteHex,
        align: 'center',
        wordWrap: { width: cardW - 36 },
      })
      .setOrigin(0.5);

    const finalScore = this.computeFinalScore();
    const metrics = this.add
      .text(
        this.cx,
        cardY + 132,
        `${this.i18n.t('score')}: ${finalScore.toLocaleString()}   •   +${this.run.finalDustAwarded} ${this.i18n.t('dust')}`,
        {
          fontFamily: FONT_FAMILY,
          fontSize: '15px',
          fontStyle: 'bold',
          color: PALETTE.cyanHex,
        }
      )
      .setOrigin(0.5);

    const btnW = cardW - 44;
    const prestigeBtn = this.buildButton(
      {
        id: 'enter_prestige',
        label: this.i18n.t('enterPrestige'),
        bgColor: PALETTE.gold,
        borderColor: PALETTE.white,
        textColor: '#070B18',
        onClick: () => {
          this.audio.play('overdrive');
          this.bridge.updateSave((d) => {
            d.prestigeLevel = Math.max(1, d.prestigeLevel + (this.run.prestigeRun ? 1 : 0));
          });
          void this.bridge.saveProgress();
          this.bridge.logCoreEvent('prestige_entered', {
            prestigeLevel: this.bridge.save.prestigeLevel,
          });
          // Seamless continuation straight into Sector 13+ Endless Prestige!
          // Reset already-banked Sectors 1-12 Dust/shatter counters so finalizeRun only credits incremental Sector 13+ earnings
          this.run.rawDust = 0;
          this.run.shatters = 0;
          this.run.motesCollected = 0;
          this.run.supernovaCollected = 0;
          this.run.finalDustAwarded = 0;
          this.bankedPlaytimeSec = this.run.elapsedSec;
          this.run.prestigeRun = true;
          this.run.sector = 13;
          this.run.sectorElapsedSec = 0;
          this.run.active = true;
          this.run.shields = Math.max(this.run.shields, this.run.maxShields);
          this.run.invulnMs = 2200;
          this.mode = 'playing';
          this.clearModal();
          this.hudContainer.setVisible(true);
          if (this.toastContainer.visible) {
            this.layoutToast();
          }
          this.showBanner(
            `${this.i18n.t('prestigeBadge', { n: Math.max(1, this.bridge.save.prestigeLevel) })} — ${this.i18n.t('sector')} 13`,
            PALETTE.goldHex,
            2.1
          );
          this.bridge.setTelemetryState('mode', this.mode);
        },
      },
      btnW,
      54
    );
    prestigeBtn.setPosition(this.cx, cardY + 206);

    const forgeBtn = this.buildButton(
      {
        id: 'victory_forge',
        label: this.i18n.t('returnForge'),
        bgColor: PALETTE.bgMid,
        borderColor: PALETTE.cyan,
        textColor: PALETTE.whiteHex,
        onClick: () => {
          void this.handleCampaignReturnToForge();
        },
      },
      btnW,
      52
    );
    forgeBtn.setPosition(this.cx, cardY + 274);

    this.modalContainer.add([scrim, card, headline, subhead, metrics, prestigeBtn, forgeBtn]);
  }

  private async handleCampaignReturnToForge(): Promise<void> {
    if (this.adPending) return;
    this.audio.play('tap');
    await this.maybeRequestInterstitial();
    this.previousModalReturn = 'title';
    this.mode = 'forge';
    this.renderCurrentModal();
  }

  private async maybeRequestInterstitial(): Promise<void> {
    const save = this.bridge.save;
    // runsCompleted and sessionRunsCompleted have already been incremented for the run that just ended,
    // so <= 1 properly skips showing an interstitial after the player's first run.
    if (MONETIZATION_CONFIG.skipFirstRun && save.runsCompleted <= 1) return;
    if (this.sessionRunsCompleted <= 1) return;
    if (this.lastRunDurationSec < MONETIZATION_CONFIG.minRunDurationSec) return;
    if (performance.now() - this.lastRewardedAtMs < MONETIZATION_CONFIG.postRewardedGraceMs) return;

    this.adPending = true;
    try {
      await this.bridge.requestInterstitialAtTransition();
    } finally {
      this.adPending = false;
    }
  }

  // =========================================================================
  // RUN INITIALIZATION & CORE GAMEPLAY LOOP
  // =========================================================================

  private clearActiveEntities(): void {
    for (const m of this.motes) {
      m.active = false;
      m.sprite.setVisible(false);
    }
    for (const h of this.hazards) {
      h.active = false;
      h.sprite.setVisible(false);
    }
    for (const p of this.particles) {
      p.active = false;
      p.sprite.setVisible(false);
    }
    for (const ft of this.floatingTexts) {
      ft.active = false;
      ft.text.setVisible(false);
    }
    if (this.boss) {
      for (const lock of this.boss.locks) {
        lock.sprite.destroy();
      }
      this.boss = null;
    }
    this.shockwaves = [];
  }

  private startNewRun(withOverdriveBoost: boolean, prestigeMode: boolean): void {
    this.clearModal();
    this.clearActiveEntities();

    const save = this.bridge.save;
    const shieldMetrics = getShieldCoreMetrics(save.upgrades.shieldCore);
    const phaseMetrics = getStartingPhaseMetrics(save.upgrades.startingPhase);

    this.run = this.createEmptyRunState();
    this.run.active = true;
    this.run.runStartMs = performance.now();
    this.run.shields = shieldMetrics.maxShieldCharges;
    this.run.maxShields = shieldMetrics.maxShieldCharges;
    this.run.shieldRechargeTimerSec = shieldMetrics.autoRechargeSec;
    this.run.permanentTier = phaseMetrics.startTier;
    this.run.activeTier = phaseMetrics.startTier;
    this.run.evoXp = phaseMetrics.startEvoXp;
    this.run.overdriveMeter = phaseMetrics.startOverdrive;
    this.run.prestigeRun = prestigeMode;
    this.run.sector = prestigeMode ? 13 : 1;

    if (withOverdriveBoost) {
      this.run.overdriveStartBoostUsed = true;
      const boostedTier = Math.min(3, Math.max(2, this.run.permanentTier + (this.run.permanentTier >= 2 ? 1 : 0))) as
        | 1
        | 2
        | 3;
      this.run.permanentTier = boostedTier;
      this.run.activeTier = boostedTier;
      const tierReq = EVOLUTION_TIERS[boostedTier - 1].evoXpRequired ?? 0;
      this.run.evoXp = Math.max(this.run.evoXp, tierReq);
      this.run.overdriveMeter = Math.max(50, this.run.overdriveMeter);
      this.run.overdriveBoostScoreSec = 30;
    }

    // Start on Outer Ring so the player's very first tap snaps Inward for a juicy Magnet Surge!
    this.activeRing = 1;
    this.currentRadiusNorm = 1.0;
    this.snapFromNorm = 1.0;
    this.snapToNorm = 1.0;
    this.snapProgress = 1.0;
    this.snapCooldownMs = 0;
    this.snapBufferMs = 0;
    this.magnetSurgeLeftMs = 0;
    this.chordBeamLeftMs = 0;
    this.chordCooldownMs = 0;
    this.snapCountInRun = 0;
    this.orbitAngle = -Math.PI * 0.5;
    this.phaseDriftVel = 0;
    this.ftueStep = this.run.sector === 1 ? 0 : 3;
    this.spawnTimerMs = 1100;
    this.moteSpawnTimerMs = 500;
    this.lethalSlowMoLeftMs = 0;

    this.bankedPlaytimeSec = 0;
    this.mode = 'playing';
    this.manualPaused = false;
    this.pauseScrimContainer.setVisible(false);
    this.hudContainer.setVisible(true);
    this.hudCueText.setVisible(true);
    this.hudCueText.setText(this.i18n.t('tapCue'));
    if (this.toastContainer.visible) {
      this.layoutToast();
    }

    this.bridge.logCoreEvent('run_start', {
      sector: this.run.sector,
      prestige: this.run.prestigeRun,
      overdriveBoost: withOverdriveBoost,
    });
    this.bridge.setTelemetryState('mode', this.mode);
    this.bridge.setTelemetryState('sector', this.run.sector);

    const secCfg = getSectorConfig(this.run.sector, save.prestigeLevel);
    this.showBanner(
      `${this.i18n.t('sector')} ${this.run.sector} — ${this.i18n.t(secCfg.nameKey)}`,
      PALETTE.cyanHex,
      1.6
    );
  }

  private getActivePolarity(): Polarity {
    return this.activeRing === 0 ? 'cyan' : 'amber';
  }

  private getComboMultiplier(): number {
    return Math.min(SCORING.maxComboMultiplier, 1 + Math.floor(this.run.comboCount / 4));
  }

  private getCurrentSectorConfig(): SectorDefinition {
    return getSectorConfig(this.run.sector, this.bridge.save.prestigeLevel);
  }

  private requestRingSnap(): void {
    if (this.snapCooldownMs > 0) {
      this.snapBufferMs = KINEMATICS.ringSnapInputBufferMs;
      return;
    }
    this.executeRingSnap();
  }

  private executeRingSnap(): void {
    const prevRing = this.activeRing;
    this.activeRing = prevRing === 0 ? 1 : 0;
    this.snapFromNorm = this.currentRadiusNorm;
    this.snapToNorm = this.activeRing === 0 ? ARENA_CONSTANTS.innerToOuterRatio : 1.0;
    this.snapProgress = 0;
    this.snapCooldownMs = KINEMATICS.ringSnapCooldownMs;
    this.snapBufferMs = 0;
    this.snapStretch = 1.0;
    this.snapCountInRun += 1;

    if (this.snapCountInRun >= 2 && this.run.elapsedSec > 4) {
      this.hudCueText.setVisible(false);
    }

    if (this.activeRing === 1) {
      // Inner -> Outer: CENTRIFUGAL SHOCKWAVE
      this.audio.play('snapOut');
      this.triggerCentrifugalShockwave();
    } else {
      // Outer -> Inner: CENTRIPETAL MAGNET SURGE
      this.audio.play('snapIn');
      this.triggerCentripetalMagnetSurge();
    }

    // Check near-miss graze opportunities right at snap instant
    this.evaluateSnapGrazes();
  }

  private getActiveSatellitePositions(): Array<{ angle: number; xNorm: number; yNorm: number }> {
    const tierDef = EVOLUTION_TIERS[this.run.activeTier - 1];
    const count = this.mode === 'title' ? 2 : tierDef.satelliteCount;
    const positions: Array<{ angle: number; xNorm: number; yNorm: number }> = [];
    for (let i = 0; i < count; i++) {
      const a = this.orbitAngle + (i * Math.PI * 2) / count;
      const r =
        this.run.activeTier === 5 && i % 2 === 1
          ? this.activeRing === 1
            ? ARENA_CONSTANTS.innerToOuterRatio
            : 1.0
          : this.currentRadiusNorm;
      positions.push({
        angle: a,
        xNorm: Math.cos(a) * r,
        yNorm: Math.sin(a) * r,
      });
    }
    return positions;
  }

  private triggerCentrifugalShockwave(): void {
    const save = this.bridge.save;
    const swMetrics = getShockwaveMetrics(save.upgrades.shockwaveForce);
    const tierDef = EVOLUTION_TIERS[this.run.activeTier - 1];
    const blastRadiusNorm = swMetrics.radiusRatio * tierDef.shockwaveRadiusMult * 1.45;
    const knockbackNorm = (swMetrics.knockbackPxAtRef / ARENA_CONSTANTS.referenceOuterRadiusPx) * 1.1;

    const sats = this.getActiveSatellitePositions();
    let shatteredCount = 0;

    for (const sat of sats) {
      this.spawnRingFx(sat.xNorm, sat.yNorm, 0.06, blastRadiusNorm, PALETTE.amber, 0.28, false);
      this.spawnSparkBurst(sat.xNorm, sat.yNorm, PALETTE.amber, 6, 1.3);

      for (const h of this.hazards) {
        if (!h.active || h.kind === 'harmonic_gate' || h.kind === 'gravity_well' || h.kind === 'solar_anchor') {
          continue;
        }
        if (h.kind === 'radial_sweep' || h.kind === 'eclipse_ring') continue;

        const hx = Math.cos(h.angle) * h.rNorm;
        const hy = Math.sin(h.angle) * h.rNorm;
        const dist = Math.hypot(hx - sat.xNorm, hy - sat.yNorm);

        if (dist <= blastRadiusNorm + 0.14) {
          // Outward Shockwave damages Void hazards, Splitters, Hunters, and mismatched Polarized barriers
          h.hp -= swMetrics.damage;
          h.rNorm += knockbackNorm * 0.65;
          if (h.hp <= 0) {
            this.shatterHazard(h, true);
            shatteredCount += 1;
          } else {
            this.spawnSparkBurst(hx, hy, PALETTE.amber, 5, 1.1);
          }
        }
      }

      // Damage Boss Armor Locks within shockwave reach
      this.damageBossLocksNear(sat.xNorm, sat.yNorm, blastRadiusNorm + 0.22, swMetrics.damage, 'amber');
    }

    if (shatteredCount > 0) {
      this.applyHitStop(PULSE_MATH.shockwaveHitStopMs);
      this.addScreenShake(shatteredCount > 1 ? 6 : 3.5);
    }
  }

  private triggerCentripetalMagnetSurge(): void {
    const save = this.bridge.save;
    const magMetrics = getMagnetMetrics(save.upgrades.magnetRadius);
    const tierDef = EVOLUTION_TIERS[this.run.activeTier - 1];
    const surgeRadiusNorm = magMetrics.activeSurgeRadiusRatio * tierDef.magnetRadiusMult;

    this.magnetSurgeLeftMs = PULSE_MATH.magnetDurationMs;

    const sats = this.getActiveSatellitePositions();
    for (const sat of sats) {
      this.spawnRingFx(sat.xNorm, sat.yNorm, Math.min(0.65, surgeRadiusNorm * 0.55), 0.04, PALETTE.cyan, 0.3, true);
      this.spawnSparkBurst(sat.xNorm, sat.yNorm, PALETTE.cyan, 5, 0.9);
    }

    // Activate curved magnet pull on all motes within surge reach
    const hasGravityWell = this.hazards.some((h) => h.active && h.kind === 'gravity_well');
    const gravityMult = hasGravityWell ? 1.3 : 1.0;

    for (const m of this.motes) {
      if (!m.active) continue;
      const mx = Math.cos(m.angle) * m.rNorm;
      const my = Math.sin(m.angle) * m.rNorm;

      let within = false;
      for (const sat of sats) {
        if (Math.hypot(mx - sat.xNorm, my - sat.yNorm) <= surgeRadiusNorm) {
          within = true;
          break;
        }
      }
      if (within) {
        m.pulling = true;
        m.pullSpeedNorm =
          (PULSE_MATH.bezierPullSpeedStartPxPerSec / ARENA_CONSTANTS.referenceOuterRadiusPx) *
          magMetrics.pullSpeedMult *
          gravityMult;
      }
    }

    // Inward snap (Cyan polarity) also resonates with nearby Cyan Boss Armor Locks
    for (const sat of sats) {
      this.damageBossLocksNear(sat.xNorm, sat.yNorm, 0.42, 0.85, 'cyan');
    }
  }

  private evaluateSnapGrazes(): void {
    const sats = this.getActiveSatellitePositions();
    const grazeBandNorm = Phaser.Math.Clamp(
      COLLISION_MATH.grazeHaloRatio,
      COLLISION_MATH.grazeHaloMinPx / Math.max(120, this.outerRadius),
      COLLISION_MATH.grazeHaloMaxPx / Math.max(120, this.outerRadius)
    );
    const hurtNorm = COLLISION_MATH.facetVisualRadiusRatio * COLLISION_MATH.hurtboxScaleOfVisual;

    for (const h of this.hazards) {
      if (!h.active || h.telegraphLeft > 0 || h.grazeCooldownMs > 0) continue;
      if (
        h.kind === 'harmonic_gate' ||
        h.kind === 'gravity_well' ||
        h.kind === 'solar_anchor' ||
        h.kind === 'radial_sweep' ||
        h.kind === 'eclipse_ring'
      ) {
        continue;
      }

      const hx = Math.cos(h.angle) * h.rNorm;
      const hy = Math.sin(h.angle) * h.rNorm;

      for (const sat of sats) {
        const dist = Math.hypot(hx - sat.xNorm, hy - sat.yNorm);
        if (dist > hurtNorm + 0.04 && dist <= hurtNorm + 0.09 + grazeBandNorm * 1.45) {
          this.triggerGraze(h, sat.xNorm, sat.yNorm, hx, hy);
          break;
        }
      }
    }
  }

  private triggerGraze(
    h: HazardEntity,
    sx: number,
    sy: number,
    hx: number,
    hy: number
  ): void {
    h.grazeCooldownMs = COLLISION_MATH.grazePerHazardCooldownMs;
    this.run.grazes += 1;
    this.addCombo(SCORING.comboGains.grazeSnap);
    this.addScore(SCORING.baseScore.grazeSnap);
    this.addEvoXp(SCORING.evoXp.grazeSnap);
    this.addOverdrive(SCORING.overdriveGains.grazeSnap);
    this.audio.play('graze', 1 + Math.min(0.4, this.run.comboCount * 0.015));

    const midX = (sx + hx) * 0.5;
    const midY = (sy + hy) * 0.5;
    this.spawnSparkBurst(midX, midY, PALETTE.gold, 8, 1.4);
    this.spawnFloatingText(midX, midY, this.i18n.t('graze'), PALETTE.goldHex);

    // Tier 4 Hex Lattice passive: Graze Snaps transmute nearby Void shards into Supernova Motes!
    if (this.run.activeTier >= 4 && (h.kind === 'void_drifter' || h.kind === 'void_micro')) {
      this.spawnMoteAt(h.angle, h.rNorm, true, 'amber');
      h.active = false;
      h.sprite.setVisible(false);
    }

    this.igniteRefractiveChords();
  }

  private igniteRefractiveChords(): void {
    if (this.run.activeTier < CHORD_MATH.minEvolutionTier) return;
    if (this.chordCooldownMs > 0) return;

    const bonus = CHORD_MATH.tierDurationBonusMs[this.run.activeTier - 1] ?? 0;
    this.chordBeamLeftMs = CHORD_MATH.baseDurationMs + bonus;
    this.chordCooldownMs = CHORD_MATH.internalCooldownMs;
    this.chordHitIds.clear();
  }

  // =========================================================================
  // MAIN FRAME UPDATE
  // =========================================================================

  public override update(_time: number, rawDeltaMs: number): void {
    // Hard freeze when YouTube Playables onPause is active or manual pause is engaged
    if (this.systemPaused || this.manualPaused) {
      return;
    }

    const clampedMs = Math.min(50, rawDeltaMs);
    this.globalTimeSec += clampedMs * 0.001;

    // Update toast & banner timers even in modals
    if (this.toastTimer > 0) {
      this.toastTimer -= clampedMs * 0.001;
      if (this.toastTimer <= 0) {
        this.toastContainer.setVisible(false);
      }
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= clampedMs * 0.001;
      if (this.bannerTimer <= 0.35) {
        this.bannerText.setAlpha(Math.max(0, this.bannerTimer / 0.35));
      }
      if (this.bannerTimer <= 0) {
        this.bannerText.setVisible(false);
      }
    }

    // Visual-only attract orbit on Title / Forge / Summary
    if (this.mode !== 'playing') {
      this.orbitAngle = Phaser.Math.Angle.Wrap(this.orbitAngle + clampedMs * 0.001 * 0.95);
      this.currentRadiusNorm = 1.0;
      this.updateParticlesAndFx(clampedMs * 0.001);
      this.renderObservatory(clampedMs * 0.001);
      return;
    }

    // Hit-stop freeze frames (visual sparks still simmer!)
    if (this.run.hitStopMs > 0) {
      this.run.hitStopMs = Math.max(0, this.run.hitStopMs - clampedMs);
      this.updateParticlesAndFx(clampedMs * 0.00035);
      this.renderObservatory(clampedMs * 0.001);
      return;
    }

    // Lethal slow-mo climax before Revive Offer / Summary
    if (this.lethalSlowMoLeftMs > 0) {
      this.lethalSlowMoLeftMs -= clampedMs;
      const slowDt = (clampedMs * 0.001) * COLLISION_MATH.lethalSlowMoTimeScale;
      this.updateParticlesAndFx(slowDt);
      this.renderObservatory(slowDt);
      if (this.lethalSlowMoLeftMs <= 0) {
        this.onLethalSlowMoFinished();
      }
      return;
    }

    const dt = clampedMs * 0.001;
    this.updateGameplaySimulation(dt, clampedMs);
    this.updateParticlesAndFx(dt);
    this.renderObservatory(dt);
    this.updateHudReadouts();
  }

  private updateGameplaySimulation(dt: number, dtMs: number): void {
    const save = this.bridge.save;
    const secCfg = this.getCurrentSectorConfig();

    this.run.elapsedSec += dt;
    this.run.sectorElapsedSec += dt;

    if (this.run.invulnMs > 0) {
      this.run.invulnMs = Math.max(0, this.run.invulnMs - dtMs);
    }
    if (this.snapCooldownMs > 0) {
      this.snapCooldownMs = Math.max(0, this.snapCooldownMs - dtMs);
      if (this.snapCooldownMs === 0 && this.snapBufferMs > 0) {
        this.executeRingSnap();
      }
    }
    if (this.snapBufferMs > 0) {
      this.snapBufferMs = Math.max(0, this.snapBufferMs - dtMs);
    }
    if (this.magnetSurgeLeftMs > 0) {
      this.magnetSurgeLeftMs = Math.max(0, this.magnetSurgeLeftMs - dtMs);
    }
    if (this.chordBeamLeftMs > 0) {
      this.chordBeamLeftMs = Math.max(0, this.chordBeamLeftMs - dtMs);
    }
    if (this.chordCooldownMs > 0) {
      this.chordCooldownMs = Math.max(0, this.chordCooldownMs - dtMs);
    }
    if (this.run.solarAnchorBuffSec > 0) {
      this.run.solarAnchorBuffSec = Math.max(0, this.run.solarAnchorBuffSec - dt);
    }
    if (this.run.overdriveBoostScoreSec > 0) {
      this.run.overdriveBoostScoreSec = Math.max(0, this.run.overdriveBoostScoreSec - dt);
    }

    // Shield Core auto-recharge
    const shieldMetrics = getShieldCoreMetrics(save.upgrades.shieldCore);
    if (shieldMetrics.autoRechargeSec > 0 && this.run.shields < this.run.maxShields) {
      this.run.shieldRechargeTimerSec -= dt;
      if (this.run.shieldRechargeTimerSec <= 0) {
        this.run.shields += 1;
        this.run.shieldRechargeTimerSec = shieldMetrics.autoRechargeSec;
        this.audio.play('upgrade', 1.15);
        this.spawnRingFx(0, 0, 0.12, 0.55, PALETTE.cyan, 0.35, false);
        this.spawnFloatingText(0, -0.35, `+1 ${this.i18n.t('shield')}`, PALETTE.cyanHex);
      }
    }

    // Combo decay timer
    if (this.run.comboCount > 0) {
      this.run.comboTimerSec -= dt;
      if (this.run.comboTimerSec <= 0) {
        this.run.comboCount = 0;
      }
    }

    // Hyper-Prism Crown Overdrive timer
    if (this.run.overdriveActiveSec > 0) {
      this.run.overdriveActiveSec -= dt;
      if (this.run.overdriveActiveSec <= 0) {
        this.run.overdriveActiveSec = 0;
        this.run.overdriveMeter = 0;
        this.run.activeTier = this.run.permanentTier;
        this.run.invulnMs = Math.max(this.run.invulnMs, SCORING.overdriveExitInvulnMs);
        this.spawnRingFx(0, 0, 0.2, 1.35, PALETTE.gold, 0.35, false);
      }
    }

    // Orbital kinematics + optional phase drift
    const baseRingSpeed =
      this.activeRing === 0
        ? KINEMATICS.innerRingBaseAngularSpeedRadPerSec
        : KINEMATICS.outerRingBaseAngularSpeedRadPerSec;
    const sectorSpeed = Math.min(
      KINEMATICS.maxBaseAngularSpeedRadPerSec,
      baseRingSpeed + secCfg.angularSpeedBonusRad
    );

    const driftInput =
      (this.keyRightHeld ? 1 : 0) -
      (this.keyLeftHeld ? 1 : 0) +
      (this.pointerDragActive ? this.pointerAngleBias : 0);

    if (Math.abs(driftInput) > 0.05) {
      const targetVel = Phaser.Math.Clamp(driftInput, -1, 1) * KINEMATICS.phaseDriftMaxDeltaRadPerSec;
      this.phaseDriftVel = Phaser.Math.Linear(
        this.phaseDriftVel,
        targetVel,
        Math.min(1, KINEMATICS.phaseDriftAcceleration * dt)
      );
    } else {
      this.phaseDriftVel *= Math.exp(-KINEMATICS.phaseDriftDamping * dt);
    }

    this.orbitAngle = Phaser.Math.Angle.Wrap(
      this.orbitAngle + (sectorSpeed + this.phaseDriftVel) * dt
    );

    // Elastic ring snap interpolation (Back.easeOut)
    if (this.snapProgress < 1) {
      this.snapProgress = Math.min(1, this.snapProgress + dtMs / KINEMATICS.ringSnapDurationMs);
      const eased = Phaser.Math.Easing.Back.Out(this.snapProgress);
      this.currentRadiusNorm = Phaser.Math.Linear(this.snapFromNorm, this.snapToNorm, eased);
    } else {
      this.currentRadiusNorm = this.activeRing === 0 ? ARENA_CONSTANTS.innerToOuterRatio : 1.0;
    }
    this.snapStretch = Math.max(0, this.snapStretch - dt * 6.5);

    // Scripted FTUE first 5 seconds for zero-text instant hook
    this.updateFtueAndSpawners(dtMs, secCfg);

    // Update entities & collisions
    const sats = this.getActiveSatellitePositions();
    this.updateMotes(dt, sats);
    this.updateHazards(dt, dtMs, sats);
    this.updateChordBeamSlicing(sats);
    this.updateBoss(dt, dtMs, sats);

    // Sector progression check (non-boss sectors clear on duration; boss sectors clear when boss falls)
    if (!secCfg.isBossSector) {
      if (this.run.sectorElapsedSec >= secCfg.durationSec) {
        this.advanceSector();
      }
    } else if (!this.boss && secCfg.bossSpec) {
      this.spawnBoss(secCfg.bossSpec);
    }
  }

  private updateFtueAndSpawners(dtMs: number, secCfg: SectorDefinition): void {
    // Scripted 5-second FTUE in Sector 1
    if (this.ftueStep === 0 && this.run.elapsedSec >= 0.25) {
      this.ftueStep = 1;
      for (let i = 0; i < 8; i++) {
        const a = this.orbitAngle + 0.55 + i * 0.28;
        this.spawnMoteAt(a, ARENA_CONSTANTS.innerToOuterRatio, false, 'cyan');
      }
    } else if (this.ftueStep === 1 && this.run.elapsedSec >= 2.6) {
      this.ftueStep = 2;
      // 1 slow telegraphed Void Crystal + 4 Outer Ring motes -> outward snap shatters & triggers Tier 2!
      this.spawnHazardFromPool('void_crystal_slow', secCfg, this.orbitAngle + 1.15);
      for (let i = 0; i < 4; i++) {
        this.spawnMoteAt(this.orbitAngle + 0.8 + i * 0.36, 1.0, false, 'amber');
      }
    } else if (this.ftueStep === 2 && this.run.elapsedSec >= 5.2) {
      this.ftueStep = 3;
    }

    // Continuous harmonic Light Mote ribbon spawner
    this.moteSpawnTimerMs -= dtMs;
    if (this.moteSpawnTimerMs <= 0) {
      this.moteSpawnTimerMs = Math.max(680, 1250 - this.run.sector * 32);
      const ribbonCount = 3 + Math.floor(Math.random() * 3);
      const ringChoice: RingIndex = Math.random() < 0.5 ? 0 : 1;
      const rNorm = ringChoice === 0 ? ARENA_CONSTANTS.innerToOuterRatio : 1.0;
      const baseAngle = this.orbitAngle + 1.2 + Math.random() * Math.PI;
      const polarity: Polarity = ringChoice === 0 ? 'cyan' : 'amber';
      for (let i = 0; i < ribbonCount; i++) {
        this.spawnMoteAt(baseAngle + i * 0.22, rNorm, Math.random() < 0.08, polarity);
      }
    }

    // Sector Hazard Wave Spawner (pause during early FTUE first 4.2s)
    if (this.ftueStep < 3) return;

    this.spawnTimerMs -= dtMs;
    if (this.spawnTimerMs <= 0) {
      this.spawnTimerMs = secCfg.spawnIntervalMs * (0.85 + Math.random() * 0.3);
      const nonBossPool = secCfg.enemyPool.filter(
        (e) => e !== 'boss_refracted_monolith' && e !== 'boss_obsidian_eclipse'
      );
      if (nonBossPool.length > 0) {
        const pick = nonBossPool[Math.floor(Math.random() * nonBossPool.length)];
        this.spawnHazardFromPool(pick, secCfg);
      }
    }
  }

  private spawnMoteAt(
    angle: number,
    rNorm: number,
    supernova: boolean,
    polarity: Polarity
  ): void {
    const slot = this.motes.find((m) => !m.active);
    if (!slot) return;

    slot.active = true;
    slot.angle = angle;
    slot.rNorm = rNorm;
    slot.radialVelNorm = 0;
    slot.angularVel = (Math.random() - 0.5) * 0.12;
    slot.supernova = supernova;
    slot.polarity = polarity;
    slot.pulling = false;
    slot.pullSpeedNorm = 0;
    slot.age = 0;
    slot.maxAge = 11;

    const tex = supernova
      ? TEXTURE_KEYS.moteAmber
      : polarity === 'cyan'
        ? TEXTURE_KEYS.moteCyan
        : TEXTURE_KEYS.moteAmber;
    slot.sprite.setTexture(tex);
    slot.sprite.setTint(supernova ? PALETTE.gold : PALETTE.white);
    slot.sprite.setVisible(true);
    slot.sprite.setAlpha(0.95);
    this.syncMoteScreenPos(slot);
  }

  private spawnHazardFromPool(
    type: EnemyType,
    secCfg: SectorDefinition,
    forcedAngle?: number
  ): void {
    const slot = this.hazards.find((h) => !h.active);
    if (!slot) return;

    const angle = forcedAngle ?? Math.random() * Math.PI * 2;
    const speedMult = secCfg.hazardSpeedMult;

    slot.active = true;
    slot.angle = angle;
    slot.age = 0;
    slot.grazeCooldownMs = 0;
    slot.triggered = false;
    slot.scaleFactor = 1.0;
    slot.sprite.clearTint();

    switch (type) {
      case 'void_crystal_slow':
        slot.kind = 'void_drifter';
        slot.rNorm = 1.32;
        slot.radialVelNorm = -0.18 * speedMult;
        slot.angularVel = 0.25;
        slot.targetRing = 0;
        slot.polarity = 'void';
        slot.hp = 1;
        slot.maxHp = 1;
        slot.telegraphTotal = 0.9;
        slot.telegraphLeft = 0.9;
        slot.maxAge = 11;
        slot.sprite.setTexture(TEXTURE_KEYS.hazardVoid);
        break;

      case 'void_drifter':
        slot.kind = 'void_drifter';
        slot.rNorm = 1.5;
        slot.radialVelNorm = -0.29 * speedMult;
        slot.angularVel = (Math.random() < 0.5 ? 1 : -1) * 0.35;
        slot.targetRing = 1;
        slot.polarity = 'void';
        slot.hp = 1;
        slot.maxHp = 1;
        slot.telegraphTotal = 0.85;
        slot.telegraphLeft = 0.85;
        slot.maxAge = 10;
        slot.sprite.setTexture(TEXTURE_KEYS.hazardVoid);
        break;

      case 'polarized_node_cyan':
      case 'polarized_node_amber':
      case 'polarized_barrier': {
        const pol: Polarity =
          type === 'polarized_node_cyan'
            ? 'cyan'
            : type === 'polarized_node_amber'
              ? 'amber'
              : Math.random() < 0.5
                ? 'cyan'
                : 'amber';
        slot.kind = 'polarized_node';
        slot.rNorm = 1.48;
        slot.radialVelNorm = -0.26 * speedMult;
        slot.angularVel = 0.22;
        slot.targetRing = pol === 'cyan' ? 0 : 1;
        slot.polarity = pol;
        slot.hp = 1;
        slot.maxHp = 1;
        slot.telegraphTotal = 0.85;
        slot.telegraphLeft = 0.85;
        slot.maxAge = 11;
        slot.sprite.setTexture(pol === 'cyan' ? TEXTURE_KEYS.hazardCyan : TEXTURE_KEYS.hazardAmber);
        break;
      }

      case 'void_splitter':
        slot.kind = 'void_splitter';
        slot.rNorm = 1.54;
        slot.radialVelNorm = -0.24 * speedMult;
        slot.angularVel = 0.18;
        slot.targetRing = 1;
        slot.polarity = 'void';
        slot.hp = 1.75;
        slot.maxHp = 1.75;
        slot.telegraphTotal = 0.95;
        slot.telegraphLeft = 0.95;
        slot.maxAge = 11;
        slot.scaleFactor = 1.28;
        slot.sprite.setTexture(TEXTURE_KEYS.hazardVoid);
        slot.sprite.setTint(0xff7aa8);
        break;

      case 'radial_sweep_laser':
        slot.kind = 'radial_sweep';
        slot.targetRing = Math.random() < 0.5 ? 0 : 1;
        slot.rNorm = slot.targetRing === 0 ? ARENA_CONSTANTS.innerToOuterRatio : 1.0;
        slot.radialVelNorm = 0;
        slot.angularVel = (Math.random() < 0.5 ? 1 : -1) * (0.65 + 0.12 * speedMult);
        slot.polarity = 'void';
        slot.hp = 99;
        slot.maxHp = 99;
        slot.telegraphTotal = 1.1;
        slot.telegraphLeft = 1.1;
        slot.maxAge = 3.5;
        slot.sprite.setVisible(false);
        return;

      case 'harmonic_gate_arch':
        slot.kind = 'harmonic_gate';
        slot.targetRing = 0;
        slot.rNorm = ARENA_CONSTANTS.innerToOuterRatio;
        slot.radialVelNorm = 0;
        slot.angularVel = -0.22;
        slot.polarity = 'cyan';
        slot.hp = 99;
        slot.maxHp = 99;
        slot.telegraphTotal = 0.45;
        slot.telegraphLeft = 0.45;
        slot.maxAge = 5.5;
        slot.sprite.setVisible(false);
        return;

      case 'gravity_well':
        slot.kind = 'gravity_well';
        slot.targetRing = 0;
        slot.rNorm = 0.78;
        slot.radialVelNorm = 0;
        slot.angularVel = 0.35;
        slot.polarity = 'cyan';
        slot.hp = 99;
        slot.maxHp = 99;
        slot.telegraphTotal = 0.4;
        slot.telegraphLeft = 0.4;
        slot.maxAge = 6.2;
        slot.sprite.setVisible(false);
        return;

      case 'counter_orbit_hunter':
        slot.kind = 'counter_hunter';
        slot.targetRing = Math.random() < 0.5 ? 0 : 1;
        slot.rNorm = slot.targetRing === 0 ? ARENA_CONSTANTS.innerToOuterRatio : 1.0;
        slot.radialVelNorm = 0;
        slot.angularVel = -(1.25 + 0.32 * speedMult);
        slot.polarity = 'void';
        slot.hp = 1.2;
        slot.maxHp = 1.2;
        slot.telegraphTotal = 1.0;
        slot.telegraphLeft = 1.0;
        slot.maxAge = 6.2;
        slot.scaleFactor = 1.08;
        slot.sprite.setTexture(TEXTURE_KEYS.hazardVoid);
        slot.sprite.setTint(0xff9966);
        break;

      case 'eclipse_pulse_ring':
        slot.kind = 'eclipse_ring';
        slot.targetRing = 1;
        slot.rNorm = 0.22;
        slot.radialVelNorm = 0.56 * speedMult;
        slot.angularVel = 0;
        slot.polarity = 'void';
        slot.hp = 99;
        slot.maxHp = 99;
        slot.telegraphTotal = 0.95;
        slot.telegraphLeft = 0.95;
        slot.maxAge = 3.8;
        slot.sprite.setVisible(false);
        return;

      case 'solar_anchor_node':
        slot.kind = 'solar_anchor';
        slot.targetRing = Math.random() < 0.5 ? 0 : 1;
        slot.rNorm = slot.targetRing === 0 ? ARENA_CONSTANTS.innerToOuterRatio : 1.0;
        slot.radialVelNorm = 0;
        slot.angularVel = -0.3;
        slot.polarity = 'amber';
        slot.hp = 99;
        slot.maxHp = 99;
        slot.telegraphTotal = 0.35;
        slot.telegraphLeft = 0.35;
        slot.maxAge = 7.5;
        slot.scaleFactor = 1.5;
        slot.sprite.setTexture(TEXTURE_KEYS.moteAmber);
        slot.sprite.setTint(PALETTE.gold);
        break;

      default:
        slot.active = false;
        return;
    }

    slot.sprite.setVisible(true);
    this.syncHazardScreenPos(slot);
  }

  private spawnMicroShard(angle: number, targetRing: RingIndex): void {
    const slot = this.hazards.find((h) => !h.active);
    if (!slot) return;
    slot.active = true;
    slot.kind = 'void_micro';
    slot.angle = angle;
    slot.targetRing = targetRing;
    slot.rNorm = targetRing === 0 ? ARENA_CONSTANTS.innerToOuterRatio : 1.0;
    slot.radialVelNorm = -0.09;
    slot.angularVel = targetRing === 0 ? -1.1 : 0.9;
    slot.polarity = 'void';
    slot.hp = 1;
    slot.maxHp = 1;
    slot.telegraphTotal = 0.35;
    slot.telegraphLeft = 0.35;
    slot.age = 0;
    slot.maxAge = 4.2;
    slot.grazeCooldownMs = 0;
    slot.triggered = false;
    slot.scaleFactor = 0.72;
    slot.sprite.setTexture(TEXTURE_KEYS.hazardVoid);
    slot.sprite.clearTint();
    slot.sprite.setVisible(true);
    this.syncHazardScreenPos(slot);
  }

  private updateMotes(
    dt: number,
    sats: Array<{ angle: number; xNorm: number; yNorm: number }>
  ): void {
    const save = this.bridge.save;
    const magMetrics = getMagnetMetrics(save.upgrades.magnetRadius);
    const tierDef = EVOLUTION_TIERS[this.run.activeTier - 1];
    const passivePickupNorm =
      PULSE_MATH.passivePickupRadiusRatio * (1 + 0.08 * save.upgrades.magnetRadius) * tierDef.magnetRadiusMult * 1.4;
    const passiveMagnetNorm = magMetrics.baseMagnetRadiusRatio * tierDef.magnetRadiusMult;
    const pullAccelNorm =
      (PULSE_MATH.bezierPullSpeedAccelPxPerSec2 / ARENA_CONSTANTS.referenceOuterRadiusPx) *
      magMetrics.pullSpeedMult;

    for (const m of this.motes) {
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.maxAge) {
        m.active = false;
        m.sprite.setVisible(false);
        continue;
      }

      m.angle = Phaser.Math.Angle.Wrap(m.angle + m.angularVel * dt);

      // Find nearest satellite
      let mx = Math.cos(m.angle) * m.rNorm;
      let my = Math.sin(m.angle) * m.rNorm;
      let bestDist = 999;
      let nearestSat = sats[0];

      for (const sat of sats) {
        const d = Math.hypot(mx - sat.xNorm, my - sat.yNorm);
        if (d < bestDist) {
          bestDist = d;
          nearestSat = sat;
        }
      }

      if (!m.pulling && (bestDist <= passiveMagnetNorm || this.run.activeTier === 5)) {
        m.pulling = true;
        m.pullSpeedNorm =
          (PULSE_MATH.bezierPullSpeedStartPxPerSec / ARENA_CONSTANTS.referenceOuterRadiusPx) *
          magMetrics.pullSpeedMult;
      }

      if (m.pulling && nearestSat) {
        m.pullSpeedNorm += pullAccelNorm * dt;
        const dx = nearestSat.xNorm - mx;
        const dy = nearestSat.yNorm - my;
        const dist = Math.max(0.001, Math.hypot(dx, dy));
        const step = Math.min(dist, m.pullSpeedNorm * dt);
        // Subtle tangential curve for juicy Bezier-like spiral vacuum
        const perpX = -dy / dist;
        const perpY = dx / dist;
        const curve = Math.min(0.28, dist * 0.4) * step;
        mx += (dx / dist) * step + perpX * curve;
        my += (dy / dist) * step + perpY * curve;
        m.rNorm = Math.hypot(mx, my);
        m.angle = Math.atan2(my, mx);
        bestDist = Math.hypot(nearestSat.xNorm - mx, nearestSat.yNorm - my);
      }

      if (bestDist <= passivePickupNorm) {
        this.collectMote(m);
        continue;
      }

      this.syncMoteScreenPos(m);
    }
  }

  private collectMote(m: MoteEntity): void {
    m.active = false;
    m.sprite.setVisible(false);

    if (m.supernova) {
      this.run.supernovaCollected += 1;
      this.run.rawDust += SCORING.dust.supernovaMoteDust;
      this.addCombo(SCORING.comboGains.supernovaMote);
      this.addScore(SCORING.baseScore.supernovaMote);
      this.addEvoXp(SCORING.evoXp.supernovaMote);
      this.addOverdrive(SCORING.overdriveGains.supernovaMote);
      this.audio.play('combo', 1.15);
      this.spawnSparkBurst(Math.cos(m.angle) * m.rNorm, Math.sin(m.angle) * m.rNorm, PALETTE.gold, 8, 1.3);
    } else {
      this.run.motesCollected += 1;
      if (this.run.motesCollected % SCORING.dust.motesPerDust === 0) {
        this.run.rawDust += 1;
      }
      this.addCombo(SCORING.comboGains.lightMote);
      this.addScore(SCORING.baseScore.lightMote);
      this.addEvoXp(SCORING.evoXp.lightMote);
      this.addOverdrive(SCORING.overdriveGains.lightMote);
      this.audio.play('collect', 0.92 + Math.min(0.55, this.run.comboCount * 0.02));
      this.spawnSparkBurst(
        Math.cos(m.angle) * m.rNorm,
        Math.sin(m.angle) * m.rNorm,
        m.polarity === 'cyan' ? PALETTE.cyan : PALETTE.amber,
        4,
        0.9
      );
    }
  }

  private updateHazards(
    dt: number,
    dtMs: number,
    sats: Array<{ angle: number; xNorm: number; yNorm: number }>
  ): void {
    const hurtNorm = COLLISION_MATH.facetVisualRadiusRatio * COLLISION_MATH.hurtboxScaleOfVisual;
    const activePolarity = this.getActivePolarity();

    for (const h of this.hazards) {
      if (!h.active) continue;
      h.age += dt;
      if (h.grazeCooldownMs > 0) {
        h.grazeCooldownMs = Math.max(0, h.grazeCooldownMs - dtMs);
      }

      if (h.age >= h.maxAge) {
        h.active = false;
        h.sprite.setVisible(false);
        continue;
      }

      if (h.telegraphLeft > 0) {
        h.telegraphLeft = Math.max(0, h.telegraphLeft - dt);
        if (h.kind !== 'radial_sweep' && h.kind !== 'harmonic_gate' && h.kind !== 'gravity_well' && h.kind !== 'eclipse_ring') {
          h.sprite.setAlpha(0.35 + 0.4 * Math.abs(Math.sin(this.globalTimeSec * 14)));
          this.syncHazardScreenPos(h);
        }
        continue;
      }

      // Active motion
      h.angle = Phaser.Math.Angle.Wrap(h.angle + h.angularVel * dt);
      h.rNorm += h.radialVelNorm * dt;

      // Void Splitter divides if reaching outer ring intact
      if (h.kind === 'void_splitter' && !h.triggered && h.rNorm <= 1.06) {
        h.triggered = true;
        this.spawnMicroShard(h.angle + 0.25, 0);
        this.spawnMicroShard(h.angle - 0.25, 1);
        this.spawnSparkBurst(Math.cos(h.angle) * h.rNorm, Math.sin(h.angle) * h.rNorm, PALETTE.violet, 10, 1.4);
        h.active = false;
        h.sprite.setVisible(false);
        continue;
      }

      // Despawn threats absorbed into core or exited perimeter
      if (
        (h.kind === 'void_drifter' || h.kind === 'polarized_node' || h.kind === 'void_micro' || h.kind === 'void_splitter') &&
        h.rNorm <= 0.16
      ) {
        h.active = false;
        h.sprite.setVisible(false);
        continue;
      }
      if (h.kind === 'eclipse_ring' && h.rNorm >= 1.55) {
        h.active = false;
        continue;
      }

      // Gravity Well bends nearby motes toward itself
      if (h.kind === 'gravity_well') {
        const gx = Math.cos(h.angle) * h.rNorm;
        const gy = Math.sin(h.angle) * h.rNorm;
        for (const m of this.motes) {
          if (!m.active || m.pulling) continue;
          const mx = Math.cos(m.angle) * m.rNorm;
          const my = Math.sin(m.angle) * m.rNorm;
          const dist = Math.hypot(gx - mx, gy - my);
          if (dist < 0.65 && dist > 0.08) {
            const nx = mx + ((gx - mx) / dist) * dt * 0.45;
            const ny = my + ((gy - my) / dist) * dt * 0.45;
            m.rNorm = Math.hypot(nx, ny);
            m.angle = Math.atan2(ny, nx);
          }
        }
        continue;
      }

      // Harmonic Gate Arch: beneficial pass-through
      if (h.kind === 'harmonic_gate') {
        if (!h.triggered) {
          for (const sat of sats) {
            const satR = Math.hypot(sat.xNorm, sat.yNorm);
            const angDiff = Math.abs(Phaser.Math.Angle.Wrap(sat.angle - h.angle));
            if (Math.abs(satR - h.rNorm) < 0.15 && angDiff < 0.28) {
              h.triggered = true;
              this.addScore(SCORING.baseScore.harmonicGatePass);
              this.addEvoXp(SCORING.evoXp.harmonicGatePass);
              this.addOverdrive(SCORING.overdriveGains.harmonicGatePass);
              this.audio.play('combo', 1.2);
              const gx = Math.cos(h.angle) * h.rNorm;
              const gy = Math.sin(h.angle) * h.rNorm;
              this.spawnSparkBurst(gx, gy, PALETTE.cyan, 12, 1.5);
              this.spawnFloatingText(gx, gy, `+${SCORING.baseScore.harmonicGatePass}`, PALETTE.cyanHex);
              for (let k = 0; k < 5; k++) {
                this.spawnMoteAt(h.angle + (k - 2) * 0.16, h.rNorm, k === 2, 'cyan');
              }
              h.active = false;
              break;
            }
          }
        }
        continue;
      }

      // Radial Sweep Laser collision (restricted to targetRing band)
      if (h.kind === 'radial_sweep') {
        const bandMin = h.targetRing === 0 ? 0.36 : 0.82;
        const bandMax = h.targetRing === 0 ? 0.76 : 1.18;
        for (const sat of sats) {
          const satR = Math.hypot(sat.xNorm, sat.yNorm);
          const angDiff = Math.abs(Phaser.Math.Angle.Wrap(sat.angle - h.angle));
          if (satR >= bandMin && satR <= bandMax && angDiff < 0.095) {
            this.handlePlayerHit(sat.xNorm, sat.yNorm);
            break;
          }
        }
        continue;
      }

      // Expanding Eclipse Pulse Ring collision
      if (h.kind === 'eclipse_ring') {
        for (const sat of sats) {
          const satR = Math.hypot(sat.xNorm, sat.yNorm);
          if (Math.abs(satR - h.rNorm) < 0.065) {
            this.handlePlayerHit(sat.xNorm, sat.yNorm);
            h.active = false;
            break;
          }
        }
        continue;
      }

      // Point-like sprites (Void, Polarized, Hunter, Solar Anchor)
      h.sprite.setAlpha(1);
      this.syncHazardScreenPos(h);

      const hx = Math.cos(h.angle) * h.rNorm;
      const hy = Math.sin(h.angle) * h.rNorm;
      const hitRadius = hurtNorm + 0.075 * h.scaleFactor;

      for (const sat of sats) {
        const dist = Math.hypot(hx - sat.xNorm, hy - sat.yNorm);
        if (dist <= hitRadius) {
          if (h.kind === 'solar_anchor') {
            this.collectSolarAnchor(h);
            break;
          }

          // Tier 5 Hyper-Prism Crown converts non-boss threats into streaming Supernova Motes!
          if (this.run.activeTier === 5) {
            this.spawnMoteAt(h.angle, h.rNorm, true, 'amber');
            this.shatterHazard(h, false);
            break;
          }

          // Polarized node matches active ring polarity -> Absorb & Ignite Chords!
          if (h.kind === 'polarized_node' && h.polarity === activePolarity) {
            this.absorbPolarizedNode(h);
            break;
          }

          // Otherwise deal damage to player shield / core
          this.handlePlayerHit(hx, hy);
          h.active = false;
          h.sprite.setVisible(false);
          break;
        }
      }
    }
  }

  private absorbPolarizedNode(h: HazardEntity): void {
    const hx = Math.cos(h.angle) * h.rNorm;
    const hy = Math.sin(h.angle) * h.rNorm;
    h.active = false;
    h.sprite.setVisible(false);

    this.run.polarityAbsorbs += 1;
    this.addCombo(SCORING.comboGains.polarityAbsorb);
    this.addScore(SCORING.baseScore.polarityAbsorb);
    this.addEvoXp(SCORING.evoXp.polarityAbsorb);
    this.addOverdrive(SCORING.overdriveGains.polarityAbsorb);
    this.audio.play('combo', 1.0 + Math.min(0.45, this.run.comboCount * 0.015));

    const color = h.polarity === 'cyan' ? PALETTE.cyan : PALETTE.amber;
    this.spawnSparkBurst(hx, hy, color, 10, 1.35);
    this.spawnFloatingText(hx, hy, `+${SCORING.baseScore.polarityAbsorb}`, h.polarity === 'cyan' ? PALETTE.cyanHex : PALETTE.amberHex);
    this.igniteRefractiveChords();
  }

  private collectSolarAnchor(h: HazardEntity): void {
    const hx = Math.cos(h.angle) * h.rNorm;
    const hy = Math.sin(h.angle) * h.rNorm;
    h.active = false;
    h.sprite.setVisible(false);

    this.run.solarAnchorBuffSec = 8.0;
    this.addOverdrive(SCORING.overdriveGains.solarAnchor);
    this.addScore(220);
    this.audio.play('reward');
    this.spawnRingFx(hx, hy, 0.08, 0.9, PALETTE.gold, 0.4, false);
    this.spawnSparkBurst(hx, hy, PALETTE.gold, 16, 1.8);
    this.igniteRefractiveChords();
  }

  private shatterHazard(h: HazardEntity, allowDrop: boolean): void {
    const hx = Math.cos(h.angle) * h.rNorm;
    const hy = Math.sin(h.angle) * h.rNorm;
    h.active = false;
    h.sprite.setVisible(false);

    this.run.shatters += 1;
    this.addCombo(SCORING.comboGains.voidShatter);
    this.addOverdrive(SCORING.overdriveGains.voidShatter);

    let scoreVal: number = SCORING.baseScore.voidDrifterShatter;
    let evoVal: number = SCORING.evoXp.voidCrystalShatter;
    let dustVal: number = SCORING.dust.voidDrifterDust;

    if (h.kind === 'void_splitter') {
      scoreVal = SCORING.baseScore.voidSplitterShatter;
      evoVal = SCORING.evoXp.voidSplitterShatter;
      dustVal = SCORING.dust.voidSplitterDust;
    } else if (h.kind === 'counter_hunter') {
      scoreVal = SCORING.baseScore.counterHunterShatter;
      evoVal = SCORING.evoXp.counterHunterShatter;
      dustVal = SCORING.dust.counterHunterDust;
    }

    this.run.rawDust += dustVal;
    this.addScore(scoreVal);
    this.addEvoXp(evoVal);
    this.audio.play('hit', 1.45);
    this.spawnSparkBurst(hx, hy, PALETTE.danger, 11, 1.45);
    this.spawnFloatingText(hx, hy, `+${scoreVal}`, PALETTE.amberHex);

    if (allowDrop && Math.random() < 0.45) {
      this.spawnMoteAt(h.angle, Math.max(0.45, Math.min(1.05, h.rNorm)), false, this.getActivePolarity());
    }
  }

  private updateChordBeamSlicing(
    sats: Array<{ angle: number; xNorm: number; yNorm: number }>
  ): void {
    if (this.chordBeamLeftMs <= 0 && this.run.activeTier < 5) return;
    if (sats.length < 2) return;

    const beamHalfWidthNorm =
      ((this.run.solarAnchorBuffSec > 0
        ? CHORD_MATH.solarAnchorBeamWidthPxAtRef
        : CHORD_MATH.baseBeamWidthPxAtRef) /
        ARENA_CONSTANTS.referenceOuterRadiusPx) *
      0.85;

    let multiKill = 0;

    // Build line segments between consecutive satellites and through core
    const segments: Array<[number, number, number, number]> = [];
    for (let i = 0; i < sats.length; i++) {
      const a = sats[i];
      const b = sats[(i + 1) % sats.length];
      segments.push([a.xNorm, a.yNorm, b.xNorm, b.yNorm]);
      if (sats.length === 2 && i === 0) break;
    }

    for (let hi = 0; hi < this.hazards.length; hi++) {
      const h = this.hazards[hi];
      if (!h.active || this.chordHitIds.has(hi)) continue;
      if (
        h.kind === 'harmonic_gate' ||
        h.kind === 'gravity_well' ||
        h.kind === 'solar_anchor' ||
        h.kind === 'radial_sweep' ||
        h.kind === 'eclipse_ring'
      ) {
        continue;
      }

      const hx = Math.cos(h.angle) * h.rNorm;
      const hy = Math.sin(h.angle) * h.rNorm;

      for (const [x1, y1, x2, y2] of segments) {
        if (this.pointToSegmentDist(hx, hy, x1, y1, x2, y2) <= beamHalfWidthNorm + 0.08) {
          this.chordHitIds.add(hi);
          h.hp -= CHORD_MATH.damagePerSweep;
          if (h.hp <= 0) {
            this.shatterHazard(h, true);
            multiKill += 1;
          }
          break;
        }
      }
    }

    // Slice Boss Armor Locks
    if (this.boss?.active) {
      for (const lock of this.boss.locks) {
        if (!lock.active) continue;
        const lx = Math.cos(lock.angle) * lock.rNorm;
        const ly = Math.sin(lock.angle) * lock.rNorm;
        for (const [x1, y1, x2, y2] of segments) {
          if (this.pointToSegmentDist(lx, ly, x1, y1, x2, y2) <= beamHalfWidthNorm + 0.12) {
            this.damageSingleBossLock(lock, CHORD_MATH.bossLockDamage * 0.06);
            break;
          }
        }
      }
    }

    if (multiKill >= 2) {
      this.applyHitStop(CHORD_MATH.hitStopMultiKillMs);
      this.addScreenShake(5);
    }
  }

  private pointToSegmentDist(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.00001) return Math.hypot(px - x1, py - y1);
    const t = Phaser.Math.Clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  // =========================================================================
  // BOSS SYSTEM (SECTOR 6, SECTOR 12, PRESTIGE BOSSES)
  // =========================================================================

  private spawnBoss(spec: BossSpec): void {
    const bossName =
      spec.bossId === 'refracted_monolith'
        ? this.i18n.t('bossMonolith')
        : this.i18n.t('bossEclipse');
    this.showBanner(`${this.i18n.t('bossIncoming')}: ${bossName}`, PALETTE.dangerHex, 2.0);
    this.audio.play('sectorClear', 0.72);

    this.boss = {
      active: true,
      spec,
      phase: 1,
      totalPhases: spec.phases,
      orbitAngle: 0,
      attackTimer: 2.2,
      attackIndex: 0,
      locks: [],
    };
    this.spawnBossPhaseLocks();
  }

  private spawnBossPhaseLocks(): void {
    if (!this.boss) return;
    for (const old of this.boss.locks) {
      old.sprite.destroy();
    }
    this.boss.locks = [];

    const count = this.boss.spec.armorLocksPerPhase;
    for (let i = 0; i < count; i++) {
      const pol: Polarity = (i + this.boss.phase) % 2 === 0 ? 'cyan' : 'amber';
      const angle = (i * Math.PI * 2) / count;
      const sprite = this.add
        .image(0, 0, pol === 'cyan' ? TEXTURE_KEYS.hazardCyan : TEXTURE_KEYS.hazardAmber)
        .setDepth(28);
      this.boss.locks.push({
        active: true,
        sprite,
        angle,
        rNorm: 1.18,
        polarity: pol,
        hp: this.boss.spec.hitsPerLock,
        maxHp: this.boss.spec.hitsPerLock,
        hitFlash: 0,
      });
    }
  }

  private updateBoss(
    dt: number,
    _dtMs: number,
    sats: Array<{ angle: number; xNorm: number; yNorm: number }>
  ): void {
    if (!this.boss || !this.boss.active) return;

    const bossSpeed = 0.42 + this.boss.phase * 0.14;
    this.boss.orbitAngle = Phaser.Math.Angle.Wrap(this.boss.orbitAngle - bossSpeed * dt);

    const activeLocks = this.boss.locks.filter((l) => l.active);
    activeLocks.forEach((lock, idx) => {
      lock.angle = Phaser.Math.Angle.Wrap(
        this.boss!.orbitAngle + (idx * Math.PI * 2) / Math.max(1, activeLocks.length)
      );
      lock.hitFlash = Math.max(0, lock.hitFlash - dt * 5);

      const x = this.cx + Math.cos(lock.angle) * lock.rNorm * this.outerRadius;
      const y = this.cy + Math.sin(lock.angle) * lock.rNorm * this.outerRadius;
      lock.sprite.setPosition(x, y);
      lock.sprite.setScale(this.scaleRatio * 1.15 * (1 + lock.hitFlash * 0.25));
      lock.sprite.rotation = -lock.angle * 1.5;
      lock.sprite.setTint(lock.hitFlash > 0.1 ? PALETTE.white : PALETTE.white);

      // Hyper-Prism Crown deals rapid continuous damage to Boss Armor Locks
      if (this.run.activeTier === 5) {
        const lx = Math.cos(lock.angle) * lock.rNorm;
        const ly = Math.sin(lock.angle) * lock.rNorm;
        for (const sat of sats) {
          if (Math.hypot(lx - sat.xNorm, ly - sat.yNorm) < 0.42) {
            this.damageSingleBossLock(lock, dt * 3.2);
            break;
          }
        }
      }
    });

    // Boss attack cycle
    this.boss.attackTimer -= dt;
    if (this.boss.attackTimer <= 0) {
      const secCfg = this.getCurrentSectorConfig();
      this.boss.attackTimer = Math.max(1.85, 3.0 - this.boss.phase * 0.35);
      const pattern = this.boss.attackIndex % 3;
      this.boss.attackIndex += 1;

      if (pattern === 0) {
        this.spawnHazardFromPool('radial_sweep_laser', secCfg, this.boss.orbitAngle);
        this.spawnHazardFromPool('radial_sweep_laser', secCfg, this.boss.orbitAngle + Math.PI);
      } else if (pattern === 1) {
        for (let k = 0; k < 4; k++) {
          this.spawnHazardFromPool(
            k % 2 === 0 ? 'polarized_node_cyan' : 'polarized_node_amber',
            secCfg,
            this.boss.orbitAngle + (k * Math.PI) / 2
          );
        }
      } else {
        this.spawnHazardFromPool('eclipse_pulse_ring', secCfg);
        if (this.boss.spec.bossId === 'obsidian_eclipse' && this.boss.phase >= 2) {
          this.spawnHazardFromPool('solar_anchor_node', secCfg);
        }
      }
    }
  }

  private damageBossLocksNear(
    xNorm: number,
    yNorm: number,
    radiusNorm: number,
    damage: number,
    polarity: Polarity
  ): void {
    if (!this.boss?.active) return;
    for (const lock of this.boss.locks) {
      if (!lock.active) continue;
      const lx = Math.cos(lock.angle) * lock.rNorm;
      const ly = Math.sin(lock.angle) * lock.rNorm;
      if (Math.hypot(lx - xNorm, ly - yNorm) <= radiusNorm) {
        const mult = lock.polarity === polarity ? 1.25 : 0.75;
        this.damageSingleBossLock(lock, damage * mult);
      }
    }
  }

  private damageSingleBossLock(lock: BossLockEntity, dmg: number): void {
    if (!lock.active || !this.boss) return;
    lock.hp -= dmg;
    lock.hitFlash = 1.0;

    const lx = Math.cos(lock.angle) * lock.rNorm;
    const ly = Math.sin(lock.angle) * lock.rNorm;

    if (lock.hp <= 0) {
      lock.active = false;
      lock.sprite.setVisible(false);
      this.addCombo(SCORING.comboGains.bossLockBreak);
      this.addScore(SCORING.baseScore.bossLockBreak);
      this.run.rawDust += SCORING.dust.bossLockBreakDust;
      this.applyHitStop(75);
      this.addScreenShake(8);
      this.audio.play('sectorClear', 1.15);
      this.spawnRingFx(lx, ly, 0.08, 0.85, PALETTE.gold, 0.4, false);
      this.spawnSparkBurst(lx, ly, PALETTE.gold, 18, 1.9);
      this.spawnFloatingText(lx, ly, `+${SCORING.baseScore.bossLockBreak}`, PALETTE.goldHex);

      // Check if all locks in phase are broken
      const remaining = this.boss.locks.some((l) => l.active);
      if (!remaining) {
        if (this.boss.phase < this.boss.totalPhases) {
          this.boss.phase += 1;
          this.purgeHazardsInRadius(2.0, false);
          this.spawnBossPhaseLocks();
          this.showBanner(`PHASE ${this.boss.phase}/${this.boss.totalPhases}`, PALETTE.goldHex, 1.3);
        } else {
          this.onBossDefeated();
        }
      }
    }
  }

  private onBossDefeated(): void {
    if (!this.boss) return;
    const spec = this.boss.spec;
    for (const lock of this.boss.locks) {
      lock.sprite.destroy();
    }
    this.boss = null;

    this.purgeHazardsInRadius(3.0, true);
    this.addScore(spec.defeatScoreBonus);
    this.run.rawDust += spec.defeatDustBonus;
    this.audio.play('reward');
    this.flashScreen(PALETTE.gold, 0.55);
    this.spawnRingFx(0, 0, 0.1, 2.0, PALETTE.gold, 0.65, false);

    this.bridge.logCoreEvent('boss_defeated', {
      bossId: spec.bossId,
      sector: this.run.sector,
    });

    // Sector 12 Finale -> Explicit Campaign Completion Modal & Endless Prestige Unlock!
    if (this.run.sector === 12) {
      this.triggerCampaignComplete();
      return;
    }

    this.advanceSector();
  }

  private triggerCampaignComplete(): void {
    this.run.active = false;
    const finalScore = this.computeFinalScore();
    const finalDust = this.computeFinalDust();
    const deltaPlaytimeSec = Math.max(0, Math.round(this.run.elapsedSec - this.bankedPlaytimeSec));
    this.run.finalDustAwarded = finalDust;
    this.bankedPlaytimeSec = this.run.elapsedSec;

    let firstRunStreak = { granted: false, day: 0, rewardDust: 0 };
    this.bridge.updateSave((draft) => {
      const isFirstRunComplete = draft.runsCompleted === 0;
      draft.campaignCompleted = true;
      draft.highestSector = Math.max(draft.highestSector, 12);
      draft.prismDust += finalDust;
      draft.lifetimeDust += finalDust;
      draft.runsCompleted += 1;
      draft.prestigeLevel = Math.max(1, draft.prestigeLevel);
      draft.stats.totalPlaytimeSec += deltaPlaytimeSec;
      draft.stats.totalShatters += this.run.shatters;
      draft.stats.bestCombo = Math.max(draft.stats.bestCombo, this.run.bestCombo);
      draft.stats.highestEvoTier = Math.max(draft.stats.highestEvoTier, this.run.activeTier);
      if (!draft.unlockedMilestones.includes('s12_victory')) {
        draft.unlockedMilestones.push('s12_victory');
      }
      if (isFirstRunComplete) {
        firstRunStreak = evaluateDailyStreakBonus(draft);
      }
      if (finalScore > draft.bestScore) {
        this.run.newBestAchieved = true;
      }
    });

    this.run.firstRunStreakBonusDust = firstRunStreak.granted ? firstRunStreak.rewardDust : 0;
    this.sessionRunsCompleted += 1;
    this.lastRunDurationSec = this.run.elapsedSec;

    // submitScore() already calls saveProgress() when finalScore beats bestScore; avoid redundant double save
    if (this.run.newBestAchieved) {
      void this.bridge.submitScore(finalScore);
    } else {
      void this.bridge.saveProgress();
      void this.bridge.submitScore(finalScore);
    }
    this.bridge.logCoreEvent('campaign_complete', {
      score: finalScore,
      dust: finalDust,
      elapsedSec: deltaPlaytimeSec,
      firstRunStreakBonus: this.run.firstRunStreakBonusDust,
    });

    this.mode = 'campaign_complete';
    this.hudContainer.setVisible(false);
    this.renderCurrentModal();
    if (this.run.firstRunStreakBonusDust > 0) {
      this.showToast(
        this.i18n.t('firstRunStreakBonus', { n: this.run.firstRunStreakBonusDust }),
        3.6
      );
    }
    this.bridge.setTelemetryState('mode', this.mode);
  }

  private advanceSector(): void {
    const clearedCfg = this.getCurrentSectorConfig();
    this.addScore(clearedCfg.clearScoreBonus);
    this.run.rawDust += clearedCfg.clearDustBonus;
    this.audio.play('sectorClear');

    this.bridge.logCoreEvent('sector_clear', {
      sector: this.run.sector,
      score: this.computeFinalScore(),
    });

    this.run.sector += 1;
    this.run.sectorElapsedSec = 0;

    if (this.run.sector > this.bridge.save.highestSector) {
      this.bridge.updateSave((d) => {
        d.highestSector = Math.max(d.highestSector, this.run.sector);
      });
    }

    const nextCfg = this.getCurrentSectorConfig();
    this.bridge.setTelemetryState('sector', this.run.sector);
    this.showBanner(
      `${this.i18n.t('sectorClear', { n: clearedCfg.sector })}\n${this.i18n.t('sector')} ${this.run.sector}: ${this.i18n.t(nextCfg.nameKey)}`,
      PALETTE.cyanHex,
      2.1
    );
    this.spawnRingFx(0, 0, 0.12, 1.8, PALETTE.cyan, 0.5, false);
  }

  // =========================================================================
  // SCORING, EVOLUTION, DAMAGE & RUN END
  // =========================================================================

  private addCombo(amount: number): void {
    this.run.comboCount += amount;
    if (this.run.comboCount > this.run.bestCombo) {
      this.run.bestCombo = this.run.comboCount;
    }
    this.run.comboTimerSec =
      this.run.sector >= 10 ? SCORING.comboDecayMinSec : SCORING.comboDecayBaseSec;
  }

  private addScore(baseValue: number): void {
    const tierDef = EVOLUTION_TIERS[this.run.activeTier - 1];
    const comboMult = this.getComboMultiplier();
    const boostMult = this.run.overdriveBoostScoreSec > 0 ? 1.25 : 1.0;
    const delta = Math.round(baseValue * comboMult * (1 + tierDef.scoreMultiplierBonus) * boostMult);
    this.run.score += delta;
  }

  private addEvoXp(amount: number): void {
    this.run.evoXp += amount;
    let targetTier: 1 | 2 | 3 | 4 = this.run.permanentTier;
    for (let t = 4; t >= 1; t--) {
      const req = EVOLUTION_TIERS[t - 1].evoXpRequired;
      if (req !== null && this.run.evoXp >= req) {
        targetTier = t as 1 | 2 | 3 | 4;
        break;
      }
    }

    if (targetTier > this.run.permanentTier) {
      this.run.permanentTier = targetTier;
      if (this.run.overdriveActiveSec <= 0) {
        this.run.activeTier = targetTier;
      }
      this.audio.play('levelup');
      this.flashScreen(PALETTE.cyan, 0.32);
      this.spawnRingFx(0, 0, 0.1, 1.5, PALETTE.cyan, 0.45, false);

      // First-run Tier 2 bonus Dust ensures instant Run #1 Prism Forge affordability!
      if (targetTier === 2 && !this.run.firstRunTier2BonusGranted) {
        this.run.firstRunTier2BonusGranted = true;
        this.run.rawDust += SCORING.dust.firstRunTier2Bonus;
      }

      const tierName = this.i18n.t(EVOLUTION_TIERS[targetTier - 1].nameKey);
      this.showBanner(`${this.i18n.t('evolved')} ${tierName}`, PALETTE.cyanHex, 1.8);
      this.bridge.logCoreEvent('tier_evolved', { tier: targetTier, sector: this.run.sector });
    }
  }

  private addOverdrive(baseGain: number): void {
    if (this.run.overdriveActiveSec > 0) return;
    const yieldMetrics = getPrismYieldMetrics(this.bridge.save.upgrades.prismYield);
    this.run.overdriveMeter = Math.min(
      SCORING.overdriveMax,
      this.run.overdriveMeter + baseGain * yieldMetrics.overdriveGainMult
    );

    if (this.run.overdriveMeter >= SCORING.overdriveMax) {
      this.run.activeTier = 5;
      this.run.overdriveActiveSec = SCORING.overdriveDurationSec;
      this.audio.play('overdrive');
      this.flashScreen(PALETTE.gold, 0.45);
      this.spawnRingFx(0, 0, 0.08, 1.9, PALETTE.gold, 0.55, false);
      this.showBanner(this.i18n.t('hyperPrism'), PALETTE.goldHex, 2.0);
    }
  }

  private handlePlayerHit(hx: number, hy: number): void {
    if (this.run.invulnMs > 0 || this.run.activeTier === 5 || !this.run.active) return;

    if (this.run.shields > 0) {
      this.run.shields -= 1;
      const shieldMetrics = getShieldCoreMetrics(this.bridge.save.upgrades.shieldCore);
      this.run.invulnMs = shieldMetrics.invulnMs;
      this.run.comboCount = Math.floor(this.run.comboCount * 0.5);
      this.audio.play('hit', 0.8);
      this.addScreenShake(9);
      this.flashScreen(PALETTE.danger, 0.35);
      this.purgeHazardsInRadius(COLLISION_MATH.shieldBreakPurgeRadiusRatio * 2.2, false);
      this.spawnRingFx(0, 0, 0.15, 1.35, PALETTE.cyan, 0.38, false);
      this.spawnSparkBurst(hx, hy, PALETTE.cyan, 14, 1.6);
      return;
    }

    // Lethal impact! Brief dramatic 0.35s slow-mo shatter
    this.run.active = false;
    this.audio.play('gameover');
    this.addScreenShake(12);
    this.flashScreen(PALETTE.danger, 0.5);
    this.spawnSparkBurst(hx, hy, PALETTE.danger, 22, 2.1);
    this.lethalSlowMoLeftMs = COLLISION_MATH.lethalSlowMoDurationMs;
  }

  private onLethalSlowMoFinished(): void {
    const save = this.bridge.save;
    const score = this.computeFinalScore();
    const eligibleForRevive =
      !this.run.reviveUsed &&
      (this.run.sector >= 2 ||
        this.run.bestCombo >= 8 ||
        (save.bestScore > 0 && score >= save.bestScore * 0.8));

    if (eligibleForRevive) {
      this.mode = 'revive_offer';
      this.hudContainer.setVisible(false);
      this.renderCurrentModal();
      this.bridge.setTelemetryState('mode', this.mode);
    } else {
      this.finalizeRunAndShowSummary();
    }
  }

  private computeFinalScore(): number {
    return Math.floor(this.run.score * (1 + 0.15 * this.bridge.save.prestigeLevel));
  }

  private computeFinalDust(): number {
    const save = this.bridge.save;
    const yieldMult = getPrismYieldMetrics(save.upgrades.prismYield).dustMultiplier;
    const prestigeMult = 1 + 0.25 * save.prestigeLevel;
    // Only count unbanked incremental time so Sector 13+ Endless Prestige never double-credits Sectors 1-12
    const unbankedSec = Math.max(0, this.run.elapsedSec - this.bankedPlaytimeSec);
    const raw = Math.max(this.run.rawDust, Math.floor(unbankedSec * 0.4));
    return Math.floor(raw * yieldMult * prestigeMult);
  }

  private finalizeRunAndShowSummary(): void {
    const finalScore = this.computeFinalScore();
    const finalDust = this.computeFinalDust();
    const deltaPlaytimeSec = Math.max(0, Math.round(this.run.elapsedSec - this.bankedPlaytimeSec));
    this.run.finalDustAwarded = finalDust;
    this.bankedPlaytimeSec = this.run.elapsedSec;

    let firstRunStreak = { granted: false, day: 0, rewardDust: 0 };
    this.bridge.updateSave((draft) => {
      const isFirstRunComplete = draft.runsCompleted === 0;
      if (finalScore > draft.bestScore) {
        this.run.newBestAchieved = true;
      }
      draft.prismDust += finalDust;
      draft.lifetimeDust += finalDust;
      draft.runsCompleted += 1;
      draft.highestSector = Math.max(draft.highestSector, this.run.sector);
      draft.stats.totalPlaytimeSec += deltaPlaytimeSec;
      draft.stats.totalShatters += this.run.shatters;
      draft.stats.bestCombo = Math.max(draft.stats.bestCombo, this.run.bestCombo);
      draft.stats.highestEvoTier = Math.max(draft.stats.highestEvoTier, this.run.permanentTier);
      if (isFirstRunComplete) {
        firstRunStreak = evaluateDailyStreakBonus(draft);
      }
    });

    this.run.firstRunStreakBonusDust = firstRunStreak.granted ? firstRunStreak.rewardDust : 0;
    if (this.run.firstRunStreakBonusDust > 0) {
      this.audio.play('reward');
    }

    this.sessionRunsCompleted += 1;
    this.lastRunDurationSec = Math.max(deltaPlaytimeSec, this.run.elapsedSec);

    // submitScore() already calls saveProgress() when finalScore beats bestScore; avoid redundant double save
    if (this.run.newBestAchieved) {
      void this.bridge.submitScore(finalScore);
    } else {
      void this.bridge.saveProgress();
      void this.bridge.submitScore(finalScore);
    }
    this.bridge.logCoreEvent('run_end', {
      score: finalScore,
      dust: finalDust,
      sector: this.run.sector,
      tier: this.run.permanentTier,
      durationSec: deltaPlaytimeSec,
      firstRunStreakBonus: this.run.firstRunStreakBonusDust,
    });

    this.showSummaryModal();
  }

  private purgeHazardsInRadius(radiusNorm: number, convertToSupernova: boolean): void {
    for (const h of this.hazards) {
      if (!h.active) continue;
      if (h.kind === 'harmonic_gate' || h.kind === 'solar_anchor' || h.kind === 'gravity_well') continue;
      if (h.rNorm <= radiusNorm || h.kind === 'radial_sweep' || h.kind === 'eclipse_ring') {
        if (convertToSupernova && h.kind !== 'radial_sweep' && h.kind !== 'eclipse_ring') {
          this.spawnMoteAt(h.angle, Math.min(1.05, h.rNorm), true, 'amber');
        }
        this.spawnSparkBurst(Math.cos(h.angle) * h.rNorm, Math.sin(h.angle) * h.rNorm, PALETTE.cyan, 5, 1.0);
        h.active = false;
        h.sprite.setVisible(false);
      }
    }
  }

  private applyHitStop(ms: number): void {
    if (this.bridge.save.settings.reducedMotion) return;
    this.run.hitStopMs = Math.max(this.run.hitStopMs, ms);
  }

  private addScreenShake(intensity: number): void {
    if (this.bridge.save.settings.reducedMotion) return;
    this.screenShakeIntensity = Math.min(14, Math.max(this.screenShakeIntensity, intensity));
  }

  private flashScreen(color: number, alpha: number): void {
    if (this.bridge.save.settings.reducedMotion) return;
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  // =========================================================================
  // PARTICLES, RING FX, FLOATING TEXT & OBSERVATORY RENDERING
  // =========================================================================

  private spawnRingFx(
    xNorm: number,
    yNorm: number,
    startR: number,
    maxR: number,
    color: number,
    duration: number,
    inward: boolean
  ): void {
    this.shockwaves.push({
      xNorm,
      yNorm,
      radiusNorm: startR,
      maxRadiusNorm: maxR,
      color,
      age: 0,
      duration,
      inward,
    });
  }

  private spawnSparkBurst(
    xNorm: number,
    yNorm: number,
    tint: number,
    count: number,
    speed: number
  ): void {
    const cap = this.bridge.save.settings.reducedMotion ? Math.max(2, Math.floor(count / 2)) : count;
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.9) * speed;
      p.active = true;
      p.xNorm = xNorm;
      p.yNorm = yNorm;
      p.vxNorm = Math.cos(a) * spd;
      p.vyNorm = Math.sin(a) * spd;
      p.age = 0;
      p.maxAge = 0.28 + Math.random() * 0.24;
      p.startScale = (0.42 + Math.random() * 0.45) * this.scaleRatio;
      p.sprite.setTint(tint);
      p.sprite.setVisible(true);
      spawned += 1;
      if (spawned >= cap) break;
    }
  }

  private spawnFloatingText(xNorm: number, yNorm: number, msg: string, colorHex: string): void {
    const slot = this.floatingTexts.find((f) => !f.active);
    if (!slot) return;
    slot.active = true;
    slot.xNorm = xNorm;
    slot.yNorm = yNorm;
    slot.vyNorm = -0.55;
    slot.age = 0;
    slot.maxAge = 0.72;
    slot.text.setText(msg);
    slot.text.setColor(colorHex);
    slot.text.setAlpha(1);
    slot.text.setVisible(true);
    slot.text.setPosition(this.cx + xNorm * this.outerRadius, this.cy + yNorm * this.outerRadius);
  }

  private updateParticlesAndFx(dt: number): void {
    // Decay screen shake & flash
    this.screenShakeIntensity = Math.max(0, this.screenShakeIntensity - dt * 32);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.2);

    // Shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.duration) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Particles
    for (const p of this.particles) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.sprite.setVisible(false);
        continue;
      }
      const progress = p.age / p.maxAge;
      p.xNorm += p.vxNorm * dt;
      p.yNorm += p.vyNorm * dt;
      p.vxNorm *= 0.94;
      p.vyNorm *= 0.94;
      p.sprite.setPosition(this.cx + p.xNorm * this.outerRadius, this.cy + p.yNorm * this.outerRadius);
      p.sprite.setScale(p.startScale * (1 - progress * 0.75));
      p.sprite.setAlpha(1 - progress);
    }

    // Floating combat texts
    for (const ft of this.floatingTexts) {
      if (!ft.active) continue;
      ft.age += dt;
      if (ft.age >= ft.maxAge) {
        ft.active = false;
        ft.text.setVisible(false);
        continue;
      }
      const progress = ft.age / ft.maxAge;
      ft.yNorm += ft.vyNorm * dt;
      ft.text.setPosition(this.cx + ft.xNorm * this.outerRadius, this.cy + ft.yNorm * this.outerRadius);
      ft.text.setAlpha(1 - progress * progress);
    }
  }

  private syncMoteScreenPos(m: MoteEntity): void {
    const x = this.cx + Math.cos(m.angle) * m.rNorm * this.outerRadius;
    const y = this.cy + Math.sin(m.angle) * m.rNorm * this.outerRadius;
    m.sprite.setPosition(x, y);
    const pulse = 1 + Math.sin(this.globalTimeSec * 6 + m.angle) * 0.12;
    m.sprite.setScale((m.supernova ? 0.95 : 0.68) * this.scaleRatio * pulse);
    m.sprite.rotation = this.globalTimeSec * 1.4 + m.angle;
  }

  private syncHazardScreenPos(h: HazardEntity): void {
    const x = this.cx + Math.cos(h.angle) * h.rNorm * this.outerRadius;
    const y = this.cy + Math.sin(h.angle) * h.rNorm * this.outerRadius;
    h.sprite.setPosition(x, y);
    h.sprite.setScale(0.76 * h.scaleFactor * this.scaleRatio);
    h.sprite.rotation = this.globalTimeSec * (h.kind === 'counter_hunter' ? -3.4 : 1.8) + h.angle;
  }

  private syncAllEntityScreenPositions(): void {
    for (const m of this.motes) {
      if (m.active) this.syncMoteScreenPos(m);
    }
    for (const h of this.hazards) {
      if (h.active && h.sprite.visible) this.syncHazardScreenPos(h);
    }
    for (const p of this.particles) {
      if (p.active) {
        p.sprite.setPosition(this.cx + p.xNorm * this.outerRadius, this.cy + p.yNorm * this.outerRadius);
      }
    }
    for (const ft of this.floatingTexts) {
      if (ft.active) {
        ft.text.setPosition(this.cx + ft.xNorm * this.outerRadius, this.cy + ft.yNorm * this.outerRadius);
      }
    }
    if (this.boss?.active) {
      for (const lock of this.boss.locks) {
        if (!lock.active) continue;
        lock.sprite.setPosition(
          this.cx + Math.cos(lock.angle) * lock.rNorm * this.outerRadius,
          this.cy + Math.sin(lock.angle) * lock.rNorm * this.outerRadius
        );
        lock.sprite.setScale(this.scaleRatio * 1.15);
      }
    }
  }

  private renderObservatory(_dt: number): void {
    const shakeX =
      this.screenShakeIntensity > 0.2 ? (Math.random() - 0.5) * this.screenShakeIntensity * 2 : 0;
    const shakeY =
      this.screenShakeIntensity > 0.2 ? (Math.random() - 0.5) * this.screenShakeIntensity * 2 : 0;
    const cx = this.cx + shakeX;
    const cy = this.cy + shakeY;

    const secCfg = this.getCurrentSectorConfig();
    const highContrast = this.bridge.save.settings.highContrastLines;

    // 1. Full-bleed procedural Observatory Backdrop (fills 100% of any aspect ratio!)
    this.bgGfx.clear();
    const topTint = this.mode === 'playing' ? secCfg.backdropTintHex : PALETTE.bgDeep;
    this.bgGfx.fillGradientStyle(topTint, topTint, PALETTE.bgMid, PALETTE.bgMid, 1);
    this.bgGfx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle widescreen astrolabe meridian rings extending smoothly into 16:9 / 21:9 space
    const maxSpan = Math.hypot(this.viewW, this.viewH) * 0.55;
    this.bgGfx.lineStyle(1, PALETTE.panelBorder, 0.22);
    for (let r = this.outerRadius * 1.45; r < maxSpan; r += this.outerRadius * 0.55) {
      this.bgGfx.strokeCircle(cx, cy, r);
    }

    // Subtle diagonal constellation axes across full canvas
    this.bgGfx.lineStyle(1, PALETTE.cyan, 0.08);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 6 + this.globalTimeSec * 0.015;
      this.bgGfx.beginPath();
      this.bgGfx.moveTo(cx - Math.cos(a) * maxSpan, cy - Math.sin(a) * maxSpan);
      this.bgGfx.lineTo(cx + Math.cos(a) * maxSpan, cy + Math.sin(a) * maxSpan);
      this.bgGfx.strokePath();
    }

    // Twinkling multi-layer starfield across full viewport
    for (const st of this.bgStars) {
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.globalTimeSec * (1.2 + st.layer) + st.phase));
      const sx = ((st.nx + this.globalTimeSec * (st.layer === 1 ? 0.004 : 0.0015)) % 1) * this.viewW;
      const sy = st.ny * this.viewH;
      this.bgGfx.fillStyle(st.layer === 1 ? PALETTE.cyan : PALETTE.white, twinkle);
      this.bgGfx.fillCircle(sx, sy, st.size);
    }

    // 2. Dual Concentric Orbital Rings + Core Progress Arcs + Non-Sprite Hazards
    this.arenaGfx.clear();

    const outerActive = this.activeRing === 1 || this.run.activeTier === 5;
    const innerActive = this.activeRing === 0 || this.run.activeTier === 5;
    const lineBoost = highContrast ? 1.6 : 1.0;

    // Outer Ring (Amber Hexagon Polarity)
    this.arenaGfx.lineStyle(
      (outerActive ? 3.0 : 1.5) * lineBoost,
      this.run.activeTier === 5 ? PALETTE.gold : PALETTE.amber,
      outerActive ? 0.85 : 0.3
    );
    this.arenaGfx.strokeCircle(cx, cy, this.outerRadius);
    if (outerActive) {
      this.arenaGfx.lineStyle(1.2 * lineBoost, PALETTE.amber, 0.35);
      this.arenaGfx.strokeCircle(cx, cy, this.outerRadius + 6);
    }

    // Inner Ring (Cyan Diamond Polarity)
    this.arenaGfx.lineStyle(
      (innerActive ? 3.0 : 1.5) * lineBoost,
      this.run.activeTier === 5 ? PALETTE.gold : PALETTE.cyan,
      innerActive ? 0.88 : 0.32
    );
    this.arenaGfx.strokeCircle(cx, cy, this.innerRadius);

    // Core Evo XP Progress Halo & Overdrive Meter Halo right around Prism Core
    if (this.mode === 'playing') {
      const nextTierIdx = Math.min(3, this.run.permanentTier);
      const prevReq = EVOLUTION_TIERS[this.run.permanentTier - 1].evoXpRequired ?? 0;
      const nextReq = EVOLUTION_TIERS[nextTierIdx].evoXpRequired ?? prevReq + 1;
      const evoFrac =
        this.run.permanentTier >= 4
          ? 1
          : Phaser.Math.Clamp((this.run.evoXp - prevReq) / Math.max(1, nextReq - prevReq), 0, 1);

      const haloR = this.coreRadius * 1.48;
      this.arenaGfx.lineStyle(3.2, PALETTE.cyan, 0.85);
      this.arenaGfx.beginPath();
      this.arenaGfx.arc(cx, cy, haloR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * evoFrac);
      this.arenaGfx.strokePath();

      const odFrac =
        this.run.overdriveActiveSec > 0
          ? this.run.overdriveActiveSec / SCORING.overdriveDurationSec
          : this.run.overdriveMeter / SCORING.overdriveMax;
      if (odFrac > 0.01) {
        this.arenaGfx.lineStyle(3.5, PALETTE.gold, 0.92);
        this.arenaGfx.beginPath();
        this.arenaGfx.arc(cx, cy, haloR + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * odFrac);
        this.arenaGfx.strokePath();
      }
    }

    // Draw procedural non-sprite hazards (Telegraph lines, Radial Sweep Lasers, Gates, Gravity Wells, Eclipse Rings)
    for (const h of this.hazards) {
      if (!h.active) continue;

      if (h.telegraphLeft > 0) {
        const pulse = 0.35 + 0.55 * Math.abs(Math.sin(this.globalTimeSec * 16));
        if (h.kind === 'radial_sweep') {
          const r0 = (h.targetRing === 0 ? 0.36 : 0.82) * this.outerRadius;
          const r1 = (h.targetRing === 0 ? 0.76 : 1.18) * this.outerRadius;
          this.arenaGfx.lineStyle(3, PALETTE.danger, pulse);
          this.arenaGfx.beginPath();
          this.arenaGfx.moveTo(cx + Math.cos(h.angle) * r0, cy + Math.sin(h.angle) * r0);
          this.arenaGfx.lineTo(cx + Math.cos(h.angle) * r1, cy + Math.sin(h.angle) * r1);
          this.arenaGfx.strokePath();
        } else if (h.kind === 'eclipse_ring') {
          this.arenaGfx.lineStyle(2.5, PALETTE.danger, pulse);
          this.arenaGfx.strokeCircle(cx, cy, this.coreRadius * 1.9);
        } else if (h.kind === 'counter_hunter') {
          const r = h.rNorm * this.outerRadius;
          this.arenaGfx.lineStyle(2.5, PALETTE.danger, pulse * 0.8);
          this.arenaGfx.beginPath();
          this.arenaGfx.arc(cx, cy, r, h.angle - 0.55, h.angle + 0.15);
          this.arenaGfx.strokePath();
        } else if (h.kind !== 'harmonic_gate' && h.kind !== 'gravity_well' && h.kind !== 'solar_anchor') {
          const hx = cx + Math.cos(h.angle) * h.rNorm * this.outerRadius;
          const hy = cy + Math.sin(h.angle) * h.rNorm * this.outerRadius;
          const ringColor =
            h.polarity === 'cyan' ? PALETTE.cyan : h.polarity === 'amber' ? PALETTE.amber : PALETTE.danger;
          this.arenaGfx.lineStyle(2, ringColor, pulse);
          this.arenaGfx.strokeCircle(hx, hy, 22 * this.scaleRatio);
        }
        continue;
      }

      if (h.kind === 'radial_sweep') {
        const r0 = (h.targetRing === 0 ? 0.36 : 0.82) * this.outerRadius;
        const r1 = (h.targetRing === 0 ? 0.76 : 1.18) * this.outerRadius;
        this.arenaGfx.lineStyle(10 * this.scaleRatio, PALETTE.danger, 0.35);
        this.arenaGfx.beginPath();
        this.arenaGfx.moveTo(cx + Math.cos(h.angle) * r0, cy + Math.sin(h.angle) * r0);
        this.arenaGfx.lineTo(cx + Math.cos(h.angle) * r1, cy + Math.sin(h.angle) * r1);
        this.arenaGfx.strokePath();

        this.arenaGfx.lineStyle(3.5 * this.scaleRatio, PALETTE.white, 0.95);
        this.arenaGfx.beginPath();
        this.arenaGfx.moveTo(cx + Math.cos(h.angle) * r0, cy + Math.sin(h.angle) * r0);
        this.arenaGfx.lineTo(cx + Math.cos(h.angle) * r1, cy + Math.sin(h.angle) * r1);
        this.arenaGfx.strokePath();
      } else if (h.kind === 'harmonic_gate') {
        const r = h.rNorm * this.outerRadius;
        this.arenaGfx.lineStyle(7 * this.scaleRatio, PALETTE.cyan, 0.42);
        this.arenaGfx.beginPath();
        this.arenaGfx.arc(cx, cy, r, h.angle - 0.28, h.angle + 0.28);
        this.arenaGfx.strokePath();
        this.arenaGfx.lineStyle(2.5 * this.scaleRatio, PALETTE.gold, 0.95);
        this.arenaGfx.beginPath();
        this.arenaGfx.arc(cx, cy, r, h.angle - 0.24, h.angle + 0.24);
        this.arenaGfx.strokePath();
      } else if (h.kind === 'gravity_well') {
        const gx = cx + Math.cos(h.angle) * h.rNorm * this.outerRadius;
        const gy = cy + Math.sin(h.angle) * h.rNorm * this.outerRadius;
        const rad = (24 + Math.sin(this.globalTimeSec * 5) * 4) * this.scaleRatio;
        this.arenaGfx.fillStyle(PALETTE.violet, 0.24);
        this.arenaGfx.fillCircle(gx, gy, rad * 1.4);
        this.arenaGfx.lineStyle(2, PALETTE.violet, 0.85);
        this.arenaGfx.strokeCircle(gx, gy, rad);
      } else if (h.kind === 'eclipse_ring') {
        const r = h.rNorm * this.outerRadius;
        this.arenaGfx.lineStyle(7 * this.scaleRatio, PALETTE.danger, 0.32);
        this.arenaGfx.strokeCircle(cx, cy, r);
        this.arenaGfx.lineStyle(2.5 * this.scaleRatio, 0xffd6e0, 0.95);
        this.arenaGfx.strokeCircle(cx, cy, r);
      }
    }

    // 3. Central Prism Core & Shield Aegis
    this.coreSprite.setPosition(cx, cy);
    this.coreSprite.rotation = this.globalTimeSec * (this.run.activeTier === 5 ? 1.8 : 0.45);
    const corePulse = 1 + Math.sin(this.globalTimeSec * 3.8) * 0.04;
    this.coreSprite.setScale(this.scaleRatio * 0.72 * corePulse);

    const showShield = this.mode !== 'playing' || this.run.shields > 0 || this.run.activeTier === 5;
    this.shieldRingSprite.setVisible(showShield);
    if (showShield) {
      this.shieldRingSprite.setPosition(cx, cy);
      this.shieldRingSprite.rotation = -this.globalTimeSec * 0.7;
      this.shieldRingSprite.setScale(this.scaleRatio * 0.95);
      this.shieldRingSprite.setTint(this.run.activeTier === 5 ? PALETTE.gold : PALETTE.cyan);
      this.shieldRingSprite.setAlpha(
        this.run.invulnMs > 0 ? 0.4 + 0.5 * Math.abs(Math.sin(this.globalTimeSec * 22)) : 0.7
      );
    }

    // 4. Constellation Satellites & Refractive Chord Beams & Shockwaves
    this.fxGfx.clear();
    const sats = this.getActiveSatellitePositions();
    const satTex =
      this.activeRing === 0 ? TEXTURE_KEYS.satCyan : TEXTURE_KEYS.satAmber;
    const baseSatScale = 0.68 * this.scaleRatio;

    for (let i = 0; i < this.satSprites.length; i++) {
      const sprite = this.satSprites[i];
      if (i < sats.length) {
        const pos = sats[i];
        const sx = cx + pos.xNorm * this.outerRadius;
        const sy = cy + pos.yNorm * this.outerRadius;
        sprite.setVisible(true);
        sprite.setPosition(sx, sy);
        sprite.setTexture(
          this.run.activeTier === 5 && i % 2 === 1
            ? this.activeRing === 1
              ? TEXTURE_KEYS.satCyan
              : TEXTURE_KEYS.satAmber
            : satTex
        );
        sprite.rotation = pos.angle + Math.PI * 0.5;
        const radialScale = baseSatScale * (1 + this.snapStretch * (KINEMATICS.snapStretchRadial - 1));
        const tangScale = baseSatScale * (1 - this.snapStretch * (1 - KINEMATICS.snapStretchTangential));
        sprite.setScale(tangScale, radialScale);
        sprite.setTint(this.run.activeTier === 5 ? PALETTE.gold : PALETTE.white);
        sprite.setAlpha(
          this.run.invulnMs > 0 ? 0.55 + 0.45 * Math.abs(Math.sin(this.globalTimeSec * 26)) : 1
        );
      } else {
        sprite.setVisible(false);
      }
    }

    // Draw constellation filaments (always hum softly at Tier 2+; blaze bright during Chord Beams / Tier 5!)
    if (sats.length >= 2) {
      const blazing = this.chordBeamLeftMs > 0 || this.run.activeTier === 5;
      const beamColor =
        this.run.activeTier === 5 || this.run.solarAnchorBuffSec > 0
          ? PALETTE.gold
          : this.activeRing === 0
            ? PALETTE.cyan
            : PALETTE.amber;
      const beamWidth = blazing
        ? (this.run.solarAnchorBuffSec > 0 ? 11 : 7) * this.scaleRatio
        : 2 * this.scaleRatio;
      const beamAlpha = blazing ? 0.85 : 0.25;

      this.fxGfx.lineStyle(beamWidth, beamColor, beamAlpha);
      for (let i = 0; i < sats.length; i++) {
        const a = sats[i];
        const b = sats[(i + 1) % sats.length];
        this.fxGfx.beginPath();
        this.fxGfx.moveTo(cx + a.xNorm * this.outerRadius, cy + a.yNorm * this.outerRadius);
        this.fxGfx.lineTo(cx + b.xNorm * this.outerRadius, cy + b.yNorm * this.outerRadius);
        this.fxGfx.strokePath();
        if (sats.length === 2 && i === 0) break;
      }

      if (blazing) {
        this.fxGfx.lineStyle(2.2 * this.scaleRatio, PALETTE.white, 0.95);
        for (let i = 0; i < sats.length; i++) {
          const a = sats[i];
          const b = sats[(i + 1) % sats.length];
          this.fxGfx.beginPath();
          this.fxGfx.moveTo(cx + a.xNorm * this.outerRadius, cy + a.yNorm * this.outerRadius);
          this.fxGfx.lineTo(cx + b.xNorm * this.outerRadius, cy + b.yNorm * this.outerRadius);
          this.fxGfx.strokePath();
          if (sats.length === 2 && i === 0) break;
        }
      }
    }

    // Draw Shockwave & Magnet Surge ring FX
    for (const sw of this.shockwaves) {
      const t = Phaser.Math.Clamp(sw.age / sw.duration, 0, 1);
      const rNorm = sw.inward
        ? Phaser.Math.Linear(sw.radiusNorm, sw.maxRadiusNorm, t)
        : Phaser.Math.Linear(sw.radiusNorm, sw.maxRadiusNorm, Phaser.Math.Easing.Cubic.Out(t));
      const sx = cx + sw.xNorm * this.outerRadius;
      const sy = cy + sw.yNorm * this.outerRadius;
      this.fxGfx.lineStyle((4.5 - t * 3) * this.scaleRatio, sw.color, (1 - t) * 0.9);
      this.fxGfx.strokeCircle(sx, sy, Math.max(2, rNorm * this.outerRadius));
    }

    // Brief celebratory / impact screen flash veil
    if (this.flashAlpha > 0.01) {
      this.fxGfx.fillStyle(this.flashColor, this.flashAlpha * 0.45);
      this.fxGfx.fillRect(0, 0, this.viewW, this.viewH);
    }
  }

  private updateHudReadouts(): void {
    const save = this.bridge.save;
    const secCfg = this.getCurrentSectorConfig();
    const safeTop = ARENA_CONSTANTS.safeTopInsetPx;
    const marginX = Math.max(16, Math.min(34, this.viewW * 0.03));

    const compact = this.viewW < 600;
    this.hudSectorText.setText(
      compact
        ? `${this.i18n.t('sector')} ${this.run.sector}`
        : `${this.i18n.t('sector')} ${this.run.sector} · ${this.i18n.t(secCfg.nameKey)}`
    );
    this.hudSectorText.setScale(1);
    const maxSectorW = Math.max(90, this.viewW * 0.34);
    if (this.hudSectorText.width > maxSectorW && this.hudSectorText.width > 0) {
      this.hudSectorText.setScale(maxSectorW / this.hudSectorText.width);
    }
    this.hudScoreText.setText(this.computeFinalScore().toLocaleString());

    const mult = this.getComboMultiplier();
    this.hudComboText.setText(mult > 1 ? `${this.i18n.t('combo')} ${mult}x` : '');
    this.hudComboText.setColor(mult >= 8 ? PALETTE.goldHex : PALETTE.cyanHex);

    const tierName = this.i18n.t(EVOLUTION_TIERS[this.run.activeTier - 1].nameKey);
    this.hudTierText.setText(tierName);
    this.hudTierText.setColor(this.run.activeTier === 5 ? PALETTE.goldHex : PALETTE.cyanHex);

    const liveDust = this.computeFinalDust();
    this.hudDustText.setText(`+${liveDust} ${this.i18n.t('dust')}`);
    this.hudBestText.setText(
      `${this.i18n.t('best')}: ${Math.max(save.bestScore, this.computeFinalScore()).toLocaleString()}`
    );

    // Draw Sector / Boss Progress Bar & Bottom Overdrive Bar & Shield Pips
    this.hudBarGfx.clear();

    // Top-left Sector progress bar OR Boss HP bar
    const barW = Math.min(150, this.viewW * 0.3);
    const barX = marginX;
    const barY = safeTop + 26;
    this.hudBarGfx.fillStyle(PALETTE.panelBg, 0.85);
    this.hudBarGfx.fillRoundedRect(barX, barY, barW, 7, 3);

    if (this.boss?.active) {
      const totalHp = this.boss.spec.armorLocksPerPhase * this.boss.spec.hitsPerLock;
      const curHp = this.boss.locks.reduce((sum, l) => sum + (l.active ? Math.max(0, l.hp) : 0), 0);
      const frac = Phaser.Math.Clamp(curHp / Math.max(1, totalHp), 0, 1);
      this.hudBarGfx.fillStyle(PALETTE.danger, 0.95);
      this.hudBarGfx.fillRoundedRect(barX, barY, barW * frac, 7, 3);
    } else {
      const frac = Phaser.Math.Clamp(this.run.sectorElapsedSec / Math.max(1, secCfg.durationSec), 0, 1);
      this.hudBarGfx.fillStyle(PALETTE.cyan, 0.95);
      this.hudBarGfx.fillRoundedRect(barX, barY, barW * frac, 7, 3);
    }

    // Shield pips under Best score on top-right
    for (let i = 0; i < this.run.maxShields; i++) {
      const px = this.viewW - marginX - 6 - i * 16;
      const py = safeTop + 49;
      const filled = i < this.run.shields;
      this.hudBarGfx.fillStyle(filled ? PALETTE.cyan : PALETTE.panelBg, filled ? 0.95 : 0.7);
      this.hudBarGfx.lineStyle(1.4, PALETTE.cyan, 0.85);
      this.hudBarGfx.fillCircle(px, py, 5);
      this.hudBarGfx.strokeCircle(px, py, 5);
    }

    // Bottom-center Overdrive progress bar
    const odW = Math.min(220, this.viewW - 140);
    const odH = 10;
    const odX = this.cx - odW / 2;
    const odY = this.viewH - 28;
    const odFrac =
      this.run.overdriveActiveSec > 0
        ? this.run.overdriveActiveSec / SCORING.overdriveDurationSec
        : this.run.overdriveMeter / SCORING.overdriveMax;

    this.hudBarGfx.fillStyle(PALETTE.panelBg, 0.88);
    this.hudBarGfx.lineStyle(1.3, this.run.activeTier === 5 ? PALETTE.gold : PALETTE.panelBorder, 0.9);
    this.hudBarGfx.fillRoundedRect(odX, odY, odW, odH, 5);
    this.hudBarGfx.strokeRoundedRect(odX, odY, odW, odH, 5);

    if (odFrac > 0.01) {
      this.hudBarGfx.fillStyle(this.run.activeTier === 5 ? PALETTE.gold : PALETTE.amber, 0.95);
      this.hudBarGfx.fillRoundedRect(odX + 1, odY + 1, (odW - 2) * Phaser.Math.Clamp(odFrac, 0, 1), odH - 2, 4);
    }
  }
}
