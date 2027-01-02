import Phaser from 'phaser';
import {
  FORGE_UPGRADES,
  GRID_COLS,
  GRID_ROWS,
  MONETIZATION_CONFIG,
  RELIC_POOL,
  getDailyIngots,
  getFloorIngotReward,
  getFloorTargetWaves,
  getUpgradeCost,
  getUtcDayKey,
} from '../systems/GameData';
import type {
  ActiveOrb,
  ArcFx,
  BrickItem,
  BrickKind,
  ForgeSaveData,
  ForgeUpgradeId,
  GameServices,
  OrbPickup,
  ParticleFx,
  RelicId,
} from '../types';
import type { ProceduralAudioEngine } from '../yt/AudioEngine';
import type { I18nManager } from '../yt/I18n';
import type { YTGameBridge } from '../yt/YTGameBridge';

type GameMode = 'title' | 'playing' | 'relic' | 'summary' | 'forge' | 'settings';

interface ChamberLayout {
  w: number;
  h: number;
  topHudH: number;
  bottomBarH: number;
  chamberX: number;
  chamberY: number;
  chamberW: number;
  chamberH: number;
  cellW: number;
  cellH: number;
  orbRadius: number;
  launchY: number;
  dangerY: number;
}

export class GameScene extends Phaser.Scene {
  private bridge!: YTGameBridge<ForgeSaveData>;
  private audio!: ProceduralAudioEngine;
  private i18n!: I18nManager;

  private mode: GameMode = 'title';
  private layout!: ChamberLayout;

  private bgGfx!: Phaser.GameObjects.Graphics;
  private worldGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private hudContainer!: Phaser.GameObjects.Container;
  private overlayContainer!: Phaser.GameObjects.Container;
  private toastContainer!: Phaser.GameObjects.Container;
  private pauseContainer!: Phaser.GameObjects.Container;

  // Pooled brick HP labels
  private brickLabels: Phaser.GameObjects.Text[] = [];

  // HUD refs
  private hudFloorTxt!: Phaser.GameObjects.Text;
  private hudWaveTxt!: Phaser.GameObjects.Text;
  private hudOrbsTxt!: Phaser.GameObjects.Text;
  private hudScoreTxt!: Phaser.GameObjects.Text;
  private overdriveBg!: Phaser.GameObjects.Graphics;
  private overdriveTxt!: Phaser.GameObjects.Text;
  private recallBg!: Phaser.GameObjects.Graphics;
  private recallTxt!: Phaser.GameObjects.Text;
  private hintBg!: Phaser.GameObjects.Graphics;
  private hintTxt!: Phaser.GameObjects.Text;
  private toastBg!: Phaser.GameObjects.Graphics;
  private toastTxt!: Phaser.GameObjects.Text;
  private toastTimer = 0;

  // Gameplay state
  private activeFloor = 1;
  private isEndless = false;
  private targetWaves = 6;
  private waveNum = 1;
  private score = 0;
  private floorBricksBroken = 0;
  private volleyOrbs = 6;
  private launcherNormX = 0.5;
  private nextLauncherNormX: number | null = null;
  private aimAngle = -Math.PI * 0.5; // radians (-PI+0.18 .. -0.18)
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;

  private firing = false;
  private orbsToSpawn = 0;
  private spawnCooldown = 0;
  private fireAngle = -Math.PI * 0.5;
  private volleyElapsed = 0;
  private comboHits = 0;
  private heatCharge = 35; // 0..100 Anvil Overdrive

  private bricks: BrickItem[] = [];
  private pickups: OrbPickup[] = [];
  private orbs: ActiveOrb[] = [];
  private particles: ParticleFx[] = [];
  private arcs: ArcFx[] = [];
  private relics: Partial<Record<RelicId, number>> = {};
  private relicChoices: RelicId[] = [];
  private nextEntityId = 1;

  // Visual / summary state
  private animTime = 0;
  private shakeTime = 0;
  private shakeMag = 0;
  private summaryVictory = false;
  private summaryIngots = 0;
  private summary2xClaimed = false;
  private reviveUsed = false;
  private crateUsedThisSession = false;
  private adBusy = false;

  private unsubPause?: () => void;
  private unsubResume?: () => void;

  constructor() {
    super('GameScene');
  }

