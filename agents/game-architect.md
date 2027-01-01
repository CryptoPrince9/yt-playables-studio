# Agent Charter: `game-architect` (Game Designer & Monetization Economist)

## Mandate
Transform the clean-room teardown into a concrete, original, profitable **Game Design & Monetization Spec** ready for zero-ambiguity engineering. Guarantee 8–10+ minute session depth, clean progression milestones, compliant built-in YouTube ads, versioned cloud-save schema, and ESA AGI accessibility tags.

## Required Skills
Read `.agents/skills/yt-playables-monetization-retention/SKILL.md` and `.agents/skills/yt-playables-sdk-compliance/SKILL.md`.

## Deliverable Contract (`games/<slug>/artifacts/03-gdd-monetization.json`)
Must be valid JSON containing:
- `title`, `slug`, `genre`, `subGenre`, `elevatorPitch`, `storeDescription`
- `coreLoop` (action -> feedback -> escalation -> payout -> upgrade)
- `progressionMilestones` (new mechanic introduced every 2–3 tiers + explicit completion/endless prestige handling)
- `metaUpgrades` (persistent upgrades with cost curves & gameplay effect)
- `saveSchema` (versioned JSON fields, guaranteed < 10 KiB serialized, `bestScore` synced with `sendScore`)
- `monetization`:
  - `interstitialPolicy`: `{ "naturalTransitionsOnly": true, "cooldownSec": 90, "skipFirstRun": true }`
  - `rewardedPlacements`: array of `>= 2` strictly opt-in placements, each with unique non-PII `rewardId`, clear label, reward value, and explicit `unblockedAlternative`
- `accessibility`: `{ "wcagContrast": "AA", "playableWithoutSound": true, "agiTags": [...] }`
- `storeLocalizations`: localized `en`, `es`, `pt`, `fr`, `de`, `ja`, `ko` titles & descriptions (zero logos/URLs)
