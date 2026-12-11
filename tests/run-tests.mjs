import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { createDemoState } from '../shared/demoData.js';
import { analyzeAllSubjects, parseSyllabus, parseQuestionPaper } from '../shared/analyzer.js';
import { generateSchedule } from '../shared/scheduler.js';
import { parseUploadedDocument } from '../src/pdfParser.mjs';
import { ExamPulseDB } from '../src/db.mjs';
import { createAppServer } from '../server.mjs';

async function runUnitTests() {
  const demo = createDemoState();
  assert.equal(demo.subjects.length, 4, 'Should have 4 demo subjects');

  const parsed = parseSyllabus(demo.subjects[0]);
  assert.ok(parsed.length >= 10, `Expected >= 10 topics for DSA, got ${parsed.length}`);

  const p1 = parseQuestionPaper(demo.subjects[0].paper1Text, 'Paper 1');
  assert.equal(p1.length, 5, 'Should parse 5 questions from DSA Paper 1');

  const { topics, questions } = analyzeAllSubjects(demo.subjects, demo.profile);
  assert.ok(topics.length > 30, 'Should extract topics across all 4 subjects');
  assert.ok(questions.some((q) => q.sourceType === 'observed_repeat'), 'Should detect observed repeats');
  assert.ok(questions.some((q) => q.sourceType === 'ai_predicted'), 'Should synthesize predicted questions');

  const { schedule, summary } = generateSchedule({ ...demo, topics, questions });
  assert.equal(schedule.length, 90, 'Schedule should cover 90 days');
  for (const day of schedule) {
    assert.equal(day.blocks.length, 4, `Day ${day.dayNumber} must include all 4 subjects`);
  }
  assert.ok(summary.totalHours > 100);
}

function runPdfParserTests() {
  // Plain text
  const txtRes = parseUploadedDocument('syllabus.txt', Buffer.from('Unit 1: Graphs, Trees', 'utf8'));
  assert.equal(txtRes.text, 'Unit 1: Graphs, Trees');
  assert.equal(txtRes.warning, null);

  // Synthetic compressed FlateDecode PDF
  const pdfStreamContent = 'BT (Unit 1: Operating Systems Process Scheduling and Deadlocks) Tj ET';
  const compressed = deflateSync(Buffer.from(pdfStreamContent, 'latin1'));
  const fakePdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  const pdfRes = parseUploadedDocument('os_syllabus.pdf', fakePdf);
  assert.ok(pdfRes.text.includes('Operating Systems Process Scheduling'), `Expected extracted PDF text, got: ${pdfRes.text}`);
  assert.equal(pdfRes.warning, null);
}

function runDatabaseTests() {
  const db = new ExamPulseDB(':memory:');
  const state = db.getFullState();
  assert.equal(state.subjects.length, 4);
  assert.equal(state.schedule.length, 90);

  const firstBlockId = state.schedule[0].blocks[0].id;
  const completed = db.toggleBlock(firstBlockId);
  assert.equal(completed, true);

  db.addStudyLog({ subjectName: 'Operating Systems', topicTitle: 'Banker Algorithm', minutesStudied: 45 });
  const updated = db.getFullState();
  assert.equal(updated.completedBlockIds.length, 1);
  assert.equal(updated.studyLogs.length, 1);
  assert.equal(updated.studyLogs[0].minutesStudied, 45);
}

async function runApiIntegrationTests() {
  const { server } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);

    const stateRes = await fetch(`${baseUrl}/api/state`);
    assert.equal(stateRes.status, 200);
    const state = await stateRes.json();
    assert.equal(state.schedule.length, 90);

    const uniRes = await fetch(`${baseUrl}/api/universities`);
    const uni = await uniRes.json();
    assert.ok(uni.presets.length >= 5);

    const uploadRes = await fetch(`${baseUrl}/api/upload/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'test.txt',
        base64Content: Buffer.from('Unit 1: Linear Algebra, Eigenvalues').toString('base64'),
      }),
    });
    assert.equal(uploadRes.status, 200);
    const uploaded = await uploadRes.json();
    assert.ok(uploaded.text.includes('Eigenvalues'));

    const blockId = state.schedule[0].blocks[0].id;
    const toggleRes = await fetch(`${baseUrl}/api/blocks/${encodeURIComponent(blockId)}/toggle`, { method: 'POST' });
    assert.equal(toggleRes.status, 200);
    const toggled = await toggleRes.json();
    assert.equal(toggled.completed, true);

    const csvRes = await fetch(`${baseUrl}/api/export/csv`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.startsWith('Day,Date,Phase') || csvText.startsWith('"Day"'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  await runUnitTests();
  runPdfParserTests();
  runDatabaseTests();
  await runApiIntegrationTests();
  console.log('All unit, PDF parser, SQLite DB, and HTTP API integration tests passed!');
}

main();
