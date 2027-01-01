/**
 * Production Dual-Target Platform Bridge (YouTube Playables SDK v1 + Multi-Platform Bridge v2).
 *
 * Compile-time tree-shaken via `__BUILD_TARGET__` ('yt' default vs 'multi'):
 * - Default ('yt'): 100% pure YouTube Playables SDK v1 — zero third-party SDK code
 *   or strings emitted in `dist/`.
 * - Multi-platform ('multi'): Full Playgama Bridge v2 adapter obeying mandatory Plain JS
 *   startup order, Bridge-managed storage/ads/leaderboards, and strict 'rewarded'-only grants.
 */

declare const __BUILD_TARGET__: 'yt' | 'multi' | undefined;

const IS_MULTI_TARGET =
  typeof __BUILD_TARGET__ !== 'undefined' && __BUILD_TARGET__ === 'multi';

export interface YTGameSdk {
  readonly IN_PLAYABLES_ENV?: boolean;
  readonly SDK_VERSION?: string;
  readonly game: {
    firstFrameReady(): void;
    gameReady(): void;
    loadData(): Promise<string>;
    saveData(data: string): Promise<void>;
  };
  readonly engagement: {
    sendScore(score: { value: number }): Promise<void>;
    openYTContent?(content: { id: string; contentType?: string }): Promise<void>;
  };
  readonly system: {
    getLanguage(): Promise<string>;
    isAudioEnabled(): boolean;
    onAudioEnabledChange(cb: (enabled: boolean) => void): () => void;
    onPause(cb: () => void): () => void;
    onResume(cb: () => void): () => void;
  };
  readonly ads?: {
    requestInterstitialAd(): Promise<void>;
    requestRewardedAd(rewardId: string): Promise<boolean>;
  };
  readonly events?: {
    logCoreEvent(
      eventName: string,
      params?: Record<string, number | boolean | string>
    ): Promise<void>;
  };
  readonly health?: {
    logError(): void;
    logWarning(): void;
  };
}

interface HostBridgeRuntime {
  readonly isInitialized?: boolean;
  engine?: string;
  initialize(options?: Record<string, unknown>): Promise<void>;
  setGameLoadingProgress?(percent: number): void;
  readonly platform?: {
    readonly id?: string;
    readonly language?: string;
    readonly isAudioEnabled?: boolean;
    readonly isPaused?: boolean;
    sendMessage(message: string, options?: Record<string, unknown>): Promise<unknown>;
    on?(eventName: string, cb: (val: boolean) => void): void;
    off?(eventName: string, cb?: (val: boolean) => void): void;
  };
  readonly storage?: {
    get(keys: string | string[], tryParseJson?: boolean): Promise<unknown>;
    set(keys: string | string[], values: unknown | unknown[]): Promise<void>;
  };
  readonly advertisement?: {
    readonly isInterstitialSupported?: boolean;
    readonly isRewardedSupported?: boolean;
    readonly interstitialState?: string;
    readonly rewardedState?: string;
    showInterstitial(placement?: string | null): void;
    showRewarded(placement?: string | null): void;
    on?(eventName: string, cb: (state: string) => void): void;
    off?(eventName: string, cb?: (state: string) => void): void;
  };
  readonly leaderboards?: {
    readonly type?: string;
    setScore(id: string, score: number): Promise<unknown>;
  };
  readonly analytics?: {
    send(eventName: string, data?: Record<string, unknown>): void;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameSdk;
    bridge?: HostBridgeRuntime;
    __STUDIO_TELEMETRY__?: StudioTelemetry;
  }
}

export interface StudioTelemetry {
  bootTimestampMs: number;
  firstFrameMs: number | null;
  gameReadyMs: number | null;
  paused: boolean;
  audioEnabled: boolean;
  locale: string;
  savesSucceeded: number;
  scoresSent: number;
  highestScoreSent: number;
  interstitialRequests: number;
  rewardedRequests: number;
  rewardedEarned: number;
  events: Array<{ name: string; ts: number; params?: Record<string, number | boolean | string> }>;
  customState: Record<string, number | string | boolean>;
}

export interface BaseSaveData {
  version: number;
  bestScore: number;
}

const MAX_SAFE_SAVE_BYTES = 60 * 1024;
const LOCAL_FALLBACK_KEY_PREFIX = 'yt_playables_studio_local_';

