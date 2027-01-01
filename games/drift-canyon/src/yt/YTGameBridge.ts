/**
 * Production YouTube Playables SDK v1 Bridge.
 * Enforces every Google Playables integration & monetization requirement:
 * - Strict firstFrameReady() -> gameReady() ordering (idempotent)
 * - Mandatory await loadData() before any saveData()
 * - UTF-16 well-formedness check & < 60 KiB payload cap (safe for 64 KiB exit flush)
 * - Zero localStorage writes when IN_PLAYABLES_ENV is true
 * - Immediate onPause / onResume freeze & save (zero Page Visibility API usage)
 * - Master audio authority via isAudioEnabled / onAudioEnabledChange
 * - Compliant interstitial (natural transitions + cooldown) & strictly opt-in rewarded ads
 * - BCP-47 locale via ytgame.system.getLanguage()
 */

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

declare global {
  interface Window {
    ytgame?: YTGameSdk;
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

const MAX_SAFE_SAVE_BYTES = 60 * 1024; // Keep under 64 KiB YouTube exit-flush ceiling
const LOCAL_FALLBACK_KEY_PREFIX = 'yt_playables_studio_local_';

function sanitizeUtf16(input: string): string {
  const maybeWellFormed = input as string & {
    isWellFormed?: () => boolean;
    toWellFormed?: () => string;
  };
  if (typeof maybeWellFormed.toWellFormed === 'function') {
    return maybeWellFormed.toWellFormed();
  }
  // Strip any lone UTF-16 surrogates safely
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
    this.sdk = typeof window !== 'undefined' ? window.ytgame : undefined;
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

    if (this.sdk?.system) {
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

    this.bindSystemCallbacks();
  }

  public get inPlayablesEnv(): boolean {
    return Boolean(this.sdk?.IN_PLAYABLES_ENV);
  }

  public get isPaused(): boolean {
    return this.paused;
  }

  public get isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  public get currentLocale(): string {
    return this.locale;
  }

  public get save(): Readonly<TSave> {
    return this.currentSave;
  }

  private bindSystemCallbacks(): void {
    if (!this.sdk?.system) return;

    this.sdk.system.onAudioEnabledChange((enabled: boolean) => {
      this.audioEnabled = Boolean(enabled);
      this.telemetry.audioEnabled = this.audioEnabled;
      for (const listener of this.audioListeners) {
        listener(this.audioEnabled);
      }
    });

    this.sdk.system.onPause(() => {
      if (this.paused) return;
      this.paused = true;
      this.telemetry.paused = true;
      // Requirement: SHOULD save user progress when onPause occurs
      if (this.loadCompleted) {
        void this.saveProgress();
      }
      for (const listener of this.pauseListeners) {
        listener();
      }
    });

    this.sdk.system.onResume(() => {
      if (!this.paused) return;
      this.paused = false;
      this.telemetry.paused = false;
      for (const listener of this.resumeListeners) {
        listener();
      }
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

  public notifyFirstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    this.telemetry.firstFrameMs = Math.round(performance.now() - this.telemetry.bootTimestampMs);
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
    try {
      this.sdk?.game.gameReady();
    } catch {
      this.logWarning();
    }
  }

  public async initialize(): Promise<{ save: TSave; locale: string }> {
    // Load language strictly via ytgame.system.getLanguage()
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

    // MUST await loadData() before any saveData() call
    await this.loadProgress();
    return { save: this.currentSave, locale: this.locale };
  }

  private async loadProgress(): Promise<TSave> {
    let rawString = '';
    if (this.inPlayablesEnv && this.sdk?.game?.loadData) {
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
      // Never call saveData before loadData completes!
      return;
    }

    const serialized = sanitizeUtf16(JSON.stringify(this.currentSave));
    const byteLength = new TextEncoder().encode(serialized).byteLength;
    if (byteLength > MAX_SAFE_SAVE_BYTES) {
      this.logWarning();
      return;
    }

    this.saveInFlight = this.saveInFlight.then(async () => {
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

  /**
   * Call ONLY at natural transitions (e.g., level complete or game over).
   * Enforces cooldown so players are never spammed.
   */
  public async requestInterstitialAtTransition(force = false): Promise<boolean> {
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

  /**
   * Call ONLY after explicit proactive player click on a clearly labeled reward button.
   */
  public async requestRewardedOptIn(rewardId: string): Promise<boolean> {
    this.telemetry.rewardedRequests += 1;

    if (!this.sdk?.ads?.requestRewardedAd) {
      // Local dev preview fallback outside Playables sandbox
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
    if (this.sdk?.events?.logCoreEvent) {
      void this.sdk.events.logCoreEvent(eventName, params).catch(() => undefined);
    }
  }

  public setTelemetryState(key: string, value: number | string | boolean): void {
    this.telemetry.customState[key] = value;
  }

  public logError(): void {
    try {
      this.sdk?.health?.logError();
    } catch {
      // ignore
    }
  }

  public logWarning(): void {
    try {
      this.sdk?.health?.logWarning();
    } catch {
      // ignore
    }
  }
}
