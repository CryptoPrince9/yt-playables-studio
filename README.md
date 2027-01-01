# yt-playables-studio

A **100% free and open-source autonomous AI agent game studio** engineered to research, clean-room reverse-engineer, design, build, polish, certify, package, and monetize games for **YouTube Playables**—with a self-learning shared skill registry.

## Architecture Overview

- **9 Specialist AI Agents + PM Director** (`agents/team-roster.json`, `agents/*.md`, live Antigravity subagents)
- **8-Stage Gate-Enforced Workflow** (`tools/studio.mjs`): `research -> teardown -> design -> build -> certify -> optimize -> package -> learn`
- **Production YouTube Playables SDK v1 Template** (`templates/phaser-yt-playable/`): TypeScript + Vite + Phaser 3 + `YTGameBridge` + zero-asset `ProceduralAudioEngine` + `I18n`
- **Automated Certification & Playtest Harness** (`tools/certify.mjs` + `tools/ytgame-mock.js`): static bundle/CSP/filename/path audit + live headless Chromium Playwright verification across `9:16`, `1:1`, `16:9`, and `21:9`
- **Submission-Ready Release Pipeline** (`tools/render-thumbnails.mjs` + `tools/package-release.mjs`): logo-free multi-aspect PNG thumbnails, certified root-`index.html` ZIP, localized metadata, IARC age-rating draft, AGI accessibility tags, and Portal/Distributor handoff guide
- **Autonomous LiveOps Loop** (`tools/ingest-analytics.mjs`): ingests monthly YouTube Playables / AdSense CSVs to emit prioritized retention & rewarded-ad optimization briefs
- **Self-Learning Shared Skill System** (`.agents/skills/` + `tools/skill-manager.mjs` + `skills/registry.json`): any agent can propose, validate, and publish reusable Antigravity-compatible skills
- **Portable Headless LLM Runner** (`tools/llm-runner.mjs`): run stages outside Antigravity against local **Ollama** or any free OpenAI-compatible endpoint

## Quick Start

```bash
# 1. Create a new YouTube Playables game from the certified template
npm run studio:new -- my-game "My Original Game"

# 2. Check pipeline status & next agent brief
npm run studio:status -- my-game
node tools/studio.mjs brief my-game

# 3. Build, certify, render thumbnails, and package for YouTube Playables
npx vite build games/my-game --config games/my-game/vite.config.ts
npm run certify -- my-game
npm run thumbnails -- my-game
npm run package -- my-game

# 4. Advance stage gates & manage shared skills
npm run studio:advance -- my-game
npm run skill:list
npm run skill:search -- audio
```
