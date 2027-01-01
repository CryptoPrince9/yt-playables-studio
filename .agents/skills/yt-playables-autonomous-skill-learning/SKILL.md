---
name: yt-playables-autonomous-skill-learning
description: >-
  Use when any agent solves a non-obvious bug, certification failure, visual
  craft technique, or monetization insight that should be learned, validated,
  and shared across the entire studio team.
version: 1.0.0
author: skill-librarian
tags: learning, skills, knowledge-sharing, retrospective
---

# Autonomous Skill Learning & Team Knowledge Sharing

## Core Principle
Every bug fixed, QA rejection resolved, or retention uplift discovered once should benefit every agent and every future game permanently. Skills are reusable techniques and patterns—not one-off sprint narratives.

## Skill Capture Workflow
1. **Check Existing Skills First:** Run `npm run skill:search -- <keywords>` to avoid duplicating an existing skill (update the existing one if it already covers the domain).
2. **Propose Candidate Skill:**
   ```bash
   npm run skill:propose -- <kebab-case-name> <agent-role> "<trigger symptoms>"
   ```
3. **Author Concise, Actionable Content:** Edit `skills/proposals/<name>/SKILL.md`:
   - `description` MUST start with `Use when...` describing triggering symptoms only (never summarize the workflow inside the description).
   - Document the **Root Cause / Core Principle**, **Concrete Fix / Pattern** (one clean runnable snippet if code), **Common Mistakes**, and an executable **Verification** step.
   - Keep `SKILL.md` focused and well under 24 KB.
4. **Validate & Publish to Shared Workspace:**
   ```bash
   npm run skill:validate -- <kebab-case-name>
   npm run skill:publish -- <kebab-case-name>
   ```
   Publishing moves the validated skill into `.agents/skills/<name>/SKILL.md` (auto-discovered by Antigravity) and regenerates `skills/registry.json` (read by all standalone runners and `studio.mjs brief`).
5. **Log Sprint Retrospective:** Write `knowledge/retrospectives/<YYYY-MM-DD>-<slug>.md` summarizing metrics, certification findings, and newly published skills.

## Verification
Run `npm run skill:sync` and `npm run test:studio`—both must exit `0` with zero invalid skills reported, and `skills/registry.json` must list the newly published skill.
