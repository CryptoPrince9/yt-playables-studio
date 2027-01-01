#!/usr/bin/env node
/**
 * Post-Launch YouTube Playables / AdSense Analytics & Revenue Ingestor.
 * Parses monthly Playables CSV or JSON metrics and emits a prioritized
 * LiveOps optimization brief for the `liveops-optimizer` agent.
 *
 * Expected CSV columns (flexible header matching):
 *   date, game, sessions, play_hours, avg_session_min,
 *   interstitial_impressions, rewarded_impressions, revenue_usd, top_geo
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim());
    const row = {};
    headers.forEach((h, i) => {
      const val = cols[i] ?? '';
      const num = Number(val);
      row[h] = val !== '' && Number.isFinite(num) ? num : val;
    });
    return row;
  });
}

export function analyzeMetrics(rows, slug) {
  const totalSessions = rows.reduce((s, r) => s + Number(r.sessions || 0), 0);
  const totalPlayHours = rows.reduce((s, r) => s + Number(r.play_hours || 0), 0);
  const totalInterstitials = rows.reduce((s, r) => s + Number(r.interstitial_impressions || 0), 0);
  const totalRewarded = rows.reduce((s, r) => s + Number(r.rewarded_impressions || 0), 0);
  const totalRevenueUsd = rows.reduce((s, r) => s + Number(r.revenue_usd || 0), 0);

  const avgSessionMin =
    totalSessions > 0 ? Math.round(((totalPlayHours * 60) / totalSessions) * 100) / 100 : 0;
  const totalImpressions = totalInterstitials + totalRewarded;
  const effectiveCpmUsd =
    totalImpressions > 0 ? Math.round((totalRevenueUsd / (totalImpressions / 1000)) * 100) / 100 : 0;
  const rewardedPerSession =
    totalSessions > 0 ? Math.round((totalRewarded / totalSessions) * 100) / 100 : 0;
  const progressTo100kHoursPct = Math.min(100, Math.round((totalPlayHours / 100000) * 10000) / 100);

  const recommendations = [];
  if (avgSessionMin < 8) {
    recommendations.push({
      priority: 'P0',
      area: 'retention-session-depth',
      finding: `Avg session length is ${avgSessionMin} min (below 8–10 min YouTube Playables profitability benchmark).`,
      action:
        'Add mid-run escalating mechanics every 3 levels, reduce early fail frustration, and add a visible meta-upgrade bar motivating "one more run".',
    });
  }
  if (rewardedPerSession < 0.4) {
    recommendations.push({
      priority: 'P1',
      area: 'rewarded-ad-attach-rate',
      finding: `Rewarded ad opt-ins average ${rewardedPerSession}/session (target >= 0.5/session).`,
      action:
        'Improve opt-in value framing (e.g., clear "2x Crystals" post-run offer and single-use "Second Wind" shield revive on near-miss deaths) while keeping standard play 100% unblocked.',
    });
  }
  if (totalPlayHours < 100000) {
    recommendations.push({
      priority: 'P1',
      area: 'monetization-eligibility-velocity',
      finding: `Channel game logged ${totalPlayHours.toFixed(1)} play hours (${progressTo100kHoursPct}% of 100,000-hour non-YPP eligibility threshold).`,
      action:
        'Add daily return streak rewards in cloud save, deepen endless/prestige loop, and cross-promote sibling studio Playables via ytgame.engagement.openYTContent.',
    });
  }
  if (recommendations.length === 0) {
    recommendations.push({
      priority: 'P2',
      area: 'content-expansion',
      finding: 'Playtime and rewarded-ad KPIs exceed benchmarks.',
      action: 'Ship new biome/mechanic pack and seasonal milestone track to sustain long-term YouTube recommendation momentum.',
    });
  }

  return {
    slug,
    analyzedAt: new Date().toISOString(),
    rowsAnalyzed: rows.length,
    kpis: {
      totalSessions,
      totalPlayHours: Math.round(totalPlayHours * 100) / 100,
      avgSessionMin,
      totalInterstitials,
      totalRewarded,
      rewardedPerSession,
      totalRevenueUsd: Math.round(totalRevenueUsd * 100) / 100,
      effectiveCpmUsd,
      progressTo100kHoursPct,
    },
    recommendations,
  };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const [slug, csvPath] = process.argv.slice(2);
  if (!slug || !csvPath) {
    console.error('Usage: node tools/ingest-analytics.mjs <game-slug> <path/to/report.csv|json>');
    process.exit(1);
  }
  const raw = fs.readFileSync(path.resolve(csvPath), 'utf8');
  const rows = csvPath.endsWith('.json') ? JSON.parse(raw) : parseCsv(raw);
  const analysis = analyzeMetrics(rows, slug);
  const outPath = path.join(ROOT, 'games', slug, 'artifacts', '06-liveops-metrics-brief.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(analysis, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(analysis, null, 2));
  console.log(`\nSaved LiveOps brief to ${outPath}`);
}
