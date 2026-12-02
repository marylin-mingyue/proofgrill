import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanDefense, prepareDefense } from '../scripts/defense-model.mjs';

const context = { field: 'Graph algorithms', language: 'en', committee: 0,
  action: 'answer', question: 'What is the key invariant?', answer: 'Vertices are processed in layers.',
  references: [{ id: 's2', label: 'Slide 2', text: 'Vertices are processed in layers.' }] };

test('the committee can follow up once before advancing and can finish only at the last role', () => {
  const followup = { action: 'followup', question: 'Why do later layers stay behind earlier ones?', sourceId: 's2' };
  const complete = { action: 'complete', question: '', sourceId: '' };
  assert.deepEqual(cleanDefense('defense', followup, prepareDefense('defense', context).input), followup);
  assert.throws(() => cleanDefense('defense', followup, prepareDefense('defense', { ...context, followup: true }).input));
  assert.throws(() => cleanDefense('defense', complete, prepareDefense('defense', context).input));
  assert.deepEqual(cleanDefense('defense', complete, prepareDefense('defense', { ...context, committee: 2 }).input), complete);
});

test('defense questions can only link to supplied evidence', () => {
  const input = prepareDefense('defense', { ...context, action: 'ask' }).input;
  assert.equal(cleanDefense('defense', { action: 'question', question: 'Which assumption matters?', sourceId: 's9' }, input).sourceId, '');
  assert.equal(prepareDefense('defense', { ...context, committee: 'constructor' }), null);
});

test('questions stay in English when the candidate uses Chinese', () => {
  const request = prepareDefense('defense', { ...context, language: 'zh', answer: '我们按层处理顶点。' });
  assert.equal(request.input.language, 'English');
  assert.throws(() => cleanDefense('defense', {
    action: 'followup', question: '这个假设在哪里用到？', sourceId: 's2'
  }, request.input));
  assert.equal(prepareDefense('defense-review', { ...context, language: 'zh' }).input.language, 'Simplified Chinese');
});
