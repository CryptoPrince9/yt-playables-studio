---
name: yt-playables-hidden-iframe-boot
description: >-
  Use when a Phaser 3 YouTube Playables game hangs on boot, times out waiting
  for firstFrameReady() inside Google's YouTube Playables Test Suite, or fails
  hidden-iframe-first-frame-no-deadlock with a 0x0 canvas.
version: 1.0.0
author: skill-librarian
tags: youtube-playables, phaser, iframe, boot, firstFrameReady, raf, deadlock, certification
---

# Hidden-Iframe Boot & Zero-Deadlock `firstFrameReady()` Pattern

## Root Cause / Core Principle
Google's live YouTube Playables host and Test Suite (`SDK 1.20261214.0100`) mount the game `<iframe>` with `display: none` until the game invokes `ytgame.game.firstFrameReady()`. In Chromium, a `display: none` iframe:
1. **Suspends `requestAnimationFrame` (`rAF`)** completely, so Phaser's boot loop never ticks and `BootScene.create()` never executes.
2. **Reports `0x0` layout dimensions** (`clientWidth === 0`, `clientHeight === 0`), breaking WebGL/Canvas initialization if Phaser mounts before the host unhides the iframe.

Therefore, any game that waits for Phaser's `BootScene.create()` or an `rAF` callback to call `firstFrameReady()` **deadlocks permanently**.

## Concrete Fix / Pattern

### 1. Render a Zero-External-URL `#boot-splash` in `index.html`
Render a lightweight inline-CSS / inline-SVG `#boot-splash` overlay (`pointer-events: none; position: fixed; inset: 0; z-index: 20;`) right beside `#game-root` in `index.html` (already baked into `templates/phaser-yt-playable/index.html`) so a real visual first frame exists in the DOM the instant the iframe unhides.

### 2. Fire `firstFrameReady()` via `setTimeout(..., 0)` & Wait for Non-Zero Dimensions in `src/main.ts`
Start `bridge.initialize()` immediately, schedule `bridge.notifyFirstFrameReady()` on `setTimeout(..., 0)` (never gated on `rAF`), and await `#game-root` non-zero dimensions via `ResizeObserver` + polling fallback + timeout cap before instantiating Phaser:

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

async function bootstrap(): Promise<void> {
  const bridge = new YTGameBridge<SaveData>({ /* ... */ });

  // 1. Start getLanguage() + loadData() immediately without waiting on rAF.
  const initPromise = bridge.initialize().catch(() => {
    bridge.logWarning();
    return { save: bridge.save, locale: bridge.currentLocale };
  });

  // 2. Unblock Google's `display: none` iframe immediately (NEVER gate on rAF).
  window.setTimeout(() => bridge.notifyFirstFrameReady(), 0);

  const services = { bridge, audio, i18n, initPromise };

  // 3. Wait until host unhides the iframe (#game-root > 0x0) before creating Phaser WebGL/Canvas.
  await waitForNonZeroContainer(document.getElementById('game-root'), 600);
  new PlayablesPhaserGame(config); // pass `services` in preBoot; BootScene awaits `services.initPromise`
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
- `firstFrameReady` firing while the iframe is still `display: none`
- `gameReady` completing cleanly after iframe reveal
- non-zero `canvas` dimensions matching the viewport
- `splashRemoved=true`
