import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFrontmatter, validateSkillFile } from '../skill-manager.mjs';
import { parseCsv, analyzeMetrics } from '../ingest-analytics.mjs';

test('parseFrontmatter parses folded YAML description', () => {
  const md = `---
name: sample-skill
description: >-
  Use when fixing YouTube Playables audio unlock issues on mobile Safari.
version: 1.0.0
tags: audio, safari
---

# Sample Skill

## Verification
Run certify.
`;
  const { frontmatter, body } = parseFrontmatter(md);
  assert.equal(frontmatter.name, 'sample-skill');
  assert.match(frontmatter.description, /^Use when fixing YouTube Playables/);
  assert.match(body, /# Sample Skill/);
});

test('validateSkillFile enforces trigger-first description and Verification section', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-test-'));
  const badDir = path.join(tmp, 'bad-skill');
  fs.mkdirSync(badDir);
  const badFile = path.join(badDir, 'SKILL.md');
  fs.writeFileSync(
    badFile,
    `---\nname: bad-skill\ndescription: Summarizes steps instead of triggers\n---\n# Bad\nNo verification.\n`
  );
  const badRes = validateSkillFile(badFile);
  assert.equal(badRes.valid, false);
  assert.ok(badRes.errors.some((e) => e.includes('Use when')));
  assert.ok(badRes.errors.some((e) => e.includes('Verification')));

  const goodDir = path.join(tmp, 'good-skill');
  fs.mkdirSync(goodDir);
  const goodFile = path.join(goodDir, 'SKILL.md');
  fs.writeFileSync(
    goodFile,
    `---\nname: good-skill\ndescription: Use when preventing YouTube Playables cloud-save overwrites.\n---\n# Good Skill\n## Verification\nRun npm run certify.\n`
  );
  const goodRes = validateSkillFile(goodFile);
  assert.equal(goodRes.valid, true);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('ingest-analytics computes eCPM, playtime, and flags sub-8m sessions', () => {
  const csv = `date,game,sessions,play_hours,interstitial_impressions,rewarded_impressions,revenue_usd
2027-01,test-game,1000,100,1500,200,17.00
2027-02,test-game,2000,200,3000,400,34.00`;
  const rows = parseCsv(csv);
  assert.equal(rows.length, 2);
  const result = analyzeMetrics(rows, 'test-game');
  assert.equal(result.kpis.totalSessions, 3000);
  assert.equal(result.kpis.totalPlayHours, 300);
  assert.equal(result.kpis.avgSessionMin, 6);
  assert.equal(result.kpis.effectiveCpmUsd, 10);
  assert.ok(result.recommendations.some((r) => r.area === 'retention-session-depth'));
  assert.ok(result.recommendations.some((r) => r.area === 'rewarded-ad-attach-rate'));
});
