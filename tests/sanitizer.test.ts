import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTokens, buildFtsQuery, sanitizeQuery } from '../src/sanitizer';

test('extractTokens - handles standard text', () => {
  const tokens = extractTokens('pose thresholds for coachly');
  assert.deepEqual(tokens, ['pose', 'thresholds', 'for', 'coachly']);
});

test('extractTokens - handles hostile C++', () => {
  const tokens = extractTokens('debugging C++ memory layout');
  assert.deepEqual(tokens, ['debugging', 'C++', 'memory', 'layout']);
});

test('extractTokens - handles unbalanced double quotes and punctuation', () => {
  const tokens = extractTokens('error: "unclosed string and [brackets] (parentheses)');
  assert.ok(!tokens.some(t => t.includes('"')));
  assert.ok(tokens.includes('unclosed'));
  assert.ok(tokens.includes('string'));
  assert.ok(tokens.includes('brackets'));
});

test('extractTokens - handles FTS5 keywords like NEAR()', () => {
  const tokens = extractTokens('NEAR() foo: bar NOT AND OR');
  assert.deepEqual(tokens, ['NEAR', 'foo', 'bar', 'NOT', 'AND', 'OR']);
});

test('extractTokens - handles empty or whitespace queries', () => {
  assert.deepEqual(extractTokens(''), []);
  assert.deepEqual(extractTokens('   \t\n  '), []);
  assert.deepEqual(extractTokens('"""'), []);
});

test('buildFtsQuery - quotes every token to treat keywords as literals', () => {
  const tokens = ['NEAR', 'AND', 'C++'];
  const andQuery = buildFtsQuery(tokens, 'AND');
  assert.equal(andQuery, '"NEAR" AND "AND" AND "C++"');

  const orQuery = buildFtsQuery(tokens, 'OR');
  assert.equal(orQuery, '"NEAR" OR "AND" OR "C++"');
});

test('sanitizeQuery - returns tokens and both AND and OR queries', () => {
  const res = sanitizeQuery('pose thresholds');
  assert.deepEqual(res.tokens, ['pose', 'thresholds']);
  assert.equal(res.andQuery, '"pose" AND "thresholds"');
  assert.equal(res.orQuery, '"pose" OR "thresholds"');
});
