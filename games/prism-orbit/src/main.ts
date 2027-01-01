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

function bootstrap(): void {
  const bridge = new YTGameBridge<PrismSaveData>({
    gameSlug: GAME_SLUG,
    defaultSave: DEFAULT_PRISM_SAVE,
    migrateSave: migratePrismSave,
    interstitialCooldownMs: MONETIZATION_CONFIG.interstitialCooldownMs,
  });

  const audio = new ProceduralAudioEngine(bridge as unknown as YTGameBridge<BaseSaveData>);
  const i18n = createPrismI18n();
  const services: GameServices = { bridge, audio, i18n };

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
}

bootstrap();
