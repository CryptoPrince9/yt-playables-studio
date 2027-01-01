import Phaser from 'phaser';
import {
  ARMORY_UPGRADES,
  ENEMY_STATS,
  MONETIZATION_CONFIG,
  PATH_WAYPOINTS_LANDSCAPE,
  PATH_WAYPOINTS_PORTRAIT,
  SOCKET_COORDS_LANDSCAPE,
  SOCKET_COORDS_PORTRAIT,
  SOCKET_EDGES,
  TURRET_ORDER,
  TURRET_SPECS,
  getArmoryCost,
  getChapterDef,
  getDailyRewardShards,
  getUtcDayKey,
} from '../systems/GameData';
import type {
  ArmoryUpgradeId,
  BastionSaveData,
  ChapterDef,
  EnemyInstance,
  EnemyKind,
  FloatingCallout,
  GameServices,
  ParticleFx,
  ProjectileInstance,
  TurretInstance,
  TurretKind,
} from '../types';
import type { ProceduralAudioEngine } from '../yt/AudioEngine';
import type { I18nManager } from '../yt/I18n';
import type { YTGameBridge } from '../yt/YTGameBridge';

type GameMode = 'title' | 'playing' | 'summary' | 'armory' | 'settings';

interface Point {
  x: number;
  y: number;
}

interface ArenaLayout {
  w: number;
  h: number;
  isPortrait: boolean;
  topHudH: number;
  bottomDockH: number;
  arenaX: number;
  arenaY: number;
  arenaW: number;
  arenaH: number;
  minDim: number;
  waypoints: Point[];
  pathCumDist: number[];
  pathTotalLen: number;
  sockets: Point[];
  socketRadius: number;
}

interface SpawnQueueItem {
  kind: EnemyKind;
  delay: number;
}

export class GameScene extends Phaser.Scene {
  private bridge!: YTGameBridge<BastionSaveData>;
  private audio!: ProceduralAudioEngine;
  private i18n!: I18nManager;

  private mode: GameMode = 'title';
  private returnMode: GameMode = 'title';
  private layout!: ArenaLayout;

  // Graphics layers
  private bgGfx!: Phaser.GameObjects.Graphics;
  private worldGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private hudContainer!: Phaser.GameObjects.Container;
  private inspectorContainer!: Phaser.GameObjects.Container;
  private overlayContainer!: Phaser.GameObjects.Container;
  private toastContainer!: Phaser.GameObjects.Container;
  private pauseContainer!: Phaser.GameObjects.Container;

  // Persistent HUD text references updated smoothly each tick
  private hudChapterTxt!: Phaser.GameObjects.Text;
  private hudWaveTxt!: Phaser.GameObjects.Text;
  private hudGoldTxt!: Phaser.GameObjects.Text;
  private hudHpTxt!: Phaser.GameObjects.Text;
  private hudScoreTxt!: Phaser.GameObjects.Text;
  private pulseBtnBg!: Phaser.GameObjects.Graphics;
  private pulseBtnTxt!: Phaser.GameObjects.Text;
  private waveBtnBg!: Phaser.GameObjects.Graphics;
  private waveBtnTxt!: Phaser.GameObjects.Text;
  private speedBtnTxt!: Phaser.GameObjects.Text;
  private hintBannerTxt!: Phaser.GameObjects.Text;
  private hintBannerBg!: Phaser.GameObjects.Graphics;
  private turretBtnBgs: Partial<Record<TurretKind, Phaser.GameObjects.Graphics>> = {};
  private turretBtnCosts: Partial<Record<TurretKind, Phaser.GameObjects.Text>> = {};
  private toastText!: Phaser.GameObjects.Text;
  private toastBg!: Phaser.GameObjects.Graphics;
  private toastTimer = 0;

  // Active gameplay state
  private activeChapterNum = 1;
  private isEndlessRun = false;
  private chapterDef!: ChapterDef;
  private waveIndex = 0;
  private waveCountdown = 3.5;
  private waveSpawning = false;
  private spawnQueue: SpawnQueueItem[] = [];
  private spawnTimer = 0;

  private gold = 115;
  private keepHp = 15;
  private keepMaxHp = 15;
  private score = 0;
  private chapterKills = 0;
  private pulseCharge = 35; // 0..100
  private speedMult: 1 | 2 = 1;
  private selectedBuildKind: TurretKind = 'ballista';
  private selectedSocketIdx: number | null = null;
  private keyboardSocketIdx = 0;

  private turrets = new Map<number, TurretInstance>();
  private enemies: EnemyInstance[] = [];
  private projectiles: ProjectileInstance[] = [];
  private particles: ParticleFx[] = [];
  private callouts: FloatingCallout[] = [];
  private calloutTexts: Phaser.GameObjects.Text[] = [];
  private nextEnemyId = 1;

  // Visual timers & run flags
  private animTime = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private pulseWaveVisual = 0; // 0..1 expanding ring
  private summaryVictory = false;
  private summaryEarnedShards = 0;
  private summary2xClaimed = false;
  private reviveUsedThisChapter = false;
  private supplyUsedThisSession = false;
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
    this.inspectorContainer = this.add.container(0, 0).setDepth(90);
    this.overlayContainer = this.add.container(0, 0).setDepth(150);
    this.toastContainer = this.add.container(0, 0).setDepth(220);
    this.pauseContainer = this.add.container(0, 0).setDepth(500);

    // Pre-allocate floating callout pool
    for (let i = 0; i < 18; i++) {
      const txt = this.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#fff7d6',
          stroke: '#0c1628',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(45)
        .setVisible(false);
      this.calloutTexts.push(txt);
    }

    this.buildToastUi();
    this.computeLayout(this.scale.width, this.scale.height);
    this.rebuildHud();
    this.rebuildPauseScrim();
    this.setupInputs();
    this.setupDemoBackdrop();

