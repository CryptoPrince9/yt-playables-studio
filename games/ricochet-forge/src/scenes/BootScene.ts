import Phaser from 'phaser';
import type { GameServices } from '../types';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public create(): void {
    const services = this.registry.get('services') as GameServices;
    if (!services) return;

    void services.initPromise
      .catch(() => ({ save: services.bridge.save, locale: services.bridge.currentLocale }))
      .then(({ locale }) => {
        services.i18n.setLocale(locale);
        services.bridge.reportLoadingProgress(85);
        this.scene.start('GameScene');
      });
  }
}
