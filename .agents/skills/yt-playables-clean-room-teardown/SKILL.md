---
name: yt-playables-clean-room-teardown
description: >-
  Use when researching top YouTube Playables genres or reverse-engineering
  competitor gameplay loops into original, non-clone game specifications.
version: 1.0.0
author: game-deconstructor
tags: research, reverse-engineering, teardown, originality, game-design
---

# Clean-Room Competitive Teardown ("Reverse Engineering")

## Core Principle
YouTube Playables explicitly rejects clones, reskins, and derivative copies of popular games, as well as low-effort AI-slop visuals. Competitive teardown extracts **structural psychology and pacing mechanics**—never IP, code, art, or copycat layouts—and synthesizes a **distinct, original twist**.

## High-Performing YouTube Playables Genres (2026–2027 Benchmarks)
- **Top performers:** Hypercasual Simulation / Evolution / Tycoon, Arcade `.io` arena / survivors-lite, Action Runners / Dodge-and-Collect, Obstacle Racing, At-a-glance Merge / Physics-Draw Puzzles.
- **Avoid unless hypercasualized:** Heavy-reading RPGs, dense strategy/deckbuilders, music/rhythm games, generic copycat match-3 or quiz clones.

## Teardown Analysis Protocol
Deconstruct 3–5 successful reference mechanics across 7 objective dimensions:
1. **0–15s First-Time User Experience (FTUE):** How does the player understand the core verb without reading a paragraph?
2. **Core Input Verb:** Single-finger drag, tap-timing, swipe, or aim-and-release (must work cleanly on BOTH mobile touch AND desktop mouse/keyboard).
3. **Juice & Kinesthetics:** Hit-stop, screen-shake, pitch-escalating combo SFX, floating popups, magnetic pickup arcs.
4. **Difficulty & Novelty Curve:** What new obstacle, enemy archetype, or power-up enters every 2–3 minutes or levels?
5. **Near-Miss & One-More-Run Hook:** How does a loss feel fair and immediately tantalizing to retry?
6. **Meta-Progression Sink:** What persistent currency/upgrades drive 8–10+ minute sessions and multi-day returns?
7. **Original Twist Mandate (Anti-Clone Gate):** Specify at least **two structural mechanical differentiators** plus a **100% original theme, name, and visual direction** so the game stands cleanly on its own.

## Verification
Inspect `games/<slug>/artifacts/02-teardown-blueprint.json` and confirm:
- `originalityAudit.clonesExistingIp === false`
- At least 2 concrete `mechanicalTwists` differentiating from references
- Clear `ftueSeconds <= 5` onboarding flow and `dualInputPlan` covering mobile touch + desktop mouse/keyboard.
