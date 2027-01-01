---
name: yt-playables-release-publishing
description: >-
  Use when packaging a certified YouTube Playables build into bundle.zip,
  generating logo-free multi-aspect thumbnails, drafting IARC/AGI metadata,
  or preparing portal and distributor submission kits.
version: 1.0.0
author: release-publisher
tags: publishing, packaging, thumbnails, iarc, localization
---

# YouTube Playables Release Packaging & Publishing Handoff

## Core Principle
Because YouTube Playables Developer Portal uploads, IARC questionnaires, and AdSense/Monetization Addendum sign-offs require authenticated human portal actions (or a verified distributor like Playgama/Mediacube), the studio automates **100% of release preparation** into a zero-friction, pre-certified release kit.

## Release Checklist
1. **Verify Certification Gate:** Confirm `games/<slug>/artifacts/05-certification-report.json` has `"status": "PASS"` and `mustFailures === 0`.
2. **Render Multi-Aspect Logo-Free Thumbnails:**
   - Ensure `games/<slug>/artifacts/thumbnail-art.html` contains **zero logos, zero brand marks, zero external URLs, and crisp high-contrast art** (YouTube Design Requirements §4 prohibits branding/logos in thumbnails, title, and description).
   - Run `npm run thumbnails -- <slug>` to render `16:9` (1920x1080), `1:1` (1080x1080), `9:16` (1080x1920), and `4:5` (960x1200) PNGs.
3. **Package Certified Release Kit:**
   - Run `npm run package -- <slug>`.
   - Produces `releases/<slug>-vX.Y.Z/` containing:
     - `<slug>-vX.Y.Z-bundle.zip` (`index.html` at root, relative paths, safe filenames)
     - `thumbnails/*.png`
     - `metadata.json` (localized EN/ES/PT/FR/DE/JA/KO titles & descriptions)
     - `iarc-questionnaire-draft.json`
     - `agi-accessibility-tags.json`
     - `certification-report.json`
     - `SUBMISSION_HANDOFF.md` (Direct Portal + Distributor steps)
4. **Verify ZIP Root Integrity:** Inspect with `unzip -l releases/<slug>-vX.Y.Z/<slug>-vX.Y.Z-bundle.zip` to confirm `index.html` is directly at archive root (not nested in a subfolder).

## Verification
Confirm `games/<slug>/artifacts/07-release-manifest.json` exists, ZIP contains `index.html` at root, and at least 4 aspect-ratio PNG thumbnails are present in `releases/<slug>-vX.Y.Z/thumbnails/`.
