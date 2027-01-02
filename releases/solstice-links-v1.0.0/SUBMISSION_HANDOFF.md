# Submission Handoff Kit — Solstice Links (v1.0.0)

**Automated Pre-Certification Status:** `PASS` (27/27 checks passed, 0 MUST failures)
**Bundle Archive:** `solstice-links-v1.0.0-bundle.zip` (349.2 KiB zipped / 1514.1 KiB uncompressed)

---

## Path A: Direct YouTube Playables Developer Portal (Onboarded Channel)
1. Open the **YouTube Playables Developer Portal** with Channel Manager permissions.
2. Click **Add a new game** -> upload `solstice-links-v1.0.0-bundle.zip` and choose `index.html` as entry point.
3. Paste localized Title, Description, and Genre from `metadata.json`.
4. Upload all aspect-ratio thumbnails from `thumbnails/` (`16:9`, `1:1`, `9:16`, `4:5`).
5. Confirm **Monetization Settings**: Pre-roll (On), Interstitial (On), Rewarded (On).
6. Select only the verified **Accessibility (AGI) Tags** listed in `agi-accessibility-tags.json`.
7. In the **Test** step, open the official YouTube Playables Test Suite QR/preview on Desktop Web, Mobile Web, YouTube Android, and YouTube iOS.
8. In **Age rating**, fill out the IARC questionnaire using `iarc-questionnaire-draft.json`.
9. Click **Submit for review** (up to 10 games in review per channel). Once approved (**Ready to publish**), click **Publish**.

## Path B: Official Non-Exclusive Distributor (Playgama / Mediacube)
If your channel is not yet invited to the Private Preview Developer Portal:
1. Submit `solstice-links-v1.0.0-bundle.zip` + `thumbnails/` + `metadata.json` through a non-exclusive Playables partner (e.g., Playgama or Mediacube).
2. Keep full IP ownership while launching in ~2–4 weeks and building initial engagement signals.

## Post-Launch Autonomous LiveOps Loop
Once monthly Playables / AdSense CSV reports arrive, place the CSV in `games/solstice-links/analytics/` and run:
```bash
npm run analytics:ingest -- solstice-links games/solstice-links/analytics/<report>.csv
```
This automatically generates a prioritized optimization sprint brief for the `liveops-optimizer` agent.
