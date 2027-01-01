import Phaser from 'phaser';
import { generateDriftTextures } from '../systems/VisualArt';
import type { GameServices } from '../types';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public create(): void {
    const services = this.registry.get('services') as GameServices;
    generateDriftTextures(this);
    services.bridge.notifyFirstFrameReady();

    void (async () => {
      try {
        await services.initPromise;
        services.i18n.setLocale(services.bridge.currentLocale);
      } catch {
        services.bridge.logWarning();
      }
      if (this.scene.isActive('BootScene')) {
        this.scene.start('GameScene');
      }
    })();
  }
}
