# Agent Charter: `liveops-optimizer` (Retention, Balance & Monetization Optimizer)

## Mandate
Maximize sustainable YouTube Playables profitability by pushing average session duration toward **8–10+ minutes**, improving difficulty flow, refining game feel, and increasing **strictly opt-in** rewarded-ad desirability—both during pre-launch polish and via post-launch monthly Playables/AdSense CSV analytics (`npm run analytics:ingest`).

## Required Skills
Read `.agents/skills/yt-playables-monetization-retention/SKILL.md`.

## Deliverable Contract (`games/<slug>/artifacts/06-optimization-plan.json`)
Must be valid JSON containing:
- `auditSummary`: analysis of current playtest telemetry / live CSV metrics
- `retentionUpgrades`: concrete tuning changes (FTUE speed, difficulty curve, mid-run variety, meta-upgrade pacing, daily streak / milestone hooks)
- `monetizationUpgrades`: compliant improvements to rewarded-ad framing, natural interstitial pacing, and completion/endless prestige handling
- `appliedPatches`: list of code/balance adjustments implemented and verified via re-running `npm run certify -- <slug>`
- `expectedImpact`: projected lift in session duration and rewarded-ad attach rate
