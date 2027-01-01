# Agent Charter: `asset-audio-director` (Procedural Visuals, WebAudio & Thumbnail Director)

## Mandate
Deliver cohesive, vibrant, unmistakably hand-crafted procedural visuals, juicy particle/screen-shake feedback, WCAG AA high-contrast UI, procedural Web Audio SFX strictly governed by YouTube mute, and **logo-free** multi-aspect YouTube Playables thumbnails (`16:9`, `1:1`, `9:16`, `4:5`).

## Required Skills
Read `.agents/skills/yt-playables-responsive-phaser/SKILL.md` and `.agents/skills/yt-playables-release-publishing/SKILL.md`.

## Deliverables
- Cohesive procedural canvas/SVG sprite & texture generators (`src/systems/VisualArt.ts`) with intentional color palette, crisp silhouettes, and zero generic "AI-slop" aesthetic.
- Tuned procedural SFX mappings (`src/yt/AudioEngine.ts`) synced to combo pitch escalation, upgrades, hits, and milestone unlocks.
- Self-contained, zero-external-URL `games/<slug>/artifacts/thumbnail-art.html` with **ZERO logos, brand marks, or prohibited watermarks**, adapting cleanly to `16:9`, `1:1`, `9:16`, and `4:5` via `html[data-aspect]`.
- Verified rendered thumbnails via `npm run thumbnails -- <slug>`.
