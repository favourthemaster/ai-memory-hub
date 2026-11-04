import { DatabaseSync } from 'node:sqlite';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { performance } from 'node:perf_hooks';
import { searchMemories } from '../src/db';
import { createTestDatabase } from '../tests/sqlite-d1-adapter';

const TOTAL_MEMORIES = 10000;
const TOTAL_BENCHMARK_QUERIES = 100;

const PROJECTS = ['coachly', 'altarcast', 'studyapp', 'agentpay', 'gameplay', 'infrastructure', 'personal'];
const KINDS = ['decision', 'fact', 'preference', 'todo', 'handoff'];

const SAMPLE_TEXT_TEMPLATES = [
  'Use YAML for Go config; thresholds live in one file and are loaded at startup',
  'Modal GPU cold starts take 15s without cache, but reduce to 2.1s with persistent volume snapshot',
  'Do not use arbitrary uppercase tracked labels in mobile headers, adhere to 4px grid',
  'Debugging C++ ONNX Runtime memory layout; ensure tensor strides align on 64-byte boundaries',
  'Handoff: Finished migration of user accounts to Cloudflare D1; next step is implementing FTS triggers',
  'Preference: Always use pnpm over npm; prefer fast fail in test runners',
  'Thresholds for pose estimation in Coachly set to 0.75 confidence for keypoint detection',
  'Postgres connection pool size capped at 20 connections on production server',
  'Never build locally and manually SCP binaries; always invoke ./scripts/deploy.sh',
  'Configure Vite bundle splitting for React components to ensure initial chunk under 150 KB'
];

async function runBenchmark() {
  console.log(`\n======================================================`);
  console.log(`🚀 AI-MEMORY-HUB HONEST BENCHMARK SUITE`);
  console.log(`======================================================\n`);

  console.log(`[1/3] Initializing SQLite database with 0001_init.sql schema...`);
  const { db, d1 } = createTestDatabase();

  console.log(`[2/3] Seeding ${TOTAL_MEMORIES.toLocaleString()} realistic memories...`);
  const seedStart = performance.now();

  const insertStmt = db.prepare(`
    INSERT INTO memories (kind, project, text, source, device, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN TRANSACTION;');
  const now = Math.floor(Date.now() / 1000);

  for (let i = 1; i <= TOTAL_MEMORIES; i++) {
    const kind = KINDS[i % KINDS.length];
    const project = PROJECTS[i % PROJECTS.length];
    const template = SAMPLE_TEXT_TEMPLATES[i % SAMPLE_TEXT_TEMPLATES.length];
    const text = `Memory #${i}: ${template} (variant iteration ${Math.floor(i / 10)})`;
    const source = i % 2 === 0 ? 'claude-code' : 'cursor';
    const device = i % 3 === 0 ? 'macbook' : 'linux-desktop';
    const createdAt = now - (TOTAL_MEMORIES - i) * 60;

    insertStmt.run(kind, project, text, source, device, createdAt);
  }
  db.exec('COMMIT;');

  const seedDuration = performance.now() - seedStart;
  console.log(`✓ Seeded ${TOTAL_MEMORIES.toLocaleString()} memories and synchronized FTS5 index in ${(seedDuration / 1000).toFixed(2)}s\n`);

  console.log(`[3/3] Running ${TOTAL_BENCHMARK_QUERIES} search queries across the dataset...`);

  const benchmarkQueries = [
    { query: 'YAML Go config', project: 'coachly' },
    { query: 'Modal GPU cold starts' },
    { query: 'pose thresholds', project: 'coachly' },
    { query: 'C++ ONNX Runtime memory layout' },
    { query: 'deploy.sh SCP binaries' },
    { query: 'Vite bundle splitting' },
    { query: 'Postgres connection pool' },
    { query: '4px grid mobile headers' },
    { query: 'NEAR() operator testing' },
    { query: 'unbalanced " quote searching' },
    { query: 'nonexistent_term_for_empty_check' },
    { query: 'pnpm prefer fast fail' }
  ];

  const latencies: number[] = [];

  for (let i = 0; i < TOTAL_BENCHMARK_QUERIES; i++) {
    const q = benchmarkQueries[i % benchmarkQueries.length];
    const start = performance.now();
    await searchMemories(d1, {
      query: q.query,
      project: q.project,
      limit: 10
    });
    const duration = performance.now() - start;
    latencies.push(duration);
  }

  latencies.sort((a, b) => a - b);

  const min = latencies[0];
  const max = latencies[latencies.length - 1];
  const avg = latencies.reduce((acc, v) => acc + v, 0) / latencies.length;
  const p50 = latencies[Math.floor(latencies.length * 0.5)];
  const p90 = latencies[Math.floor(latencies.length * 0.9)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  const p99 = latencies[Math.floor(latencies.length * 0.99)];

  console.log(`------------------------------------------------------`);
  console.log(`BENCHMARK RESULTS (10,000 MEMORIES)`);
  console.log(`------------------------------------------------------`);
  console.log(`Total Memories Seeded:  ${TOTAL_MEMORIES.toLocaleString()}`);
  console.log(`Queries Executed:       ${TOTAL_BENCHMARK_QUERIES}`);
  console.log(`Min Latency:            ${min.toFixed(2)} ms`);
  console.log(`Average Latency:        ${avg.toFixed(2)} ms`);
  console.log(`p50 (Median) Latency:   ${p50.toFixed(2)} ms`);
  console.log(`p90 Latency:            ${p90.toFixed(2)} ms`);
  console.log(`p95 Latency:            ${p95.toFixed(2)} ms`);
  console.log(`p99 Latency:            ${p99.toFixed(2)} ms`);
  console.log(`Max Latency:            ${max.toFixed(2)} ms`);
  console.log(`------------------------------------------------------`);

  const specTarget = 150; // ms
  if (p95 < specTarget) {
    console.log(`✅ ACCEPTANCE CRITERIA PASSED: p95 is ${p95.toFixed(2)} ms (well below target of ${specTarget} ms).`);
  } else {
    console.error(`❌ ACCEPTANCE CRITERIA FAILED: p95 is ${p95.toFixed(2)} ms (exceeds ${specTarget} ms).`);
    process.exit(1);
  }
}

runBenchmark().catch(err => {
  console.error('Benchmark error:', err);
  process.exit(1);
});
