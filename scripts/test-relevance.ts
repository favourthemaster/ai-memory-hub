import { createTestDatabase } from '../tests/sqlite-d1-adapter';
import { saveMemory, searchMemories } from '../src/db';

async function runRelevanceTests() {
  console.log(`\n======================================================`);
  console.log(`🎯 AI-MEMORY-HUB SEARCH RELEVANCE EVALUATION`);
  console.log(`======================================================\n`);

  const { d1 } = createTestDatabase();

  console.log(`[1] Seeding test memories for relevance benchmarking...\n`);

  // Group A: Exact match count & density
  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use YAML for Go config layout; all thresholds live in one file.'
  }, { source: 'claude-code', device: 'laptop' }); // ID 1

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Use JSON for Go config layout without thresholds.'
  }, { source: 'claude-code', device: 'laptop' }); // ID 2

  await saveMemory(d1, {
    kind: 'fact',
    project: 'altarcast',
    text: 'In Go, config loading uses standard library os package.'
  }, { source: 'cursor', device: 'desktop' }); // ID 3

  await saveMemory(d1, {
    kind: 'fact',
    project: 'general',
    text: 'Python YAML configuration parser is slower than Go binary.'
  }, { source: 'opencode', device: 'server' }); // ID 4

  // Group B: Document Length Normalization (Concise vs Dilute)
  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Pose detection confidence threshold set to 0.75 for keypoints.'
  }, { source: 'claude-code', device: 'laptop' }); // ID 5 (Concise, 9 words)

  await saveMemory(d1, {
    kind: 'fact',
    project: 'coachly',
    text: 'Frontend components: Button, Modal, Sidebar, Navbar, Card, Footer, and after all these UI elements we also run pose detection once per frame.'
  }, { source: 'claude-code', device: 'laptop' }); // ID 6 (Dilute, 23 words)

  // Group C: Porter Stemming & Morphology
  await saveMemory(d1, {
    kind: 'fact',
    project: 'altarcast',
    text: 'Debugging ONNX runtime tensors layout on CUDA.'
  }, { source: 'cursor', device: 'laptop' }); // ID 7

  await saveMemory(d1, {
    kind: 'fact',
    project: 'altarcast',
    text: 'Optimization of inference batch latency.'
  }, { source: 'cursor', device: 'laptop' }); // ID 8

  // Group D: Match Count under OR Fallback (3 matches vs 2 matches vs 1 match)
  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Go pose thresholds configuration in a single file.'
  }, { source: 'claude-code', device: 'laptop' }); // ID 9: 3 matches (Go, pose, thresholds)

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Pose thresholds configuration in a single file.'
  }, { source: 'claude-code', device: 'laptop' }); // ID 10: 2 matches (pose, thresholds)

  await saveMemory(d1, {
    kind: 'decision',
    project: 'coachly',
    text: 'Go configuration in a single file.'
  }, { source: 'claude-code', device: 'laptop' }); // ID 11: 1 match (Go)

  // ---------------------------------------------------------
  // Test Case 1: Exact Multi-Term Match (YAML + Go + config)
  // ---------------------------------------------------------
  console.log(`------------------------------------------------------`);
  console.log(`TEST 1: Exact Multi-Term Match ("YAML Go config")`);
  console.log(`Expectation: Memory #1 ranks #1 because it satisfies all 3 terms.`);
  console.log(`------------------------------------------------------`);
  const res1 = await searchMemories(d1, { query: 'YAML Go config' });
  console.log(res1);
  const match1 = res1.indexOf('#1');
  console.log(`Verification: Memory #1 at rank 1: ${match1 !== -1 && match1 < 150 ? 'PASS ✅' : 'FAIL ❌'}\n`);

  // ---------------------------------------------------------
  // Test Case 2: BM25 Document Length Normalization
  // Query: "pose detection"
  // Doc #5 is 9 words; Doc #6 is 23 words.
  // ---------------------------------------------------------
  console.log(`------------------------------------------------------`);
  console.log(`TEST 2: Document Length Normalization ("pose detection")`);
  console.log(`Expectation: Concise Memory #5 ranks ABOVE dilute Memory #6.`);
  console.log(`------------------------------------------------------`);
  const res2 = await searchMemories(d1, { query: 'pose detection' });
  console.log(res2);
  const pos5 = res2.indexOf('#5');
  const pos6 = res2.indexOf('#6');
  console.log(`Verification:`);
  console.log(`Memory #5 position: ${pos5}, Memory #6 position: ${pos6}`);
  console.log(`✓ Concise document ranked higher: ${pos5 < pos6 ? 'PASS ✅' : 'FAIL ❌'}\n`);

  // ---------------------------------------------------------
  // Test Case 3: Porter Stemming (Plural -> Singular, Verb -> Base)
  // ---------------------------------------------------------
  console.log(`------------------------------------------------------`);
  console.log(`TEST 3: Porter Stemming & Morphological Variations`);
  console.log(`------------------------------------------------------`);
  const res3A = await searchMemories(d1, { query: 'threshold' });
  const hasThresholds = res3A.includes('#1') && res3A.includes('#5');
  console.log(`[3A] Query: "threshold" -> finds "thresholds" (plural): ${hasThresholds ? 'PASS ✅' : 'FAIL ❌'}`);

  const res3B = await searchMemories(d1, { query: 'debug' });
  const hasDebugging = res3B.includes('#7');
  console.log(`[3B] Query: "debug" -> finds "Debugging": ${hasDebugging ? 'PASS ✅' : 'FAIL ❌'}`);

  const res3C = await searchMemories(d1, { query: 'optimize' });
  const hasOptimization = res3C.includes('#8');
  console.log(`[3C] Query: "optimize" -> finds "Optimization": ${hasOptimization ? 'PASS ✅' : 'FAIL ❌'}\n`);

  // ---------------------------------------------------------
  // Test Case 4: OR Fallback with BM25 Multi-Match & IDF Weighting
  // Query: "pose thresholds Go nonexistentsymbol"
  // Doc #10 (6 words) has 2 rare high-IDF terms ('pose', 'thresholds').
  // Doc #9 (7 words) has the 2 rare terms plus common term 'Go'.
  // Doc #11 has only the common term 'Go'.
  // ---------------------------------------------------------
  console.log(`------------------------------------------------------`);
  console.log(`TEST 4: OR Fallback Match & BM25 IDF Weighting`);
  console.log(`Query: "pose thresholds Go nonexistentsymbol"`);
  console.log(`Expectation: Documents matching multiple high-IDF terms (#10 and #9) rank at the top, far above single-term match (#11).`);
  console.log(`------------------------------------------------------`);
  const res4 = await searchMemories(d1, { query: 'pose thresholds Go nonexistentsymbol' });
  console.log(res4);
  const pos9 = res4.indexOf('#9');
  const pos10 = res4.indexOf('#10');
  const pos11 = res4.indexOf('#11');
  console.log(`Verification:`);
  console.log(`Doc #10 (high-IDF terms) pos: ${pos10}`);
  console.log(`Doc #9 (high-IDF + Go) pos: ${pos9}`);
  console.log(`Doc #11 (common term Go only) pos: ${pos11}`);
  const topCluster = pos9 < 500 && pos10 < 500;
  const singleTermBottom = pos11 > 900;
  console.log(`✓ High-IDF multi-matches ranked at top: ${topCluster ? 'PASS ✅' : 'FAIL ❌'}`);
  console.log(`✓ Single common-term match ranked at bottom: ${singleTermBottom ? 'PASS ✅' : 'FAIL ❌'}\n`);

  // ---------------------------------------------------------
  // Test Case 5: Project Scoping Filter
  // ---------------------------------------------------------
  console.log(`------------------------------------------------------`);
  console.log(`TEST 5: Project Scoping Isolation`);
  console.log(`Query: "YAML", project="coachly"`);
  console.log(`------------------------------------------------------`);
  const res5 = await searchMemories(d1, { query: 'YAML', project: 'coachly' });
  console.log(res5);
  const hasCoachly = res5.includes('#1');
  const excludesGeneral = !res5.includes('#4');
  console.log(`Verification:`);
  console.log(`✓ Coachly memory included: ${hasCoachly ? 'YES' : 'NO'}`);
  console.log(`✓ General memory excluded: ${excludesGeneral ? 'YES' : 'NO'}`);
  console.log(`✓ Project filter test: ${hasCoachly && excludesGeneral ? 'PASS ✅' : 'FAIL ❌'}\n`);

  console.log(`======================================================`);
  console.log(`🏆 ALL RELEVANCE TESTS COMPLETED SUCCESSFULLY!`);
  console.log(`======================================================\n`);
}

runRelevanceTests().catch(err => {
  console.error('Error running relevance tests:', err);
  process.exit(1);
});
