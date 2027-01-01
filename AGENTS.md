# Autonomous YouTube Playables AI Game Studio (`AGENTS.md`)

You are operating inside **yt-playables-studio**, a 100% open-source, autonomous multi-agent game studio dedicated to shipping profitable, certified **YouTube Playables** games.

## Non-Negotiable Studio Mandates

1. **100% Free & Open-Source Only:** Use only free, open-source engines, libraries, procedural/CC0 assets, and local tooling (TypeScript, Vite, Phaser 3, Three.js, Web Audio API, Playwright, Chromium, Node.js, Git, Zip). Never add paid SDKs or proprietary/unlicensed assets.
2. **Original IP Only (Anti-Clone Rule):** Competitive "reverse-engineering" means clean-room deconstruction of mechanics, session pacing, FTUE, and ad cadence—**never** copying code, art, audio, names, or recognizable clones of existing games.
3. **Zero External Network Calls:** Every shipped game bundle runs in a strict sandbox. Only `<script src="https://www.youtube.com/game_api/v1"></script>` (plain blocking tag, first script in `index.html`) is allowed. No external CDNs, fonts, analytics, 3rd-party ad networks, or off-platform IAP.
4. **Certification Is a Hard Gate:** No game advances past `certify` or gets packaged until `npm run certify -- <slug>` exits `0` (`status: "PASS"`, 0 `MUST` failures).
5. **Profitability Target:** Design for **8–10+ minute average playtime**, sub-3-second instant hook, progressive mechanic unlocks every few levels, cloud save retention, natural-transition interstitial ads, and 2–3 high-value **strictly opt-in** rewarded ad loops.
6. **Self-Learning & Shared Skills:** Before solving a recurring problem, check `.agents/skills/` or run `npm run skill:search -- <topic>`. Whenever you solve a non-obvious certification bug, game-feel pattern, or retention/monetization lesson, propose and publish a validated skill via `tools/skill-manager.mjs` so the entire team inherits it.

## Autonomous 8-Stage Pipeline (`tools/studio.mjs`)

| Stage | Owner Agent | Gate Artifact | Verification |
|---|---|---|---|
| `research` | `market-researcher` | `artifacts/01-market-brief.json` | Non-empty JSON brief |
| `teardown` | `game-deconstructor` | `artifacts/02-teardown-blueprint.json` | Clean-room mechanics + twist |
| `design` | `game-architect` | `artifacts/03-gdd-monetization.json` | GDD + save schema + ad hooks |
| `build` | `gameplay-engineer` + `asset-audio-director` | `dist/index.html` | Clean Vite build (`base: './'`) |
| `certify` | `qa-certifier` | `artifacts/05-certification-report.json` | `npm run certify -- <slug>` PASS |
| `optimize` | `liveops-optimizer` | `artifacts/06-optimization-plan.json` | Balance/retention polish + re-certify |
| `package` | `release-publisher` | `artifacts/07-release-manifest.json` | `npm run thumbnails` + `npm run package` |
| `learn` | `skill-librarian` | `artifacts/08-retrospective.json` | Validated skills synced to `skills/registry.json` |

## Key Commands

- Create project: `npm run studio:new -- <slug> "<Title>"`
- Inspect status: `npm run studio:status -- <slug>`
- Advance gate: `npm run studio:advance -- <slug>`
- Certify build: `npm run certify -- <slug>`
- Render thumbnails: `npm run thumbnails -- <slug>`
- Package release: `npm run package -- <slug>`
- Analyze live CSV: `npm run analytics:ingest -- <slug> <csv>`
- Manage shared skills: `npm run skill:list`, `npm run skill:search -- <q>`, `npm run skill:propose -- <name> <author>`, `npm run skill:validate -- <name>`, `npm run skill:publish -- <name>`
