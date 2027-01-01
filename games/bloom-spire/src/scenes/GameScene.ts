import Phaser from 'phaser';
import {
  BOTANICAL_TIERS,
  HEX_COORDS,
  HEX_NEIGHBORS,
  MONETIZATION_CONFIG,
  REWARD_IDS,
  UPGRADE_DEFS,
  WINGS,
  createStarterBoard,
  generateOrder,
  getCheapestAffordableUpgrade,
  getPrestigeMultiplier,
  getTierDef,
  getUtcDayKey,
  getWingDef,
  getWingTargetRadiance,
} from '../systems/GameData';
import { PALETTE, TEXTURE_KEYS, getTierTextureKey } from '../systems/VisualArt';
import type { ActiveModal, ConservatoryOrder, GameServices, UpgradeKey } from '../types';

interface HexNode {
  index: number;
  q: number;
  r: number;
  x: number;
  y: number;
  tier: number;
  nectarTimer: number;
  nectarReady: boolean;
  pollenCharges: number;
  plantSprite: Phaser.GameObjects.Image | null;
  nectarSprite: Phaser.GameObjects.Image | null;
}

interface PendingShipment {
  orderSlot: number;
  order: ConservatoryOrder;
  baseTokens: number;
  baseRadiance: number;
  welcomeBonus: number;
  doubled: boolean;
}

const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const SQRT3 = Math.sqrt(3);

export class GameScene extends Phaser.Scene {
  private services!: GameServices;
  private viewW = 390;
  private viewH = 844;
  private hexRadius = 32;
  private boardCx = 195;
  private boardCy = 460;
  private spireCx = 195;
  private spireBaseY = 175;
  private spireScale = 1;
  private isLandscape = false;

  // Core world layers
  private bgGfx!: Phaser.GameObjects.Graphics;
  private spireGfx!: Phaser.GameObjects.Graphics;
  private boardGfx!: Phaser.GameObjects.Graphics;
  private fxGfx!: Phaser.GameObjects.Graphics;
  private hudContainer!: Phaser.GameObjects.Container;
  private orderContainer!: Phaser.GameObjects.Container;
  private actionContainer!: Phaser.GameObjects.Container;
  private modalContainer!: Phaser.GameObjects.Container;
  private toastContainer!: Phaser.GameObjects.Container;
  private pauseScrimContainer!: Phaser.GameObjects.Container;

  // HUD text refs
  private hudWingText!: Phaser.GameObjects.Text;
  private hudTokensText!: Phaser.GameObjects.Text;
  private hudScoreText!: Phaser.GameObjects.Text;
  private hudRadBarBg!: Phaser.GameObjects.Graphics;
  private hudRadBarFill!: Phaser.GameObjects.Graphics;
  private hudRadLabel!: Phaser.GameObjects.Text;
  private toastBg!: Phaser.GameObjects.Graphics;
  private toastText!: Phaser.GameObjects.Text;
  private ftueHintText!: Phaser.GameObjects.Text;

  // Game state
  private hexes: HexNode[] = [];
  private orders: ConservatoryOrder[] = [];
  private nextOrderId = 1;
  private selectedHex = -1;
  private cursorHex = 0;
  private dragHex = -1;
  private dragGhost: Phaser.GameObjects.Image | null = null;
  private compostMode = false;

  // Sprinkler & Sunbeam mechanics
  private sprinklerCharges = 8;
  private sprinklerAccum = 0;
  private sunbeamHex = 0;
  private sunbeamNextHex = 1;
  private sunbeamTimer = 0;
  private twinSunbeamHex = -1;
  private rushRemainingSec = 0;
  private chainCombo = 0;
  private chainTimer = 0;
  private idleHintTimer = 0;
  private beeSprite: Phaser.GameObjects.Image | null = null;
  private beeAngle = 0;
  private beeHarvestCooldown = 0;
  private giftAvailable = false;
  private giftTimer = 28;

  // Session & monetization guards (studio skill `yt-playables-monetization-qa-guards`)
  private activeModal: ActiveModal = 'title';
  private pendingShipment: PendingShipment | null = null;
  private sessionShipmentsCompleted = 0;
  private lastRewardedAtMs = -999_999;
  private sessionElapsedSec = 0;
  private ytPaused = false;
  private localPaused = false;
  private toastTimer = 0;
  private saveDebounceTimer = 0;
  private dirtySave = false;
  private animTime = 0;
  private modalTweens: Phaser.Tweens.Tween[] = [];

  // System unbinders
  private unbindPause?: () => void;
  private unbindResume?: () => void;
  private unbindKeydown?: (ev: KeyboardEvent) => void;

  constructor() {
    super('GameScene');
  }

