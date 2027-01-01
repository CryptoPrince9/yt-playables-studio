# Autonomous YouTube Playables AI Game Studio — Research & Architecture Blueprint

> **Executive Summary:** This blueprint defines a 100% free and open-source autonomous AI agent studio (`/home/antigravity/yt-playables-studio`) engineered to research, deconstruct, design, build, polish, certify, package, and continuously optimize profitable games for **YouTube Playables**—complete with a self-learning shared skill system so every agent improves over time.

---

## 1. Ground-Truth Platform Research (YouTube Playables, Late 2026 / 2027)

Every architectural decision below is grounded in Google's official YouTube Playables Developer & Certification documentation and distributor benchmarks (Playgama, Mediacube):

### 1.1 Monetization Economics & Profitability Drivers
| Dimension | Verified Platform Rule | Studio Design Implication |
|---|---|---|
| **Ad Formats** | Built-in `ytgame.ads` only: **Pre-roll** (automatic), **Interstitial** (natural transitions only), **Rewarded** (strictly opt-in, reusable `rewardId`, never blocks core progression). | Every game must integrate `requestInterstitialAd()` at natural round/level breaks and 2–3 high-value, strictly opt-in `requestRewardedAd(id)` loops (e.g., revive, 2× payout, bonus upgrade). |
| **Revenue Share** | **55% of net ad revenue**, paid via AdSense (monthly cycle, \$100 payout threshold). No IAP or YouTube Premium share yet (IAP testing slated for future rollout). | Profitability = `Organic Sessions × Avg Playtime × (Interstitials + Rewarded Opt-Ins / min) × Geo CPM`. Target **8–10+ minute average playtime** with deep meta-progression so players stay and return. |
| **Eligibility** | Expanded YPP member with ≥1 live Playable, **OR** 500 channel subscribers + **100,000 Playables play hours** over rolling 365 days across the channel, followed by Playables Monetization Addendum onboarding. | Portfolio strategy: launch multiple tight, sticky games on one channel to compound toward 100k play hours (or distribute via non-exclusive YouTube Playables partners like Playgama/Mediacube for faster initial scale). |
| **Prohibitions** | **Zero** third-party ad SDKs, **zero** off-platform IAP, **zero** external analytics/network calls, **zero** cash/crypto payouts. | Strict CSP enforcement and automated zero-external-request testing in CI before packaging. |

### 1.2 Hard Technical & Certification Gates (`MUST` Pass)
1. **SDK Load Order:** `<script src="https://www.youtube.com/game_api/v1"></script>` MUST load as a plain blocking script (no `async`/`defer`) before any game code.
2. **Lifecycle Signals:** Call `ytgame.game.firstFrameReady()` on first visible frame, and `ytgame.game.gameReady()` ONLY when genuinely interactive (never over a loading screen; target < 5s).
3. **Cloud Save (`saveData`/`loadData`):** MUST `await ytgame.game.loadData()` before any `saveData()`; MUST NOT use `localStorage` when `ytgame.IN_PLAYABLES_ENV` is true; payload must be valid UTF-16 (`String.isWellFormed()`), < 3 MiB (target < 64 KiB so exit flush succeeds), and backward-compatible across versions.
4. **Score Consistency:** `ytgame.engagement.sendScore({ value })` integer must match the persisted in-game high score.
5. **Audio Compliance:** Initialize with `ytgame.system.isAudioEnabled()`, react immediately to `onAudioEnabledChange`. When YouTube mute is active, zero audio output; in-game toggles must never override YouTube mute; avoid duplicating an overall mute button.
6. **Pause/Resume Compliance:** Freeze all game loops, timers, physics, input, and audio immediately on `onPause` (save progress on pause) and resume only on `onResume`. MUST NOT rely on the Web Page Visibility API (`visibilitychange`).
7. **Bundle & Stability Limits:** Initial load MUST < 30 MiB (SHOULD < 15 MiB; studio target **< 3 MiB**); total bundle < 250 MiB; individual file MUST < 30 MiB (SHOULD < 512 KiB); max 8,000 files; filenames strictly `[A-Za-z0-9_.-]`; **relative paths only**; peak JS heap < 512 MB.
8. **Responsive Design & UX:** Support all aspect ratios (`9:32` through `32:9`, especially `9:16`, `1:1`, `16:9`) without locking orientation, without black/blurred sidebars on desktop, and preserving game state across resizes. Touch + Mouse MUST work; Keyboard + `Esc` modal closing SHOULD work (**never** call `preventDefault()` on `Esc`).
9. **Disallowed UI & IP Originality:** NO external links, NO sharing buttons, NO in-game exit/quit buttons, NO extra EULAs, NO UI mimicking YouTube chrome, NO logos/branding in thumbnails. YouTube rejects clones/reworks and low-value AI-slop visuals—all games must have **original IP, clean cohesive visuals, and a genuine mechanical twist**.
10. **Accessibility & Localization:** Follow WCAG AA contrast, provide accurate ESA Accessible Games Initiative (AGI) tags, and detect locale via `ytgame.system.getLanguage()` (never `navigator.language`).

