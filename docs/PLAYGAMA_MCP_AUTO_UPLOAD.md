# Playgama MCP Automatic Upload Guide (All 6 Studio Games)

Because the official Playgama Antigravity plugin (`https://github.com/Playgama/playgama-plugins`) connects to `https://developer.playgama.com/api/mcp` via **interactive browser OAuth only** (*"There is no token to create or copy"*) and installs via the local `agy` CLI, run these 3 steps **once on your local computer** to automatically create, populate, upload, and publish all 6 certified games to Playgama!

---

## Step 1: Install the Playgama Plugin & Pull the Repo Locally

Run on your own computer (where local Antigravity / `agy` CLI is installed):

```bash
agy plugin install https://github.com/Playgama/playgama-plugins
git clone https://github.com/CryptoPrince9/yt-playables-studio.git && cd yt-playables-studio && git pull origin main
```

---

## Step 2: Sign In Once in Local Antigravity

1. Open the `yt-playables-studio` folder in your **local Antigravity** app.
2. Run `/plugin` in chat, expand **`playgama`** under **Installed**, and click **Sign in**.
3. Click **Allow** in the browser window on `developer.playgama.com` (and paste the code back if Antigravity prompts for it).

---

## Step 3: Paste This Single Prompt to Auto-Upload All 6 Games

```text
Using the connected Playgama MCP server, create/update, upload builds + exact-size covers, and publish for qualification all 6 Playgama Bridge v2.5.4 certified HTML5 games in releases/.

First call list_applications (avoid duplicates) and get_game_categories. For each game use engine="js", agent="antigravity", and read its title, description, how-to-play, tags, and supported languages (EN, ES, PT, FR, DE, JA, KO) from PLAYGAMA_HANDOFF.md:

1. Prism Orbit (Arcade / Action)
   - Build ZIP: releases/prism-orbit-v1.0.0/prism-orbit-v1.0.0-playgama.zip
   - Metadata: releases/prism-orbit-v1.0.0/PLAYGAMA_HANDOFF.md
   - Covers (exact Playgama slots):
     * square (800x800): releases/prism-orbit-v1.0.0/thumbnails/playgama-cover-800x800.png
     * portrait (1080x1920): releases/prism-orbit-v1.0.0/thumbnails/thumb-9x16.png
     * landscape (1920x1080): releases/prism-orbit-v1.0.0/thumbnails/thumb-16x9.png

2. Bloom Spire (Simulation / Puzzle)
   - Build ZIP: releases/bloom-spire-v1.0.0/bloom-spire-v1.0.0-playgama.zip
   - Metadata: releases/bloom-spire-v1.0.0/PLAYGAMA_HANDOFF.md
   - Covers:
     * square (800x800): releases/bloom-spire-v1.0.0/thumbnails/playgama-cover-800x800.png
     * portrait (1080x1920): releases/bloom-spire-v1.0.0/thumbnails/thumb-9x16.png
     * landscape (1920x1080): releases/bloom-spire-v1.0.0/thumbnails/thumb-16x9.png

3. Drift Canyon (Racing)
   - Build ZIP: releases/drift-canyon-v1.0.0/drift-canyon-v1.0.0-playgama.zip
   - Metadata: releases/drift-canyon-v1.0.0/PLAYGAMA_HANDOFF.md
   - Covers:
     * square (800x800): releases/drift-canyon-v1.0.0/thumbnails/playgama-cover-800x800.png
     * portrait (1080x1920): releases/drift-canyon-v1.0.0/thumbnails/thumb-9x16.png
     * landscape (1920x1080): releases/drift-canyon-v1.0.0/thumbnails/thumb-16x9.png

4. Aegis Bastion (Strategy / Tower Defense)
   - Build ZIP: releases/aegis-bastion-v1.0.0/aegis-bastion-v1.0.0-playgama.zip
   - Metadata: releases/aegis-bastion-v1.0.0/PLAYGAMA_HANDOFF.md
   - Covers:
     * square (800x800): releases/aegis-bastion-v1.0.0/thumbnails/playgama-cover-800x800.png
     * portrait (1080x1920): releases/aegis-bastion-v1.0.0/thumbnails/thumb-9x16.png
     * landscape (1920x1080): releases/aegis-bastion-v1.0.0/thumbnails/thumb-16x9.png

5. Ricochet Forge (Action / Arcade)
   - Build ZIP: releases/ricochet-forge-v1.0.0/ricochet-forge-v1.0.0-playgama.zip
   - Metadata: releases/ricochet-forge-v1.0.0/PLAYGAMA_HANDOFF.md
   - Covers:
     * square (800x800): releases/ricochet-forge-v1.0.0/thumbnails/playgama-cover-800x800.png
     * portrait (1080x1920): releases/ricochet-forge-v1.0.0/thumbnails/thumb-9x16.png
     * landscape (1920x1080): releases/ricochet-forge-v1.0.0/thumbnails/thumb-16x9.png

6. Solstice Links (Sports)
   - Build ZIP: releases/solstice-links-v1.0.0/solstice-links-v1.0.0-playgama.zip
   - Metadata: releases/solstice-links-v1.0.0/PLAYGAMA_HANDOFF.md
   - Covers:
     * square (800x800): releases/solstice-links-v1.0.0/thumbnails/playgama-cover-800x800.png
     * portrait (1080x1920): releases/solstice-links-v1.0.0/thumbnails/thumb-9x16.png
     * landscape (1920x1080): releases/solstice-links-v1.0.0/thumbnails/thumb-16x9.png

For each game:
1. create_application (if not already listed) -> update_application_form (with matching category, desktop+mobile devices, all 7 languages, English description & how-to-play).
2. Upload the *-playgama.zip archive (version "1.0.0") via start_archive_upload -> PUT -> confirm_archive_upload and poll get_archive_status until build check passes.
3. Upload all 3 exact-size covers (800x800 square, 1080x1920 portrait, 1920x1080 landscape) via start_cover_upload -> PUT -> confirm_cover_upload.
4. Run publish_for_qualification and wait until each game is live, then return a table with all 6 Playgama application IDs, QA Tool links, and live public qualification URLs!
```

> **Note from Playgama MCP Docs:** Playgama deliberately keeps final "Submit to Moderation" as a human click in the Developer Console (or automatic handover once qualification targets are met). Everything else — game creation, form metadata, ZIP upload, build check, 3 exact-size covers, and live qualification publishing — runs 100% automatically via the prompt above!
