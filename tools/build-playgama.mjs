#!/usr/bin/env node
/**
 * Builds, certifies, and packages a multi-platform Playgama Bridge v2 ZIP
 * alongside the existing pure YouTube Playables release kit.
 *
 * Usage:
 *   node tools/build-playgama.mjs <game-slug>
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function mustReadJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing ${label}: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error('Usage: node tools/build-playgama.mjs <game-slug>');
    process.exit(1);
  }

  const gameDir = path.join(ROOT, 'games', slug);
  const project = mustReadJson(path.join(gameDir, 'project.json'), 'project.json');
  const gdd = mustReadJson(path.join(gameDir, 'artifacts', '03-gdd-monetization.json'), 'GDD');

  // 1. Build Playgama target (dist-playgama/)
  console.log(`\n[1/3] Building Playgama Bridge v2 target for ${slug}...`);
  execFileSync('npx', ['vite', 'build', '--config', 'vite.config.ts'], {
    cwd: gameDir,
    stdio: 'inherit',
    env: { ...process.env, PLAYGAMA_BUILD: '1' },
  });

  // 2. Certify Playgama build + verify zero leakage into YouTube dist/
  console.log(`\n[2/3] Running Playgama Bridge v2 static + live Chromium certification for ${slug}...`);
  execFileSync('node', [path.join(ROOT, 'tools', 'certify-playgama.mjs'), slug], {
    cwd: ROOT,
    stdio: 'inherit',
  });

  // 3. Package Playgama ZIP into releases/<slug>-v<version>/
  const releaseName = `${slug}-v${project.version}`;
  const releaseDir = path.join(ROOT, 'releases', releaseName);
  fs.mkdirSync(releaseDir, { recursive: true });

  const pgDist = path.join(gameDir, 'dist-playgama');
  const pgZipPath = path.join(releaseDir, `${releaseName}-playgama.zip`);
  if (fs.existsSync(pgZipPath)) fs.rmSync(pgZipPath);
  execFileSync('zip', ['-r', '-q', '-9', pgZipPath, '.'], { cwd: pgDist });
  const pgZipBytes = fs.statSync(pgZipPath).size;

  // Copy certification report into release folder
  fs.copyFileSync(
    path.join(gameDir, 'artifacts', '05b-playgama-certification.json'),
    path.join(releaseDir, 'playgama-certification-report.json')
  );

  const enLoc = gdd.storeLocalizations?.en || {};
  const description = enLoc.description || gdd.storeDescription || gdd.elevatorPitch || project.title;
  const howToPlay =
    gdd.howToPlay ||
    gdd.coreLoop?.summary ||
    `Play ${project.title} with touch, mouse, or keyboard controls. Complete stages, collect upgrades, and climb the Endless Prestige leaderboard.`;

  const handoff = `# Playgama Multi-Platform Submission Kit — ${project.title} (v${project.version})

**Playgama Bridge SDK:** \`v2.5.4\` (CDN \`https://bridge.playgama.com/v2/stable/playgama-bridge.js\` + local \`./playgama-bridge.js\` fallback + \`./playgama-bridge-config.json\`)
**Archive to Upload:** \`${releaseName}-playgama.zip\` (${(pgZipBytes / 1024).toFixed(1)} KiB zipped)
**Automated Playgama Verification:** \`PASS\` (see \`playgama-certification-report.json\`)
**Companion Pure YouTube Archive:** \`${releaseName}-bundle.zip\` (kept 100% separate for direct Google Playables Portal)

---

## Playgama Developer Console Form (Copy-Paste Ready)
- **Portal:** https://developer.playgama.com/ (Sign up free -> **Add Game** -> upload \`${releaseName}-playgama.zip\`)
- **Title:** \`${project.title}\`
- **Engine:** \`Phaser\` (HTML5 / TypeScript)
- **Category:** \`${gdd.genre || 'Arcade'}\`
- **Orientations:** Horizontal (Landscape) + Vertical (Portrait)
- **Supported Devices:** \`DESKTOP\`, \`ANDROID\`, \`IOS\`
- **Supported Languages:** \`en\`, \`es\`, \`pt\`, \`fr\`, \`de\`, \`ja\`, \`ko\`
- **Distribution:** Enable Playgama + MSN + CrazyGames + Poki + Yandex + Y8 + GameDistribution + Xiaomi + TikTok (note: exclude YouTube inside Playgama ONLY if you later sign an exclusive YouTube deal; otherwise Playgama can distribute non-exclusively!)
- **Covers (already rendered in \`thumbnails/\`):**
  - Landscape \`16:9\`: \`thumbnails/thumbnail-16x9.png\`
  - Square \`1:1\`: \`thumbnails/thumbnail-1x1.png\`
  - Portrait \`9:16\`: \`thumbnails/thumbnail-9x16.png\`

### Description
\`\`\`text
${description}
\`\`\`

### How to Play
\`\`\`text
${howToPlay}
\`\`\`
`;

  fs.writeFileSync(path.join(releaseDir, 'PLAYGAMA_HANDOFF.md'), handoff, 'utf8');

  console.log(`\n[3/3] Packaged Playgama Multi-Platform Archive:`);
  console.log(`  ZIP     : ${pgZipPath} (${(pgZipBytes / 1024).toFixed(1)} KiB)`);
  console.log(`  Handoff : ${path.join(releaseDir, 'PLAYGAMA_HANDOFF.md')}\n`);
}

main();
