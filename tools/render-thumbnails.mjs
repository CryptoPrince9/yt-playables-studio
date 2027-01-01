#!/usr/bin/env node
/**
 * Zero-Cost Multi-Aspect YouTube Playables Thumbnail Renderer.
 * Renders games/<slug>/artifacts/thumbnail-art.html via headless Chromium into
 * YouTube Playables required aspect ratios (no prohibited logos or watermarks).
 *
 * Usage:
 *   node tools/render-thumbnails.mjs <game-slug> [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const ASPECTS = [
  { name: 'thumb-16x9.png', width: 1920, height: 1080, ratio: '16:9' },
  { name: 'thumb-1x1.png', width: 1080, height: 1080, ratio: '1:1' },
  { name: 'thumb-9x16.png', width: 1080, height: 1920, ratio: '9:16' },
  { name: 'thumb-4x5.png', width: 960, height: 1200, ratio: '4:5' },
];

async function main() {
  const args = process.argv.slice(2);
  const slug = args[0];
  if (!slug) {
    console.error('Usage: node tools/render-thumbnails.mjs <game-slug> [--out <dir>]');
    process.exit(1);
  }
  let outDir = path.join(ROOT, 'games', slug, 'artifacts', 'thumbnails');
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) outDir = path.resolve(args[++i]);
  }

  const artPath = path.join(ROOT, 'games', slug, 'artifacts', 'thumbnail-art.html');
  if (!fs.existsSync(artPath)) {
    throw new Error(`Thumbnail art plate not found: ${artPath}`);
  }
  const html = fs.readFileSync(artPath, 'utf8');
  fs.mkdirSync(outDir, { recursive: true });

  const chromePath = fs.existsSync('/usr/bin/google-chrome')
    ? '/usr/bin/google-chrome'
    : undefined;

  const browser = await chromium.launch({
    headless: true,
    executablePath: chromePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const generated = [];
    for (const spec of ASPECTS) {
      const page = await browser.newPage({
        viewport: { width: spec.width, height: spec.height },
        deviceScaleFactor: 1,
      });
      // Block any external network calls to guarantee self-contained artwork
      await page.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith('data:') || u.startsWith('about:') || u.startsWith('blob:')) {
          return route.continue();
        }
        return route.abort('blockedbyclient');
      });
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate((ratio) => {
        document.documentElement.dataset.aspect = ratio;
      }, spec.ratio);
      await page.waitForTimeout(100);
      const outPath = path.join(outDir, spec.name);
      await page.screenshot({ path: outPath, type: 'png' });
      await page.close();
      const bytes = fs.statSync(outPath).size;
      generated.push({ ...spec, path: outPath, bytes });
      console.log(`Rendered ${spec.name} (${spec.width}x${spec.height}, ${(bytes / 1024).toFixed(1)} KiB)`);
    }
    console.log(`All ${generated.length} logo-free thumbnails written to ${outDir}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Thumbnail rendering failed:', err);
  process.exit(1);
});
