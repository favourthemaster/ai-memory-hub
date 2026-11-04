import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from './sqlite-d1-adapter';
import { saveMemory, searchMemories, recallMemories, readBlob } from '../src/db';
import worker from '../src/index';
import { Env, JsonRpcResponse } from '../src/types';

const TEST_TOKEN = 'test-token-blobs';

test('Pattern B - saveMemory with blob stores object in R2 and returns blob metadata', async () => {
  const { d1, r2 } = createTestDatabase();

  const largeContent = `
# Comprehensive ONNX Runtime Model Architecture
Layer 1: Input tensor shape [1, 3, 224, 224]
Layer 2: Conv2D kernel 64, stride 2, padding 1
Layer 3: BatchNorm + ReLU activation
Layer 4: Residual Block with skip connections
... (simulated 20 KB of dense architecture specifications) ...
  `.trim();

  const saved = await saveMemory(
    d1,
    {
      kind: 'fact',
      project: 'coachly',
      text: 'ONNX model architecture: 4-layer conv with skip connections and fp16 precision.',
      blob: largeContent
    },
    { source: 'claude-code', device: 'laptop', r2 }
  );

  assert.equal(saved.id, 1);
  assert.equal(saved.blob_key, 'blobs/1.txt');
  assert.ok(saved.blob_bytes! > 100);

  // Verify object was stored in R2
  const r2Obj = await r2.get('blobs/1.txt');
  assert.ok(r2Obj);
  assert.equal(await r2Obj.text(), largeContent);
});

test('Pattern B - search and recall display the attached blob indicator', async () => {
  const { d1, r2 } = createTestDatabase();

  await saveMemory(
    d1,
    {
      kind: 'decision',
      project: 'coachly',
      text: 'Use YAML config layout; detailed schema attached.',
      blob: 'yaml_schema: { version: 2, strict: true, timeout_seconds: 30 }'
    },
    { source: 'claude', device: 'laptop', r2 }
  );

  const searchRes = await searchMemories(d1, { query: 'YAML config', project: 'coachly' });
  assert.ok(searchRes.includes('📎 BLOB:'));
  assert.ok(searchRes.includes('use read_blob(id=1)'));

  const recallRes = await recallMemories(d1, { project: 'coachly' });
  assert.ok(recallRes.includes('📎 BLOB:'));
});

test('Pattern B - readBlob retrieves the full raw content from R2', async () => {
  const { d1, r2 } = createTestDatabase();

  const rawLog = 'DEBUG [2026-11-04 12:00:01] CUDA Tensor allocation successful at 0x7ffd980';
  const saved = await saveMemory(
    d1,
    {
      kind: 'fact',
      project: 'altarcast',
      text: 'CUDA tensor allocation logs.',
      blob: rawLog
    },
    { source: 'cursor', device: 'desktop', r2 }
  );

  const blobOutput = await readBlob(d1, r2, { id: saved.id });
  assert.ok(blobOutput.includes('[ATTACHED BLOB - Memory #1'));
  assert.ok(blobOutput.includes(rawLog));
});

test('Pattern B - readBlob safely truncates when content exceeds max_bytes', async () => {
  const { d1, r2 } = createTestDatabase();

  const longData = 'A'.repeat(5000); // 5 KB
  const saved = await saveMemory(
    d1,
    {
      kind: 'fact',
      project: 'bench',
      text: 'Benchmark trace logs.',
      blob: longData
    },
    { source: 'cursor', device: 'desktop', r2 }
  );

  const blobOutput = await readBlob(d1, r2, { id: saved.id, max_bytes: 1000 });
  assert.ok(blobOutput.includes('[Truncated: Blob is 5000 bytes, capped at 1000 bytes limit'));
});

test('Pattern B Worker JSON-RPC - tools/list includes read_blob and tools/call executes it', async () => {
  const { d1, r2 } = createTestDatabase();
  const env: Env = { DB: d1, BLOBS: r2, AUTH_TOKEN: TEST_TOKEN };

  // 1. tools/list check
  const listReq = new Request('https://ai-memory-hub.test/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_TOKEN}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  });
  const listRes = await worker.fetch(listReq, env);
  const listData = (await listRes.json()) as JsonRpcResponse;
  const tools = (listData.result as { tools: Array<{ name: string }> }).tools;
  assert.ok(tools.some(t => t.name === 'read_blob'));

  // 2. save_memory with blob
  const saveReq = new Request('https://ai-memory-hub.test/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_TOKEN}` },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'save_memory',
        arguments: {
          kind: 'fact',
          project: 'coachly',
          text: 'Comprehensive Go benchmark report summary.',
          blob: 'FULL RAW BENCHMARK REPORT: 10,000 requests processed at 45,000 req/sec'
        }
      }
    })
  });
  const saveRes = await worker.fetch(saveReq, env);
  const saveData = (await saveRes.json()) as JsonRpcResponse;
  const content = (saveData.result as { content: Array<{ text: string }> }).content;
  const savedParsed = JSON.parse(content[0].text);
  assert.equal(savedParsed.id, 1);
  assert.equal(savedParsed.blob_key, 'blobs/1.txt');

  // 3. read_blob call
  const readReq = new Request('https://ai-memory-hub.test/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TEST_TOKEN}` },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'read_blob',
        arguments: { id: 1 }
      }
    })
  });
  const readRes = await worker.fetch(readReq, env);
  const readData = (await readRes.json()) as JsonRpcResponse;
  const readContent = (readData.result as { content: Array<{ text: string }> }).content;
  assert.ok(readContent[0].text.includes('FULL RAW BENCHMARK REPORT'));
});
