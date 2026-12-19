import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from './sqlite-d1-adapter';
import {
  saveMemory,
  searchMemories,
  recallMemories,
  isQuotaError,
  getNextUtcMidnight,
  MAX_RESPONSE_BYTES
} from '../src/db';

test('saveMemory - inserts valid memory and returns new id', async () => {
  const { d1 } = createTestDatabase();
  const res = await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use YAML for Go config; thresholds live in one file'
  }, { source: 'claude', device: 'laptop' });

  assert.equal(res.id, 1);
  assert.equal(res.supersedes, null);
  assert.ok(res.message.includes('#1'));
});

test('saveMemory - rejects invalid kind or empty text', async () => {
  const { d1 } = createTestDatabase();
  await assert.rejects(
    async () => {
      await saveMemory(d1, { kind: 'invalid_kind', text: 'hello' });
    },
    /Invalid kind/
  );

  await assert.rejects(
    async () => {
      await saveMemory(d1, { kind: 'fact', text: '   ' });
    },
    /non-empty string/
  );
});

test('searchMemories - finds memory via FTS5 and BM25 ranking', async () => {
  const { d1 } = createTestDatabase();
  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use YAML for Go config; thresholds live in one file'
  });

  await saveMemory(d1, {
    kind: 'fact',
    project: 'altarcast',
    text: 'Modal GPU cold starts take 15s without cache'
  });

  const res = await searchMemories(d1, { query: 'YAML Go config', project: 'coachly' });
  assert.ok(res.includes('#1'));
  assert.ok(res.includes('YAML'));
  assert.ok(!res.includes('Modal GPU'));
});

test('searchMemories and recallMemories - supports offset pagination', async () => {
  const { d1 } = createTestDatabase();
  for (let i = 1; i <= 6; i++) {
    await saveMemory(d1, {
      kind: 'fact',
      project: 'pagination-test',
      text: `Pagination entry number ${i} for testing offset`
    });
  }

  // Page 1: limit 2, offset 0
  const page1 = await searchMemories(d1, {
    query: 'pagination entry',
    project: 'pagination-test',
    limit: 2,
    offset: 0
  });
  assert.ok(page1.includes('#1'));
  assert.ok(page1.includes('#2'));
  assert.ok(!page1.includes('#3'));

  // Page 2: limit 2, offset 2
  const page2 = await searchMemories(d1, {
    query: 'pagination entry',
    project: 'pagination-test',
    limit: 2,
    offset: 2
  });
  assert.ok(page2.includes('#3'));
  assert.ok(page2.includes('#4'));
  assert.ok(!page2.includes('#1'));

  // Recall pagination: limit 2, offset 2 (recall is newest first)
  const recallPage1 = await recallMemories(d1, {
    project: 'pagination-test',
    limit: 2,
    offset: 0
  });
  assert.ok(recallPage1.includes('#6'));
  assert.ok(recallPage1.includes('#5'));

  const recallPage2 = await recallMemories(d1, {
    project: 'pagination-test',
    limit: 2,
    offset: 2
  });
  assert.ok(recallPage2.includes('#4'));
  assert.ok(recallPage2.includes('#3'));
});

test('searchMemories - handles OR fallback when AND has no match', async () => {
  const { d1 } = createTestDatabase();
  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use YAML for Go config; thresholds live in one file'
  });

  // 'pose thresholds' -> 'pose' is not in the text, but 'thresholds' is.
  // AND query yields 0, fallback OR query matches on 'thresholds'.
  const res = await searchMemories(d1, { query: 'pose thresholds', project: 'coachly' });
  assert.ok(res.includes('#1'));
  assert.ok(res.includes('thresholds live in one file'));
});

test('searchMemories - handles hostile search inputs without throwing', async () => {
  const { d1 } = createTestDatabase();
  await saveMemory(d1, {
    kind: 'fact',
    project: 'altarcast',
    text: 'Debugging C++ ONNX Runtime memory layout with NEAR() operator'
  });

  const hostileQueries = [
    'C++',
    'NEAR()',
    'unbalanced " quote',
    'foo: bar',
    'AND OR NOT',
    '***',
    '""',
    '   '
  ];

  for (const q of hostileQueries) {
    const res = await searchMemories(d1, { query: q });
    assert.equal(typeof res, 'string');
    assert.ok(res.length > 0);
  }
});

test('supersedes - updates superseded_by, excludes from recall, but preserves in DB', async () => {
  const { db, d1 } = createTestDatabase();

  // Save decision 1
  const m1 = await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use YAML for Go config; thresholds live in one file'
  });
  assert.equal(m1.id, 1);

  // Change of mind: Save decision 2 superseding 1
  const m2 = await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use JSON instead of YAML for Go config',
    supersedes: 1
  });
  assert.equal(m2.id, 2);
  assert.equal(m2.supersedes, 1);

  // 1. Verify memory 1 in DB has superseded_by = 2
  const row1 = db.prepare('SELECT superseded_by FROM memories WHERE id = 1').get() as { superseded_by: number };
  assert.equal(row1.superseded_by, 2);

  // 2. Verify recall does NOT return superseded memory 1
  const recalled = await recallMemories(d1, { project: 'coachly' });
  assert.ok(recalled.includes('#2'));
  assert.ok(recalled.includes('JSON instead of YAML'));
  assert.ok(!recalled.includes('#1'));
  assert.ok(!recalled.includes('thresholds live in one file'));

  // 3. Verify memory 1 is still in table
  const count = db.prepare('SELECT count(*) as count FROM memories').get() as { count: number };
  assert.equal(count.count, 2);
});

test('recallMemories - returns more than 4 KB and caps output at 16 KB', async () => {
  const { d1 } = createTestDatabase();
  const encoder = new TextEncoder();

  for (let i = 1; i <= 100; i++) {
    await saveMemory(d1, {
      kind: 'fact',
      project: 'bench',
      text: `Fact #${i}: This is a moderately detailed architectural note explaining how caching and connection pools work in microservices.`
    });
  }

  const page = await recallMemories(d1, { project: 'bench', limit: 50 });
  assert.ok(encoder.encode(page).length > 4_000);
  assert.ok(page.includes('Fact #51:'));
  assert.ok(!page.includes('[Truncated:'));

  const recalled = await recallMemories(d1, { project: 'bench', limit: 100 });
  assert.ok(encoder.encode(recalled).length <= MAX_RESPONSE_BYTES);
  assert.ok(recalled.includes('[Truncated: response capped at 16 KB'));
});

test('quota error detection and resets_at timestamp', () => {
  assert.ok(isQuotaError(new Error('D1_ERROR: query limit exceeded')));
  assert.ok(isQuotaError(new Error('daily row read quota exceeded')));
  assert.ok(isQuotaError(new Error('rate limit reached')));
  assert.ok(!isQuotaError(new Error('Syntax error in SQL')));

  const resetsAt = getNextUtcMidnight();
  const resetDate = new Date(resetsAt);
  assert.ok(resetDate.getTime() > Date.now());
  assert.equal(resetDate.getUTCHours(), 0);
  assert.equal(resetDate.getUTCMinutes(), 0);
  assert.equal(resetDate.getUTCSeconds(), 0);
});
