/**
 * Faithful YouTube Playables SDK v1 Mock & Audit Spy.
 * Injected into Playwright headless Chrome before any game script executes
 * (replacing https://www.youtube.com/game_api/v1) so every official Google
 * integration, cloud-save, audio, pause/resume, and monetization invariant
 * can be verified automatically offline with zero external network traffic.
 */
(function initYtGameMock() {
  if (window.__YTGAME_MOCK_INSTALLED__) return;
  window.__YTGAME_MOCK_INSTALLED__ = true;

  const pauseCallbacks = [];
  const resumeCallbacks = [];
  const audioCallbacks = [];

  const audit = {
    sdkInstalledAt: performance.now(),
    calls: [],
    violations: [],
    firstFrameReadyAt: null,
    gameReadyAt: null,
    loadDataCompleted: false,
    loadDataCount: 0,
    saveDataCount: 0,
    lastSavedData: '',
    lastSavedBytes: 0,
    scoresSent: [],
    interstitialCalls: 0,
    rewardedCalls: [],
    coreEvents: [],
    healthErrors: 0,
    healthWarnings: 0,
    audioEnabled: true,
    paused: false,
    locale: 'en-US',
    localStorageWritesWhileInEnv: 0,
    visibilityListenersAdded: 0,
    escPreventDefaultDetected: false,
    rewardedNextResult: true,
  };

  function record(api, detail) {
    audit.calls.push({
      api,
      ts: Math.round(performance.now() - audit.sdkInstalledAt),
      detail: detail ?? null,
    });
  }

  function violate(code, message) {
    audit.violations.push({
      code,
      message,
      ts: Math.round(performance.now() - audit.sdkInstalledAt),
    });
  }

  function isWellFormedUtf16(str) {
    if (typeof str.isWellFormed === 'function') {
      return str.isWellFormed();
    }
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) {
        const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
        if (next < 0xdc00 || next > 0xdfff) return false;
        i++;
      } else if (c >= 0xdc00 && c <= 0xdfff) {
        return false;
      }
    }
    return true;
  }

  // Spy on forbidden localStorage writes when IN_PLAYABLES_ENV is true
  try {
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function patchedSetItem(key, val) {
      if (this === window.localStorage && window.ytgame?.IN_PLAYABLES_ENV) {
        audit.localStorageWritesWhileInEnv += 1;
        violate(
          'LOCALSTORAGE_IN_PLAYABLES',
          `Game wrote to localStorage ("${String(key)}") while IN_PLAYABLES_ENV is true. Use ytgame.game.saveData() only.`
        );
      }
      return origSetItem.call(this, key, val);
    };
  } catch {
    // ignore in restricted contexts
  }

  // Spy on forbidden Page Visibility API listeners
  try {
    const origDocAdd = Document.prototype.addEventListener;
    Document.prototype.addEventListener = function patchedAdd(type, listener, options) {
      if (type === 'visibilitychange') {
        audit.visibilityListenersAdded += 1;
        violate(
          'PAGE_VISIBILITY_API_USED',
          'Game registered a document visibilitychange listener. YouTube Playables MUST use ytgame.system.onPause/onResume only.'
        );
      }
      return origDocAdd.call(this, type, listener, options);
    };
  } catch {
    // ignore
  }

  // Spy on Esc key preventDefault() (forbidden by Design Requirements §2)
  window.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'Escape') {
        queueMicrotask(() => {
          if (ev.defaultPrevented) {
            audit.escPreventDefaultDetected = true;
            violate(
              'ESC_PREVENT_DEFAULT',
              'Game called preventDefault() on Escape keydown event (prohibited by YouTube Playables Design Requirements).'
            );
          }
        });
      }
    },
    false
  );

  class SdkError extends Error {
    constructor(errorType, message) {
      super(message);
      this.name = 'SdkError';
      this.errorType = errorType;
    }
  }

  const SdkErrorType = Object.freeze({
    API_UNAVAILABLE: 'API_UNAVAILABLE',
    INVALID_PARAMS: 'INVALID_PARAMS',
    RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
    SIZE_LIMIT_EXCEEDED: 'SIZE_LIMIT_EXCEEDED',
    UNKNOWN: 'UNKNOWN',
  });

  const ContentType = Object.freeze({
    PLAYABLE: 'PLAYABLE',
    VIDEO: 'VIDEO',
  });

  window.ytgame = Object.freeze({
    IN_PLAYABLES_ENV: true,
    SDK_VERSION: '1.0.0-studio-mock',
    SdkError,
    SdkErrorType,
    game: {
      firstFrameReady() {
        record('game.firstFrameReady');
        if (audit.firstFrameReadyAt === null) {
          audit.firstFrameReadyAt = Math.round(performance.now() - audit.sdkInstalledAt);
        }
      },
      gameReady() {
        record('game.gameReady');
        if (audit.firstFrameReadyAt === null) {
          violate(
            'GAME_READY_BEFORE_FIRST_FRAME',
            'ytgame.game.gameReady() was called before ytgame.game.firstFrameReady().'
          );
        }
        if (audit.gameReadyAt === null) {
          audit.gameReadyAt = Math.round(performance.now() - audit.sdkInstalledAt);
        }
      },
      async loadData() {
        record('game.loadData');
        audit.loadDataCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        audit.loadDataCompleted = true;
        return audit.lastSavedData;
      },
      async saveData(data) {
        record('game.saveData', { length: typeof data === 'string' ? data.length : -1 });
        if (!audit.loadDataCompleted) {
          violate(
            'SAVE_BEFORE_LOAD',
            'ytgame.game.saveData() was called before ytgame.game.loadData() completed.'
          );
          throw new SdkError(SdkErrorType.API_UNAVAILABLE, 'saveData called before loadData');
        }
        if (typeof data !== 'string') {
          violate('INVALID_SAVE_TYPE', 'saveData parameter must be a string.');
          throw new SdkError(SdkErrorType.INVALID_PARAMS, 'data must be string');
        }
        if (!isWellFormedUtf16(data)) {
          violate('INVALID_UTF16_SAVE', 'saveData payload contains lone UTF-16 surrogates.');
          throw new SdkError(SdkErrorType.INVALID_PARAMS, 'invalid UTF-16');
        }
        const bytes = new TextEncoder().encode(data).byteLength;
        if (bytes > 3 * 1024 * 1024) {
          violate('SAVE_SIZE_EXCEEDED', `saveData exceeded 3 MiB limit (${bytes} bytes).`);
          throw new SdkError(SdkErrorType.SIZE_LIMIT_EXCEEDED, 'saveData > 3 MiB');
        }
        audit.saveDataCount += 1;
        audit.lastSavedData = data;
        audit.lastSavedBytes = bytes;
      },
    },
    engagement: {
      ContentType,
      async sendScore(score) {
        record('engagement.sendScore', score);
        if (
          !score ||
          typeof score.value !== 'number' ||
          !Number.isInteger(score.value) ||
          score.value > Number.MAX_SAFE_INTEGER ||
          score.value < 0
        ) {
          violate(
            'INVALID_SCORE',
            `sendScore requires non-negative safe integer; received ${JSON.stringify(score)}`
          );
          throw new SdkError(SdkErrorType.INVALID_PARAMS, 'invalid score');
        }
        audit.scoresSent.push(score.value);
      },
      async openYTContent(content) {
        record('engagement.openYTContent', content);
      },
    },
    system: {
      async getLanguage() {
        record('system.getLanguage');
        return audit.locale;
      },
      isAudioEnabled() {
        record('system.isAudioEnabled');
        return audit.audioEnabled;
      },
      onAudioEnabledChange(cb) {
        record('system.onAudioEnabledChange.register');
        if (typeof cb === 'function') audioCallbacks.push(cb);
        return () => {
          const idx = audioCallbacks.indexOf(cb);
          if (idx >= 0) audioCallbacks.splice(idx, 1);
        };
      },
      onPause(cb) {
        record('system.onPause.register');
        if (typeof cb === 'function') pauseCallbacks.push(cb);
        return () => {
          const idx = pauseCallbacks.indexOf(cb);
          if (idx >= 0) pauseCallbacks.splice(idx, 1);
        };
      },
      onResume(cb) {
        record('system.onResume.register');
        if (typeof cb === 'function') resumeCallbacks.push(cb);
        return () => {
          const idx = resumeCallbacks.indexOf(cb);
          if (idx >= 0) resumeCallbacks.splice(idx, 1);
        };
      },
    },
    ads: {
      async requestInterstitialAd() {
        record('ads.requestInterstitialAd');
        audit.interstitialCalls += 1;
        // Simulate YouTube ad lifecycle: pause -> ad -> resume
        window.__YTGAME_MOCK_CTRL__.triggerPause();
        await new Promise((r) => setTimeout(r, 80));
        window.__YTGAME_MOCK_CTRL__.triggerResume();
      },
      async requestRewardedAd(rewardId) {
        record('ads.requestRewardedAd', { rewardId });
        if (typeof rewardId !== 'string' || rewardId.trim().length === 0) {
          violate('INVALID_REWARD_ID', 'requestRewardedAd requires a non-empty string rewardId.');
          throw new SdkError(SdkErrorType.INVALID_PARAMS, 'rewardId required');
        }
        audit.rewardedCalls.push(rewardId);
        window.__YTGAME_MOCK_CTRL__.triggerPause();
        await new Promise((r) => setTimeout(r, 80));
        window.__YTGAME_MOCK_CTRL__.triggerResume();
        return audit.rewardedNextResult;
      },
    },
    events: {
      async logCoreEvent(eventName, params) {
        record('events.logCoreEvent', { eventName, params });
        audit.coreEvents.push({ eventName, params: params ?? {} });
      },
    },
    health: {
      logError() {
        record('health.logError');
        audit.healthErrors += 1;
      },
      logWarning() {
        record('health.logWarning');
        audit.healthWarnings += 1;
      },
    },
  });

  window.__YTGAME_MOCK_CTRL__ = {
    getAudit: () => ({
      ...audit,
      pauseListenerCount: pauseCallbacks.length,
      resumeListenerCount: resumeCallbacks.length,
      audioListenerCount: audioCallbacks.length,
    }),
    triggerPause() {
      audit.paused = true;
      for (const cb of [...pauseCallbacks]) cb();
    },
    triggerResume() {
      audit.paused = false;
      for (const cb of [...resumeCallbacks]) cb();
    },
    setAudioEnabled(enabled) {
      audit.audioEnabled = Boolean(enabled);
      for (const cb of [...audioCallbacks]) cb(audit.audioEnabled);
    },
    setLocale(locale) {
      audit.locale = locale;
    },
    setSavedData(str) {
      audit.lastSavedData = str;
    },
    setRewardedResult(val) {
      audit.rewardedNextResult = Boolean(val);
    },
  };
})();
