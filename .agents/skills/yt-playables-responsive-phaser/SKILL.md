---
name: yt-playables-responsive-phaser
description: >-
  Use when building or fixing responsive Phaser 3 layouts across 9:16 portrait,
  1:1 square, 16:9 desktop, and 21:9 ultrawide without black bars or state loss.
version: 1.0.0
author: gameplay-engineer
tags: phaser, responsive, viewport, aspect-ratio, ui
---

# Responsive Phaser 3 Architecture for YouTube Playables

## Core Principle
YouTube Playables runs inside mobile portrait feeds (`9:16`), tablet/square embeds (`1:1`, `3:4`), and desktop widescreen/ultrawide viewports (`16:9`, `21:9`, `32:9`). Desktop Playables MUST NOT show black or blurred sidebars, and resizing MUST preserve active gameplay state without restarting.

## Implementation Recipe
1. **Use `Phaser.Scale.RESIZE`:**
   ```ts
   scale: {
     mode: Phaser.Scale.RESIZE,
     autoCenter: Phaser.Scale.NO_CENTER,
     width: '100%',
     height: '100%',
   }
   ```
2. **Full-Bleed Procedural Backdrop:** Always size/tile the background layer to `(scale.width, scale.height)` on every `resize` event so zero empty bars ever appear at any aspect ratio.
3. **Safe-Area Playfield + Adaptive HUD Anchors:**
   - Compute a safe playfield rectangle (`safeTop` ≥ 56 px to stay clear of YouTube Playables top overlay chrome!) on every resize.
   - Anchor HUD elements to viewport corners/edges with proportional clamping (`Math.min(width, height)` for font/button scaling, enforcing ≥ 44×44 px tap targets and WCAG AA contrast).
   - Never place in-game icons resembling close (`X`), mute, or overflow menu buttons near the top corners where YouTube renders its native controls.
4. **State-Preserving Resize Handler:** Subscribe to `this.scale.on('resize', this.handleResize, this)` in every scene, reposition UI/cameras cleanly, clamp entity coordinates inside new world bounds, and unsubscribe on scene `shutdown`.
5. **Never Lock Orientation:** Do not call `screen.orientation.lock()` or render "Please rotate your device" blockers.

## Verification
Run `npm run certify -- <slug>` and confirm:
- `responsive-all-aspects-no-black-bars` is `PASS` across `390x844`, `640x640`, `1280x720`, and `1680x720`.
- Inspect `games/<slug>/artifacts/screenshots/verify-*.png` to confirm legible text, zero clipping, and zero black/blurred sidebars.
