import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import {
  DEFAULT_BASTION_SAVE,
  GAME_SLUG,
  MONETIZATION_CONFIG,
  migrateBastionSave,
} from './systems/GameData';
import { createBastionI18n } from './systems/Localization';
import type { BastionSaveData, GameServices } from './types';
import { ProceduralAudioEngine } from './yt/AudioEngine';
import { type BaseSaveData, YTGameBridge } from './yt/YTGameBridge';

/**
 * Studio skill `phaser-yt-visibility-isolation`:
 * omits Phaser's internal VisibilityHandler so pause/resume runs strictly via host SDK callbacks.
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
 * Studio skill `yt-playables-hidden-iframe-boot` (v1.1.0):
 * waits for non-zero #game-root dimensions once host unhides the iframe.
 */
function waitForNonZeroContainer(el: HTMLElement | null, timeoutMs = 600): Promise<void> {
  if (!el || (el.clientWidth > 0 && el.clientHeight > 0)) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    let ro: ResizeObserver | null = null;
    let pollId = 0;
    let timeoutId = 0;
    const done = () => {
      if (settled) return;
      settled = true;
      ro?.disconnect();
      window.clearInterval(pollId);
      window.clearTimeout(timeoutId);
      resolve();
    };
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (el.clientWidth > 0 && el.clientHeight > 0) done();
      });
      ro.observe(el);
    }
    pollId = window.setInterval(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) done();
    }, 30);
    timeoutId = window.setTimeout(done, timeoutMs);
  });
}

function bootstrap(): void {
  const bridge = new YTGameBridge<BastionSaveData>({
    gameSlug: GAME_SLUG,
    defaultSave: DEFAULT_BASTION_SAVE,
    migrateSave: migrateBastionSave,
    interstitialCooldownMs: MONETIZATION_CONFIG.interstitialCooldownMs,
  });

  const audio = new ProceduralAudioEngine(bridge as unknown as YTGameBridge<BaseSaveData>);
  const i18n = createBastionI18n();
  const initPromise = bridge.initialize();
  const services: GameServices = { bridge, audio, i18n, initPromise };

  const mountPhaser = (): void => {
    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      parent: 'game-root',
      backgroundColor: '#142034',
      antialias: true,
      roundPixels: false,
      disableContextMenu: true,
      autoFocus: true,
      audio: { noAudio: true },
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
        width: '100%',
        height: '100%',
      },
      input: {
        activePointers: 2,
        keyboard: {
          // Explicit gameplay capture whitelist — NEVER capture Escape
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
    // Multi-platform mandatory startup order: complete bridge.initialize() + storage before canvas mounts.
    void initPromise.then(() =>
      waitForNonZeroContainer(document.getElementById('game-root'), 600).then(mountPhaser)
    );
    return;
  }

  // YouTube Playables v1.1.0 boot: wait for window.load + 80ms handshake window, then unblock hidden iframe.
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

bootstrap();
