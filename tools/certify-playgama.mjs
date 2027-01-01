#!/usr/bin/env node
/**
 * Automated Playgama Bridge v2 Static + Live Chromium Certification Harness.
 * Verifies every mandatory Playgama moderation check AND cross-checks that
 * the companion YouTube Playables `dist/` contains zero Playgama leakage.
 *
 * Usage:
 *   node tools/certify-playgama.mjs <game-slug>
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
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
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const fullPath = path.resolve(rootDir, rel);
      if (!fullPath.startsWith(path.resolve(rootDir))) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error('Usage: node tools/certify-playgama.mjs <game-slug>');
    process.exit(1);
  }

  const gameDir = path.join(ROOT, 'games', slug);
  const pgDist = path.join(gameDir, 'dist-playgama');
  const ytDist = path.join(gameDir, 'dist');
  const checks = [];
  const add = (id, pass, detail) => checks.push({ id, pass: Boolean(pass), detail });

  // 1. Static checks on dist-playgama
  const indexPath = path.join(pgDist, 'index.html');
  const configPath = path.join(pgDist, 'playgama-bridge-config.json');
  const runtimePath = path.join(pgDist, 'playgama-bridge.js');

  add('pg-index-exists', fs.existsSync(indexPath), indexPath);
  add('pg-runtime-fallback-exists', fs.existsSync(runtimePath), runtimePath);

  let configOk = false;
  let configDetail = 'missing';
  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const hasMainLb = Array.isArray(cfg.leaderboards) && cfg.leaderboards.some((l) => l.isMain === true);
      const hasInterstitial = Boolean(cfg.advertisement?.interstitial);
      const hasRewarded = Boolean(cfg.advertisement?.rewarded);
      configOk = hasMainLb && hasInterstitial && hasRewarded;
      configDetail = `interstitial=${hasInterstitial}, rewarded=${hasRewarded}, mainLeaderboard=${hasMainLb}`;
    } catch (err) {
      configDetail = String(err.message || err);
    }
  }
  add('pg-config-valid', configOk, configDetail);

  const html = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';
  const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const headHtml = headMatch ? headMatch[1] : '';
  const firstScriptMatch = headHtml.match(/<script\b([^>]*)>/i);
  const firstScriptAttrs = firstScriptMatch ? firstScriptMatch[1] : '';
  const firstScriptIsBridge =
    /playgama-bridge\.js/i.test(firstScriptAttrs) &&
    !/\basync\b/i.test(firstScriptAttrs) &&
    !/\bdefer\b/i.test(firstScriptAttrs);
  add('pg-sdk-first-blocking-script', firstScriptIsBridge, firstScriptAttrs.trim());
  add('pg-no-hardcoded-youtube-sdk', !/youtube\.com\/game_api\/v1/i.test(html), 'YouTube SDK tag stripped');
  add('pg-no-preinit-splash', !/id=["']boot-splash["']/i.test(html), 'No custom pre-init loading screen');

  // 2. Cross-purity check on YouTube dist/ (ZERO Playgama leakage!)
  let ytLeaks = [];
  if (fs.existsSync(ytDist)) {
    for (const file of walkFiles(ytDist)) {
      if (/\.(html|js|mjs|json)$/i.test(file)) {
        const text = fs.readFileSync(file, 'utf8');
        if (/playgama/i.test(text)) {
          ytLeaks.push(path.relative(ytDist, file));
        }
      }
    }
  }
  add(
    'yt-bundle-zero-playgama-leakage',
    ytLeaks.length === 0,
    ytLeaks.length === 0 ? '0 references to playgama in dist/' : `Found in: ${ytLeaks.join(', ')}`
  );

  // 3. Live Chromium verification with real playgama-bridge.js
  const { server, port } = await startStaticServer(pgDist);
  const executablePath = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err.message || err)));

    // Serve local playgama-bridge.js when CDN URL is requested so offline/sandbox testing is 100% deterministic
    const localRuntimeSource = fs.readFileSync(runtimePath, 'utf8');
    await page.route('https://bridge.playgama.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript; charset=utf-8',
        body: localRuntimeSource,
      });
    });

    // Instrument bridge hooks before game code runs
    await page.addInitScript(() => {
      window.__PG_AUDIT__ = {
        initResolvedAt: null,
        progressValues: [],
        messages: [],
        storageGets: 0,
        storageSets: 0,
        directLocalStorageSets: 0,
        gameReadyAfterInit: false,
        listeners: {},
      };
      const origSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function patchedSetItem(k, v) {
        if (String(k).startsWith('yt_playables_studio_local_')) {
          window.__PG_AUDIT__.directLocalStorageSets += 1;
        }
        return origSetItem.call(this, k, v);
      };

      let rawBridge = undefined;
      let proxiedBridge = undefined;
      let platformProxy = null;
      let storageProxy = null;

      function wrapPlatform(plat) {
        if (!plat) return plat;
        if (platformProxy && platformProxy.__target === plat) return platformProxy;
        platformProxy = new Proxy(plat, {
          get(target, prop, receiver) {
            if (prop === '__target') return target;
            if (prop === 'sendMessage') {
              return (msg, opts) => {
                window.__PG_AUDIT__.messages.push(msg);
                if (msg === 'game_ready' && window.__PG_AUDIT__.initResolvedAt !== null) {
                  window.__PG_AUDIT__.gameReadyAfterInit = true;
                }
                return target.sendMessage(msg, opts);
              };
            }
            if (prop === 'on') {
              return (evt, cb) => {
                if (!window.__PG_AUDIT__.listeners[evt]) {
                  window.__PG_AUDIT__.listeners[evt] = [];
                }
                window.__PG_AUDIT__.listeners[evt].push(cb);
                return target.on(evt, cb);
              };
            }
            const v = Reflect.get(target, prop, target);
            return typeof v === 'function' ? v.bind(target) : v;
          },
        });
        return platformProxy;
      }

      function wrapStorage(stor) {
        if (!stor) return stor;
        if (storageProxy && storageProxy.__target === stor) return storageProxy;
        storageProxy = new Proxy(stor, {
          get(target, prop, receiver) {
            if (prop === '__target') return target;
            if (prop === 'get') {
              return (...args) => {
                window.__PG_AUDIT__.storageGets += 1;
                return target.get(...args);
              };
            }
            if (prop === 'set') {
              return (...args) => {
                window.__PG_AUDIT__.storageSets += 1;
                return target.set(...args);
              };
            }
            const v = Reflect.get(target, prop, target);
            return typeof v === 'function' ? v.bind(target) : v;
          },
        });
        return storageProxy;
      }

      Object.defineProperty(window, 'bridge', {
        configurable: true,
        enumerable: true,
        get() {
          return proxiedBridge;
        },
        set(val) {
          rawBridge = val;
          if (!val) {
            proxiedBridge = val;
            return;
          }
          proxiedBridge = new Proxy(val, {
            get(target, prop, receiver) {
              if (prop === 'initialize') {
                return async (...args) => {
                  const res = await target.initialize(...args);
                  window.__PG_AUDIT__.initResolvedAt = performance.now();
                  return res;
                };
              }
              if (prop === 'setGameLoadingProgress') {
                return (p) => {
                  window.__PG_AUDIT__.progressValues.push(p);
                  return target.setGameLoadingProgress(p);
                };
              }
              if (prop === 'platform') {
                return wrapPlatform(target.platform);
              }
              if (prop === 'storage') {
                return wrapStorage(target.storage);
              }
              const v = Reflect.get(target, prop, target);
              return typeof v === 'function' ? v.bind(target) : v;
            },
            set(target, prop, value) {
              return Reflect.set(target, prop, value, target);
            },
          });
        },
      });
    });

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.waitForFunction(
      () => Boolean(window.__STUDIO_TELEMETRY__ && window.__STUDIO_TELEMETRY__.gameReadyMs !== null),
      { timeout: 12_000 }
    );
    await page.waitForTimeout(300);

    const liveState = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      const rect = canvas ? canvas.getBoundingClientRect() : null;
      return {
        isInitialized: Boolean(window.bridge?.isInitialized),
        platformId: window.bridge?.platform?.id ?? null,
        audit: {
          initResolvedAt: window.__PG_AUDIT__.initResolvedAt,
          progressValues: window.__PG_AUDIT__.progressValues,
          messages: window.__PG_AUDIT__.messages,
          storageGets: window.__PG_AUDIT__.storageGets,
          storageSets: window.__PG_AUDIT__.storageSets,
          directLocalStorageSets: window.__PG_AUDIT__.directLocalStorageSets,
          gameReadyAfterInit: window.__PG_AUDIT__.gameReadyAfterInit,
          pauseListeners: (window.__PG_AUDIT__.listeners['pause_state_changed'] || []).length,
          audioListeners: (window.__PG_AUDIT__.listeners['audio_state_changed'] || []).length,
        },
        telemetry: window.__STUDIO_TELEMETRY__,
        canvasW: rect ? Math.round(rect.width) : 0,
        canvasH: rect ? Math.round(rect.height) : 0,
      };
    });

    add('pg-live-initialized', liveState.isInitialized, `platform=${liveState.platformId}`);
    add(
      'pg-live-loading-progress-100',
      liveState.audit.progressValues.includes(100),
      `progress=[${liveState.audit.progressValues.join(',')}]`
    );
    add(
      'pg-live-game-ready-after-init',
      liveState.audit.gameReadyAfterInit && liveState.audit.messages.includes('game_ready'),
      `messages=[${liveState.audit.messages.join(',')}]`
    );
    add(
      'pg-live-storage-api-only',
      liveState.audit.storageGets >= 1 && liveState.audit.directLocalStorageSets === 0,
      `storageGets=${liveState.audit.storageGets}, directLocalSets=${liveState.audit.directLocalStorageSets}`
    );
    add(
      'pg-live-canvas-rendered',
      liveState.canvasW >= 300 && liveState.canvasH >= 300,
      `${liveState.canvasW}x${liveState.canvasH}`
    );

    // Test pause_state_changed and audio_state_changed live via registered callbacks!
    const eventResult = await page.evaluate(() => {
      const fire = (evt, val) => {
        for (const cb of window.__PG_AUDIT__.listeners[evt] || []) {
          cb(val);
        }
      };
      fire('pause_state_changed', true);
      const pausedOn = Boolean(window.__STUDIO_TELEMETRY__?.paused);
      fire('pause_state_changed', false);
      const pausedOff = Boolean(window.__STUDIO_TELEMETRY__?.paused);

      fire('audio_state_changed', false);
      const audioMuted = window.__STUDIO_TELEMETRY__?.audioEnabled === false;
      fire('audio_state_changed', true);
      const audioRestored = window.__STUDIO_TELEMETRY__?.audioEnabled === true;

      return { pausedOn, pausedOff, audioMuted, audioRestored };
    });

    add(
      'pg-live-pause-resume-events',
      liveState.audit.pauseListeners >= 1 && eventResult.pausedOn && !eventResult.pausedOff,
      `listeners=${liveState.audit.pauseListeners}, ${JSON.stringify({ pausedOn: eventResult.pausedOn, pausedOff: eventResult.pausedOff })}`
    );
    add(
      'pg-live-audio-mute-events',
      liveState.audit.audioListeners >= 1 && eventResult.audioMuted && eventResult.audioRestored,
      `listeners=${liveState.audit.audioListeners}, ${JSON.stringify({ audioMuted: eventResult.audioMuted, audioRestored: eventResult.audioRestored })}`
    );

    // Also verify mobile portrait viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const portraitRect = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      const r = c ? c.getBoundingClientRect() : null;
      return r ? { w: Math.round(r.width), h: Math.round(r.height) } : { w: 0, h: 0 };
    });
    add(
      'pg-live-portrait-responsive',
      portraitRect.w >= 380 && portraitRect.h >= 800,
      `${portraitRect.w}x${portraitRect.h}`
    );
    add(
      'pg-live-zero-errors',
      consoleErrors.length === 0 && pageErrors.length === 0,
      `consoleErrors=${consoleErrors.length}, pageErrors=${pageErrors.length}`
    );
    if (consoleErrors.length || pageErrors.length) {
      console.error('Console errors:', consoleErrors);
      console.error('Page errors:', pageErrors);
    }

    await context.close();
  } finally {
    await browser.close();
    server.close();
  }

  const failed = checks.filter((c) => !c.pass);
  const report = {
    slug,
    target: 'playgama',
    timestamp: new Date().toISOString(),
    status: failed.length === 0 ? 'PASS' : 'FAIL',
    summary: {
      totalChecks: checks.length,
      passed: checks.length - failed.length,
      failed: failed.length,
    },
    checks,
  };

  const reportPath = path.join(gameDir, 'artifacts', '05b-playgama-certification.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log(`\n=== Playgama Bridge Certification: ${slug} ===`);
  for (const c of checks) {
    console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.id} — ${c.detail}`);
  }
  console.log(`Result: ${report.status} (${report.summary.passed}/${report.summary.totalChecks})\n`);

  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