function sanitizeUtf16(input: string): string {
  const maybeWellFormed = input as string & {
    isWellFormed?: () => boolean;
    toWellFormed?: () => string;
  };
  if (typeof maybeWellFormed.toWellFormed === 'function') {
    return maybeWellFormed.toWellFormed();
  }
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += input[i] + input[i + 1];
        i++;
      }
    } else if (code < 0xdc00 || code > 0xdfff) {
      out += input[i];
    }
  }
  return out;
}

export class YTGameBridge<TSave extends BaseSaveData> {
  private readonly sdk: YTGameSdk | undefined;
  private readonly gameSlug: string;
  private readonly localStorageKey: string;
  private readonly defaultSave: TSave;
  private readonly migrateSave: (raw: Partial<TSave>) => TSave;

  private firstFrameSent = false;
  private gameReadySent = false;
  private loadCompleted = false;
  private saveInFlight: Promise<void> = Promise.resolve();
  private currentSave: TSave;
  private lastInterstitialAt = 0;
  private readonly interstitialCooldownMs: number;
  private hostBridgeReady = false;

  private audioEnabled = true;
  private paused = false;
  private locale = 'en';

  private readonly pauseListeners = new Set<() => void>();
  private readonly resumeListeners = new Set<() => void>();
  private readonly audioListeners = new Set<(enabled: boolean) => void>();

  public readonly telemetry: StudioTelemetry;

  constructor(options: {
    gameSlug: string;
    defaultSave: TSave;
    migrateSave?: (raw: Partial<TSave>) => TSave;
    interstitialCooldownMs?: number;
  }) {
    this.sdk = !IS_MULTI_TARGET && typeof window !== 'undefined' ? window.ytgame : undefined;
    this.gameSlug = options.gameSlug;
    this.localStorageKey = `${LOCAL_FALLBACK_KEY_PREFIX}${options.gameSlug}`;
    this.defaultSave = structuredClone(options.defaultSave);
    this.currentSave = structuredClone(options.defaultSave);
    this.migrateSave =
      options.migrateSave ??
      ((raw) => ({
        ...structuredClone(this.defaultSave),
        ...raw,
      }));
    this.interstitialCooldownMs = options.interstitialCooldownMs ?? 90_000;

    if (!IS_MULTI_TARGET && this.sdk?.system) {
      try {
        this.audioEnabled = Boolean(this.sdk.system.isAudioEnabled());
      } catch {
        this.audioEnabled = true;
      }
    }

    this.telemetry = {
      bootTimestampMs: performance.now(),
      firstFrameMs: null,
      gameReadyMs: null,
      paused: false,
      audioEnabled: this.audioEnabled,
      locale: this.locale,
      savesSucceeded: 0,
      scoresSent: 0,
      highestScoreSent: 0,
      interstitialRequests: 0,
      rewardedRequests: 0,
      rewardedEarned: 0,
      events: [],
      customState: {},
    };

    if (typeof window !== 'undefined') {
      window.__STUDIO_TELEMETRY__ = this.telemetry;
    }

    if (!IS_MULTI_TARGET) {
      this.bindYouTubeCallbacks();
    }
  }

  public get isMultiPlatformTarget(): boolean {
    return IS_MULTI_TARGET;
  }

  public get inPlayablesEnv(): boolean {
    if (IS_MULTI_TARGET) {
      return this.hostBridgeReady;
    }
    return Boolean(this.sdk?.IN_PLAYABLES_ENV);
  }

  public get isPaused(): boolean {
    return this.paused;
  }

