---
name: dual-target-playgama-youtube
description: >-
  Use when exporting a YouTube Playables Phaser 3 game for multi-platform web
  distribution with Playgama Bridge v2 (Playgama, CrazyGames, Poki, MSN, Yandex)
  while preserving 100% zero-leakage YouTube Playables SDK v1 sandbox purity.
version: 1.0.0
author: skill-librarian
tags: playgama, youtube-playables, multi-platform, dual-target, vite, tree-shaking, monetization, certification
---

# Dual-Target YouTube Playables + Playgama Bridge v2 Export Pattern

## Root Cause / Core Principle
YouTube Playables strictly prohibits third-party SDKs and external network calls inside its submitted ZIP (`bundle.zip`), whereas Playgama's multi-platform distributor network (20+ portals including Playgama, CrazyGames, Poki, MSN, Yandex, Y8, TikTok) requires Playgama Bridge v2 (`playgama-bridge.js` + `playgama-bridge-config.json`) loaded as the first blocking `<script>` in `<head>` with zero pre-init loading screens.

Shipping both targets from a single codebase without leakage requires **compile-time dead-code elimination** and **separate build outputs**:
1. `dist/` (`PLAYGAMA_BUILD !== '1'`, `__BUILD_TARGET__ = 'yt'`) -> pure YouTube Playables SDK v1 bundle (`<slug>-vX.Y.Z-bundle.zip`) with **0 references** to `playgama`.
2. `dist-playgama/` (`PLAYGAMA_BUILD === '1'`, `__BUILD_TARGET__ = 'multi'`) -> full Playgama Bridge v2 bundle (`<slug>-vX.Y.Z-playgama.zip`).

## Concrete Fix / Pattern

### 1. Neutral Identifiers + Compile-Time Folding in `YTGameBridge.ts`
Never name class properties or methods with `playgama` (minifiers preserve class method names even when branches are eliminated). Use a neutral compile-time guard:
```ts
declare const __BUILD_TARGET__: 'yt' | 'multi' | undefined;
const IS_MULTI_TARGET =
  typeof __BUILD_TARGET__ !== 'undefined' && __BUILD_TARGET__ === 'multi';
```
Inside `if (IS_MULTI_TARGET)`:
- Call `await window.bridge.initialize()` **before** accessing `bridge.platform` or `bridge.storage` (v2.5+ getters log `SDK_NOT_INITIALIZED` if read early).
- Subscribe to `bridge.platform.on('audio_state_changed', ...)` and `bridge.platform.on('pause_state_changed', ...)`, and immediately apply initial `isAudioEnabled` / `isPaused`.
- Read `bridge.platform.language` and load/save strictly through `bridge.storage.get([key])` / `bridge.storage.set([key], [json])` (never `localStorage`).
- Report `bridge.setGameLoadingProgress(percent)` (`25 -> 55 -> 80 -> 90 -> 100`) and call `bridge.platform.sendMessage('game_ready')` only once the interactive canvas is painted.
- Call `bridge.advertisement.showInterstitial(placement)` at natural transitions **without** a competing game-side cooldown timer (Bridge manages platform intervals).
- Grant rewarded ad rewards **strictly ONLY** when `rewarded_state_changed` emits `'rewarded'` (never on `'closed'`), and hide rewarded UI when `!bridge.isRewardedSupported`.
- Submit scores to `bridge.leaderboards.setScore('main', score)` when `bridge.leaderboards.type !== 'not_available'`.

### 2. Shared Dual-Target Vite Factory (`tools/vite-dual-target.mjs`)
In `PLAYGAMA_BUILD=1` mode:
- Strip `<script src="https://www.youtube.com/game_api/v1"></script>` and `#boot-splash` in `transformIndexHtml` (`order: 'pre'`).
- Chain `@playgama/bridge/vite` (`playgamaBridge({ mode: 'cdn' })`), which prepends the CDN script + local `./playgama-bridge.js` fallback and emits `./playgama-bridge.js`.
- Emit `./playgama-bridge-config.json` with `advertisement` placements and `leaderboards: [{ id: 'main', isMain: true }]`.

### 3. Mandatory Startup Order Branch in `src/main.ts`
- On `bridge.isMultiPlatformTarget`: `await initPromise` before mounting Phaser so nothing draws prior to `bridge.initialize()`.
- On YouTube target: wait for `window.load` + `80ms` grace timer, call `bridge.notifyFirstFrameReady()` outside `rAF`, wait for non-zero `#game-root`, then mount Phaser.

## Common Mistakes
- Naming helper methods `isPlaygamaTarget` or `bindPlaygamaCallbacks` -> leaves `playgama` strings in minified YouTube `dist/`.
- Accessing `window.bridge.platform` or `window.bridge.storage` before `bridge.initialize()` resolves -> triggers `Before using the SDK you must initialize it` console errors.
- Passing `receiver` instead of `target` in `Reflect.get(target, prop, target)` when wrapping Playgama Bridge v2.5.4 in a test Proxy -> throws `TypeError: Cannot read private member #pd`.
- Keeping a custom `#boot-splash` HTML overlay or game-side interstitial cooldown timer on Playgama builds -> violates Playgama moderation guidelines.

## Verification
Run both certification suites back-to-back for every game:
```bash
npm run certify -- <game-slug>
npm run playgama -- <game-slug>
```
Confirm:
- YouTube certification: `PASS (27/27)`
- Playgama certification: `PASS (16/16)` including `yt-bundle-zero-playgama-leakage` (`0 references to playgama in dist/`), `pg-live-initialized`, `pg-live-game-ready-after-init`, `pg-live-storage-api-only`, `pg-live-pause-resume-events`, `pg-live-audio-mute-events`, and `pg-live-zero-errors`.
