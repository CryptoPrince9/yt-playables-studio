---
name: phaser-yt-visibility-isolation
description: >-
  Use when bootstrapping a Phaser 3 YouTube Playables game or fixing
  PAGE_VISIBILITY_API_USED, ESC_PREVENT_DEFAULT, or competing Phaser
  WebAudioSoundManager pause/mute bugs during YouTube Playables certification.
version: 1.0.0
author: skill-librarian
tags: phaser, youtube-playables, visibilitychange, audio, keyboard, certification
---

# Phaser 3 Visibility, Audio & Escape Isolation for YouTube Playables

## Root Cause / Core Principle
Stock `Phaser.Game.prototype.start()` unconditionally invokes `Phaser.Core.VisibilityHandler(this)`, which registers `document.addEventListener('visibilitychange', ...)` plus `blur`/`focus` listeners. In YouTube Playables, **any** `visibilitychange` listener violates SDK compliance (`PAGE_VISIBILITY_API_USED`) because pause/resume MUST be controlled exclusively by `ytgame.system.onPause` and `ytgame.system.onResume`.

Similarly, Phaser's default `WebAudioSoundManager` instantiates its own `AudioContext` and attaches `BLUR`/`FOCUS`/`VISIBLE` audio handlers that bypass `ytgame.system.isAudioEnabled()`, while Phaser's keyboard capture calls `event.preventDefault()` on captured keys—triggering `ESC_PREVENT_DEFAULT` if `Escape` is ever captured.

## Concrete Fix / Pattern
Apply all three isolation guards in `src/main.ts`:

```ts
import Phaser from 'phaser';

/**
 * Custom Phaser.Game subclass for YouTube Playables compliance:
 * omits Phaser's default VisibilityHandler so pause/resume is governed
 * exclusively by ytgame.system.onPause / ytgame.system.onResume.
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

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  // 1. Disable Phaser's built-in AudioContext & blur/visible audio handlers;
  //    route 100% of audio through ProceduralAudioEngine + YTGameBridge.
  audio: {
    noAudio: true,
  },
  input: {
    activePointers: 3,
    keyboard: {
      // 2. Explicitly whitelist gameplay keys ONLY — NEVER include KeyCodes.ESC.
      capture: [
        Phaser.Input.Keyboard.KeyCodes.SPACE,
        Phaser.Input.Keyboard.KeyCodes.UP,
        Phaser.Input.Keyboard.KeyCodes.DOWN,
        Phaser.Input.Keyboard.KeyCodes.LEFT,
        Phaser.Input.Keyboard.KeyCodes.RIGHT,
      ],
    },
  },
  // ...scale, scene, callbacks
};

// 3. Instantiate PlayablesPhaserGame instead of new Phaser.Game(config).
new PlayablesPhaserGame(config);
```

When listening to `Escape` to dismiss in-game modals, use a plain `keydown` listener (`this.input.keyboard?.on('keydown-ESC', ...)` or `window.addEventListener('keydown', ...)`) and **never** call `event.preventDefault()` or `keyboard.addCapture(Phaser.Input.Keyboard.KeyCodes.ESC)`.

## Common Mistakes
- Instantiating `new Phaser.Game(config)` directly and assuming static JS hygiene passes -> fails runtime certification with `PAGE_VISIBILITY_API_USED` because `Phaser.Core.VisibilityHandler` registers `document.addEventListener('visibilitychange', ...)` inside the vendor engine chunk at runtime.
- Calling `super.start()` inside `PlayablesPhaserGame.start()` -> re-invokes `VisibilityHandler(this)` and defeats the override.
- Leaving Phaser's default audio enabled alongside a custom Web Audio engine -> creates a stray `AudioContext` that can unlock or resume independently of `ytgame.system.onAudioEnabledChange`.
- Passing `KeyCodes.ESC` into `input.keyboard.capture` or calling `event.preventDefault()` when closing a modal with `Escape` -> fails YouTube Playables Design Requirements §2 (`ESC_PREVENT_DEFAULT`).

## Verification
Run the full static + headless Chromium certification suite:
```bash
npm run certify -- <game-slug>
```
Confirm all of the following pass with zero violations:
- `zero-sdk-violations`: `PASS` (specifically zero `PAGE_VISIBILITY_API_USED` and zero `ESC_PREVENT_DEFAULT` entries).
- `pause-resume-registered` & `pause-resume-behavior`: `PASS` via `ytgame.system.onPause`/`onResume` only.
- `audio-listener-registered` & `audio-mute-compliance`: `PASS` with `ProceduralAudioEngine` as the sole audio output.
