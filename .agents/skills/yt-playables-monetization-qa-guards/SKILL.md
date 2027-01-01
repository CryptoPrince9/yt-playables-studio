---
name: yt-playables-monetization-qa-guards
description: >-
  Use when implementing or auditing YouTube Playables interstitial guards,
  Day-1 welcome currency streaks, Endless Prestige continuation payouts,
  modal toast z-ordering under pause scrims, or localized narrow-viewport
  modal headers (390px portrait DE/FR/ES).
version: 1.0.0
author: skill-librarian
tags: youtube-playables, monetization, qa, liveops, i18n, retention, phaser
---

# YouTube Playables Monetization & LiveOps QA Guards

## Root Cause / Core Principle
Four subtle production bugs routinely survive happy-path testing and hurt YouTube Playables retention, ad compliance, or Tier-1 European polish:
1. Checking `runsCompleted < 1` *after* run finalization already incremented `runsCompleted`, firing an interstitial on Run #1.
2. Letting floating toasts overlap modal headers or bleed through the `ytgame.system.onPause` scrim, or overflowing narrow `390px` portrait headers in German/French (`PRISMASCHMIEDE`, `POUSSIÈRE: 99,999`).
3. Granting Day-1 welcome currency on first boot (`runsCompleted === 0`), wasting a cloud save before the player understands the economy and diluting the post-Run-1 shop conversion moment.
4. Double-crediting campaign playtime and currency when a player continues seamlessly from campaign completion into an Endless Prestige tier within the same run.

## Concrete Guard Patterns

### 1. Post-Increment Interstitial First-Run Guard
Because `finalizeRunAndShowSummary()` increments `save.runsCompleted` and `sessionRunsCompleted` **before** the player taps Play Again or Return to Shop, guard with `<= 1` (never `< 1`):

```ts
private async maybeRequestInterstitial(): Promise<void> {
  const save = this.bridge.save;
  // Counters already reflect the run that just ended; <= 1 skips Run #1.
  if (MONETIZATION_CONFIG.skipFirstRun && save.runsCompleted <= 1) return;
  if (this.sessionRunsCompleted <= 1) return;
  if (this.lastRunDurationSec < MONETIZATION_CONFIG.minRunDurationSec) return;
  if (performance.now() - this.lastRewardedAtMs < MONETIZATION_CONFIG.postRewardedGraceMs) return;

  this.adPending = true;
  try {
    await this.bridge.requestInterstitialAtTransition();
  } finally {
    this.adPending = false;
  }
}
```

### 2. Modal Toast Layering & Narrow-Viewport Localized Header Clamping
- Maintain strict depth ordering: `modalContainer (80) < toastContainer (85) < pauseScrimContainer (90)`.
- Always gate toast visibility against the pause scrim (`this.toastContainer.setVisible(!this.pauseScrimContainer.visible)`), hide toasts on `onPause`, and anchor toasts to the bottom margin on title/modal screens (reserving ~42 px bottom clearance under panels) instead of near modal headers.
- Clamp dynamic right-aligned currency text **first**, then clamp the left localized title against the remaining span so long German/French strings never collide on `390px` portrait viewports:

```ts
const maxCurrencyW = Math.max(96, availHeaderW * 0.46);
if (currencyLabel.width > maxCurrencyW && currencyLabel.width > 0) {
  currencyLabel.setScale(maxCurrencyW / currencyLabel.width);
}
const maxTitleW = Math.max(80, availHeaderW - currencyLabel.displayWidth - 12);
if (title.width > maxTitleW && title.width > 0) {
  title.setScale(maxTitleW / title.width);
}
```

### 3. Defer Day-1 Welcome Currency Until Run #1 Completion
- On scene boot, only evaluate returning daily streaks when `this.bridge.save.runsCompleted >= 1` (zero boot saves on a brand-new profile).
- Inside `finalizeRunAndShowSummary()` and `triggerCampaignComplete()`, capture `const isFirstRunComplete = draft.runsCompleted === 0` **before** incrementing `draft.runsCompleted += 1`, grant `evaluateDailyStreakBonus(draft)` atomically inside the same `updateSave` transaction, and highlight the payout on the Run #1 Summary card to catalyze the first meta-upgrade purchase.

### 4. Incremental Banked Tracking on Endless Prestige Continuation
When campaign completion banks Sectors 1–N rewards and offers a seamless "Enter Endless Prestige" button into Sector N+1 within the same run:

```ts
// On campaign complete & final summary, credit ONLY unbanked delta:
const deltaPlaytimeSec = Math.max(0, Math.round(this.run.elapsedSec - this.bankedPlaytimeSec));
this.bankedPlaytimeSec = this.run.elapsedSec;

// Inside the seamless Endless Prestige continue handler:
this.run.rawDust = 0;
this.run.shatters = 0;
this.run.finalDustAwarded = 0;
this.bankedPlaytimeSec = this.run.elapsedSec;
// Read live save.prestigeLevel directly after updateSave(), never a closure-captured snapshot.
```

## Common Mistakes
- Guarding `skipFirstRun` with `save.runsCompleted === 0` in a post-summary transition -> silently fires an interstitial right after Run #1, hurting D1 retention.
- Putting toasts at depth >= pause scrim or anchoring them at a fixed top `y` -> toasts remain visible over `onPause` freezes or cover modal titles on `390px` screens.
- Clamping the modal title against a fixed pixel budget instead of `currencyLabel.displayWidth` -> overlaps once players reach 5-digit currency balances (`99,999`) in `fr`/`de`/`es`.
- Awarding Day-1 streak currency on fresh boot -> triggers unnecessary `saveData()` writes at launch and robs Run #1 Summary of its first upgrade "aha!" moment.
- Failing to snapshot `bankedPlaytimeSec` and zero `rawDust` before resuming into Endless Prestige -> double-credits campaign currency and playtime on eventual game over.

## Verification
1. Run `npm run certify -- <game-slug>` and confirm `status: "PASS"` (`0` MUST failures).
2. Verify via Playwright or targeted smoke checks across fresh and returning profiles:
   - Fresh boot (`runsCompleted === 0`) triggers `0` boot cloud saves; Run #1 completion grants Day-1 streak bonus atomically and fires `0` interstitials on the first Play Again transition.
   - Returning Day 2+ boot (`runsCompleted >= 1`) grants the returning streak bonus cleanly.
   - `ytgame.system.onPause` masks all active toasts/banners beneath the pause scrim.
   - Localized shop headers in `de-DE` and `fr-FR` at `390x844` with `99,999` currency show zero text bounding-box overlap.
   - Campaign clear -> Endless Prestige continuation -> final defeat credits only incremental post-campaign playtime and currency.
