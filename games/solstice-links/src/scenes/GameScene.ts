import Phaser from 'phaser';
import {
  CLUB_UPGRADES,
  MONETIZATION_CONFIG,
  getClubUpgradeCost,
  getDailyCoins,
  getHoleDef,
  getUtcDayKey,
} from '../systems/GameData';
import type { ClubUpgradeId, GameServices, HoleDef, LinksSaveData, ParticleFx } from '../types';

type GameMode = 'title' | 'playing' | 'hole_clear' | 'out_of_shots' | 'clubhouse' | 'settings';

interface CourseLayout {
  w: number;
  h: number;
  topHudH: number;
  bottomHintH: number;
  courseX: number;
  courseY: number;
  courseW: number;
  courseH: number;
  ballR: number;
  cupR: number;
}

interface ActiveWall {
  x: number;
  y: number;
  w: number;
  h: number;
  moving?: boolean;
  vx?: number;
  vy?: number;
  trackX1?: number;
  trackY1?: number;
  trackX2?: number;
  trackY2?: number;
}

interface ActiveBumper {
  x: number;
  y: number;
  r: number;
  flash: number;
}

interface ActiveCoin {
  x: number;
  y: number;
  r: number;
  collected: boolean;
  phase: number;
}

interface ActivePortal {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
  colorA: number;
  colorB: number;
}

interface ActiveWind {
  x: number;
  y: number;
  w: number;
  h: number;
  fx: number;
  fy: number;
}

interface ActiveSand {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CloudProp {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
  alpha: number;
}

interface FloatPopup {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  obj: Phaser.GameObjects.Text;
}

const MAX_DRAG_PX = 148;
const MIN_DRAG_PX = 14;
const BASE_MAX_SPEED = 840;
const STOP_SPEED = 14;
const TURF_FRICTION = 1.48; // exponential decay per second
const BASE_SAND_FRICTION = 5.4;
const WALL_RESTITUTION = 0.84;

export class GameScene extends Phaser.Scene {
  private services!: GameServices;
  private mode: GameMode = 'title';
  private pausedByHost = false;
  private layout!: CourseLayout;

  // Graphics layers
  private skyGfx!: Phaser.GameObjects.Graphics;
  private courseStaticGfx!: Phaser.GameObjects.Graphics;
  private dynamicGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;

  // Containers
  private hudContainer!: Phaser.GameObjects.Container;
  private modalContainer!: Phaser.GameObjects.Container;
  private pauseScrim!: Phaser.GameObjects.Container;

  // HUD dynamic text
  private holeValTxt!: Phaser.GameObjects.Text;
  private shotsValTxt!: Phaser.GameObjects.Text;
  private coinsValTxt!: Phaser.GameObjects.Text;
  private scoreValTxt!: Phaser.GameObjects.Text;
  private hintBg!: Phaser.GameObjects.Graphics;
  private hintTxt!: Phaser.GameObjects.Text;

  // Course runtime state
  private currentHole = 1;
  private isEndlessMode = false;
  private holeDef!: HoleDef;
  private strokes = 0;
  private maxStrokes = 5;
  private runScore = 0;
  private runCoins = 0;
  private holeCoinsEarned = 0;
  private holesClearedInSession = 0;
  private usedMulliganThisHole = false;
  private doubledHoleReward = false;
  private hasPuttedOnce = false;
  private elapsed = 0;

  // Ball state
  private ballX = 0;
  private ballY = 0;
  private ballVx = 0;
  private ballVy = 0;
  private lastRestX = 0;
  private lastRestY = 0;
  private ballMoving = false;
  private ballSinking = false;
  private sinkTimer = 0;
  private portalCooldown = 0;
  private cupX = 0;
  private cupY = 0;
  private ballTrail: Array<{ x: number; y: number; alpha: number }> = [];

  // Course entities in screen coordinates
  private staticWalls: ActiveWall[] = [];
  private movingWalls: ActiveWall[] = [];
  private bumpers: ActiveBumper[] = [];
  private coins: ActiveCoin[] = [];
  private portals: ActivePortal[] = [];
  private winds: ActiveWind[] = [];
  private sands: ActiveSand[] = [];

  // Aiming state (pointer + keyboard)
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragCurX = 0;
  private dragCurY = 0;
  private kbAimActive = false;
  private kbAngle = -Math.PI * 0.5;
  private kbPower = 0.62;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyW?: Phaser.Input.Keyboard.Key;
  private keyA?: Phaser.Input.Keyboard.Key;
  private keyS?: Phaser.Input.Keyboard.Key;
  private keyD?: Phaser.Input.Keyboard.Key;

  // Ambient clouds & VFX
  private clouds: CloudProp[] = [];
  private particles: ParticleFx[] = [];
  private popups: FloatPopup[] = [];
  private unsubPause?: () => void;
  private unsubResume?: () => void;
  private bootCompleted = false;

  constructor() {
    super('GameScene');
  }

  private get save(): Readonly<LinksSaveData> {
    return this.services.bridge.save;
  }

  private t(key: string): string {
    return this.services.i18n.t(key);
  }

  public create(): void {
    this.services = this.registry.get('services') as GameServices;
    this.computeLayout(this.scale.width, this.scale.height);
    this.initClouds();

    this.skyGfx = this.add.graphics().setDepth(0);
    this.courseStaticGfx = this.add.graphics().setDepth(10);
    this.dynamicGfx = this.add.graphics().setDepth(20);
    this.fxGfx = this.add.graphics().setDepth(30);

    this.hudContainer = this.add.container(0, 0).setDepth(100);
    this.modalContainer = this.add.container(0, 0).setDepth(200);
    this.pauseScrim = this.add.container(0, 0).setDepth(500).setVisible(false);

    this.rebuildHud();
    this.rebuildPauseScrim();
    this.setupInputs();
    this.setupHostLifecycle();

    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.handleResize(gameSize.width, gameSize.height);
    });

    // Load starting hole preview cleanly behind Title card
    this.currentHole = Math.max(1, Math.min(18, this.save.highestHole));
    this.loadHole(this.currentHole, true);
    this.enterTitleMode();

    // Remove CSS splash and signal host gameReady strictly once after first layout
    this.services.bridge.reportLoadingProgress(90);
    this.drawSkyBackdrop();
    this.drawStaticCourse();
    this.renderDynamicWorld(0);

    const splash = document.getElementById('boot-splash');
    if (splash) splash.remove();

