---
name: yt-playables-monetization-retention
description: >-
  Use when designing or optimizing YouTube Playables core loops, 8-10+ minute
  session retention, meta-progression, interstitial ad cadence, or strictly
  opt-in rewarded ad hooks.
version: 1.0.0
author: game-architect
tags: monetization, retention, ads, youtube-playables, economy
---

# YouTube Playables Monetization & Retention Design

## Core Principle
YouTube Playables currently monetizes **100% via built-in YouTube Ads** (55% net ad revenue share via AdSense; pre-roll + interstitial + rewarded; no IAP yet). Revenue scales linearly with **average session playtime** (target **8–10+ minutes**), **return sessions**, and **opt-in rewarded ad completion**.

## Winning Playables Economy Blueprint
1. **3-Second Instant Hook:** First frame shows vivid interactive play or a single bold Play button; zero text tutorials—teach via visual telegraphing and immediate positive reward in the first 5 seconds.
2. **Dual-Loop Session Depth (8–10+ Min Target):**
   - **Core Loop (45–120s runs):** High-tempo tactile gameplay with rising combos, crisp feedback, and near-miss tension.
   - **Meta-Progression Loop:** Persistent upgrades, unlocks, escalating stages/biomes introducing a new mechanic every 2–3 levels, milestones, and daily streak bonuses stored via `ytgame.game.saveData()`.
3. **Compliant Interstitial Ad Cadence (`ytgame.ads.requestInterstitialAd()`):**
   - Trigger **ONLY** at natural transitions (post-run summary / between completed levels).
   - Enforce a minimum **90-second cooldown** and **skip the very first run** so new players experience uninterrupted fun before seeing an interstitial.
   - Never trigger during active gameplay or between identical screens.
4. **High-Converting Opt-In Rewarded Ad Loops (`ytgame.ads.requestRewardedAd(rewardId)`):**
   - Use deterministic, descriptive, non-PII `rewardId` strings (e.g. `revive_second_wind_v1`, `double_run_shards_v1`, `bonus_upgrade_crate_v1`).
   - Strictly opt-in via a clearly labeled button (e.g. `"2x Shards (Watch Ad)"`), paired with an equally visible, zero-friction standard continue button (`"Continue"`).
   - **NEVER** gate standard progression or trigger automatically.
   - Design moments where rewarded value feels genuinely exciting (saving a high-combo run once per run, doubling a big haul, unlocking a timed power boost).
5. **Completion Handling:** Explicitly celebrate reaching the final designed tier and offer an endless/prestige loop so YouTube's content-completion requirement is satisfied while sustaining playtime.

## Common Mistakes
- Showing an interstitial after a 15-second first death -> destroys session retention and recommendation rank.
- Blocking level progression behind a rewarded ad -> fails YouTube Monetization certification §2.1.
- Missing meta-progression -> players leave after 90 seconds instead of playing 10+ minutes.

## Verification
1. Verify `03-gdd-monetization.json` specifies `interstitialCooldownSec >= 90`, `skipFirstRun: true`, at least 2 unique `rewardId` strings, and an explicit non-ad continue path for every rewarded prompt.
2. Verify `npm run certify -- <slug>` confirms zero monetization/SDK violations and `YTGameBridge` handles `requestRewardedAd` returning both `true` and `false` gracefully.
