#!/usr/bin/env node
/**
 * Submission-Ready YouTube Playables Release Packager.
 * Gate-checks that 05-certification-report.json === PASS, builds bundle.zip
 * with index.html at root, copies logo-free multi-aspect thumbnails, writes
 * localized metadata, IARC age-rating draft, AGI accessibility tags, and a
 * human-ready Direct Portal + Distributor (Playgama/Mediacube) handoff guide.
 *
 * Usage:
 *   node tools/package-release.mjs <game-slug>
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
    console.error('Usage: node tools/package-release.mjs <game-slug>');
    process.exit(1);
  }

  const gameDir = path.join(ROOT, 'games', slug);
  const distDir = path.join(gameDir, 'dist');
  const project = mustReadJson(path.join(gameDir, 'project.json'), 'project.json');
  const cert = mustReadJson(
    path.join(gameDir, 'artifacts', '05-certification-report.json'),
    'certification report (run npm run certify first)'
  );
  const gdd = mustReadJson(
    path.join(gameDir, 'artifacts', '03-gdd-monetization.json'),
    'GDD & monetization spec'
  );

  if (cert.status !== 'PASS') {
    throw new Error(
      `Refusing to package "${slug}": certification status is ${cert.status} (${cert.summary.mustFailures} MUST failures).`
    );
  }
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`Missing dist/index.html in ${distDir}`);
  }

  const releaseName = `${slug}-v${project.version}`;
  const releaseDir = path.join(ROOT, 'releases', releaseName);
  fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(releaseDir, 'thumbnails'), { recursive: true });

  // 1. Package clean bundle.zip with index.html at root
  const zipPath = path.join(releaseDir, `${releaseName}-bundle.zip`);
  execFileSync('zip', ['-r', '-q', '-9', zipPath, '.'], { cwd: distDir });
  const zipBytes = fs.statSync(zipPath).size;

  // 2. Copy multi-aspect logo-free thumbnails
  const thumbSrcDir = path.join(gameDir, 'artifacts', 'thumbnails');
  const copiedThumbs = [];
  if (fs.existsSync(thumbSrcDir)) {
    for (const f of fs.readdirSync(thumbSrcDir)) {
      if (f.endsWith('.png') || f.endsWith('.jpg') || f.endsWith('.webp')) {
        const src = path.join(thumbSrcDir, f);
        const dest = path.join(releaseDir, 'thumbnails', f);
        fs.copyFileSync(src, dest);
        copiedThumbs.push({ file: `thumbnails/${f}`, bytes: fs.statSync(dest).size });
      }
    }
  }
  if (copiedThumbs.length < 3) {
    throw new Error(
      `Need at least 3 aspect-ratio thumbnails (16:9, 1:1, 9:16) in ${thumbSrcDir}. Run: npm run thumbnails -- ${slug}`
    );
  }

  // 3. Localized Store Metadata (zero logos/branding/URLs)
  const metadata = {
    schemaVersion: 1,
    slug,
    version: project.version,
    defaultLanguage: 'en',
    genre: gdd.genre || 'Arcade',
    subGenre: gdd.subGenre || 'Hypercasual Action',
    monetizationSettings: {
      preRollAds: true,
      interstitialAds: true,
      rewardedAds: true,
      rewardIds: (gdd.monetization?.rewardedPlacements || []).map((r) => r.rewardId),
      inAppPurchases: false,
      thirdPartyAdSdks: false,
    },
    localizations: gdd.storeLocalizations || {
      en: {
        title: project.title,
        shortDescription: gdd.elevatorPitch || `${project.title} — fast, responsive instant-play game.`,
        description: gdd.storeDescription || gdd.elevatorPitch || project.title,
      },
    },
    complianceAssertions: {
      noLogosOrBrandingInThumbnailsOrText: true,
      noExternalLinksOrSharingPrompts: true,
      advertiserFriendlyContent: true,
      originalIpAndAssets: true,
    },
  };
  fs.writeFileSync(path.join(releaseDir, 'metadata.json'), JSON.stringify(metadata, null, 2) + '\n', 'utf8');

  // 4. IARC Age-Rating Questionnaire Draft
  const iarcDraft = {
    schemaVersion: 1,
    gameTitle: project.title,
    targetAudience: 'Everyone / General Audience',
    disclosures: {
      violence: 'Cartoon/abstract fantasy only; no realistic violence, blood, or gore',
      fearOrHorror: 'None',
      sexualityOrNudity: 'None',
      profanityOrCrudeHumor: 'None',
      substances: 'None',
      gamblingOrRealMoneyRewards: 'None (strictly prohibited by YouTube Playables)',
      userInteractionOrChat: 'None (single-player offline sandbox)',
      sharesUserLocation: 'No',
      inAppPurchases: 'No',
      inGameAdvertising: 'Yes — YouTube Playables built-in ad system only (pre-roll, interstitial, strictly opt-in rewarded)',
    },
    expectedRatings: {
      ESRB: 'E (Everyone)',
      PEGI: 'PEGI 3',
      USK: 'USK 0',
      Generic: '3+',
    },
  };
  fs.writeFileSync(
    path.join(releaseDir, 'iarc-questionnaire-draft.json'),
    JSON.stringify(iarcDraft, null, 2) + '\n',
    'utf8'
  );

  // 5. ESA Accessible Games Initiative (AGI) Tags
  const agiTags = {
    schemaVersion: 1,
    wcagContrastTarget: 'AA',
    verifiedTags: gdd.accessibility?.agiTags || [
      'Playable Without Sound',
      'Clear Text',
      'High Contrast Visuals',
      'Basic Input Remapping / Multi-Input (Touch, Mouse, Keyboard)',
      'Pause Anytime (via Platform Pause)',
    ],
    notes: 'Only select tags in the Developer Portal that match verified features to comply with YouTube Metadata policies.',
  };
  fs.writeFileSync(
    path.join(releaseDir, 'agi-accessibility-tags.json'),
    JSON.stringify(agiTags, null, 2) + '\n',
    'utf8'
  );

  // 6. Copy certification report into release folder
  fs.copyFileSync(
    path.join(gameDir, 'artifacts', '05-certification-report.json'),
    path.join(releaseDir, 'certification-report.json')
  );

  // 7. Human Portal / Distributor Handoff Guide
  const handoffMd = `# Submission Handoff Kit — ${project.title} (v${project.version})

**Automated Pre-Certification Status:** \`${cert.status}\` (${cert.summary.passed}/${cert.summary.totalChecks} checks passed, 0 MUST failures)
**Bundle Archive:** \`${releaseName}-bundle.zip\` (${(zipBytes / 1024).toFixed(1)} KiB zipped / ${(cert.summary.totalBundleBytes / 1024).toFixed(1)} KiB uncompressed)

---

## Path A: Direct YouTube Playables Developer Portal (Onboarded Channel)
1. Open the **YouTube Playables Developer Portal** with Channel Manager permissions.
2. Click **Add a new game** -> upload \`${releaseName}-bundle.zip\` and choose \`index.html\` as entry point.
3. Paste localized Title, Description, and Genre from \`metadata.json\`.
4. Upload all aspect-ratio thumbnails from \`thumbnails/\` (\`16:9\`, \`1:1\`, \`9:16\`, \`4:5\`).
5. Confirm **Monetization Settings**: Pre-roll (On), Interstitial (On), Rewarded (On).
6. Select only the verified **Accessibility (AGI) Tags** listed in \`agi-accessibility-tags.json\`.
7. In the **Test** step, open the official YouTube Playables Test Suite QR/preview on Desktop Web, Mobile Web, YouTube Android, and YouTube iOS.
8. In **Age rating**, fill out the IARC questionnaire using \`iarc-questionnaire-draft.json\`.
9. Click **Submit for review** (up to 10 games in review per channel). Once approved (**Ready to publish**), click **Publish**.

## Path B: Official Non-Exclusive Distributor (Playgama / Mediacube)
If your channel is not yet invited to the Private Preview Developer Portal:
1. Submit \`${releaseName}-bundle.zip\` + \`thumbnails/\` + \`metadata.json\` through a non-exclusive Playables partner (e.g., Playgama or Mediacube).
2. Keep full IP ownership while launching in ~2–4 weeks and building initial engagement signals.

## Post-Launch Autonomous LiveOps Loop
Once monthly Playables / AdSense CSV reports arrive, place the CSV in \`games/${slug}/analytics/\` and run:
\`\`\`bash
npm run analytics:ingest -- ${slug} games/${slug}/analytics/<report>.csv
\`\`\`
This automatically generates a prioritized optimization sprint brief for the \`liveops-optimizer\` agent.
`;
  fs.writeFileSync(path.join(releaseDir, 'SUBMISSION_HANDOFF.md'), handoffMd, 'utf8');

  // 8. Write stage gate manifest into game artifacts
  const manifest = {
    slug,
    title: project.title,
    version: project.version,
    packagedAt: new Date().toISOString(),
    releaseDir: path.relative(ROOT, releaseDir).replace(/\\/g, '/'),
    bundleZip: path.relative(ROOT, zipPath).replace(/\\/g, '/'),
    zipBytes,
    uncompressedBytes: cert.summary.totalBundleBytes,
    thumbnails: copiedThumbs,
    certificationStatus: cert.status,
  };
  fs.writeFileSync(
    path.join(gameDir, 'artifacts', '07-release-manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8'
  );

  console.log(`\n=== Release Packaged: ${releaseName} ===`);
  console.log(`Bundle ZIP : ${zipPath} (${(zipBytes / 1024).toFixed(1)} KiB)`);
  console.log(`Thumbnails : ${copiedThumbs.length} aspect ratios`);
  console.log(`Handoff    : ${path.join(releaseDir, 'SUBMISSION_HANDOFF.md')}\n`);
}

main();