    this.services.bridge.notifyGameReady();
    this.services.bridge.reportLoadingProgress(100);
    this.bootCompleted = true;
    this.services.bridge.setTelemetryState('mode', this.mode);
  }

  private computeLayout(rawW: number, rawH: number): void {
    const w = Math.max(320, Math.round(rawW));
    const h = Math.max(320, Math.round(rawH));
    const topHudH = 54;
    const bottomHintH = 44;
    const padX = w < 480 ? 18 : 28;
    const padTop = 14;
    const padBot = 12;
    const availW = Math.max(240, w - padX * 2);
    const availH = Math.max(240, h - topHudH - bottomHintH - padTop - padBot);

    // Maintain crisp ~0.78 portrait-ish island ratio on both desktop and mobile
    let courseW = Math.min(availW, Math.round(availH * 0.86));
    let courseH = Math.min(availH, Math.round(courseW / 0.72));
    if (courseH > availH) {
      courseH = availH;
      courseW = Math.min(availW, Math.round(courseH * 0.84));
    }
    courseW = Math.max(248, courseW);
    courseH = Math.max(248, courseH);

    const courseX = Math.round((w - courseW) * 0.5);
    const courseY = Math.round(topHudH + padTop + (availH - courseH) * 0.5);
    const minDim = Math.min(courseW, courseH);
    const ballR = Phaser.Math.Clamp(Math.round(minDim * 0.025), 7, 11);
    const cupR = Math.round(ballR * 1.65);

    this.layout = {
      w,
      h,
      topHudH,
      bottomHintH,
      courseX,
      courseY,
      courseW,
      courseH,
      ballR,
      cupR,
    };
  }

  private initClouds(): void {
    this.clouds = [
      { x: 0.14, y: 0.18, rx: 86, ry: 28, speed: 0.008, alpha: 0.55 },
      { x: 0.84, y: 0.26, rx: 104, ry: 32, speed: 0.006, alpha: 0.5 },
      { x: 0.22, y: 0.76, rx: 92, ry: 26, speed: 0.007, alpha: 0.42 },
      { x: 0.86, y: 0.82, rx: 110, ry: 30, speed: 0.005, alpha: 0.44 },
    ];
  }

  private handleResize(w: number, h: number): void {
    const prev = this.layout;
    // Preserve normalized ball position across live window resize
    const normBallX = prev ? (this.ballX - prev.courseX) / Math.max(1, prev.courseW) : 0.5;
    const normBallY = prev ? (this.ballY - prev.courseY) / Math.max(1, prev.courseH) : 0.84;
    const normRestX = prev ? (this.lastRestX - prev.courseX) / Math.max(1, prev.courseW) : 0.5;
    const normRestY = prev ? (this.lastRestY - prev.courseY) / Math.max(1, prev.courseH) : 0.84;

    this.computeLayout(w, h);
    this.rebuildCourseGeometry(true);

    this.ballX = this.layout.courseX + normBallX * this.layout.courseW;
    this.ballY = this.layout.courseY + normBallY * this.layout.courseH;
    this.lastRestX = this.layout.courseX + normRestX * this.layout.courseW;
    this.lastRestY = this.layout.courseY + normRestY * this.layout.courseH;

    this.drawSkyBackdrop();
    this.drawStaticCourse();
    this.rebuildHud();
    this.rebuildPauseScrim();
    this.refreshActiveModal();
  }

  private setupHostLifecycle(): void {
    this.unsubPause = this.services.bridge.onPause(() => {
      this.pausedByHost = true;
      this.isDragging = false;
      this.pauseScrim.setVisible(true);
    });
    this.unsubResume = this.services.bridge.onResume(() => {
      this.pausedByHost = false;
      this.pauseScrim.setVisible(false);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubPause?.();
      this.unsubResume?.();
    });
  }

  private setupInputs(): void {
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.keyW = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W);
      this.keyA = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyS = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S);
      this.keyD = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);

      this.input.keyboard.on('keydown-SPACE', () => this.handleKeyboardPutt());
      this.input.keyboard.on('keydown-ENTER', () => this.handleKeyboardPutt());
      this.input.keyboard.on('keydown-R', () => {
        if (this.mode === 'playing' && !this.pausedByHost) {
          this.services.audio.playClick();
          this.resetCurrentHole();
        }
      });
      this.input.keyboard.on('keydown-ESC', () => {
        if (this.pausedByHost) return;
        if (this.mode === 'playing') {
          this.services.audio.playClick();
          this.enterTitleMode();
        } else if (this.mode === 'clubhouse' || this.mode === 'settings') {
          this.services.audio.playClick();
          this.enterTitleMode();
        }
      });
    }

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.services.audio.unlock();
      if (this.pausedByHost || this.mode !== 'playing') return;
      if (this.ballMoving || this.ballSinking) return;
      // Ignore top HUD bar taps
      if (pointer.y <= this.layout.topHudH + 6) return;

      this.isDragging = true;
      this.kbAimActive = false;
      this.dragStartX = pointer.x;
      this.dragStartY = pointer.y;
      this.dragCurX = pointer.x;
      this.dragCurY = pointer.y;
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isDragging) return;
      this.dragCurX = pointer.x;
      this.dragCurY = pointer.y;
    });

    this.input.on('pointerup', () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (this.pausedByHost || this.mode !== 'playing' || this.ballMoving || this.ballSinking) {
        return;
      }

      const dx = this.dragStartX - this.dragCurX;
      const dy = this.dragStartY - this.dragCurY;
      const dist = Math.hypot(dx, dy);
      if (dist < MIN_DRAG_PX) return;

      const power01 = Math.min(1, (dist - MIN_DRAG_PX) / (MAX_DRAG_PX - MIN_DRAG_PX));
      const angle = Math.atan2(dy, dx);
      this.executePutt(angle, Math.max(0.14, power01));
    });
  }

  private handleKeyboardPutt(): void {
    this.services.audio.unlock();
    if (this.pausedByHost) return;
    if (this.mode === 'title') {
      this.startCourse(false);
      return;
    }
    if (this.mode === 'hole_clear') {
      this.advanceToNextHole();
      return;
    }
    if (this.mode === 'out_of_shots') {
      this.resetCurrentHole();
      return;
    }
    if (this.mode === 'playing' && !this.ballMoving && !this.ballSinking) {
      this.executePutt(this.kbAngle, this.kbPower);
    }
  }

  private getMaxPuttSpeed(): number {
    const scale = Math.min(this.layout.courseW, this.layout.courseH) / 480;
    const powerBonus = 1 + this.save.upgrades.power_driver * 0.06;
    return BASE_MAX_SPEED * Math.max(0.74, Math.min(1.22, scale)) * powerBonus;
  }

  private getSandFriction(): number {
    const wedgeLvl = this.save.upgrades.sand_wedge;
    return Math.max(1.85, BASE_SAND_FRICTION * (1 - wedgeLvl * 0.1));
  }

  private getCoinMultiplier(): number {
    return 1 + this.save.upgrades.coin_purse * 0.15;
  }

  private executePutt(angle: number, power01: number): void {
    const speed = this.getMaxPuttSpeed() * power01;
    this.lastRestX = this.ballX;
    this.lastRestY = this.ballY;
    this.ballVx = Math.cos(angle) * speed;
    this.ballVy = Math.sin(angle) * speed;
    this.ballMoving = true;
    this.strokes += 1;
    this.hasPuttedOnce = true;
    this.hideAimHint();
    this.updateHudValues();
    this.services.audio.playPutt(power01);
    this.spawnBurst(this.ballX, this.ballY, 0xffffff, 7, 75);
  }

  // ==================== COURSE CONSTRUCTION ====================

  private loadHole(holeNum: number, keepModal = false): void {
    this.currentHole = holeNum;
    this.holeDef = getHoleDef(holeNum);
    this.strokes = 0;
    this.maxStrokes = this.holeDef.maxStrokes;
    this.holeCoinsEarned = 0;
    this.usedMulliganThisHole = false;
    this.doubledHoleReward = false;
    this.ballMoving = false;
    this.ballSinking = false;
    this.sinkTimer = 0;
    this.portalCooldown = 0;
    this.ballVx = 0;
    this.ballVy = 0;
    this.ballTrail = [];
    this.isDragging = false;

    this.rebuildCourseGeometry(false);

    // Point keyboard aim directly toward cup initially
    this.kbAngle = Math.atan2(this.cupY - this.ballY, this.cupX - this.ballX);
    this.kbPower = 0.62;

    this.drawStaticCourse();
    this.updateHudValues();
    if (!keepModal && this.mode === 'playing') {
      this.services.bridge.logCoreEvent('stage_start', {
        stage: this.currentHole,
        par: this.holeDef.par,
        endless: this.isEndlessMode,
      });
    }
  }

  private rebuildCourseGeometry(preserveCoins: boolean): void {
    const { courseX, courseY, courseW, courseH, ballR } = this.layout;
    const minDim = Math.min(courseW, courseH);
    const def = this.holeDef;
    if (!def) return;

    if (!preserveCoins) {
      this.ballX = courseX + def.tee.x * courseW;
      this.ballY = courseY + def.tee.y * courseH;
      this.lastRestX = this.ballX;
      this.lastRestY = this.ballY;
    }

    this.cupX = courseX + def.cup.x * courseW;
    this.cupY = courseY + def.cup.y * courseH;

    this.staticWalls = def.walls.map((w) => ({
      x: courseX + w.x * courseW,
      y: courseY + w.y * courseH,
      w: w.w * courseW,
      h: w.h * courseH,
    }));

    this.movingWalls = (def.movingWalls ?? []).map((mw) => {
      const rw = mw.w * courseW;
      const rh = mw.h * courseH;
      const cx = courseX + mw.cx * courseW;
      const cy = courseY + mw.cy * courseH;
      const ampPx = mw.axis === 'x' ? mw.amp * courseW : mw.amp * courseH;
      return {
        x: cx - rw * 0.5,
        y: cy - rh * 0.5,
        w: rw,
        h: rh,
        moving: true,
        vx: 0,
        vy: 0,
        trackX1: mw.axis === 'x' ? cx - ampPx : cx,
        trackY1: mw.axis === 'y' ? cy - ampPx : cy,
        trackX2: mw.axis === 'x' ? cx + ampPx : cx,
        trackY2: mw.axis === 'y' ? cy + ampPx : cy,
      };
    });

    this.bumpers = (def.bumpers ?? []).map((b) => ({
      x: courseX + b.x * courseW,
      y: courseY + b.y * courseH,
      r: Math.max(12, b.r * minDim),
      flash: 0,
    }));

    const prevCollected = preserveCoins ? this.coins.map((c) => c.collected) : [];
    this.coins = def.coins.map((c, i) => ({
      x: courseX + c.x * courseW,
      y: courseY + c.y * courseH,
      r: Math.max(8, Math.round(ballR * 1.1)),
      collected: Boolean(prevCollected[i]),
      phase: i * 1.4,
    }));

    const portalPalette: Array<[number, number]> = [
      [0x38bdf8, 0xd946ef],
      [0x34d399, 0xfbbf24],
    ];
    this.portals = (def.portals ?? []).map((p, idx) => {
      const [cA, cB] = portalPalette[idx % portalPalette.length];
      return {
        ax: courseX + p.ax * courseW,
        ay: courseY + p.ay * courseH,
        bx: courseX + p.bx * courseW,
        by: courseY + p.by * courseH,
        r: Math.max(15, Math.round(ballR * 1.95)),
        colorA: cA,
        colorB: cB,
      };
    });

    this.winds = (def.wind ?? []).map((wz) => ({
      x: courseX + wz.x * courseW,
      y: courseY + wz.y * courseH,
      w: wz.w * courseW,
      h: wz.h * courseH,
      fx: wz.fx,
      fy: wz.fy,
    }));

    this.sands = (def.sand ?? []).map((s) => ({
      x: courseX + s.x * courseW,
      y: courseY + s.y * courseH,
      w: s.w * courseW,
      h: s.h * courseH,
    }));
  }

  private updateMovingWalls(dt: number): void {
    const defs = this.holeDef.movingWalls;
    if (!defs || defs.length === 0) return;
    const { courseX, courseY, courseW, courseH } = this.layout;

    for (let i = 0; i < defs.length; i++) {
      const def = defs[i];
      const wall = this.movingWalls[i];
      if (!wall) continue;
      const oldX = wall.x;
      const oldY = wall.y;
      const offset = Math.sin(this.elapsed * def.speed + def.phase);
      const cx = courseX + (def.cx + (def.axis === 'x' ? offset * def.amp : 0)) * courseW;
      const cy = courseY + (def.cy + (def.axis === 'y' ? offset * def.amp : 0)) * courseH;
      wall.x = cx - wall.w * 0.5;
      wall.y = cy - wall.h * 0.5;
      wall.vx = dt > 0 ? (wall.x - oldX) / dt : 0;
      wall.vy = dt > 0 ? (wall.y - oldY) / dt : 0;
    }
  }

  // ==================== UPDATE & PHYSICS ====================

  public override update(_time: number, deltaMs: number): void {
    if (!this.bootCompleted || this.pausedByHost) return;

    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.elapsed += dt;

    // Gentle sky cloud drift
    if (!this.save.settings.reducedMotion) {
      for (const c of this.clouds) {
        c.x += c.speed * dt;
        if (c.x > 1.18) c.x = -0.18;
      }
      this.drawSkyBackdrop();
    }

    this.updateMovingWalls(dt);
    this.updateKeyboardAim(dt);

    if (this.mode === 'playing') {
      if (this.ballSinking) {
        this.updateBallSinking(dt);
      } else if (this.ballMoving) {
        this.stepBallPhysics(dt);
      }
    }

    // Decay bumper hit flash
    for (const b of this.bumpers) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 3.8);
    }

    this.updateParticles(dt);
    this.updatePopups(dt);
    this.renderDynamicWorld(dt);
  }

  private updateKeyboardAim(dt: number): void {
    if (this.mode !== 'playing' || this.ballMoving || this.ballSinking || this.isDragging) return;
    const left = Boolean(this.cursors?.left.isDown || this.keyA?.isDown);
    const right = Boolean(this.cursors?.right.isDown || this.keyD?.isDown);
    const up = Boolean(this.cursors?.up.isDown || this.keyW?.isDown);
    const down = Boolean(this.cursors?.down.isDown || this.keyS?.isDown);

    if (left || right || up || down) {
      this.kbAimActive = true;
      if (left) this.kbAngle -= 2.15 * dt;
      if (right) this.kbAngle += 2.15 * dt;
      if (up) this.kbPower = Math.min(1, this.kbPower + 0.72 * dt);
      if (down) this.kbPower = Math.max(0.16, this.kbPower - 0.72 * dt);
    }
  }

  private stepBallPhysics(dt: number): void {
    if (this.portalCooldown > 0) {
      this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    }

    const substeps = 4;
    const subDt = dt / substeps;
    const { courseX, courseY, courseW, courseH, ballR, cupR } = this.layout;
    const minX = courseX + ballR;
    const maxX = courseX + courseW - ballR;
    const minY = courseY + ballR;
    const maxY = courseY + courseH - ballR;

    const allWalls = [...this.staticWalls, ...this.movingWalls];

    for (let s = 0; s < substeps; s++) {
      // Wind forces
      for (const wz of this.winds) {
        if (
          this.ballX >= wz.x &&
          this.ballX <= wz.x + wz.w &&
          this.ballY >= wz.y &&
          this.ballY <= wz.y + wz.h
        ) {
          const windAccel = 410;
          this.ballVx += wz.fx * windAccel * subDt;
          this.ballVy += wz.fy * windAccel * subDt;
        }
      }

      // Cup magnet pull when ball rolls gently near the rim
      const dxCup = this.cupX - this.ballX;
      const dyCup = this.cupY - this.ballY;
      const distCup = Math.hypot(dxCup, dyCup);
      const magnetRadius = cupR * (1.7 + this.save.upgrades.cup_magnet * 0.14);
      const curSpeed = Math.hypot(this.ballVx, this.ballVy);
      if (distCup < magnetRadius && distCup > 1 && curSpeed < 340) {
        const pull = (1 - distCup / magnetRadius) * (240 + this.save.upgrades.cup_magnet * 38);
        this.ballVx += (dxCup / distCup) * pull * subDt;
        this.ballVy += (dyCup / distCup) * pull * subDt;
      }

      // Integrate
      this.ballX += this.ballVx * subDt;
      this.ballY += this.ballVy * subDt;

      // Perimeter marble border bounce
      let bouncedWall = false;
      if (this.ballX < minX) {
        this.ballX = minX;
        this.ballVx = Math.abs(this.ballVx) * WALL_RESTITUTION;
        bouncedWall = true;
      } else if (this.ballX > maxX) {
        this.ballX = maxX;
        this.ballVx = -Math.abs(this.ballVx) * WALL_RESTITUTION;
        bouncedWall = true;
      }
      if (this.ballY < minY) {
        this.ballY = minY;
        this.ballVy = Math.abs(this.ballVy) * WALL_RESTITUTION;
        bouncedWall = true;
      } else if (this.ballY > maxY) {
        this.ballY = maxY;
        this.ballVy = -Math.abs(this.ballVy) * WALL_RESTITUTION;
        bouncedWall = true;
      }

      // Interior static + moving marble wall collision
      for (const wall of allWalls) {
        const hit = this.resolveCircleRect(wall, ballR);
        if (hit) bouncedWall = true;
      }

      if (bouncedWall) {
        const spd = Math.hypot(this.ballVx, this.ballVy);
        this.services.audio.playWallBounce(Math.min(1, spd / 520));
        this.spawnBurst(this.ballX, this.ballY, 0xfff8dc, 4, 65);
      }

      // Golden Bumper Gems
      for (const b of this.bumpers) {
        const dx = this.ballX - b.x;
        const dy = this.ballY - b.y;
        const dist = Math.hypot(dx, dy);
        const minDist = ballR + b.r;
        if (dist < minDist && dist > 0.001) {
          const nx = dx / dist;
          const ny = dy / dist;
          this.ballX = b.x + nx * (minDist + 1);
          this.ballY = b.y + ny * (minDist + 1);
          const vn = this.ballVx * nx + this.ballVy * ny;
          if (vn < 0) {
            this.ballVx -= 2 * vn * nx;
            this.ballVy -= 2 * vn * ny;
          }
          const boosted = Math.max(300, Math.min(820, Math.hypot(this.ballVx, this.ballVy) * 1.16));
          const ang = Math.atan2(this.ballVy, this.ballVx);
          this.ballVx = Math.cos(ang) * boosted;
          this.ballVy = Math.sin(ang) * boosted;
          b.flash = 1;
          this.runScore += 25;
          this.updateHudValues();
          this.services.audio.playBumperHit();
          this.spawnBurst(b.x + nx * b.r, b.y + ny * b.r, 0xffd54f, 9, 130);
          this.spawnPopup(b.x, b.y - b.r - 4, '+25', '#ffe57f');
        }
      }

      // Twin Solstice Warp Portals
      if (this.portalCooldown <= 0) {
        for (const p of this.portals) {
          const dA = Math.hypot(this.ballX - p.ax, this.ballY - p.ay);
          const dB = Math.hypot(this.ballX - p.bx, this.ballY - p.by);
          if (dA < p.r * 0.78) {
            this.ballX = p.bx;
            this.ballY = p.by;
            this.portalCooldown = 0.48;
            this.services.audio.playPortalWarp();
            this.spawnBurst(p.ax, p.ay, p.colorA, 10, 110);
            this.spawnBurst(p.bx, p.by, p.colorB, 12, 130);
            break;
          } else if (dB < p.r * 0.78) {
            this.ballX = p.ax;
            this.ballY = p.ay;
            this.portalCooldown = 0.48;
            this.services.audio.playPortalWarp();
            this.spawnBurst(p.bx, p.by, p.colorB, 10, 110);
            this.spawnBurst(p.ax, p.ay, p.colorA, 12, 130);
            break;
          }
        }
      }

      // Sun Coins pickup
      for (const c of this.coins) {
        if (c.collected) continue;
        if (Math.hypot(this.ballX - c.x, this.ballY - c.y) <= ballR + c.r + 3) {
          c.collected = true;
          const coinGain = Math.round(6 * this.getCoinMultiplier());
          this.holeCoinsEarned += coinGain;
          this.runCoins += coinGain;
          this.runScore += 50;
          this.services.bridge.updateSave((draft) => {
            draft.sunCoins += coinGain;
          });
          this.updateHudValues();
          this.services.audio.playCoin();
          this.spawnBurst(c.x, c.y, 0xffd740, 8, 95);
          this.spawnPopup(c.x, c.y - 10, `+${coinGain}`, '#ffe680');
        }
      }

      // Check Cup Drop!
      const cupDist = Math.hypot(this.ballX - this.cupX, this.ballY - this.cupY);
      const speedNow = Math.hypot(this.ballVx, this.ballVy);
      const maxSinkSpeed = 430 + this.save.upgrades.cup_magnet * 28;
      if (cupDist <= cupR * 0.88 && speedNow <= maxSinkSpeed) {
        this.beginSinkIntoCup();
        return;
      }

      // Friction (turf vs sand bunker)
      let inSand = false;
      for (const sand of this.sands) {
        if (
          this.ballX >= sand.x &&
          this.ballX <= sand.x + sand.w &&
          this.ballY >= sand.y &&
          this.ballY <= sand.y + sand.h
        ) {
          inSand = true;
          break;
        }
      }
      const dragRate = inSand ? this.getSandFriction() : TURF_FRICTION;
      const damp = Math.exp(-dragRate * subDt);
      this.ballVx *= damp;
      this.ballVy *= damp;
    }

    // Record smooth ribbon trail
    if (!this.save.settings.reducedMotion) {
      this.ballTrail.push({ x: this.ballX, y: this.ballY, alpha: 0.55 });
      if (this.ballTrail.length > 14) this.ballTrail.shift();
    }

    // Stop threshold check
    const finalSpeed = Math.hypot(this.ballVx, this.ballVy);
    if (finalSpeed < STOP_SPEED) {
      this.ballVx = 0;
      this.ballVy = 0;
      this.ballMoving = false;
      this.ballTrail = [];

      // Update keyboard aim toward cup for smooth next shot
      this.kbAngle = Math.atan2(this.cupY - this.ballY, this.cupX - this.ballX);

      if (this.strokes >= this.maxStrokes) {
        this.handleOutOfShots();
      }
    }
  }

  private resolveCircleRect(wall: ActiveWall, r: number): boolean {
    const closestX = Phaser.Math.Clamp(this.ballX, wall.x, wall.x + wall.w);
    const closestY = Phaser.Math.Clamp(this.ballY, wall.y, wall.y + wall.h);
    const dx = this.ballX - closestX;
    const dy = this.ballY - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= r * r) return false;

    let nx = 0;
    let ny = 0;
    let pen = 0;

    if (distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      ny = dy / dist;
      pen = r - dist;
    } else {
      // Ball center embedded inside moving wall: push out nearest edge
      const leftPen = Math.abs(this.ballX - wall.x);
      const rightPen = Math.abs(wall.x + wall.w - this.ballX);
      const topPen = Math.abs(this.ballY - wall.y);
      const botPen = Math.abs(wall.y + wall.h - this.ballY);
      const minP = Math.min(leftPen, rightPen, topPen, botPen);
      if (minP === leftPen) {
        nx = -1;
        pen = leftPen + r;
      } else if (minP === rightPen) {
        nx = 1;
        pen = rightPen + r;
      } else if (minP === topPen) {
        ny = -1;
        pen = topPen + r;
      } else {
        ny = 1;
        pen = botPen + r;
      }
    }

    this.ballX += nx * (pen + 0.5);
    this.ballY += ny * (pen + 0.5);

    const relVx = this.ballVx - (wall.vx ?? 0);
    const relVy = this.ballVy - (wall.vy ?? 0);
    const vn = relVx * nx + relVy * ny;
    if (vn < 0) {
      this.ballVx -= (1 + WALL_RESTITUTION) * vn * nx;
      this.ballVy -= (1 + WALL_RESTITUTION) * vn * ny;
    }
    return true;
  }

  private beginSinkIntoCup(): void {
    this.ballMoving = false;
    this.ballSinking = true;
    this.sinkTimer = 0;
    this.ballVx = 0;
    this.ballVy = 0;
    this.ballTrail = [];

    const isSpecial = this.strokes === 1 || this.strokes <= this.holeDef.par - 1;
    this.services.audio.playCupDrop(isSpecial);
    this.spawnBurst(this.cupX, this.cupY, 0xffe066, 20, 180);
    this.spawnBurst(this.cupX, this.cupY, 0x69f0ae, 14, 140);
  }

  private updateBallSinking(dt: number): void {
    this.sinkTimer += dt;
    const t = Math.min(1, this.sinkTimer / 0.36);
    this.ballX = Phaser.Math.Linear(this.ballX, this.cupX, Math.min(1, dt * 14));
    this.ballY = Phaser.Math.Linear(this.ballY, this.cupY, Math.min(1, dt * 14));
    if (t >= 1) {
      this.ballSinking = false;
      this.completeHole();
    }
  }

  private completeHole(): void {
    const diff = this.strokes - this.holeDef.par;
    let scoreBonus = 100;
    let badgeKey = 'cleared';
    if (this.strokes === 1) {
      scoreBonus = 500;
      badgeKey = 'ace';
    } else if (diff <= -2) {
      scoreBonus = 360;
      badgeKey = 'eagle';
    } else if (diff === -1) {
      scoreBonus = 240;
      badgeKey = 'birdie';
    } else if (diff === 0) {
      scoreBonus = 150;
      badgeKey = 'par_clear';
    }

    const coinReward = Math.round(
      (this.holeDef.coinReward + (this.strokes === 1 ? 35 : diff < 0 ? 15 : 0)) *
        this.getCoinMultiplier()
    );

    this.runScore += scoreBonus;
    this.runCoins += coinReward;
    this.holeCoinsEarned += coinReward;
    this.holesClearedInSession += 1;

    this.services.bridge.updateSave((draft) => {
      draft.sunCoins += coinReward;
      draft.runsCompleted += 1;
      if (this.strokes === 1) draft.holesInOne += 1;
      if (this.runScore > draft.bestScore) draft.bestScore = this.runScore;
      if (!this.isEndlessMode) {
        if (this.currentHole >= 18) {
          draft.highestHole = 18;
          draft.endlessUnlocked = true;
          draft.prestigeLevel += 1;
        } else if (this.currentHole + 1 > draft.highestHole) {
          draft.highestHole = this.currentHole + 1;
        }
      }
    });

    void this.services.bridge.saveProgress();
    void this.services.bridge.submitScore(this.runScore);
    this.services.bridge.logCoreEvent('stage_clear', {
      stage: this.currentHole,
      strokes: this.strokes,
      par: this.holeDef.par,
      score: this.runScore,
    });
    if (!this.isEndlessMode && this.currentHole === 18) {
      this.services.bridge.logCoreEvent('prestige', { prestige: this.save.prestigeLevel });
    }

    this.updateHudValues();
    this.showHoleClearModal(badgeKey, scoreBonus, coinReward);
  }

  private handleOutOfShots(): void {
    this.services.audio.playOutOfShots();
    void this.services.bridge.saveProgress();
    this.services.bridge.logCoreEvent('stage_failed', {
      stage: this.currentHole,
      strokes: this.strokes,
    });
    this.showOutOfShotsModal();
  }

  // ==================== RENDERING ====================

  private drawSkyBackdrop(): void {
    const g = this.skyGfx;
    const { w, h } = this.layout;
    const hc = this.save.settings.highContrast;
    g.clear();

    // Vertical sunlit Mediterranean sky gradient bands
    const bands = hc
      ? [0x092442, 0x0d3660, 0x134b80, 0x1c65a3]
      : [0x11589c, 0x1e7bc4, 0x3ba7e8, 0x73ccf8];
    const stepH = Math.ceil(h / bands.length);
    for (let i = 0; i < bands.length; i++) {
      g.fillStyle(bands[i], 1);
      g.fillRect(0, i * stepH, w, stepH + 2);
    }

    // Warm sunlit halo top-right
    g.fillStyle(0xfff4c2, hc ? 0.14 : 0.24);
    g.fillCircle(w * 0.86, h * 0.16, Math.min(w, h) * 0.18);
    g.fillStyle(0xfffbe0, hc ? 0.28 : 0.55);
    g.fillCircle(w * 0.86, h * 0.16, Math.min(w, h) * 0.065);

    // Drifting Mediterranean clouds
    for (const c of this.clouds) {
      const cx = c.x * w;
      const cy = c.y * h;
      g.fillStyle(0xffffff, hc ? c.alpha * 0.45 : c.alpha);
      g.fillEllipse(cx, cy, c.rx * 2, c.ry * 2);
      g.fillEllipse(cx + c.rx * 0.48, cy - c.ry * 0.28, c.rx * 1.15, c.ry * 1.35);
      g.fillEllipse(cx - c.rx * 0.44, cy + c.ry * 0.12, c.rx * 0.95, c.ry * 1.1);
    }
  }

  private drawStaticCourse(): void {
    const g = this.courseStaticGfx;
    const { courseX, courseY, courseW, courseH } = this.layout;
    const hc = this.save.settings.highContrast;
    g.clear();

    const rim = 10;

    // Floating sky-island cliff underside shadow & stone ledge
    g.fillStyle(0x0a2c4f, 0.34);
    g.fillRoundedRect(courseX - rim + 6, courseY - rim + 24, courseW + rim * 2, courseH + rim * 2, 18);

    g.fillStyle(0xa86c44, 1);
    g.fillRoundedRect(courseX - rim + 2, courseY - rim + 14, courseW + rim * 2 - 4, courseH + rim * 2, 16);

    // Ivory marble perimeter curb
    g.fillStyle(hc ? 0xffffff : 0xf4ede0, 1);
    g.fillRoundedRect(courseX - rim, courseY - rim, courseW + rim * 2, courseH + rim * 2, 14);
    g.lineStyle(2, 0xd4c8b0, 1);
    g.strokeRoundedRect(courseX - rim, courseY - rim, courseW + rim * 2, courseH + rim * 2, 14);

    // Mowed emerald fairway turf with alternating stripes
    const baseTurf = hc ? 0x105b36 : 0x26955a;
    const altTurf = hc ? 0x167044 : 0x2fa868;
    g.fillStyle(baseTurf, 1);
    g.fillRoundedRect(courseX, courseY, courseW, courseH, 6);

    const stripeCount = 10;
    const stripeH = courseH / stripeCount;
    g.fillStyle(altTurf, 1);
    for (let i = 0; i < stripeCount; i += 2) {
      g.fillRect(courseX + 2, courseY + i * stripeH, courseW - 4, stripeH);
    }

    // Subtle inner rim shadow on fairway
    g.lineStyle(3, 0x134e2f, 0.45);
    g.strokeRoundedRect(courseX + 1, courseY + 1, courseW - 2, courseH - 2, 6);

    // Sand bunkers
    for (const s of this.sands) {
      g.fillStyle(0xcfa655, 0.9);
      g.fillRoundedRect(s.x - 2, s.y - 2, s.w + 4, s.h + 4, 14);
      g.fillStyle(hc ? 0xf6de97 : 0xeed48c, 1);
      g.fillRoundedRect(s.x, s.y, s.w, s.h, 12);
      // Warm sand grain dots
      g.fillStyle(0xc59a47, 0.48);
      for (let gx = s.x + 10; gx < s.x + s.w - 8; gx += 16) {
        for (let gy = s.y + 10; gy < s.y + s.h - 8; gy += 16) {
          g.fillCircle(gx + ((gy % 3) * 3), gy, 1.5);
        }
      }
    }

    // Tee pad mark
    const teeX = courseX + this.holeDef.tee.x * courseW;
    const teeY = courseY + this.holeDef.tee.y * courseH;
    g.fillStyle(0x1b6d43, 0.72);
    g.fillRoundedRect(teeX - 18, teeY - 10, 36, 20, 6);
    g.fillStyle(0xfff5d6, 0.9);
    g.fillCircle(teeX - 11, teeY, 2.5);
    g.fillCircle(teeX + 11, teeY, 2.5);

    // Static ivory marble obstacle walls
    for (const w of this.staticWalls) {
      this.drawMarbleWall(g, w.x, w.y, w.w, w.h, false);
    }

    // Brass tracks for moving marble gates
    for (const mw of this.movingWalls) {
      if (mw.trackX1 !== undefined && mw.trackY1 !== undefined && mw.trackX2 !== undefined && mw.trackY2 !== undefined) {
        g.lineStyle(4, 0x165336, 0.55);
        g.lineBetween(mw.trackX1, mw.trackY1, mw.trackX2, mw.trackY2);
        g.lineStyle(2, 0xf2c96b, 0.85);
        g.lineBetween(mw.trackX1, mw.trackY1, mw.trackX2, mw.trackY2);
        g.fillStyle(0xf2c96b, 1);
        g.fillCircle(mw.trackX1, mw.trackY1, 4);
        g.fillCircle(mw.trackX2, mw.trackY2, 4);
      }
    }
  }

  private drawMarbleWall(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    isMoving: boolean
  ): void {
    // Drop shadow
    g.fillStyle(0x0d3b22, 0.34);
    g.fillRoundedRect(x + 3, y + 5, w, h, 6);
    // Main marble slab
    g.fillStyle(isMoving ? 0xffe4b3 : 0xf6efe1, 1);
    g.fillRoundedRect(x, y, w, h, 6);
    // Top specular highlight
    g.fillStyle(0xffffff, 0.72);
    g.fillRoundedRect(x + 2, y + 2, Math.max(4, w - 4), Math.max(3, Math.min(6, h * 0.32)), 3);
    // Border accent
    g.lineStyle(2, isMoving ? 0xd9822b : 0xcbc0a8, 1);
    g.strokeRoundedRect(x, y, w, h, 6);
  }

  private renderDynamicWorld(_dt: number): void {
    const g = this.dynamicGfx;
    const { ballR, cupR } = this.layout;
    g.clear();

    // 1. Azure Wind Stream Zones with animated chevrons
    for (const wz of this.winds) {
      g.fillStyle(0x38bdf8, 0.19);
      g.fillRoundedRect(wz.x, wz.y, wz.w, wz.h, 10);
      g.lineStyle(1.5, 0xbae6fd, 0.65);
      g.strokeRoundedRect(wz.x, wz.y, wz.w, wz.h, 10);

      const angle = Math.atan2(wz.fy, wz.fx);
      const cols = Math.max(2, Math.floor(wz.w / 46));
      const rows = Math.max(1, Math.floor(wz.h / 40));
      const flowShift = this.save.settings.reducedMotion ? 0 : (this.elapsed * 38) % 24;

      g.lineStyle(2.5, 0xe0f2fe, 0.85);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const baseX = wz.x + ((c + 0.5) / cols) * wz.w;
          const baseY = wz.y + ((r + 0.5) / rows) * wz.h;
          const ox = baseX + Math.cos(angle) * (flowShift - 12);
          const oy = baseY + Math.sin(angle) * (flowShift - 12);
          const sz = 6;
          const x1 = ox - Math.cos(angle - 0.65) * sz;
          const y1 = oy - Math.sin(angle - 0.65) * sz;
          const x2 = ox - Math.cos(angle + 0.65) * sz;
          const y2 = oy - Math.sin(angle + 0.65) * sz;
          g.lineBetween(x1, y1, ox, oy);
          g.lineBetween(x2, y2, ox, oy);
        }
      }
    }

    // 2. Twin Solstice Warp Portals
    for (const p of this.portals) {
      this.drawPortalVortex(g, p.ax, p.ay, p.r, p.colorA);
      this.drawPortalVortex(g, p.bx, p.by, p.r, p.colorB);
    }

    // 3. Moving Marble Gates
    for (const mw of this.movingWalls) {
      this.drawMarbleWall(g, mw.x, mw.y, mw.w, mw.h, true);
    }

    // 4. Golden Bumper Gems
    for (const b of this.bumpers) {
      const scale = 1 + b.flash * 0.22;
      const rr = b.r * scale;
      g.fillStyle(0x0c3d22, 0.34);
      g.fillCircle(b.x + 2, b.y + 4, rr);
      g.fillStyle(b.flash > 0.2 ? 0xfff3a8 : 0xff9f1c, 1);
      g.fillCircle(b.x, b.y, rr);
      g.fillStyle(0xffe066, 1);
      g.fillCircle(b.x, b.y - rr * 0.14, rr * 0.62);
      g.lineStyle(2.5, 0xfff9db, 0.95);
      g.strokeCircle(b.x, b.y, rr);
    }

    // 5. Sun Coins
    for (const c of this.coins) {
      if (c.collected) continue;
      const bob = this.save.settings.reducedMotion ? 0 : Math.sin(this.elapsed * 3.6 + c.phase) * 2;
      g.fillStyle(0x0b3a22, 0.28);
      g.fillEllipse(c.x, c.y + c.r * 0.72, c.r * 1.5, c.r * 0.75);
      g.fillStyle(0xf59e0b, 1);
      g.fillCircle(c.x, c.y + bob, c.r);
      g.fillStyle(0xffe066, 1);
      g.fillCircle(c.x, c.y + bob - 1, c.r * 0.7);
      g.lineStyle(2, 0xfff9d6, 0.95);
      g.strokeCircle(c.x, c.y + bob, c.r);
    }

    // 6. The Cup & Magnetic Aura
    const magR = cupR * (1.55 + this.save.upgrades.cup_magnet * 0.1);
    const pulse = this.save.settings.reducedMotion ? 0.45 : 0.32 + Math.sin(this.elapsed * 3.2) * 0.16;
    g.lineStyle(2, 0xffe478, pulse);
    g.strokeCircle(this.cupX, this.cupY, magR);

    g.fillStyle(0x0a2719, 1);
    g.fillCircle(this.cupX, this.cupY, cupR);
    g.lineStyle(2.5, 0xe8fff3, 0.85);
    g.strokeCircle(this.cupX, this.cupY, cupR);

    // 7. Ball Motion Ribbon Trail
    for (let i = 0; i < this.ballTrail.length; i++) {
      const pt = this.ballTrail[i];
      const frac = (i + 1) / this.ballTrail.length;
      g.fillStyle(0xffffff, frac * 0.35);
      g.fillCircle(pt.x, pt.y, ballR * frac * 0.78);
    }

    // 8. Aiming Trajectory Preview (Slingshot or Keyboard)
    if (this.mode === 'playing' && !this.ballMoving && !this.ballSinking) {
      let aimAngle = 0;
      let aimPower = 0;
      let showAim = false;

      if (this.isDragging) {
        const dx = this.dragStartX - this.dragCurX;
        const dy = this.dragStartY - this.dragCurY;
        const dist = Math.hypot(dx, dy);
        if (dist >= MIN_DRAG_PX) {
          aimAngle = Math.atan2(dy, dx);
          aimPower = Math.min(1, (dist - MIN_DRAG_PX) / (MAX_DRAG_PX - MIN_DRAG_PX));
          showAim = true;
        }
      } else if (this.kbAimActive) {
        aimAngle = this.kbAngle;
        aimPower = this.kbPower;
        showAim = true;
      }

      if (showAim) {
        this.drawAimPreview(g, aimAngle, Math.max(0.14, aimPower));
      } else {
        // Gentle ready pulse ring around resting ball
        const readyR = ballR + 5 + (this.save.settings.reducedMotion ? 1 : Math.sin(this.elapsed * 4.2) * 2.5);
        g.lineStyle(2, 0xfffef0, 0.68);
        g.strokeCircle(this.ballX, this.ballY, readyR);
      }
    }

    // 9. Golf Ball
    const sinkScale = this.ballSinking ? Math.max(0.25, 1 - this.sinkTimer / 0.36) : 1;
    const drawR = ballR * sinkScale;
    if (!this.ballSinking) {
      g.fillStyle(0x0b3821, 0.42);
      g.fillEllipse(this.ballX + 2, this.ballY + ballR * 0.72, drawR * 1.9, drawR * 1.15);
    }
    g.fillStyle(0xffffff, 1);
    g.fillCircle(this.ballX, this.ballY, drawR);
    g.fillStyle(0xdce8f4, 0.9);
    g.fillCircle(this.ballX + drawR * 0.25, this.ballY + drawR * 0.22, drawR * 0.32);
    g.lineStyle(1.5, 0xc3d5e6, 1);
    g.strokeCircle(this.ballX, this.ballY, drawR);

    // 10. Coral Flagstick (lifts gracefully when ball approaches cup)
    const distToCup = Math.hypot(this.ballX - this.cupX, this.ballY - this.cupY);
    const flagAlpha = distToCup < cupR * 3.2 ? 0.32 : 0.96;
    const flagLift = distToCup < cupR * 3.2 ? 12 : 0;
    const stickH = 38;
    const fx = this.cupX;
    const fy = this.cupY - flagLift;
    const wave = this.save.settings.reducedMotion ? 0 : Math.sin(this.elapsed * 5.2) * 3.5;

    g.lineStyle(3, 0xfffef8, flagAlpha);
    g.lineBetween(fx, fy, fx, fy - stickH);
    g.fillStyle(0xffd447, flagAlpha);
    g.fillCircle(fx, fy - stickH - 2, 3.2);
    g.fillStyle(0xff5a47, flagAlpha);
    g.fillTriangle(
      fx + 1,
      fy - stickH,
      fx + 26,
      fy - stickH + 8 + wave,
      fx + 1,
      fy - stickH + 17
    );

    // 11. Particles layer
    this.renderParticles();
  }

  private drawPortalVortex(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    r: number,
    color: number
  ): void {
    g.fillStyle(color, 0.28);
    g.fillCircle(x, y, r);
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(x, y, r * 0.34);
    const spin = this.save.settings.reducedMotion ? 0 : this.elapsed * 3.2;
    g.lineStyle(3, color, 0.95);
    g.beginPath();
    g.arc(x, y, r * 0.78, spin, spin + Math.PI * 1.45, false);
    g.strokePath();
    g.lineStyle(2, 0xffffff, 0.85);
    g.beginPath();
    g.arc(x, y, r * 0.56, -spin * 1.3, -spin * 1.3 + Math.PI * 1.2, false);
    g.strokePath();
  }

  private drawAimPreview(g: Phaser.GameObjects.Graphics, angle: number, power01: number): void {
    const { courseX, courseY, courseW, courseH, ballR } = this.layout;
    // Color shifts smoothly emerald -> gold -> coral with power
    const ringColor = power01 < 0.45 ? 0x5ef29d : power01 < 0.78 ? 0xffd54f : 0xff6b57;

    // Power ring + pull-back arrow behind ball
    const ringR = ballR + 10 + power01 * 18;
    g.lineStyle(3, ringColor, 0.9);
    g.strokeCircle(this.ballX, this.ballY, ringR);
    g.lineStyle(4, ringColor, 0.85);
    g.lineBetween(
      this.ballX,
      this.ballY,
      this.ballX - Math.cos(angle) * (14 + power01 * 34),
      this.ballY - Math.sin(angle) * (14 + power01 * 34)
    );

    // Raycast dotted preview with wall-bounce reflection (length scales with aim_sight)
    const sightLvl = this.save.upgrades.aim_sight;
    const totalLen = (95 + power01 * 170) * (1 + sightLvl * 0.15);
    const maxBounces = sightLvl >= 4 ? 2 : 1;
    const step = 7;
    const minX = courseX + ballR;
    const maxX = courseX + courseW - ballR;
    const minY = courseY + ballR;
    const maxY = courseY + courseH - ballR;
    const allWalls = [...this.staticWalls, ...this.movingWalls];

    let px = this.ballX;
    let py = this.ballY;
    let dx = Math.cos(angle);
    let dy = Math.sin(angle);
    let bounces = 0;
    let traveled = 0;
    let dotIdx = 0;

    while (traveled < totalLen) {
      px += dx * step;
      py += dy * step;
      traveled += step;

      let hit = false;
      if (px < minX) {
        px = minX;
        dx = Math.abs(dx);
        hit = true;
      } else if (px > maxX) {
        px = maxX;
        dx = -Math.abs(dx);
        hit = true;
      }
      if (py < minY) {
        py = minY;
        dy = Math.abs(dy);
        hit = true;
      } else if (py > maxY) {
        py = maxY;
        dy = -Math.abs(dy);
        hit = true;
      }

      if (!hit) {
        for (const w of allWalls) {
          if (px >= w.x - ballR && px <= w.x + w.w + ballR && py >= w.y - ballR && py <= w.y + w.h + ballR) {
            const cx = Phaser.Math.Clamp(px, w.x, w.x + w.w);
            const cy = Phaser.Math.Clamp(py, w.y, w.y + w.h);
            const ox = px - cx;
            const oy = py - cy;
            if (Math.abs(ox) > Math.abs(oy)) dx = -dx;
            else dy = -dy;
            hit = true;
            break;
          }
        }
      }

      if (hit) {
        bounces += 1;
        g.fillStyle(ringColor, 0.9);
        g.fillCircle(px, py, 4);
        if (bounces > maxBounces) break;
      }

      dotIdx += 1;
      if (dotIdx % 2 === 0) {
        const frac = 1 - traveled / totalLen;
        g.fillStyle(0xfffef4, 0.28 + frac * 0.68);
        g.fillCircle(px, py, Math.max(2, 4.2 * frac));
      }
    }
  }

  // ==================== PARTICLES & POPUPS ====================

  private spawnBurst(x: number, y: number, color: number, count: number, speed: number): void {
    if (this.save.settings.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = speed * (0.45 + Math.random() * 0.7);
      const maxLife = 0.28 + Math.random() * 0.26;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.5 + Math.random() * 3,
        color,
        alpha: 1,
        life: maxLife,
        maxLife,
      });
    }
  }

  private spawnPopup(x: number, y: number, text: string, color: string): void {
    const obj = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color,
        stroke: '#0b2b4a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(140);
    this.popups.push({ x, y, vy: -42, life: 0.75, maxLife: 0.75, obj });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.alpha = p.life / p.maxLife;
    }
  }

  private renderParticles(): void {
    const g = this.fxGfx;
    g.clear();
    for (const p of this.particles) {
      g.fillStyle(p.color, p.alpha);
      g.fillCircle(p.x, p.y, p.size * p.alpha);
    }
  }

  private updatePopups(dt: number): void {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.obj.destroy();
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.obj.setPosition(pop.x, pop.y);
      pop.obj.setAlpha(Math.min(1, (pop.life / pop.maxLife) * 1.4));
    }
  }

  // ==================== HUD & PAUSE SCRIM ====================

  private rebuildHud(): void {
    this.hudContainer.removeAll(true);
    const { w, h, topHudH, bottomHintH } = this.layout;
    const compact = w < 440;

    // Top bar
    const bar = this.add.graphics();
    bar.fillStyle(0x0b355e, 0.9);
    bar.fillRect(0, 0, w, topHudH);
    bar.lineStyle(2, 0x56b9f5, 0.55);
    bar.lineBetween(0, topHudH, w, topHudH);
    this.hudContainer.add(bar);

    const ym = topHudH * 0.5;
    const rightBtnsW = 86;
    const availW = Math.max(210, w - rightBtnsW - 14);
    const pillGap = compact ? 5 : 10;
    const pillW = Math.min(126, Math.floor((availW - pillGap * 3) / 4));
    const startX = compact ? 8 : Math.max(12, Math.round((w - rightBtnsW - (pillW * 4 + pillGap * 3)) * 0.5));

    const makePill = (idx: number, label: string, accent: string): Phaser.GameObjects.Text => {
      const px = startX + idx * (pillW + pillGap);
      const pg = this.add.graphics();
      pg.fillStyle(0x124c82, 0.92);
      pg.fillRoundedRect(px, 7, pillW, 40, 10);
      pg.lineStyle(1.5, 0x7ad0ff, 0.5);
      pg.strokeRoundedRect(px, 7, pillW, 40, 10);
      const lbl = this.add
        .text(px + pillW * 0.5, 15, label, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: compact ? '9px' : '10px',
          fontStyle: 'bold',
          color: '#b8e3ff',
        })
        .setOrigin(0.5);
      const val = this.add
        .text(px + pillW * 0.5, 33, '-', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: compact ? '12px' : '14px',
          fontStyle: 'bold',
          color: accent,
        })
        .setOrigin(0.5);
      this.hudContainer.add([pg, lbl, val]);
      return val;
    };

    this.holeValTxt = makePill(0, this.t('hole_short'), '#ffffff');
    this.shotsValTxt = makePill(1, this.t('shots_short'), '#ffe066');
    this.coinsValTxt = makePill(2, this.t('coins'), '#ffd166');
    this.scoreValTxt = makePill(3, this.t('score'), '#7ef9b4');

    // Reset button
    const resetX = w - 62;
    const resetBg = this.add.graphics();
    resetBg.fillStyle(0x195d99, 1);
    resetBg.fillRoundedRect(resetX - 16, ym - 15, 32, 30, 8);
    resetBg.lineStyle(1.5, 0x8ad8ff, 0.85);
    resetBg.strokeRoundedRect(resetX - 16, ym - 15, 32, 30, 8);
    const resetTxt = this.add
      .text(resetX, ym, '↺', { fontFamily: 'system-ui, sans-serif', fontSize: '18px', color: '#fff4c2' })
      .setOrigin(0.5);
    const resetHit = this.add
      .zone(resetX, ym, 36, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.mode === 'playing' && !this.pausedByHost) {
          this.services.audio.playClick();
          this.resetCurrentHole();
        }
      });

    // Menu button
    const menuX = w - 24;
    const menuBg = this.add.graphics();
    menuBg.fillStyle(0x195d99, 1);
    menuBg.fillRoundedRect(menuX - 16, ym - 15, 32, 30, 8);
    menuBg.lineStyle(1.5, 0xffe066, 0.9);
    menuBg.strokeRoundedRect(menuX - 16, ym - 15, 32, 30, 8);
    const menuTxt = this.add
      .text(menuX, ym, '☰', { fontFamily: 'system-ui, sans-serif', fontSize: '16px', color: '#ffe066' })
      .setOrigin(0.5);
    const menuHit = this.add
      .zone(menuX, ym, 36, 36)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        if (this.mode === 'playing' && !this.pausedByHost) {
          this.services.audio.playClick();
          this.enterTitleMode();
        }
      });

    // Bottom hint pill cleanly below the floating island slab
    const hintY = h - bottomHintH * 0.5;
    const hintW = Math.min(w - 24, 420);
    this.hintBg = this.add.graphics();
    this.hintBg.fillStyle(0x0a3056, 0.88);
    this.hintBg.fillRoundedRect(w * 0.5 - hintW * 0.5, hintY - 13, hintW, 26, 13);
    this.hintBg.lineStyle(1.5, 0xffe066, 0.72);
    this.hintBg.strokeRoundedRect(w * 0.5 - hintW * 0.5, hintY - 13, hintW, 26, 13);
    this.hintTxt = this.add
      .text(w * 0.5, hintY, this.t('hint_putt'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: compact ? '10px' : '12px',
        fontStyle: 'bold',
        color: '#fff6cc',
      })
      .setOrigin(0.5);

    this.hudContainer.add([resetBg, resetTxt, resetHit, menuBg, menuTxt, menuHit, this.hintBg, this.hintTxt]);
    this.updateHudValues();
    if (this.hasPuttedOnce || this.mode !== 'playing') {
      this.hideAimHint();
    }
  }

  private hideAimHint(): void {
    this.hintBg?.setVisible(false);
    this.hintTxt?.setVisible(false);
  }

  private showAimHint(): void {
    if (!this.hasPuttedOnce && this.mode === 'playing') {
      this.hintBg?.setVisible(true);
      this.hintTxt?.setVisible(true);
    }
  }

  private updateHudValues(): void {
    if (!this.holeValTxt || !this.holeDef) return;
    const label = this.isEndlessMode
      ? `P${this.currentHole} • ${this.t('par_short')} ${this.holeDef.par}`
      : `${this.currentHole}/18 • P${this.holeDef.par}`;
    this.holeValTxt.setText(label);
    this.shotsValTxt.setText(`${this.strokes}/${this.maxStrokes}`);
    this.coinsValTxt.setText(`${this.save.sunCoins}`);
    this.scoreValTxt.setText(`${this.runScore}`);
  }

  private rebuildPauseScrim(): void {
    this.pauseScrim.removeAll(true);
    const { w, h } = this.layout;
    const bg = this.add.graphics();
    bg.fillStyle(0x061b33, 0.84);
    bg.fillRect(0, 0, w, h);
    const title = this.add
      .text(w * 0.5, h * 0.46, this.t('paused'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#fff6cc',
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(w * 0.5, h * 0.53, this.t('paused_sub'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        color: '#c4e6ff',
      })
      .setOrigin(0.5);
    this.pauseScrim.add([bg, title, sub]);
  }

  // ==================== MODALS & NAVIGATION ====================

  private clearModal(): void {
    this.modalContainer.removeAll(true);
  }

  private refreshActiveModal(): void {
    if (this.mode === 'title') this.enterTitleMode();
    else if (this.mode === 'clubhouse') this.openClubhouseModal();
    else if (this.mode === 'settings') this.openSettingsModal();
    else if (this.mode === 'out_of_shots') this.showOutOfShotsModal();
  }

  private createModalCard(cardW: number, cardH: number): { cx: number; cy: number; top: number } {
    const { w, h } = this.layout;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scrim = this.add.graphics();
    scrim.fillStyle(0x06203b, 0.64);
    scrim.fillRect(0, 0, w, h);
    const blocker = this.add.zone(cx, cy, w, h).setInteractive();

    const card = this.add.graphics();
    card.fillStyle(0x0a2e52, 0.96);
    card.fillRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 18);
    card.lineStyle(2.5, 0xffe066, 0.9);
    card.strokeRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 18);

    this.modalContainer.add([scrim, blocker, card]);
    return { cx, cy, top: cy - cardH * 0.5 };
  }

  private addButton(
    x: number,
    y: number,
    bw: number,
    bh: number,
    label: string,
    fillColor: number,
    strokeColor: number,
    textColor: string,
    onClick: () => void,
    fontSize = 15
  ): void {
    const bg = this.add.graphics();
    bg.fillStyle(fillColor, 1);
    bg.fillRoundedRect(x - bw * 0.5, y - bh * 0.5, bw, bh, 12);
    bg.lineStyle(2, strokeColor, 0.95);
    bg.strokeRoundedRect(x - bw * 0.5, y - bh * 0.5, bw, bh, 12);

    const txt = this.add
      .text(x, y, label, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color: textColor,
      })
      .setOrigin(0.5);

    const hit = this.add
      .zone(x, y, bw, bh)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => {
        this.services.audio.unlock();
        this.services.audio.playClick();
        onClick();
      });

    this.modalContainer.add([bg, txt, hit]);
  }

  private enterTitleMode(): void {
    this.mode = 'title';
    this.isDragging = false;
    this.hideAimHint();
    this.clearModal();
    this.services.bridge.setTelemetryState('mode', this.mode);

    const { w, h } = this.layout;
    const cardW = Math.min(w - 30, 396);
    const canClaimDaily = this.save.lastClaimDay !== getUtcDayKey();
    const cardH = Math.min(h - 32, canClaimDaily ? 426 : 374);
    const { cx, top } = this.createModalCard(cardW, cardH);

    // Emblem flag + title
    const title = this.add
      .text(cx, top + 36, this.t('title'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: w < 380 ? '24px' : '28px',
        fontStyle: 'bold',
        color: '#fff9db',
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    const sub = this.add
      .text(cx, top + 64, this.t('subtitle'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#7cd4fb',
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    const stats = this.add
      .text(
        cx,
        top + 96,
        `${this.t('hole_short')} ${this.save.highestHole}/18   •   ${this.t('best')}: ${this.save.bestScore}   •   ${this.t('coins')}: ${this.save.sunCoins}`,
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#d9f2ff',
        }
      )
      .setOrigin(0.5);

    this.modalContainer.add([title, sub, stats]);

    const btnW = cardW - 44;
    let curY = top + 146;

    this.addButton(
      cx,
      curY,
      btnW,
      50,
      `${this.t('play')}  (${this.t('hole_short')} ${this.save.highestHole})`,
      0x27a362,
      0x9bf5c2,
      '#ffffff',
      () => this.startCourse(false),
      17
    );
    curY += 62;

    if (this.save.endlessUnlocked) {
      this.addButton(
        cx,
        curY,
        btnW,
        42,
        `${this.t('endless')} ★${this.save.prestigeLevel}`,
        0x1d6fb8,
        0x86d5ff,
        '#ffffff',
        () => this.startCourse(true),
        14
      );
      curY += 54;
    }

    const halfW = Math.floor((btnW - 12) * 0.5);
    this.addButton(
      cx - halfW * 0.5 - 6,
      curY,
      halfW,
      44,
      this.t('clubhouse'),
      0x14528a,
      0xffd54f,
      '#fff4c2',
      () => this.openClubhouseModal(),
      14
    );
    this.addButton(
      cx + halfW * 0.5 + 6,
      curY,
      halfW,
      44,
      this.t('settings'),
      0x14528a,
      0x8ad8ff,
      '#e2f4ff',
      () => this.openSettingsModal(),
      14
    );
    curY += 60;

    if (canClaimDaily) {
      const nextStreak = (this.save.dailyStreak % 7) + 1;
      const dailyCoins = getDailyCoins(nextStreak);
      this.addButton(
        cx,
        curY,
        btnW,
        46,
        `${this.t('daily_chest')} (${this.t('day_prefix')} ${nextStreak}) +${dailyCoins}`,
        0xd97706,
        0xffe680,
        '#fffef5',
        () => {
          this.services.bridge.updateSave((draft) => {
            draft.dailyStreak = nextStreak;
            draft.lastClaimDay = getUtcDayKey();
            draft.sunCoins += dailyCoins;
          });
          void this.services.bridge.saveProgress();
          this.services.audio.playReward();
          this.services.bridge.logCoreEvent('daily_claim', { streak: nextStreak, coins: dailyCoins });
          this.updateHudValues();
          this.enterTitleMode();
        },
        13
      );
    }
  }

  private startCourse(endless: boolean): void {
    this.isEndlessMode = endless;
    this.runScore = 0;
    this.runCoins = 0;
    this.mode = 'playing';
    this.clearModal();
    this.services.bridge.setTelemetryState('mode', this.mode);
    const startHole = endless ? 1 : Math.max(1, Math.min(18, this.save.highestHole));
    this.loadHole(startHole, false);
    this.showAimHint();
  }

  private resetCurrentHole(): void {
    this.mode = 'playing';
    this.clearModal();
    this.loadHole(this.currentHole, false);
    this.showAimHint();
  }

  private showHoleClearModal(badgeKey: string, scoreBonus: number, coinReward: number): void {
    this.mode = 'hole_clear';
    this.isDragging = false;
    this.hideAimHint();
    this.clearModal();
    this.services.bridge.setTelemetryState('mode', this.mode);

    const { w, h } = this.layout;
    const canDouble = this.services.bridge.isRewardedSupported && !this.doubledHoleReward;
    const cardW = Math.min(w - 30, 384);
    const cardH = Math.min(h - 32, canDouble ? 330 : 272);
    const { cx, top } = this.createModalCard(cardW, cardH);

    const badge = this.add
      .text(cx, top + 40, this.t(badgeKey), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);

    const summary = this.add
      .text(
        cx,
        top + 86,
        `${this.t('hole_short')} ${this.currentHole}  •  ${this.t('shots_short')}: ${this.strokes} / ${this.t('par_short')} ${this.holeDef.par}`,
        {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#e0f4ff',
        }
      )
      .setOrigin(0.5);

    const gains = this.add
      .text(cx, top + 120, `+${scoreBonus} ${this.t('score')}    •    +${coinReward} ${this.t('coins')}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#7ef9b4',
      })
      .setOrigin(0.5);

    this.modalContainer.add([badge, summary, gains]);

    const btnW = cardW - 44;
    let curY = top + 178;

    this.addButton(
      cx,
      curY,
      btnW,
      48,
      this.t('next_hole'),
      0x27a362,
      0x9bf5c2,
      '#ffffff',
      () => this.advanceToNextHole(),
      16
    );
    curY += 60;

    if (canDouble) {
      this.addButton(
        cx,
        curY,
        btnW,
        44,
        `${this.t('reward_2x')} (+${coinReward})`,
        0xd97706,
        0xffe680,
        '#ffffff',
        () => {
          void this.services.bridge
            .requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.purse2x)
            .then((earned) => {
              if (!earned || this.doubledHoleReward) return;
              this.doubledHoleReward = true;
              this.services.bridge.updateSave((draft) => {
                draft.sunCoins += coinReward;
              });
              void this.services.bridge.saveProgress();
              this.services.audio.playReward();
              this.updateHudValues();
              this.showHoleClearModal(badgeKey, scoreBonus, coinReward * 2);
            });
        },
        14
      );
    }
  }

  private advanceToNextHole(): void {
    const nextHole = this.isEndlessMode
      ? this.currentHole + 1
      : this.currentHole >= 18
        ? 1
        : this.currentHole + 1;

    const shouldTryInterstitial =
      this.holesClearedInSession >= 2 &&
      (!MONETIZATION_CONFIG.skipFirstRunInterstitial || this.save.runsCompleted >= 2);

    const proceed = (): void => {
      this.mode = 'playing';
      this.clearModal();
      this.services.bridge.setTelemetryState('mode', this.mode);
      this.loadHole(nextHole, false);
      this.showAimHint();
    };

    if (shouldTryInterstitial) {
      void this.services.bridge
        .requestInterstitialAtTransition(false, 'hole_transition')
        .finally(proceed);
    } else {
      proceed();
    }
  }

  private showOutOfShotsModal(): void {
    this.mode = 'out_of_shots';
    this.isDragging = false;
    this.hideAimHint();
    this.clearModal();
    this.services.bridge.setTelemetryState('mode', this.mode);

    const { w, h } = this.layout;
    const canMulligan = this.services.bridge.isRewardedSupported && !this.usedMulliganThisHole;
    const cardW = Math.min(w - 30, 376);
    const cardH = Math.min(h - 32, canMulligan ? 290 : 230);
    const { cx, top } = this.createModalCard(cardW, cardH);

    const title = this.add
      .text(cx, top + 42, this.t('out_of_shots'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ff9078',
      })
      .setOrigin(0.5);

    const info = this.add
      .text(cx, top + 82, `${this.t('hole_short')} ${this.currentHole}  •  ${this.t('shots_short')}: ${this.strokes}/${this.maxStrokes}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '14px',
        color: '#d9f2ff',
      })
      .setOrigin(0.5);

    this.modalContainer.add([title, info]);

    const btnW = cardW - 44;
    let curY = top + 142;

    if (canMulligan) {
      this.addButton(
        cx,
        curY,
        btnW,
        46,
        this.t('reward_mulligan'),
        0xd97706,
        0xffe680,
        '#ffffff',
        () => {
          void this.services.bridge
            .requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.mulliganUndo)
            .then((earned) => {
              if (!earned) return;
              this.usedMulliganThisHole = true;
              this.maxStrokes += 2;
              this.ballX = this.lastRestX;
              this.ballY = this.lastRestY;
              this.ballVx = 0;
              this.ballVy = 0;
              this.ballMoving = false;
              this.mode = 'playing';
              this.clearModal();
              this.services.audio.playReward();
              this.updateHudValues();
              this.services.bridge.setTelemetryState('mode', this.mode);
            });
        },
        14
      );
      curY += 58;
    }

    this.addButton(
      cx,
      curY,
      btnW,
      46,
      this.t('retry'),
      0x27a362,
      0x9bf5c2,
      '#ffffff',
      () => this.resetCurrentHole(),
      15
    );
  }

  private openClubhouseModal(): void {
    this.mode = 'clubhouse';
    this.clearModal();
    this.services.bridge.setTelemetryState('mode', this.mode);

    const { w, h } = this.layout;
    const showBonusAd = this.services.bridge.isRewardedSupported;
    const cardW = Math.min(w - 26, 420);
    const cardH = Math.min(h - 28, showBonusAd ? 486 : 432);
    const { cx, top } = this.createModalCard(cardW, cardH);

    const title = this.add
      .text(cx, top + 30, `${this.t('clubhouse')}  •  ${this.save.sunCoins} ${this.t('coins')}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);
    this.modalContainer.add(title);

    const rowW = cardW - 32;
    let rowY = top + 76;

    for (const def of CLUB_UPGRADES) {
      const lvl = this.save.upgrades[def.id];
      const isMax = lvl >= def.maxLevel;
      const cost = getClubUpgradeCost(def, lvl);
      const canBuy = !isMax && this.save.sunCoins >= cost;

      const rowBg = this.add.graphics();
      rowBg.fillStyle(0x114578, 0.92);
      rowBg.fillRoundedRect(cx - rowW * 0.5, rowY - 22, rowW, 44, 10);
      rowBg.lineStyle(1, 0x56b9f5, 0.45);
      rowBg.strokeRoundedRect(cx - rowW * 0.5, rowY - 22, rowW, 44, 10);

      const nameTxt = this.add
        .text(cx - rowW * 0.5 + 12, rowY - 8, `${this.t(`upg_${def.id}`)}  Lv.${lvl}/${def.maxLevel}`, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0, 0.5);

      const descTxt = this.add
        .text(cx - rowW * 0.5 + 12, rowY + 9, def.perLevelLabel, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '11px',
          color: '#9ee4ff',
        })
        .setOrigin(0, 0.5);

      this.modalContainer.add([rowBg, nameTxt, descTxt]);

      this.addButton(
        cx + rowW * 0.5 - 48,
        rowY,
        82,
        32,
        isMax ? this.t('max_tier') : `${cost}`,
        canBuy ? 0x27a362 : 0x274766,
        canBuy ? 0x9bf5c2 : 0x557799,
        canBuy ? '#ffffff' : '#a7c2db',
        () => this.purchaseUpgrade(def.id),
        13
      );

      rowY += 54;
    }

    if (showBonusAd) {
      this.addButton(
        cx,
        rowY + 8,
        rowW,
        40,
        this.t('reward_bag'),
        0xd97706,
        0xffe680,
        '#ffffff',
        () => {
          void this.services.bridge
            .requestRewardedOptIn(MONETIZATION_CONFIG.rewardIds.proBagBonus)
            .then((earned) => {
              if (!earned) return;
              this.services.bridge.updateSave((draft) => {
                draft.sunCoins += MONETIZATION_CONFIG.proBagCoins;
              });
              void this.services.bridge.saveProgress();
              this.services.audio.playReward();
              this.updateHudValues();
              this.openClubhouseModal();
            });
        },
        13
      );
      rowY += 52;
    }

    this.addButton(
      cx,
      rowY + 10,
      Math.min(180, rowW),
      40,
      this.t('back'),
      0x175a94,
      0x8ad8ff,
      '#ffffff',
      () => this.enterTitleMode(),
      14
    );
  }

  private purchaseUpgrade(id: ClubUpgradeId): void {
    const def = CLUB_UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const lvl = this.save.upgrades[id];
    if (lvl >= def.maxLevel) return;
    const cost = getClubUpgradeCost(def, lvl);
    if (this.save.sunCoins < cost) return;

    this.services.bridge.updateSave((draft) => {
      draft.sunCoins -= cost;
      draft.upgrades[id] = lvl + 1;
    });
    void this.services.bridge.saveProgress();
    this.services.audio.playUpgrade();
    this.services.bridge.logCoreEvent('upgrade_purchase', { upgrade: id, level: lvl + 1 });
    this.updateHudValues();
    this.openClubhouseModal();
  }

  private openSettingsModal(): void {
    this.mode = 'settings';
    this.clearModal();
    this.services.bridge.setTelemetryState('mode', this.mode);

    const { w, h } = this.layout;
    const cardW = Math.min(w - 30, 360);
    const cardH = Math.min(h - 32, 260);
    const { cx, top } = this.createModalCard(cardW, cardH);

    const title = this.add
      .text(cx, top + 34, this.t('settings'), {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffe066',
      })
      .setOrigin(0.5);
    this.modalContainer.add(title);

    const btnW = cardW - 44;
    this.addButton(
      cx,
      top + 96,
      btnW,
      44,
      `${this.t('reduced_motion')}: ${this.save.settings.reducedMotion ? this.t('on') : this.t('off')}`,
      0x14528a,
      0x8ad8ff,
      '#ffffff',
      () => {
        this.services.bridge.updateSave((draft) => {
          draft.settings.reducedMotion = !draft.settings.reducedMotion;
        });
        void this.services.bridge.saveProgress();
        this.openSettingsModal();
      },
      14
    );

    this.addButton(
      cx,
      top + 152,
      btnW,
      44,
      `${this.t('high_contrast')}: ${this.save.settings.highContrast ? this.t('on') : this.t('off')}`,
      0x14528a,
      0x8ad8ff,
      '#ffffff',
      () => {
        this.services.bridge.updateSave((draft) => {
          draft.settings.highContrast = !draft.settings.highContrast;
        });
        void this.services.bridge.saveProgress();
        this.drawSkyBackdrop();
        this.drawStaticCourse();
        this.openSettingsModal();
      },
      14
    );

    this.addButton(
      cx,
      top + 214,
      160,
      40,
      this.t('back'),
      0x27a362,
      0x9bf5c2,
      '#ffffff',
      () => this.enterTitleMode(),
      14
    );
  }
}