  public get isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  public get isRewardedSupported(): boolean {
    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      if (!hb?.advertisement) return false;
      return Boolean(hb.advertisement.isRewardedSupported);
    }
    return true;
  }

  public get currentLocale(): string {
    return this.locale;
  }

  public get save(): Readonly<TSave> {
    return this.currentSave;
  }

  private getHostBridge(): HostBridgeRuntime | undefined {
    if (!IS_MULTI_TARGET || typeof window === 'undefined') return undefined;
    return window.bridge;
  }

  private applyAudioState(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.audioEnabled === next) return;
    this.audioEnabled = next;
    this.telemetry.audioEnabled = next;
    for (const listener of this.audioListeners) {
      listener(next);
    }
  }

  private applyPauseState(shouldPause: boolean): void {
    const next = Boolean(shouldPause);
    if (next && !this.paused) {
      this.paused = true;
      this.telemetry.paused = true;
      if (this.loadCompleted) {
        void this.saveProgress();
      }
      for (const listener of this.pauseListeners) {
        listener();
      }
    } else if (!next && this.paused) {
      this.paused = false;
      this.telemetry.paused = false;
      for (const listener of this.resumeListeners) {
        listener();
      }
    }
  }

  private bindYouTubeCallbacks(): void {
    if (!this.sdk?.system) return;

    this.sdk.system.onAudioEnabledChange((enabled: boolean) => {
      this.applyAudioState(enabled);
    });

    this.sdk.system.onPause(() => {
      this.applyPauseState(true);
    });

    this.sdk.system.onResume(() => {
      this.applyPauseState(false);
    });
  }

  private bindHostBridgeCallbacks(hb: HostBridgeRuntime): void {
    if (!IS_MULTI_TARGET || !hb.platform) return;

    if (typeof hb.platform.isAudioEnabled === 'boolean') {
      this.applyAudioState(hb.platform.isAudioEnabled);
    }
    if (typeof hb.platform.isPaused === 'boolean' && hb.platform.isPaused) {
      this.applyPauseState(true);
    }

    hb.platform.on?.('audio_state_changed', (enabled: boolean) => {
      this.applyAudioState(enabled);
    });

    hb.platform.on?.('pause_state_changed', (isPaused: boolean) => {
      this.applyPauseState(isPaused);
    });
  }

  public onPause(listener: () => void): () => void {
    this.pauseListeners.add(listener);
    return () => this.pauseListeners.delete(listener);
  }

  public onResume(listener: () => void): () => void {
    this.resumeListeners.add(listener);
    return () => this.resumeListeners.delete(listener);
  }

  public onAudioChange(listener: (enabled: boolean) => void): () => void {
    this.audioListeners.add(listener);
    return () => this.audioListeners.delete(listener);
  }

  public reportLoadingProgress(percent: number): void {
    if (!IS_MULTI_TARGET) return;
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    try {
      this.getHostBridge()?.setGameLoadingProgress?.(clamped);
    } catch {
      // ignore
    }
  }

  public notifyFirstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    this.telemetry.firstFrameMs = Math.round(performance.now() - this.telemetry.bootTimestampMs);

    if (IS_MULTI_TARGET) {
      this.reportLoadingProgress(90);
      return;
    }

    try {
      this.sdk?.game.firstFrameReady();
    } catch {
      this.logWarning();
    }
  }

  public notifyGameReady(): void {
    if (!this.firstFrameSent) {
      this.notifyFirstFrameReady();
    }
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    this.telemetry.gameReadyMs = Math.round(performance.now() - this.telemetry.bootTimestampMs);

    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      this.reportLoadingProgress(100);
      if (hb?.platform?.sendMessage) {
        void hb.platform.sendMessage('game_ready').catch(() => undefined);
      }
      return;
    }

    try {
      this.sdk?.game.gameReady();
    } catch {
      this.logWarning();
    }
  }

  public async initialize(): Promise<{ save: TSave; locale: string }> {
    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      if (hb) {
        try {
          if (typeof hb.engine === 'string' || 'engine' in hb) {
            hb.engine = 'phaser';
          }
          if (!hb.isInitialized) {
            await Promise.race([
              hb.initialize(),
              new Promise<void>((resolve) => setTimeout(resolve, 4000)),
            ]);
          }
          this.hostBridgeReady = true;
          this.reportLoadingProgress(25);
          this.bindHostBridgeCallbacks(hb);

          const lang = hb.platform?.language;
          if (typeof lang === 'string' && lang.trim().length > 0) {
            this.locale = lang.trim();
            this.telemetry.locale = this.locale;
          }
          this.telemetry.customState['hostPlatform'] = String(hb.platform?.id ?? 'unknown');
        } catch {
          this.hostBridgeReady = false;
        }
      }
      this.reportLoadingProgress(55);
      await this.loadProgress();
      this.reportLoadingProgress(80);
      return { save: this.currentSave, locale: this.locale };
    }

    if (this.sdk?.system?.getLanguage) {
      try {
        const tag = await Promise.race([
          this.sdk.system.getLanguage(),
          new Promise<string>((resolve) => setTimeout(() => resolve('en'), 800)),
        ]);
        if (typeof tag === 'string' && tag.trim().length > 0) {
          this.locale = tag.trim();
          this.telemetry.locale = this.locale;
        }
      } catch {
        this.locale = 'en';
      }
    }

    await this.loadProgress();
    return { save: this.currentSave, locale: this.locale };
  }

  private async loadProgress(): Promise<TSave> {
    let rawString = '';
    const saveKey = `${this.gameSlug}_save_v1`;

    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      if (hb?.storage?.get && this.hostBridgeReady) {
        try {
          const result = await Promise.race([
            hb.storage.get([saveKey]),
            new Promise<unknown>((resolve) => setTimeout(() => resolve([null]), 2000)),
          ]);
          const val = Array.isArray(result)
            ? result[0]
            : result && typeof result === 'object'
              ? (result as Record<string, unknown>)[saveKey]
              : result;
          if (typeof val === 'string') {
            rawString = val;
          } else if (val && typeof val === 'object') {
            rawString = JSON.stringify(val);
          }
        } catch {
          rawString = '';
        }
      }
    } else if (this.inPlayablesEnv && this.sdk?.game?.loadData) {
      try {
        rawString = await Promise.race([
          this.sdk.game.loadData(),
          new Promise<string>((resolve) => setTimeout(() => resolve(''), 1500)),
        ]);
      } catch {
        this.logWarning();
        rawString = '';
      }
    } else if (!this.inPlayablesEnv && typeof window !== 'undefined') {
      try {
        rawString = window.localStorage.getItem(this.localStorageKey) ?? '';
      } catch {
        rawString = '';
      }
    }

    if (rawString && rawString.trim().length > 0) {
      try {
        const parsed = JSON.parse(rawString) as Partial<TSave>;
        this.currentSave = this.migrateSave(parsed);
      } catch {
        this.currentSave = structuredClone(this.defaultSave);
      }
    } else {
      this.currentSave = structuredClone(this.defaultSave);
    }

    this.loadCompleted = true;
    return this.currentSave;
  }

  public updateSave(mutator: (draft: TSave) => void): TSave {
    mutator(this.currentSave);
    return this.currentSave;
  }

  public async saveProgress(): Promise<void> {
    if (!this.loadCompleted) {
      return;
    }

    const serialized = sanitizeUtf16(JSON.stringify(this.currentSave));
    const byteLength = new TextEncoder().encode(serialized).byteLength;
    if (byteLength > MAX_SAFE_SAVE_BYTES) {
      this.logWarning();
      return;
    }

    const saveKey = `${this.gameSlug}_save_v1`;

    this.saveInFlight = this.saveInFlight.then(async () => {
      if (IS_MULTI_TARGET) {
        const hb = this.getHostBridge();
        if (hb?.storage?.set && this.hostBridgeReady) {
          try {
            await hb.storage.set([saveKey], [serialized]);
            this.telemetry.savesSucceeded += 1;
          } catch {
            // ignore platform storage errors gracefully
          }
        }
        return;
      }

      if (this.inPlayablesEnv && this.sdk?.game?.saveData) {
        try {
          await this.sdk.game.saveData(serialized);
          this.telemetry.savesSucceeded += 1;
        } catch {
          this.logWarning();
        }
      } else if (!this.inPlayablesEnv && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(this.localStorageKey, serialized);
          this.telemetry.savesSucceeded += 1;
        } catch {
          // Local storage unavailable in private mode
        }
      }
    });

    await this.saveInFlight;
  }

  public async submitScore(score: number): Promise<void> {
    const cleanScore = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(score)));
    if (cleanScore > this.currentSave.bestScore) {
      this.currentSave.bestScore = cleanScore;
      await this.saveProgress();
    }
    const scoreToSend = this.currentSave.bestScore;
    if (scoreToSend <= 0) return;

    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      try {
        if (
          hb?.leaderboards?.setScore &&
          hb.leaderboards.type &&
          hb.leaderboards.type !== 'not_available'
        ) {
          await hb.leaderboards.setScore('main', scoreToSend);
        }
        this.telemetry.scoresSent += 1;
        this.telemetry.highestScoreSent = Math.max(this.telemetry.highestScoreSent, scoreToSend);
      } catch {
        // ignore leaderboard unavailability
      }
      return;
    }

    try {
      if (this.sdk?.engagement?.sendScore) {
        await this.sdk.engagement.sendScore({ value: scoreToSend });
      }
      this.telemetry.scoresSent += 1;
      this.telemetry.highestScoreSent = Math.max(this.telemetry.highestScoreSent, scoreToSend);
    } catch {
      this.logWarning();
    }
  }

  public async requestInterstitialAtTransition(
    force = false,
    placement = 'stage_transition'
  ): Promise<boolean> {
    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      this.telemetry.interstitialRequests += 1;
      if (!hb?.advertisement?.showInterstitial || !hb.advertisement.isInterstitialSupported) {
        return false;
      }

      return new Promise<boolean>((resolve) => {
        let settled = false;
        let sawOpen = false;
        const finish = (shown: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(safetyTimer);
          hb.advertisement?.off?.('interstitial_state_changed', onState);
          resolve(shown);
        };
        const onState = (state: string) => {
          if (state === 'opened') sawOpen = true;
          if (state === 'closed') finish(true);
          else if (state === 'failed') finish(false);
        };
        const safetyTimer = window.setTimeout(() => finish(sawOpen), 45_000);
        hb.advertisement?.on?.('interstitial_state_changed', onState);
        try {
          hb.advertisement?.showInterstitial(placement);
        } catch {
          finish(false);
        }
      });
    }

    const now = performance.now();
    if (!force && now - this.lastInterstitialAt < this.interstitialCooldownMs) {
      return false;
    }
    this.lastInterstitialAt = now;
    this.telemetry.interstitialRequests += 1;

    if (!this.sdk?.ads?.requestInterstitialAd) {
      return false;
    }

    try {
      await this.sdk.ads.requestInterstitialAd();
      return true;
    } catch {
      return false;
    }
  }

  public async requestRewardedOptIn(rewardId: string): Promise<boolean> {
    this.telemetry.rewardedRequests += 1;

    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      if (!hb?.advertisement?.showRewarded || !hb.advertisement.isRewardedSupported) {
        return false;
      }

      return new Promise<boolean>((resolve) => {
        let settled = false;
        let earned = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(safetyTimer);
          hb.advertisement?.off?.('rewarded_state_changed', onState);
          if (earned) {
            this.telemetry.rewardedEarned += 1;
          }
          resolve(earned);
        };
        const onState = (state: string) => {
          if (state === 'rewarded') {
            earned = true;
          } else if (state === 'closed' || state === 'failed') {
            finish();
          }
        };
        const safetyTimer = window.setTimeout(() => finish(), 90_000);
        hb.advertisement?.on?.('rewarded_state_changed', onState);
        try {
          hb.advertisement?.showRewarded(rewardId);
        } catch {
          finish();
        }
      });
    }

    if (!this.sdk?.ads?.requestRewardedAd) {
      if (!this.inPlayablesEnv) {
        this.telemetry.rewardedEarned += 1;
        return true;
      }
      return false;
    }

    try {
      const earned = Boolean(await this.sdk.ads.requestRewardedAd(rewardId));
      if (earned) {
        this.telemetry.rewardedEarned += 1;
      }
      return earned;
    } catch {
      return false;
    }
  }

  public logCoreEvent(
    eventName: string,
    params?: Record<string, number | boolean | string>
  ): void {
    this.telemetry.events.push({
      name: eventName,
      ts: Math.round(performance.now() - this.telemetry.bootTimestampMs),
      params,
    });
    if (this.telemetry.events.length > 200) {
      this.telemetry.events.shift();
    }

    if (IS_MULTI_TARGET) {
      const hb = this.getHostBridge();
      if (hb?.platform?.sendMessage) {
        const levelVal = params?.stage ?? params?.sector ?? params?.wing ?? params?.chapter ?? params?.level;
        const msgOpts = levelVal !== undefined ? { level: String(levelVal) } : undefined;
        if (eventName === 'run_start' || eventName === 'stage_start' || eventName === 'chapter_start') {
          void hb.platform.sendMessage('level_started', msgOpts).catch(() => undefined);
        } else if (
          eventName === 'stage_clear' ||
          eventName === 'sector_clear' ||
          eventName === 'wing_unlocked' ||
          eventName === 'chapter_clear'
        ) {
          void hb.platform.sendMessage('level_completed', msgOpts).catch(() => undefined);
        } else if (eventName === 'run_end' || eventName === 'stage_failed' || eventName === 'keep_breached') {
          void hb.platform.sendMessage('level_failed', msgOpts).catch(() => undefined);
        } else if (eventName === 'boss_defeated' || eventName === 'prestige') {
          void hb.platform.sendMessage('player_got_achievement').catch(() => undefined);
        }
      }
      if (hb?.analytics?.send) {
        try {
          hb.analytics.send(eventName, params);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (this.sdk?.events?.logCoreEvent) {
      void this.sdk.events.logCoreEvent(eventName, params).catch(() => undefined);
    }
  }

  public setTelemetryState(key: string, value: number | string | boolean): void {
    this.telemetry.customState[key] = value;
  }

  public logError(): void {
    if (IS_MULTI_TARGET) return;
    try {
      this.sdk?.health?.logError();
    } catch {
      // ignore
    }
  }

  public logWarning(): void {
    if (IS_MULTI_TARGET) return;
    try {
      this.sdk?.health?.logWarning();
    } catch {
      // ignore
    }
  }
}
