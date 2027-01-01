# Sprint Retrospective — Bloom Spire (`v1.0.0`, Studio Game #2)

- **Date:** 2027-01-01
- **Genre:** Hypercasual Simulation / Cozy Hex-Board Botanical Merge-Evolution Tycoon
- **First-Pass Certification:** **PASS (`27/27` checks, `0` MUST failures, `0` SHOULD warnings)**

## Compounding Proof of the Shared Skill System
Studio Game #1 (`Prism Orbit`) uncovered 3 QA compliance bugs and 1 live Google Test Suite `display: none` iframe deadlock, which were distilled into 3 permanent `.agents/skills/` skills (`phaser-yt-visibility-isolation`, `yt-playables-monetization-qa-guards`, `yt-playables-hidden-iframe-boot`) plus template/certifier upgrades.

When building **Studio Game #2 (`Bloom Spire`)**, all 9 shared skills were applied from line 1:
- **0 SDK violations** on Build #1
- **0 `PAGE_VISIBILITY_API_USED` or `ESC_PREVENT_DEFAULT` issues**
- **0 first-shipment interstitial off-by-one errors** (`shipmentsCompleted <= 1` baked in from Stage 2)
- **`hidden-iframe-first-frame-no-deadlock` PASSED on the very first run** (`firstFrameReady` in `371 ms` while `display: none`)

## Visual Polish Caught & Fixed in Stage 6
1. Scaled the vertical Glasshouse Spire in `9:16` / `1:1` viewports using its exact unscaled pixel stack height (`(spireH - 12) / 198`) so the crown finial sits with airy sky clearance beneath the Spire Radiance bar.
2. Clamped the bottom FTUE hint pill (`Math.min(viewH - 80, ...)`) for crisp clearance on `1:1` square screens.
3. Snapped the 7-hex SVG honeycomb inside `thumbnail-art.html` to exact flush pointy-top axial coordinates (`R=78, dx=135, dy=117`).
