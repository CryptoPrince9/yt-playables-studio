import Phaser from 'phaser';
import { ARENA_CONSTANTS } from '../systems/GameData';
import { PALETTE, TEXTURE_KEYS, generatePrismTextures } from '../systems/VisualArt';
import type { GameServices } from '../types';

interface BootStar {
  nx: number;
  ny: number;
  size: number;
  alpha: number;
}

export class BootScene extends Phaser.Scene {
  private services!: GameServices;
  private bgGfx!: Phaser.GameObjects.Graphics;
  private coreSprite!: Phaser.GameObjects.Image;
  private titleText!: Phaser.GameObjects.Text;
  private subText!: Phaser.GameObjects.Text;
  private stars: BootStar[] = [];
  private elapsed = 0;

  constructor() {
    super('BootScene');
  }

  public create(): void {
    this.services = this.registry.get('services') as GameServices;

    // Generate all procedural Refractive Celestial Observatory textures
    generatePrismTextures(this);

    // Deterministic ambient starfield for live boot frame
    this.stars = [];
    let seed = 1337;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 64; i++) {
      this.stars.push({
        nx: rand(),
        ny: rand(),
        size: 0.9 + rand() * 1.8,
        alpha: 0.22 + rand() * 0.6,
      });
    }

    this.bgGfx = this.add.graphics();
    this.coreSprite = this.add.image(0, 0, TEXTURE_KEYS.core).setOrigin(0.5);
    this.titleText = this.add
      .text(0, 0, 'PRISM ORBIT', {
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontSize: '36px',
        fontStyle: 'bold',
        color: PALETTE.whiteHex,
        letterSpacing: 4,
      })
      .setOrigin(0.5);
    this.subText = this.add
      .text(0, 0, 'INITIALIZING OBSERVATORY...', {
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontSize: '14px',
        fontStyle: '600',
        color: PALETTE.cyanHex,
        letterSpacing: 2,
      })
      .setOrigin(0.5);

    this.layout(this.scale.width, this.scale.height);
    this.scale.on('resize', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.handleResize, this);
    });

    // Idempotent safety call (main.ts already fires notifyFirstFrameReady before Phaser mounts)
    this.services.bridge.notifyFirstFrameReady();

    void this.initializeAndLaunch();
  }

  private async initializeAndLaunch(): Promise<void> {
    try {
      await this.services.initPromise;
      this.services.i18n.setLocale(this.services.bridge.currentLocale);
    } catch {
      this.services.bridge.logWarning();
    }

    if (this.scene.isActive('BootScene')) {
      this.scene.start('GameScene');
    }
  }

  public override update(_time: number, delta: number): void {
    this.elapsed += delta * 0.001;
    if (this.coreSprite) {
      this.coreSprite.rotation = this.elapsed * 0.55;
      const pulse = 1 + Math.sin(this.elapsed * 3.4) * 0.05;
      this.coreSprite.setScale(this.coreBaseScale() * pulse);
    }
  }

  private coreBaseScale(): number {
    const minDim = Math.min(this.scale.width, this.scale.height);
    return Phaser.Math.Clamp(minDim / 620, 0.58, 1.05);
  }

  private handleResize(gameSize: Phaser.Structs.Size): void {
    this.layout(gameSize.width, gameSize.height);
  }

  private layout(width: number, height: number): void {
    const w = Math.max(320, width);
    const h = Math.max(320, height);
    const cx = w * 0.5;
    const safeTop = ARENA_CONSTANTS.safeTopInsetPx;
    const cy = safeTop + (h - safeTop - ARENA_CONSTANTS.safeBottomInsetPx) * 0.48;
    const minDim = Math.max(240, Math.min(w - 32, h - safeTop - 24));
    const outerR = minDim * ARENA_CONSTANTS.outerRingRadiusRatio;
    const innerR = outerR * ARENA_CONSTANTS.innerToOuterRatio;

    this.bgGfx.clear();
    this.bgGfx.fillGradientStyle(PALETTE.bgDeep, PALETTE.bgDeep, PALETTE.bgMid, PALETTE.bgMid, 1);
    this.bgGfx.fillRect(0, 0, w, h);

    // Subtle full-bleed observatory radial rings & stars
    for (const st of this.stars) {
      this.bgGfx.fillStyle(PALETTE.white, st.alpha);
      this.bgGfx.fillCircle(st.nx * w, st.ny * h, st.size);
    }

    this.bgGfx.lineStyle(1.5, PALETTE.amber, 0.35);
    this.bgGfx.strokeCircle(cx, cy, outerR);
    this.bgGfx.lineStyle(1.5, PALETTE.cyan, 0.42);
    this.bgGfx.strokeCircle(cx, cy, innerR);

    this.coreSprite.setPosition(cx, cy);
    this.coreSprite.setScale(this.coreBaseScale());

    const titleSize = Math.round(Phaser.Math.Clamp(minDim * 0.082, 24, 46));
    this.titleText.setFontSize(titleSize);
    this.titleText.setPosition(cx, Math.max(safeTop + 34, cy - outerR * 0.72));

    const subSize = Math.round(Phaser.Math.Clamp(minDim * 0.03, 12, 16));
    this.subText.setFontSize(subSize);
    this.subText.setPosition(cx, Math.min(h - 32, cy + outerR * 0.85));
  }
}