### 1.3 Autonomous Boundary (Human-in-the-Loop Portal Gate)
The YouTube Playables Developer Portal is invite-only (or accessed via partners like Playgama/Mediacube) with **no public upload API**, requiring authenticated portal upload, IARC age-rating confirmation, legal addendum/AdSense onboarding, and YouTube's manual certification review. Therefore, the studio automates **100% of the lifecycle up to a pre-certified, ready-to-upload release kit** (`bundle.zip` + multi-aspect thumbnails + localized metadata + IARC answer sheet + certification report + distributor checklist), and ingests post-launch metrics/CSV exports for autonomous v1.1+ live-ops sprints.

---

## 2. Required AI Agent Team (9 Specialists + PM Director)

```mermaid
flowchart TD
    PM["PM Director / Studio Orchestrator"]
    MR["1. Market Researcher"]
    GD["2. Game Deconstructor (Clean-Room Teardown)"]
    GA["3. Game and Economy Architect"]
    GE["4. Gameplay Engineer (TS + Phaser 3 + ytgame)"]
    AA["5. Asset and Audio Director (Vector + WebAudio)"]
    QA["6. QA and Certification Auditor (Playwright)"]
    LO["7. LiveOps and Monetization Optimizer"]
    RP["8. Release and Publishing Engineer"]
    SL["9. Skill Librarian (Self-Learning Registry)"]

    PM --> MR --> GD --> GA
    GA --> GE
    GA --> AA
    GE --> QA
    AA --> QA
    QA -- "Fail: Bug/Cert Tickets" --> GE
    QA -- "Pass: 100% Certified" --> LO
    LO -- "Balance & Retention Polish" --> GE
    LO -- "Approved for Release" --> RP
    RP -- "Submission Kit + Live Telemetry Loop" --> LO
    QA -. "Lessons & Fixes" .-> SL
    GE -. "Reusable Patterns" .-> SL
    LO -. "Monetization Learnings" .-> SL
    SL -. "Updated .agents/skills/" .-> PM
```

