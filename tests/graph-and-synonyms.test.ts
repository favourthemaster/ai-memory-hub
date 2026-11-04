import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from './sqlite-d1-adapter';
import { saveMemory, searchMemories } from '../src/db';
import { sanitizeQuery } from '../src/sanitizer';

test('Synonym Expansion - expands technical domain terms in queries', () => {
  const sanitized = sanitizeQuery('how to deploy the application');
  assert.ok(sanitized.expandedAndQuery.includes('"deploy" OR "deployment" OR "release" OR "ship"'));
  assert.ok(sanitized.expandedAndQuery.includes('"application"'));
});

test('Synonym Search - retrieves memory saved with synonymous terms', async () => {
  const { d1 } = createTestDatabase();

  // Save with the word "deploy"
  await saveMemory(d1, {
    kind: 'fact',
    project: 'studyapp',
    text: 'All deployments must proceed via official ./scripts/deploy.sh'
  });

  // Search with the word "ship" (synonym of deploy)
  const result = await searchMemories(d1, {
    query: 'how do we ship studyapp',
    project: 'studyapp'
  });

  assert.ok(result.includes('deploy.sh'));
  assert.ok(result.includes('studyapp'));
});

test('Relational Linking - bundles linked memories to solve multi-hop reasoning', async () => {
  const { d1 } = createTestDatabase();

  // Memory 1: Car purchase
  const mem1 = await saveMemory(d1, {
    kind: 'fact',
    project: 'agent-trip',
    text: 'User bought a blue Subaru Outback wagon in Portland.',
    tags: ['vehicle', 'purchase']
  });

  // Memory 2: Road trip linking to Memory 1
  await saveMemory(d1, {
    kind: 'fact',
    project: 'agent-trip',
    text: 'User drove their car to Lake Tahoe for a camping weekend.',
    related_to: [mem1.id],
    tags: ['trip', 'camping']
  });

  // Search only for "Lake Tahoe camping"
  const searchResult = await searchMemories(d1, {
    query: 'Lake Tahoe camping',
    project: 'agent-trip'
  });

  // Primary match
  assert.ok(searchResult.includes('Lake Tahoe'));
  // Linked match bundled automatically
  assert.ok(searchResult.includes('Subaru Outback'));
  assert.ok(searchResult.includes(`🔗 LINKED TO #2`));
});

test('Tags - saves and displays category tags in formatted output', async () => {
  const { d1 } = createTestDatabase();

  const mem = await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Thresholds live in one centralized YAML file.',
    tags: ['architecture', 'config', 'yaml']
  });

  assert.equal(mem.tags, 'architecture,config,yaml');

  const result = await searchMemories(d1, {
    query: 'centralized YAML file',
    project: 'coachly'
  });

  assert.ok(result.includes('tags: [architecture,config,yaml]'));
});
