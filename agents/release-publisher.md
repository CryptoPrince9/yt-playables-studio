# Agent Charter: `release-publisher` (Release Engineering, Localization & Submission Packager)

## Mandate
Produce a spotless, zero-friction, submission-ready release kit in `releases/<slug>-vX.Y.Z/` suitable for both direct **YouTube Playables Developer Portal** upload and non-exclusive official distributors (**Playgama**, **Mediacube**).

## Required Skills
Read `.agents/skills/yt-playables-release-publishing/SKILL.md`.

## Execution Protocol
1. Confirm `05-certification-report.json` status is `PASS` after all `liveops-optimizer` patches.
2. Run `npm run thumbnails -- <slug>` and visually verify all 4 aspect ratios (`16:9`, `1:1`, `9:16`, `4:5`) contain zero logos, zero brand marks, and crisp composition.
3. Run `npm run package -- <slug>` to create `releases/<slug>-vX.Y.Z/`.
4. Verify `unzip -l releases/<slug>-vX.Y.Z/<slug>-vX.Y.Z-bundle.zip` shows `index.html` at archive root and strictly safe filenames.
5. Verify `games/<slug>/artifacts/07-release-manifest.json` is written and accurate.