  public create(): void {
    const services = this.registry.get('services') as GameServices;
    this.bridge = services.bridge;
    this.audio = services.audio;
    this.i18n = services.i18n;

    this.bgGfx = this.add.graphics().setDepth(0);
    this.worldGfx = this.add.graphics().setDepth(10);
    this.fxGfx = this.add.graphics().setDepth(20);
    this.hudContainer = this.add.container(0, 0).setDepth(60);
    this.overlayContainer = this.add.container(0, 0).setDepth(150);
    this.toastContainer = this.add.container(0, 0).setDepth(220);
    this.pauseContainer = this.add.container(0, 0).setDepth(500);

    for (let i = 0; i < 72; i++) {
      const txt = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#160d20',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(28)
        .setVisible(false);
      this.brickLabels.push(txt);
    }

    this.buildToastUi();
    this.computeLayout(this.scale.width, this.scale.height);
    this.drawBackdrop();
    this.rebuildHud();
    this.rebuildPauseScrim();
    this.setupInputs();
    this.seedBackdropShowcase();

    this.unsubPause = this.bridge.onPause(() => this.pauseContainer.setVisible(true));
    this.unsubResume = this.bridge.onResume(() => this.pauseContainer.setVisible(false));
    this.scale.on('resize', (sz: Phaser.Structs.Size) => this.handleResize(sz.width, sz.height));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubPause?.();
      this.unsubResume?.();
    });

    this.enterTitleMode();
    document.getElementById('boot-splash')?.remove();
    this.bridge.notifyGameReady();
  }

  private t(key: string): string {
    return this.i18n.t(key);
  }

  private computeLayout(rawW: number, rawH: number): void {
    const w = Math.max(320, Math.round(rawW));
    const h = Math.max(320, Math.round(rawH));
    const topHudH = 54;
    const bottomBarH = 74;
    const availH = Math.max(220, h - topHudH - bottomBarH - 16);
    const maxChamberW = Math.min(w - 20, Math.round(availH * 0.84));
    const chamberW = Math.max(270, maxChamberW);
    const chamberH = Math.min(availH, Math.round(chamberW * 1.24));
    const chamberX = Math.round((w - chamberW) * 0.5);
    const chamberY = Math.round(topHudH + 8 + (availH - chamberH) * 0.5);
    const cellW = chamberW / GRID_COLS;
    const cellH = (chamberH - 36) / GRID_ROWS;
    const orbRadius = Phaser.Math.Clamp(Math.round(Math.min(cellW, cellH) * 0.17), 6, 10);
    const launchY = chamberY + chamberH - 16;
    const dangerY = chamberY + (GRID_ROWS - 1) * cellH;

    this.layout = {
      w,
      h,
      topHudH,
      bottomBarH,
      chamberX,
      chamberY,
      chamberW,
      chamberH,
      cellW,
      cellH,
      orbRadius,
      launchY,
      dangerY,
    };
  }

  private handleResize(w: number, h: number): void {
    this.computeLayout(w, h);
    this.drawBackdrop();
    this.rebuildHud();
    this.rebuildPauseScrim();
    this.positionToast();
    if (this.mode !== 'playing') {
      this.rebuildCurrentOverlay();
    }
  }

  private seedBackdropShowcase(): void {
    this.bricks = [
      { id: 1, col: 1, row: 1, colSpan: 1, kind: 'rune', hp: 18, maxHp: 18, hitFlash: 0 },
      { id: 2, col: 2, row: 1, colSpan: 1, kind: 'bomb', hp: 12, maxHp: 12, hitFlash: 0 },
      { id: 3, col: 3, row: 1, colSpan: 2, kind: 'boss', hp: 48, maxHp: 48, hitFlash: 0 },
      { id: 4, col: 5, row: 1, colSpan: 1, kind: 'prism', hp: 14, maxHp: 14, hitFlash: 0 },
      { id: 5, col: 2, row: 2, colSpan: 1, kind: 'rune', hp: 10, maxHp: 10, hitFlash: 0 },
      { id: 6, col: 4, row: 2, colSpan: 1, kind: 'rune', hp: 24, maxHp: 24, hitFlash: 0 },
    ];
    this.pickups = [{ id: 7, col: 3, row: 3, pulse: 0 }];
  }

  private drawBackdrop(): void {
    const g = this.bgGfx;
    g.clear();
    const { w, h, chamberX, chamberY, chamberW, chamberH, dangerY } = this.layout;
    const hc = this.bridge.save.settings.highContrast;

    // Full-bleed volcanic obsidian hall
    g.fillGradientStyle(
      hc ? 0x09070f : 0x110c1c,
      hc ? 0x09070f : 0x181028,
      hc ? 0x150d22 : 0x221330,
      hc ? 0x150d22 : 0x190e22,
      1
    );
    g.fillRect(0, 0, w, h);

    // Side foundry glow ribs (gives lush frame on 16:9 / 21:9 desktop)
    if (chamberX > 40) {
      g.fillStyle(0xff6a24, 0.08);
      g.fillRect(0, chamberY + 20, chamberX - 18, chamberH - 40);
      g.fillRect(chamberX + chamberW + 18, chamberY + 20, w - (chamberX + chamberW + 18), chamberH - 40);
      g.lineStyle(2, 0xd47d38, 0.25);
      for (let i = 0; i < 6; i++) {
        const y = chamberY + 40 + (i * (chamberH - 80)) / 5;
        g.lineBetween(18, y, chamberX - 24, y);
        g.lineBetween(chamberX + chamberW + 24, y, w - 18, y);
      }
    }

    // Chamber interior & hammered bronze border
    g.fillStyle(hc ? 0x0d0a16 : 0x171124, 1);
    g.fillRoundedRect(chamberX, chamberY, chamberW, chamberH, 14);
    g.lineStyle(4, hc ? 0xffbe66 : 0xd98038, 0.95);
    g.strokeRoundedRect(chamberX, chamberY, chamberW, chamberH, 14);

    // Subtle danger line at bottom row
    g.lineStyle(2, 0xff4560, 0.55);
    g.lineBetween(chamberX + 8, dangerY, chamberX + chamberW - 8, dangerY);
  }

  private buildToastUi(): void {
    this.toastBg = this.add.graphics();
    this.toastTxt = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fff6e0',
      })
      .setOrigin(0.5);
    this.toastContainer.add([this.toastBg, this.toastTxt]);
    this.toastContainer.setVisible(false);
  }

  private positionToast(): void {
    if (!this.layout) return;
    this.toastContainer.setPosition(this.layout.w * 0.5, this.layout.topHudH + 26);
  }

  private showToast(msg: string, borderCol = 0xffa63d): void {
    this.toastTxt.setText(msg);
    const tw = Math.min(this.layout.w - 30, Math.max(130, this.toastTxt.width + 32));
    this.toastBg.clear();
    this.toastBg.fillStyle(0x1b122b, 0.95);
    this.toastBg.fillRoundedRect(-tw * 0.5, -15, tw, 30, 15);
    this.toastBg.lineStyle(2, borderCol, 0.95);
    this.toastBg.strokeRoundedRect(-tw * 0.5, -15, tw, 30, 15);
    this.positionToast();
    this.toastContainer.setVisible(true);
    this.toastTimer = 1.85;
  }

  private rebuildPauseScrim(): void {
    this.pauseContainer.removeAll(true);
    const { w, h } = this.layout;
    const scrim = this.add.graphics();
    scrim.fillStyle(0x090611, 0.86);
    scrim.fillRect(0, 0, w, h);

    const cw = Math.min(340, w - 36);
    const card = this.add.graphics();
    card.fillStyle(0x1f1533, 1);
    card.fillRoundedRect(w * 0.5 - cw * 0.5, h * 0.5 - 62, cw, 124, 16);
    card.lineStyle(2.5, 0xff9b42, 1);
    card.strokeRoundedRect(w * 0.5 - cw * 0.5, h * 0.5 - 62, cw, 124, 16);

    const t1 = this.add
      .text(w * 0.5, h * 0.5 - 18, this.t('paused'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffb454',
      })
      .setOrigin(0.5);
    const t2 = this.add
      .text(w * 0.5, h * 0.5 + 22, this.t('paused_sub'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '14px',
        color: '#e8d8ff',
      })
      .setOrigin(0.5);

    this.pauseContainer.add([scrim, card, t1, t2]);
    this.pauseContainer.setVisible(this.bridge.isPaused);
  }

  private rebuildHud(): void {
    this.hudContainer.removeAll(true);
    const { w, h, topHudH, bottomBarH } = this.layout;
    const compact = w < 460;

    // Top bar
    const bar = this.add.graphics();
    bar.fillStyle(0x150e24, 0.96);
    bar.fillRect(0, 0, w, topHudH);
    bar.lineStyle(2, 0x4b2f6e, 0.9);
    bar.lineBetween(0, topHudH, w, topHudH);
    this.hudContainer.add(bar);

    const ym = topHudH * 0.5;
    this.hudFloorTxt = this.add
      .text(12, ym - 9, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#d4a6ff',
      })
      .setOrigin(0, 0.5);
    this.hudWaveTxt = this.add
      .text(12, ym + 9, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: compact ? '14px' : '15px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0, 0.5);

    this.hudOrbsTxt = this.add
      .text(w * 0.44, ym, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: compact ? '14px' : '16px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);

    this.hudScoreTxt = this.add
      .text(w - 58, ym, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: compact ? '13px' : '15px',
        fontStyle: 'bold',
        color: '#62f5bc',
      })
      .setOrigin(1, 0.5);

    const menuX = w - 24;
    const menuBg = this.add.graphics();
    menuBg.fillStyle(0x271940, 1);
    menuBg.fillRoundedRect(menuX - 16, ym - 15, 32, 30, 8);
    menuBg.lineStyle(1.5, 0xff9b42, 0.9);
    menuBg.strokeRoundedRect(menuX - 16, ym - 15, 32, 30, 8);
    const menuTxt = this.add
      .text(menuX, ym, '☰', { fontFamily: 'system-ui, sans-serif', fontSize: '16px', color: '#ffb454' })
      .setOrigin(0.5);
    const menuHit = this.add
      .zone(menuX, ym, 38, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.mode === 'playing') {
          this.audio.playClick();
          this.enterTitleMode();
        }
      });

    // Aim hint strip inside clear lower chamber well above launcher cannon
    const hintY = Math.round(this.layout.dangerY - 22);
    const hintW = Math.min(w - 20, 400);
    this.hintBg = this.add.graphics();
    this.hintBg.fillStyle(0x160e26, 0.85);
    this.hintBg.fillRoundedRect(w * 0.5 - hintW * 0.5, hintY - 12, hintW, 24, 12);
    this.hintBg.lineStyle(1, 0xff9b42, 0.55);
    this.hintBg.strokeRoundedRect(w * 0.5 - hintW * 0.5, hintY - 12, hintW, 24, 12);
    this.hintTxt = this.add
      .text(w * 0.5, hintY, this.t('hint_aim'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: compact ? '10px' : '12px',
        fontStyle: 'bold',
        color: '#ffdfad',
      })
      .setOrigin(0.5);

    // Bottom Action Bar (Anvil Overdrive + Recall)
    const dockY = h - bottomBarH;
    const dockBg = this.add.graphics();
    dockBg.fillStyle(0x150e24, 0.96);
    dockBg.fillRect(0, dockY, w, bottomBarH);
    dockBg.lineStyle(2, 0x4b2f6e, 0.95);
    dockBg.lineBetween(0, dockY, w, dockY);

    const maxW = Math.min(w - 24, 460);
    const btnY = dockY + bottomBarH * 0.5;
    const btnH = 48;
    const odW = Math.round(maxW * 0.6);
    const recW = Math.round(maxW * 0.36);
    const odCx = w * 0.5 - maxW * 0.5 + odW * 0.5;
    const recCx = w * 0.5 + maxW * 0.5 - recW * 0.5;

    this.overdriveBg = this.add.graphics();
    this.overdriveTxt = this.add
      .text(odCx, btnY, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fff6de',
      })
      .setOrigin(0.5);
    const odHit = this.add
      .zone(odCx, btnY, odW, btnH)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.triggerOverdrive());

    this.recallBg = this.add.graphics();
    this.recallTxt = this.add
      .text(recCx, btnY, this.t('recall'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#c8ecff',
      })
      .setOrigin(0.5);
    const recHit = this.add
      .zone(recCx, btnY, recW, btnH)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.recallOrbs());

    this.hudContainer.add([
      this.hudFloorTxt,
      this.hudWaveTxt,
      this.hudOrbsTxt,
      this.hudScoreTxt,
      menuBg,
      menuTxt,
      menuHit,
      this.hintBg,
      this.hintTxt,
      dockBg,
      this.overdriveBg,
      this.overdriveTxt,
      odHit,
      this.recallBg,
      this.recallTxt,
      recHit,
    ]);
    this.hudContainer.setVisible(this.mode === 'playing');
    this.refreshHudVisuals();
  }

  private refreshHudVisuals(): void {
    if (!this.hudContainer || !this.layout) return;
    const { w, h, bottomBarH } = this.layout;
    const flLabel = this.isEndless
      ? this.t('endless')
      : `${this.t('floor_short')} ${this.activeFloor}/12`;
    this.hudFloorTxt.setText(flLabel);
    this.hudWaveTxt.setText(
      this.isEndless
        ? `${this.t('wave_short')} ${this.waveNum}`
        : `${this.t('wave_short')} ${this.waveNum}/${this.targetWaves}`
    );
    this.hudOrbsTxt.setText(`● x${this.volleyOrbs}`);
    this.hudScoreTxt.setText(`${this.score}`);

    const showHint = this.mode === 'playing' && this.waveNum === 1 && !this.firing;
    this.hintBg.setVisible(showHint);
    this.hintTxt.setVisible(showHint);

    const maxW = Math.min(w - 24, 460);
    const btnY = h - bottomBarH + bottomBarH * 0.5;
    const btnH = 48;
    const odW = Math.round(maxW * 0.6);
    const recW = Math.round(maxW * 0.36);
    const odCx = w * 0.5 - maxW * 0.5 + odW * 0.5;
    const recCx = w * 0.5 + maxW * 0.5 - recW * 0.5;

    const odReady = this.heatCharge >= 100;
    const fillFrac = Phaser.Math.Clamp(this.heatCharge / 100, 0, 1);
    this.overdriveBg.clear();
    this.overdriveBg.fillStyle(odReady ? 0x6b280e : 0x221538, 1);
    this.overdriveBg.fillRoundedRect(odCx - odW * 0.5, btnY - btnH * 0.5, odW, btnH, 12);
    if (fillFrac > 0) {
      this.overdriveBg.fillStyle(odReady ? 0xff7a30 : 0xa033ff, odReady ? 0.55 : 0.4);
      this.overdriveBg.fillRoundedRect(
        odCx - odW * 0.5 + 3,
        btnY - btnH * 0.5 + 3,
        (odW - 6) * fillFrac,
        btnH - 6,
        9
      );
    }
    this.overdriveBg.lineStyle(odReady ? 2.5 : 1.5, odReady ? 0xffe066 : 0xc86bff, 0.95);
    this.overdriveBg.strokeRoundedRect(odCx - odW * 0.5, btnY - btnH * 0.5, odW, btnH, 12);
    this.overdriveTxt.setText(
      odReady ? `🔥 ${this.t('overdrive_ready')}` : `${this.t('overdrive')} ${Math.floor(this.heatCharge)}%`
    );

    this.recallBg.clear();
    this.recallBg.fillStyle(this.firing ? 0x1e385c : 0x1b142c, this.firing ? 1 : 0.6);
    this.recallBg.fillRoundedRect(recCx - recW * 0.5, btnY - btnH * 0.5, recW, btnH, 12);
    this.recallBg.lineStyle(1.5, this.firing ? 0x4ce8ff : 0x42335e, 1);
    this.recallBg.strokeRoundedRect(recCx - recW * 0.5, btnY - btnH * 0.5, recW, btnH, 12);
    this.recallTxt.setColor(this.firing ? '#9ef5ff' : '#7a6c94');
  }

  private setupInputs(): void {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.audio.unlock();
      if (this.bridge.isPaused || this.mode !== 'playing' || this.firing) return;
      if (p.y < this.layout.topHudH || p.y > this.layout.h - this.layout.bottomBarH) return;
      this.isDragging = true;
      this.dragStartX = p.x;
      this.dragStartY = p.y;
      this.updateAimFromPointer(p.x, p.y);
    });

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.isDragging || this.bridge.isPaused || this.mode !== 'playing' || this.firing) return;
      this.updateAimFromPointer(p.x, p.y);
    });

    this.input.on('pointerup', () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (this.mode === 'playing' && !this.firing && !this.bridge.isPaused) {
        this.launchVolley();
      }
    });

    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') return;
      this.audio.unlock();
      if (this.bridge.isPaused) return;
      if (this.mode === 'title' && (ev.code === 'Space' || ev.code === 'Enter')) {
        this.startFloor(this.bridge.save.highestFloor, false);
        return;
      }
      if (this.mode !== 'playing') return;
      if (ev.code === 'ArrowLeft') {
        this.aimAngle = Phaser.Math.Clamp(this.aimAngle - 0.08, -Math.PI + 0.18, -0.18);
      } else if (ev.code === 'ArrowRight') {
        this.aimAngle = Phaser.Math.Clamp(this.aimAngle + 0.08, -Math.PI + 0.18, -0.18);
      } else if (ev.code === 'Space' || ev.code === 'Enter') {
        if (!this.firing) this.launchVolley();
        else if (this.heatCharge >= 100) this.triggerOverdrive();
      } else if (ev.key === 'r' || ev.key === 'R') {
        this.recallOrbs();
      }
    });
  }

  private updateAimFromPointer(px: number, py: number): void {
    const lx = this.getLauncherX();
    const ly = this.layout.launchY;
    // Allow natural aim toward pointer above launcher, or slingshot pullback below
    const dx = px - lx;
    const dy = py - ly;
    let angle: number;
    if (dy < -14) {
      angle = Math.atan2(dy, dx);
    } else {
      angle = Math.atan2(-(py - this.dragStartY) - 60, -(px - this.dragStartX));
    }
    this.aimAngle = Phaser.Math.Clamp(angle, -Math.PI + 0.18, -0.18);
  }

  private getLauncherX(): number {
    return this.layout.chamberX + this.launcherNormX * this.layout.chamberW;
  }

  private startFloor(floorNum: number, endless: boolean): void {
    this.audio.unlock();
    this.audio.playClick();
    this.mode = 'playing';
    this.activeFloor = floorNum;
    this.isEndless = endless;
    this.targetWaves = getFloorTargetWaves(floorNum);
    this.waveNum = 1;
    this.score = 0;
    this.floorBricksBroken = 0;

    const upg = this.bridge.save.upgrades;
    this.volleyOrbs = 6 + upg.starting_orbs;
    this.launcherNormX = 0.5;
    this.nextLauncherNormX = null;
    this.aimAngle = -Math.PI * 0.5;
    this.firing = false;
    this.orbsToSpawn = 0;
    this.heatCharge = 35;
    this.relics = {};
    this.reviveUsed = false;
    this.summary2xClaimed = false;

    this.bricks = [];
    this.pickups = [];
    this.orbs = [];
    this.particles = [];
    this.arcs = [];

    // Seed initial 2 rows so board is immediately juicy!
    this.spawnBrickRow(1);
    this.spawnBrickRow(0);

    this.overlayContainer.removeAll(true);
    this.hudContainer.setVisible(true);
    this.bridge.setTelemetryState('mode', 'playing');
    this.bridge.setTelemetryState('floor', floorNum);
    this.bridge.logCoreEvent('stage_start', { stage: floorNum, endless });
    this.refreshHudVisuals();
  }

  private spawnBrickRow(row: number): void {
    const isBossWave =
      (this.activeFloor % 4 === 0 && this.waveNum === this.targetWaves) ||
      (this.isEndless && this.waveNum % 5 === 0);

    const hpBase = Math.round(
      (5 + this.activeFloor * 3 + this.waveNum * 2.2) * (1 + this.bridge.save.prestigeLevel * 0.3)
    );
    const occupied = new Set<number>();

    if (isBossWave && row === 0) {
      const bossCol = 2 + Math.floor(Math.random() * 2);
      occupied.add(bossCol);
      occupied.add(bossCol + 1);
      const bossHp = hpBase * 5;
      this.bricks.push({
        id: this.nextEntityId++,
        col: bossCol,
        row,
        colSpan: 2,
        kind: 'boss',
        hp: bossHp,
        maxHp: bossHp,
        hitFlash: 0,
      });
      this.showToast(this.t('boss_core'), 0xc86bff);
    }

    // Always place 1 '+1 Orb' ring pickup in an open column!
    const pickupCol = Math.floor(Math.random() * GRID_COLS);
    if (!occupied.has(pickupCol)) {
      occupied.add(pickupCol);
      this.pickups.push({ id: this.nextEntityId++, col: pickupCol, row, pulse: Math.random() * 6 });
    }

    for (let c = 0; c < GRID_COLS; c++) {
      if (occupied.has(c)) continue;
      if (Math.random() > 0.66) continue;
      const roll = Math.random();
      let kind: BrickKind = 'rune';
      if (roll < 0.12) kind = 'bomb';
      else if (roll < 0.22) kind = 'prism';
      const hp = Math.max(2, Math.round(hpBase * (kind === 'rune' ? 0.8 + Math.random() * 0.55 : 0.72)));
      this.bricks.push({
        id: this.nextEntityId++,
        col: c,
        row,
        colSpan: 1,
        kind,
        hp,
        maxHp: hp,
        hitFlash: 0,
      });
    }
  }

  private launchVolley(): void {
    if (this.firing || this.mode !== 'playing') return;
    this.firing = true;
    this.orbsToSpawn = this.volleyOrbs + (this.relics.twin_foundry ?? 0) * 3;
    this.spawnCooldown = 0;
    this.fireAngle = this.aimAngle;
    this.nextLauncherNormX = null;
    this.volleyElapsed = 0;
    this.comboHits = 0;
    this.audio.playLaunch();
    this.refreshHudVisuals();
  }

  private recallOrbs(): void {
    if (!this.firing) return;
    this.orbsToSpawn = 0;
    this.orbs = [];
    this.finishVolley();
  }

  private triggerOverdrive(): void {
    if (this.mode !== 'playing' || this.heatCharge < 100) return;
    this.heatCharge = 0;
    this.audio.playOverdrive();
    if (!this.bridge.save.settings.reducedMotion) {
      this.shakeTime = 0.28;
      this.shakeMag = 7;
    }

    // Crack bottom 2 populated rows hard!
    let maxRow = 0;
    for (const b of this.bricks) maxRow = Math.max(maxRow, b.row);
    const targets = this.bricks.filter((b) => b.row >= Math.max(0, maxRow - 1));
    for (const b of targets) {
      const dmg = Math.max(10, Math.ceil(b.maxHp * 0.48));
      this.damageBrick(b, dmg, true);
    }
    const { chamberX, chamberW, dangerY } = this.layout;
    this.spawnRing(chamberX + chamberW * 0.5, dangerY - 24, 0xff7a30, chamberW * 0.52);
    this.showToast(this.t('overdrive_ready'), 0xffe066);
    this.cleanupBrokenBricks();
    this.refreshHudVisuals();
  }

  private getBrickRect(b: BrickItem): { x: number; y: number; w: number; h: number } {
    const pad = 4;
    const x = this.layout.chamberX + b.col * this.layout.cellW + pad;
    const y = this.layout.chamberY + b.row * this.layout.cellH + pad;
    const w = b.colSpan * this.layout.cellW - pad * 2;
    const h = this.layout.cellH - pad * 2;
    return { x, y, w, h };
  }

  public update(_time: number, deltaMs: number): void {
    if (this.bridge.isPaused) return;
    const dt = Math.min(0.04, deltaMs / 1000);
    this.animTime += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastContainer.setVisible(false);
    }
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    if (this.mode === 'playing' && this.firing) {
      this.stepVolley(dt);
    }

    for (const b of this.bricks) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
    }
    for (const p of this.pickups) {
      p.pulse += dt * 4.5;
    }

    this.stepFx(dt);
    this.renderWorld();
  }

  private stepVolley(dt: number): void {
    this.volleyElapsed += dt;
    const speedBoost = this.volleyElapsed > 4.0 ? 2.15 : 1.0;
    const stepDt = dt * speedBoost;

    // Spawn volley stream
    if (this.orbsToSpawn > 0) {
      this.spawnCooldown -= stepDt;
      if (this.spawnCooldown <= 0) {
        this.spawnCooldown = 0.065;
        this.orbsToSpawn -= 1;
        const speed = Math.max(540, this.layout.chamberH * 1.15);
        const upg = this.bridge.save.upgrades;
        const baseDmg = Math.max(
          1,
          Math.round((1 + upg.orb_power * 0.14) * (1 + (this.relics.molten_core ?? 0) * 0.35))
        );
        this.orbs.push({
          x: this.getLauncherX(),
          y: this.layout.launchY,
          vx: Math.cos(this.fireAngle) * speed,
          vy: Math.sin(this.fireAngle) * speed,
          damage: baseDmg,
          isBonus: false,
          canSplit: (this.relics.split_spark ?? 0) > 0,
          trail: [],
        });
      }
    }

    // Substepped orb movement for rock-solid collision at high speed
    const subSteps = 3;
    const subDt = stepDt / subSteps;
    const { chamberX, chamberY, chamberW, launchY, orbRadius } = this.layout;
    const minX = chamberX + orbRadius + 2;
    const maxX = chamberX + chamberW - orbRadius - 2;
    const minY = chamberY + orbRadius + 2;

    const aliveOrbs: ActiveOrb[] = [];
    for (const orb of this.orbs) {
      let returned = false;
      for (let s = 0; s < subSteps; s++) {
        orb.x += orb.vx * subDt;
        orb.y += orb.vy * subDt;

        // Wall reflections
        if (orb.x < minX) {
          orb.x = minX;
          orb.vx = Math.abs(orb.vx);
        } else if (orb.x > maxX) {
          orb.x = maxX;
          orb.vx = -Math.abs(orb.vx);
        }
        if (orb.y < minY) {
          orb.y = minY;
          orb.vy = Math.abs(orb.vy);
        }

        // Prevent horizontal lock
        if (Math.abs(orb.vy) < 60) {
          orb.vy = orb.vy < 0 ? -75 : 75;
        }

        // Orb pickup collection
        for (let i = this.pickups.length - 1; i >= 0; i--) {
          const pk = this.pickups[i];
          const px = chamberX + (pk.col + 0.5) * this.layout.cellW;
          const py = chamberY + (pk.row + 0.5) * this.layout.cellH;
          if (Math.hypot(orb.x - px, orb.y - py) <= orbRadius + 13) {
            this.pickups.splice(i, 1);
            this.volleyOrbs += 1;
            this.audio.playPrismSplit();
            this.spawnBurst(px, py, 0x4ce8ff, 8);
            this.refreshHudVisuals();
          }
        }

        // Brick collisions
        for (const b of this.bricks) {
          if (b.hp <= 0) continue;
          const rect = this.getBrickRect(b);
          const closestX = Phaser.Math.Clamp(orb.x, rect.x, rect.x + rect.w);
          const closestY = Phaser.Math.Clamp(orb.y, rect.y, rect.y + rect.h);
          const dx = orb.x - closestX;
          const dy = orb.y - closestY;
          if (dx * dx + dy * dy <= orbRadius * orbRadius) {
            if (Math.abs(dx) > Math.abs(dy)) {
              orb.vx = dx >= 0 ? Math.abs(orb.vx) : -Math.abs(orb.vx);
            } else {
              orb.vy = dy >= 0 ? Math.abs(orb.vy) : -Math.abs(orb.vy);
            }
            this.onOrbHitBrick(orb, b);
            break;
          }
        }

        if (orb.y >= launchY + 4 && orb.vy > 0) {
          returned = true;
          if (!orb.isBonus && this.nextLauncherNormX === null) {
            this.nextLauncherNormX = Phaser.Math.Clamp((orb.x - chamberX) / chamberW, 0.1, 0.9);
          }
          break;
        }
      }

      if (!returned) {
        orb.trail.push({ x: orb.x, y: orb.y });
        if (orb.trail.length > 5) orb.trail.shift();
        aliveOrbs.push(orb);
      }
    }

    this.orbs = aliveOrbs;
    this.cleanupBrokenBricks();

    if (this.orbsToSpawn === 0 && this.orbs.length === 0) {
      this.finishVolley();
    }
  }

  private onOrbHitBrick(orb: ActiveOrb, brick: BrickItem): void {
    this.comboHits += 1;
    const critChance = this.bridge.save.upgrades.crit_anvil * 0.05;
    const isCrit = Math.random() < critChance;
    const dmg = isCrit ? orb.damage * 2 : orb.damage;

    this.damageBrick(brick, dmg, isCrit);
    this.audio.playBounce(this.comboHits);

    // Charge Anvil Overdrive
    const heatGain =
      2.4 * (1 + this.bridge.save.upgrades.furnace_heat * 0.15) * (1 + (this.relics.furnace_surge ?? 0) * 0.6);
    this.heatCharge = Math.min(100, this.heatCharge + heatGain);

    // Prism split or Split Spark relic
    if ((brick.kind === 'prism' || orb.canSplit) && this.orbs.length < 75) {
      orb.canSplit = false;
      const spd = Math.hypot(orb.vx, orb.vy);
      const ang = Math.atan2(orb.vy, orb.vx) + (Math.random() < 0.5 ? 0.35 : -0.35);
      this.orbs.push({
        x: orb.x,
        y: orb.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        damage: Math.max(1, Math.round(orb.damage * 0.75)),
        isBonus: true,
        canSplit: false,
        trail: [],
      });
      this.audio.playPrismSplit();
    }

    // Chain Arc relic lightning
    if ((this.relics.chain_arc ?? 0) > 0 && Math.random() < 0.25 * (this.relics.chain_arc ?? 1)) {
      const others = this.bricks.filter((o) => o.id !== brick.id && o.hp > 0);
      if (others.length > 0) {
        const pick = others[Math.floor(Math.random() * others.length)];
        const r1 = this.getBrickRect(brick);
        const r2 = this.getBrickRect(pick);
        this.arcs.push({
          x1: r1.x + r1.w * 0.5,
          y1: r1.y + r1.h * 0.5,
          x2: r2.x + r2.w * 0.5,
          y2: r2.y + r2.h * 0.5,
          color: 0x4ce8ff,
          life: 0,
          maxLife: 0.22,
        });
        this.damageBrick(pick, Math.max(1, Math.round(orb.damage * 0.8)), false);
      }
    }
  }

  private damageBrick(brick: BrickItem, dmg: number, isCrit: boolean): void {
    if (brick.hp <= 0) return;
    brick.hp -= dmg;
    brick.hitFlash = 0.12;
    this.score += dmg * 4;
    if (brick.hp <= 0) {
      const rect = this.getBrickRect(brick);
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      this.floorBricksBroken += 1;
      this.score += brick.kind === 'boss' ? 400 : 30;
      const isBomb = brick.kind === 'bomb';
      this.audio.playBrickBreak(isBomb || brick.kind === 'boss');
      this.spawnBurst(cx, cy, isBomb ? 0xff4538 : isCrit ? 0xffe066 : 0xff9b42, isBomb ? 18 : 8);

      if (isBomb) {
        this.spawnRing(cx, cy, 0xff5a38, this.layout.cellW * 1.9);
        if (!this.bridge.save.settings.reducedMotion) {
          this.shakeTime = 0.2;
          this.shakeMag = 5;
        }
        // Detonate 3x3 neighbors!
        for (const other of this.bricks) {
          if (other.id === brick.id || other.hp <= 0) continue;
          if (Math.abs(other.col - brick.col) <= 1 && Math.abs(other.row - brick.row) <= 1) {
            this.damageBrick(other, Math.max(8, Math.ceil(brick.maxHp * 0.9)), true);
          }
        }
      }
    }
  }

  private cleanupBrokenBricks(): void {
    this.bricks = this.bricks.filter((b) => b.hp > 0);
  }

  private finishVolley(): void {
    this.firing = false;
    if (this.nextLauncherNormX !== null) {
      this.launcherNormX = this.nextLauncherNormX;
    }

    // Check floor cleared!
    if (!this.isEndless && this.waveNum >= this.targetWaves && this.bricks.length === 0) {
      this.handleFloorEnd(true);
      return;
    }

    // Advance rows downward
    for (const b of this.bricks) b.row += 1;
    for (const pk of this.pickups) pk.row += 1;
    this.pickups = this.pickups.filter((pk) => pk.row < GRID_ROWS - 1);

    // Check breach danger line (row >= GRID_ROWS - 1)
    const breached = this.bricks.some((b) => b.row >= GRID_ROWS - 1);
    if (breached) {
      this.handleFloorEnd(false);
      return;
    }

    this.waveNum += 1;
    if (this.isEndless || this.waveNum <= this.targetWaves) {
      this.spawnBrickRow(0);
    }

    this.refreshHudVisuals();

    // Every 3 waves, trigger Roguelite Relic Forge Draft!
    if (this.waveNum > 1 && (this.waveNum - 1) % 3 === 0) {
      this.openRelicDraft();
    }
  }

  private openRelicDraft(): void {
    this.mode = 'relic';
    const shuffled = [...RELIC_POOL].sort(() => Math.random() - 0.5);
    this.relicChoices = shuffled.slice(0, 3).map((r) => r.id);
    this.rebuildRelicOverlay();
  }

  private pickRelic(id: RelicId): void {
    this.relics[id] = (this.relics[id] ?? 0) + 1;
    if (id === 'twin_foundry') {
      this.volleyOrbs += 3;
    }
    this.audio.playRelic();
    this.mode = 'playing';
    this.overlayContainer.removeAll(true);
    this.showToast(this.t(`relic_${id}`), 0xc86bff);
    this.refreshHudVisuals();
  }

  private handleFloorEnd(victory: boolean): void {
    this.mode = 'summary';
    this.summaryVictory = victory;
    this.hudContainer.setVisible(false);

    const prevRuns = this.bridge.save.runsCompleted;
    const yieldMult = 1 + this.bridge.save.upgrades.ingot_yield * 0.15;
    const baseIngots = victory
      ? getFloorIngotReward(this.activeFloor, this.bridge.save.prestigeLevel)
      : Math.max(15, Math.round(getFloorIngotReward(this.activeFloor, 0) * Math.min(0.7, this.waveNum / Math.max(1, this.targetWaves))));
    this.summaryIngots = Math.round(baseIngots * yieldMult);

    if (victory) {
      this.score += 320 + this.activeFloor * 140;
      this.audio.playVictory();
    } else {
      this.audio.playDefeat();
    }

    this.bridge.updateSave((d) => {
      d.runsCompleted += 1;
      d.totalBricksBroken += this.floorBricksBroken;
      d.ingots += this.summaryIngots;
      if (victory) {
        if (!this.isEndless && this.activeFloor >= d.highestFloor && d.highestFloor < 12) {
          d.highestFloor = this.activeFloor + 1;
        }
        if (this.activeFloor >= 12) {
          d.endlessUnlocked = true;
        }
      }
    });

    void this.bridge.submitScore(this.score);
    void this.bridge.saveProgress();
    this.bridge.setTelemetryState('mode', 'summary');
    this.bridge.logCoreEvent(victory ? 'stage_clear' : 'run_end', {
      stage: this.activeFloor,
      score: this.score,
      ingots: this.summaryIngots,
    });

    if (!(MONETIZATION_CONFIG.skipFirstRunInterstitial && prevRuns < 1)) {
      void this.bridge.requestInterstitialAtTransition(false, victory ? 'stage_transition' : 'run_end');
    }

    this.rebuildSummaryOverlay();
  }

  private stepFx(dt: number): void {
    this.particles = this.particles.filter((p) => {
      p.life += dt;
      if (p.life >= p.maxLife) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      return true;
    });
    this.arcs = this.arcs.filter((a) => {
      a.life += dt;
      return a.life < a.maxLife;
    });
  }

  private spawnBurst(x: number, y: number, color: number, count: number): void {
    const n = this.bridge.save.settings.reducedMotion ? Math.min(3, count) : count;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const spd = 45 + Math.random() * 130;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * 3.5,
        color,
        alpha: 1,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.24,
      });
    }
  }

  private spawnRing(x: number, y: number, color: number, ringEnd: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 10,
      color,
      alpha: 0.9,
      life: 0,
      maxLife: 0.36,
      ring: true,
      ringEnd,
    });
  }

  private renderWorld(): void {
    const g = this.worldGfx;
    const fx = this.fxGfx;
    g.clear();
    fx.clear();

    const sx = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    g.setPosition(sx, sy);
    fx.setPosition(sx, sy);

    const { chamberX, chamberY, chamberW, cellW, cellH, launchY, orbRadius } = this.layout;

    // 1. Render Bricks + pooled HP labels
    let labelIdx = 0;
    for (const b of this.bricks) {
      const r = this.getBrickRect(b);
      const cx = r.x + r.w * 0.5;
      const cy = r.y + r.h * 0.5;
      const ratio = Phaser.Math.Clamp(b.hp / Math.max(1, b.maxHp), 0, 1);

      let fill = 0xff9e30;
      let stroke = 0xffe49e;
      if (b.kind === 'bomb') {
        fill = 0xff3b38;
        stroke = 0xffe066;
      } else if (b.kind === 'prism') {
        fill = 0xb54cff;
        stroke = 0xf2d9ff;
      } else if (b.kind === 'boss') {
        fill = 0x9126ff;
        stroke = 0xffe066;
      } else if (ratio > 0.66) {
        fill = 0xff5a42;
        stroke = 0xffd0c2;
      } else if (ratio > 0.33) {
        fill = 0xff8a30;
        stroke = 0xffe2b8;
      }
      if (b.hitFlash > 0) fill = 0xffffff;

      g.fillStyle(fill, 1);
      g.lineStyle(b.kind === 'boss' ? 3 : 2, stroke, 0.95);
      if (b.kind === 'prism') {
        g.beginPath();
        g.moveTo(cx, r.y + 2);
        g.lineTo(r.x + r.w - 2, cy);
        g.lineTo(cx, r.y + r.h - 2);
        g.lineTo(r.x + 2, cy);
        g.closePath();
        g.fillPath();
        g.strokePath();
      } else {
        g.fillRoundedRect(r.x, r.y, r.w, r.h, b.kind === 'bomb' ? 14 : 8);
        g.strokeRoundedRect(r.x, r.y, r.w, r.h, b.kind === 'bomb' ? 14 : 8);
      }

      if (labelIdx < this.brickLabels.length) {
        const lbl = this.brickLabels[labelIdx++];
        lbl.setVisible(true);
        lbl.setPosition(cx + sx, cy + sy);
        lbl.setText(b.kind === 'bomb' ? `✹${b.hp}` : b.kind === 'boss' ? `♛${b.hp}` : `${b.hp}`);
        lbl.setFontSize(b.kind === 'boss' ? 17 : Math.min(15, Math.max(11, Math.round(r.h * 0.42))));
      }
    }
    for (let i = labelIdx; i < this.brickLabels.length; i++) {
      this.brickLabels[i].setVisible(false);
    }

    // 2. Render +1 Orb Pickups
    for (const pk of this.pickups) {
      const px = chamberX + (pk.col + 0.5) * cellW;
      const py = chamberY + (pk.row + 0.5) * cellH;
      const rad = 9 + Math.sin(pk.pulse) * 2;
      g.lineStyle(3, 0x4ce8ff, 0.95);
      g.strokeCircle(px, py, rad);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(px, py, 4);
    }

    // 3. Trajectory Preview when aiming
    const lx = this.getLauncherX();
    if (this.mode === 'playing' && !this.firing) {
      this.drawAimPreview(fx, lx, launchY, this.aimAngle);
    }

    // 4. Launcher Cannon Pedestal
    g.fillStyle(0xffe066, 1);
    g.lineStyle(3, 0xffffff, 0.95);
    g.fillCircle(lx, launchY, orbRadius + 3);
    g.strokeCircle(lx, launchY, orbRadius + 3);

    // 5. Active Orbs + Glowing Trails
    for (const orb of this.orbs) {
      const col = orb.isBonus ? 0xc86bff : 0xffe066;
      for (let i = 0; i < orb.trail.length; i++) {
        const pt = orb.trail[i];
        const frac = (i + 1) / orb.trail.length;
        fx.fillStyle(col, frac * 0.45);
        fx.fillCircle(pt.x, pt.y, orbRadius * frac * 0.85);
      }
      fx.fillStyle(col, 1);
      fx.fillCircle(orb.x, orb.y, orbRadius);
      fx.fillStyle(0xffffff, 0.9);
      fx.fillCircle(orb.x, orb.y, orbRadius * 0.45);
    }

    // 6. Lightning Arcs & Particles
    for (const a of this.arcs) {
      const alpha = 1 - a.life / a.maxLife;
      fx.lineStyle(3, a.color, alpha);
      const midX = (a.x1 + a.x2) * 0.5 + (Math.random() - 0.5) * 14;
      const midY = (a.y1 + a.y2) * 0.5 + (Math.random() - 0.5) * 14;
      fx.beginPath();
      fx.moveTo(a.x1, a.y1);
      fx.lineTo(midX, midY);
      fx.lineTo(a.x2, a.y2);
      fx.strokePath();
    }

    for (const p of this.particles) {
      const frac = p.life / p.maxLife;
      const alpha = (1 - frac) * p.alpha;
      if (p.ring && p.ringEnd) {
        fx.lineStyle(3 * (1 - frac * 0.5), p.color, alpha);
        fx.strokeCircle(p.x, p.y, Phaser.Math.Linear(p.size, p.ringEnd, frac));
      } else {
        fx.fillStyle(p.color, alpha);
        fx.fillCircle(p.x, p.y, p.size * (1 - frac * 0.4));
      }
    }
  }

  private drawAimPreview(g: Phaser.GameObjects.Graphics, sx: number, sy: number, angle: number): void {
    const { chamberX, chamberY, chamberW, orbRadius } = this.layout;
    let x = sx;
    let y = sy;
    let vx = Math.cos(angle);
    let vy = Math.sin(angle);
    const step = 14;
    let bounces = 0;

    for (let i = 1; i <= 22; i++) {
      x += vx * step;
      y += vy * step;
      if (x < chamberX + orbRadius) {
        x = chamberX + orbRadius;
        vx = Math.abs(vx);
        bounces += 1;
      } else if (x > chamberX + chamberW - orbRadius) {
        x = chamberX + chamberW - orbRadius;
        vx = -Math.abs(vx);
        bounces += 1;
      }
      if (y < chamberY + orbRadius) {
        y = chamberY + orbRadius;
        vy = Math.abs(vy);
        bounces += 1;
      }
      if (bounces > 1) break;
      const alpha = 1 - i / 24;
      g.fillStyle(bounces === 0 ? 0xffe066 : 0xc86bff, alpha * 0.9);
      g.fillCircle(x, y, 3.2 * alpha + 1.5);
    }
  }

  // ==================== OVERLAYS ====================

  private rebuildCurrentOverlay(): void {
    if (this.mode === 'title') this.rebuildTitleOverlay();
    else if (this.mode === 'relic') this.rebuildRelicOverlay();
    else if (this.mode === 'forge') this.rebuildForgeOverlay();
    else if (this.mode === 'settings') this.rebuildSettingsOverlay();
    else if (this.mode === 'summary') this.rebuildSummaryOverlay();
  }

  private enterTitleMode(): void {
    this.mode = 'title';
    this.hudContainer.setVisible(false);
    this.bridge.setTelemetryState('mode', 'title');
    this.rebuildTitleOverlay();
  }

  private makeBtn(
    cx: number,
    cy: number,
    bw: number,
    bh: number,
    label: string,
    fill: number,
    stroke: number,
    textColor: string,
    onClick: () => void,
    fontSize = '15px'
  ): Phaser.GameObjects.GameObject[] {
    const bg = this.add.graphics();
    bg.fillStyle(fill, 1);
    bg.fillRoundedRect(cx - bw * 0.5, cy - bh * 0.5, bw, bh, 12);
    bg.lineStyle(2, stroke, 1);
    bg.strokeRoundedRect(cx - bw * 0.5, cy - bh * 0.5, bw, bh, 12);
    const txt = this.add
      .text(cx, cy, label, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize,
        fontStyle: 'bold',
        color: textColor,
      })
      .setOrigin(0.5);
    const hit = this.add
      .zone(cx, cy, bw, bh)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        this.audio.unlock();
        onClick();
      });
    return [bg, txt, hit];
  }

  private rebuildTitleOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const save = this.bridge.save;

    const scrim = this.add.graphics();
    scrim.fillStyle(0x0b0714, 0.72);
    scrim.fillRect(0, 0, w, h);

    const cw = Math.min(390, w - 28);
    const ch = Math.min(430, h - 38);
    const cx = w * 0.5;
    const cy = h * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x1b122d, 0.97);
    card.fillRoundedRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 20);
    card.lineStyle(2.5, 0xff8f3d, 0.95);
    card.strokeRoundedRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 20);

    const title = this.add
      .text(cx, cy - ch * 0.5 + 46, this.t('title'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: cw < 340 ? '25px' : '30px',
        fontStyle: 'bold',
        color: '#fff4e2',
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(cx, cy - ch * 0.5 + 78, this.t('subtitle'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#c86bff',
      })
      .setOrigin(0.5);
    const stats = this.add
      .text(
        cx,
        cy - ch * 0.5 + 114,
        `${this.t('floor_short')} ${save.highestFloor}/12  •  ◆ ${save.ingots} ${this.t('ingots')}  •  ${this.t('best')}: ${save.bestScore}`,
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#ffe066',
        }
      )
      .setOrigin(0.5);

    const btnW = cw - 44;
    const playY = cy - 12;
    const items: Phaser.GameObjects.GameObject[] = [
      scrim,
      card,
      title,
      sub,
      stats,
      ...this.makeBtn(
        cx,
        playY,
        btnW,
        54,
        `${this.t('play')} (${this.t('floor_short')} ${save.highestFloor})`,
        0xe06d24,
        0xffe49e,
        '#fff9ee',
        () => this.startFloor(save.highestFloor, false),
        '17px'
      ),
    ];

    let nextY = playY + 64;
    if (save.endlessUnlocked) {
      items.push(
        ...this.makeBtn(
          cx,
          nextY,
          btnW,
          44,
          `${this.t('endless')} (P${save.prestigeLevel})`,
          0x4c1d7a,
          0xc86bff,
          '#f5e6ff',
          () => this.startFloor(13, true),
          '14px'
        )
      );
      nextY += 54;
    }

    const halfW = (btnW - 12) * 0.5;
    items.push(
      ...this.makeBtn(
        cx - halfW * 0.5 - 6,
        nextY,
        halfW,
        46,
        this.t('forge'),
        0x2b1b47,
        0xff9b42,
        '#ffe8c2',
        () => {
          this.audio.playClick();
          this.mode = 'forge';
          this.rebuildForgeOverlay();
        },
        '14px'
      ),
      ...this.makeBtn(
        cx + halfW * 0.5 + 6,
        nextY,
        halfW,
        46,
        this.t('settings'),
        0x2b1b47,
        0x9973cc,
        '#e8dbff',
        () => {
          this.audio.playClick();
          this.mode = 'settings';
          this.rebuildSettingsOverlay();
        },
        '14px'
      )
    );

    const today = getUtcDayKey();
    const dailyEligible = save.lastClaimDay !== today && (save.runsCompleted >= 1 || save.dailyStreak >= 1);
    if (dailyEligible) {
      const nextStreak = (save.dailyStreak % 7) + 1;
      const amt = getDailyIngots(nextStreak);
      items.push(
        ...this.makeBtn(
          cx,
          nextY + 58,
          btnW,
          42,
          `★ ${this.t('daily_chest')} (${this.t('day_prefix')} ${nextStreak}): +${amt}`,
          0x1c543c,
          0x62f5bc,
          '#e3fff2',
          () => {
            this.audio.playRelic();
            this.bridge.updateSave((d) => {
              d.dailyStreak = nextStreak;
              d.lastClaimDay = today;
              d.ingots += amt;
            });
            void this.bridge.saveProgress();
            this.showToast(`+${amt} ${this.t('ingots')}!`, 0x62f5bc);
            this.rebuildTitleOverlay();
          },
          '13px'
        )
      );
    }

    this.overlayContainer.add(items);
  }

  private rebuildRelicOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const scrim = this.add.graphics();
    scrim.fillStyle(0x0b0714, 0.84);
    scrim.fillRect(0, 0, w, h);

    const cw = Math.min(400, w - 24);
    const ch = 356;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const topY = cy - ch * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x1b122d, 0.98);
    card.fillRoundedRect(cx - cw * 0.5, topY, cw, ch, 18);
    card.lineStyle(2.5, 0xc86bff, 1);
    card.strokeRoundedRect(cx - cw * 0.5, topY, cw, ch, 18);

    const title = this.add
      .text(cx, topY + 34, this.t('relic_title'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#f2d9ff',
      })
      .setOrigin(0.5);

    const items: Phaser.GameObjects.GameObject[] = [scrim, card, title];
    const btnW = cw - 36;
    this.relicChoices.forEach((id, idx) => {
      const def = RELIC_POOL.find((r) => r.id === id)!;
      const ry = topY + 102 + idx * 84;
      const bg = this.add.graphics();
      bg.fillStyle(0x271940, 1);
      bg.fillRoundedRect(cx - btnW * 0.5, ry - 34, btnW, 68, 12);
      bg.lineStyle(2, def.color, 0.95);
      bg.strokeRoundedRect(cx - btnW * 0.5, ry - 34, btnW, 68, 12);

      const nTxt = this.add
        .text(cx, ry - 11, `${def.icon}  ${this.t(`relic_${id}`)}`, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#fff6e0',
        })
        .setOrigin(0.5);
      const dTxt = this.add
        .text(cx, ry + 13, this.t(`relic_${id}_desc`), {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '12px',
          color: '#d8c2ff',
        })
        .setOrigin(0.5);
      const hit = this.add
        .zone(cx, ry, btnW, 68)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.pickRelic(id));

      items.push(bg, nTxt, dTxt, hit);
    });

    this.overlayContainer.add(items);
  }

  private rebuildForgeOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const save = this.bridge.save;

    const scrim = this.add.graphics();
    scrim.fillStyle(0x0b0714, 0.85);
    scrim.fillRect(0, 0, w, h);

    const cw = Math.min(430, w - 24);
    const ch = Math.min(520, h - 28);
    const cx = w * 0.5;
    const topY = (h - ch) * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x1b122d, 0.98);
    card.fillRoundedRect(cx - cw * 0.5, topY, cw, ch, 18);
    card.lineStyle(2.2, 0xff9b42, 0.95);
    card.strokeRoundedRect(cx - cw * 0.5, topY, cw, ch, 18);

    const header = this.add
      .text(cx - cw * 0.5 + 16, topY + 28, this.t('forge'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffb454',
      })
      .setOrigin(0, 0.5);
    const curTxt = this.add
      .text(cx + cw * 0.5 - 16, topY + 28, `◆ ${save.ingots}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#62f5bc',
      })
      .setOrigin(1, 0.5);

    const items: Phaser.GameObjects.GameObject[] = [scrim, card, header, curTxt];
    const rowH = Math.min(58, Math.floor((ch - 168) / FORGE_UPGRADES.length));

    FORGE_UPGRADES.forEach((def, idx) => {
      const ry = topY + 64 + idx * rowH + rowH * 0.5;
      const lvl = save.upgrades[def.id];
      const maxed = lvl >= def.maxLevel;
      const cost = getUpgradeCost(def, lvl);
      const canBuy = !maxed && save.ingots >= cost;

      const rbg = this.add.graphics();
      rbg.fillStyle(0x261a3d, 0.95);
      rbg.fillRoundedRect(cx - cw * 0.5 + 14, ry - rowH * 0.44, cw - 28, rowH * 0.88, 10);
      items.push(
        rbg,
        this.add
          .text(cx - cw * 0.5 + 24, ry - 9, `${this.t(`upg_${def.id}`)}  (Lv ${lvl}/${def.maxLevel})`, {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: cw < 360 ? '12px' : '13px',
            fontStyle: 'bold',
            color: '#fff4e2',
          })
          .setOrigin(0, 0.5),
        this.add
          .text(cx - cw * 0.5 + 24, ry + 10, `${def.perLevelLabel} / Lv`, {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '11px',
            color: '#d4a6ff',
          })
          .setOrigin(0, 0.5)
      );

      const buyW = 86;
      const buyCx = cx + cw * 0.5 - 22 - buyW * 0.5;
      items.push(
        ...this.makeBtn(
          buyCx,
          ry,
          buyW,
          34,
          maxed ? this.t('max_tier') : `◆ ${cost}`,
          canBuy ? 0x1c6147 : 0x2c2042,
          canBuy ? 0x62f5bc : 0x5c4782,
          canBuy ? '#e8fff5' : '#a292bd',
          () => this.buyForgeUpgrade(def.id),
          '12px'
        )
      );
    });

    const footerY = topY + ch - 36;
    if (this.bridge.isRewardedSupported && !this.crateUsedThisSession) {
      const halfW = (cw - 40) * 0.5;
      items.push(
        ...this.makeBtn(
          cx - halfW * 0.5 - 6,
          footerY,
          halfW,
          42,
          this.t('reward_crate'),
          0x572c0e,
          0xff9b42,
          '#fff3d6',
          () => void this.claimCrateAd(),
          '12px'
        ),
        ...this.makeBtn(
          cx + halfW * 0.5 + 6,
          footerY,
          halfW,
          42,
          this.t('back'),
          0x2b1b47,
          0x9973cc,
          '#e8dbff',
          () => this.enterTitleMode(),
          '13px'
        )
      );
    } else {
      items.push(
        ...this.makeBtn(
          cx,
          footerY,
          cw - 44,
          42,
          this.t('back'),
          0x2b1b47,
          0x9973cc,
          '#e8dbff',
          () => this.enterTitleMode(),
          '14px'
        )
      );
    }

    this.overlayContainer.add(items);
  }

  private buyForgeUpgrade(id: ForgeUpgradeId): void {
    const def = FORGE_UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const lvl = this.bridge.save.upgrades[id];
    if (lvl >= def.maxLevel) return;
    const cost = getUpgradeCost(def, lvl);
    if (this.bridge.save.ingots < cost) return;
    this.audio.playRelic();
    this.bridge.updateSave((d) => {
      d.ingots -= cost;
      d.upgrades[id] = lvl + 1;
    });
    void this.bridge.saveProgress();
    this.rebuildForgeOverlay();
  }

  private async claimCrateAd(): Promise<void> {
    if (this.adBusy || this.crateUsedThisSession) return;
    this.adBusy = true;
    const earned = await this.bridge.requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.ingotCrate);
    this.adBusy = false;
    if (earned) {
      this.crateUsedThisSession = true;
      this.audio.playVictory();
      this.bridge.updateSave((d) => {
        d.ingots += MONETIZATION_CONFIG.crateIngots;
      });
      void this.bridge.saveProgress();
      this.showToast(`+${MONETIZATION_CONFIG.crateIngots} ${this.t('ingots')}!`, 0xffe066);
      this.rebuildForgeOverlay();
    }
  }

  private rebuildSettingsOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const s = this.bridge.save.settings;

    const scrim = this.add.graphics();
    scrim.fillStyle(0x0b0714, 0.85);
    scrim.fillRect(0, 0, w, h);

    const cw = Math.min(360, w - 28);
    const ch = 264;
    const cx = w * 0.5;
    const cy = h * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x1b122d, 0.98);
    card.fillRoundedRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 18);
    card.lineStyle(2.2, 0xc86bff, 0.95);
    card.strokeRoundedRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch, 18);

    const title = this.add
      .text(cx, cy - ch * 0.5 + 32, this.t('settings'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#d4a6ff',
      })
      .setOrigin(0.5);

    const btnW = cw - 44;
    this.overlayContainer.add([
      scrim,
      card,
      title,
      ...this.makeBtn(
        cx,
        cy - 34,
        btnW,
        44,
        `${this.t('reduced_motion')}: ${s.reducedMotion ? this.t('on') : this.t('off')}`,
        0x2b1b47,
        s.reducedMotion ? 0x62f5bc : 0x7757a8,
        '#fff4e2',
        () => {
          this.audio.playClick();
          this.bridge.updateSave((d) => {
            d.settings.reducedMotion = !d.settings.reducedMotion;
          });
          void this.bridge.saveProgress();
          this.rebuildSettingsOverlay();
        },
        '13px'
      ),
      ...this.makeBtn(
        cx,
        cy + 22,
        btnW,
        44,
        `${this.t('high_contrast')}: ${s.highContrast ? this.t('on') : this.t('off')}`,
        0x2b1b47,
        s.highContrast ? 0x62f5bc : 0x7757a8,
        '#fff4e2',
        () => {
          this.audio.playClick();
          this.bridge.updateSave((d) => {
            d.settings.highContrast = !d.settings.highContrast;
          });
          void this.bridge.saveProgress();
          this.drawBackdrop();
          this.rebuildSettingsOverlay();
        },
        '13px'
      ),
      ...this.makeBtn(
        cx,
        cy + 88,
        btnW,
        42,
        this.t('back'),
        0x362059,
        0xff9b42,
        '#ffe8c2',
        () => this.enterTitleMode(),
        '14px'
      ),
    ]);
  }

  private rebuildSummaryOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const victory = this.summaryVictory;

    const scrim = this.add.graphics();
    scrim.fillStyle(0x0b0714, 0.85);
    scrim.fillRect(0, 0, w, h);

    const cw = Math.min(390, w - 26);
    const ch = Math.min(390, h - 36);
    const cx = w * 0.5;
    const topY = (h - ch) * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x1b122d, 0.98);
    card.fillRoundedRect(cx - cw * 0.5, topY, cw, ch, 18);
    card.lineStyle(2.5, victory ? 0x62f5bc : 0xff5a6e, 1);
    card.strokeRoundedRect(cx - cw * 0.5, topY, cw, ch, 18);

    const header = this.add
      .text(cx, topY + 38, victory ? this.t('victory') : this.t('defeat'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: victory ? '#7ef2be' : '#ff8a96',
      })
      .setOrigin(0.5);

    const stats = this.add
      .text(cx, topY + 96, `${this.t('score')}: ${this.score}\n+◆ ${this.summaryIngots} ${this.t('ingots')}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#fff4e2',
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5);

    const items: Phaser.GameObjects.GameObject[] = [scrim, card, header, stats];
    const btnW = cw - 44;
    let y = topY + 174;

    if (!victory && !this.reviveUsed && this.bridge.isRewardedSupported) {
      items.push(
        ...this.makeBtn(
          cx,
          y,
          btnW,
          44,
          this.t('reward_revive'),
          0x572c0e,
          0xff9b42,
          '#fff3d6',
          () => void this.handleAnvilRevive(),
          '13px'
        )
      );
      y += 54;
    } else if (!this.summary2xClaimed && this.bridge.isRewardedSupported) {
      items.push(
        ...this.makeBtn(
          cx,
          y,
          btnW,
          44,
          `${this.t('reward_2x')} (+${this.summaryIngots})`,
          0x572c0e,
          0xff9b42,
          '#fff3d6',
          () => void this.handle2xIngots(),
          '13px'
        )
      );
      y += 54;
    }

    const nextFloor = victory ? (this.isEndless ? this.activeFloor + 1 : Math.min(12, this.activeFloor + 1)) : this.activeFloor;
    const primaryLabel = victory
      ? this.activeFloor === 12 && !this.isEndless
        ? this.t('endless')
        : this.t('next_floor')
      : this.t('retry');

    items.push(
      ...this.makeBtn(
        cx,
        y,
        btnW,
        46,
        primaryLabel,
        0x1d6147,
        0x62f5bc,
        '#e8fff5',
        () => {
          if (victory && this.activeFloor === 12 && !this.isEndless) {
            this.startFloor(13, true);
          } else {
            this.startFloor(nextFloor, this.isEndless);
          }
        },
        '15px'
      )
    );
    y += 56;

    const halfW = (btnW - 10) * 0.5;
    items.push(
      ...this.makeBtn(
        cx - halfW * 0.5 - 5,
        y,
        halfW,
        42,
        this.t('forge'),
        0x2b1b47,
        0xff9b42,
        '#ffe8c2',
        () => {
          this.audio.playClick();
          this.mode = 'forge';
          this.rebuildForgeOverlay();
        },
        '13px'
      ),
      ...this.makeBtn(
        cx + halfW * 0.5 + 5,
        y,
        halfW,
        42,
        this.t('continue_free'),
        0x2b1b47,
        0x9973cc,
        '#e8dbff',
        () => this.enterTitleMode(),
        '13px'
      )
    );

    this.overlayContainer.add(items);
  }

  private async handleAnvilRevive(): Promise<void> {
    if (this.adBusy || this.reviveUsed) return;
    this.adBusy = true;
    const earned = await this.bridge.requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.anvilRevive);
    this.adBusy = false;
    if (!earned) return;

    this.reviveUsed = true;
    this.bricks = this.bricks.filter((b) => b.row < GRID_ROWS - 3);
    this.mode = 'playing';
    this.overlayContainer.removeAll(true);
    this.hudContainer.setVisible(true);
    this.audio.playOverdrive();
    this.refreshHudVisuals();
  }

  private async handle2xIngots(): Promise<void> {
    if (this.adBusy || this.summary2xClaimed) return;
    this.adBusy = true;
    const earned = await this.bridge.requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.ingots2x);
    this.adBusy = false;
    if (!earned) return;

    this.summary2xClaimed = true;
    const bonus = this.summaryIngots;
    this.bridge.updateSave((d) => {
      d.ingots += bonus;
    });
    void this.bridge.saveProgress();
    this.audio.playVictory();
    this.showToast(`+${bonus} ${this.t('ingots')}!`, 0xffe066);
    this.rebuildSummaryOverlay();
  }
}
