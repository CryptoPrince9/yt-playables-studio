# Sprint Retrospective: Prism Orbit (`prism-orbit` v1.0.0)

**Date:** 2027-01-01  
**Stage:** 8 (`learn`) — Owner: `skill-librarian`  
**Genre:** Arcade-Action / Hybrid Orbital Survivors-Lite / Hypercasual Evolution  
**Outcome:** All 8 autonomous pipeline stages complete; certified `PASS` (`26/26` checks, `0` MUST failures, `0` SHOULD warnings) and packaged at `releases/prism-orbit-v1.0.0/prism-orbit-v1.0.0-bundle.zip`.

## Release & Certification Metrics

| Metric | Result | Studio / YouTube Target |
|---|---|---|
| Certification Status | `PASS` (`26/26` checks, `0` MUST / `0` SHOULD) | `0` MUST failures |
| Uncompressed Bundle Size | `1.55 MiB` (`1,623,143` bytes, 3 files) | `< 5 MiB` target (`< 15 MiB` SHOULD) |
| Release Zip Size | `367.0 KiB` (`375,818` bytes) | Fast instant load |
| `firstFrameReady()` / `gameReady()` | `950 ms` / `1,277 ms` | `< 5,000 ms` |
| Peak JS Heap | `18 MB` | `< 512 MB` |
| SDK Violations / External Calls / Errors | `0` / `0` / `0` (across 10 SDK calls) | `0` / `0` / `0` |
| Responsive Viewports Verified | `390x844`, `640x640`, `1280x720`, `1680x720` | Full-bleed, zero black bars |
| Logo-Free Thumbnails Generated | 4 (`16:9`, `1:1`, `4:5`, `9:16`) | All 4 YouTube Playables ratios |
| Simulated LiveOps Calibration KPI | `8.52 min` avg session, `0.42` rewarded/session (pre-patch); projected `9.5–11.8 min` post-patch | `8–10+ min` avg playtime |

## Key Engineering, QA & LiveOps Findings

1. **Phaser 3 Internal `VisibilityHandler` & Audio/Escape Isolation (Stage 4/5):**
   - Stock `Phaser.Game.prototype.start()` unconditionally calls `Phaser.Core.VisibilityHandler(this)`, registering forbidden `document.addEventListener('visibilitychange', ...)` listeners at runtime (`PAGE_VISIBILITY_API_USED`).
   - Fix: Subclassed `PlayablesPhaserGame extends Phaser.Game` overriding `start()` without `VisibilityHandler(this)`, disabled Phaser's competing `WebAudioSoundManager` via `audio: { noAudio: true }` (routing 100% of sound through `ProceduralAudioEngine` + `YTGameBridge`), and explicitly whitelisted gameplay keys in `input.keyboard.capture` excluding `KeyCodes.ESC` so `preventDefault()` is never called on `Escape`.
2. **Post-Increment `runsCompleted` Off-by-One Interstitial Guard (Stage 5 QA):**
   - Because `finalizeRunAndShowSummary()` increments `save.runsCompleted` and `sessionRunsCompleted` *before* post-summary transitions call `maybeRequestInterstitial()`, guarding with `< 1` would accidentally trigger an interstitial immediately after Run #1.
   - Fix: Enforced `save.runsCompleted <= 1` and `sessionRunsCompleted <= 1` alongside `minRunDurationSec` (30s), `interstitialCooldownMs` (90s), and `postRewardedGraceMs` (45s).
3. **Modal Toast Z-Ordering, Pause Scrim Masking & Localized Mobile Header Clamping (Stage 5 QA / Stage 6 LiveOps):**
   - Anchored toasts at depth `85` (above modals at `80`, strictly below `pauseScrimContainer` at `90`), hid active toasts/banners during `onPause`, and positioned modal toasts at the bottom viewport margin (with panel bottom clearance) so headers stay unobstructed.
   - In `renderForgeModal()`, clamped right-aligned localized currency text first (`max 46%` header span for 5+ digit balances like French `POUSSIÈRE: 99,999`) and then clamped the left title against `availHeaderW - dustLabel.displayWidth - 12` so German `PRISMASCHMIEDE` never collides on `390px` portrait screens.
4. **Deferred Day-1 Welcome Currency & Meta-Loop Salience (Stage 6 LiveOps):**
   - Removed premature boot-time Day-1 streak grants on fresh profiles (`runsCompleted === 0`), eliminating unnecessary boot cloud saves and instead awarding Day-1 Welcome/Streak Dust (`+60 Dust`) atomically inside Run #1 completion with a gold Summary callout pill and pulsing upgrade-ready Prism Forge badge (while keeping Day 2+ boot streaks intact).
5. **Incremental Banked Playtime & Currency on Endless Prestige Continuation (Stage 5/6):**
   - Continuing from Sector 12 campaign victory straight into Sector 13+ Endless Prestige risked double-crediting Sectors 1–12 Dust and playtime on final game over.
   - Fix: Snapshot `this.bankedPlaytimeSec = this.run.elapsedSec`, zero unbanked per-run counters (`rawDust`, `shatters`, `finalDustAwarded`) on Prestige continuation, compute `deltaPlaytimeSec = Math.max(0, Math.round(this.run.elapsedSec - this.bankedPlaytimeSec))` at every payout boundary, and read live `this.bridge.save.prestigeLevel` directly after state mutation.
6. **Template TypeScript `lib` Mismatch (Stage 4 Build):**
   - `templates/phaser-yt-playable/src/yt/I18n.ts` uses `String.prototype.replaceAll()`, which requires `ES2021` in `tsconfig.json` `compilerOptions.lib` (previously `ES2020`).

## Newly Published Shared Skills

Both lessons passed duplicate search (`npm run skill:search`), schema validation (`npm run skill:validate`), and publication (`npm run skill:publish`) into `.agents/skills/` and `skills/registry.json` (total studio skills: `6 -> 8`):

1. **[`phaser-yt-visibility-isolation`](../../.agents/skills/phaser-yt-visibility-isolation/SKILL.md)** — Captures `PlayablesPhaserGame extends Phaser.Game` (omitting `VisibilityHandler`), `audio: { noAudio: true }`, and explicit `input.keyboard.capture` excluding `Escape`.
2. **[`yt-playables-monetization-qa-guards`](../../.agents/skills/yt-playables-monetization-qa-guards/SKILL.md)** — Codifies post-increment `runsCompleted <= 1` interstitial guards, toast depth/anchoring beneath pause scrims + 390px DE/FR localized header clamping, deferred Day-1 welcome currency until Run #1 completion, and incremental `bankedPlaytimeSec`/counter tracking on Endless Prestige continuation.

## Propagated Studio Template Improvements

- Updated `templates/phaser-yt-playable/tsconfig.json` `compilerOptions.lib` from `["ES2020", "DOM", "DOM.Iterable"]` to `["ES2021", "DOM", "DOM.Iterable"]` and verified zero errors via `npx tsc --noEmit -p templates/phaser-yt-playable/tsconfig.json`.

## Next-Title Checklist

- Scaffold every future Phaser 3 Playables game with `PlayablesPhaserGame`, `audio: { noAudio: true }`, and `ESC`-free `keyboard.capture` from Commit 1.
- Include Playwright edge-case assertions for fresh Run #1 (`0` boot saves, `0` first-run interstitials), `de-DE`/`fr-FR` `390px` 5-digit currency headers, pause-scrim toast masking, and Endless Prestige incremental payout accounting during Stage 5 QA.
