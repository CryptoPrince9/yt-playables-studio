#!/usr/bin/env node
/**
 * Self-Learning & Shared Skill Manager for yt-playables-studio.
 * Lets any AI agent propose, validate, publish, search, and sync reusable
 * Antigravity-compatible skills (.agents/skills/<name>/SKILL.md + skills/registry.json).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKILLS_DIR = path.join(ROOT, '.agents', 'skills');
const PROPOSALS_DIR = path.join(ROOT, 'skills', 'proposals');
const REGISTRY_PATH = path.join(ROOT, 'skills', 'registry.json');

export function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { frontmatter: null, body: markdown };
  const rawYaml = match[1];
  const body = match[2];
  const fm = {};
  let currentKey = null;
  let multiline = [];

  const flush = () => {
    if (currentKey && multiline.length > 0) {
      fm[currentKey] = multiline.join(' ').trim();
      multiline = [];
    }
  };

  for (const line of rawYaml.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) {
      flush();
      const [, key, val] = kv;
      if (val === '>-' || val === '|' || val === '>') {
        currentKey = key;
        multiline = [];
      } else {
        currentKey = null;
        fm[key] = val.replace(/^["']|["']$/g, '').trim();
      }
    } else if (currentKey && /^\s+/.test(line)) {
      multiline.push(line.trim());
    }
  }
  flush();
  return { frontmatter: fm, body };
}

export function validateSkillFile(skillMdPath) {
  const errors = [];
  if (!fs.existsSync(skillMdPath)) {
    return { valid: false, errors: [`Missing SKILL.md at ${skillMdPath}`], meta: null };
  }
  const content = fs.readFileSync(skillMdPath, 'utf8');
  const { frontmatter, body } = parseFrontmatter(content);

  if (!frontmatter) {
    errors.push('Missing YAML frontmatter block (--- ... ---)');
    return { valid: false, errors, meta: null };
  }

  const folderName = path.basename(path.dirname(skillMdPath));
  if (!frontmatter.name || !/^[a-z0-9-]+$/.test(frontmatter.name)) {
    errors.push('Frontmatter "name" must be lowercase kebab-case ([a-z0-9-]+)');
  } else if (frontmatter.name !== folderName) {
    errors.push(`Frontmatter name "${frontmatter.name}" must match folder name "${folderName}"`);
  }

  if (!frontmatter.description || frontmatter.description.length < 25) {
    errors.push('Frontmatter "description" is required and must be >= 25 chars');
  } else {
    if (frontmatter.description.length > 1024) {
      errors.push('Frontmatter "description" exceeds 1024 char spec limit');
    }
    if (!/^Use when\b/i.test(frontmatter.description)) {
      errors.push('Frontmatter "description" MUST start with "Use when..." (trigger-condition format)');
    }
  }

  if (!/^#\s+.+/m.test(body)) {
    errors.push('SKILL.md body must contain a top-level Markdown heading (# Title)');
  }
  if (!/##\s+(Verification|Checklist|Validation)/i.test(body)) {
    errors.push('SKILL.md must include a "## Verification" or "## Validation" section');
  }
  if (content.length > 24000) {
    errors.push(`SKILL.md is ${content.length} bytes (exceeds 24 KB progressive-disclosure budget; move bulky refs to references/)`);
  }

  const wordCount = body.trim().split(/\s+/).length;
  return {
    valid: errors.length === 0,
    errors,
    meta: {
      name: frontmatter.name,
      description: frontmatter.description,
      version: frontmatter.version || '1.0.0',
      author: frontmatter.author || 'studio',
      tags: frontmatter.tags
        ? frontmatter.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
      wordCount,
      path: path.relative(ROOT, skillMdPath).replace(/\\/g, '/'),
    },
  };
}

export function syncRegistry() {
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(REGISTRY_PATH), { recursive: true });

  const skills = [];
  const invalid = [];

  for (const entry of fs.readdirSync(SKILLS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillMd = path.join(SKILLS_DIR, entry.name, 'SKILL.md');
    const res = validateSkillFile(skillMd);
    if (res.valid) {
      skills.push(res.meta);
    } else {
      invalid.push({ name: entry.name, errors: res.errors });
    }
  }

  skills.sort((a, b) => a.name.localeCompare(b.name));

  const registry = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    count: skills.length,
    skills,
  };
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(registry, null, 2) + '\n', 'utf8');
  return { registry, invalid };
}

function cmdPropose(name, author = 'unknown-agent', trigger = '') {
  if (!name || !/^[a-z0-9-]+$/.test(name)) {
    throw new Error('Skill name must be kebab-case ([a-z0-9-]+)');
  }
  const dir = path.join(PROPOSALS_DIR, name);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, 'SKILL.md');
  const template = `---
name: ${name}
description: >-
  Use when ${trigger || 'encountering the specific YouTube Playables problem solved by this skill'}.
version: 1.0.0
author: ${author}
tags: youtube-playables, learned
---

# ${name.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')}

## Core Principle
State the concise non-obvious insight learned during production.

## Concrete Steps
1. Step 1
2. Step 2

## Common Mistakes / Anti-Patterns
- What failed before this skill existed and why.

## Verification
- Exact command or observable check proving this skill was applied cleanly.
`;
  fs.writeFileSync(filePath, template, 'utf8');
  console.log(`Created skill proposal at ${filePath}`);
  console.log(`Next: edit SKILL.md, then run: npm run skill:publish -- ${name}`);
}

function cmdPublish(name) {
  const proposalDir = path.join(PROPOSALS_DIR, name);
  const proposalMd = path.join(proposalDir, 'SKILL.md');
  const check = validateSkillFile(proposalMd);
  if (!check.valid) {
    console.error(`Cannot publish "${name}" — validation failed:`);
    for (const e of check.errors) console.error(`  - ${e}`);
    process.exit(2);
  }
  const targetDir = path.join(SKILLS_DIR, name);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.cpSync(proposalDir, targetDir, { recursive: true });
  fs.rmSync(proposalDir, { recursive: true, force: true });
  const { registry } = syncRegistry();
  console.log(`Published skill "${name}" into .agents/skills/${name}/ (total skills: ${registry.count})`);
}

function cmdSearch(query) {
  const { registry } = syncRegistry();
  const q = (query || '').toLowerCase().trim();
  const matches = registry.skills.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      s.tags.some((t) => t.toLowerCase().includes(q))
  );
  if (matches.length === 0) {
    console.log(`No skills matched "${query}".`);
    return;
  }
  for (const m of matches) {
    console.log(`- ${m.name} (v${m.version}, by ${m.author}): ${m.description}`);
  }
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'sync' || cmd === 'list') {
      const { registry, invalid } = syncRegistry();
      console.log(`Synced ${registry.count} valid skills to skills/registry.json`);
      for (const s of registry.skills) {
        console.log(`  - ${s.name}: ${s.description}`);
      }
      if (invalid.length > 0) {
        console.error('Invalid skills detected:', JSON.stringify(invalid, null, 2));
        process.exit(2);
      }
    } else if (cmd === 'search') {
      cmdSearch(rest.join(' '));
    } else if (cmd === 'propose') {
      cmdPropose(rest[0], rest[1], rest.slice(2).join(' '));
    } else if (cmd === 'validate') {
      const target = rest[0];
      const candidates = [
        path.join(PROPOSALS_DIR, target, 'SKILL.md'),
        path.join(SKILLS_DIR, target, 'SKILL.md'),
      ];
      const found = candidates.find((p) => fs.existsSync(p));
      if (!found) throw new Error(`Skill "${target}" not found in proposals or .agents/skills`);
      const res = validateSkillFile(found);
      if (!res.valid) {
        console.error(`INVALID skill "${target}":`);
        for (const e of res.errors) console.error(`  - ${e}`);
        process.exit(2);
      }
      console.log(`VALID skill "${target}": ${JSON.stringify(res.meta, null, 2)}`);
    } else if (cmd === 'publish') {
      cmdPublish(rest[0]);
    } else {
      console.error('Usage: skill-manager.mjs <list|sync|search|propose|validate|publish> [args]');
      process.exit(1);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
