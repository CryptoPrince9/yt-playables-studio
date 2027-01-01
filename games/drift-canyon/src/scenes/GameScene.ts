import Phaser from 'phaser';
import {
  CHASSIS_KEYS,
  GARAGE_UPGRADES,
  MONETIZATION_CONFIG,
  REWARD_IDS,
  STAGES,
  getChassisTier,
  getCheapestUpgradeCost,
  getStageForDistance,
  getUtcDayKey,
} from '../systems/GameData';
import { PALETTE, TEXTURE_KEYS, getCarTextureKey } from '../systems/VisualArt';
import type { GameMode, GameServices, GarageUpgradeKey } from '../types';

type EntityKind = 'boulder' | 'barricade' | 'rover' | 'convoy' | 'oil' | 'turboPad' | 'coin';

interface RoadEntity {
  kind: EntityKind;
  laneX: number; // normalized road offset -0.44 .. +0.44
  y: number;
  speedRatio: number;
  radius: number;
  sprite: Phaser.GameObjects.Image;
  nearMissed: boolean;
}

interface SkidMark {
  normX: number;
  y: number;
  alpha: number;
}

const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export class GameScene extends Phaser.Scene {
  private services!: GameServices;
  private viewW = 390;
  private viewH = 844;
  private roadLeft = 40;
  private roadWidth = 310;
  private roadCenterX = 195;
  private carY = 670;

  // Graphics & containers (strict depth: modal 80 < toast 85 < pauseScrim 90)
  private worldGfx!: Phaser.GameObjects.Graphics;
  private skidGfx!: Phaser.GameObjects.Graphics;
  private carSprite!: Phaser.GameObjects.Image;
  private shieldRingGfx!: Phaser.GameObjects.Graphics;
  private hudContainer!: Phaser.GameObjects.Container;
  private nitroBtnContainer!: Phaser.GameObjects.Container;
  private modalContainer!: Phaser.GameObjects.Container;
  private toastContainer!: Phaser.GameObjects.Container;
  private pauseScrimContainer!: Phaser.GameObjects.Container;

  // HUD refs
  private hudStageText!: Phaser.GameObjects.Text;
  private hudScoreText!: Phaser.GameObjects.Text;
  private hudCoinsText!: Phaser.GameObjects.Text;
  private nitroBarBg!: Phaser.GameObjects.Graphics;
  private nitroBarFill!: Phaser.GameObjects.Graphics;
  private nitroBarLabel!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private toastBg!: Phaser.GameObjects.Graphics;
  private toastText!: Phaser.GameObjects.Text;

  // Gameplay state
  private mode: GameMode = 'title';
  private carNormX = 0; // -0.42 .. +0.42
  private carVelX = 0;
  private steerTargetNormX: number | null = null;
  private keyLeft = false;
  private keyRight = false;
  private roadScroll = 0;
  private entities: RoadEntity[] = [];
  private skids: SkidMark[] = [];

  // Run telemetry
  private runDistanceM = 0;
  private runScore = 0;
  private runCoins = 0;
  private runNearMisses = 0;
  private runSmashes = 0;
  private runElapsedSec = 0;
  private bankedRunCoins = 0;
  private bankedPlaytimeSec = 0;
  private runCurrentStage = 1;
  private runShields = 0;
  private invulnSec = 0;
  private oilSlipSec = 0;
  private nitroCharge = 0; // 0..100
  private surgeSec = 0;
  private driftCombo = 1;
  private comboTimer = 0;
  private spawnTimer = 0.6;
  private coinTimer = 0.45;
  private shortcutTimer = 18;
  private shortcutActiveSec = 0;
  private shortcutSide = 1;
  private reviveUsedThisRun = false;
  private coinsDoubledThisRun = false;
  private welcomeBonusAwardedThisRun = 0;
  private summaryShownAtMs = 0;

  // Session & pause state
  private sessionRunsCompleted = 0;
  private lastRewardedAtMs = -999_999;
  private ytPaused = false;
  private localPaused = false;
  private toastTimer = 0;
  private unbindPause?: () => void;
  private unbindResume?: () => void;
  private unbindKeydown?: (ev: KeyboardEvent) => void;
  private unbindKeyup?: (ev: KeyboardEvent) => void;

  constructor() {
    super('GameScene');
  }

  public create(): void {
    this.services = this.registry.get('services') as GameServices;
    this.viewW = Math.max(320, this.scale.width);
    this.viewH = Math.max(320, this.scale.height);

    this.worldGfx = this.add.graphics().setDepth(0);
    this.skidGfx = this.add.graphics().setDepth(8);
    this.shieldRingGfx = this.add.graphics().setDepth(24);
    this.carSprite = this.add.image(0, 0, getCarTextureKey(getChassisTier(this.save))).setDepth(22);

    this.hudContainer = this.add.container(0, 0).setDepth(50);
    this.nitroBtnContainer = this.add.container(0, 0).setDepth(55);
    this.modalContainer = this.add.container(0, 0).setDepth(80);
    this.toastContainer = this.add.container(0, 0).setDepth(85).setVisible(false);
    this.pauseScrimContainer = this.add.container(0, 0).setDepth(90).setVisible(false);

    this.buildHud();
    this.buildToast();
    this.buildPauseScrim();
    this.bindInputs();
    this.bindSystemEvents();
    this.checkReturningDayStreak();

    this.computeLayout(this.viewW, this.viewH);
    this.setMode('title');
    this.drawWorld();

    this.scale.on('resize', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());

    if (typeof document !== 'undefined') {
      document.getElementById('boot-splash')?.remove();
    }
    this.services.bridge.notifyGameReady();
    this.syncTelemetry();
  }

  private get save() {
    return this.services.bridge.save;
  }

  private t(key: string, vars?: Record<string, string | number>): string {
    return this.services.i18n.t(key, vars);
  }

  private get isEffectivelyPaused(): boolean {
    return this.ytPaused || this.localPaused;
  }

  private buildHud(): void {
    this.hudStageText = this.add.text(0, 0, '', {
      fontFamily: FONT,
      fontSize: '14px',
      fontStyle: '900',
      color: PALETTE.creamHex,
      stroke: PALETTE.slateHex,
      strokeThickness: 3,
    });
    this.hudScoreText = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '20px',
        fontStyle: '900',
        color: PALETTE.goldHex,
        stroke: PALETTE.slateHex,
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0);
    this.hudCoinsText = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '14px',
        fontStyle: '900',
        color: PALETTE.mintHex,
        stroke: PALETTE.slateHex,
        strokeThickness: 3,
      })
      .setOrigin(1, 0);

    this.nitroBarBg = this.add.graphics();
    this.nitroBarFill = this.add.graphics();
    this.nitroBarLabel = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '11px',
        fontStyle: '900',
        color: PALETTE.creamHex,
      })
      .setOrigin(0.5);

    this.hintText = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '12px',
        fontStyle: '800',
        color: PALETTE.creamHex,
        backgroundColor: '#1B1921',
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(45);

    this.hudContainer.add([
      this.hudStageText,
      this.hudScoreText,
      this.hudCoinsText,
      this.nitroBarBg,
      this.nitroBarFill,
      this.nitroBarLabel,
    ]);
  }

  private buildToast(): void {
    this.toastBg = this.add.graphics();
    this.toastText = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '13px',
        fontStyle: '800',
        color: PALETTE.creamHex,
      })
      .setOrigin(0.5);
    this.toastContainer.add([this.toastBg, this.toastText]);
  }

  private buildPauseScrim(): void {
    const scrim = this.add.graphics();
    const label = this.add
      .text(0, 0, this.t('paused'), {
        fontFamily: FONT,
        fontSize: '36px',
        fontStyle: '900',
        color: PALETTE.creamHex,
      })
      .setOrigin(0.5);
    const btnBg = this.add.graphics();
    const btnTxt = this.add
      .text(0, 0, this.t('resume'), {
        fontFamily: FONT,
        fontSize: '18px',
        fontStyle: '900',
        color: PALETTE.slateHex,
      })
      .setOrigin(0.5);
    const hit = this.add.zone(0, 0, 190, 52).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => {
      if (!this.ytPaused && this.localPaused) {
        this.localPaused = false;
        this.syncPauseScrim();
      }
    });
    this.pauseScrimContainer.add([scrim, label, btnBg, btnTxt, hit]);
    this.pauseScrimContainer.setData('refs', { scrim, label, btnBg, btnTxt, hit });
  }

  private checkReturningDayStreak(): void {
    if (this.save.runsCompleted === 0) return;
    const today = getUtcDayKey();
    if (this.save.dailyStreak.lastClaimDayUtc === today) return;
    const prev = this.save.dailyStreak.lastClaimDayUtc;
    let nextCount = 1;
    if (prev) {
      const diffDays = Math.round(
        (Date.parse(today + 'T00:00:00Z') - Date.parse(prev + 'T00:00:00Z')) / 86_400_000
      );
      nextCount = diffDays === 1 ? Math.min(7, this.save.dailyStreak.count + 1) : 1;
    }
    const reward = 50 + (nextCount - 1) * 20;
    this.services.bridge.updateSave((d) => {
      d.dailyStreak.count = nextCount;
      d.dailyStreak.lastClaimDayUtc = today;
      d.dailyStreak.day1Awarded = true;
      d.coins += reward;
    });
    void this.services.bridge.saveProgress();
    this.showToast(this.t('streak_toast', { day: nextCount, n: reward }));
  }

  private bindSystemEvents(): void {
    this.unbindPause = this.services.bridge.onPause(() => {
      this.ytPaused = true;
      this.steerTargetNormX = null;
      this.keyLeft = false;
      this.keyRight = false;
      void this.services.bridge.saveProgress();
      this.syncPauseScrim();
    });
    this.unbindResume = this.services.bridge.onResume(() => {
      this.ytPaused = false;
      this.syncPauseScrim();
    });
  }

  private bindInputs(): void {
    const updateSteerFromPointer = (pointer: Phaser.Input.Pointer) => {
      if (this.mode !== 'playing' || this.isEffectivelyPaused) return;
      // Ignore taps on the bottom-right Nitro button zone
      if (pointer.x > this.viewW - 122 && pointer.y > this.viewH - 110) return;
      const norm = (pointer.x - this.roadCenterX) / Math.max(120, this.roadWidth);
      this.steerTargetNormX = Phaser.Math.Clamp(norm, -0.42, 0.42);
    };

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.services.audio.unlock();
      updateSteerFromPointer(pointer);
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.isDown) updateSteerFromPointer(pointer);
    });
    this.input.on('pointerup', () => {
      this.steerTargetNormX = null;
    });

    // Native keydown/keyup — NEVER calls preventDefault() on Escape!
    this.unbindKeydown = (ev: KeyboardEvent) => {
      this.services.audio.unlock();
      if (ev.key === 'Escape') {
        if (this.mode === 'garage') this.setMode('title');
        else if (this.mode === 'revive_offer') this.finalizeRunAndShowSummary();
        else if (this.localPaused && !this.ytPaused) {
          this.localPaused = false;
          this.syncPauseScrim();
        }
        return;
      }
      if (this.ytPaused) return;

      if (this.mode === 'title' && (ev.key === 'Enter' || ev.key === ' ')) {
        this.startNewRun(false);
        return;
      }
      if (
        this.mode === 'summary' &&
        (ev.key === 'Enter' || ev.key === ' ') &&
        performance.now() - this.summaryShownAtMs > 400
      ) {
        void this.handlePostSummaryRace(false);
        return;
      }

      if (ev.key === 'p' || ev.key === 'P') {
        if (this.mode === 'playing') {
          this.localPaused = !this.localPaused;
          this.syncPauseScrim();
        }
        return;
      }

      if (this.mode !== 'playing' || this.localPaused) return;
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') this.keyLeft = true;
      if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') this.keyRight = true;
      if (ev.key === ' ' || ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W') {
        this.tryTriggerNitro();
      }
    };

    this.unbindKeyup = (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') this.keyLeft = false;
      if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') this.keyRight = false;
    };

    window.addEventListener('keydown', this.unbindKeydown);
    window.addEventListener('keyup', this.unbindKeyup);
  }

  private startNewRun(fullNitroBoost: boolean): void {
    this.clearEntities();
    this.skids = [];
    this.carNormX = 0;
    this.carVelX = 0;
    this.steerTargetNormX = null;
    this.runDistanceM = 0;
    this.runScore = 0;
    this.runCoins = 0;
    this.runNearMisses = 0;
    this.runSmashes = 0;
    this.runElapsedSec = 0;
    this.bankedRunCoins = 0;
    this.bankedPlaytimeSec = 0;
    this.runCurrentStage = 1;
    this.runShields = this.save.upgrades.bumperArmor;
    this.invulnSec = 0.8;
    this.oilSlipSec = 0;
    this.nitroCharge = fullNitroBoost ? 100 : 25;
    this.surgeSec = fullNitroBoost ? 3.5 : 0;
    this.driftCombo = 1;
    this.comboTimer = 0;
    this.spawnTimer = 0.75;
    this.coinTimer = 0.4;
    this.shortcutTimer = 14;
    this.shortcutActiveSec = 0;
    this.reviveUsedThisRun = false;
    this.coinsDoubledThisRun = false;
    this.welcomeBonusAwardedThisRun = 0;

    this.carSprite.setTexture(getCarTextureKey(getChassisTier(this.save))).setRotation(0);
    this.services.audio.play(fullNitroBoost ? 'nitro' : 'tap');
    this.setMode('playing');
  }

  private clearEntities(): void {
    for (const e of this.entities) e.sprite.destroy();
    this.entities = [];
  }

  private tryTriggerNitro(): void {
    if (this.mode !== 'playing' || this.surgeSec > 0 || this.nitroCharge < 35) return;
    const duration = 2.6 + (this.nitroCharge / 100) * (1.8 + this.save.upgrades.nitroSurge * 0.45);
    this.surgeSec = duration;
    this.nitroCharge = 0;
    this.driftCombo = Math.min(8, this.driftCombo + 1);
    this.comboTimer = 5.0;
    this.services.audio.play('nitro');
    this.spawnFloatingText(this.carSprite.x, this.carSprite.y - 44, this.t('surge_active'), PALETTE.flameHex);
    this.renderNitroButton();
  }

  private spawnRoadEntity(kind: EntityKind, forcedLaneX?: number): void {
    const laneX =
      forcedLaneX !== undefined
        ? forcedLaneX
        : Phaser.Math.FloatBetween(-0.37, 0.37);
    const screenX = this.roadCenterX + laneX * this.roadWidth;
    const texMap: Record<EntityKind, string> = {
      boulder: TEXTURE_KEYS.boulder,
      barricade: TEXTURE_KEYS.barricade,
      rover: TEXTURE_KEYS.rover,
      convoy: TEXTURE_KEYS.convoy,
      oil: TEXTURE_KEYS.oil,
      turboPad: TEXTURE_KEYS.turboPad,
      coin: TEXTURE_KEYS.coin,
    };
    const radiusMap: Record<EntityKind, number> = {
      boulder: 26,
      barricade: 30,
      rover: 24,
      convoy: 28,
      oil: 26,
      turboPad: 28,
      coin: 20,
    };
    const speedRatioMap: Record<EntityKind, number> = {
      boulder: 1.0,
      barricade: 1.0,
      rover: 0.72,
      convoy: 0.58,
      oil: 1.0,
      turboPad: 1.0,
      coin: 1.0,
    };
    const scale = Phaser.Math.Clamp(this.roadWidth / 340, 0.78, 1.15);
    const sprite = this.add
      .image(screenX, -80, texMap[kind])
      .setScale(scale)
      .setDepth(kind === 'oil' || kind === 'turboPad' ? 12 : 18);

    this.entities.push({
      kind,
      laneX,
      y: -80,
      speedRatio: speedRatioMap[kind],
      radius: radiusMap[kind] * scale,
      sprite,
      nearMissed: false,
    });
  }

  public override update(_time: number, delta: number): void {
    if (this.isEffectivelyPaused) return;
    const dt = Math.min(0.05, delta * 0.001);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastContainer.setVisible(false);
    }

    // Gentle rolling attract backdrop on title
    if (this.mode !== 'playing') {
      this.roadScroll = (this.roadScroll + 150 * dt) % 80;
      this.drawWorld();
      return;
    }

    this.runElapsedSec += dt;
    if (this.invulnSec > 0) this.invulnSec = Math.max(0, this.invulnSec - dt);
    if (this.oilSlipSec > 0) this.oilSlipSec = Math.max(0, this.oilSlipSec - dt);
    if (this.surgeSec > 0) {
      this.surgeSec = Math.max(0, this.surgeSec - dt);
      if (this.surgeSec === 0) this.renderNitroButton();
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.driftCombo = 1;
    }

    const stageDef = getStageForDistance(this.runDistanceM, this.save.prestigeLevel);
    if (stageDef.stage > this.runCurrentStage) {
      this.runCurrentStage = stageDef.stage;
      this.services.audio.play('stageUp');
      this.showToast(this.t('stage_up', { n: stageDef.stage, name: this.t(stageDef.nameKey) }));
      this.services.bridge.logCoreEvent('LEVEL_COMPLETED', { stage: stageDef.stage });
      if (stageDef.stage > 10 && !this.save.campaignCompleted) {
        this.triggerCupComplete();
        return;
      }
    }

    const engineMult = 1 + this.save.upgrades.engineSpeed * 0.07;
    const surgeMult = this.surgeSec > 0 ? 1.55 : 1.0;
    const forwardSpeed = stageDef.baseSpeed * engineMult * surgeMult;
    this.roadScroll = (this.roadScroll + forwardSpeed * dt) % 80;
    this.runDistanceM += (forwardSpeed * dt) * 0.095;
    this.runScore = Math.max(
      this.runScore,
      Math.floor(this.runDistanceM * 4 * (1 + (this.driftCombo - 1) * 0.15) + this.runSmashes * 50 + this.runNearMisses * 35)
    );

    // Steering + Apex Drift charge physics
    let desiredVel = 0;
    if (this.steerTargetNormX !== null) {
      const diff = this.steerTargetNormX - this.carNormX;
      desiredVel = Phaser.Math.Clamp(diff * 8.5, -2.4, 2.4);
    } else {
      const dir = (this.keyRight ? 1 : 0) - (this.keyLeft ? 1 : 0);
      desiredVel = dir * 1.45;
    }
    if (stageDef.hasCrosswind) {
      desiredVel += Math.sin(this.runElapsedSec * 1.6) * 0.18;
    }
    if (this.oilSlipSec > 0) {
      desiredVel += Math.sin(this.runElapsedSec * 18) * 0.75;
    }

    const grip = this.oilSlipSec > 0 ? 3.5 : 11.5;
    this.carVelX = Phaser.Math.Linear(this.carVelX, desiredVel, Math.min(1, grip * dt));
    this.carNormX = Phaser.Math.Clamp(this.carNormX + this.carVelX * dt, -0.42, 0.42);
    const carScreenX = this.roadCenterX + this.carNormX * this.roadWidth;
    this.carSprite.setPosition(carScreenX, this.carY);
    const driftAngle = Phaser.Math.Clamp(this.carVelX * 0.24, -0.42, 0.42);
    this.carSprite.setRotation(driftAngle);
    this.carSprite.setAlpha(this.invulnSec > 0 && Math.floor(this.runElapsedSec * 16) % 2 === 0 ? 0.55 : 1);

    // Hard drifting charges Snap-Nitro & lays twin skid marks!
    const driftMag = Math.abs(this.carVelX);
    if (driftMag > 0.55 && this.surgeSec <= 0) {
      const chargeRate = 9.5 * (1 + this.save.upgrades.driftCharge * 0.18);
      this.nitroCharge = Math.min(100, this.nitroCharge + driftMag * chargeRate * dt);
      if (!this.save.settings.reducedMotion) {
        this.skids.push({ normX: this.carNormX - 0.035, y: this.carY + 26, alpha: 0.45 });
        this.skids.push({ normX: this.carNormX + 0.035, y: this.carY + 26, alpha: 0.45 });
      }
    }

    // Split-Canyon Risk-Reward Shortcut cadence
    if (this.shortcutActiveSec > 0) {
      this.shortcutActiveSec = Math.max(0, this.shortcutActiveSec - dt);
    } else {
      this.shortcutTimer -= dt;
      if (this.shortcutTimer <= 0) {
        this.shortcutTimer = 18;
        this.shortcutActiveSec = 6.5;
        this.shortcutSide = Math.random() < 0.5 ? -1 : 1;
        this.spawnRoadEntity('turboPad', this.shortcutSide * 0.31);
      }
    }

    // Spawn hazards & collectibles
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = stageDef.spawnIntervalSec * (this.surgeSec > 0 ? 0.78 : 1);
      const roll = Math.random();
      if (stageDef.hasConvoy && roll < 0.18) this.spawnRoadEntity('convoy');
      else if (stageDef.hasOil && roll < 0.32) this.spawnRoadEntity('oil');
      else if (roll < 0.54) this.spawnRoadEntity('barricade');
      else if (roll < 0.78) this.spawnRoadEntity('rover');
      else this.spawnRoadEntity('boulder');
    }

    this.coinTimer -= dt;
    if (this.coinTimer <= 0) {
      this.coinTimer = 0.55;
      const lane =
        this.shortcutActiveSec > 0 && Math.random() < 0.65
          ? this.shortcutSide * 0.31
          : Phaser.Math.FloatBetween(-0.36, 0.36);
      this.spawnRoadEntity(Math.random() < 0.14 ? 'turboPad' : 'coin', lane);
    }

    // Update skids & entities
    for (let i = this.skids.length - 1; i >= 0; i--) {
      this.skids[i].y += forwardSpeed * dt;
      this.skids[i].alpha -= dt * 0.65;
      if (this.skids[i].alpha <= 0 || this.skids[i].y > this.viewH + 20) {
        this.skids.splice(i, 1);
      }
    }

    const magnetRadius = 52 + this.save.upgrades.coinMagnet * 26;
    const carRadius = 21;

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      e.y += forwardSpeed * e.speedRatio * dt;
      let sx = this.roadCenterX + e.laneX * this.roadWidth;

      // Coin magnet pull
      if (e.kind === 'coin') {
        const dist = Math.hypot(carScreenX - sx, this.carY - e.y);
        if (dist < magnetRadius) {
          sx = Phaser.Math.Linear(sx, carScreenX, Math.min(1, 14 * dt));
          e.laneX = (sx - this.roadCenterX) / Math.max(120, this.roadWidth);
          e.y = Phaser.Math.Linear(e.y, this.carY, Math.min(1, 14 * dt));
        }
      }

      e.sprite.setPosition(sx, e.y);
      const dist = Math.hypot(carScreenX - sx, this.carY - e.y);

      if (e.kind === 'coin' && dist < carRadius + e.radius) {
        const coinMult =
          (1 + this.save.upgrades.coinMagnet * 0.15) *
          (1 + this.save.prestigeLevel * 0.35) *
          (this.shortcutActiveSec > 0 ? 1.5 : 1);
        this.runCoins += Math.max(1, Math.round(3 * coinMult));
        this.services.audio.play('coin', 0.95 + Math.min(0.45, this.driftCombo * 0.05));
        this.spawnSparkBurst(sx, e.y, PALETTE.gold, 5);
        e.sprite.destroy();
        this.entities.splice(i, 1);
        continue;
      }

      if (e.kind === 'turboPad' && dist < carRadius + e.radius) {
        this.nitroCharge = Math.min(100, this.nitroCharge + 35);
        this.surgeSec = Math.max(this.surgeSec, 1.4);
        this.services.audio.play('boostPad');
        this.spawnFloatingText(sx, e.y - 26, this.t('shortcut_pop'), PALETTE.mintHex);
        e.sprite.destroy();
        this.entities.splice(i, 1);
        continue;
      }

      if (e.kind === 'oil' && dist < carRadius + e.radius) {
        if (this.surgeSec <= 0 && this.invulnSec <= 0) {
          this.oilSlipSec = 1.1;
          this.services.audio.play('tap');
        }
        e.sprite.destroy();
        this.entities.splice(i, 1);
        continue;
      }

      // Solid hazards: boulder, barricade, rover, convoy
      if (e.kind === 'boulder' || e.kind === 'barricade' || e.kind === 'rover' || e.kind === 'convoy') {
        if (dist < carRadius + e.radius * 0.78) {
          if (this.surgeSec > 0 && (e.kind === 'barricade' || e.kind === 'boulder')) {
            this.runSmashes += 1;
            this.runCoins += 4;
            this.services.audio.play('smash');
            this.spawnSparkBurst(sx, e.y, PALETTE.flame, 10);
            this.spawnFloatingText(sx, e.y - 22, this.t('smash_pop'), PALETTE.goldHex);
            e.sprite.destroy();
            this.entities.splice(i, 1);
            continue;
          } else if (this.invulnSec > 0) {
            e.sprite.destroy();
            this.entities.splice(i, 1);
            continue;
          } else if (this.runShields > 0) {
            this.runShields -= 1;
            this.invulnSec = 1.6;
            this.services.audio.play('shield');
            this.spawnSparkBurst(carScreenX, this.carY, PALETTE.mint, 12);
            e.sprite.destroy();
            this.entities.splice(i, 1);
            continue;
          } else {
            this.handleCrash();
            return;
          }
        } else if (!e.nearMissed && e.y > this.carY + 12 && dist < carRadius + e.radius + 46) {
          e.nearMissed = true;
          this.runNearMisses += 1;
          this.driftCombo = Math.min(8, this.driftCombo + 1);
          this.comboTimer = 4.2;
          this.nitroCharge = Math.min(
            100,
            this.nitroCharge + 18 * (1 + this.save.upgrades.driftCharge * 0.18)
          );
          this.services.audio.play('nearMiss', 1 + this.driftCombo * 0.06);
          this.spawnFloatingText(
            carScreenX,
            this.carY - 38,
            `${this.t('near_miss')} x${this.driftCombo}`,
            PALETTE.mintHex
          );
        }
      }

      if (e.y > this.viewH + 100) {
        e.sprite.destroy();
        this.entities.splice(i, 1);
      }
    }

    this.drawWorld();
    this.updateHud();
    this.syncTelemetry();
  }

  private handleCrash(): void {
    this.services.audio.play('crash');
    this.spawnSparkBurst(this.carSprite.x, this.carSprite.y, PALETTE.danger, 14);
    if (!this.reviveUsedThisRun) {
      this.setMode('revive_offer');
    } else {
      this.finalizeRunAndShowSummary();
    }
  }

  private async triggerRewardedPitRepair(): Promise<void> {
    const earned = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.pitRepair);
    if (!earned) return;
    this.lastRewardedAtMs = performance.now();
    this.reviveUsedThisRun = true;
    this.invulnSec = 3.0;
    this.runShields = Math.max(1, this.runShields);
    // Clear hazards near player car
    for (let i = this.entities.length - 1; i >= 0; i--) {
      if (this.entities[i].y > this.carY - 260) {
        this.entities[i].sprite.destroy();
        this.entities.splice(i, 1);
      }
    }
    this.services.audio.play('reward');
    this.setMode('playing');
  }

  private triggerCupComplete(): void {
    const deltaCoins = Math.max(0, this.runCoins - this.bankedRunCoins);
    const deltaSec = Math.max(0, Math.round(this.runElapsedSec - this.bankedPlaytimeSec));
    this.bankedRunCoins = this.runCoins;
    this.bankedPlaytimeSec = this.runElapsedSec;

    this.services.bridge.updateSave((d) => {
      d.campaignCompleted = true;
      d.coins += deltaCoins + 150;
      d.bestDistanceM = Math.max(d.bestDistanceM, Math.floor(this.runDistanceM));
      d.highestStage = Math.max(d.highestStage, 10);
      d.stats.totalPlaytimeSec += deltaSec;
    });
    void this.services.bridge.submitScore(Math.max(this.save.bestScore, this.runScore));
    this.services.audio.play('stageUp');
    this.setMode('cup_complete');
  }

  private enterEndlessHorizonPrestige(): void {
    this.services.bridge.updateSave((d) => {
      d.prestigeLevel += 1;
    });
    void this.services.bridge.saveProgress();
    this.invulnSec = 2.0;
    this.setMode('playing');
  }

  private finalizeRunAndShowSummary(): void {
    const deltaCoins = Math.max(0, this.runCoins - this.bankedRunCoins);
    const deltaSec = Math.max(0, Math.round(this.runElapsedSec - this.bankedPlaytimeSec));
    this.bankedRunCoins = this.runCoins;
    this.bankedPlaytimeSec = this.runElapsedSec;

    const isFirstEverRun = this.save.runsCompleted === 0 && !this.save.dailyStreak.day1Awarded;
    const welcomeBonus = isFirstEverRun ? 50 : 0;
    this.welcomeBonusAwardedThisRun = welcomeBonus;

    const participationFloor = Math.max(10, Math.round(deltaSec * 0.4));
    const payout = Math.max(deltaCoins, participationFloor);
    const newBest = this.runScore > this.save.bestScore;

    this.services.bridge.updateSave((d) => {
      d.coins += payout + welcomeBonus;
      d.runsCompleted += 1;
      d.bestDistanceM = Math.max(d.bestDistanceM, Math.floor(this.runDistanceM));
      d.highestStage = Math.max(d.highestStage, this.runCurrentStage);
      d.stats.totalNearMisses += this.runNearMisses;
      d.stats.totalSmashes += this.runSmashes;
      d.stats.totalPlaytimeSec += deltaSec;
      if (welcomeBonus > 0) {
        d.dailyStreak.day1Awarded = true;
        d.dailyStreak.count = 1;
        d.dailyStreak.lastClaimDayUtc = getUtcDayKey();
      }
    });
    this.sessionRunsCompleted += 1;

    if (newBest) {
      void this.services.bridge.submitScore(this.runScore);
    } else {
      void this.services.bridge.saveProgress();
    }

    this.summaryShownAtMs = performance.now();
    this.setMode('summary');
  }

  private async handleRewardedDoubleCoins(): Promise<void> {
    if (this.coinsDoubledThisRun) return;
    const earned = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.doubleCoins);
    if (!earned) return;
    this.lastRewardedAtMs = performance.now();
    this.coinsDoubledThisRun = true;
    const bonus = Math.max(10, this.runCoins);
    this.services.bridge.updateSave((d) => {
      d.coins += bonus;
    });
    void this.services.bridge.saveProgress();
    this.services.audio.play('reward');
    this.renderModal();
    this.updateHud();
  }

  private async handlePostSummaryRace(nitroBoost: boolean): Promise<void> {
    if (nitroBoost) {
      const earned = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.nitroLaunch);
      if (earned) {
        this.lastRewardedAtMs = performance.now();
        this.startNewRun(true);
        return;
      }
    }
    // Natural transition interstitial with post-increment `<= 1` skipFirstRun guard!
    await this.maybeRequestInterstitial();
    this.startNewRun(false);
  }

  private async maybeRequestInterstitial(): Promise<void> {
    if (MONETIZATION_CONFIG.skipFirstRun && this.save.runsCompleted <= 1) return;
    if (this.sessionRunsCompleted <= 1) return;
    if (this.runElapsedSec < MONETIZATION_CONFIG.minRunDurationSec) return;
    if (performance.now() - this.lastRewardedAtMs < MONETIZATION_CONFIG.postRewardedGraceMs) return;
    await this.services.bridge.requestInterstitialAtTransition();
  }

  private buyUpgrade(id: GarageUpgradeKey): void {
    const def = GARAGE_UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const lvl = this.save.upgrades[id] ?? 0;
    if (lvl >= def.maxLevel) return;
    const cost = def.costs[lvl];
    if (this.save.coins < cost) return;
    this.services.bridge.updateSave((d) => {
      d.coins -= cost;
      d.upgrades[id] = lvl + 1;
    });
    this.carSprite.setTexture(getCarTextureKey(getChassisTier(this.save)));
    this.services.audio.play('upgrade');
    void this.services.bridge.saveProgress();
    this.updateHud();
    this.renderModal();
  }

  // =========================================================================
  // RESPONSIVE RENDERING (9:16, 1:1, 16:9, 21:9 — ZERO BLACK BARS!)
  // =========================================================================
  private handleResize(gameSize: Phaser.Structs.Size): void {
    this.computeLayout(gameSize.width, gameSize.height);
    this.drawWorld();
    this.updateHud();
    this.renderNitroButton();
    this.renderModal();
    this.layoutToast();
    this.syncPauseScrim();
  }

  private computeLayout(w: number, h: number): void {
    this.viewW = Math.max(320, w);
    this.viewH = Math.max(320, h);
    this.roadWidth = Phaser.Math.Clamp(this.viewW * 0.72, 260, Math.min(540, this.viewW - 44));
    this.roadCenterX = this.viewW * 0.5;
    this.roadLeft = this.roadCenterX - this.roadWidth * 0.5;
    this.carY = this.viewH - Math.max(116, this.viewH * 0.19);
    const carScale = Phaser.Math.Clamp(this.roadWidth / 340, 0.78, 1.15);
    this.carSprite
      .setPosition(this.roadCenterX + this.carNormX * this.roadWidth, this.carY)
      .setScale(carScale);
  }

  private drawWorld(): void {
    const g = this.worldGfx;
    g.clear();
    const w = this.viewW;
    const h = this.viewH;
    const hc = this.save.settings.highContrast;

    // Full-bleed red-rock desert canyon terrain (zero black/blurred sidebars!)
    g.fillGradientStyle(PALETTE.canyonSand, PALETTE.canyonSand, PALETTE.canyonDark, PALETTE.canyonDark, 1);
    g.fillRect(0, 0, w, h);

    // Scrolling stylized red-rock mesa cliffs flanking the highway
    const scroll = this.roadScroll;
    g.fillStyle(PALETTE.mesaShadow, 0.55);
    for (let y = -80 + (scroll % 80); y < h + 80; y += 80) {
      g.fillRoundedRect(0, y, Math.max(16, this.roadLeft - 14), 52, 10);
      g.fillRoundedRect(this.roadLeft + this.roadWidth + 14, y + 36, Math.max(16, w - (this.roadLeft + this.roadWidth + 14)), 52, 10);
    }

    // Road shoulders & Asphalt Highway
    g.fillStyle(PALETTE.asphaltEdge, 1);
    g.fillRect(this.roadLeft - 10, 0, this.roadWidth + 20, h);
    g.fillStyle(hc ? 0x16141c : PALETTE.asphalt, 1);
    g.fillRect(this.roadLeft, 0, this.roadWidth, h);

    // Split-Canyon Mint Boost Corridor glow
    if (this.shortcutActiveSec > 0) {
      const stripW = this.roadWidth * 0.28;
      const stripX = this.shortcutSide < 0 ? this.roadLeft + 8 : this.roadLeft + this.roadWidth - stripW - 8;
      g.fillStyle(PALETTE.mint, 0.14);
      g.fillRect(stripX, 0, stripW, h);
      g.lineStyle(2.5, PALETTE.mint, 0.65);
      g.strokeRect(stripX, 0, stripW, h);
    }

    // Scrolling rumble strips & dashed canyon lane dividers
    for (let y = -80 + scroll; y < h + 80; y += 80) {
      g.fillStyle(PALETTE.flame, 0.9);
      g.fillRect(this.roadLeft - 8, y, 8, 36);
      g.fillRect(this.roadLeft + this.roadWidth, y, 8, 36);
      g.fillStyle(PALETTE.cream, 0.9);
      g.fillRect(this.roadLeft - 8, y + 36, 8, 36);
      g.fillRect(this.roadLeft + this.roadWidth, y + 36, 8, 36);

      g.fillStyle(PALETTE.laneMark, 0.72);
      g.fillRect(this.roadCenterX - 3, y + 10, 6, 38);
      g.fillStyle(PALETTE.cream, 0.25);
      g.fillRect(this.roadLeft + this.roadWidth * 0.25 - 2, y + 18, 4, 28);
      g.fillRect(this.roadLeft + this.roadWidth * 0.75 - 2, y + 18, 4, 28);
    }

    // Tire drift skid marks
    this.skidGfx.clear();
    for (const s of this.skids) {
      this.skidGfx.fillStyle(0x110e15, s.alpha);
      this.skidGfx.fillCircle(this.roadCenterX + s.normX * this.roadWidth, s.y, 4);
    }

    // Armor shield & Nitro Surge glow aura around car
    this.shieldRingGfx.clear();
    if (this.surgeSec > 0) {
      this.shieldRingGfx.lineStyle(4, PALETTE.flame, 0.85);
      this.shieldRingGfx.strokeCircle(this.carSprite.x, this.carSprite.y, 48);
    } else if (this.runShields > 0 && this.mode === 'playing') {
      this.shieldRingGfx.lineStyle(3, PALETTE.mint, 0.78);
      this.shieldRingGfx.strokeCircle(this.carSprite.x, this.carSprite.y, 44);
    }
  }

  private updateHud(): void {
    const safeTop = 56;
    const compact = this.viewW < 600;
    const stageDef = getStageForDistance(this.runDistanceM, this.save.prestigeLevel);
    const stageStr = compact
      ? `${this.t('stage_short', { n: stageDef.stage })} · ${Math.floor(this.runDistanceM)}m`
      : `STAGE ${stageDef.stage} · ${this.t(stageDef.nameKey)}`;

    this.hudStageText.setPosition(14, safeTop + 4).setText(stageStr).setScale(1);
    const maxStW = Math.max(92, this.viewW * 0.34);
    if (this.hudStageText.width > maxStW) this.hudStageText.setScale(maxStW / this.hudStageText.width);

    this.hudScoreText
      .setPosition(this.viewW * 0.5, safeTop + 2)
      .setText(String(this.mode === 'playing' ? this.runScore.toLocaleString() : this.save.bestScore.toLocaleString()));

    const shownCoins = this.mode === 'playing' ? this.runCoins : this.save.coins;
    this.hudCoinsText
      .setPosition(this.viewW - 14, safeTop + 4)
      .setText(this.t('coins_lbl', { n: shownCoins.toLocaleString() }))
      .setScale(1);
    const maxCoinW = Math.max(88, this.viewW * 0.32);
    if (this.hudCoinsText.width > maxCoinW) this.hudCoinsText.setScale(maxCoinW / this.hudCoinsText.width);

    // Nitro Charge bar below top HUD
    const barW = Math.min(260, this.viewW - 48);
    const barX = (this.viewW - barW) * 0.5;
    const barY = safeTop + 30;
    const pct = this.surgeSec > 0 ? 1 : this.nitroCharge / 100;

    this.nitroBarBg.clear();
    this.nitroBarBg.fillStyle(PALETTE.slate, 0.72);
    this.nitroBarBg.fillRoundedRect(barX, barY, barW, 15, 7.5);
    this.nitroBarBg.lineStyle(1.5, PALETTE.gold, 0.75);
    this.nitroBarBg.strokeRoundedRect(barX, barY, barW, 15, 7.5);

    this.nitroBarFill.clear();
    if (pct > 0.02) {
      this.nitroBarFill.fillStyle(this.surgeSec > 0 ? PALETTE.flame : PALETTE.mint, 1);
      this.nitroBarFill.fillRoundedRect(barX + 1.5, barY + 1.5, Math.max(10, (barW - 3) * pct), 12, 6);
    }
    this.nitroBarLabel
      .setPosition(this.viewW * 0.5, barY + 7.5)
      .setText(this.surgeSec > 0 ? `${this.t('surge_active')} x${this.driftCombo}` : `NITRO ${Math.floor(this.nitroCharge)}%`);

    const narrow = this.viewW < 520;
    const hintX = narrow ? (this.viewW - 108) * 0.5 : this.viewW * 0.5;
    const maxHintW = narrow ? this.viewW - 126 : this.viewW - 220;
    this.hintText
      .setVisible(this.mode === 'playing' && this.runElapsedSec < 5.5)
      .setText(this.t('hint_steer'))
      .setScale(1)
      .setPosition(hintX, this.viewH - 32);
    if (this.hintText.width > maxHintW) {
      this.hintText.setScale(maxHintW / this.hintText.width);
    }
  }

  private renderNitroButton(): void {
    this.nitroBtnContainer.removeAll(true);
    if (this.mode !== 'playing') return;
    const ready = this.nitroCharge >= 35 || this.surgeSec > 0;
    const bx = this.viewW - 62;
    const by = this.viewH - 62;
    const g = this.add.graphics();
    g.fillStyle(this.surgeSec > 0 ? PALETTE.flame : ready ? PALETTE.mint : 0x3b3642, 0.95);
    g.lineStyle(3, PALETTE.cream, 0.9);
    g.fillCircle(bx, by, 38);
    g.strokeCircle(bx, by, 38);
    const txt = this.add
      .text(bx, by, this.surgeSec > 0 ? 'MAX' : this.t('nitro_btn'), {
        fontFamily: FONT,
        fontSize: '13px',
        fontStyle: '900',
        color: PALETTE.slateHex,
      })
      .setOrigin(0.5);
    const hit = this.add.zone(bx, by, 84, 84).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => this.tryTriggerNitro());
    this.nitroBtnContainer.add([g, txt, hit]);
  }

  private setMode(next: GameMode): void {
    this.mode = next;
    this.updateHud();
    this.renderNitroButton();
    this.renderModal();
    this.layoutToast();
    this.syncTelemetry();
  }

  private addModalButton(
    cx: number,
    cy: number,
    w: number,
    h: number,
    label: string,
    bgColor: number,
    textColor: string,
    borderColor: number,
    onClick: () => void,
    badge = false
  ): void {
    const safeH = Math.max(44, h);
    const g = this.add.graphics();
    g.fillStyle(bgColor, 1);
    g.lineStyle(badge ? 3.5 : 2.5, borderColor, 1);
    g.fillRoundedRect(cx - w * 0.5, cy - safeH * 0.5, w, safeH, 12);
    g.strokeRoundedRect(cx - w * 0.5, cy - safeH * 0.5, w, safeH, 12);
    const txt = this.add
      .text(cx, cy, label, {
        fontFamily: FONT,
        fontSize: '15px',
        fontStyle: '900',
        color: textColor,
      })
      .setOrigin(0.5);
    if (txt.width > w - 18) txt.setScale((w - 18) / txt.width);
    const hit = this.add.zone(cx, cy, w, safeH).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', onClick);
    this.modalContainer.add([g, txt, hit]);
    if (badge) {
      const star = this.add
        .text(cx + w * 0.5 - 10, cy - safeH * 0.5 + 4, '★', {
          fontFamily: FONT,
          fontSize: '16px',
          fontStyle: '900',
          color: PALETTE.goldHex,
        })
        .setOrigin(0.5);
      this.modalContainer.add(star);
    }
  }

  private renderModal(): void {
    this.modalContainer.removeAll(true);
    if (this.mode === 'playing') return;

    const scrim = this.add.graphics();
    scrim.fillStyle(PALETTE.slate, 0.55);
    scrim.fillRect(0, 0, this.viewW, this.viewH);
    this.modalContainer.add(scrim);

    const cx = this.viewW * 0.5;
    const cy = Math.max(200, this.viewH * 0.5);
    const cheapest = getCheapestUpgradeCost(this.save);
    const upgradeReady = cheapest !== null && this.save.coins >= cheapest;

    if (this.mode === 'title') {
      const panelW = Math.min(350, this.viewW - 32);
      const panelH = 335;
      const card = this.add.graphics();
      card.fillStyle(PALETTE.panelBg, 0.96);
      card.lineStyle(3, PALETTE.panelBorder, 1);
      card.fillRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
      card.strokeRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);

      const chassisTier = getChassisTier(this.save);
      const carPreview = this.add.image(cx, cy - 104, getCarTextureKey(chassisTier)).setScale(0.75).setRotation(-0.18);
      const title = this.add
        .text(cx, cy - 44, this.t('title'), {
          fontFamily: FONT,
          fontSize: '30px',
          fontStyle: '900',
          color: PALETTE.creamHex,
        })
        .setOrigin(0.5);
      const sub = this.add
        .text(cx, cy - 12, `${this.t('subtitle')} · ${this.t(CHASSIS_KEYS[chassisTier - 1])}`, {
          fontFamily: FONT,
          fontSize: '12px',
          fontStyle: '800',
          color: PALETTE.goldHex,
        })
        .setOrigin(0.5);
      this.modalContainer.add([card, carPreview, title, sub]);

      this.addModalButton(cx, cy + 40, panelW - 44, 52, this.t('race'), PALETTE.flame, PALETTE.creamHex, PALETTE.gold, () =>
        this.startNewRun(false)
      );
      this.addModalButton(
        cx,
        cy + 98,
        panelW - 44,
        46,
        this.t('nitro_ad'),
        0x22363b,
        PALETTE.mintHex,
        PALETTE.mint,
        async () => {
          const ok = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.nitroLaunch);
          if (ok) {
            this.lastRewardedAtMs = performance.now();
            this.startNewRun(true);
          }
        }
      );
      this.addModalButton(
        cx,
        cy + 148,
        panelW - 44,
        44,
        `${this.t('garage')} · ${this.t('coins_lbl', { n: this.save.coins })}`,
        0x362a38,
        PALETTE.creamHex,
        upgradeReady ? PALETTE.gold : PALETTE.panelBorder,
        () => this.setMode('garage'),
        upgradeReady
      );
      return;
    }

    if (this.mode === 'revive_offer') {
      const panelW = Math.min(350, this.viewW - 32);
      const panelH = 230;
      const card = this.add.graphics();
      card.fillStyle(PALETTE.panelBg, 0.98);
      card.lineStyle(3, PALETTE.danger, 1);
      card.fillRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
      card.strokeRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
      const title = this.add
        .text(cx, cy - 72, this.t('crash_title'), {
          fontFamily: FONT,
          fontSize: '26px',
          fontStyle: '900',
          color: PALETTE.dangerHex,
        })
        .setOrigin(0.5);
      const stat = this.add
        .text(cx, cy - 36, `${Math.floor(this.runDistanceM)}m  ·  SCORE ${this.runScore.toLocaleString()}`, {
          fontFamily: FONT,
          fontSize: '14px',
          fontStyle: '800',
          color: PALETTE.creamHex,
        })
        .setOrigin(0.5);
      this.modalContainer.add([card, title, stat]);

      this.addModalButton(cx, cy + 20, panelW - 40, 48, this.t('pit_repair_ad'), PALETTE.mint, PALETTE.slateHex, PALETTE.cream, () =>
        void this.triggerRewardedPitRepair()
      );
      this.addModalButton(cx, cy + 78, panelW - 40, 48, this.t('continue_free'), 0x3b3140, PALETTE.creamHex, PALETTE.panelBorder, () =>
        this.finalizeRunAndShowSummary()
      );
      return;
    }

    if (this.mode === 'summary') {
      const panelW = Math.min(360, this.viewW - 28);
      const panelH = this.welcomeBonusAwardedThisRun > 0 ? 350 : 315;
      const card = this.add.graphics();
      card.fillStyle(PALETTE.panelBg, 0.98);
      card.lineStyle(3, PALETTE.gold, 1);
      card.fillRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
      card.strokeRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);

      const title = this.add
        .text(cx, cy - panelH * 0.5 + 32, this.t('summary_title'), {
          fontFamily: FONT,
          fontSize: '24px',
          fontStyle: '900',
          color: PALETTE.creamHex,
        })
        .setOrigin(0.5);
      const stats = this.add
        .text(
          cx,
          cy - panelH * 0.5 + 72,
          `SCORE ${this.runScore.toLocaleString()}  ·  ${Math.floor(this.runDistanceM)}m\n+${this.runCoins} COINS  ·  ${this.t('best_lbl', { n: this.save.bestScore.toLocaleString() })}`,
          {
            fontFamily: FONT,
            fontSize: '14px',
            fontStyle: '800',
            color: PALETTE.goldHex,
            align: 'center',
          }
        )
        .setOrigin(0.5);
      this.modalContainer.add([card, title, stats]);

      if (this.welcomeBonusAwardedThisRun > 0) {
        const pill = this.add
          .text(cx, cy - panelH * 0.5 + 114, this.t('welcome_bonus', { n: this.welcomeBonusAwardedThisRun }), {
            fontFamily: FONT,
            fontSize: '12px',
            fontStyle: '800',
            color: PALETTE.slateHex,
            backgroundColor: PALETTE.goldHex,
            padding: { x: 10, y: 4 },
          })
          .setOrigin(0.5);
        if (pill.width > panelW - 24) pill.setScale((panelW - 24) / pill.width);
        this.modalContainer.add(pill);
      }

      if (!this.coinsDoubledThisRun) {
        this.addModalButton(cx, cy + panelH * 0.5 - 156, panelW - 40, 46, this.t('double_coins_ad'), PALETTE.gold, PALETTE.slateHex, PALETTE.cream, () =>
          void this.handleRewardedDoubleCoins()
        );
      }
      this.addModalButton(cx, cy + panelH * 0.5 - 98, panelW - 40, 48, this.t('race_again'), PALETTE.flame, PALETTE.creamHex, PALETTE.gold, () =>
        void this.handlePostSummaryRace(false)
      );
      this.addModalButton(
        cx,
        cy + panelH * 0.5 - 42,
        panelW - 40,
        44,
        `${this.t('garage')} (${this.save.coins})`,
        0x362a38,
        PALETTE.creamHex,
        upgradeReady ? PALETTE.gold : PALETTE.panelBorder,
        () => this.setMode('garage'),
        upgradeReady
      );
      return;
    }

    if (this.mode === 'cup_complete') {
      const panelW = Math.min(380, this.viewW - 28);
      const panelH = 270;
      const card = this.add.graphics();
      card.fillStyle(PALETTE.panelBg, 0.98);
      card.lineStyle(3.5, PALETTE.gold, 1);
      card.fillRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
      card.strokeRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
      const title = this.add
        .text(cx, cy - 82, this.t('cup_title'), {
          fontFamily: FONT,
          fontSize: '22px',
          fontStyle: '900',
          color: PALETTE.goldHex,
        })
        .setOrigin(0.5);
      const body = this.add
        .text(cx, cy - 30, this.t('cup_body'), {
          fontFamily: FONT,
          fontSize: '13px',
          fontStyle: '600',
          color: PALETTE.creamHex,
          align: 'center',
          wordWrap: { width: panelW - 36 },
        })
        .setOrigin(0.5);
      this.modalContainer.add([card, title, body]);
      this.addModalButton(cx, cy + 40, panelW - 40, 48, this.t('prestige_btn'), PALETTE.mint, PALETTE.slateHex, PALETTE.cream, () =>
        this.enterEndlessHorizonPrestige()
      );
      this.addModalButton(cx, cy + 96, panelW - 40, 44, this.t('continue_free'), 0x3b3140, PALETTE.creamHex, PALETTE.panelBorder, () =>
        this.finalizeRunAndShowSummary()
      );
      return;
    }

    if (this.mode === 'garage') {
      const safeTop = 56;
      const panelW = Math.min(440, this.viewW - 24);
      const panelH = Math.min(540, this.viewH - safeTop - 48);
      const top = Math.max(safeTop + 8, (this.viewH - panelH) * 0.5);
      const card = this.add.graphics();
      card.fillStyle(PALETTE.panelBg, 0.98);
      card.lineStyle(3, PALETTE.panelBorder, 1);
      card.fillRoundedRect(cx - panelW * 0.5, top, panelW, panelH, 18);
      card.strokeRoundedRect(cx - panelW * 0.5, top, panelW, panelH, 18);
      this.modalContainer.add(card);

      // Two-step localized narrow-viewport header clamp (skill: yt-playables-monetization-qa-guards)
      const leftX = cx - panelW * 0.5 + 16;
      const rightX = cx + panelW * 0.5 - 16;
      const headerY = top + 30;
      this.addModalButton(leftX + 42, headerY, 84, 44, this.t('back'), 0x3b3140, PALETTE.creamHex, PALETTE.panelBorder, () =>
        this.setMode('title')
      );

      const coinsLbl = this.add
        .text(rightX, headerY, this.t('coins_lbl', { n: this.save.coins.toLocaleString() }), {
          fontFamily: FONT,
          fontSize: '13px',
          fontStyle: '900',
          color: PALETTE.mintHex,
        })
        .setOrigin(1, 0.5);
      const span = panelW - 122;
      if (coinsLbl.width > span * 0.44) coinsLbl.setScale((span * 0.44) / coinsLbl.width);

      const titleTxt = this.add
        .text(leftX + 94, headerY, this.t('garage_title'), {
          fontFamily: FONT,
          fontSize: '16px',
          fontStyle: '900',
          color: PALETTE.creamHex,
        })
        .setOrigin(0, 0.5);
      const maxTitleW = Math.max(70, span - coinsLbl.displayWidth - 14);
      if (titleTxt.width > maxTitleW) titleTxt.setScale(maxTitleW / titleTxt.width);
      this.modalContainer.add([coinsLbl, titleTxt]);

      const rowStart = top + 68;
      const rowH = Math.min(72, (panelH - 134) / GARAGE_UPGRADES.length);
      GARAGE_UPGRADES.forEach((u, i) => {
        const ry = rowStart + i * rowH + rowH * 0.5;
        const lvl = this.save.upgrades[u.id] ?? 0;
        const maxed = lvl >= u.maxLevel;
        const cost = maxed ? 0 : u.costs[lvl];
        const canBuy = !maxed && this.save.coins >= cost;

        const rBg = this.add.graphics();
        rBg.fillStyle(0x322936, 1);
        rBg.fillRoundedRect(leftX, ry - rowH * 0.44, panelW - 32, rowH * 0.88, 12);
        this.modalContainer.add(rBg);

        const nameTxt = this.add
          .text(leftX + 12, ry - 9, `${this.t(u.nameKey)} (${lvl}/${u.maxLevel})`, {
            fontFamily: FONT,
            fontSize: '14px',
            fontStyle: '800',
            color: PALETTE.creamHex,
          })
          .setOrigin(0, 0.5);
        if (nameTxt.width > panelW - 155) nameTxt.setScale((panelW - 155) / nameTxt.width);

        const descTxt = this.add
          .text(leftX + 12, ry + 11, this.t(u.descKey), {
            fontFamily: FONT,
            fontSize: '11px',
            fontStyle: '600',
            color: '#C7B8CC',
          })
          .setOrigin(0, 0.5);
        if (descTxt.width > panelW - 155) descTxt.setScale((panelW - 155) / descTxt.width);
        this.modalContainer.add([nameTxt, descTxt]);

        this.addModalButton(
          rightX - 48,
          ry,
          88,
          44,
          maxed ? this.t('maxed') : this.t('buy', { cost }),
          canBuy ? PALETTE.flame : 0x4b4252,
          PALETTE.creamHex,
          canBuy ? PALETTE.gold : PALETTE.panelBorder,
          () => this.buyUpgrade(u.id)
        );
      });

      const toggleY = top + panelH - 34;
      const halfW = (panelW - 44) * 0.5;
      this.addModalButton(
        cx - halfW * 0.5 - 6,
        toggleY,
        halfW,
        44,
        `${this.t('reduced_motion')}: ${this.t(this.save.settings.reducedMotion ? 'on' : 'off')}`,
        0x3b3140,
        PALETTE.creamHex,
        PALETTE.panelBorder,
        () => {
          this.services.bridge.updateSave((d) => {
            d.settings.reducedMotion = !d.settings.reducedMotion;
          });
          void this.services.bridge.saveProgress();
          this.renderModal();
        }
      );
      this.addModalButton(
        cx + halfW * 0.5 + 6,
        toggleY,
        halfW,
        44,
        `${this.t('high_contrast')}: ${this.t(this.save.settings.highContrast ? 'on' : 'off')}`,
        0x3b3140,
        PALETTE.creamHex,
        PALETTE.panelBorder,
        () => {
          this.services.bridge.updateSave((d) => {
            d.settings.highContrast = !d.settings.highContrast;
          });
          void this.services.bridge.saveProgress();
          this.drawWorld();
          this.renderModal();
        }
      );
    }
  }

  private showToast(msg: string): void {
    this.toastText.setText(msg);
    this.toastTimer = 2.6;
    this.layoutToast();
    if (!this.isEffectivelyPaused) this.toastContainer.setVisible(true);
  }

  private layoutToast(): void {
    const w = Math.min(this.viewW - 28, this.toastText.width + 32);
    const h = 32;
    this.toastBg.clear();
    this.toastBg.fillStyle(PALETTE.slate, 0.94);
    this.toastBg.fillRoundedRect(-w * 0.5, -h * 0.5, w, h, 16);
    if (this.toastText.width > w - 16) this.toastText.setScale((w - 16) / this.toastText.width);
    else this.toastText.setScale(1);
    const y = this.mode !== 'playing' ? this.viewH - 24 : 56 + 64;
    this.toastContainer.setPosition(this.viewW * 0.5, y);
  }

  private syncPauseScrim(): void {
    const visible = this.isEffectivelyPaused;
    this.pauseScrimContainer.setVisible(visible);
    if (visible) this.toastContainer.setVisible(false);
    else if (this.toastTimer > 0) this.toastContainer.setVisible(true);

    const refs = this.pauseScrimContainer.getData('refs') as {
      scrim: Phaser.GameObjects.Graphics;
      label: Phaser.GameObjects.Text;
      btnBg: Phaser.GameObjects.Graphics;
      btnTxt: Phaser.GameObjects.Text;
      hit: Phaser.GameObjects.Zone;
    };
    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;
    refs.scrim.clear();
    refs.scrim.fillStyle(PALETTE.slate, 0.78);
    refs.scrim.fillRect(0, 0, this.viewW, this.viewH);
    refs.label.setPosition(cx, cy - 34).setText(this.t('paused'));

    const showResume = !this.ytPaused && this.localPaused;
    refs.btnBg.clear().setVisible(showResume);
    refs.btnTxt.setVisible(showResume).setPosition(cx, cy + 28).setText(this.t('resume'));
    refs.hit.setVisible(showResume).setPosition(cx, cy + 28);
    if (showResume) {
      refs.btnBg.fillStyle(PALETTE.gold, 1);
      refs.btnBg.fillRoundedRect(cx - 95, cy + 4, 190, 48, 12);
    }
  }

  private spawnSparkBurst(x: number, y: number, tint: number, count: number): void {
    if (this.save.settings.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const dist = 20 + Math.random() * 34;
      const sp = this.add.image(x, y, TEXTURE_KEYS.spark).setTint(tint).setScale(0.55).setDepth(42);
      this.tweens.add({
        targets: sp,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        alpha: 0,
        scale: 0.1,
        duration: 320,
        ease: 'Quad.easeOut',
        onComplete: () => sp.destroy(),
      });
    }
  }

  private spawnFloatingText(x: number, y: number, msg: string, color: string): void {
    const txt = this.add
      .text(x, y, msg, {
        fontFamily: FONT,
        fontSize: '15px',
        fontStyle: '900',
        color,
        stroke: PALETTE.slateHex,
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(46);
    this.tweens.add({
      targets: txt,
      y: y - 34,
      alpha: 0,
      duration: 620,
      ease: 'Quad.easeOut',
      onComplete: () => txt.destroy(),
    });
  }

  private syncTelemetry(): void {
    this.services.bridge.setTelemetryState('mode', this.mode);
    this.services.bridge.setTelemetryState('stage', this.runCurrentStage);
    this.services.bridge.setTelemetryState('distanceM', Math.floor(this.runDistanceM));
    this.services.bridge.setTelemetryState('coins', this.save.coins);
  }

  private cleanup(): void {
    this.scale.off('resize', this.handleResize, this);
    this.unbindPause?.();
    this.unbindResume?.();
    if (this.unbindKeydown) window.removeEventListener('keydown', this.unbindKeydown);
    if (this.unbindKeyup) window.removeEventListener('keyup', this.unbindKeyup);
  }
}
