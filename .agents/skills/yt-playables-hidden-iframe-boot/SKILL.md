---
name: yt-playables-hidden-iframe-boot
description: >-
  Use when a Phaser 3 YouTube Playables game hangs on boot, times out waiting
  for firstFrameReady() inside Google's YouTube Playables Test Suite, or fails
  hidden-iframe-first-frame-no-deadlock with a 0x0 canvas.
version: 1.1.0
author: skill-librarian
tags: youtube-playables, phaser, iframe, boot, firstFrameReady, raf, deadlock, handshake, certification
---

# Hidden-Iframe Boot & Zero-Deadlock `firstFrameReady()` Pattern

## Root Cause / Core Principle
Google's live YouTube Playables host and Test Suite (`SDK 1.20261214.0100`) mount the game `<iframe>` with `display: none` until the game invokes `ytgame.game.firstFrameReady()`. Two interacting failure modes happen in production:
1. **Hidden-iframe `rAF` deadlock:** In Chromium, a `display: none` iframe completely **suspends `requestAnimationFrame` (`rAF`)** (so Phaser's boot loop never ticks) and reports **`0x0` layout dimensions** (`clientWidth === 0`, `clientHeight === 0`), breaking WebGL/Canvas initialization if Phaser mounts before the host unhides the iframe.
2. **Early `firstFrameReady()` handshake race:** Calling `ytgame.game.firstFrameReady()` too early (e.g., synchronously on script evaluation or inside `setTimeout(..., 0)` before `window.load` settles) can fire 1–5 ms *before* the parent Test Suite finishes its `Loaded SDK version` handshake, causing Google's Test Suite to drop or ignore the `firstFrameReady` event and fail **`firstFrameReady called before gameReady`** even though `firstFrameReady()` ran first in JS.

Therefore, games must: (a) never wait for `rAF` or Phaser `BootScene.create()` to call `firstFrameReady()`, AND (b) wait for `window.load` + a brief `80ms` grace timer before invoking `bridge.notifyFirstFrameReady()` and mounting Phaser.

## Concrete Fix / Pattern

### 1. Render a Zero-External-URL `#boot-splash` in `index.html`
Render a lightweight inline-CSS / inline-SVG `#boot-splash` overlay (`pointer-events: none; position: fixed; inset: 0; z-index: 20;`) right beside `#game-root` in `index.html` (already baked into `templates/phaser-yt-playable/index.html`) so a real visual first frame exists in the DOM the instant the iframe unhides.

### 2. Wait for `window.load` + `80ms` Handshake Window, Fire `firstFrameReady()`, Then Await Non-Zero Container in `src/main.ts`
Start `bridge.initialize()` immediately, wait for `document.readyState === 'complete'` (or `window.addEventListener('load', ..., { once: true })`), fire `bridge.notifyFirstFrameReady()` after an `80ms` non-rAF `setTimeout`, and await `#game-root` non-zero dimensions via `ResizeObserver` + polling fallback + timeout cap before instantiating Phaser:

```ts
function waitForNonZeroContainer(el: HTMLElement | null, maxWaitMs = 600): Promise<void> {
  if (!el || (el.clientWidth > 0 && el.clientHeight > 0)) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    let pollTimer: number | null = null;
    let fallbackTimer: number | null = null;
    let observer: ResizeObserver | null = null;

    const done = (): void => {
      if (settled) return;
      settled = true;
      observer?.disconnect();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      resolve();
    };

    const checkSize = (): void => {
      if (el.clientWidth > 0 && el.clientHeight > 0) done();
      else if (!settled) pollTimer = window.setTimeout(checkSize, 30);
    };

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (el.clientWidth > 0 && el.clientHeight > 0) done();
      });
      observer.observe(el);
    }

    pollTimer = window.setTimeout(checkSize, 30);
    fallbackTimer = window.setTimeout(done, maxWaitMs);
  });
}

function bootstrap(): void {
  const bridge = new YTGameBridge<SaveData>({ /* ... */ });

  // 1. Start getLanguage() + loadData() immediately without waiting on rAF.
  const initPromise = bridge.initialize().catch(() => {
    bridge.logWarning();
    return { save: bridge.save, locale: bridge.currentLocale };
  });

  const services = { bridge, audio, i18n, initPromise };

  const bootPhaser = (): void => {
    // 2. Emit firstFrameReady outside rAF after an 80ms grace window so YouTube's
    // parent-frame SDK handshake ("Loaded SDK version") completes first, while still
    // unblocking display:none iframes immediately.
    window.setTimeout(() => {
      bridge.notifyFirstFrameReady();
      // 3. Wait until host unhides the iframe (#game-root > 0x0) before creating Phaser WebGL/Canvas.
      void waitForNonZeroContainer(document.getElementById('game-root'), 600).then(() => {
        new PlayablesPhaserGame(config); // pass `services` in preBoot; BootScene awaits `services.initPromise`
      });
    }, 80);
  };

  if (document.readyState === 'complete') {
    bootPhaser();
  } else {
    window.addEventListener('load', bootPhaser, { once: true });
  }
}
```

### 3. Remove `#boot-splash` Right Before `notifyGameReady()`
In the interactive entry scene (`GameScene.create()`), once the canvas and title Play button are live, remove `#boot-splash` immediately before signaling interactive readiness:

```ts
this.enterTitleMode();
document.getElementById('boot-splash')?.remove();
this.bridge.notifyGameReady();
```

## Common Mistakes
- Calling `firstFrameReady()` only inside `BootScene.create()`, `preload()`, or `requestAnimationFrame(...)` -> permanent hang inside Google's `display: none` Test Suite iframe.
- Calling `firstFrameReady()` synchronously or inside `setTimeout(..., 0)` before `window.load` -> can fire 1–5 ms before the Test Suite finishes its `Loaded SDK version` parent-frame handshake, causing `firstFrameReady called before gameReady` to fail intermittently on fast CDNs/caches.
- Instantiating `new Phaser.Game(config)` immediately before `#game-root` has non-zero dimensions -> Phaser creates a `0x0` WebGL/Canvas framebuffer or throws framebuffer errors on reveal.
- Relying solely on `ResizeObserver` without a `setTimeout` polling + `maxWaitMs` fallback -> can stall in headless or unusual iframe reveal sequences.
- Forgetting to remove `#boot-splash` before `notifyGameReady()` -> obscures the live Phaser title screen or fails certification splash-removal checks.
- Adding external fonts, images, or CDN assets inside `#boot-splash` -> violates zero external network calls; use inline CSS + inline SVG only.

## Verification
Run the studio certification harness (which simulates Google's `display: none` iframe host):
```bash
npm run certify -- <game-slug>
```
Confirm `status: "PASS"` with `0` MUST failures and verify the `hidden-iframe-first-frame-no-deadlock` check passes with:
- `firstFrameReady` firing while the iframe is still `display: none` (after `window.load` + `80ms` handshake window)
- `gameReady` completing cleanly after iframe reveal (`< 5s`)
- non-zero `canvas` dimensions matching the viewport
- `splashRemoved=true`
