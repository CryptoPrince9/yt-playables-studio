#!/usr/bin/env node
/**
 * Autonomous YouTube Playables Studio Orchestrator CLI (PM State Machine).
 * Manages game projects across all 8 autonomous lifecycle stages, enforces
 * JSON artifact stage gates, scaffolds new games from the certified template,
 * and outputs next-agent dispatch briefs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GAMES_DIR = path.join(ROOT, 'games');
const TEMPLATE_DIR = path.join(ROOT, 'templates', 'phaser-yt-playable');

export const STAGES = [
  {
    id: 'research',
    agent: 'market-researcher',
    requiredArtifact: 'artifacts/01-market-brief.json',
    description: 'Scout high-playtime Playables niches, genre CPM/retention opportunities, and target audience.',
  },
  {
    id: 'teardown',
    agent: 'game-deconstructor',
    requiredArtifact: 'artifacts/02-teardown-blueprint.json',
    description: 'Clean-room reverse-engineering of top genre loops, 0-15s hook, progression curve, and anti-clone twist.',
  },
  {
    id: 'design',
    agent: 'game-architect',
    requiredArtifact: 'artifacts/03-gdd-monetization.json',
    description: 'Author original GDD, 10+ min meta-progression, cloud-save schema, compliant interstitial/rewarded ad economy, and AGI tags.',
  },
  {
    id: 'build',
    agent: 'gameplay-engineer + asset-audio-director',
    requiredArtifact: 'dist/index.html',
    description: 'Implement TypeScript + Phaser 3 game, procedural visuals & WebAudio, responsive layout, and ytgame SDK v1 integration.',
  },
  {
    id: 'certify',
    agent: 'qa-certifier',
    requiredArtifact: 'artifacts/05-certification-report.json',
    validate: (gameDir) => {
      const p = path.join(gameDir, 'artifacts/05-certification-report.json');
      if (!fs.existsSync(p)) return { ok: false, reason: 'Certification report missing. Run: npm run certify -- <slug>' };
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (data.status !== 'PASS') {
        return {
          ok: false,
          reason: `Certification FAILED with ${data.summary?.mustFailures ?? '?'} MUST failures. Fix and re-run certify.`,
        };
      }
      return { ok: true, reason: `Certified PASS (${data.summary.passed}/${data.summary.totalChecks} checks)` };
    },
    description: 'Execute static + Playwright headless Chrome certification against YouTube Playables SDK v1 rules.',
  },
  {
    id: 'optimize',
    agent: 'liveops-optimizer',
    requiredArtifact: 'artifacts/06-optimization-plan.json',
    description: 'Review playtest metrics & difficulty/monetization curves; apply polish patches and re-certify.',
  },
  {
    id: 'package',
    agent: 'release-publisher',
    requiredArtifact: 'artifacts/07-release-manifest.json',
    description: 'Generate logo-free multi-aspect thumbnails, localized metadata, IARC draft, certified bundle.zip, and portal handoff kit.',
  },
  {
    id: 'learn',
    agent: 'skill-librarian',
    requiredArtifact: 'artifacts/08-retrospective.json',
    description: 'Extract reusable engineering, QA, and monetization learnings into validated .agents/skills/ entries.',
  },
];

function copyDirRecursive(src, dest, replacements = {}) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath, replacements);
    } else {
      let content = fs.readFileSync(srcPath, 'utf8');
      for (const [k, v] of Object.entries(replacements)) {
        content = content.replaceAll(k, v);
      }
      fs.writeFileSync(destPath, content, 'utf8');
    }
  }
}

function loadProject(slug) {
  const projectPath = path.join(GAMES_DIR, slug, 'project.json');
  if (!fs.existsSync(projectPath)) {
    throw new Error(`Project not found: ${slug} (expected ${projectPath})`);
  }
  return { projectPath, data: JSON.parse(fs.readFileSync(projectPath, 'utf8')) };
}

function checkGate(slug, stageObj) {
  const gameDir = path.join(GAMES_DIR, slug);
  if (stageObj.validate) {
    return stageObj.validate(gameDir);
  }
  const artifactPath = path.join(gameDir, stageObj.requiredArtifact);
  if (!fs.existsSync(artifactPath)) {
    return { ok: false, reason: `Missing required artifact: ${stageObj.requiredArtifact}` };
  }
  if (artifactPath.endsWith('.json')) {
    try {
      const parsed = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length === 0) {
        return { ok: false, reason: `Artifact is empty JSON: ${stageObj.requiredArtifact}` };
      }
    } catch (err) {
      return { ok: false, reason: `Invalid JSON in ${stageObj.requiredArtifact}: ${err.message}` };
    }
  }
  return { ok: true, reason: `Artifact verified: ${stageObj.requiredArtifact}` };
}

function cmdNew(slug, title) {
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    throw new Error('Slug must be lowercase kebab-case ([a-z0-9-]+). Usage: studio.mjs new <slug> "<Title>"');
  }
  const gameDir = path.join(GAMES_DIR, slug);
  if (fs.existsSync(gameDir)) {
    throw new Error(`Game project "${slug}" already exists at ${gameDir}`);
  }
  const cleanTitle = title || slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  copyDirRecursive(TEMPLATE_DIR, gameDir, { __GAME_TITLE__: cleanTitle });
  fs.mkdirSync(path.join(gameDir, 'artifacts'), { recursive: true });
  fs.mkdirSync(path.join(gameDir, 'src', 'scenes'), { recursive: true });
  fs.mkdirSync(path.join(gameDir, 'src', 'systems'), { recursive: true });

  const projectJson = {
    slug,
    title: cleanTitle,
    version: '1.0.0',
    createdAt: new Date().toISOString(),
    currentStage: STAGES[0].id,
    completedStages: [],
    kpis: {
      targetAvgPlaytimeMin: 10,
      maxInitialBundleMiB: 5,
      targetRewardedOptInRate: 0.35,
    },
    history: [
      { ts: new Date().toISOString(), event: 'PROJECT_CREATED', stage: STAGES[0].id },
    ],
  };

  fs.writeFileSync(path.join(gameDir, 'project.json'), JSON.stringify(projectJson, null, 2) + '\n', 'utf8');
  console.log(`Created game project "${cleanTitle}" at ${gameDir}`);
  console.log(`Current stage: ${STAGES[0].id} (owner: ${STAGES[0].agent})`);
}

function cmdStatus(slug) {
  if (!slug) {
    const dirs = fs.existsSync(GAMES_DIR)
      ? fs.readdirSync(GAMES_DIR).filter((d) => fs.existsSync(path.join(GAMES_DIR, d, 'project.json')))
      : [];
    if (dirs.length === 0) {
      console.log('No studio projects yet. Create one with: npm run studio:new -- <slug> "<Title>"');
      return;
    }
    console.log('=== Studio Portfolio ===');
    for (const d of dirs) {
      const { data } = loadProject(d);
      console.log(`- ${data.slug} (${data.title} v${data.version}) | stage: ${data.currentStage} | done: ${data.completedStages.length}/${STAGES.length}`);
    }
    return;
  }

  const { data } = loadProject(slug);
  console.log(`\n=== Project: ${data.title} (${data.slug} v${data.version}) ===`);
  console.log(`Current Stage: ${data.currentStage}`);
  for (const s of STAGES) {
    const done = data.completedStages.includes(s.id);
    const gate = checkGate(slug, s);
    const marker = done ? '[DONE]' : data.currentStage === s.id ? '[ACTIVE]' : '[PENDING]';
    console.log(`  ${marker.padEnd(9)} ${s.id.padEnd(10)} (${s.agent}) -> ${gate.ok ? 'READY' : gate.reason}`);
  }
  console.log('');
}

function cmdAdvance(slug) {
  const { projectPath, data } = loadProject(slug);
  const idx = STAGES.findIndex((s) => s.id === data.currentStage);
  if (idx < 0) {
    console.log(`Project "${slug}" has already completed all stages (${data.currentStage}).`);
    return;
  }

  const stage = STAGES[idx];
  const gate = checkGate(slug, stage);
  if (!gate.ok) {
    console.error(`GATE BLOCKED at stage "${stage.id}": ${gate.reason}`);
    process.exit(2);
  }

  if (!data.completedStages.includes(stage.id)) {
    data.completedStages.push(stage.id);
  }
  const next = STAGES[idx + 1];
  data.currentStage = next ? next.id : 'released';
  data.history.push({
    ts: new Date().toISOString(),
    event: 'STAGE_COMPLETED',
    stage: stage.id,
    nextStage: data.currentStage,
    note: gate.reason,
  });

  fs.writeFileSync(projectPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`Stage "${stage.id}" PASSED (${gate.reason}).`);
  if (next) {
    console.log(`Advanced to stage "${next.id}" -> Assign to: ${next.agent}`);
    console.log(`Mandate: ${next.description}`);
  } else {
    console.log(`ALL 8 STAGES COMPLETE! Project "${slug}" is certified, packaged, and lessons learned.`);
  }
}

function cmdNextBrief(slug) {
  const { data } = loadProject(slug);
  const stage = STAGES.find((s) => s.id === data.currentStage);
  if (!stage) {
    console.log(JSON.stringify({ slug, status: 'released', nextStage: null }, null, 2));
    return;
  }
  const registryPath = path.join(ROOT, 'skills', 'registry.json');
  const registry = fs.existsSync(registryPath)
    ? JSON.parse(fs.readFileSync(registryPath, 'utf8'))
    : { skills: [] };

  const brief = {
    slug: data.slug,
    title: data.title,
    version: data.version,
    stage: stage.id,
    ownerAgent: stage.agent,
    mandate: stage.description,
    requiredDeliverable: `games/${slug}/${stage.requiredArtifact}`,
    availableSkills: registry.skills.map((s) => ({ name: s.name, description: s.description })),
  };
  console.log(JSON.stringify(brief, null, 2));
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'new') cmdNew(rest[0], rest[1]);
    else if (cmd === 'status' || cmd === 'list' || !cmd) cmdStatus(rest[0]);
    else if (cmd === 'advance') cmdAdvance(rest[0]);
    else if (cmd === 'brief') cmdNextBrief(rest[0]);
    else {
      console.error('Unknown command. Use: new | status | advance | brief');
      process.exit(1);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
