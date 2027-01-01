#!/usr/bin/env node
/**
 * Portable Open-Source Headless Autonomous Agent Runner.
 * Runs any studio stage outside Antigravity using 100% free/open-source LLM
 * backends: local Ollama (http://127.0.0.1:11434/v1) or any OpenAI-compatible
 * free-tier endpoint configured via environment variables:
 *   LLM_BASE_URL (default: http://127.0.0.1:11434/v1)
 *   LLM_MODEL    (default: qwen2.5-coder:14b)
 *   LLM_API_KEY  (optional, default: ollama)
 *
 * Usage:
 *   node tools/llm-runner.mjs <game-slug> [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGES } from './studio.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadRelevantSkills(stageId) {
  const regPath = path.join(ROOT, 'skills', 'registry.json');
  if (!fs.existsSync(regPath)) return '';
  const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
  const excerpts = [];
  for (const s of reg.skills) {
    const fullPath = path.join(ROOT, s.path);
    if (!fs.existsSync(fullPath)) continue;
    const text = fs.readFileSync(fullPath, 'utf8');
    excerpts.push(`### Skill: ${s.name}\n${text.slice(0, 2500)}`);
  }
  return excerpts.join('\n\n---\n\n');
}

function loadAgentPrompt(agentName) {
  const primary = agentName.split('+')[0].trim();
  const p = path.join(ROOT, 'agents', `${primary}.md`);
  if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  return `You are the ${agentName} specialist in an autonomous YouTube Playables studio.`;
}

function loadPriorArtifacts(gameDir) {
  const artDir = path.join(gameDir, 'artifacts');
  if (!fs.existsSync(artDir)) return {};
  const out = {};
  for (const f of fs.readdirSync(artDir).sort()) {
    if (f.endsWith('.json')) {
      out[f] = JSON.parse(fs.readFileSync(path.join(artDir, f), 'utf8'));
    }
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const slug = args[0];
  const dryRun = args.includes('--dry-run');
  if (!slug) {
    console.error('Usage: node tools/llm-runner.mjs <game-slug> [--dry-run]');
    process.exit(1);
  }

  const gameDir = path.join(ROOT, 'games', slug);
  const project = JSON.parse(fs.readFileSync(path.join(gameDir, 'project.json'), 'utf8'));
  const stage = STAGES.find((s) => s.id === project.currentStage);
  if (!stage) {
    console.log(`Project "${slug}" is already in terminal stage: ${project.currentStage}`);
    return;
  }

  const baseUrl = (process.env.LLM_BASE_URL || 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
  const model = process.env.LLM_MODEL || 'qwen2.5-coder:14b';
  const apiKey = process.env.LLM_API_KEY || 'ollama';

  const systemPrompt = [
    loadAgentPrompt(stage.agent),
    '\n## Shared Studio Skills\n',
    loadRelevantSkills(stage.id),
  ].join('\n');

  const userPrompt = JSON.stringify(
    {
      task: stage.description,
      project,
      requiredOutputFile: stage.requiredArtifact,
      priorArtifacts: loadPriorArtifacts(gameDir),
      instructions:
        'Return ONLY valid JSON matching the required artifact schema for this stage (no markdown fences).',
    },
    null,
    2
  );

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          slug,
          stage: stage.id,
          agent: stage.agent,
          endpoint: `${baseUrl}/chat/completions`,
          model,
          systemPromptChars: systemPrompt.length,
          userPromptChars: userPrompt.length,
          targetFile: `games/${slug}/${stage.requiredArtifact}`,
        },
        null,
        2
      )
    );
    return;
  }

  if (!stage.requiredArtifact.endsWith('.json')) {
    console.log(
      `Stage "${stage.id}" produces code/build artifacts (${stage.requiredArtifact}). Run via Antigravity subagents or your code-agent loop.`
    );
    return;
  }

  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`LLM endpoint failed (${resp.status}): ${await resp.text()}`);
  }
  const json = await resp.json();
  const content = json.choices?.[0]?.message?.content?.trim() || '';
  const cleaned = content.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  const outPath = path.join(gameDir, stage.requiredArtifact);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
  console.log(`Wrote stage "${stage.id}" artifact to ${outPath}`);
}

main().catch((err) => {
  console.error('Portable LLM runner error:', err.message);
  process.exit(1);
});
