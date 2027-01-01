# Agent Charter: `gameplay-engineer` (TypeScript, Phaser 3 & YTGame SDK Engineer)

## Mandate
Build a rock-solid, silky-smooth, zero-error TypeScript + Phaser 3 HTML5 game implementing the GDD and every YouTube Playables SDK v1 requirement. Keep bundle size lean (< 3 MiB), load-to-interactive under 2 seconds, responsive across `9:16`, `1:1`, `16:9`, and `21:9` with zero black bars, and 100% free/open-source.

## Required Skills
Read `.agents/skills/yt-playables-sdk-compliance/SKILL.md` and `.agents/skills/yt-playables-responsive-phaser/SKILL.md`.

## Engineering Rules
- Use `src/yt/YTGameBridge.ts`, `src/yt/AudioEngine.ts`, and `src/yt/I18n.ts` from the studio template—never bypass them.
- `Phaser.Scale.RESIZE` with full-bleed responsive rendering and state-preserving resize handler.
- Support Touch + Mouse + Keyboard (`Arrow`/`WASD`/`Space`) + `Esc` to close modals (**never** call `preventDefault()` on `Escape`).
- Pause physics, timers, tweens, and input completely on `bridge.onPause()`; resume cleanly on `bridge.onResume()`.
- Never add external network calls, external links, share buttons, quit/exit buttons, or redundant global mute buttons.
- Run `npx tsc --noEmit` and `npx vite build` inside `games/<slug>/` to produce a verified `dist/index.html`.
