import assert from 'node:assert/strict';
import test from 'node:test';
import { restoreCorrectionRows } from '../app/board-review.js';
import { meetingRecaps } from '../app/meeting-notes.js';
import { inkInRange, inkVerticalRange } from '../app/voice-ink.js';
import { prepareRecap } from '../scripts/meeting-recap.mjs';

test('a saved legacy recap remains readable and new recaps retain their order', () => {
  const first = { review: { score: 4 }, questions: ['How does the reverse direction work?'] };
  const second = { review: { score: 5 }, questions: [] };
  assert.deepEqual(meetingRecaps({ recap: first }), [first]);
  assert.deepEqual(meetingRecaps({ recaps: [first, second], recap: second }), [first, second]);
  assert.deepEqual(meetingRecaps(), []);
});

test('scrolled ink and red circles keep their original paper coordinates', () => {
  const first = { points: [{ x: .1, y: .21 }, { x: .4, y: .22 }] };
  const later = { points: [{ x: .2, y: 1.34 }, { x: .5, y: 1.35 }] };
  assert.deepEqual(inkInRange([first, later], 0, 1), [first]);
  assert.deepEqual(inkInRange([first, later], 1, 2), [later]);
  assert.equal(inkVerticalRange(later).top, 1.34);
  const [row] = restoreCorrectionRows([[1]], [first, later]);
  assert.equal(row.top, 1.34);
  assert.equal(row.bottom, 1.35);
});

test('the meeting reviewer sees the entire proof submission allowed by the board', () => {
  const text = 'The edge meets the complement. '.repeat(14) + 'The threshold is n-k.';
  const recap = prepareRecap({ goal: 'Show the reduction', dialogue: [{ role: 'student', text }] }, false);
  assert(text.length > 280 && text.length <= 500);
  assert.equal(recap.input.dialogue[0].text, text);
});
