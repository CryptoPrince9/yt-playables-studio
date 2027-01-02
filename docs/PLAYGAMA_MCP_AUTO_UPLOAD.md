# Playgama MCP Automatic Upload Guide (All 6 Studio Games)

Because the official Playgama Antigravity plugin (`https://github.com/Playgama/playgama-plugins`) connects to `https://developer.playgama.com/api/mcp` via **interactive browser OAuth** (with no API token to copy) and installs via the local `agy` CLI, run this **once on your local computer** to automatically upload all 6 certified `*-playgama.zip` builds, logo-free thumbnails, and metadata directly from `releases/`.

---

## Step 1: Install the Playgama Plugin Locally (1 command)

On your own machine (where the local Antigravity app / `agy` CLI is installed):

```bash
agy plugin install https://github.com/Playgama/playgama-plugins
```

Clone or pull the studio repository if you haven't already:

```bash
git clone https://github.com/CryptoPrince9/yt-playables-studio.git
cd yt-playables-studio
git pull origin main
```

---

## Step 2: Sign In Once to Playgama MCP

1. Open `yt-playables-studio` in your **local Antigravity** session.
2. Run `/mcp` in chat.
3. Select **`playgama_playgama`** and sign in once in the browser window that opens.

---

## Step 3: Copy & Paste This Single Prompt to Auto-Upload All 6 Games

```text
Using the connected playgama_playgama MCP tools, create/update and upload all 6 Playgama-certified HTML5 games in this repository from releases/:

1. Prism Orbit (Arcade / Action)
   - ZIP: releases/prism-orbit-v1.0.0/prism-orbit-v1.0.0-playgama.zip
   - Handoff & copy: releases/prism-orbit-v1.0.0/PLAYGAMA_HANDOFF.md
   - Thumbnails: releases/prism-orbit-v1.0.0/thumbnails/ (thumb-16x9.png, thumb-1x1.png, thumb-9x16.png, thumb-4x5.png)

2. Bloom Spire (Simulation / Cozy Hex Merge)
   - ZIP: releases/bloom-spire-v1.0.0/bloom-spire-v1.0.0-playgama.zip
   - Handoff & copy: releases/bloom-spire-v1.0.0/PLAYGAMA_HANDOFF.md
   - Thumbnails: releases/bloom-spire-v1.0.0/thumbnails/

3. Drift Canyon (Racing / Arcade Drift)
   - ZIP: releases/drift-canyon-v1.0.0/drift-canyon-v1.0.0-playgama.zip
   - Handoff & copy: releases/drift-canyon-v1.0.0/PLAYGAMA_HANDOFF.md
   - Thumbnails: releases/drift-canyon-v1.0.0/thumbnails/

4. Aegis Bastion (Strategy / Tactical Tower Defense)
   - ZIP: releases/aegis-bastion-v1.0.0/aegis-bastion-v1.0.0-playgama.zip
   - Handoff & copy: releases/aegis-bastion-v1.0.0/PLAYGAMA_HANDOFF.md
   - Thumbnails: releases/aegis-bastion-v1.0.0/thumbnails/

5. Ricochet Forge (Action / Roguelite Brick-Breaker)
   - ZIP: releases/ricochet-forge-v1.0.0/ricochet-forge-v1.0.0-playgama.zip
   - Handoff & copy: releases/ricochet-forge-v1.0.0/PLAYGAMA_HANDOFF.md
   - Thumbnails: releases/ricochet-forge-v1.0.0/thumbnails/

6. Solstice Links (Sports / Floating Sky-Island Mini-Golf)
   - ZIP: releases/solstice-links-v1.0.0/solstice-links-v1.0.0-playgama.zip
   - Handoff & copy: releases/solstice-links-v1.0.0/PLAYGAMA_HANDOFF.md
   - Thumbnails: releases/solstice-links-v1.0.0/thumbnails/

For each game:
- Upload the *-playgama.zip build (Playgama Bridge v2.5.4 certified 16/16).
- Populate title, short/full description, genre, tags, controls, and 7 supported languages (EN, ES, PT, FR, DE, JA, KO) from PLAYGAMA_HANDOFF.md.
- Upload the matching aspect-ratio thumbnails from thumbnails/.
- Submit each game for Playgama QA review and return a status table with all 6 Playgama game IDs and submission statuses.
```

---

## Pre-Upload Verification Checklist (Already Passed 100%)

Every `*-playgama.zip` in `releases/` was verified with `npm run certify:playgama -- <slug>` (`16/16` static + live headless Chromium checks):
- Official `@playgama/bridge@2.5.4` CDN-first loader with local `./playgama-bridge.js` offline fallback + `./playgama-bridge-config.json`.
- Strict monotonic `platform.sendMessage('loading_progress', ...)` -> `game_ready`, `gameplay_started`, `level_started`, `level_completed`, `level_failed`.
- Zero YouTube Playables SDK (`youtube.com/game_api`) references in Playgama builds, and strictly zero Playgama references in YouTube builds.
- Responsive full-bleed viewport (`9:16` mobile portrait through `21:9` desktop) with touch, mouse, and keyboard parity.
- Interstitial & opt-in rewarded ad hooks cleanly hidden whenever `bridge.advertisement.isRewardedSupported` is false.
