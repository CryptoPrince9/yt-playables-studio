import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import {
  DEFAULT_PRISM_SAVE,
  GAME_SLUG,
  MONETIZATION_CONFIG,
  migratePrismSave,
} from './systems/GameData';
import { createPrismI18n } from './systems/Localization';
import type { GameServices, PrismSaveData } from './types';
import { ProceduralAudioEngine } from './yt/AudioEngine';
import { type BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

/**
 * Custom Phaser.Game subclass for YouTube Playables compliance:
 * omits Phaser's default browser document visibility handler so pause/resume
 * is governed strictly and exclusively by ytgame.system.onPause / onResume.
 */
class PlayablesPhaserGame extends Phaser.Game {
  protected override start(): void {
    (this as unknown as { isRunning: boolean }).isRunning = true;
    this.config.postBoot(this);

    if (this.renderer) {
      this.loop.start(this.step.bind(this));
    } else {
      this.loop.start(this.headlessStep.bind(this));
    }
  }
}

/**
 * Waits until the game mount element has non-zero layout dimensions.
 * Crucial for Google's YouTube Playables host, which keeps the game <iframe>
 * at `display: none` (0x0 container, suspended rAF) until `firstFrameReady()` fires.
 */
function waitForNonZeroContainer(el: HTMLElement | null, maxWaitMs = 600): Promise<void> {
  if (!el || (el.clientWidth > 0 && el.clientHeight > 0)) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    let pollTimer: number | null = null;
    let fallbackTimer: number | null = null;
    let observer: ResizeObserver | null = null;

    const done = (): void => {
      if (settled) return;
      settled = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      resolve();
    };

    const checkSize = (): void => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        done();
      } else if (!settled) {
        pollTimer = window.setTimeout(checkSize, 30);
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (el.clientWidth > 0 && el.clientHeight > 0) {
          done();
        }
      });
      observer.observe(el);
    }

    pollTimer = window.setTimeout(checkSize, 30);
    fallbackTimer = window.setTimeout(done, maxWaitMs);
  });
}

async function bootstrap(): Promise<void> {
  const bridge = new YTGameBridge<PrismSaveData>({
    gameSlug: GAME_SLUG,
    defaultSave: DEFAULT_PRISM_SAVE,
    migrateSave: migratePrismSave,
    interstitialCooldownMs: MONETIZATION_CONFIG.interstitialCooldownMs,
  });

  const audio = new ProceduralAudioEngine(bridge as unknown as YTGameBridge<BaseSaveData>);
  const i18n = createPrismI18n();

  // Start SDK initialization (getLanguage + loadData) immediately without waiting on rAF
  const initPromise = bridge.initialize().catch(() => {
    bridge.logWarning();
    return { save: bridge.save as PrismSaveData, locale: bridge.currentLocale };
  });

  const services: GameServices = { bridge, audio, i18n, initPromise };

  const mountPhaser = (): void => {
    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      parent: 'game-root',
      backgroundColor: '#070914',
      antialias: true,
      roundPixels: false,
      disableContextMenu: true,
      autoFocus: true,
      audio: {
        noAudio: true,
      },
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
        width: '100%',
        height: '100%',
      },
      input: {
        activePointers: 3,
        keyboard: {
          // Explicitly capture gameplay keys only — NEVER capture Escape
          capture: [
            Phaser.Input.Keyboard.KeyCodes.SPACE,
            Phaser.Input.Keyboard.KeyCodes.UP,
            Phaser.Input.Keyboard.KeyCodes.DOWN,
            Phaser.Input.Keyboard.KeyCodes.LEFT,
            Phaser.Input.Keyboard.KeyCodes.RIGHT,
          ],
        },
      },
      scene: [BootScene, GameScene],
      callbacks: {
        preBoot: (game) => {
          game.registry.set('services', services);
        },
      },
    };

    new PlayablesPhaserGame(config);
  };

  if (bridge.isMultiPlatformTarget) {
    // Multi-platform Bridge mandatory Plain JS/TS startup order:
    // complete bridge.initialize() + language + storage before mounting canvas.
    await initPromise;
    await waitForNonZeroContainer(document.getElementById('game-root'), 600);
    mountPhaser();
    return;
  }

  // YouTube Playables v1.1.0 boot: wait for window.load + 80ms handshake guard, then unblock display:none iframe
  const bootYouTube = (): void => {
    window.setTimeout(() => {
      bridge.notifyFirstFrameReady();
      void waitForNonZeroContainer(document.getElementById('game-root'), 600).then(mountPhaser);
    }, 80);
  };

  if (document.readyState === 'complete') {
    bootYouTube();
  } else {
    window.addEventListener('load', bootYouTube, { once: true });
  }
}

void bootstrap();
