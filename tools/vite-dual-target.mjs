import fs from 'node:fs';
import path from 'node:path';
import playgamaBridge from '@playgama/bridge/vite';

function readGamePlaygamaMeta(gameDir) {
  let rewardIds = [];
  let slug = path.basename(gameDir);
  let version = '1.0.0';

  const projectPath = path.join(gameDir, 'project.json');
  if (fs.existsSync(projectPath)) {
    try {
      const proj = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
      if (proj.slug) slug = proj.slug;
      if (proj.version) version = proj.version;
    } catch {
      // ignore
    }
  }

  const gddPath = path.join(gameDir, 'artifacts', '03-gdd-monetization.json');
  if (fs.existsSync(gddPath)) {
    try {
      const gdd = JSON.parse(fs.readFileSync(gddPath, 'utf8'));
      const placements = gdd?.monetization?.rewardedPlacements;
      if (Array.isArray(placements)) {
        rewardIds = placements
          .map((p) => (typeof p?.rewardId === 'string' ? p.rewardId.trim() : ''))
          .filter(Boolean);
      }
    } catch {
      // ignore
    }
  }

  return { slug, version, rewardIds };
}

function buildPlaygamaConfig(meta) {
  return {
    advertisement: {
      minimumDelayBetweenInterstitial: 60,
      interstitial: {
        disable: false,
        placementFallback: 'stage_transition',
        placements: [
          { id: 'stage_transition' },
          { id: 'run_end' },
        ],
      },
      rewarded: {
        disable: false,
        placements: (meta.rewardIds.length > 0 ? meta.rewardIds : ['reward_default']).map((id) => ({ id })),
      },
    },
    leaderboards: [
      {
        id: 'main',
        isMain: true,
      },
    ],
  };
}

function studioPlaygamaTransformPlugin(gameDir) {
  const meta = readGamePlaygamaMeta(gameDir);
  const configJson = JSON.stringify(buildPlaygamaConfig(meta), null, 2) + '\n';

  return {
    name: 'studio-playgama-target',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        let out = html;
        // 1. Strip hardcoded YouTube Playables SDK tag — Playgama Bridge loads native platform SDKs dynamically
        out = out.replace(
          /\s*<!--\s*MUST load YouTube Playables SDK[\s\S]*?-->\s*/gi,
          '\n    '
        );
        out = out.replace(
          /<script[^>]+src=["']https:\/\/www\.youtube\.com\/game_api\/v1["'][^>]*>\s*<\/script>\s*/gi,
          ''
        );
        // 2. Remove custom #boot-splash overlay on Playgama builds so nothing renders before bridge.initialize()
        // and the host platform displays its own loading indicator driven by bridge.setGameLoadingProgress().
        out = out.replace(
          /<div id="boot-splash"[\s\S]*?<\/div>\s*(?=<script\s+type="module")/i,
          ''
        );
        return out;
      },
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'playgama-bridge-config.json',
        source: configJson,
      });
    },
  };
}

/**
 * Creates a strict dual-target Vite config for any studio game.
 * - Default (`PLAYGAMA_BUILD !== '1'`): Pure YouTube Playables bundle in `dist/`
 *   with ZERO Playgama code, ZERO 3rd-party SDKs, and dead-code elimination.
 * - Playgama (`PLAYGAMA_BUILD === '1'`): Multi-platform Playgama Bridge v2 bundle in
 *   `dist-playgama/` with CDN+local fallback script first in <head> and `playgama-bridge-config.json`.
 */
export function createStudioViteConfig(gameDir) {
  const isPlaygama = process.env.PLAYGAMA_BUILD === '1';
  const target = isPlaygama ? 'multi' : 'yt';

  return {
    // Strictly relative paths (required by both YouTube Playables and Playgama multi-platform hosts)
    base: './',
    define: {
      __BUILD_TARGET__: JSON.stringify(target),
    },
    plugins: isPlaygama
      ? [
          studioPlaygamaTransformPlugin(gameDir),
          playgamaBridge({ mode: 'cdn' }),
        ]
      : [],
    build: {
      outDir: isPlaygama ? 'dist-playgama' : 'dist',
      assetsDir: 'assets',
      emptyOutDir: true,
      sourcemap: false,
      minify: 'esbuild',
      target: 'es2020',
      rollupOptions: {
        output: {
          // Filenames MUST contain only alphanumeric, '_', '-', '.'
          entryFileNames: 'assets/app-[hash].js',
          chunkFileNames: 'assets/chunk-[name]-[hash].js',
          assetFileNames: 'assets/res-[name]-[hash][extname]',
          manualChunks(id) {
            if (id.includes('node_modules/phaser')) {
              return 'engine-phaser';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      host: '127.0.0.1',
      port: 4173,
    },
  };
}