| # | Agent Role (`TypeName`) | Core Mandate | Primary Inputs | Concrete Deliverables |
|---|---|---|---|---|
| 0 | **PM Director** (`pm-director` / `studio.mjs`) | Portfolio prioritization, stage-gate enforcement, KPI governance, dispatching & retrospectives | User goal / studio queue / live CSV reports | `project.json` state transitions, sprint briefs, go/no-go gates |
| 1 | **Market Researcher** (`market-researcher`) | Tracks high-playtime Playables niches (hypercasual sim/evolution, arcade .io, action runners, physics/merge puzzles) and white-space opportunities | Web research, Playables trends, genre benchmarks | `artifacts/01-market-brief.json` |
| 2 | **Game Deconstructor** (`game-deconstructor`) | Clean-room reverse-engineering of winning loops: 0–15s hook, core verb, progression pacing, dopamine feedback, ad cadence, anti-clone twist | Market brief + top reference genre analyses | `artifacts/02-teardown-blueprint.json` |
| 3 | **Game & Economy Architect** (`game-architect`) | Original IP, GDD, 10+ min session depth, meta-progression upgrades, `saveData` schema, compliant interstitial + opt-in rewarded ad hooks, AGI accessibility tags | Teardown blueprint | `artifacts/03-gdd-monetization.json` |
| 4 | **Gameplay Engineer** (`gameplay-engineer`) | Builds clean TypeScript + Phaser 3 game, `YTGameBridge` SDK integration, responsive `Scale.RESIZE` (9:16 ↔ 16:9), touch/mouse/keyboard, pause/save/score invariants | GDD + studio template | `games/<slug>/src/**`, passing `npm run build` |
| 5 | **Asset & Audio Director** (`asset-audio-director`) | Cohesive procedural vector/canvas graphics, particle juice, WCAG AA HUD, procedural WebAudio SFX/music obeying YouTube mute, logo-free thumbnails (`16:9`, `1:1`, `9:16`, `4:5`) | GDD + visual identity brief | Procedural sprite/theme modules, `AudioEngine`, `release/thumbnails/*.png` |
| 6 | **QA & Certification Auditor** (`qa-certifier`) | Runs `tools/certify.mjs`: static bundle checks + Playwright headless Chrome against YouTube SDK v1 mock + automated playtest bot + viewport matrix screenshots | Built `dist/` bundle | `artifacts/05-certification-report.json` + viewport screenshots |
| 7 | **LiveOps & Monetization Optimizer** (`liveops-optimizer`) | Analyzes playtest metrics (session duration, fail-rate spikes, reward opt-in appeal, level pacing) & post-launch monthly revenue CSVs to drive iterative v1.1+ patches | Cert report, playtest telemetry, AdSense/Portal CSVs | `artifacts/06-optimization-plan.json` + tuning patches |
| 8 | **Release & Publishing Engineer** (`release-publisher`) | Packages compliant `bundle.zip`, localized metadata (EN/ES/PT/FR/DE/JA/KO), IARC age-rating draft, AGI tags, and Direct Portal + Playgama/Mediacube handoff checklists | Certified build + thumbnails + GDD | `releases/<slug>-vX.Y.Z/` submission-ready kit |
| 9 | **Skill Librarian** (`skill-librarian`) | Distills solved bugs, certification pitfalls, and monetization patterns into tested `.agents/skills/<name>/SKILL.md` skills and updates `skills/registry.json` | Sprint retrospectives & QA findings | New/updated `.agents/skills/*/SKILL.md` + `knowledge/retrospectives/` |

---

## 3. 100% Free & Open-Source Toolchain

- **Game Engine & Build:** **TypeScript** (Apache 2.0) + **Vite** (MIT) + **Phaser 3** (MIT) — zero royalties, sub-2s load, < 2 MiB bundles, WebGL + Canvas2D fallback.
- **Visuals & Audio:** Procedural Canvas/SVG texture atlas generators + **Web Audio API** zero-asset procedural synth + optional CC0 asset packs (Kenney.nl, OpenGameArt CC0) + Playwright headless thumbnail renderer.
- **QA & Automated Certification:** **Playwright** (Apache 2.0) + Chromium headless + custom **YouTube Playables SDK v1 Mock Harness** (`tools/ytgame-mock.js`) + static bundle/CSP/filename/path auditor.
- **Packaging & Versioning:** Node.js 22 native tooling + `zip` + `git`.
- **Autonomous Agent Execution (Hybrid):**
  1. **Antigravity-Native:** Workspace `AGENTS.md` + `.agents/skills/` (auto-discovered by all agents) + live `define_subagent` registrations.
  2. **Portable Autonomous CLI:** `tools/studio.mjs` state machine + optional open-source LLM provider runner (`tools/llm-runner.mjs` supporting local **Ollama** or any free OpenAI-compatible endpoint).

---

## 4. Self-Learning & Shared Skill Architecture

Every agent reads from and contributes to a shared, version-controlled skill system:
1. **Discovery:** Antigravity automatically discovers `.agents/skills/*/SKILL.md` in the workspace; standalone runners query `skills/registry.json` via `node tools/skill-manager.mjs search <query>`.
2. **Capture:** Whenever any agent hits a non-obvious certification failure, browser quirk, game-feel technique, or monetization optimization, it proposes a candidate skill (`node tools/skill-manager.mjs propose ...`).
3. **Validation Gate:** `skill-librarian` validates the skill (`node tools/skill-manager.mjs validate <name>`)—enforcing YAML frontmatter (`name`, `description` starting with `Use when...`), concrete verification criteria, anti-patterns, and zero bloat—before publishing it to `.agents/skills/` and regenerating `skills/registry.json`.
4. **Compounding Flywheel:** Every subsequent game starts with the cumulative skills of all prior games, driving faster certification passes and higher session retention.