    this.unsubPause = this.bridge.onPause(() => {
      this.pauseContainer.setVisible(true);
    });
    this.unsubResume = this.bridge.onResume(() => {
      this.pauseContainer.setVisible(false);
    });

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.handleResize(gameSize.width, gameSize.height);
    });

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
    const isPortrait = h > w * 1.05;
    const topHudH = isPortrait ? 56 : 52;
    const bottomDockH = isPortrait ? 92 : 78;
    const padX = isPortrait ? 10 : Math.max(16, Math.min(72, Math.round((w - h * 1.48) * 0.45)));
    const arenaX = Math.max(10, padX);
    const arenaY = topHudH + 6;
    const arenaW = Math.max(280, w - arenaX * 2);
    const arenaH = Math.max(200, h - topHudH - bottomDockH - 12);
    const minDim = Math.min(arenaW, arenaH);

    const wpNorm = isPortrait ? PATH_WAYPOINTS_PORTRAIT : PATH_WAYPOINTS_LANDSCAPE;
    const waypoints: Point[] = wpNorm.map((p) => ({
      x: arenaX + p.x * arenaW,
      y: arenaY + p.y * arenaH,
    }));

    const pathCumDist: number[] = [0];
    let total = 0;
    for (let i = 1; i < waypoints.length; i++) {
      const dx = waypoints[i].x - waypoints[i - 1].x;
      const dy = waypoints[i].y - waypoints[i - 1].y;
      total += Math.hypot(dx, dy);
      pathCumDist.push(total);
    }

    const sockNorm = isPortrait ? SOCKET_COORDS_PORTRAIT : SOCKET_COORDS_LANDSCAPE;
    const sockets: Point[] = sockNorm.map((p) => ({
      x: arenaX + p.x * arenaW,
      y: arenaY + p.y * arenaH,
    }));

    const socketRadius = Phaser.Math.Clamp(Math.round(minDim * 0.058), 18, 30);

    this.layout = {
      w,
      h,
      isPortrait,
      topHudH,
      bottomDockH,
      arenaX,
      arenaY,
      arenaW,
      arenaH,
      minDim,
      waypoints,
      pathCumDist,
      pathTotalLen: Math.max(1, total),
      sockets,
      socketRadius,
    };
  }

  private samplePath(t: number): { x: number; y: number; angle: number } {
    const clamped = Phaser.Math.Clamp(t, 0, 1);
    const targetDist = clamped * this.layout.pathTotalLen;
    const cum = this.layout.pathCumDist;
    const pts = this.layout.waypoints;

    for (let i = 1; i < cum.length; i++) {
      if (targetDist <= cum[i] || i === cum.length - 1) {
        const segLen = Math.max(0.001, cum[i] - cum[i - 1]);
        const frac = Phaser.Math.Clamp((targetDist - cum[i - 1]) / segLen, 0, 1);
        const x = Phaser.Math.Linear(pts[i - 1].x, pts[i].x, frac);
        const y = Phaser.Math.Linear(pts[i - 1].y, pts[i].y, frac);
        const angle = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
        return { x, y, angle };
      }
    }
    const last = pts[pts.length - 1];
    return { x: last.x, y: last.y, angle: 0 };
  }

  private handleResize(w: number, h: number): void {
    this.computeLayout(w, h);
    this.drawStaticBackdrop();
    this.rebuildHud();
    this.rebuildPauseScrim();
    this.positionToast();
    if (this.selectedSocketIdx !== null && this.mode === 'playing') {
      this.rebuildInspector();
    } else {
      this.inspectorContainer.removeAll(true);
    }
    if (this.mode !== 'playing') {
      this.rebuildCurrentOverlay();
    }
  }

  private setupDemoBackdrop(): void {
    // Populate 3 linked turrets in title backdrop so players immediately see Resonance Conduits!
    this.turrets.clear();
    const demo: Array<[number, TurretKind]> = [
      [2, 'ballista'],
      [3, 'frost'],
      [9, 'mortar'],
    ];
    for (const [idx, kind] of demo) {
      this.turrets.set(idx, {
        socketIndex: idx,
        kind,
        tier: 1,
        cooldownLeft: 0.4,
        angle: 0,
        recoil: 0,
        synergyLinks: 2,
        totalInvested: TURRET_SPECS[kind].cost,
      });
    }
    this.recomputeSynergies();
    this.drawStaticBackdrop();
  }

  private setupInputs(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.audio.unlock();
      if (this.bridge.isPaused || this.mode !== 'playing') return;

      // Ignore clicks inside top HUD or bottom dock
      if (pointer.y < this.layout.topHudH || pointer.y > this.layout.h - this.layout.bottomDockH) {
        return;
      }
      // If inspector popup is open and user clicked near bottom inspector strip, let button handlers process it
      if (
        this.selectedSocketIdx !== null &&
        pointer.y > this.layout.h - this.layout.bottomDockH - 64
      ) {
        return;
      }

      // Check socket tap
      const hitRadius = this.layout.socketRadius * 1.45;
      let hitIdx: number | null = null;
      let bestDist = hitRadius;
      for (let i = 0; i < this.layout.sockets.length; i++) {
        const s = this.layout.sockets[i];
        const d = Math.hypot(pointer.x - s.x, pointer.y - s.y);
        if (d <= bestDist) {
          bestDist = d;
          hitIdx = i;
        }
      }

      if (hitIdx !== null) {
        this.handleSocketInteraction(hitIdx);
      } else if (this.selectedSocketIdx !== null) {
        this.selectedSocketIdx = null;
        this.inspectorContainer.removeAll(true);
      }
    });

    this.input.keyboard?.on('keydown', (ev: KeyboardEvent) => {
      // NEVER intercept Escape (platform requirement)
      if (ev.key === 'Escape') return;
      this.audio.unlock();
      if (this.bridge.isPaused) return;

      if (this.mode === 'title' && (ev.code === 'Space' || ev.code === 'Enter')) {
        this.startChapter(this.bridge.save.highestChapter, false);
        return;
      }

      if (this.mode !== 'playing') return;

      if (ev.key === '1') {
        this.selectBuildKind('ballista');
      } else if (ev.key === '2') {
        this.selectBuildKind('frost');
      } else if (ev.key === '3') {
        this.selectBuildKind('mortar');
      } else if (ev.code === 'Space') {
        this.triggerAegisPulse();
      } else if (ev.key === 'f' || ev.key === 'F') {
        this.toggleSpeed();
      } else if (ev.key === 'w' || ev.key === 'W') {
        this.callNextWaveEarly();
      } else if (ev.code === 'ArrowRight' || ev.code === 'ArrowDown') {
        this.keyboardSocketIdx = (this.keyboardSocketIdx + 1) % this.layout.sockets.length;
        this.selectedSocketIdx = this.turrets.has(this.keyboardSocketIdx)
          ? this.keyboardSocketIdx
          : null;
        this.rebuildInspector();
      } else if (ev.code === 'ArrowLeft' || ev.code === 'ArrowUp') {
        this.keyboardSocketIdx =
          (this.keyboardSocketIdx + this.layout.sockets.length - 1) % this.layout.sockets.length;
        this.selectedSocketIdx = this.turrets.has(this.keyboardSocketIdx)
          ? this.keyboardSocketIdx
          : null;
        this.rebuildInspector();
      } else if (ev.code === 'Enter') {
        this.handleSocketInteraction(this.keyboardSocketIdx);
      }
    });
  }

  private drawStaticBackdrop(): void {
    const g = this.bgGfx;
    g.clear();
    const { w, h, arenaX, arenaY, arenaW, arenaH, waypoints, minDim } = this.layout;
    const hc = this.bridge.save.settings.highContrast;

    // 1. Full-bleed alpine sky-valley gradient
    g.fillGradientStyle(
      hc ? 0x0b1322 : 0x111f38,
      hc ? 0x0b1322 : 0x172d50,
      hc ? 0x13253e : 0x1c3a62,
      hc ? 0x13253e : 0x244a75,
      1
    );
    g.fillRect(0, 0, w, h);

    // Subtle mountain ridge silhouettes in top corners
    g.fillStyle(hc ? 0x16263f : 0x183154, 0.72);
    g.fillTriangle(0, arenaY + arenaH * 0.25, w * 0.16, arenaY - 24, w * 0.36, arenaY + arenaH * 0.25);
    g.fillTriangle(w * 0.62, arenaY + arenaH * 0.26, w * 0.84, arenaY - 26, w, arenaY + arenaH * 0.22);

    // 2. Terraced Emerald Bastion Plateau
    const platPad = 6;
    g.fillStyle(hc ? 0x163829 : 0x1b4734, 1);
    g.fillRoundedRect(arenaX - platPad, arenaY - platPad, arenaW + platPad * 2, arenaH + platPad * 2, 18);
    g.fillStyle(hc ? 0x22553f : 0x2d6c4f, 1);
    g.fillRoundedRect(arenaX, arenaY, arenaW, arenaH, 14);

    // Subtle alpine terrace grass bands
    g.fillStyle(hc ? 0x286249 : 0x357c5b, 0.45);
    g.fillRoundedRect(arenaX + 12, arenaY + 12, arenaW - 24, arenaH * 0.42, 12);
    g.lineStyle(2, hc ? 0x7ef2be : 0x54a87e, 0.55);
    g.strokeRoundedRect(arenaX, arenaY, arenaW, arenaH, 14);

    // 3. Winding Sandstone Rampart Path (border + paved stone surface + flagstone ticks)
    const roadW = Phaser.Math.Clamp(Math.round(minDim * 0.112), 28, 52);

    // Outer stone curb
    g.lineStyle(roadW + 10, hc ? 0x2c2418 : 0x5c4c34, 1);
    this.strokePolyline(g, waypoints);
    // Warm sandstone road
    g.lineStyle(roadW, hc ? 0xf2ead7 : 0xdfd1b4, 1);
    this.strokePolyline(g, waypoints);
    // Inner sunlit center ribbon
    g.lineStyle(Math.max(8, roadW * 0.34), hc ? 0xffffff : 0xefe5cf, 0.45);
    this.strokePolyline(g, waypoints);

    // Corner bastion stones at every waypoint
    for (let i = 0; i < waypoints.length; i++) {
      const p = waypoints[i];
      g.fillStyle(hc ? 0x2c2418 : 0x5c4c34, 1);
      g.fillCircle(p.x, p.y, (roadW + 10) * 0.5);
      g.fillStyle(hc ? 0xf2ead7 : 0xdfd1b4, 1);
      g.fillCircle(p.x, p.y, roadW * 0.5);
    }

    // Spawn Portal Arch at waypoints[0]
    const sp = waypoints[0];
    g.fillStyle(0x2c1124, 1);
    g.fillCircle(sp.x, sp.y, roadW * 0.52);
    g.lineStyle(3, 0xff5a6e, 0.95);
    g.strokeCircle(sp.x, sp.y, roadW * 0.52);
    g.fillStyle(0xff5a6e, 0.35);
    g.fillCircle(sp.x, sp.y, roadW * 0.3);
  }

  private strokePolyline(g: Phaser.GameObjects.Graphics, pts: Point[]): void {
    if (pts.length < 2) return;
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.strokePath();
  }

  private buildToastUi(): void {
    this.toastBg = this.add.graphics();
    this.toastText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fff8e0',
      })
      .setOrigin(0.5);
    this.toastContainer.add([this.toastBg, this.toastText]);
    this.toastContainer.setVisible(false);
  }

  private positionToast(): void {
    if (!this.layout) return;
    const y = this.layout.topHudH + 26;
    this.toastContainer.setPosition(this.layout.w * 0.5, y);
  }

  private showToast(msg: string, borderColor = 0xf5c542): void {
    this.toastText.setText(msg);
    const padX = 18;
    const tw = Math.min(this.layout.w - 32, Math.max(130, this.toastText.width + padX * 2));
    const th = 30;
    this.toastBg.clear();
    this.toastBg.fillStyle(0x101c31, 0.94);
    this.toastBg.fillRoundedRect(-tw * 0.5, -th * 0.5, tw, th, 15);
    this.toastBg.lineStyle(2, borderColor, 0.95);
    this.toastBg.strokeRoundedRect(-tw * 0.5, -th * 0.5, tw, th, 15);
    this.positionToast();
    this.toastContainer.setVisible(true);
    this.toastTimer = 1.9;
  }

  private rebuildPauseScrim(): void {
    this.pauseContainer.removeAll(true);
    const { w, h } = this.layout;
    const scrim = this.add.graphics();
    scrim.fillStyle(0x070d19, 0.86);
    scrim.fillRect(0, 0, w, h);

    const cardW = Math.min(340, w - 36);
    const cardH = 126;
    const card = this.add.graphics();
    card.fillStyle(0x162642, 1);
    card.fillRoundedRect(w * 0.5 - cardW * 0.5, h * 0.5 - cardH * 0.5, cardW, cardH, 16);
    card.lineStyle(2.5, 0xf5c542, 1);
    card.strokeRoundedRect(w * 0.5 - cardW * 0.5, h * 0.5 - cardH * 0.5, cardW, cardH, 16);

    const title = this.add
      .text(w * 0.5, h * 0.5 - 18, this.t('paused'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#f5c542',
      })
      .setOrigin(0.5);

    const sub = this.add
      .text(w * 0.5, h * 0.5 + 22, this.t('paused_sub'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '14px',
        color: '#d9e7ff',
      })
      .setOrigin(0.5);

    this.pauseContainer.add([scrim, card, title, sub]);
    this.pauseContainer.setVisible(this.bridge.isPaused);
  }

  private rebuildHud(): void {
    this.hudContainer.removeAll(true);
    this.turretBtnBgs = {};
    this.turretBtnCosts = {};
    const { w, h, topHudH, bottomDockH, isPortrait } = this.layout;

    // Top HUD Bar
    const topBar = this.add.graphics();
    topBar.fillStyle(0x0d182b, 0.94);
    topBar.fillRect(0, 0, w, topHudH);
    topBar.lineStyle(2, 0x304c75, 0.9);
    topBar.lineBetween(0, topHudH, w, topHudH);
    this.hudContainer.add(topBar);

    const fontSmall = isPortrait ? '12px' : '14px';
    const fontVal = isPortrait ? '14px' : '16px';
    const yMid = topHudH * 0.5;

    // Left: Chapter + Wave
    this.hudChapterTxt = this.add
      .text(12, yMid - 8, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: fontSmall,
        fontStyle: 'bold',
        color: '#9fc4f5',
      })
      .setOrigin(0, 0.5);

    this.hudWaveTxt = this.add
      .text(12, yMid + 9, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: fontVal,
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0, 0.5);

    // Center-Left: Gold
    this.hudGoldTxt = this.add
      .text(w * 0.36, yMid, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: fontVal,
        fontStyle: 'bold',
        color: '#ffd857',
      })
      .setOrigin(0.5);

    // Center-Right: Keep Hearts
    this.hudHpTxt = this.add
      .text(w * 0.59, yMid, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: fontVal,
        fontStyle: 'bold',
        color: '#ff7a8a',
      })
      .setOrigin(0.5);

    // Right: Score + Speed Toggle + Menu Button
    this.hudScoreTxt = this.add
      .text(w - (isPortrait ? 94 : 112), yMid, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: fontSmall,
        fontStyle: 'bold',
        color: '#7ef2be',
      })
      .setOrigin(1, 0.5);

    // Speed 1X/2X Pill
    const speedBtnX = w - (isPortrait ? 66 : 78);
    const speedBg = this.add.graphics();
    speedBg.fillStyle(0x1f365c, 1);
    speedBg.fillRoundedRect(speedBtnX - 20, yMid - 15, 40, 30, 8);
    speedBg.lineStyle(1.5, 0x4ce8ff, 0.85);
    speedBg.strokeRoundedRect(speedBtnX - 20, yMid - 15, 40, 30, 8);
    this.speedBtnTxt = this.add
      .text(speedBtnX, yMid, this.speedMult === 2 ? this.t('speed_2x') : this.t('speed_1x'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#4ce8ff',
      })
      .setOrigin(0.5);
    const speedHit = this.add
      .zone(speedBtnX, yMid, 44, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.toggleSpeed());

    // Home / Armory Quick Button
    const menuBtnX = w - 24;
    const menuBg = this.add.graphics();
    menuBg.fillStyle(0x1f365c, 1);
    menuBg.fillRoundedRect(menuBtnX - 16, yMid - 15, 32, 30, 8);
    menuBg.lineStyle(1.5, 0xf5c542, 0.85);
    menuBg.strokeRoundedRect(menuBtnX - 16, yMid - 15, 32, 30, 8);
    const menuTxt = this.add
      .text(menuBtnX, yMid, '☰', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#f5c542',
      })
      .setOrigin(0.5);
    const menuHit = this.add
      .zone(menuBtnX, yMid, 38, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.mode === 'playing') {
          this.audio.playClick();
          this.returnMode = 'playing';
          this.enterTitleMode();
        }
      });

    this.hudContainer.add([
      this.hudChapterTxt,
      this.hudWaveTxt,
      this.hudGoldTxt,
      this.hudHpTxt,
      this.hudScoreTxt,
      speedBg,
      this.speedBtnTxt,
      speedHit,
      menuBg,
      menuTxt,
      menuHit,
    ]);

    // First-time build hint ribbon right above bottom dock
    const hintY = h - bottomDockH - 16;
    this.hintBannerBg = this.add.graphics();
    const hintW = Math.min(w - 20, 440);
    this.hintBannerBg.fillStyle(0x0d182b, 0.84);
    this.hintBannerBg.fillRoundedRect(w * 0.5 - hintW * 0.5, hintY - 12, hintW, 24, 12);
    this.hintBannerBg.lineStyle(1, 0xf5c542, 0.55);
    this.hintBannerBg.strokeRoundedRect(w * 0.5 - hintW * 0.5, hintY - 12, hintW, 24, 12);
    this.hintBannerTxt = this.add
      .text(w * 0.5, hintY, this.t('hint_build'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: isPortrait ? '10px' : '12px',
        fontStyle: 'bold',
        color: '#ffe8a3',
      })
      .setOrigin(0.5);
    this.hudContainer.add([this.hintBannerBg, this.hintBannerTxt]);

    // Bottom Tactical Dock
    const dockY = h - bottomDockH;
    const dockBg = this.add.graphics();
    dockBg.fillStyle(0x0d182b, 0.96);
    dockBg.fillRect(0, dockY, w, bottomDockH);
    dockBg.lineStyle(2, 0x304c75, 0.95);
    dockBg.lineBetween(0, dockY, w, dockY);
    this.hudContainer.add(dockBg);

    // Dock slots: 3 Turrets + Pulse Button + Early Wave Button
    const totalSlots = 5;
    const maxDockW = Math.min(w - 16, 660);
    const startX = (w - maxDockW) * 0.5;
    const gap = 8;
    const slotW = (maxDockW - gap * (totalSlots - 1)) / totalSlots;
    const btnH = bottomDockH - 18;
    const btnY = dockY + bottomDockH * 0.5;

    TURRET_ORDER.forEach((kind, idx) => {
      const cx = startX + idx * (slotW + gap) + slotW * 0.5;
      const spec = TURRET_SPECS[kind];
      const bg = this.add.graphics();
      this.turretBtnBgs[kind] = bg;

      const iconGfx = this.add.graphics();
      this.drawTurretGlyph(iconGfx, cx, btnY - 13, 10, kind);

      const labelTxt = this.add
        .text(cx, btnY + 7, this.t(kind), {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: isPortrait ? '10px' : '11px',
          fontStyle: 'bold',
          color: '#f4f7ff',
        })
        .setOrigin(0.5);

      const costTxt = this.add
        .text(cx, btnY + 21, `${spec.cost}${this.t('gold_short')}`, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#ffd857',
        })
        .setOrigin(0.5);
      this.turretBtnCosts[kind] = costTxt;

      const hit = this.add
        .zone(cx, btnY, slotW, btnH)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => this.selectBuildKind(kind));

      this.hudContainer.add([bg, iconGfx, labelTxt, costTxt, hit]);
    });

    // Slot 4: Active AEGIS PULSE Button
    const pulseCx = startX + 3 * (slotW + gap) + slotW * 0.5;
    this.pulseBtnBg = this.add.graphics();
    this.pulseBtnTxt = this.add
      .text(pulseCx, btnY, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: isPortrait ? '11px' : '12px',
        fontStyle: 'bold',
        color: '#fff7d6',
        align: 'center',
      })
      .setOrigin(0.5);
    const pulseHit = this.add
      .zone(pulseCx, btnY, slotW, btnH)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.triggerAegisPulse());
    this.hudContainer.add([this.pulseBtnBg, this.pulseBtnTxt, pulseHit]);

    // Slot 5: Early Wave Call Button
    const waveCx = startX + 4 * (slotW + gap) + slotW * 0.5;
    this.waveBtnBg = this.add.graphics();
    this.waveBtnTxt = this.add
      .text(waveCx, btnY, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: isPortrait ? '11px' : '12px',
        fontStyle: 'bold',
        color: '#dffbff',
        align: 'center',
      })
      .setOrigin(0.5);
    const waveHit = this.add
      .zone(waveCx, btnY, slotW, btnH)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.callNextWaveEarly());
    this.hudContainer.add([this.waveBtnBg, this.waveBtnTxt, waveHit]);

    this.hudContainer.setVisible(this.mode === 'playing');
    this.refreshHudVisuals();
  }

  private drawTurretGlyph(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    r: number,
    kind: TurretKind
  ): void {
    const spec = TURRET_SPECS[kind];
    g.fillStyle(spec.color, 1);
    g.lineStyle(2, spec.accentColor, 0.95);
    if (kind === 'ballista') {
      g.fillTriangle(cx, cy - r, cx + r * 0.9, cy + r * 0.8, cx - r * 0.9, cy + r * 0.8);
      g.strokeTriangle(cx, cy - r, cx + r * 0.9, cy + r * 0.8, cx - r * 0.9, cy + r * 0.8);
    } else if (kind === 'frost') {
      g.beginPath();
      g.moveTo(cx, cy - r);
      g.lineTo(cx + r * 0.82, cy);
      g.lineTo(cx, cy + r);
      g.lineTo(cx - r * 0.82, cy);
      g.closePath();
      g.fillPath();
      g.strokePath();
    } else {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fillPath();
      g.strokePath();
    }
  }

  private refreshHudVisuals(): void {
    if (!this.hudContainer || !this.layout) return;
    const { w, h, bottomDockH } = this.layout;
    const maxDockW = Math.min(w - 16, 660);
    const startX = (w - maxDockW) * 0.5;
    const gap = 8;
    const slotW = (maxDockW - gap * 4) / 5;
    const btnH = bottomDockH - 18;
    const btnY = h - bottomDockH + bottomDockH * 0.5;

    if (this.chapterDef) {
      const chLabel = this.isEndlessRun
        ? `${this.t('endless_siege')} #${this.activeChapterNum - 10}`
        : `${this.t('chapter_short')} ${this.activeChapterNum}/10`;
      this.hudChapterTxt.setText(chLabel);
      this.hudWaveTxt.setText(
        `${this.t('wave_short')} ${Math.min(this.waveIndex + 1, this.chapterDef.waves.length)}/${this.chapterDef.waves.length}`
      );
    }
    this.hudGoldTxt.setText(`● ${this.gold}${this.t('gold_short')}`);
    this.hudHpTxt.setText(`♥ ${this.keepHp}/${this.keepMaxHp}`);
    this.hudScoreTxt.setText(`${this.score}`);
    this.speedBtnTxt.setText(this.speedMult === 2 ? this.t('speed_2x') : this.t('speed_1x'));

    // Show build hint until player places 2 turrets in Chapter 1
    const showHint = this.mode === 'playing' && this.turrets.size < 2 && this.selectedSocketIdx === null;
    this.hintBannerBg.setVisible(showHint);
    this.hintBannerTxt.setVisible(showHint);

    // Turret dock highlights
    TURRET_ORDER.forEach((kind, idx) => {
      const bg = this.turretBtnBgs[kind];
      const costTxt = this.turretBtnCosts[kind];
      if (!bg || !costTxt) return;
      const cx = startX + idx * (slotW + gap) + slotW * 0.5;
      const spec = TURRET_SPECS[kind];
      const selected = this.selectedBuildKind === kind;
      const affordable = this.gold >= spec.cost;

      bg.clear();
      bg.fillStyle(selected ? 0x223d66 : 0x152540, affordable ? 1 : 0.65);
      bg.fillRoundedRect(cx - slotW * 0.5, btnY - btnH * 0.5, slotW, btnH, 11);
      bg.lineStyle(selected ? 2.5 : 1.5, selected ? spec.color : 0x355482, 1);
      bg.strokeRoundedRect(cx - slotW * 0.5, btnY - btnH * 0.5, slotW, btnH, 11);
      costTxt.setColor(affordable ? '#ffd857' : '#ff7b89');
    });

    // Pulse button visual
    const pulseCx = startX + 3 * (slotW + gap) + slotW * 0.5;
    const pulseReady = this.pulseCharge >= 100;
    this.pulseBtnBg.clear();
    this.pulseBtnBg.fillStyle(pulseReady ? 0x4f3808 : 0x152540, 1);
    this.pulseBtnBg.fillRoundedRect(pulseCx - slotW * 0.5, btnY - btnH * 0.5, slotW, btnH, 11);
    const fillFrac = Phaser.Math.Clamp(this.pulseCharge / 100, 0, 1);
    if (fillFrac > 0) {
      this.pulseBtnBg.fillStyle(pulseReady ? 0xf5c542 : 0x3c89c9, pulseReady ? 0.45 : 0.42);
      this.pulseBtnBg.fillRoundedRect(
        pulseCx - slotW * 0.5 + 3,
        btnY + btnH * 0.5 - 3 - (btnH - 6) * fillFrac,
        slotW - 6,
        (btnH - 6) * fillFrac,
        8
      );
    }
    this.pulseBtnBg.lineStyle(pulseReady ? 2.5 : 1.5, pulseReady ? 0xffe478 : 0x4ce8ff, 0.95);
    this.pulseBtnBg.strokeRoundedRect(pulseCx - slotW * 0.5, btnY - btnH * 0.5, slotW, btnH, 11);
    this.pulseBtnTxt.setText(
      pulseReady ? `${this.t('pulse')}\nREADY!` : `${this.t('pulse')}\n${Math.floor(this.pulseCharge)}%`
    );
    this.pulseBtnTxt.setColor(pulseReady ? '#fff7c2' : '#cbe4ff');

    // Call Wave Early button visual
    const waveCx = startX + 4 * (slotW + gap) + slotW * 0.5;
    const canCallEarly =
      this.mode === 'playing' &&
      !this.waveSpawning &&
      this.waveIndex < (this.chapterDef?.waves.length ?? 0);
    const earlyBonus = canCallEarly ? Math.max(10, Math.round(this.waveCountdown * 8)) : 0;
    this.waveBtnBg.clear();
    this.waveBtnBg.fillStyle(canCallEarly ? 0x16463b : 0x121f36, canCallEarly ? 1 : 0.65);
    this.waveBtnBg.fillRoundedRect(waveCx - slotW * 0.5, btnY - btnH * 0.5, slotW, btnH, 11);
    this.waveBtnBg.lineStyle(1.8, canCallEarly ? 0x52f2b8 : 0x2c4166, 1);
    this.waveBtnBg.strokeRoundedRect(waveCx - slotW * 0.5, btnY - btnH * 0.5, slotW, btnH, 11);
    this.waveBtnTxt.setText(
      canCallEarly
        ? `${this.t('call_wave')}\n+${earlyBonus}${this.t('gold_short')}`
        : `${this.t('wave_short')} ${Math.min(this.waveIndex + 1, this.chapterDef?.waves.length ?? 1)}`
    );
    this.waveBtnTxt.setColor(canCallEarly ? '#7ef2be' : '#7a95ba');
  }

  private selectBuildKind(kind: TurretKind): void {
    this.audio.playClick();
    this.selectedBuildKind = kind;
    this.selectedSocketIdx = null;
    this.inspectorContainer.removeAll(true);
    this.refreshHudVisuals();
  }

  private toggleSpeed(): void {
    this.audio.playClick();
    this.speedMult = this.speedMult === 1 ? 2 : 1;
    this.refreshHudVisuals();
  }

  private handleSocketInteraction(socketIdx: number): void {
    const existing = this.turrets.get(socketIdx);
    if (existing) {
      this.audio.playClick();
      this.selectedSocketIdx = this.selectedSocketIdx === socketIdx ? null : socketIdx;
      this.rebuildInspector();
      return;
    }

    // Build selected turret immediately
    const spec = TURRET_SPECS[this.selectedBuildKind];
    if (this.gold < spec.cost) {
      this.showToast(this.t('not_enough_gold'), 0xff6b7a);
      return;
    }

    this.gold -= spec.cost;
    const prevConduits = this.countTotalConduits();
    this.turrets.set(socketIdx, {
      socketIndex: socketIdx,
      kind: this.selectedBuildKind,
      tier: 1,
      cooldownLeft: 0.15,
      angle: 0,
      recoil: 0,
      synergyLinks: 0,
      totalInvested: spec.cost,
    });
    this.recomputeSynergies();
    const newConduits = this.countTotalConduits();

    const pos = this.layout.sockets[socketIdx];
    this.spawnRing(pos.x, pos.y, spec.color, this.layout.socketRadius * 2.1);
    this.spawnBurst(pos.x, pos.y, spec.color, 10);

    if (newConduits > prevConduits) {
      this.audio.playConduitLink();
      this.spawnCallout(pos.x, pos.y - 24, this.t('conduit_forged'), '#7ef2ff', 1.15);
    } else {
      this.audio.playBuild();
    }

    this.selectedSocketIdx = null;
    this.inspectorContainer.removeAll(true);
    this.refreshHudVisuals();
  }

  private rebuildInspector(): void {
    this.inspectorContainer.removeAll(true);
    if (this.selectedSocketIdx === null || this.mode !== 'playing') return;
    const turret = this.turrets.get(this.selectedSocketIdx);
    if (!turret) return;

    const { w, h, bottomDockH } = this.layout;
    const barW = Math.min(w - 20, 420);
    const barH = 52;
    const cx = w * 0.5;
    const cy = h - bottomDockH - barH * 0.5 - 6;
    const spec = TURRET_SPECS[turret.kind];

    const panel = this.add.graphics();
    panel.fillStyle(0x0f1d34, 0.96);
    panel.fillRoundedRect(cx - barW * 0.5, cy - barH * 0.5, barW, barH, 12);
    panel.lineStyle(2, spec.color, 0.95);
    panel.strokeRoundedRect(cx - barW * 0.5, cy - barH * 0.5, barW, barH, 12);

    const linkSuffix = turret.synergyLinks > 0 ? ` • ${this.t('conduit_bonus')} x${turret.synergyLinks}` : '';
    const title = this.add
      .text(cx - barW * 0.5 + 12, cy, `${this.t(turret.kind)} T${turret.tier}${linkSuffix}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f8f2e4',
      })
      .setOrigin(0, 0.5);

    this.inspectorContainer.add([panel, title]);

    // Upgrade button
    const upgW = 104;
    const sellW = 82;
    const upgCx = cx + barW * 0.5 - sellW - upgW * 0.5 - 16;
    const canUpgrade = turret.tier < 3;
    const upgCost = canUpgrade ? spec.upgradeCosts[turret.tier - 1] : 0;
    const canAfford = canUpgrade && this.gold >= upgCost;

    const upgBg = this.add.graphics();
    upgBg.fillStyle(canAfford ? 0x1d5b44 : 0x1d2b44, 1);
    upgBg.fillRoundedRect(upgCx - upgW * 0.5, cy - 17, upgW, 34, 8);
    upgBg.lineStyle(1.5, canAfford ? 0x62f5bc : 0x435b82, 1);
    upgBg.strokeRoundedRect(upgCx - upgW * 0.5, cy - 17, upgW, 34, 8);
    const upgTxt = this.add
      .text(
        upgCx,
        cy,
        canUpgrade ? `${this.t('upgrade')} ${upgCost}${this.t('gold_short')}` : this.t('max_tier'),
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: canAfford ? '#a5ffda' : '#8da3c4',
        }
      )
      .setOrigin(0.5);
    const upgHit = this.add
      .zone(upgCx, cy, upgW, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.upgradeSelectedTurret());

    // Salvage button
    const sellCx = cx + barW * 0.5 - sellW * 0.5 - 8;
    const refund = Math.round(turret.totalInvested * 0.75);
    const sellBg = this.add.graphics();
    sellBg.fillStyle(0x4c1d2a, 1);
    sellBg.fillRoundedRect(sellCx - sellW * 0.5, cy - 17, sellW, 34, 8);
    sellBg.lineStyle(1.5, 0xff7b89, 0.9);
    sellBg.strokeRoundedRect(sellCx - sellW * 0.5, cy - 17, sellW, 34, 8);
    const sellTxt = this.add
      .text(sellCx, cy, `${this.t('sell')} +${refund}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffd0d6',
      })
      .setOrigin(0.5);
    const sellHit = this.add
      .zone(sellCx, cy, sellW, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.sellSelectedTurret());

    this.inspectorContainer.add([upgBg, upgTxt, upgHit, sellBg, sellTxt, sellHit]);
  }

  private upgradeSelectedTurret(): void {
    if (this.selectedSocketIdx === null) return;
    const turret = this.turrets.get(this.selectedSocketIdx);
    if (!turret || turret.tier >= 3) return;
    const spec = TURRET_SPECS[turret.kind];
    const cost = spec.upgradeCosts[turret.tier - 1];
    if (this.gold < cost) {
      this.showToast(this.t('not_enough_gold'), 0xff6b7a);
      return;
    }
    this.gold -= cost;
    turret.tier = (turret.tier + 1) as 2 | 3;
    turret.totalInvested += cost;
    this.audio.playUpgrade();

    const pos = this.layout.sockets[turret.socketIndex];
    this.spawnRing(pos.x, pos.y, 0xffe478, this.layout.socketRadius * 2.4);
    this.spawnBurst(pos.x, pos.y, spec.color, 12);
    this.spawnCallout(pos.x, pos.y - 22, `TIER ${turret.tier}!`, '#ffe478', 1.15);
    this.rebuildInspector();
    this.refreshHudVisuals();
  }

  private sellSelectedTurret(): void {
    if (this.selectedSocketIdx === null) return;
    const turret = this.turrets.get(this.selectedSocketIdx);
    if (!turret) return;
    const refund = Math.round(turret.totalInvested * 0.75);
    this.gold += refund;
    const pos = this.layout.sockets[turret.socketIndex];
    this.turrets.delete(this.selectedSocketIdx);
    this.recomputeSynergies();
    this.audio.playClick();
    this.spawnCallout(pos.x, pos.y - 16, `+${refund}${this.t('gold_short')}`, '#ffd857', 1.0);
    this.selectedSocketIdx = null;
    this.inspectorContainer.removeAll(true);
    this.refreshHudVisuals();
  }

  private recomputeSynergies(): void {
    for (const turret of this.turrets.values()) {
      const linkedKinds = new Set<TurretKind>();
      for (const [a, b] of SOCKET_EDGES) {
        let otherIdx = -1;
        if (a === turret.socketIndex) otherIdx = b;
        else if (b === turret.socketIndex) otherIdx = a;
        if (otherIdx >= 0) {
          const neighbor = this.turrets.get(otherIdx);
          if (neighbor && neighbor.kind !== turret.kind) {
            linkedKinds.add(neighbor.kind);
          }
        }
      }
      turret.synergyLinks = linkedKinds.size;
    }
  }

  private countTotalConduits(): number {
    let count = 0;
    for (const [a, b] of SOCKET_EDGES) {
      const ta = this.turrets.get(a);
      const tb = this.turrets.get(b);
      if (ta && tb && ta.kind !== tb.kind) count += 1;
    }
    return count;
  }

  private startChapter(chapterNum: number, endless: boolean): void {
    this.audio.unlock();
    this.audio.playClick();
    this.mode = 'playing';
    this.isEndlessRun = endless;
    this.activeChapterNum = chapterNum;
    this.chapterDef = getChapterDef(chapterNum, this.bridge.save.prestigeLevel);

    const arm = this.bridge.save.armory;
    this.gold = this.chapterDef.startGold + arm.foundry_reserves * 20;
    this.keepMaxHp = 15 + arm.keep_wardens * 2;
    this.keepHp = this.keepMaxHp;
    this.score = 0;
    this.chapterKills = 0;
    this.pulseCharge = 40;
    this.waveIndex = 0;
    this.waveCountdown = 3.5;
    this.waveSpawning = false;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.reviveUsedThisChapter = false;
    this.summary2xClaimed = false;
    this.selectedSocketIdx = null;

    this.turrets.clear();
    this.enemies = [];
    this.projectiles = [];
    this.particles = [];
    this.callouts = [];

    this.overlayContainer.removeAll(true);
    this.inspectorContainer.removeAll(true);
    this.hudContainer.setVisible(true);
    this.bridge.setTelemetryState('mode', 'playing');
    this.bridge.setTelemetryState('chapter', chapterNum);
    this.bridge.logCoreEvent('chapter_start', { chapter: chapterNum, endless });
    this.refreshHudVisuals();
  }

  private callNextWaveEarly(): void {
    if (this.mode !== 'playing' || this.waveSpawning) return;
    if (this.waveIndex >= this.chapterDef.waves.length) return;
    const bonusGold = Math.max(10, Math.round(this.waveCountdown * 8));
    this.gold += bonusGold;
    this.pulseCharge = Math.min(100, this.pulseCharge + 22);
    this.audio.playUpgrade();
    const sp = this.layout.waypoints[0];
    this.spawnCallout(sp.x + 24, sp.y + 18, `+${bonusGold}${this.t('gold_short')}`, '#7ef2be', 1.15);
    this.beginWave(this.waveIndex);
    this.refreshHudVisuals();
  }

  private beginWave(idx: number): void {
    const wave = this.chapterDef.waves[idx];
    if (!wave) return;
    this.waveSpawning = true;
    this.spawnQueue = [];
    let hasBoss = false;
    for (const grp of wave.spawns) {
      if (grp.kind === 'boss') hasBoss = true;
      for (let i = 0; i < grp.count; i++) {
        this.spawnQueue.push({ kind: grp.kind, delay: grp.interval });
      }
    }
    this.spawnTimer = 0.2;
    if (hasBoss) {
      this.showToast(this.t('boss_incoming'), 0xff5a6e);
    }
  }

  private spawnEnemy(kind: EnemyKind): void {
    const base = ENEMY_STATS[kind];
    const chapScale = 1 + (this.activeChapterNum - 1) * 0.27 + this.bridge.save.prestigeLevel * 0.35;
    const waveScale = 1 + this.waveIndex * 0.14;
    const hp = Math.round(base.hp * chapScale * waveScale);
    this.enemies.push({
      id: this.nextEnemyId++,
      kind,
      hp,
      maxHp: hp,
      speedNorm: base.speedNorm * (1 + Math.min(0.28, (this.activeChapterNum - 1) * 0.025)),
      pathT: 0,
      bounty: Math.round(base.bounty * (1 + this.bridge.save.armory.bounty_ledger * 0.14)),
      scoreValue: Math.round(base.scoreValue * (1 + this.bridge.save.prestigeLevel * 0.25)),
      keepDamage: base.keepDamage,
      radiusScale: base.radiusScale,
      slowTimer: 0,
      brittleTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      stunTimer: 0,
      hitFlash: 0,
      wobblePhase: Math.random() * Math.PI * 2,
    });
  }

  private triggerAegisPulse(): void {
    if (this.mode !== 'playing' || this.pulseCharge < 100) return;
    this.pulseCharge = 0;
    this.pulseWaveVisual = 0.01;
    this.audio.playAegisPulse();
    if (!this.bridge.save.settings.reducedMotion) {
      this.shakeTime = 0.26;
      this.shakeIntensity = 6;
    }

    const keepPt = this.layout.waypoints[this.layout.waypoints.length - 1];
    this.spawnRing(keepPt.x, keepPt.y, 0xffe478, this.layout.minDim * 0.9);
    this.spawnRing(keepPt.x, keepPt.y, 0x4ce8ff, this.layout.minDim * 0.65);

    const pulseDmg = Math.round(
      (28 + this.activeChapterNum * 12) * (1 + this.bridge.save.armory.brass_calibration * 0.12)
    );
    let bonusGold = 0;
    for (const enemy of this.enemies) {
      enemy.pathT = Math.max(0.01, enemy.pathT - (enemy.kind === 'boss' ? 0.04 : 0.09));
      enemy.stunTimer = Math.max(enemy.stunTimer, enemy.kind === 'boss' ? 0.9 : 1.65);
      enemy.hitFlash = 0.25;
      enemy.hp -= pulseDmg;
      bonusGold += 3;
    }
    this.gold += bonusGold;
    this.showToast(this.t('pulse_ready'), 0xf5c542);
    this.pruneDeadEnemies();
    this.refreshHudVisuals();
  }

  public update(_time: number, deltaMs: number): void {
    if (this.bridge.isPaused) return;
    const rawDt = Math.min(0.05, deltaMs / 1000);
    this.animTime += rawDt;

    if (this.toastTimer > 0) {
      this.toastTimer -= rawDt;
      if (this.toastTimer <= 0) {
        this.toastContainer.setVisible(false);
      }
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - rawDt);
    }
    if (this.pulseWaveVisual > 0) {
      this.pulseWaveVisual += rawDt * 2.1;
      if (this.pulseWaveVisual >= 1) this.pulseWaveVisual = 0;
    }

    if (this.mode === 'playing') {
      const dt = rawDt * this.speedMult;
      this.stepSimulation(dt);
    }

    this.stepParticles(rawDt);
    this.stepCallouts(rawDt);
    this.renderWorld();
  }

  private stepSimulation(dt: number): void {
    // 1. Wave Spawner
    if (this.waveSpawning) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.spawnQueue.length > 0) {
        const next = this.spawnQueue.shift()!;
        this.spawnEnemy(next.kind);
        this.spawnTimer = next.delay;
      }
      if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
        const wave = this.chapterDef.waves[this.waveIndex];
        this.gold += wave.clearBonusGold;
        this.score += 120 + this.waveIndex * 45;
        this.waveSpawning = false;
        this.waveIndex += 1;
        if (this.waveIndex >= this.chapterDef.waves.length) {
          this.handleChapterEnd(true);
          return;
        }
        this.waveCountdown = 4.2;
        this.refreshHudVisuals();
      }
    } else if (this.waveIndex < this.chapterDef.waves.length) {
      this.waveCountdown -= dt;
      if (this.waveCountdown <= 0) {
        this.beginWave(this.waveIndex);
      }
      this.refreshHudVisuals();
    }

    // 2. Enemy Movement & Status Effects
    const breached: EnemyInstance[] = [];
    for (const enemy of this.enemies) {
      enemy.wobblePhase += dt * 7;
      if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      if (enemy.slowTimer > 0) enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
      if (enemy.brittleTimer > 0) enemy.brittleTimer = Math.max(0, enemy.brittleTimer - dt);
      if (enemy.burnTimer > 0) {
        enemy.burnTimer = Math.max(0, enemy.burnTimer - dt);
        enemy.hp -= enemy.burnDps * dt;
      }
      if (enemy.stunTimer > 0) {
        enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
        continue;
      }
      const slowMult = enemy.slowTimer > 0 ? TURRET_SPECS.frost.slowFactor : 1;
      enemy.pathT += enemy.speedNorm * slowMult * dt;
      if (enemy.pathT >= 1) {
        breached.push(enemy);
      }
    }

    if (breached.length > 0) {
      const keepPt = this.layout.waypoints[this.layout.waypoints.length - 1];
      for (const b of breached) {
        this.keepHp = Math.max(0, this.keepHp - b.keepDamage);
        this.audio.playKeepHit();
        this.spawnBurst(keepPt.x, keepPt.y, 0xff5a6e, 10);
        if (!this.bridge.save.settings.reducedMotion) {
          this.shakeTime = 0.2;
          this.shakeIntensity = 5;
        }
      }
      this.enemies = this.enemies.filter((e) => e.pathT < 1);
      this.refreshHudVisuals();
      if (this.keepHp <= 0) {
        this.handleChapterEnd(false);
        return;
      }
    }

    this.pruneDeadEnemies();

    // 3. Turret Targeting & Firing
    const arm = this.bridge.save.armory;
    const dmgBonus = 1 + arm.brass_calibration * 0.12;
    const conduitSpeedPerLink = 0.25 + arm.resonance_amp * 0.08;

    for (const turret of this.turrets.values()) {
      if (turret.recoil > 0) turret.recoil = Math.max(0, turret.recoil - dt * 5);
      turret.cooldownLeft -= dt;
      if (turret.cooldownLeft > 0) continue;

      const spec = TURRET_SPECS[turret.kind];
      const pos = this.layout.sockets[turret.socketIndex];
      const rangePx = spec.baseRangeNorm * this.layout.minDim * (1 + (turret.tier - 1) * 0.12);

      // Pick furthest-along enemy in range
      let bestTarget: EnemyInstance | null = null;
      let bestT = -1;
      let bestPos: Point = { x: pos.x, y: pos.y };
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const ep = this.samplePath(e.pathT);
        if (Math.hypot(ep.x - pos.x, ep.y - pos.y) <= rangePx && e.pathT > bestT) {
          bestT = e.pathT;
          bestTarget = e;
          bestPos = ep;
        }
      }

      if (!bestTarget) continue;

      turret.angle = Math.atan2(bestPos.y - pos.y, bestPos.x - pos.x);
      turret.recoil = 1;

      const speedMult = 1 + turret.synergyLinks * conduitSpeedPerLink + (turret.tier - 1) * 0.18;
      turret.cooldownLeft = spec.baseCooldown / speedMult;

      const tierDmgMult = turret.tier === 1 ? 1 : turret.tier === 2 ? 1.68 : 2.65;
      const critChance = turret.synergyLinks * 0.2;
      const isCrit = Math.random() < critChance;
      const damage = Math.round(spec.baseDamage * tierDmgMult * dmgBonus * (isCrit ? 1.6 : 1));

      const speedPx = turret.kind === 'ballista' ? 680 : turret.kind === 'frost' ? 520 : 350;
      const dist = Math.max(12, Math.hypot(bestPos.x - pos.x, bestPos.y - pos.y));
      const travelTime = Phaser.Math.Clamp(dist / speedPx, 0.1, 0.65);

      this.projectiles.push({
        kind: turret.kind,
        x: pos.x,
        y: pos.y,
        startX: pos.x,
        startY: pos.y,
        vx: (bestPos.x - pos.x) / travelTime,
        vy: (bestPos.y - pos.y) / travelTime,
        targetId: bestTarget.id,
        targetX: bestPos.x,
        targetY: bestPos.y,
        damage,
        splashRadiusPx: spec.splashNorm * this.layout.minDim * (1 + (turret.tier - 1) * 0.14),
        isCrit,
        life: 0,
        maxLife: travelTime,
        arcHeight: turret.kind === 'mortar' ? Math.min(72, dist * 0.34) : 0,
      });
      this.audio.playShot(turret.kind);
    }

    // 4. Projectile Flight & Impact
    const remaining: ProjectileInstance[] = [];
    for (const p of this.projectiles) {
      p.life += dt;
      // Track live enemy position for ballista/frost bolts
      if (p.kind !== 'mortar') {
        const live = this.enemies.find((e) => e.id === p.targetId && e.hp > 0);
        if (live) {
          const ep = this.samplePath(live.pathT);
          p.targetX = ep.x;
          p.targetY = ep.y;
        }
      }
      const frac = Phaser.Math.Clamp(p.life / p.maxLife, 0, 1);
      p.x = Phaser.Math.Linear(p.startX, p.targetX, frac);
      p.y = Phaser.Math.Linear(p.startY, p.targetY, frac) - Math.sin(frac * Math.PI) * p.arcHeight;

      if (frac >= 1) {
        this.resolveImpact(p);
      } else {
        remaining.push(p);
      }
    }
    this.projectiles = remaining;
    this.pruneDeadEnemies();
  }

  private resolveImpact(p: ProjectileInstance): void {
    const spec = TURRET_SPECS[p.kind];
    if (p.splashRadiusPx > 0) {
      this.spawnRing(p.targetX, p.targetY, spec.color, p.splashRadiusPx);
      this.spawnBurst(p.targetX, p.targetY, spec.color, p.kind === 'mortar' ? 10 : 6);
      if (p.kind === 'mortar') this.audio.playMortarHit();
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const ep = this.samplePath(e.pathT);
        if (Math.hypot(ep.x - p.targetX, ep.y - p.targetY) <= p.splashRadiusPx + 14) {
          this.applyDamage(e, p.damage, p.kind, p.isCrit, ep);
        }
      }
    } else {
      const target = this.enemies.find((e) => e.id === p.targetId && e.hp > 0);
      if (target) {
        const ep = this.samplePath(target.pathT);
        this.applyDamage(target, p.damage, p.kind, p.isCrit, ep);
        this.spawnBurst(ep.x, ep.y, spec.color, 4);
      }
    }
  }

  private applyDamage(
    enemy: EnemyInstance,
    rawDmg: number,
    kind: TurretKind,
    isCrit: boolean,
    ep: Point
  ): void {
    const brittleMult = enemy.brittleTimer > 0 && kind !== 'frost' ? 1.45 : 1;
    const finalDmg = Math.round(rawDmg * brittleMult);
    enemy.hp -= finalDmg;
    enemy.hitFlash = 0.14;

    if (kind === 'frost') {
      enemy.slowTimer = Math.max(enemy.slowTimer, TURRET_SPECS.frost.slowDuration);
      enemy.brittleTimer = Math.max(enemy.brittleTimer, 3.0);
    } else if (kind === 'mortar') {
      enemy.burnTimer = Math.max(enemy.burnTimer, 2.4);
      enemy.burnDps = Math.max(enemy.burnDps, finalDmg * 0.22);
    }

    if (isCrit) {
      this.spawnCallout(ep.x, ep.y - 16, `${finalDmg}!`, '#ffe478', 1.05);
    }
  }

  private pruneDeadEnemies(): void {
    let killedAny = false;
    const alive: EnemyInstance[] = [];
    for (const e of this.enemies) {
      if (e.hp <= 0) {
        killedAny = true;
        const ep = this.samplePath(e.pathT);
        const isBoss = e.kind === 'boss';
        this.gold += e.bounty;
        this.score += e.scoreValue;
        this.chapterKills += 1;
        this.pulseCharge = Math.min(100, this.pulseCharge + (isBoss ? 40 : 6));
        this.audio.playKill(isBoss);
        this.spawnBurst(ep.x, ep.y, ENEMY_STATS[e.kind].color, isBoss ? 22 : 8);
        if (isBoss) {
          this.spawnRing(ep.x, ep.y, 0xffe478, 86);
          this.bridge.logCoreEvent('boss_defeated', { chapter: this.activeChapterNum });
        }
        this.spawnCallout(ep.x, ep.y - 10, `+${e.bounty}${this.t('gold_short')}`, '#ffd857', 0.92);
      } else {
        alive.push(e);
      }
    }
    this.enemies = alive;
    if (killedAny) {
      this.refreshHudVisuals();
    }
  }

  private handleChapterEnd(victory: boolean): void {
    this.mode = 'summary';
    this.summaryVictory = victory;
    this.selectedSocketIdx = null;
    this.inspectorContainer.removeAll(true);
    this.hudContainer.setVisible(false);

    const prevRunsCompleted = this.bridge.save.runsCompleted;
    const bountyMult = 1 + this.bridge.save.armory.bounty_ledger * 0.14;
    const baseShards = victory
      ? this.chapterDef.shardReward
      : Math.max(14, Math.round(this.chapterDef.shardReward * (0.25 + (this.waveIndex / this.chapterDef.waves.length) * 0.45)));
    this.summaryEarnedShards = Math.round(baseShards * bountyMult);

    if (victory) {
      this.score += 350 + this.keepHp * 30 + this.activeChapterNum * 120;
      this.audio.playVictory();
    } else {
      this.audio.playDefeat();
    }

    this.bridge.updateSave((draft) => {
      draft.runsCompleted += 1;
      draft.totalKills += this.chapterKills;
      draft.crownShards += this.summaryEarnedShards;
      if (victory) {
        draft.totalChaptersCleared += 1;
        if (!this.isEndlessRun && this.activeChapterNum >= draft.highestChapter && draft.highestChapter < 10) {
          draft.highestChapter = this.activeChapterNum + 1;
        }
        if (this.activeChapterNum >= 10) {
          draft.endlessUnlocked = true;
        }
      }
    });

    void this.bridge.submitScore(this.score);
    void this.bridge.saveProgress();
    this.bridge.setTelemetryState('mode', 'summary');
    this.bridge.logCoreEvent(victory ? 'chapter_clear' : 'keep_breached', {
      chapter: this.activeChapterNum,
      score: this.score,
      shards: this.summaryEarnedShards,
    });

    // Natural-transition interstitial (strictly skips Run 1 per monetization QA guard!)
    const shouldTryInterstitial =
      !(MONETIZATION_CONFIG.skipFirstRunInterstitial && prevRunsCompleted < 1);
    if (shouldTryInterstitial) {
      void this.bridge.requestInterstitialAtTransition(false, victory ? 'stage_transition' : 'run_end');
    }

    this.rebuildSummaryOverlay();
  }

  private stepParticles(dt: number): void {
    const kept: ParticleFx[] = [];
    for (const p of this.particles) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      kept.push(p);
    }
    this.particles = kept;
  }

  private stepCallouts(dt: number): void {
    const kept: FloatingCallout[] = [];
    for (const c of this.callouts) {
      c.life += dt;
      if (c.life >= c.maxLife) continue;
      c.y += c.vy * dt;
      kept.push(c);
    }
    this.callouts = kept;

    for (let i = 0; i < this.calloutTexts.length; i++) {
      const txt = this.calloutTexts[i];
      const item = this.callouts[i];
      if (!item) {
        txt.setVisible(false);
        continue;
      }
      const frac = item.life / item.maxLife;
      txt.setVisible(true);
      txt.setPosition(item.x, item.y);
      txt.setText(item.text);
      txt.setColor(item.color);
      txt.setScale(item.scale * (1 + Math.sin(frac * Math.PI) * 0.12));
      txt.setAlpha(1 - frac * frac);
    }
  }

  private spawnBurst(x: number, y: number, color: number, count: number): void {
    const actualCount = this.bridge.save.settings.reducedMotion ? Math.min(3, count) : count;
    for (let i = 0; i < actualCount; i++) {
      const a = (Math.PI * 2 * i) / actualCount + Math.random() * 0.5;
      const spd = 45 + Math.random() * 115;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * 3.5,
        color,
        alpha: 1,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
      });
    }
  }

  private spawnRing(x: number, y: number, color: number, endRadius: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 6,
      color,
      alpha: 0.88,
      life: 0,
      maxLife: 0.38,
      ring: true,
      ringEndRadius: endRadius,
    });
  }

  private spawnCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    if (this.callouts.length >= this.calloutTexts.length) {
      this.callouts.shift();
    }
    this.callouts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      life: 0,
      maxLife: 0.85,
      scale,
    });
  }

  private renderWorld(): void {
    const g = this.worldGfx;
    const fx = this.fxGfx;
    g.clear();
    fx.clear();

    const shakeX = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    g.setPosition(shakeX, shakeY);
    fx.setPosition(shakeX, shakeY);

    const { sockets, socketRadius, waypoints, minDim } = this.layout;
    const hc = this.bridge.save.settings.highContrast;

    // 1. Animated directional chevrons flowing along sandstone path
    const chevronCount = 10;
    for (let i = 0; i < chevronCount; i++) {
      const t = ((i / chevronCount) + this.animTime * 0.09) % 1;
      const pt = this.samplePath(t);
      const ca = Math.cos(pt.angle);
      const sa = Math.sin(pt.angle);
      g.lineStyle(2.5, hc ? 0x6b4b12 : 0xa38552, 0.58);
      g.beginPath();
      g.moveTo(pt.x - ca * 5 - sa * 6, pt.y - sa * 5 + ca * 6);
      g.lineTo(pt.x + ca * 5, pt.y + sa * 5);
      g.lineTo(pt.x - ca * 5 + sa * 6, pt.y - sa * 5 - ca * 6);
      g.strokePath();
    }

    // 2. Resonance Conduits linking adjacent turrets of DIFFERENT elements!
    const pulseAlpha = 0.65 + Math.sin(this.animTime * 5.2) * 0.25;
    for (const [a, b] of SOCKET_EDGES) {
      const ta = this.turrets.get(a);
      const tb = this.turrets.get(b);
      const pa = sockets[a];
      const pb = sockets[b];
      if (ta && tb && ta.kind !== tb.kind) {
        g.lineStyle(7, 0x4ce8ff, 0.2 * pulseAlpha);
        g.lineBetween(pa.x, pa.y, pb.x, pb.y);
        g.lineStyle(3, 0xffe478, pulseAlpha);
        g.lineBetween(pa.x, pa.y, pb.x, pb.y);
        const orbFrac = (this.animTime * 1.1 + (a + b) * 0.17) % 1;
        fx.fillStyle(0xffffff, 0.95);
        fx.fillCircle(Phaser.Math.Linear(pa.x, pb.x, orbFrac), Phaser.Math.Linear(pa.y, pb.y, orbFrac), 3.4);
      } else if (this.mode === 'playing' && (ta || tb)) {
        // Subtle dotted tactical synergy hint line
        g.lineStyle(1.4, 0x99d9ff, 0.16);
        g.lineBetween(pa.x, pa.y, pb.x, pb.y);
      }
    }

    // 3. Selected Turret Range Circle
    if (this.selectedSocketIdx !== null && this.mode === 'playing') {
      const st = this.turrets.get(this.selectedSocketIdx);
      const sp = sockets[this.selectedSocketIdx];
      if (st && sp) {
        const spec = TURRET_SPECS[st.kind];
        const rangePx = spec.baseRangeNorm * minDim * (1 + (st.tier - 1) * 0.12);
        g.fillStyle(spec.color, 0.11);
        g.fillCircle(sp.x, sp.y, rangePx);
        g.lineStyle(2, spec.color, 0.72);
        g.strokeCircle(sp.x, sp.y, rangePx);
      }
    }

    // 4. 10 Brass Rampart Sockets + Placed Turrets
    for (let i = 0; i < sockets.length; i++) {
      const s = sockets[i];
      const turret = this.turrets.get(i);
      const isSelected = this.selectedSocketIdx === i;

      // Brass socket rim
      g.fillStyle(0x16243d, 0.95);
      g.fillCircle(s.x, s.y, socketRadius);
      g.lineStyle(isSelected ? 3.5 : 2.2, isSelected ? 0xffffff : 0xd6ae54, 0.92);
      g.strokeCircle(s.x, s.y, socketRadius);

      if (!turret) {
        // Build reticle '+'
        const canAfford = this.gold >= TURRET_SPECS[this.selectedBuildKind].cost;
        const plusCol = canAfford ? TURRET_SPECS[this.selectedBuildKind].color : 0x5c7599;
        g.lineStyle(2.4, plusCol, canAfford ? 0.85 : 0.45);
        const arm = socketRadius * 0.36;
        g.lineBetween(s.x - arm, s.y, s.x + arm, s.y);
        g.lineBetween(s.x, s.y - arm, s.x, s.y + arm);
        continue;
      }

      // Draw placed turret
      const spec = TURRET_SPECS[turret.kind];
      const kick = turret.recoil * 3.5;
      const tx = s.x - Math.cos(turret.angle) * kick;
      const ty = s.y - Math.sin(turret.angle) * kick;

      // Conduit aura halo
      if (turret.synergyLinks > 0) {
        g.lineStyle(2.2, 0x7ef2ff, 0.75);
        g.strokeCircle(s.x, s.y, socketRadius + 4);
      }

      this.drawTurretGlyph(g, tx, ty, socketRadius * (0.64 + (turret.tier - 1) * 0.08), turret.kind);

      // Barrel direction tip
      g.lineStyle(3.5, spec.accentColor, 0.95);
      g.lineBetween(
        tx,
        ty,
        tx + Math.cos(turret.angle) * (socketRadius * 0.82),
        ty + Math.sin(turret.angle) * (socketRadius * 0.82)
      );

      // Tier pips below turret
      for (let t = 0; t < turret.tier; t++) {
        const px = s.x + (t - (turret.tier - 1) * 0.5) * 7;
        g.fillStyle(0xffe478, 1);
        g.fillCircle(px, s.y + socketRadius - 4, 2.6);
      }
    }

    // 5. Aegis Crystal Citadel Keep at path end
    const keepPt = waypoints[waypoints.length - 1];
    const keepR = socketRadius * 1.28;
    const pulseReady = this.pulseCharge >= 100;
    if (pulseReady) {
      g.lineStyle(3, 0xffe478, 0.55 + Math.sin(this.animTime * 7) * 0.35);
      g.strokeCircle(keepPt.x, keepPt.y, keepR + 8 + Math.sin(this.animTime * 6) * 3);
    }
    // Shield hexagon fortress
    g.fillStyle(0x132645, 1);
    g.lineStyle(3.5, 0xf5c542, 1);
    this.drawPolygon(g, keepPt.x, keepPt.y, keepR, 6, -Math.PI / 2);
    g.fillStyle(0x274f82, 1);
    g.lineStyle(2, 0x4ce8ff, 0.9);
    this.drawPolygon(g, keepPt.x, keepPt.y, keepR * 0.68, 6, -Math.PI / 2);
    // Glowing core diamond
    g.fillStyle(pulseReady ? 0xfff3a8 : 0xf5c542, 1);
    this.drawPolygon(g, keepPt.x, keepPt.y, keepR * 0.38, 4, 0);

    // 6. Enemies (shape+color coded + status tint + HP bars)
    for (const e of this.enemies) {
      const ep = this.samplePath(e.pathT);
      const st = ENEMY_STATS[e.kind];
      const r = Phaser.Math.Clamp(socketRadius * 0.52 * e.radiusScale, 9, 26);
      const bob = Math.sin(e.wobblePhase) * 1.8;
      const ex = ep.x;
      const ey = ep.y + bob;

      // Shadow
      g.fillStyle(0x09111f, 0.35);
      g.fillEllipse(ex, ey + r * 0.72, r * 1.7, r * 0.65);

      const fillCol = e.hitFlash > 0 ? 0xffffff : e.slowTimer > 0 ? 0x62eeff : st.color;
      g.fillStyle(fillCol, 1);
      g.lineStyle(2.4, e.brittleTimer > 0 ? 0xffffff : st.trimColor, 1);

      if (e.kind === 'scout') {
        this.drawPolygon(g, ex, ey, r, 3, ep.angle);
      } else if (e.kind === 'golem') {
        g.fillRoundedRect(ex - r, ey - r, r * 2, r * 2, 6);
        g.strokeRoundedRect(ex - r, ey - r, r * 2, r * 2, 6);
      } else if (e.kind === 'wisp') {
        this.drawPolygon(g, ex, ey, r, 4, this.animTime * 2);
      } else if (e.kind === 'boss') {
        this.drawPolygon(g, ex, ey, r, 8, this.animTime * 0.5);
        g.fillStyle(0xffe26a, 1);
        g.fillTriangle(ex, ey - r - 6, ex + 6, ey - r + 4, ex - 6, ey - r + 4);
      } else {
        g.fillCircle(ex, ey, r);
        g.strokeCircle(ex, ey, r);
      }

      if (e.stunTimer > 0) {
        fx.lineStyle(2, 0xffe478, 0.9);
        fx.strokeCircle(ex, ey - r - 4, 5);
      }

      // Crisp HP Bar
      const bw = Math.max(20, r * 2.1);
      const bh = e.kind === 'boss' ? 6 : 4;
      const bx = ex - bw * 0.5;
      const by = ey - r - 9;
      const frac = Phaser.Math.Clamp(e.hp / e.maxHp, 0, 1);
      fx.fillStyle(0x0b1322, 0.85);
      fx.fillRect(bx, by, bw, bh);
      fx.fillStyle(e.kind === 'boss' ? 0xff4c58 : frac > 0.45 ? 0x56f09f : 0xffb84d, 1);
      fx.fillRect(bx, by, bw * frac, bh);
    }

    // 7. Projectiles
    for (const p of this.projectiles) {
      const spec = TURRET_SPECS[p.kind];
      if (p.kind === 'ballista') {
        const ang = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);
        fx.lineStyle(3.5, 0xfff4c2, 1);
        fx.lineBetween(p.x - Math.cos(ang) * 9, p.y - Math.sin(ang) * 9, p.x + Math.cos(ang) * 5, p.y + Math.sin(ang) * 5);
      } else if (p.kind === 'frost') {
        fx.fillStyle(0x4ce8ff, 1);
        fx.fillCircle(p.x, p.y, 5.5);
        fx.fillStyle(0xffffff, 0.9);
        fx.fillCircle(p.x, p.y, 2.5);
      } else {
        fx.fillStyle(spec.color, 1);
        fx.fillCircle(p.x, p.y, 7.5);
        fx.lineStyle(2, 0xfff3b8, 0.95);
        fx.strokeCircle(p.x, p.y, 7.5);
      }
    }

    // 8. Expanding Aegis Pulse visual wave
    if (this.pulseWaveVisual > 0) {
      const r = this.pulseWaveVisual * minDim * 0.95;
      fx.lineStyle(7 * (1 - this.pulseWaveVisual), 0xffe478, 1 - this.pulseWaveVisual);
      fx.strokeCircle(keepPt.x, keepPt.y, r);
    }

    // 9. Particles & shockwave rings
    for (const p of this.particles) {
      const frac = p.life / p.maxLife;
      const alpha = (1 - frac) * p.alpha;
      if (p.ring && p.ringEndRadius) {
        const rad = Phaser.Math.Linear(p.size, p.ringEndRadius, frac);
        fx.lineStyle(3 * (1 - frac * 0.5), p.color, alpha);
        fx.strokeCircle(p.x, p.y, rad);
      } else {
        fx.fillStyle(p.color, alpha);
        fx.fillCircle(p.x, p.y, p.size * (1 - frac * 0.45));
      }
    }
  }

  private drawPolygon(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    radius: number,
    sides: number,
    rotation: number
  ): void {
    g.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotation + (Math.PI * 2 * i) / sides;
      const px = cx + Math.cos(a) * radius;
      const py = cy + Math.sin(a) * radius;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fillPath();
    g.strokePath();
  }

  // ==================== OVERLAYS ====================

  private rebuildCurrentOverlay(): void {
    if (this.mode === 'title') this.rebuildTitleOverlay();
    else if (this.mode === 'armory') this.rebuildArmoryOverlay();
    else if (this.mode === 'settings') this.rebuildSettingsOverlay();
    else if (this.mode === 'summary') this.rebuildSummaryOverlay();
  }

  private enterTitleMode(): void {
    this.mode = 'title';
    this.hudContainer.setVisible(false);
    this.inspectorContainer.removeAll(true);
    this.bridge.setTelemetryState('mode', 'title');
    this.rebuildTitleOverlay();
  }

  private makeButton(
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
    scrim.fillStyle(0x091324, 0.72);
    scrim.fillRect(0, 0, w, h);

    const cardW = Math.min(390, w - 28);
    const cardH = Math.min(430, h - 40);
    const cx = w * 0.5;
    const cy = h * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x13233e, 0.97);
    card.fillRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 20);
    card.lineStyle(2.5, 0xf5c542, 0.95);
    card.strokeRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 20);

    const titleTxt = this.add
      .text(cx, cy - cardH * 0.5 + 46, this.t('title'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: cardW < 340 ? '26px' : '31px',
        fontStyle: 'bold',
        color: '#fff6dd',
      })
      .setOrigin(0.5);

    const subTxt = this.add
      .text(cx, cy - cardH * 0.5 + 78, this.t('subtitle'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#4ce8ff',
      })
      .setOrigin(0.5);

    const statsTxt = this.add
      .text(
        cx,
        cy - cardH * 0.5 + 114,
        `${this.t('chapter_short')} ${save.highestChapter}/10  •  ◆ ${save.crownShards} ${this.t('shards')}  •  ${this.t('best')}: ${save.bestScore}`,
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#ffd857',
        }
      )
      .setOrigin(0.5);

    const btnW = cardW - 44;
    const playY = cy - 12;
    const playBtns = this.makeButton(
      cx,
      playY,
      btnW,
      54,
      `${this.t('play')} (${this.t('chapter_short')} ${save.highestChapter})`,
      0xd99b1e,
      0xfff0ad,
      '#10192b',
      () => this.startChapter(save.highestChapter, false),
      '17px'
    );

    const items: Phaser.GameObjects.GameObject[] = [scrim, card, titleTxt, subTxt, statsTxt, ...playBtns];

    let nextY = playY + 64;
    if (save.endlessUnlocked) {
      items.push(
        ...this.makeButton(
          cx,
          nextY,
          btnW,
          44,
          `${this.t('endless')} (P${save.prestigeLevel})`,
          0x1d4b69,
          0x4ce8ff,
          '#e3fbff',
          () => this.startChapter(11, true),
          '14px'
        )
      );
      nextY += 54;
    }

    const halfW = (btnW - 12) * 0.5;
    items.push(
      ...this.makeButton(
        cx - halfW * 0.5 - 6,
        nextY,
        halfW,
        46,
        this.t('armory'),
        0x1d3559,
        0xf5c542,
        '#fff3c4',
        () => {
          this.audio.playClick();
          this.mode = 'armory';
          this.rebuildArmoryOverlay();
        },
        '14px'
      )
    );
    items.push(
      ...this.makeButton(
        cx + halfW * 0.5 + 6,
        nextY,
        halfW,
        46,
        this.t('settings'),
        0x1d3559,
        0x799ed1,
        '#e2eeff',
        () => {
          this.audio.playClick();
          this.mode = 'settings';
          this.rebuildSettingsOverlay();
        },
        '14px'
      )
    );

    // Daily Chest button inside title card (eligible on Day 1 only after 1st run or Day 2+ return)
    const today = getUtcDayKey();
    const dailyEligible = save.lastClaimDay !== today && (save.runsCompleted >= 1 || save.dailyStreak >= 1);
    if (dailyEligible) {
      const nextStreak = (save.dailyStreak % 7) + 1;
      const amt = getDailyRewardShards(nextStreak);
      items.push(
        ...this.makeButton(
          cx,
          nextY + 58,
          btnW,
          42,
          `★ ${this.t('daily_chest')} (${this.t('day_prefix')} ${nextStreak}): +${amt}`,
          0x1b523c,
          0x64f5bc,
          '#e3fff2',
          () => {
            this.audio.playUpgrade();
            this.bridge.updateSave((d) => {
              d.dailyStreak = nextStreak;
              d.lastClaimDay = today;
              d.crownShards += amt;
            });
            void this.bridge.saveProgress();
            this.showToast(`+${amt} ${this.t('shards')}!`, 0x64f5bc);
            this.rebuildTitleOverlay();
          },
          '13px'
        )
      );
    }

    this.overlayContainer.add(items);
  }

  private rebuildArmoryOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const save = this.bridge.save;

    const scrim = this.add.graphics();
    scrim.fillStyle(0x081020, 0.84);
    scrim.fillRect(0, 0, w, h);

    const cardW = Math.min(430, w - 24);
    const cardH = Math.min(520, h - 28);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const topY = cy - cardH * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x13233e, 0.98);
    card.fillRoundedRect(cx - cardW * 0.5, topY, cardW, cardH, 18);
    card.lineStyle(2.2, 0xf5c542, 0.95);
    card.strokeRoundedRect(cx - cardW * 0.5, topY, cardW, cardH, 18);

    const header = this.add
      .text(cx - cardW * 0.5 + 16, topY + 28, this.t('armory'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#f5c542',
      })
      .setOrigin(0, 0.5);

    const shardsTxt = this.add
      .text(cx + cardW * 0.5 - 16, topY + 28, `◆ ${save.crownShards}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#7ef2be',
      })
      .setOrigin(1, 0.5);

    const items: Phaser.GameObjects.GameObject[] = [scrim, card, header, shardsTxt];

    const rowH = Math.min(58, Math.floor((cardH - 168) / ARMORY_UPGRADES.length));
    ARMORY_UPGRADES.forEach((def, idx) => {
      const ry = topY + 64 + idx * rowH + rowH * 0.5;
      const lvl = save.armory[def.id];
      const maxed = lvl >= def.maxLevel;
      const cost = getArmoryCost(def, lvl);
      const canBuy = !maxed && save.crownShards >= cost;

      const rowBg = this.add.graphics();
      rowBg.fillStyle(0x1a2f52, 0.95);
      rowBg.fillRoundedRect(cx - cardW * 0.5 + 14, ry - rowH * 0.44, cardW - 28, rowH * 0.88, 10);
      items.push(rowBg);

      items.push(
        this.add
          .text(cx - cardW * 0.5 + 24, ry - 9, `${this.t(`upg_${def.id}`)}  (Lv ${lvl}/${def.maxLevel})`, {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: cardW < 360 ? '12px' : '13px',
            fontStyle: 'bold',
            color: '#f8f2e4',
          })
          .setOrigin(0, 0.5),
        this.add
          .text(cx - cardW * 0.5 + 24, ry + 10, `${def.perLevelLabel} / Lv`, {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '11px',
            color: '#8cc6ff',
          })
          .setOrigin(0, 0.5)
      );

      const buyW = 86;
      const buyCx = cx + cardW * 0.5 - 22 - buyW * 0.5;
      items.push(
        ...this.makeButton(
          buyCx,
          ry,
          buyW,
          34,
          maxed ? this.t('max_tier') : `◆ ${cost}`,
          canBuy ? 0x1c6147 : 0x22324d,
          canBuy ? 0x62f5bc : 0x455c82,
          canBuy ? '#e8fff5' : '#8da3c4',
          () => this.buyArmoryUpgrade(def.id),
          '12px'
        )
      );
    });

    const footerY = topY + cardH - 36;
    const showSupply = this.bridge.isRewardedSupported && !this.supplyUsedThisSession;
    if (showSupply) {
      const halfW = (cardW - 40) * 0.5;
      items.push(
        ...this.makeButton(
          cx - halfW * 0.5 - 6,
          footerY,
          halfW,
          42,
          this.t('reward_supply'),
          0x4d350b,
          0xf5c542,
          '#fff3c4',
          () => void this.claimSupplyDropAd(),
          '12px'
        )
      );
      items.push(
        ...this.makeButton(
          cx + halfW * 0.5 + 6,
          footerY,
          halfW,
          42,
          this.t('back'),
          0x1f365c,
          0x7ca3d9,
          '#e5f0ff',
          () => this.enterTitleMode(),
          '13px'
        )
      );
    } else {
      items.push(
        ...this.makeButton(
          cx,
          footerY,
          cardW - 44,
          42,
          this.t('back'),
          0x1f365c,
          0x7ca3d9,
          '#e5f0ff',
          () => this.enterTitleMode(),
          '14px'
        )
      );
    }

    this.overlayContainer.add(items);
  }

  private buyArmoryUpgrade(id: ArmoryUpgradeId): void {
    const def = ARMORY_UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const lvl = this.bridge.save.armory[id];
    if (lvl >= def.maxLevel) return;
    const cost = getArmoryCost(def, lvl);
    if (this.bridge.save.crownShards < cost) return;

    this.audio.playUpgrade();
    this.bridge.updateSave((d) => {
      d.crownShards -= cost;
      d.armory[id] = lvl + 1;
    });
    void this.bridge.saveProgress();
    this.rebuildArmoryOverlay();
  }

  private async claimSupplyDropAd(): Promise<void> {
    if (this.adBusy || this.supplyUsedThisSession) return;
    this.adBusy = true;
    const earned = await this.bridge.requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.supplyDrop);
    this.adBusy = false;
    if (earned) {
      this.supplyUsedThisSession = true;
      this.audio.playVictory();
      this.bridge.updateSave((d) => {
        d.crownShards += MONETIZATION_CONFIG.supplyDropShards;
      });
      void this.bridge.saveProgress();
      this.showToast(`+${MONETIZATION_CONFIG.supplyDropShards} ${this.t('shards')}!`, 0xf5c542);
      this.rebuildArmoryOverlay();
    }
  }

  private rebuildSettingsOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const s = this.bridge.save.settings;

    const scrim = this.add.graphics();
    scrim.fillStyle(0x081020, 0.84);
    scrim.fillRect(0, 0, w, h);

    const cardW = Math.min(360, w - 28);
    const cardH = 264;
    const cx = w * 0.5;
    const cy = h * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x13233e, 0.98);
    card.fillRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 18);
    card.lineStyle(2.2, 0x4ce8ff, 0.95);
    card.strokeRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 18);

    const title = this.add
      .text(cx, cy - cardH * 0.5 + 32, this.t('settings'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#4ce8ff',
      })
      .setOrigin(0.5);

    const btnW = cardW - 44;
    const items: Phaser.GameObjects.GameObject[] = [
      scrim,
      card,
      title,
      ...this.makeButton(
        cx,
        cy - 34,
        btnW,
        44,
        `${this.t('reduced_motion')}: ${s.reducedMotion ? this.t('on') : this.t('off')}`,
        0x1d3559,
        s.reducedMotion ? 0x62f5bc : 0x5c7ca8,
        '#f4f8ff',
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
      ...this.makeButton(
        cx,
        cy + 22,
        btnW,
        44,
        `${this.t('high_contrast')}: ${s.highContrast ? this.t('on') : this.t('off')}`,
        0x1d3559,
        s.highContrast ? 0x62f5bc : 0x5c7ca8,
        '#f4f8ff',
        () => {
          this.audio.playClick();
          this.bridge.updateSave((d) => {
            d.settings.highContrast = !d.settings.highContrast;
          });
          void this.bridge.saveProgress();
          this.drawStaticBackdrop();
          this.rebuildSettingsOverlay();
        },
        '13px'
      ),
      ...this.makeButton(
        cx,
        cy + 88,
        btnW,
        42,
        this.t('back'),
        0x22416e,
        0xf5c542,
        '#fff3c4',
        () => this.enterTitleMode(),
        '14px'
      ),
    ];

    this.overlayContainer.add(items);
  }

  private rebuildSummaryOverlay(): void {
    this.overlayContainer.removeAll(true);
    const { w, h } = this.layout;
    const victory = this.summaryVictory;

    const scrim = this.add.graphics();
    scrim.fillStyle(0x081020, 0.84);
    scrim.fillRect(0, 0, w, h);

    const cardW = Math.min(390, w - 26);
    const cardH = Math.min(390, h - 36);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const topY = cy - cardH * 0.5;

    const card = this.add.graphics();
    card.fillStyle(0x13233e, 0.98);
    card.fillRoundedRect(cx - cardW * 0.5, topY, cardW, cardH, 18);
    card.lineStyle(2.5, victory ? 0x62f5bc : 0xff6b7a, 1);
    card.strokeRoundedRect(cx - cardW * 0.5, topY, cardW, cardH, 18);

    const header = this.add
      .text(cx, topY + 38, victory ? this.t('victory') : this.t('defeat'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: victory ? '#7ef2be' : '#ff8a96',
      })
      .setOrigin(0.5);

    const stats = this.add
      .text(
        cx,
        topY + 96,
        `${this.t('score')}: ${this.score}\n+◆ ${this.summaryEarnedShards} ${this.t('shards')}`,
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#fff6dd',
          align: 'center',
          lineSpacing: 8,
        }
      )
      .setOrigin(0.5);

    const items: Phaser.GameObjects.GameObject[] = [scrim, card, header, stats];
    const btnW = cardW - 44;
    let y = topY + 174;

    // Opt-in Rewarded Hooks (ONLY shown if host supports rewarded ads!)
    if (!victory && !this.reviveUsedThisChapter && this.bridge.isRewardedSupported) {
      items.push(
        ...this.makeButton(
          cx,
          y,
          btnW,
          44,
          this.t('reward_revive'),
          0x4d350b,
          0xf5c542,
          '#fff3c4',
          () => void this.handleRewardedRevive(),
          '13px'
        )
      );
      y += 54;
    } else if (!this.summary2xClaimed && this.bridge.isRewardedSupported) {
      items.push(
        ...this.makeButton(
          cx,
          y,
          btnW,
          44,
          `${this.t('reward_2x')} (+${this.summaryEarnedShards})`,
          0x4d350b,
          0xf5c542,
          '#fff3c4',
          () => void this.handleRewarded2xShards(),
          '13px'
        )
      );
      y += 54;
    }

    // Equal-prominence free primary progression action
    const nextChap = victory
      ? this.isEndlessRun
        ? this.activeChapterNum + 1
        : Math.min(10, this.activeChapterNum + 1)
      : this.activeChapterNum;
    const primaryLabel = victory
      ? this.activeChapterNum === 10 && !this.isEndlessRun
        ? this.t('endless')
        : this.t('next_chapter')
      : this.t('retry');

    items.push(
      ...this.makeButton(
        cx,
        y,
        btnW,
        46,
        primaryLabel,
        0x1d6147,
        0x62f5bc,
        '#e8fff5',
        () => {
          if (victory && this.activeChapterNum === 10 && !this.isEndlessRun) {
            this.startChapter(11, true);
          } else {
            this.startChapter(nextChap, this.isEndlessRun);
          }
        },
        '15px'
      )
    );
    y += 56;

    const halfW = (btnW - 10) * 0.5;
    items.push(
      ...this.makeButton(
        cx - halfW * 0.5 - 5,
        y,
        halfW,
        42,
        this.t('armory'),
        0x1d3559,
        0xf5c542,
        '#fff3c4',
        () => {
          this.audio.playClick();
          this.mode = 'armory';
          this.rebuildArmoryOverlay();
        },
        '13px'
      ),
      ...this.makeButton(
        cx + halfW * 0.5 + 5,
        y,
        halfW,
        42,
        this.t('continue_free'),
        0x1d3559,
        0x7ca3d9,
        '#e5f0ff',
        () => this.enterTitleMode(),
        '13px'
      )
    );

    this.overlayContainer.add(items);
  }

  private async handleRewardedRevive(): Promise<void> {
    if (this.adBusy || this.reviveUsedThisChapter) return;
    this.adBusy = true;
    const earned = await this.bridge.requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.fortifyRevive);
    this.adBusy = false;
    if (!earned) return;

    this.reviveUsedThisChapter = true;
    this.keepHp = Math.max(1, Math.ceil(this.keepMaxHp * 0.5));
    this.mode = 'playing';
    this.overlayContainer.removeAll(true);
    this.hudContainer.setVisible(true);
    this.pulseCharge = 100;
    this.triggerAegisPulse();
    this.refreshHudVisuals();
  }

  private async handleRewarded2xShards(): Promise<void> {
    if (this.adBusy || this.summary2xClaimed) return;
    this.adBusy = true;
    const earned = await this.bridge.requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.warChest2x);
    this.adBusy = false;
    if (!earned) return;

    this.summary2xClaimed = true;
    const bonus = this.summaryEarnedShards;
    this.bridge.updateSave((d) => {
      d.crownShards += bonus;
    });
    void this.bridge.saveProgress();
    this.audio.playVictory();
    this.showToast(`+${bonus} ${this.t('shards')}!`, 0xf5c542);
    this.rebuildSummaryOverlay();
  }
}