  public create(): void {
    this.services = this.registry.get('services') as GameServices;
    this.viewW = Math.max(320, this.scale.width);
    this.viewH = Math.max(320, this.scale.height);

    // Depth hierarchy (modal 80 < toast 85 < pauseScrim 90)
    this.bgGfx = this.add.graphics().setDepth(0);
    this.spireGfx = this.add.graphics().setDepth(5);
    this.boardGfx = this.add.graphics().setDepth(10);
    this.fxGfx = this.add.graphics().setDepth(35);

    this.hudContainer = this.add.container(0, 0).setDepth(50);
    this.orderContainer = this.add.container(0, 0).setDepth(52);
    this.actionContainer = this.add.container(0, 0).setDepth(54);
    this.modalContainer = this.add.container(0, 0).setDepth(80);
    this.toastContainer = this.add.container(0, 0).setDepth(85).setVisible(false);
    this.pauseScrimContainer = this.add.container(0, 0).setDepth(90).setVisible(false);

    this.initBoardFromSave();
    this.initOrders();
    this.buildHud();
    this.buildToast();
    this.buildPauseScrim();
    this.bindInputs();
    this.bindSystemEvents();
    this.checkReturningDayStreak();

    this.computeLayout(this.viewW, this.viewH);
    this.renderAll();
    this.openModal('title');

    this.scale.on('resize', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup());

    // Remove inline #boot-splash right before gameReady()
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

  private get maxSprinklerCharges(): number {
    return 8 + Math.floor(this.save.upgrades.sprinklerSpeed / 2);
  }

  private get sprinklerRechargeSec(): number {
    const base = Math.max(0.85, 2.2 - this.save.upgrades.sprinklerSpeed * 0.16);
    return this.rushRemainingSec > 0 ? base * 0.5 : base;
  }

  private initBoardFromSave(): void {
    this.hexes = HEX_COORDS.map(([q, r], index) => {
      const tier = this.save.board[index] ?? 0;
      const node: HexNode = {
        index,
        q,
        r,
        x: 0,
        y: 0,
        tier,
        nectarTimer: tier >= 2 ? getTierDef(tier).harvestCycleSec * 0.55 : 0,
        nectarReady: false,
        pollenCharges: 0,
        plantSprite: null,
        nectarSprite: null,
      };
      if (tier > 0) this.ensurePlantSprite(node);
      return node;
    });

    // Guarantee starter pair exists on fresh brand-new board
    const nonEmpty = this.hexes.filter((h) => h.tier > 0).length;
    if (nonEmpty === 0) {
      const starter = createStarterBoard();
      starter.forEach((t, i) => {
        this.hexes[i].tier = t;
        if (t > 0) this.ensurePlantSprite(this.hexes[i]);
      });
    }

    this.sunbeamHex = 0;
    this.sunbeamNextHex = 1;
    this.twinSunbeamHex = this.save.currentWing >= 5 ? 4 : -1;
    this.sprinklerCharges = this.maxSprinklerCharges;
  }

  private initOrders(): void {
    this.orders = [];
    this.nextOrderId = this.save.shipmentsCompleted + 1;
    this.orders.push(this.makeNextOrder());
    this.orders.push(this.makeNextOrder());
  }

  private makeNextOrder(): ConservatoryOrder {
    const id = this.nextOrderId++;
    return generateOrder(
      id,
      this.save.currentWing,
      this.save.highestTierUnlocked,
      this.save.shipmentsCompleted,
      this.save.upgrades.nectarHarvest,
      this.save.prestigeLevel
    );
  }

  private buildHud(): void {
    this.hudWingText = this.add.text(0, 0, '', {
      fontFamily: FONT,
      fontSize: '14px',
      fontStyle: '800',
      color: PALETTE.slateHex,
    });
    this.hudScoreText = this.add.text(0, 0, '', {
      fontFamily: FONT,
      fontSize: '18px',
      fontStyle: '800',
      color: PALETTE.terracottaHex,
    }).setOrigin(0.5, 0);
    this.hudTokensText = this.add.text(0, 0, '', {
      fontFamily: FONT,
      fontSize: '14px',
      fontStyle: '800',
      color: PALETTE.goldHex,
    }).setOrigin(1, 0);

    this.hudRadBarBg = this.add.graphics();
    this.hudRadBarFill = this.add.graphics();
    this.hudRadLabel = this.add.text(0, 0, '', {
      fontFamily: FONT,
      fontSize: '11px',
      fontStyle: '700',
      color: PALETTE.slateHex,
    }).setOrigin(0.5, 0.5);

    this.ftueHintText = this.add.text(0, 0, '', {
      fontFamily: FONT,
      fontSize: '13px',
      fontStyle: '800',
      color: PALETTE.emeraldHex,
      backgroundColor: '#FAF3E4',
      padding: { x: 10, y: 4 },
    }).setOrigin(0.5).setDepth(45);

    this.hudContainer.add([
      this.hudWingText,
      this.hudScoreText,
      this.hudTokensText,
      this.hudRadBarBg,
      this.hudRadBarFill,
      this.hudRadLabel,
    ]);
  }

  private buildToast(): void {
    this.toastBg = this.add.graphics();
    this.toastText = this.add.text(0, 0, '', {
      fontFamily: FONT,
      fontSize: '13px',
      fontStyle: '800',
      color: PALETTE.whiteHex,
    }).setOrigin(0.5);
    this.toastContainer.add([this.toastBg, this.toastText]);
  }

  private buildPauseScrim(): void {
    const scrim = this.add.graphics();
    const label = this.add.text(0, 0, this.t('paused'), {
      fontFamily: FONT,
      fontSize: '36px',
      fontStyle: '900',
      color: PALETTE.whiteHex,
    }).setOrigin(0.5);
    const btnBg = this.add.graphics();
    const btnTxt = this.add.text(0, 0, this.t('resume'), {
      fontFamily: FONT,
      fontSize: '18px',
      fontStyle: '800',
      color: PALETTE.slateHex,
    }).setOrigin(0.5);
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
    // Defer Day-1 welcome tokens until Shipment #1 completes (skill: yt-playables-monetization-qa-guards)
    if (this.save.shipmentsCompleted === 0) return;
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
    const reward = 45 + (nextCount - 1) * 20;
    this.services.bridge.updateSave((d) => {
      d.dailyStreak.count = nextCount;
      d.dailyStreak.lastClaimDayUtc = today;
      d.dailyStreak.day1Awarded = true;
      d.sunTokens += reward;
    });
    this.queueSave(true);
    this.showToast(this.t('streak_toast', { day: nextCount, n: reward }));
  }

  private bindSystemEvents(): void {
    this.unbindPause = this.services.bridge.onPause(() => {
      this.ytPaused = true;
      this.cancelDrag();
      this.persistBoardToSave();
      void this.services.bridge.saveProgress();
      this.syncPauseScrim();
    });

    this.unbindResume = this.services.bridge.onResume(() => {
      this.ytPaused = false;
      this.syncPauseScrim();
    });
  }

  private bindInputs(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.services.audio.unlock();
      if (this.isEffectivelyPaused || this.activeModal !== 'none') return;
      const idx = this.findHexAt(pointer.x, pointer.y);
      if (idx < 0) {
        this.selectedHex = -1;
        this.drawBoard();
        return;
      }
      this.idleHintTimer = 0;
      const node = this.hexes[idx];

      // Compost free escape valve
      if (this.compostMode) {
        if (node.tier > 0) {
          this.compostTile(idx);
        }
        this.compostMode = false;
        this.renderActionBar();
        return;
      }

      // Harvest ripe Nectar bubble first
      if (node.nectarReady) {
        this.harvestNectar(idx);
      }

      if (node.tier <= 0) {
        if (this.selectedHex >= 0 && this.hexes[this.selectedHex].tier > 0) {
          this.moveOrMerge(this.selectedHex, idx);
          this.selectedHex = -1;
          this.drawBoard();
        }
        return;
      }

      // Tap-tap merge check
      if (this.selectedHex >= 0 && this.selectedHex !== idx) {
        const src = this.hexes[this.selectedHex];
        if (src.tier > 0 && src.tier === node.tier && src.tier < 10) {
          this.moveOrMerge(this.selectedHex, idx);
          this.selectedHex = -1;
          this.drawBoard();
          return;
        }
      }

      // Start drag & also mark selected for tap-tap fallback
      this.selectedHex = idx;
      this.cursorHex = idx;
      this.dragHex = idx;
      this.startDragGhost(idx, pointer.x, pointer.y);
      this.drawBoard();
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.dragHex >= 0 && this.dragGhost) {
        this.dragGhost.setPosition(pointer.x, pointer.y);
      }
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (this.dragHex < 0) return;
      const srcIdx = this.dragHex;
      this.cancelDrag();
      const targetIdx = this.findHexAt(pointer.x, pointer.y);
      if (targetIdx >= 0 && targetIdx !== srcIdx) {
        this.moveOrMerge(srcIdx, targetIdx);
        this.selectedHex = -1;
      }
      this.drawBoard();
    });

    // Native DOM keydown listener — NEVER calls preventDefault() on Escape!
    this.unbindKeydown = (ev: KeyboardEvent) => {
      this.services.audio.unlock();
      if (ev.key === 'Escape') {
        if (this.activeModal === 'bench' || this.activeModal === 'codex') {
          this.openModal('none');
        } else if (this.activeModal === 'shipment' && this.pendingShipment) {
          this.finalizeShipment(false);
        } else if (this.compostMode) {
          this.compostMode = false;
          this.renderActionBar();
        } else if (this.localPaused && !this.ytPaused) {
          this.localPaused = false;
          this.syncPauseScrim();
        }
        return;
      }

      if (this.ytPaused) return;
      if (this.activeModal === 'title' && (ev.key === 'Enter' || ev.key === ' ')) {
        this.openModal('none');
        return;
      }
      if (this.activeModal === 'shipment' && this.pendingShipment && (ev.key === 'Enter' || ev.key === ' ')) {
        this.finalizeShipment(false);
        return;
      }
      if (this.activeModal !== 'none') return;

      if (ev.key === 'p' || ev.key === 'P') {
        this.localPaused = !this.localPaused;
        this.syncPauseScrim();
        return;
      }
      if (this.localPaused) return;

      if (ev.key === 'e' || ev.key === 'E' || ev.key === 'q' || ev.key === 'Q') {
        this.triggerSprinkler();
      } else if (ev.key === 'h' || ev.key === 'H') {
        this.harvestAllReadyNectar();
      } else if (ev.key === '1') {
        this.tryShipOrder(0);
      } else if (ev.key === '2') {
        this.tryShipOrder(1);
      } else if (ev.key === 'x' || ev.key === 'X') {
        this.compostMode = !this.compostMode;
        this.renderActionBar();
      } else if (ev.key === 'u' || ev.key === 'U') {
        this.openModal('bench');
      } else if (ev.key === 'c' || ev.key === 'C') {
        this.openModal('codex');
      } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
        this.cursorHex = (this.cursorHex + 1) % this.hexes.length;
        this.drawBoard();
      } else if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
        this.cursorHex = (this.cursorHex + this.hexes.length - 1) % this.hexes.length;
        this.drawBoard();
      } else if (ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W') {
        this.cursorHex = (this.cursorHex + 6) % this.hexes.length;
        this.drawBoard();
      } else if (ev.key === 'ArrowDown' || ev.key === 's' || ev.key === 'S') {
        this.cursorHex = (this.cursorHex + this.hexes.length - 6) % this.hexes.length;
        this.drawBoard();
      } else if (ev.key === ' ' || ev.key === 'Enter') {
        const idx = this.cursorHex;
        if (this.selectedHex < 0) {
          if (this.hexes[idx].tier > 0) this.selectedHex = idx;
        } else if (this.selectedHex === idx) {
          this.selectedHex = -1;
        } else {
          this.moveOrMerge(this.selectedHex, idx);
          this.selectedHex = -1;
        }
        this.drawBoard();
      }
    };
    window.addEventListener('keydown', this.unbindKeydown);
  }

  private startDragGhost(idx: number, x: number, y: number): void {
    this.cancelDrag();
    const node = this.hexes[idx];
    if (node.tier <= 0) return;
    if (node.plantSprite) node.plantSprite.setAlpha(0.45);
    const scale = (this.hexRadius * 1.55) / 96;
    this.dragGhost = this.add
      .image(x, y, getTierTextureKey(node.tier))
      .setScale(scale * 1.16)
      .setDepth(70);
  }

  private cancelDrag(): void {
    if (this.dragHex >= 0 && this.hexes[this.dragHex]?.plantSprite) {
      this.hexes[this.dragHex].plantSprite!.setAlpha(1);
    }
    this.dragHex = -1;
    this.dragGhost?.destroy();
    this.dragGhost = null;
  }

  private findHexAt(x: number, y: number): number {
    let best = -1;
    let bestDist = this.hexRadius * 1.12;
    for (const h of this.hexes) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d < bestDist) {
        bestDist = d;
        best = h.index;
      }
    }
    return best;
  }

  private ensurePlantSprite(node: HexNode): void {
    if (node.tier <= 0) {
      node.plantSprite?.destroy();
      node.plantSprite = null;
      node.nectarSprite?.destroy();
      node.nectarSprite = null;
      node.nectarReady = false;
      return;
    }
    const tex = getTierTextureKey(node.tier);
    const scale = (this.hexRadius * 1.55) / 96;
    if (!node.plantSprite) {
      node.plantSprite = this.add.image(node.x, node.y, tex).setDepth(22);
    } else {
      node.plantSprite.setTexture(tex).setPosition(node.x, node.y).setAlpha(1);
    }
    node.plantSprite.setScale(scale);
  }

  private moveOrMerge(srcIdx: number, dstIdx: number): void {
    if (srcIdx === dstIdx) return;
    const src = this.hexes[srcIdx];
    const dst = this.hexes[dstIdx];
    if (src.tier <= 0) return;

    // Move to empty tile
    if (dst.tier === 0) {
      dst.tier = src.tier;
      dst.nectarTimer = src.nectarTimer;
      dst.nectarReady = src.nectarReady;
      dst.pollenCharges = src.pollenCharges;
      src.tier = 0;
      src.nectarTimer = 0;
      src.nectarReady = false;
      src.pollenCharges = 0;
      this.ensurePlantSprite(src);
      this.ensurePlantSprite(dst);
      this.services.audio.play('tap');
      this.markBoardDirty();
      return;
    }

    // Merge matching tiers (< 10)
    if (src.tier === dst.tier && src.tier < 10) {
      const prevTier = src.tier;
      const newTier = prevTier + 1;
      src.tier = 0;
      src.nectarTimer = 0;
      src.nectarReady = false;
      src.pollenCharges = 0;
      this.ensurePlantSprite(src);

      // Check 3-way chain bloom (another adjacent matching prevTier neighbor of dst)
      const thirdIdx = HEX_NEIGHBORS[dstIdx].find(
        (nIdx) => nIdx !== srcIdx && this.hexes[nIdx].tier === prevTier
      );
      const isThreeWay = thirdIdx !== undefined;
      if (isThreeWay && thirdIdx !== undefined) {
        // Keep a free Tier-N Sprout Echo on the 3rd hex (50% efficiency gain!)
        this.hexes[thirdIdx].pollenCharges = Math.min(3, this.hexes[thirdIdx].pollenCharges + 2);
      }

      dst.tier = newTier;
      dst.nectarTimer = 0;
      dst.nectarReady = newTier >= 2;
      this.ensurePlantSprite(dst);

      // Check Golden Sunbeam multiplier (2x or 4x overlap!)
      const inMainBeam = this.isHexInSunbeam(dstIdx);
      const inTwinBeam = this.twinSunbeamHex >= 0 && dstIdx === this.twinSunbeamHex;
      const solarMult = inMainBeam && inTwinBeam ? 4 : inMainBeam || inTwinBeam ? 2 : 1;

      if (this.chainTimer > 0) {
        this.chainCombo = Math.min(5, this.chainCombo + 1);
      } else {
        this.chainCombo = 1;
      }
      this.chainTimer = 3.5;

      const tierDef = getTierDef(newTier);
      const sunbeamBonus = 1 + this.save.upgrades.sunbeamBrilliance * 0.2;
      const prestigeMult = getPrestigeMultiplier(this.save.prestigeLevel);
      const chainMult = 1 + (this.chainCombo - 1) * 0.25 + (isThreeWay ? 0.5 : 0);
      const nectarGain = Math.round(
        tierDef.nectarValue * solarMult * (solarMult > 1 ? sunbeamBonus : 1) * chainMult * prestigeMult
      );
      const radGain = Math.max(
        3,
        Math.round((newTier * 4 + (solarMult > 1 ? 8 * solarMult : 0)) * prestigeMult)
      );
      const scoreGain = Math.round(tierDef.scoreValue * solarMult * chainMult);

      // 6-Neighbor Cross-Pollination Ripple
      for (const nIdx of HEX_NEIGHBORS[dstIdx]) {
        const nb = this.hexes[nIdx];
        if (nb.tier >= 2) {
          nb.pollenCharges = Math.min(3, nb.pollenCharges + 1);
          nb.nectarReady = true;
        }
      }

      // Solar Bloom accelerates Sprinkler recharge (+35%)
      if (solarMult > 1) {
        this.sprinklerAccum += this.sprinklerRechargeSec * 0.35;
      }

      const newlyDiscovered = newTier > this.save.highestTierUnlocked;
      const newBestScore = this.save.bestScore + scoreGain;

      this.services.bridge.updateSave((d) => {
        d.nectar += nectarGain;
        d.spireRadiance += radGain;
        d.stats.totalMerges += 1;
        if (solarMult > 1) d.stats.totalSolarBlooms += 1;
        if (newlyDiscovered) d.highestTierUnlocked = newTier;
      });
      void this.services.bridge.submitScore(newBestScore);

      // Juice & Audio
      if (!this.save.settings.reducedMotion && dst.plantSprite) {
        const baseScale = (this.hexRadius * 1.55) / 96;
        dst.plantSprite.setScale(baseScale * 1.32);
        this.tweens.add({
          targets: dst.plantSprite,
          scale: baseScale,
          duration: 210,
          ease: 'Back.easeOut',
        });
      }
      this.spawnSparkBurst(dst.x, dst.y, solarMult > 1 ? PALETTE.gold : tierDef.color, solarMult > 1 ? 12 : 7);

      if (isThreeWay) {
        this.services.audio.play('chainBloom', this.chainCombo);
        this.spawnFloatingText(dst.x, dst.y - 26, this.t('chain_pop'), PALETTE.goldHex);
      } else if (solarMult > 1) {
        this.services.audio.play('solarBloom', this.chainCombo);
        this.spawnFloatingText(dst.x, dst.y - 26, this.t('solar_pop', { mult: solarMult }), PALETTE.goldHex);
      } else {
        this.services.audio.play('merge', Math.min(7, newTier - 2 + this.chainCombo - 1));
        this.spawnFloatingText(dst.x, dst.y - 22, `+${nectarGain}`, PALETTE.emeraldHex);
      }

      if (newlyDiscovered) {
        this.showToast(this.t('new_tier', { name: this.t(tierDef.key) }));
        this.services.bridge.logCoreEvent('LEVEL_COMPLETED', { tier_unlocked: newTier });
      }

      this.checkWingAndCampaignProgress(newTier === 10);
      this.markBoardDirty();
      this.renderOrders();
      this.renderActionBar();
      this.updateHud();
      return;
    }

    // Non-matching occupied hex -> swap positions smoothly so player can stage Solar Blooms!
    const tmpTier = dst.tier;
    const tmpTimer = dst.nectarTimer;
    const tmpReady = dst.nectarReady;
    const tmpPollen = dst.pollenCharges;
    dst.tier = src.tier;
    dst.nectarTimer = src.nectarTimer;
    dst.nectarReady = src.nectarReady;
    dst.pollenCharges = src.pollenCharges;
    src.tier = tmpTier;
    src.nectarTimer = tmpTimer;
    src.nectarReady = tmpReady;
    src.pollenCharges = tmpPollen;
    this.ensurePlantSprite(src);
    this.ensurePlantSprite(dst);
    this.services.audio.play('tap');
    this.markBoardDirty();
  }

  private isHexInSunbeam(idx: number): boolean {
    if (idx === this.sunbeamHex) return true;
    if (this.rushRemainingSec > 0 && HEX_NEIGHBORS[this.sunbeamHex].slice(0, 2).includes(idx)) {
      return true;
    }
    return false;
  }

  private triggerSprinkler(): void {
    if (this.sprinklerCharges < 1) return;
    const empties = this.hexes.filter((h) => h.tier === 0);
    if (empties.length === 0) {
      this.showToast(this.t('compost_on'));
      return;
    }

    this.sprinklerCharges -= 1;
    // Prefer spawning into empty hexes near existing Tier 1/2 blooms
    const pick = empties[Math.floor(Math.random() * empties.length)];
    const seedLvl = this.save.upgrades.seedlingTier;
    let tier = 1;
    const roll = Math.random();
    if (seedLvl >= 4 && roll < 0.16) tier = 4;
    else if (seedLvl >= 3 && roll < 0.28) tier = 3;
    else if (seedLvl >= 1 && roll < 0.22 + seedLvl * 0.1) tier = 2;

    pick.tier = tier;
    pick.nectarTimer = 0;
    pick.nectarReady = false;
    pick.pollenCharges = 0;
    this.ensurePlantSprite(pick);
    if (!this.save.settings.reducedMotion && pick.plantSprite) {
      const targetScale = (this.hexRadius * 1.55) / 96;
      pick.plantSprite.setScale(0.1);
      this.tweens.add({
        targets: pick.plantSprite,
        scale: targetScale,
        duration: 180,
        ease: 'Back.easeOut',
      });
    }
    this.services.audio.play('sprout');
    this.markBoardDirty();
    this.renderOrders();
    this.renderActionBar();
  }

  private harvestNectar(idx: number): void {
    const node = this.hexes[idx];
    if (!node.nectarReady || node.tier <= 0) return;
    node.nectarReady = false;
    node.nectarTimer = 0;
    node.nectarSprite?.destroy();
    node.nectarSprite = null;

    const pollenBonus = 1 + node.pollenCharges * (0.25 + this.save.upgrades.pollenRipple * 0.15);
    node.pollenCharges = 0;
    const harvestMult =
      (1 + this.save.upgrades.nectarHarvest * 0.22) *
      (this.rushRemainingSec > 0 ? 2 : 1) *
      getPrestigeMultiplier(this.save.prestigeLevel);
    const gain = Math.max(2, Math.round(getTierDef(node.tier).nectarValue * pollenBonus * harvestMult));
    this.sprinklerAccum += this.sprinklerRechargeSec * 0.12;

    this.services.bridge.updateSave((d) => {
      d.nectar += gain;
      d.spireRadiance += Math.max(1, Math.round(node.tier * 1.5));
    });
    this.services.audio.play('nectar');
    this.spawnFloatingText(node.x, node.y - 18, `+${gain}`, PALETTE.goldHex);
    this.checkWingAndCampaignProgress(false);
    this.updateHud();
    this.queueSave(false);
  }

  private harvestAllReadyNectar(): void {
    for (const h of this.hexes) {
      if (h.nectarReady) this.harvestNectar(h.index);
    }
  }

  private compostTile(idx: number): void {
    const node = this.hexes[idx];
    if (node.tier <= 0) return;
    const gain = Math.max(3, Math.round(getTierDef(node.tier).nectarValue * 0.75));
    node.tier = 0;
    node.nectarReady = false;
    node.nectarTimer = 0;
    node.pollenCharges = 0;
    this.ensurePlantSprite(node);
    this.services.bridge.updateSave((d) => {
      d.nectar += gain;
    });
    this.services.audio.play('compost');
    this.spawnFloatingText(node.x, node.y - 14, `+${gain}`, PALETTE.terracottaHex);
    this.markBoardDirty();
    this.renderOrders();
    this.updateHud();
  }

  private canFulfillOrder(order: ConservatoryOrder): number[] | null {
    const used = new Set<number>();
    const matched: number[] = [];
    for (const reqTier of order.requiredTiers) {
      const found = this.hexes.find((h) => h.tier === reqTier && !used.has(h.index));
      if (!found) return null;
      used.add(found.index);
      matched.push(found.index);
    }
    return matched;
  }

  private tryShipOrder(slot: number): void {
    const order = this.orders[slot];
    if (!order) return;
    const matched = this.canFulfillOrder(order);
    if (!matched) return;

    // Consume required blooms into golden Conservatory Shipment
    for (const idx of matched) {
      const h = this.hexes[idx];
      this.spawnSparkBurst(h.x, h.y, PALETTE.gold, 10);
      h.tier = 0;
      h.nectarReady = false;
      h.nectarTimer = 0;
      h.pollenCharges = 0;
      this.ensurePlantSprite(h);
    }

    const isFirstEverShipment = this.save.shipmentsCompleted === 0 && !this.save.dailyStreak.day1Awarded;
    const welcomeBonus = isFirstEverShipment ? 45 : 0;

    this.pendingShipment = {
      orderSlot: slot,
      order,
      baseTokens: order.tokenReward,
      baseRadiance: order.radianceReward,
      welcomeBonus,
      doubled: false,
    };

    // Replace shipped slot immediately
    this.orders[slot] = this.makeNextOrder();
    this.services.audio.play('ship');
    this.markBoardDirty();
    this.openModal('shipment');
  }

  private async handleRewardedDoubleShipment(): Promise<void> {
    if (!this.pendingShipment || this.pendingShipment.doubled) return;
    const earned = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.doubleShipment);
    if (earned && this.pendingShipment) {
      this.lastRewardedAtMs = performance.now();
      this.pendingShipment.doubled = true;
      this.services.audio.play('reward');
      this.finalizeShipment(true);
    }
  }

  private finalizeShipment(doubled: boolean): void {
    const ship = this.pendingShipment;
    if (!ship) {
      this.openModal('none');
      return;
    }
    this.pendingShipment = null;

    const mult = doubled ? 2 : 1;
    const tokenTotal = ship.baseTokens * mult + ship.welcomeBonus;
    const radTotal = ship.baseRadiance * mult;
    const scoreGain = tokenTotal * 12;
    const newBest = this.save.bestScore + scoreGain;

    this.services.bridge.updateSave((d) => {
      d.sunTokens += tokenTotal;
      d.spireRadiance += radTotal;
      d.shipmentsCompleted += 1;
      if (ship.welcomeBonus > 0) {
        d.dailyStreak.day1Awarded = true;
        d.dailyStreak.count = 1;
        d.dailyStreak.lastClaimDayUtc = getUtcDayKey();
      }
    });
    this.sessionShipmentsCompleted += 1;
    void this.services.bridge.submitScore(newBest);
    this.services.bridge.logCoreEvent('LEVEL_COMPLETED', {
      shipments_completed: this.save.shipmentsCompleted,
      doubled,
    });

    this.openModal('none');
    this.checkWingAndCampaignProgress(false);
    this.renderOrders();
    this.renderActionBar();
    this.updateHud();
    this.queueSave(true);

    // Natural transition interstitial — strictly respects post-increment `<= 1` guard & grace period
    if (!doubled) {
      void this.maybeRequestInterstitial();
    }
  }

  private async maybeRequestInterstitial(): Promise<void> {
    if (MONETIZATION_CONFIG.skipFirstShipment && this.save.shipmentsCompleted <= 1) return;
    if (this.sessionShipmentsCompleted <= 1) return;
    if (performance.now() - this.lastRewardedAtMs < MONETIZATION_CONFIG.postRewardedGraceMs) return;
    await this.services.bridge.requestInterstitialAtTransition();
  }

  private async triggerRewardedRush(): Promise<void> {
    const earned = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.sunburstRush);
    if (!earned) return;
    this.lastRewardedAtMs = performance.now();
    this.rushRemainingSec = MONETIZATION_CONFIG.rushDurationSec;
    this.sprinklerCharges = this.maxSprinklerCharges;
    this.services.audio.play('reward');
    this.showToast(this.t('rush_active', { sec: MONETIZATION_CONFIG.rushDurationSec }));
    this.renderActionBar();
  }

  private async triggerRewardedGift(): Promise<void> {
    const empty = this.hexes.find((h) => h.tier === 0);
    if (!empty) {
      this.showToast(this.t('compost_on'));
      return;
    }
    const earned = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.mysteryCrate);
    if (!earned) return;
    this.lastRewardedAtMs = performance.now();
    this.giftAvailable = false;
    this.giftTimer = 55;
    const giftTier = Math.max(2, Math.min(8, this.save.highestTierUnlocked - 1));
    empty.tier = giftTier;
    this.ensurePlantSprite(empty);
    this.spawnSparkBurst(empty.x, empty.y, PALETTE.gold, 14);
    this.services.audio.play('reward');
    this.markBoardDirty();
    this.renderOrders();
    this.renderActionBar();
  }

  private async triggerRewardedTidy(): Promise<void> {
    const earned = await this.services.bridge.requestRewardedOptIn(REWARD_IDS.gardenTidy);
    if (!earned) return;
    this.lastRewardedAtMs = performance.now();
    let merged = 0;
    for (let pass = 0; pass < 3; pass++) {
      let didMerge = false;
      for (let i = 0; i < this.hexes.length && !didMerge; i++) {
        if (this.hexes[i].tier <= 0 || this.hexes[i].tier >= 10) continue;
        for (let j = i + 1; j < this.hexes.length; j++) {
          if (this.hexes[j].tier === this.hexes[i].tier) {
            this.moveOrMerge(i, j);
            merged += 1;
            didMerge = true;
            break;
          }
        }
      }
    }
    this.services.audio.play('reward');
    this.showToast(`+${merged} MERGED`);
    this.renderActionBar();
  }

  private checkWingAndCampaignProgress(reachedWorldTree: boolean): void {
    const wing = this.save.currentWing;
    const target = getWingTargetRadiance(wing, this.save.prestigeLevel);
    if (wing < 6 && this.save.spireRadiance >= target) {
      const nextWing = wing + 1;
      const bonus = getWingDef(nextWing).tokenBonus;
      this.services.bridge.updateSave((d) => {
        d.currentWing = nextWing;
        d.sunTokens += bonus;
      });
      if (nextWing >= 5 && this.twinSunbeamHex < 0) {
        this.twinSunbeamHex = 4;
      }
      this.services.audio.play('wingUp');
      this.showToast(this.t('wing_up', { w: nextWing, name: this.t(getWingDef(nextWing).nameKey) }));
      this.drawSpire();
      this.queueSave(true);
    } else if (
      !this.save.campaignCompleted &&
      (reachedWorldTree || (wing === 6 && this.save.spireRadiance >= target))
    ) {
      // Explicit content completion celebration -> Endless Sky-Garden Prestige
      const deltaSec = Math.max(0, Math.round(this.sessionElapsedSec - this.save.stats.bankedPlaytimeSec));
      this.services.bridge.updateSave((d) => {
        d.campaignCompleted = true;
        d.sunTokens += WINGS[5].tokenBonus;
        d.stats.totalPlaytimeSec += deltaSec;
        d.stats.bankedPlaytimeSec = Math.round(this.sessionElapsedSec);
      });
      this.services.audio.play('wingUp');
      this.queueSave(true);
      this.openModal('campaign_complete');
    }
  }

  private ascendEndlessPrestige(): void {
    // Strictly incremental playtime delta — never double-credit prior wings!
    const deltaSec = Math.max(0, Math.round(this.sessionElapsedSec - this.save.stats.bankedPlaytimeSec));
    this.services.bridge.updateSave((d) => {
      d.prestigeLevel += 1;
      d.currentWing = 1;
      d.spireRadiance = 0;
      d.board = createStarterBoard();
      d.stats.totalPlaytimeSec += deltaSec;
      d.stats.bankedPlaytimeSec = Math.round(this.sessionElapsedSec);
    });
    this.hexes.forEach((h, i) => {
      h.tier = this.save.board[i] ?? 0;
      h.nectarReady = false;
      h.nectarTimer = 0;
      h.pollenCharges = 0;
      this.ensurePlantSprite(h);
    });
    this.initOrders();
    this.openModal('none');
    this.drawSpire();
    this.renderOrders();
    this.updateHud();
    this.queueSave(true);
    this.showToast(this.t('prestige_badge', { n: this.save.prestigeLevel }));
  }

  private buyUpgrade(id: UpgradeKey): void {
    const def = UPGRADE_DEFS.find((u) => u.id === id);
    if (!def) return;
    const lvl = this.save.upgrades[id] ?? 0;
    if (lvl >= def.maxLevel) return;
    const cost = def.costs[lvl];
    if (this.save.sunTokens < cost) return;

    this.services.bridge.updateSave((d) => {
      d.sunTokens -= cost;
      d.upgrades[id] = lvl + 1;
    });
    this.sprinklerCharges = Math.min(this.maxSprinklerCharges, this.sprinklerCharges + 1);
    this.services.audio.play('upgrade');
    this.queueSave(true);
    this.updateHud();
    this.renderModal();
  }

  private markBoardDirty(): void {
    this.persistBoardToSave();
    this.queueSave(false);
  }

  private persistBoardToSave(): void {
    const snapshot = this.hexes.map((h) => h.tier);
    this.services.bridge.updateSave((d) => {
      d.board = snapshot;
    });
  }

  private queueSave(immediate: boolean): void {
    this.dirtySave = true;
    if (immediate) {
      this.saveDebounceTimer = 0;
      this.dirtySave = false;
      void this.services.bridge.saveProgress();
    } else if (this.saveDebounceTimer <= 0) {
      this.saveDebounceTimer = 1.8;
    }
  }

  public override update(_time: number, delta: number): void {
    if (this.isEffectivelyPaused) return;
    const dt = Math.min(0.1, delta * 0.001);
    this.animTime += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastContainer.setVisible(false);
      }
    }

    if (this.dirtySave) {
      this.saveDebounceTimer -= dt;
      if (this.saveDebounceTimer <= 0) {
        this.dirtySave = false;
        void this.services.bridge.saveProgress();
      }
    }

    if (this.activeModal !== 'none') return;

    this.sessionElapsedSec += dt;
    this.idleHintTimer += dt;

    if (this.chainTimer > 0) {
      this.chainTimer = Math.max(0, this.chainTimer - dt);
      if (this.chainTimer === 0) this.chainCombo = 0;
    }

    if (this.rushRemainingSec > 0) {
      const prevSec = Math.ceil(this.rushRemainingSec);
      this.rushRemainingSec = Math.max(0, this.rushRemainingSec - dt);
      if (Math.ceil(this.rushRemainingSec) !== prevSec) {
        this.renderActionBar();
      }
    }

    // Continuous Brass Sun-Sprinkler recharge (zero energy wall!)
    if (this.sprinklerCharges < this.maxSprinklerCharges) {
      this.sprinklerAccum += dt;
      const req = this.sprinklerRechargeSec;
      if (this.sprinklerAccum >= req) {
        this.sprinklerAccum -= req;
        this.sprinklerCharges = Math.min(this.maxSprinklerCharges, this.sprinklerCharges + 1);
        this.renderActionBar();
      }
    }

    // Drifting Golden Sunbeam cycle (13.5s dwell, 2.5s telegraph)
    this.sunbeamTimer += dt;
    if (this.sunbeamTimer >= 13.5) {
      this.sunbeamTimer = 0;
      this.sunbeamHex = this.sunbeamNextHex;
      const neighbors = HEX_NEIGHBORS[this.sunbeamHex];
      this.sunbeamNextHex = neighbors[Math.floor(Math.random() * neighbors.length)];
      if (this.twinSunbeamHex >= 0) {
        const tn = HEX_NEIGHBORS[this.twinSunbeamHex];
        this.twinSunbeamHex = tn[Math.floor(Math.random() * tn.length)];
      }
    }

    // Optional floating Mystery Gift Basket availability (Wing 2+)
    if (this.save.currentWing >= 2 && !this.giftAvailable) {
      this.giftTimer -= dt;
      if (this.giftTimer <= 0) {
        this.giftAvailable = true;
        this.renderActionBar();
      }
    }

    // Living board Nectar growth
    for (const h of this.hexes) {
      if (h.tier >= 2 && !h.nectarReady) {
        h.nectarTimer += dt * (this.rushRemainingSec > 0 ? 1.8 : 1);
        if (h.nectarTimer >= getTierDef(h.tier).harvestCycleSec) {
          h.nectarReady = true;
        }
      }
      if (h.nectarReady && !h.nectarSprite) {
        h.nectarSprite = this.add
          .image(h.x + this.hexRadius * 0.45, h.y - this.hexRadius * 0.45, TEXTURE_KEYS.nectarDrop)
          .setScale((this.hexRadius * 0.56) / 44)
          .setDepth(28);
      } else if (h.nectarSprite) {
        const bob = this.save.settings.reducedMotion ? 0 : Math.sin(this.animTime * 4 + h.index) * 3;
        h.nectarSprite.setPosition(h.x + this.hexRadius * 0.45, h.y - this.hexRadius * 0.45 + bob);
      }
    }

    // Wing 3+ Auto-Harvester Conservatory Bee
    if (this.save.currentWing >= 3) {
      if (!this.beeSprite) {
        this.beeSprite = this.add.image(this.boardCx, this.boardCy, TEXTURE_KEYS.bee).setDepth(32);
      }
      this.beeAngle += dt * (1.2 + this.save.upgrades.pollenRipple * 0.18);
      const orbitR = this.hexRadius * 2.5;
      this.beeSprite.setPosition(
        this.boardCx + Math.cos(this.beeAngle) * orbitR,
        this.boardCy + Math.sin(this.beeAngle * 1.4) * orbitR * 0.6
      );
      this.beeHarvestCooldown -= dt;
      if (this.beeHarvestCooldown <= 0) {
        const ripe = this.hexes.find((h) => h.nectarReady);
        if (ripe) {
          this.harvestNectar(ripe.index);
          this.beeHarvestCooldown = Math.max(1.2, 2.8 - this.save.upgrades.pollenRipple * 0.25);
        }
      }
    }

    this.drawBoard();
    this.syncTelemetry();
  }

  private syncTelemetry(): void {
    this.services.bridge.setTelemetryState('wing', this.save.currentWing);
    this.services.bridge.setTelemetryState('shipments', this.save.shipmentsCompleted);
    this.services.bridge.setTelemetryState('highestTier', this.save.highestTierUnlocked);
    this.services.bridge.setTelemetryState('sunTokens', this.save.sunTokens);
    this.services.bridge.setTelemetryState('modal', this.activeModal);
  }

  // =========================================================================
  // RESPONSIVE LAYOUT (9:16 Portrait, 1:1 Square, 16:9 Desktop, 21:9 Ultrawide)
  // =========================================================================
  private handleResize(gameSize: Phaser.Structs.Size): void {
    this.computeLayout(gameSize.width, gameSize.height);
    this.renderAll();
  }

  private computeLayout(width: number, height: number): void {
    this.viewW = Math.max(320, width);
    this.viewH = Math.max(320, height);
    this.isLandscape = this.viewW >= this.viewH * 1.18;

    const safeTop = 56;
    const hudBottom = safeTop + 56;
    const actionBarH = 82;
    const orderBarH = 66;

    if (this.isLandscape) {
      // Landscape 16:9 / 21:9: Hex Tray centered-left, Live Ascending Spire on scenic right!
      const usableH = Math.max(220, this.viewH - hudBottom - actionBarH - orderBarH - 28);
      const boardZoneW = this.viewW * 0.62;
      this.hexRadius = Phaser.Math.Clamp(
        Math.min(usableH / 9.2, boardZoneW / 9.2),
        24,
        45
      );
      this.boardCx = this.viewW * 0.38;
      this.boardCy = hudBottom + orderBarH + usableH * 0.51;
      this.spireCx = this.viewW * 0.79;
      this.spireBaseY = this.viewH - actionBarH - 24;
      this.spireScale = Phaser.Math.Clamp(Math.min(this.viewW * 0.24, this.viewH * 0.58) / 225, 0.72, 1.3);
    } else {
      // Portrait 9:16 / Square 1:1: Scenic Spire crown backdrop above, Hex Tray centered below!
      const spireH = this.viewH > 720 ? 116 : 82;
      const usableH = Math.max(200, this.viewH - hudBottom - spireH - orderBarH - actionBarH - 28);
      this.hexRadius = Phaser.Math.Clamp(
        Math.min(usableH / 9.3, (this.viewW - 24) / 9.0),
        21,
        43
      );
      this.boardCx = this.viewW * 0.5;
      this.boardCy = hudBottom + spireH + orderBarH + usableH * 0.49;
      this.spireCx = this.viewW * 0.5;
      this.spireBaseY = hudBottom + spireH - 4;
      // 6 wings * 26 + 38 crown/plinth = ~194px height; keep clear gap below Radiance bar
      this.spireScale = Phaser.Math.Clamp((spireH - 12) / 198, 0.34, 0.64);
    }

    // Pointy-top hex axial -> screen positions
    for (const h of this.hexes) {
      h.x = this.boardCx + this.hexRadius * (SQRT3 * h.q + (SQRT3 / 2) * h.r);
      h.y = this.boardCy + this.hexRadius * (1.5 * h.r);
      if (h.plantSprite) {
        h.plantSprite.setPosition(h.x, h.y).setScale((this.hexRadius * 1.55) / 96);
      }
      if (h.nectarSprite) {
        h.nectarSprite
          .setPosition(h.x + this.hexRadius * 0.45, h.y - this.hexRadius * 0.45)
          .setScale((this.hexRadius * 0.56) / 44);
      }
    }
  }

  private renderAll(): void {
    this.drawBackdrop();
    this.drawSpire();
    this.drawBoard();
    this.updateHud();
    this.renderOrders();
    this.renderActionBar();
    this.renderModal();
    this.layoutToast();
    this.syncPauseScrim();
  }

  private drawBackdrop(): void {
    const w = this.viewW;
    const h = this.viewH;
    this.bgGfx.clear();
    // Sunlit morning sky gradient — warm limestone cream at bottom, crisp turquoise above
    this.bgGfx.fillGradientStyle(PALETTE.skyTop, PALETTE.skyTop, PALETTE.skyBottom, PALETTE.skyBottom, 1);
    this.bgGfx.fillRect(0, 0, w, h);

    // Subtle sunlit clouds & diagonal sun rays
    this.bgGfx.fillStyle(PALETTE.white, 0.35);
    this.bgGfx.fillEllipse(w * 0.18, h * 0.22, w * 0.36, 70);
    this.bgGfx.fillEllipse(w * 0.82, h * 0.18, w * 0.4, 80);
    this.bgGfx.fillEllipse(w * 0.5, h * 0.88, w * 0.9, 130);

    // Conservatory glass arch framing at top corners (subtle, clear of top HUD)
    this.bgGfx.lineStyle(2, PALETTE.white, 0.35);
    this.bgGfx.strokeCircle(this.boardCx, this.boardCy, this.hexRadius * 4.85);
  }

  private drawSpire(): void {
    const g = this.spireGfx;
    g.clear();
    const cx = this.spireCx;
    const baseY = this.spireBaseY;
    const s = this.spireScale;
    const wing = this.save.currentWing;

    // Floating terracotta cloud plinth
    g.fillStyle(PALETTE.terracotta, 0.95);
    g.fillRoundedRect(cx - 86 * s, baseY - 12 * s, 172 * s, 18 * s, 8 * s);
    g.lineStyle(2.5, PALETTE.terracottaDark, 1);
    g.strokeRoundedRect(cx - 86 * s, baseY - 12 * s, 172 * s, 18 * s, 8 * s);

    // Stack live illuminated Glasshouse Wings (1..6)
    const tierH = 26 * s;
    for (let wIdx = 1; wIdx <= 6; wIdx++) {
      const unlocked = wIdx <= wing;
      const tierW = (146 - (wIdx - 1) * 18) * s;
      const ty = baseY - 12 * s - wIdx * tierH;

      g.fillStyle(unlocked ? PALETTE.glassTint : 0xd8e2e0, unlocked ? 0.88 : 0.28);
      g.fillRoundedRect(cx - tierW * 0.5, ty, tierW, tierH - 2 * s, 6 * s);
      g.lineStyle(2, unlocked ? PALETTE.gold : PALETTE.terracottaDark, unlocked ? 0.95 : 0.25);
      g.strokeRoundedRect(cx - tierW * 0.5, ty, tierW, tierH - 2 * s, 6 * s);

      if (unlocked) {
        // Warm sunlit glass mullions & botanical foliage silhouette inside each Wing
        g.fillStyle(wIdx % 2 === 0 ? PALETTE.emerald : PALETTE.gold, 0.55);
        g.fillCircle(cx - tierW * 0.22, ty + tierH * 0.55, 6 * s);
        g.fillCircle(cx + tierW * 0.22, ty + tierH * 0.55, 6 * s);
        g.fillStyle(PALETTE.coral, 0.65);
        g.fillCircle(cx, ty + tierH * 0.48, 5 * s);
      }
    }

    // Crown finial dome
    const topY = baseY - 12 * s - 6 * tierH;
    g.fillStyle(this.save.campaignCompleted ? PALETTE.gold : PALETTE.emerald, 0.9);
    g.fillCircle(cx, topY - 10 * s, 12 * s);
    g.lineStyle(2.5, PALETTE.white, 0.9);
    g.strokeCircle(cx, topY - 10 * s, 12 * s);
  }

  private drawHexPoly(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number): Phaser.Math.Vector2[] {
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      pts.push(new Phaser.Math.Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a)));
    }
    g.fillPoints(pts, true);
    g.strokePoints(pts, true);
    return pts;
  }

  private drawBoard(): void {
    const g = this.boardGfx;
    g.clear();
    const r = this.hexRadius;
    const hc = this.save.settings.highContrast;

    // Outer terracotta octagonal-hex tray rim
    g.fillStyle(PALETTE.terracottaDark, 0.22);
    g.fillCircle(this.boardCx, this.boardCy + 6, r * 4.55);
    g.fillStyle(PALETTE.terracotta, 0.95);
    g.lineStyle(4, PALETTE.terracottaDark, 1);
    this.drawHexPoly(g, this.boardCx, this.boardCy, r * 4.52);

    const activeTier =
      this.dragHex >= 0
        ? this.hexes[this.dragHex].tier
        : this.selectedHex >= 0
          ? this.hexes[this.selectedHex].tier
          : 0;

    // Find idle hint pair if player hesitates > 4s
    let hintPair: [number, number] | null = null;
    if (this.idleHintTimer > 4 || (this.save.stats.totalMerges === 0 && this.activeModal === 'none')) {
      for (let i = 0; i < this.hexes.length && !hintPair; i++) {
        if (this.hexes[i].tier <= 0 || this.hexes[i].tier >= 10) continue;
        for (let j = i + 1; j < this.hexes.length; j++) {
          if (this.hexes[j].tier === this.hexes[i].tier) {
            hintPair = [i, j];
            break;
          }
        }
      }
    }

    const telegraphing = this.sunbeamTimer >= 11.0;

    for (const h of this.hexes) {
      const inSun = this.isHexInSunbeam(h.index);
      const inTwin = this.twinSunbeamHex >= 0 && h.index === this.twinSunbeamHex;
      const isSelected = h.index === this.selectedHex || h.index === this.dragHex;
      const isMatchTarget = activeTier > 0 && activeTier < 10 && h.tier === activeTier && !isSelected;
      const isHinted = hintPair !== null && (hintPair[0] === h.index || hintPair[1] === h.index);

      let fill: number = hc ? 0xfdf8ee : 0xf4e6d0;
      let stroke: number = hc ? PALETTE.slate : PALETTE.terracottaDark;
      let lineW = 2;

      if (inSun && inTwin) {
        fill = 0xffe999;
        stroke = PALETTE.coral;
        lineW = 3.5;
      } else if (inSun || inTwin) {
        fill = 0xfff0b3;
        stroke = PALETTE.gold;
        lineW = 3.2;
      } else if (h.index === this.sunbeamNextHex && telegraphing) {
        stroke = PALETTE.gold;
        lineW = 2.6;
      }

      if (isSelected) {
        stroke = PALETTE.emerald;
        lineW = 4;
      } else if (isMatchTarget || isHinted) {
        stroke = PALETTE.emerald;
        lineW = 3.4;
      }

      g.fillStyle(fill, 1);
      g.lineStyle(lineW, stroke, 1);
      this.drawHexPoly(g, h.x, h.y, r * 0.93);

      // Golden Sunbeam translucent aura
      if (inSun || inTwin) {
        const pulse = this.save.settings.reducedMotion ? 0.25 : 0.2 + Math.sin(this.animTime * 4) * 0.08;
        g.fillStyle(PALETTE.gold, pulse);
        g.fillCircle(h.x, h.y, r * 0.68);
      }

      // Pollen Dew charge pips on bottom edge of hex
      if (h.pollenCharges > 0) {
        for (let p = 0; p < h.pollenCharges; p++) {
          g.fillStyle(PALETTE.gold, 1);
          g.fillCircle(h.x + (p - 1) * 9, h.y + r * 0.66, 3.2);
        }
      }
    }

    // Visual curved FTUE merge arc between starter pair before first merge (zero-text onboarding!)
    this.fxGfx.clear();
    if (hintPair && this.activeModal === 'none') {
      const a = this.hexes[hintPair[0]];
      const b = this.hexes[hintPair[1]];
      const alpha = this.save.settings.reducedMotion ? 0.8 : 0.55 + Math.sin(this.animTime * 5) * 0.3;
      this.fxGfx.lineStyle(3.5, PALETTE.emerald, alpha);
      this.fxGfx.beginPath();
      this.fxGfx.moveTo(a.x, a.y);
      this.fxGfx.lineTo(b.x, b.y);
      this.fxGfx.strokePath();
    }

    const showFtue = this.save.stats.totalMerges === 0 && this.activeModal === 'none';
    const hintY = Math.min(this.viewH - 80, this.boardCy + r * 4.55 + 14);
    this.ftueHintText
      .setVisible(showFtue)
      .setText(this.t('ftue_hint'))
      .setPosition(this.boardCx, hintY);
  }

  private updateHud(): void {
    const safeTop = 56;
    const compact = this.viewW < 600;
    const wing = this.save.currentWing;
    const wingLabel = compact
      ? `${this.t('wing_short', { w: wing })} · ${this.t(getWingDef(wing).nameKey)}`
      : `WING ${wing} · ${this.t(getWingDef(wing).nameKey)}`;
    const prestigeSuffix = this.save.prestigeLevel > 0 ? ` ★${this.save.prestigeLevel}` : '';

    this.hudWingText
      .setPosition(14, safeTop + 4)
      .setText(wingLabel + prestigeSuffix)
      .setScale(1);
    const maxWingW = Math.max(95, this.viewW * 0.36);
    if (this.hudWingText.width > maxWingW) {
      this.hudWingText.setScale(maxWingW / this.hudWingText.width);
    }

    this.hudScoreText
      .setPosition(this.viewW * 0.5, safeTop + 2)
      .setText(String(this.save.bestScore.toLocaleString()));

    this.hudTokensText
      .setPosition(this.viewW - 14, safeTop + 4)
      .setText(this.t('tokens_lbl', { n: this.save.sunTokens.toLocaleString() }))
      .setScale(1);
    const maxTokW = Math.max(88, this.viewW * 0.32);
    if (this.hudTokensText.width > maxTokW) {
      this.hudTokensText.setScale(maxTokW / this.hudTokensText.width);
    }

    // Spire Radiance progress bar
    const barW = Math.min(340, this.viewW - 40);
    const barX = (this.viewW - barW) * 0.5;
    const barY = safeTop + 30;
    const target = getWingTargetRadiance(wing, this.save.prestigeLevel);
    const pct = Math.max(0, Math.min(1, this.save.spireRadiance / Math.max(1, target)));

    this.hudRadBarBg.clear();
    this.hudRadBarBg.fillStyle(PALETTE.terracottaDark, 0.22);
    this.hudRadBarBg.fillRoundedRect(barX, barY, barW, 16, 8);
    this.hudRadBarBg.lineStyle(1.5, PALETTE.terracottaDark, 0.5);
    this.hudRadBarBg.strokeRoundedRect(barX, barY, barW, 16, 8);

    this.hudRadBarFill.clear();
    if (pct > 0.01) {
      this.hudRadBarFill.fillStyle(PALETTE.gold, 1);
      this.hudRadBarFill.fillRoundedRect(barX + 1.5, barY + 1.5, Math.max(10, (barW - 3) * pct), 13, 6.5);
    }
    this.hudRadLabel
      .setPosition(this.viewW * 0.5, barY + 8)
      .setText(`${this.save.spireRadiance} / ${target}`);
  }

  private renderOrders(): void {
    this.orderContainer.removeAll(true);
    const safeTop = 56;
    const y = this.isLandscape ? safeTop + 82 : this.spireBaseY + 34;
    const totalW = Math.min(this.isLandscape ? this.viewW * 0.56 : this.viewW - 24, 420);
    const cardW = (totalW - 12) / 2;
    const cardH = 54;
    const startX = (this.isLandscape ? this.boardCx : this.viewW * 0.5) - totalW * 0.5;

    this.orders.forEach((order, slot) => {
      const cx = startX + slot * (cardW + 12) + cardW * 0.5;
      const ready = this.canFulfillOrder(order) !== null;
      const bg = this.add.graphics();
      bg.fillStyle(ready ? 0xe5f8ec : PALETTE.panelBg, 0.96);
      bg.lineStyle(ready ? 3 : 2, ready ? PALETTE.emerald : PALETTE.panelBorder, 1);
      bg.fillRoundedRect(cx - cardW * 0.5, y - cardH * 0.5, cardW, cardH, 12);
      bg.strokeRoundedRect(cx - cardW * 0.5, y - cardH * 0.5, cardW, cardH, 12);
      this.orderContainer.add(bg);

      // Required botanical tier icons
      order.requiredTiers.forEach((tier, i) => {
        const ix = cx - cardW * 0.5 + 24 + i * 32;
        const icon = this.add.image(ix, y, getTierTextureKey(tier)).setScale(34 / 96);
        this.orderContainer.add(icon);
      });

      const rewardTxt = this.add
        .text(cx + cardW * 0.5 - 10, y, ready ? `${this.t('ship')} +${order.tokenReward}` : `+${order.tokenReward}`, {
          fontFamily: FONT,
          fontSize: '13px',
          fontStyle: '800',
          color: ready ? PALETTE.emeraldHex : PALETTE.goldHex,
        })
        .setOrigin(1, 0.5);
      this.orderContainer.add(rewardTxt);

      if (ready) {
        const hit = this.add.zone(cx, y, cardW, cardH).setInteractive({ useHandCursor: true });
        hit.on('pointerdown', () => this.tryShipOrder(slot));
        this.orderContainer.add(hit);
      }
    });
  }

  private renderActionBar(): void {
    this.actionContainer.removeAll(true);
    const barY = this.viewH - 42;
    const cheapest = getCheapestAffordableUpgrade(this.save);
    const upgradeReady = cheapest !== null && this.save.sunTokens >= cheapest;
    const openHexes = this.hexes.filter((h) => h.tier === 0).length;

    const buttons: Array<{
      label: string;
      bg: number;
      textColor: string;
      border: number;
      badge?: boolean;
      onClick: () => void;
    }> = [
      {
        label: `${this.t('sprinkler')} (${this.sprinklerCharges}/${this.maxSprinklerCharges})`,
        bg: PALETTE.emerald,
        textColor: PALETTE.whiteHex,
        border: PALETTE.emeraldDark,
        onClick: () => this.triggerSprinkler(),
      },
      {
        label: this.t('bench'),
        bg: PALETTE.panelBg,
        textColor: PALETTE.slateHex,
        border: upgradeReady ? PALETTE.gold : PALETTE.panelBorder,
        badge: upgradeReady,
        onClick: () => this.openModal('bench'),
      },
      {
        label: this.t('codex'),
        bg: PALETTE.panelBg,
        textColor: PALETTE.slateHex,
        border: PALETTE.panelBorder,
        onClick: () => this.openModal('codex'),
      },
      {
        label: this.compostMode ? '✓ ' + this.t('compost') : this.t('compost'),
        bg: this.compostMode ? PALETTE.coral : PALETTE.panelBg,
        textColor: this.compostMode ? PALETTE.whiteHex : PALETTE.slateHex,
        border: this.compostMode ? PALETTE.coral : PALETTE.panelBorder,
        onClick: () => {
          this.compostMode = !this.compostMode;
          this.renderActionBar();
        },
      },
    ];

    // Strictly opt-in contextual Rewarded Ad helpers (zero gating!)
    if (this.save.shipmentsCompleted >= 1) {
      if (openHexes <= 2) {
        buttons.push({
          label: this.t('tidy_ad'),
          bg: 0xfff0b3,
          textColor: PALETTE.slateHex,
          border: PALETTE.goldDeep,
          onClick: () => void this.triggerRewardedTidy(),
        });
      } else if (this.giftAvailable) {
        buttons.push({
          label: this.t('gift_ad'),
          bg: 0xffe4ec,
          textColor: PALETTE.coralHex,
          border: PALETTE.coral,
          onClick: () => void this.triggerRewardedGift(),
        });
      } else {
        buttons.push({
          label:
            this.rushRemainingSec > 0
              ? this.t('rush_active', { sec: Math.ceil(this.rushRemainingSec) })
              : this.t('rush_ad'),
          bg: 0xfff0b3,
          textColor: PALETTE.slateHex,
          border: PALETTE.goldDeep,
          onClick: () => {
            if (this.rushRemainingSec <= 0) void this.triggerRewardedRush();
          },
        });
      }
    }

    const totalW = Math.min(this.viewW - 18, 620);
    const gap = 8;
    const btnW = (totalW - gap * (buttons.length - 1)) / buttons.length;
    const btnH = 48; // >= 44px WCAG tap target!
    const startX = (this.viewW - totalW) * 0.5;

    buttons.forEach((b, i) => {
      const bx = startX + i * (btnW + gap) + btnW * 0.5;
      const g = this.add.graphics();
      g.fillStyle(b.bg, 1);
      g.lineStyle(b.badge ? 3 : 2, b.border, 1);
      g.fillRoundedRect(bx - btnW * 0.5, barY - btnH * 0.5, btnW, btnH, 12);
      g.strokeRoundedRect(bx - btnW * 0.5, barY - btnH * 0.5, btnW, btnH, 12);

      const txt = this.add
        .text(bx, barY, b.label, {
          fontFamily: FONT,
          fontSize: '12px',
          fontStyle: '800',
          color: b.textColor,
        })
        .setOrigin(0.5);
      if (txt.width > btnW - 12) {
        txt.setScale((btnW - 12) / txt.width);
      }

      const hit = this.add.zone(bx, barY, btnW, btnH).setInteractive({ useHandCursor: true });
      hit.on('pointerdown', b.onClick);
      this.actionContainer.add([g, txt, hit]);

      if (b.badge) {
        const dot = this.add
          .text(bx + btnW * 0.5 - 6, barY - btnH * 0.5 + 4, '★', {
            fontFamily: FONT,
            fontSize: '14px',
            fontStyle: '900',
            color: PALETTE.goldHex,
          })
          .setOrigin(0.5);
        this.actionContainer.add(dot);
      }
    });
  }

  // =========================================================================
  // MODALS (Title, Conservatory Bench, Botanical Codex, Shipment, Complete)
  // =========================================================================
  private openModal(modal: ActiveModal): void {
    this.activeModal = modal;
    this.cancelDrag();
    this.renderModal();
    this.layoutToast();
    this.syncTelemetry();
  }

  private clearModal(): void {
    for (const tw of this.modalTweens) tw.stop();
    this.modalTweens = [];
    this.modalContainer.removeAll(true);
  }

  private renderModal(): void {
    this.clearModal();
    if (this.activeModal === 'none') return;

    const scrim = this.add.graphics();
    scrim.fillStyle(PALETTE.slate, 0.45);
    scrim.fillRect(0, 0, this.viewW, this.viewH);
    this.modalContainer.add(scrim);

    if (this.activeModal === 'title') this.renderTitleModal();
    else if (this.activeModal === 'bench') this.renderBenchModal();
    else if (this.activeModal === 'codex') this.renderCodexModal();
    else if (this.activeModal === 'shipment') this.renderShipmentModal();
    else if (this.activeModal === 'campaign_complete') this.renderCampaignCompleteModal();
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
    onClick: () => void
  ): void {
    const safeH = Math.max(44, h);
    const g = this.add.graphics();
    g.fillStyle(bgColor, 1);
    g.lineStyle(2.5, borderColor, 1);
    g.fillRoundedRect(cx - w * 0.5, cy - safeH * 0.5, w, safeH, 13);
    g.strokeRoundedRect(cx - w * 0.5, cy - safeH * 0.5, w, safeH, 13);
    const txt = this.add
      .text(cx, cy, label, {
        fontFamily: FONT,
        fontSize: '15px',
        fontStyle: '800',
        color: textColor,
      })
      .setOrigin(0.5);
    if (txt.width > w - 18) txt.setScale((w - 18) / txt.width);
    const hit = this.add.zone(cx, cy, w, safeH).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', onClick);
    this.modalContainer.add([g, txt, hit]);
  }

  private renderTitleModal(): void {
    const cx = this.viewW * 0.5;
    const cy = Math.max(200, this.viewH * 0.5);
    const panelW = Math.min(350, this.viewW - 36);
    const panelH = 290;

    const card = this.add.graphics();
    card.fillStyle(PALETTE.panelBg, 0.97);
    card.lineStyle(3, PALETTE.panelBorder, 1);
    card.fillRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 20);
    card.strokeRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 20);

    const icon = this.add.image(cx, cy - 82, getTierTextureKey(Math.min(10, Math.max(4, this.save.highestTierUnlocked)))).setScale(0.75);
    const title = this.add
      .text(cx, cy - 22, this.t('title'), {
        fontFamily: FONT,
        fontSize: '32px',
        fontStyle: '900',
        color: PALETTE.slateHex,
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(cx, cy + 12, this.t('subtitle'), {
        fontFamily: FONT,
        fontSize: '12px',
        fontStyle: '800',
        color: PALETTE.emeraldHex,
      })
      .setOrigin(0.5);
    this.modalContainer.add([card, icon, title, sub]);

    this.addModalButton(cx, cy + 68, panelW - 44, 52, this.t('play'), PALETTE.emerald, PALETTE.whiteHex, PALETTE.emeraldDark, () => {
      this.services.audio.play('tap');
      this.openModal('none');
    });

    this.addModalButton(
      cx,
      cy + 124,
      panelW - 44,
      44,
      `${this.t('bench')} · ${this.t('tokens_lbl', { n: this.save.sunTokens })}`,
      0xfff0b3,
      PALETTE.slateHex,
      PALETTE.goldDeep,
      () => this.openModal('bench')
    );
  }

  private renderBenchModal(): void {
    const safeTop = 56;
    const panelW = Math.min(440, this.viewW - 24);
    const panelH = Math.min(540, this.viewH - safeTop - 48);
    const cx = this.viewW * 0.5;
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

    this.addModalButton(leftX + 42, headerY, 84, 44, this.t('back'), 0xefe3cf, PALETTE.slateHex, PALETTE.panelBorder, () =>
      this.openModal('none')
    );

    const tokensLbl = this.add
      .text(rightX, headerY, this.t('tokens_lbl', { n: this.save.sunTokens.toLocaleString() }), {
        fontFamily: FONT,
        fontSize: '13px',
        fontStyle: '800',
        color: PALETTE.goldHex,
      })
      .setOrigin(1, 0.5);
    const headerSpan = panelW - 122;
    const maxTokW = headerSpan * 0.44;
    if (tokensLbl.width > maxTokW) tokensLbl.setScale(maxTokW / tokensLbl.width);

    const titleTxt = this.add
      .text(leftX + 94, headerY, this.t('bench_title'), {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: '900',
        color: PALETTE.slateHex,
      })
      .setOrigin(0, 0.5);
    const maxTitleW = Math.max(70, headerSpan - tokensLbl.displayWidth - 14);
    if (titleTxt.width > maxTitleW) titleTxt.setScale(maxTitleW / titleTxt.width);
    this.modalContainer.add([tokensLbl, titleTxt]);

    // 5 Persistent Conservatory Upgrades
    const rowStart = top + 68;
    const rowH = Math.min(72, (panelH - 134) / UPGRADE_DEFS.length);
    UPGRADE_DEFS.forEach((u, i) => {
      const ry = rowStart + i * rowH + rowH * 0.5;
      const lvl = this.save.upgrades[u.id] ?? 0;
      const maxed = lvl >= u.maxLevel;
      const cost = maxed ? 0 : u.costs[lvl];
      const canBuy = !maxed && this.save.sunTokens >= cost;

      const rowBg = this.add.graphics();
      rowBg.fillStyle(0xf5ebd8, 1);
      rowBg.fillRoundedRect(leftX, ry - rowH * 0.44, panelW - 32, rowH * 0.88, 12);
      this.modalContainer.add(rowBg);

      const nameTxt = this.add
        .text(leftX + 12, ry - 9, `${this.t(u.nameKey)} (${lvl}/${u.maxLevel})`, {
          fontFamily: FONT,
          fontSize: '14px',
          fontStyle: '800',
          color: PALETTE.slateHex,
        })
        .setOrigin(0, 0.5);
      if (nameTxt.width > panelW - 155) nameTxt.setScale((panelW - 155) / nameTxt.width);

      const descTxt = this.add
        .text(leftX + 12, ry + 11, this.t(u.descKey), {
          fontFamily: FONT,
          fontSize: '11px',
          fontStyle: '600',
          color: PALETTE.slateMutedHex,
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
        canBuy ? PALETTE.emerald : 0xd6cab8,
        canBuy ? PALETTE.whiteHex : PALETTE.slateMutedHex,
        canBuy ? PALETTE.emeraldDark : PALETTE.panelBorder,
        () => this.buyUpgrade(u.id)
      );
    });

    // Accessibility toggles (Reduced Motion & High Contrast — NO global mute button!)
    const toggleY = top + panelH - 34;
    const halfW = (panelW - 44) * 0.5;
    this.addModalButton(
      cx - halfW * 0.5 - 6,
      toggleY,
      halfW,
      44,
      `${this.t('reduced_motion')}: ${this.t(this.save.settings.reducedMotion ? 'on' : 'off')}`,
      0xefe3cf,
      PALETTE.slateHex,
      PALETTE.panelBorder,
      () => {
        this.services.bridge.updateSave((d) => {
          d.settings.reducedMotion = !d.settings.reducedMotion;
        });
        this.queueSave(true);
        this.renderModal();
      }
    );
    this.addModalButton(
      cx + halfW * 0.5 + 6,
      toggleY,
      halfW,
      44,
      `${this.t('high_contrast')}: ${this.t(this.save.settings.highContrast ? 'on' : 'off')}`,
      0xefe3cf,
      PALETTE.slateHex,
      PALETTE.panelBorder,
      () => {
        this.services.bridge.updateSave((d) => {
          d.settings.highContrast = !d.settings.highContrast;
        });
        this.queueSave(true);
        this.drawBoard();
        this.renderModal();
      }
    );
  }

  private renderCodexModal(): void {
    const safeTop = 56;
    const panelW = Math.min(440, this.viewW - 24);
    const panelH = Math.min(480, this.viewH - safeTop - 48);
    const cx = this.viewW * 0.5;
    const top = Math.max(safeTop + 8, (this.viewH - panelH) * 0.5);

    const card = this.add.graphics();
    card.fillStyle(PALETTE.panelBg, 0.98);
    card.lineStyle(3, PALETTE.panelBorder, 1);
    card.fillRoundedRect(cx - panelW * 0.5, top, panelW, panelH, 18);
    card.strokeRoundedRect(cx - panelW * 0.5, top, panelW, panelH, 18);
    this.modalContainer.add(card);

    this.addModalButton(cx - panelW * 0.5 + 58, top + 30, 84, 44, this.t('back'), 0xefe3cf, PALETTE.slateHex, PALETTE.panelBorder, () =>
      this.openModal('none')
    );
    const title = this.add
      .text(cx + 28, top + 30, `${this.t('codex_title')} (${this.save.highestTierUnlocked}/10)`, {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: '900',
        color: PALETTE.slateHex,
      })
      .setOrigin(0.5);
    if (title.width > panelW - 132) title.setScale((panelW - 132) / title.width);
    this.modalContainer.add(title);

    const cols = 2;
    const cellW = (panelW - 44) / cols;
    const cellH = (panelH - 86) / 5;
    BOTANICAL_TIERS.forEach((tierDef, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = cx - panelW * 0.5 + 16 + col * (cellW + 12) + cellW * 0.5;
      const y = top + 68 + row * cellH + cellH * 0.5;
      const unlocked = tierDef.tier <= this.save.highestTierUnlocked;

      const bg = this.add.graphics();
      bg.fillStyle(unlocked ? 0xf5ebd8 : 0xe3dfd6, 1);
      bg.fillRoundedRect(x - cellW * 0.5, y - cellH * 0.43, cellW, cellH * 0.86, 10);
      this.modalContainer.add(bg);

      const icon = this.add
        .image(x - cellW * 0.5 + 26, y, getTierTextureKey(tierDef.tier))
        .setScale(38 / 96)
        .setTint(unlocked ? 0xffffff : 0x555555)
        .setAlpha(unlocked ? 1 : 0.4);
      const lbl = this.add
        .text(x - cellW * 0.5 + 50, y, unlocked ? `${tierDef.tier}. ${this.t(tierDef.key)}` : `${tierDef.tier}. ???`, {
          fontFamily: FONT,
          fontSize: '12px',
          fontStyle: '800',
          color: unlocked ? PALETTE.slateHex : PALETTE.slateMutedHex,
        })
        .setOrigin(0, 0.5);
      if (lbl.width > cellW - 56) lbl.setScale((cellW - 56) / lbl.width);
      this.modalContainer.add([icon, lbl]);
    });
  }

  private renderShipmentModal(): void {
    const ship = this.pendingShipment;
    if (!ship) return;
    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;
    const panelW = Math.min(360, this.viewW - 28);
    const panelH = ship.welcomeBonus > 0 ? 290 : 250;

    const card = this.add.graphics();
    card.fillStyle(PALETTE.panelBg, 0.98);
    card.lineStyle(3, PALETTE.gold, 1);
    card.fillRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
    card.strokeRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 18);
    this.modalContainer.add(card);

    const title = this.add
      .text(cx, cy - panelH * 0.5 + 34, this.t('shipment_title'), {
        fontFamily: FONT,
        fontSize: '22px',
        fontStyle: '900',
        color: PALETTE.slateHex,
      })
      .setOrigin(0.5);
    const summary = this.add
      .text(cx, cy - panelH * 0.5 + 70, `+${ship.baseTokens} TOKENS  ·  +${ship.baseRadiance} RADIANCE`, {
        fontFamily: FONT,
        fontSize: '14px',
        fontStyle: '800',
        color: PALETTE.goldHex,
      })
      .setOrigin(0.5);
    this.modalContainer.add([title, summary]);

    if (ship.welcomeBonus > 0) {
      const bonus = this.add
        .text(cx, cy - panelH * 0.5 + 104, this.t('welcome_bonus', { n: ship.welcomeBonus }), {
          fontFamily: FONT,
          fontSize: '12px',
          fontStyle: '800',
          color: PALETTE.emeraldHex,
          backgroundColor: '#E5F8EC',
          padding: { x: 10, y: 4 },
        })
        .setOrigin(0.5);
      if (bonus.width > panelW - 24) bonus.setScale((panelW - 24) / bonus.width);
      this.modalContainer.add(bonus);
    }

    // Equal-prominence free Collect AND strictly opt-in 2x Rewarded button
    const btnY1 = cy + panelH * 0.5 - 104;
    const btnY2 = cy + panelH * 0.5 - 44;
    this.addModalButton(
      cx,
      btnY1,
      panelW - 40,
      48,
      this.t('double_ad'),
      0xffe07d,
      PALETTE.slateHex,
      PALETTE.goldDeep,
      () => void this.handleRewardedDoubleShipment()
    );
    this.addModalButton(
      cx,
      btnY2,
      panelW - 40,
      48,
      this.t('collect_free', { n: ship.baseTokens + ship.welcomeBonus }),
      PALETTE.emerald,
      PALETTE.whiteHex,
      PALETTE.emeraldDark,
      () => this.finalizeShipment(false)
    );
  }

  private renderCampaignCompleteModal(): void {
    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;
    const panelW = Math.min(380, this.viewW - 28);
    const panelH = 300;

    const card = this.add.graphics();
    card.fillStyle(PALETTE.panelBg, 0.98);
    card.lineStyle(3.5, PALETTE.gold, 1);
    card.fillRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 20);
    card.strokeRoundedRect(cx - panelW * 0.5, cy - panelH * 0.5, panelW, panelH, 20);

    const icon = this.add.image(cx, cy - 92, getTierTextureKey(10)).setScale(0.75);
    const title = this.add
      .text(cx, cy - 34, this.t('complete_title'), {
        fontFamily: FONT,
        fontSize: '21px',
        fontStyle: '900',
        color: PALETTE.slateHex,
      })
      .setOrigin(0.5);
    const body = this.add
      .text(cx, cy + 4, this.t('complete_body'), {
        fontFamily: FONT,
        fontSize: '13px',
        fontStyle: '600',
        color: PALETTE.slateMutedHex,
        align: 'center',
        wordWrap: { width: panelW - 36 },
      })
      .setOrigin(0.5);
    this.modalContainer.add([card, icon, title, body]);

    this.addModalButton(cx, cy + 68, panelW - 40, 48, this.t('prestige_btn'), PALETTE.gold, PALETTE.slateHex, PALETTE.goldDeep, () =>
      this.ascendEndlessPrestige()
    );
    this.addModalButton(cx, cy + 122, panelW - 40, 44, this.t('stay_btn'), PALETTE.emerald, PALETTE.whiteHex, PALETTE.emeraldDark, () =>
      this.openModal('none')
    );
  }

  private showToast(msg: string): void {
    this.toastText.setText(msg);
    this.toastTimer = 2.6;
    this.layoutToast();
    if (!this.isEffectivelyPaused) {
      this.toastContainer.setVisible(true);
    }
  }

  private layoutToast(): void {
    const padX = 16;
    const w = Math.min(this.viewW - 28, this.toastText.width + padX * 2);
    const h = 32;
    this.toastBg.clear();
    this.toastBg.fillStyle(PALETTE.slate, 0.92);
    this.toastBg.fillRoundedRect(-w * 0.5, -h * 0.5, w, h, 16);
    if (this.toastText.width > w - 16) {
      this.toastText.setScale((w - 16) / this.toastText.width);
    } else {
      this.toastText.setScale(1);
    }
    // Bottom-anchored during modals so it never overlaps modal headers (skill: yt-playables-monetization-qa-guards)
    const y = this.activeModal !== 'none' ? this.viewH - 24 : 56 + 64;
    this.toastContainer.setPosition(this.viewW * 0.5, y);
  }

  private syncPauseScrim(): void {
    const visible = this.isEffectivelyPaused;
    this.pauseScrimContainer.setVisible(visible);
    if (visible) {
      this.toastContainer.setVisible(false);
    } else if (this.toastTimer > 0) {
      this.toastContainer.setVisible(true);
    }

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
    refs.scrim.fillStyle(PALETTE.slate, 0.72);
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
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const dist = 24 + Math.random() * 34;
      const sp = this.add.image(x, y, TEXTURE_KEYS.spark).setTint(tint).setScale(0.55).setDepth(42);
      this.tweens.add({
        targets: sp,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        alpha: 0,
        scale: 0.1,
        duration: 360,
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
        stroke: PALETTE.limestoneHex,
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(46);
    this.tweens.add({
      targets: txt,
      y: y - 34,
      alpha: 0,
      duration: 680,
      ease: 'Quad.easeOut',
      onComplete: () => txt.destroy(),
    });
  }

  private cleanup(): void {
    this.scale.off('resize', this.handleResize, this);
    this.unbindPause?.();
    this.unbindResume?.();
    if (this.unbindKeydown) window.removeEventListener('keydown', this.unbindKeydown);
    this.clearModal();
  }
}
