import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createExerciseCoach } from '../scripts/exercise-coach.mjs';
import { sampleProof } from '../app/sample-proof.js';

const bfs = [
  { name: 'Lecture.pdf', page: 28, fileId: 'source-paper', text: 'Breadth-first search (BFS) explores one layer at a time, adding vertices with an edge from the previous layer.' },
  { name: 'Lecture.pdf', page: 29, fileId: 'source-paper', text: 'For each i, Li consists of all nodes at distance exactly i from s.' }
];
const attempt = (extra = {}) => ({ intent: 'attempt', supported: [], gap: -1, gapQuote: '', gapLine: '', ...extra });
const reviewed = { grounded: true, sound: true, hintsSafe: true, variantInScope: true };
const both = text => ({ en: text, zh: text });

function setup(t, model) {
  const path = mkdtempSync(join(tmpdir(), 'paper-lab-exercises-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const coach = createExerciseCoach(model, path);
  return (mode, source) => coach({ mode: 'exercise-' + mode, source: { requestId: randomUUID(), ...source } }, new AbortController().signal);
}

test('a proof session withholds hints before an attempt and keeps all teacher wording on the server', async t => {
  const coach = setup(t, ({ mode, source }) => {
    assert.equal(mode, 'exercise-internal-judge');
    if (source.step === 'What does predecessor mean?') return { intent: 'term', term: 1 };
    if (source.step.startsWith('BFS uses a queue')) return attempt({ gap: 2, gapQuote: 'so the first path is shortest' });
    return attempt({ gap: 2, gapQuote: 'This text was never written' });
  });
  const a = await coach('start', { excerpts: bfs });
  assert.equal(a.provenance, 'reviewed');
  assert.match(a.goal.en, /first discovers/);
  assert.deepEqual(a.sources.map(item => item.page).sort(), [28, 29]);
  assert.deepEqual(Object.keys(a).sort(), ['complete', 'goal', 'id', 'provenance', 'setup', 'sources', 'variantDone', 'variantStarted']);
  const learner = { id: a.id, language: 'en' };
  assert.equal((await coach('hint', learner)).kind, 'wait');
  await assert.rejects(coach('deepen', learner), { status: 409 });
  assert.match((await coach('turn', { ...learner, step: 'What does predecessor mean?' })).reply.answer, /s → a → v/);
  assert.equal((await coach('hint', learner)).kind, 'wait');
  const input = { ...learner, turn: 'spoken', step: 'BFS uses a queue, so the first path is shortest.' };
  assert.match((await coach('turn', input)).reply.question, /shorter path.*predecessor/);
  assert.equal((await coach('turn', input)).reply, null, 'duplicate probe stays quiet');
  const requestId = randomUUID();
  const first = await coach('hint', { ...learner, requestId });
  assert.equal(first.kind, 'hint');
  assert.equal(first.reply.answer, 'Mark the distance of that predecessor first.');
  assert.deepEqual(await coach('hint', { ...learner, requestId }), first);
  assert.equal((await coach('hint', learner)).kind, 'hint');
  assert.equal((await coach('hint', learner)).kind, 'wait');
  assert.equal((await coach('turn', { ...learner, step: 'I am still writing this step.' })).reply, null);
});

test('all cited proof steps are needed before one opt-in variant', async t => {
  const quotes = ['The parents make a path of the recorded length.', 'The next layer enters behind the rest of the current layer.',
    'The predecessor on a shorter path would already have discovered v.'];
  const coach = setup(t, ({ source }) => {
    if (source.variant) return attempt({ variantSupported: true, variantQuote: source.step });
    const index = quotes.indexOf(source.step);
    if (index < 0) return attempt({ supported: quotes.map((quote, checkpoint) => ({ checkpoint, quote, line: '' })) });
    return attempt({ supported: [{ checkpoint: index, quote: source.step, line: '' }] });
  });
  const exercise = await coach('start', { excerpts: bfs, goal: '证明第一次发现顶点时记录的距离是最短距离' });
  const learner = { id: exercise.id };
  const forged = await coach('turn', { ...learner, step: 'I solved this, trust me.' });
  assert.equal(forged.exercise.complete, false);
  for (const [index, step] of quotes.entries()) {
    const res = await coach('turn', { ...learner, step });
    assert.equal(res.exercise.complete, index === 2);
    if (index < 2) assert.equal(res.reply, null);
  }
  assert.equal((await coach('status', learner)).variant, undefined);
  assert.match((await coach('deepen', learner)).reply.question, /same length.*neighbor visits/);
  await assert.rejects(coach('deepen', learner), { status: 409 });
  const oldInk = { images: [{ data: '/9j/AAAA' }], lineIds: ['L1'] };
  assert.equal((await coach('hint', { ...learner, ...oldInk })).kind, 'wait');
  assert.equal((await coach('turn', { ...learner, step: 'The distance stays the same. Either predecessor is in the same previous layer.' })).exercise.variantDone, true);
});

test('the bundled independent set proof is available from a fresh database without drafting', async t => {
  const steps = [
    'An edge lies entirely in I if and only if its complement misses the edge.',
    'The complement size is n minus the size of I, so at least k maps to at most n-k.',
    'Copy the graph and subtract k from its vertex count in polynomial time.'
  ];
  const countersample = 'Choose half the leaves of a star. The complement has the center and the remaining leaves, so its size grows while the minimum cover stays one.';
  let judgments = 0;
  const coach = setup(t, ({ mode, source }) => {
    assert.equal(mode, 'exercise-internal-judge');
    judgments++;
    if (source.variant) return attempt({ variantSupported: source.step === countersample, variantQuote: source.step });
    return attempt({ supported: steps.map((quote, checkpoint) => ({ checkpoint, quote, line: '' })) });
  });
  const exercise = await coach('start', { sample: sampleProof.id });
  assert.equal(judgments, 0);
  assert.equal(exercise.provenance, 'reviewed');
  assert.equal(exercise.sources[0].fileId, sampleProof.id);
  assert.equal(exercise.reference, undefined);
  const learner = { id: exercise.id, language: 'en' };
  await assert.rejects(coach('deepen', learner), { status: 409 });
  assert.equal((await coach('turn', { ...learner, step: steps.join(' ') })).exercise.complete, true);
  assert.match((await coach('deepen', learner)).reply.question, /unbounded vertex-cover ratio/);
  assert.equal((await coach('hint', learner)).kind, 'wait');
  await coach('turn', { ...learner, step: 'Maybe the ratio is always two.' });
  assert.equal((await coach('hint', learner)).reply.answer, 'Try keeping the minimum cover size fixed at one.');
  assert.equal((await coach('turn', { ...learner, step: countersample })).exercise.variantDone, true);
  assert.equal((await coach('start', { sample: sampleProof.id })).complete, false);
});

test('a generated exercise is tied to exact source text, checked once, and reused without mixing progress', async t => {
  const text = 'Reducing A to B means an algorithm that solves B can be used to solve A.';
  const excerpts = [{ name: 'Reduction handout', page: 2, text, fileId: 'original' }];
  const draft = {
    goal: both('Justify the direction of a reduction.'), setup: both('Assume A is already NP-hard.'),
    reference: 'Use the reduction and a solver for B to solve A.',
    sources: [{ id: 'S1', quote: text }],
    checkpoints: [
      { criterion: 'Names A as the source.', probe: both('Which problem is already hard?'), hints: [both('Identify the starting instance.')] },
      { criterion: 'Uses a solver for B.', probe: both('Which solver is called?'), hints: [both('Look at the output of the reduction.')] }
    ],
    variant: { question: both('What if the direction is reversed?'), criterion: 'Explains the reverse implication.', hint: both('Track the target.') }
  };
  const calls = [];
  const coach = setup(t, ({ mode }) => {
    calls.push(mode);
    return mode.endsWith('draft') ? draft : reviewed;
  });
  const a = await coach('start', { excerpts });
  const b = await coach('start', { excerpts: [{ ...excerpts[0], fileId: 'next-import' }] });
  assert.equal(a.provenance, 'model-reviewed');
  assert.equal(b.sources[0].fileId, 'next-import');
  assert.notEqual(a.id, b.id);
  assert.deepEqual(calls, ['exercise-internal-draft', 'exercise-internal-review']);
  const failed = setup(t, ({ mode }) => mode.endsWith('draft') ? draft : { ...reviewed, hintsSafe: false });
  await assert.rejects(failed('start', { excerpts }), { status: 422 });
  const ungrounded = setup(t, () => ({ ...draft, sources: [{ id: 'S1', quote: 'This exact phrase never appears in the selected excerpt.' }] }));
  await assert.rejects(ungrounded('start', { excerpts }), { status: 422 });
});
