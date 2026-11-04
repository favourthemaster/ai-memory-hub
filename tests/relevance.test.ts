import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from './sqlite-d1-adapter';
import { saveMemory, searchMemories } from '../src/db';

test('Relevance - Exact multi-term matches rank highest', async () => {
  const { d1 } = createTestDatabase();

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use YAML for Go config layout; all thresholds live in one file.'
  }); // ID 1 (All 3 terms: YAML, Go, config)

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use JSON for Go config layout without thresholds.'
  }); // ID 2 (2 terms)

  const res = await searchMemories(d1, { query: 'YAML Go config' });
  const pos1 = res.indexOf('#1');
  const pos2 = res.indexOf('#2');

  assert.ok(pos1 !== -1, 'Memory #1 must be present');
  assert.equal(pos2, -1, 'Memory #2 should not match AND query');
});

test('Relevance - BM25 length normalization prefers concise high-density memories', async () => {
  const { d1 } = createTestDatabase();

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Pose detection confidence threshold set to 0.75 for keypoints.'
  }); // ID 1 (Short, 9 words)

  await saveMemory(d1, {
    kind: 'fact',
    project: 'coachly',
    text: 'Frontend components: Button, Modal, Sidebar, Navbar, Card, Footer, and after all these UI elements we also run pose detection once per frame.'
  }); // ID 2 (Long, 23 words)

  const res = await searchMemories(d1, { query: 'pose detection' });
  const pos1 = res.indexOf('#1');
  const pos2 = res.indexOf('#2');

  assert.ok(pos1 !== -1 && pos2 !== -1);
  assert.ok(pos1 < pos2, 'Concise memory #1 must rank above dilute memory #2');
});

test('Relevance - Porter stemming handles singular/plural and verb variations', async () => {
  const { d1 } = createTestDatabase();

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Confidence thresholds live in configuration file.'
  }); // Plural 'thresholds'

  await saveMemory(d1, {
    kind: 'fact',
    project: 'altarcast',
    text: 'Debugging ONNX runtime tensors layout on CUDA.'
  }); // Verb 'Debugging'

  const resPlural = await searchMemories(d1, { query: 'threshold' });
  assert.ok(resPlural.includes('#1'), 'Stemmer should match singular threshold to plural thresholds');

  const resVerb = await searchMemories(d1, { query: 'debug' });
  assert.ok(resVerb.includes('#2'), 'Stemmer should match base debug to Debugging');
});

test('Relevance - OR fallback orders results strictly by number of matching terms', async () => {
  const { d1 } = createTestDatabase();

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Go pose thresholds configuration in a single file.'
  }); // ID 1: matches 3 terms (Go, pose, thresholds)

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Pose thresholds configuration in a single file.'
  }); // ID 2: matches 2 terms (pose, thresholds)

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Go configuration in a single file.'
  }); // ID 3: matches 1 term (Go)

  // Query has a non-existent term to force OR fallback
  const res = await searchMemories(d1, { query: 'pose thresholds Go nonexistentsymbol' });
  const pos1 = res.indexOf('#1');
  const pos2 = res.indexOf('#2');
  const pos3 = res.indexOf('#3');

  assert.ok(pos1 !== -1 && pos2 !== -1 && pos3 !== -1);
  assert.ok(pos1 < pos2, '3-match memory #1 must rank above 2-match memory #2');
  assert.ok(pos2 < pos3, '2-match memory #2 must rank above 1-match memory #3');
});
