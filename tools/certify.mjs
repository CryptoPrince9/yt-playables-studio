#!/usr/bin/env node
/**
 * Automated YouTube Playables Certification & Playtesting Auditor.
 * Runs BOTH static bundle validation and live headless Chromium verification
 * against Google's official YouTube Playables MUST/SHOULD certification rules.
 *
 * Usage:
 *   node tools/certify.mjs <game-slug> [--out <report-path>] [--screenshots <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

const SAFE_SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;
const MIB = 1024 * 1024;
const KIB = 1024;

function walkFiles(dir, baseDir = dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      const stat = fs.statSync(full);
      results.push({ full, rel, size: stat.size });
    }
  }
  return results;
}

function runStaticAudit(distDir) {
  const checks = [];
  const addCheck = (id, severity, passed, detail, metric = undefined) => {
    checks.push({ id, severity, passed, detail, ...(metric !== undefined ? { metric } : {}) });
  };

  if (!fs.existsSync(distDir)) {
    addCheck('dist-exists', 'MUST', false, `Build output directory not found: ${distDir}`);
    return { checks, files: [], totalBytes: 0 };
  }

  const files = walkFiles(distDir);
  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
  const maxFile = files.reduce((best, f) => (f.size > best.size ? f : best), { rel: '', size: 0 });

  const indexFile = files.find((f) => f.rel === 'index.html');
  addCheck('root-index-html', 'MUST', Boolean(indexFile), indexFile ? 'index.html present at bundle root' : 'Missing index.html at bundle root');

  // File count <= 8000
  addCheck(
    'file-count',
    'MUST',
    files.length <= 8000,
    `${files.length} files (limit: 8000)`,
    files.length
  );

  // Total bundle size < 250 MiB (target < 15 MiB)
  addCheck(
    'total-bundle-size',
    'MUST',
    totalBytes < 250 * MIB,
    `${(totalBytes / MIB).toFixed(2)} MiB total (MUST < 250 MiB)`,
    totalBytes
  );
  addCheck(
    'initial-bundle-target',
    'SHOULD',
    totalBytes < 15 * MIB,
    `${(totalBytes / MIB).toFixed(2)} MiB total (SHOULD < 15 MiB; studio target < 5 MiB)`,
    totalBytes
  );
  addCheck(
    'initial-bundle-hard-cap',
    'MUST',
    totalBytes < 30 * MIB,
    `${(totalBytes / MIB).toFixed(2)} MiB total (MUST < 30 MiB initial load)`,
    totalBytes
  );

  // Max individual file < 30 MiB
  addCheck(
    'single-file-max',
    'MUST',
    maxFile.size < 30 * MIB,
    `Largest file "${maxFile.rel}" is ${(maxFile.size / KIB).toFixed(1)} KiB (MUST < 30 MiB)`,
    maxFile.size
  );

  // Strict filenames: [A-Za-z0-9_.-]
  const invalidNames = files
    .filter((f) => f.rel.split('/').some((seg) => !SAFE_SEGMENT_RE.test(seg)))
    .map((f) => f.rel);
  addCheck(
    'safe-filenames',
    'MUST',
    invalidNames.length === 0,
    invalidNames.length === 0
      ? 'All filenames match [A-Za-z0-9_.-]'
      : `Invalid filenames: ${invalidNames.join(', ')}`
  );

  // index.html SDK load order & relative path checks
  if (indexFile) {
    const html = fs.readFileSync(indexFile.full, 'utf8');
    const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)];
    const sdkIdx = scriptTags.findIndex((m) =>
      /src\s*=\s*["']https:\/\/www\.youtube\.com\/game_api\/v1["']/i.test(m[1])
    );
    const sdkTag = sdkIdx >= 0 ? scriptTags[sdkIdx][1] : '';
    const isBlocking = sdkIdx >= 0 && !/\b(async|defer)\b/i.test(sdkTag);
    const isFirstScript = sdkIdx === 0;

    addCheck(
      'sdk-script-present',
      'MUST',
      sdkIdx >= 0,
      sdkIdx >= 0
        ? 'YouTube Playables SDK script tag found'
        : 'Missing <script src="https://www.youtube.com/game_api/v1"></script>'
    );
    addCheck(
      'sdk-script-blocking-first',
      'MUST',
      isFirstScript && isBlocking,
      isFirstScript && isBlocking
        ? 'SDK loads as first blocking <script> before any game code'
        : `SDK must be first <script> without async/defer (index=${sdkIdx}, blocking=${isBlocking})`
    );

    // Check for absolute paths in index.html
    const absPaths = [...html.matchAll(/(?:src|href)\s*=\s*["'](\/[^"']+)["']/gi)].map((m) => m[1]);
    addCheck(
      'relative-paths-html',
      'MUST',
      absPaths.length === 0,
      absPaths.length === 0
        ? 'No absolute paths found in index.html'
        : `Absolute paths forbidden in Playables: ${absPaths.join(', ')}`
    );

    // Check for disallowed external resource links in HTML
    const externalUrls = [...html.matchAll(/https?:\/\/[^\s"'<>]+/gi)]
      .map((m) => m[0])
      .filter((u) => u !== 'https://www.youtube.com/game_api/v1' && !u.startsWith('http://www.w3.org/'));
    addCheck(
      'no-external-urls-html',
      'MUST',
      externalUrls.length === 0,
      externalUrls.length === 0
        ? 'No external URLs in index.html (besides Playables SDK)'
        : `Disallowed external URLs in HTML: ${externalUrls.join(', ')}`
    );
  }

  // Static JS scan on game app code (exclude vendor engine chunk to avoid Phaser internals false positives)
  const appJsFiles = files.filter(
    (f) => f.rel.endsWith('.js') && !f.rel.includes('engine-phaser')
  );
  const staticViolations = [];
  for (const jf of appJsFiles) {
    const content = fs.readFileSync(jf.full, 'utf8');
    if (/visibilitychange/.test(content)) {
      staticViolations.push(`${jf.rel}: uses visibilitychange (forbidden; use ytgame.system.onPause/onResume)`);
    }
    if (/navigator\.language/.test(content)) {
      staticViolations.push(`${jf.rel}: uses navigator.language (must use ytgame.system.getLanguage())`);
    }
    if (/window\.open\s*\(/.test(content)) {
      staticViolations.push(`${jf.rel}: calls window.open() (external links prohibited)`);
    }
  }
  addCheck(
    'static-api-hygiene',
    'MUST',
    staticViolations.length === 0,
    staticViolations.length === 0
      ? 'No forbidden browser APIs (visibilitychange, navigator.language, window.open) in app code'
      : staticViolations.join('; ')
  );

  return { checks, files, totalBytes };
}

function startStaticServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath.replace(/^\/+/, ''));
      const filePath = path.resolve(distDir, rel);
      if (!filePath.startsWith(path.resolve(distDir))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function runLiveAudit(distDir, screenshotsDir) {
  const checks = [];
  const addCheck = (id, severity, passed, detail, metric = undefined) => {
    checks.push({ id, severity, passed, detail, ...(metric !== undefined ? { metric } : {}) });
  };

  const mockScript = fs.readFileSync(path.join(__dirname, 'ytgame-mock.js'), 'utf8');
  const { server, url } = await startStaticServer(distDir);

  let browser;
  const externalRequests = [];
  const consoleErrors = [];
  const pageErrors = [];
  const screenshotPaths = [];

  try {
    const chromePath = fs.existsSync('/usr/bin/google-chrome')
      ? '/usr/bin/google-chrome'
      : undefined;

    browser = await chromium.launch({
      headless: true,
      executablePath: chromePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
    });

    const page = await context.newPage();

    // Intercept network: allow local server & mock the YouTube Playables SDK script;
    // fail & abort ANY external network call!
    await page.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl === 'https://www.youtube.com/game_api/v1') {
        await route.fulfill({
          status: 200,
          contentType: 'application/javascript; charset=utf-8',
          body: mockScript,
        });
        return;
      }
      if (
        reqUrl.startsWith(url) ||
        reqUrl.startsWith('data:') ||
        reqUrl.startsWith('blob:')
      ) {
        await route.continue();
        return;
      }
      externalRequests.push(reqUrl);
      await route.abort('blockedbyclient');
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    // 1. Load & measure time to gameReady()
    const navStart = Date.now();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Wait up to 8s for gameReady()
    let readyAudit = null;
    for (let i = 0; i < 40; i++) {
      readyAudit = await page.evaluate(() => window.__YTGAME_MOCK_CTRL__?.getAudit() ?? null);
      if (readyAudit && readyAudit.gameReadyAt !== null) break;
      await page.waitForTimeout(200);
    }
    const wallLoadMs = Date.now() - navStart;

    addCheck(
      'first-frame-ready',
      'MUST',
      Boolean(readyAudit && readyAudit.firstFrameReadyAt !== null),
      readyAudit?.firstFrameReadyAt !== null
        ? `firstFrameReady() called at ${readyAudit.firstFrameReadyAt} ms`
        : 'firstFrameReady() was NEVER called',
      readyAudit?.firstFrameReadyAt ?? null
    );
    addCheck(
      'game-ready-signal',
      'MUST',
      Boolean(readyAudit && readyAudit.gameReadyAt !== null),
      readyAudit?.gameReadyAt !== null
        ? `gameReady() called at ${readyAudit.gameReadyAt} ms (wall ${wallLoadMs} ms)`
        : 'gameReady() was NEVER called',
      readyAudit?.gameReadyAt ?? null
    );
    addCheck(
      'load-time-under-5s',
      'SHOULD',
      Boolean(readyAudit && readyAudit.gameReadyAt !== null && readyAudit.gameReadyAt < 5000),
      `Load-to-interactive: ${readyAudit?.gameReadyAt ?? 'N/A'} ms (SHOULD < 5000 ms)`,
      readyAudit?.gameReadyAt ?? null
    );

    // 2. Verify system listener registration
    addCheck(
      'pause-resume-registered',
      'MUST',
      Boolean(
        readyAudit && readyAudit.pauseListenerCount > 0 && readyAudit.resumeListenerCount > 0
      ),
      `onPause listeners=${readyAudit?.pauseListenerCount ?? 0}, onResume listeners=${readyAudit?.resumeListenerCount ?? 0}`
    );
    addCheck(
      'audio-listener-registered',
      'MUST',
      Boolean(readyAudit && readyAudit.audioListenerCount > 0),
      `onAudioEnabledChange listeners=${readyAudit?.audioListenerCount ?? 0}`
    );
    addCheck(
      'load-data-awaited',
      'MUST',
      Boolean(readyAudit && readyAudit.loadDataCompleted),
      `loadData() completed=${Boolean(readyAudit?.loadDataCompleted)}`
    );

    // 3. Test automated play interaction + start game + playtest burst
    const canvasBox = await page.locator('canvas').first().boundingBox();
    addCheck(
      'canvas-visible',
      'MUST',
      Boolean(canvasBox && canvasBox.width >= 300 && canvasBox.height >= 300),
      canvasBox
        ? `Canvas rendered at ${Math.round(canvasBox.width)}x${Math.round(canvasBox.height)}`
        : 'No visible <canvas> found'
    );

    // Click play/start area & interact using both pointer and keyboard
    if (canvasBox) {
      // Tap center-lower play button area + center
      await page.mouse.click(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.62);
      await page.waitForTimeout(350);
      await page.mouse.click(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.5);
      await page.waitForTimeout(250);

      // Perform a short automated gameplay interaction burst
      for (let step = 0; step < 8; step++) {
        const tx = canvasBox.x + canvasBox.width * (0.25 + ((step * 17) % 50) / 100);
        const ty = canvasBox.y + canvasBox.height * (0.35 + ((step * 13) % 35) / 100);
        await page.mouse.move(tx, ty);
        await page.mouse.down();
        await page.waitForTimeout(60);
        await page.mouse.up();
        await page.keyboard.press(step % 2 === 0 ? 'ArrowRight' : 'ArrowLeft');
        await page.waitForTimeout(100);
      }
    }

    // 4. Test Escape key does NOT call preventDefault()
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // 5. Test onPause / onResume compliance
    const pauseRes = await page.evaluate(async () => {
      window.__YTGAME_MOCK_CTRL__.triggerPause();
      await new Promise((r) => setTimeout(r, 120));
      const pausedFlag = window.__STUDIO_TELEMETRY__?.paused ?? null;
      window.__YTGAME_MOCK_CTRL__.triggerResume();
      await new Promise((r) => setTimeout(r, 120));
      const resumedFlag = window.__STUDIO_TELEMETRY__?.paused ?? null;
      return { pausedFlag, resumedFlag };
    });
    addCheck(
      'pause-resume-behavior',
      'MUST',
      pauseRes.pausedFlag === true && pauseRes.resumedFlag === false,
      `onPause set paused=${pauseRes.pausedFlag}; onResume set paused=${pauseRes.resumedFlag}`
    );

    // 6. Test Audio Mute compliance
    const audioRes = await page.evaluate(async () => {
      window.__YTGAME_MOCK_CTRL__.setAudioEnabled(false);
      await new Promise((r) => setTimeout(r, 80));
      const mutedState = window.__STUDIO_TELEMETRY__?.audioEnabled ?? null;
      window.__YTGAME_MOCK_CTRL__.setAudioEnabled(true);
      await new Promise((r) => setTimeout(r, 80));
      const unmutedState = window.__STUDIO_TELEMETRY__?.audioEnabled ?? null;
      return { mutedState, unmutedState };
    });
    addCheck(
      'audio-mute-compliance',
      'MUST',
      audioRes.mutedState === false && audioRes.unmutedState === true,
      `onAudioEnabledChange(false)->${audioRes.mutedState}, (true)->${audioRes.unmutedState}`
    );

    // 7. Multi-aspect responsive layout & no-black-bars verification
    const viewports = [
      { label: 'portrait-9x16', width: 390, height: 844 },
      { label: 'square-1x1', width: 640, height: 640 },
      { label: 'desktop-16x9', width: 1280, height: 720 },
      { label: 'ultrawide-21x9', width: 1680, height: 720 },
    ];

    if (screenshotsDir) {
      fs.mkdirSync(screenshotsDir, { recursive: true });
    }

    const layoutResults = [];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(300);
      const box = await page.locator('canvas').first().boundingBox();
      const fillsWidth = Boolean(box && Math.abs(box.width - vp.width) <= 4);
      const fillsHeight = Boolean(box && Math.abs(box.height - vp.height) <= 4);
      layoutResults.push({
        ...vp,
        canvasW: box ? Math.round(box.width) : 0,
        canvasH: box ? Math.round(box.height) : 0,
        fullBleed: fillsWidth && fillsHeight,
      });
      if (screenshotsDir) {
        const shotPath = path.join(screenshotsDir, `verify-${vp.label}.png`);
        await page.screenshot({ path: shotPath });
        screenshotPaths.push(shotPath);
      }
    }

    const allFullBleed = layoutResults.every((r) => r.fullBleed);
    addCheck(
      'responsive-all-aspects-no-black-bars',
      'MUST',
      allFullBleed,
      layoutResults
        .map((r) => `${r.label}: ${r.canvasW}x${r.canvasH} (${r.fullBleed ? 'OK' : 'MISMATCH'})`)
        .join(' | '),
      layoutResults
    );

    // 8. Check JS Heap size (< 512 MB MUST) & final SDK audit violations
    const finalStats = await page.evaluate(() => {
      const mem = performance.memory;
      return {
        audit: window.__YTGAME_MOCK_CTRL__?.getAudit() ?? null,
        telemetry: window.__STUDIO_TELEMETRY__ ?? null,
        jsHeapMb: mem ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null,
      };
    });

    const sdkViolations = finalStats.audit?.violations ?? [];
    addCheck(
      'zero-sdk-violations',
      'MUST',
      sdkViolations.length === 0,
      sdkViolations.length === 0
        ? `0 SDK violations across ${finalStats.audit?.calls?.length ?? 0} SDK calls`
        : sdkViolations.map((v) => `${v.code}: ${v.message}`).join(' | '),
      sdkViolations
    );

    addCheck(
      'zero-external-network-calls',
      'MUST',
      externalRequests.length === 0,
      externalRequests.length === 0
        ? '0 external network calls attempted'
        : `Blocked external calls: ${externalRequests.join(', ')}`
    );

    addCheck(
      'zero-runtime-errors',
      'MUST',
      pageErrors.length === 0 && consoleErrors.length === 0,
      pageErrors.length === 0 && consoleErrors.length === 0
        ? '0 uncaught exceptions and 0 console errors'
        : `pageErrors=${JSON.stringify(pageErrors)}, consoleErrors=${JSON.stringify(consoleErrors)}`
    );

    if (finalStats.jsHeapMb !== null) {
      addCheck(
        'js-heap-under-512mb',
        'MUST',
        finalStats.jsHeapMb < 512,
        `Used JS heap: ${finalStats.jsHeapMb} MB (MUST < 512 MB)`,
        finalStats.jsHeapMb
      );
    }

    // 9. Verify hidden-iframe (display: none) boot does NOT deadlock waiting on rAF
    // Mirrors Google's live YouTube Playables Test Suite, which hides the game iframe until firstFrameReady().
    await page.close();
    const hiddenPage = await context.newPage();
    let hiddenRes = {
      firstFrameWhileHidden: false,
      firstFrameMs: null,
      gameReadyAfterUnhide: false,
      gameReadyMs: null,
      canvasW: 0,
      canvasH: 0,
      splashRemoved: false,
      error: null,
    };
    try {
      await hiddenPage.route('**/*', async (route) => {
        const reqUrl = route.request().url();
        if (reqUrl === `${url}/__studio_hidden_iframe_host.html`) {
          await route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: `<!doctype html><html><body style="margin:0;background:#000"><iframe id="yt-frame" src="${url}/" style="display:none;width:390px;height:844px;border:0"></iframe></body></html>`,
          });
          return;
        }
        if (reqUrl === 'https://www.youtube.com/game_api/v1') {
          await route.fulfill({
            status: 200,
            contentType: 'application/javascript; charset=utf-8',
            body: mockScript,
          });
          return;
        }
        if (reqUrl.startsWith(url) || reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
          await route.continue();
          return;
        }
        await route.abort('blockedbyclient');
      });

      await hiddenPage.goto(`${url}/__studio_hidden_iframe_host.html`, {
        waitUntil: 'domcontentloaded',
        timeout: 15000,
      });

      hiddenRes = await hiddenPage.evaluate(async () => {
        const frame = document.getElementById('yt-frame');
        if (!frame || !frame.contentWindow) {
          return {
            firstFrameWhileHidden: false,
            firstFrameMs: null,
            gameReadyAfterUnhide: false,
            gameReadyMs: null,
            canvasW: 0,
            canvasH: 0,
            splashRemoved: false,
            error: 'Missing iframe element',
          };
        }

        const deadline1 = performance.now() + 2500;
        let firstFrameMs = null;
        while (performance.now() < deadline1) {
          const audit = frame.contentWindow.__YTGAME_MOCK_CTRL__?.getAudit?.();
          if (audit && audit.firstFrameReadyAt !== null) {
            firstFrameMs = audit.firstFrameReadyAt;
            break;
          }
          await new Promise((r) => setTimeout(r, 25));
        }

        if (firstFrameMs === null) {
          return {
            firstFrameWhileHidden: false,
            firstFrameMs: null,
            gameReadyAfterUnhide: false,
            gameReadyMs: null,
            canvasW: 0,
            canvasH: 0,
            splashRemoved: false,
            error: 'firstFrameReady() did not fire while iframe had display:none (rAF deadlock)',
          };
        }

        // Unhide iframe exactly as Google's Playables host does on firstFrameReady()
        frame.style.display = 'block';

        const deadline2 = performance.now() + 5000;
        let gameReadyMs = null;
        while (performance.now() < deadline2) {
          const audit = frame.contentWindow.__YTGAME_MOCK_CTRL__?.getAudit?.();
          if (audit && audit.gameReadyAt !== null) {
            gameReadyMs = audit.gameReadyAt;
            break;
          }
          await new Promise((r) => setTimeout(r, 40));
        }

        const doc = frame.contentDocument;
        const canvas = doc?.querySelector('canvas');
        const rect = canvas ? canvas.getBoundingClientRect() : null;
        const splashRemoved = !doc?.getElementById('boot-splash');

        return {
          firstFrameWhileHidden: true,
          firstFrameMs,
          gameReadyAfterUnhide: gameReadyMs !== null,
          gameReadyMs,
          canvasW: rect ? Math.round(rect.width) : 0,
          canvasH: rect ? Math.round(rect.height) : 0,
          splashRemoved,
          error: null,
        };
      });
    } finally {
      await hiddenPage.close();
    }

    const hiddenBootOk =
      hiddenRes.firstFrameWhileHidden &&
      hiddenRes.firstFrameMs !== null &&
      hiddenRes.firstFrameMs < 2000 &&
      hiddenRes.gameReadyAfterUnhide &&
      hiddenRes.canvasW >= 300 &&
      hiddenRes.canvasH >= 300 &&
      hiddenRes.splashRemoved;

    addCheck(
      'hidden-iframe-first-frame-no-deadlock',
      'MUST',
      hiddenBootOk,
      hiddenBootOk
        ? `Hidden iframe unblocked cleanly: firstFrameReady=${hiddenRes.firstFrameMs} ms (while display:none), gameReady=${hiddenRes.gameReadyMs} ms, canvas=${hiddenRes.canvasW}x${hiddenRes.canvasH}, splashRemoved=${hiddenRes.splashRemoved}`
        : `Hidden iframe boot failed: ${hiddenRes.error ?? JSON.stringify(hiddenRes)}`,
      hiddenRes
    );

    return {
      checks,
      sdkAudit: finalStats.audit,
      telemetry: finalStats.telemetry,
      screenshots: screenshotPaths,
    };
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const slug = args[0];
  if (!slug || slug.startsWith('-')) {
    console.error('Usage: node tools/certify.mjs <game-slug> [--out <path>] [--screenshots <dir>]');
    process.exit(1);
  }

  let outPath = null;
  let screenshotsDir = null;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) outPath = path.resolve(args[++i]);
    if (args[i] === '--screenshots' && args[i + 1]) screenshotsDir = path.resolve(args[++i]);
  }

  const gameDir = path.join(ROOT, 'games', slug);
  const distDir = path.join(gameDir, 'dist');
  const defaultOut = path.join(gameDir, 'artifacts', '05-certification-report.json');
  const defaultShots = path.join(gameDir, 'artifacts', 'screenshots');
  const finalOut = outPath || defaultOut;
  const finalShots = screenshotsDir || defaultShots;

  const staticResult = runStaticAudit(distDir);
  const liveResult = fs.existsSync(distDir)
    ? await runLiveAudit(distDir, finalShots)
    : { checks: [], sdkAudit: null, telemetry: null, screenshots: [] };

  const allChecks = [...staticResult.checks, ...liveResult.checks];
  const mustFailures = allChecks.filter((c) => c.severity === 'MUST' && !c.passed);
  const shouldWarnings = allChecks.filter((c) => c.severity === 'SHOULD' && !c.passed);
  const status = mustFailures.length === 0 ? 'PASS' : 'FAIL';

  const report = {
    gameSlug: slug,
    certifiedAt: new Date().toISOString(),
    status,
    summary: {
      totalChecks: allChecks.length,
      passed: allChecks.filter((c) => c.passed).length,
      mustFailures: mustFailures.length,
      shouldWarnings: shouldWarnings.length,
      totalBundleBytes: staticResult.totalBytes,
      totalFiles: staticResult.files.length,
    },
    mustFailures,
    shouldWarnings,
    checks: allChecks,
    screenshots: liveResult.screenshots,
    telemetry: liveResult.telemetry,
  };

  fs.mkdirSync(path.dirname(finalOut), { recursive: true });
  fs.writeFileSync(finalOut, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log(`\n=== YouTube Playables Certification Report: ${slug} ===`);
  console.log(`Status: ${status} (${report.summary.passed}/${report.summary.totalChecks} checks passed)`);
  console.log(`Bundle: ${(staticResult.totalBytes / KIB).toFixed(1)} KiB across ${staticResult.files.length} files`);
  for (const c of allChecks) {
    const icon = c.passed ? 'PASS' : c.severity === 'MUST' ? 'FAIL' : 'WARN';
    console.log(`  [${icon}] (${c.severity}) ${c.id}: ${c.detail}`);
  }
  console.log(`Report saved to: ${finalOut}\n`);

  if (status !== 'PASS') {
    process.exit(2);
  }
}

main().catch((err) => {
  console.error('Certification runner crashed:', err);
  process.exit(1);
});
