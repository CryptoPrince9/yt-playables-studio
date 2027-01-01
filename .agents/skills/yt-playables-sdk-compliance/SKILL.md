---
name: yt-playables-sdk-compliance
description: >-
  Use when integrating, auditing, or debugging the YouTube Playables SDK v1
  (ytgame), cloud saves, pause/resume, audio mute, score sync, or bundle
  certification failures.
version: 1.0.0
author: pm-director
tags: youtube-playables, sdk, certification, ytgame
---

# YouTube Playables SDK v1 Compliance

## Core Principle
Google's YouTube Playables review rejects any single `MUST` violation. Always route every platform call through `src/yt/YTGameBridge.ts` and never bypass it with raw browser APIs.

## Non-Negotiable Rules
1. **SDK Script Order:** In `index.html`, `<script src="https://www.youtube.com/game_api/v1"></script>` MUST be the **first** `<script>` tag and MUST NOT have `async` or `defer`.
2. **Readiness Sequence:** Call `firstFrameReady()` when the initial frame renders, and `gameReady()` **only** once the player can genuinely interact (menu/play button active; target < 5,000 ms). Never call `gameReady()` behind a spinner.
3. **Cloud Save Ordering:** `await ytgame.game.loadData()` MUST finish before calling `saveData()`. Never write to `localStorage` when `ytgame.IN_PLAYABLES_ENV === true`. Keep JSON well-formed UTF-16 (`toWellFormed()`) and < 60 KiB so exit flushes (< 64 KiB cap) always succeed.
4. **Score Integrity:** `ytgame.engagement.sendScore({ value })` MUST be a non-negative safe integer matching the persisted high score.
5. **Pause & Audio Authority:**
   - Freeze loops, physics, timers, input, and audio immediately on `ytgame.system.onPause`; resume ONLY on `onResume`. Save progress on pause.
   - NEVER use `document.addEventListener('visibilitychange', ...)` or `document.hidden`.
   - Initialize audio via `ytgame.system.isAudioEnabled()` and update immediately via `onAudioEnabledChange`. When YouTube mute is ON, output zero audio and never let in-game settings override it. Avoid showing a redundant global mute button.
6. **Locale & Input:** Read locale exclusively from `ytgame.system.getLanguage()` (never `navigator.language`). Support touch + mouse + keyboard; allow `Esc` to close modals without ever calling `event.preventDefault()` on `Escape`.
7. **Bundle Hygiene:** Strictly relative asset paths (`base: './'`), filenames matching `[A-Za-z0-9_.-]` only, zero external URLs/CDNs/analytics, initial load < 15 MiB (target < 3 MiB), max single file < 30 MiB, peak JS heap < 512 MB.

## Common Mistakes
- Marking the SDK `<script>` with `async` or `defer` -> fails Test Suite load-order check.
- Using Phaser's default visibility blur handler without disabling/guarding -> verify `visibilitychange` is never registered by app code.
- Saving before `loadData()` resolves -> overwrites existing player progress and rejects in Playables.

## Verification
Run the automated static + headless Chromium certification suite:
```bash
npm run certify -- <game-slug>
```
Pass requires `status: "PASS"`, `mustFailures: 0`, `zero-sdk-violations: PASS`, and `zero-external-network-calls: PASS`.
