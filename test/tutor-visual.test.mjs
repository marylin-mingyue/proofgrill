import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanTutorVisual, prepareVisual } from '../scripts/tutor-visual.mjs';
import { boardworkInstructions } from '../scripts/teacher-instructions.mjs';

const drawing = {
  title: 'Graph traversal', description: 'An edge between A and B.',
  steps: ['line ink 20 50 46 50', 'dot blue 20 50', 'label ink 46 42 B']
};
const initial = cleanTutorVisual(drawing, 'new');
const patch = (previous, ...steps) => cleanTutorVisual({ steps }, 'edit', prepareVisual(previous));

test('successive edits preserve unchanged marks and coordinates', () => {
  const marked = patch(initial, 'replace m3 label amber 46 42 B', 'add circle amber 46 50 5');
  assert.deepEqual(marked.steps.slice(0, 2), initial.steps.slice(0, 2));
  assert.equal(marked.title, initial.title);
  const extended = patch(marked, 'remove m3', 'add label green 50 57 depth 1');
  assert.deepEqual(extended.steps.slice(0, 2), initial.steps.slice(0, 2));
  assert.equal(extended.steps[2].id, 'm4');
  assert.equal(extended.steps[3].id, 'm5');
});

test('old drawings get stable IDs without moving their marks', () => {
  const legacy = { ...initial, steps: initial.steps.map(({ id, ...shape }) => shape) };
  assert.deepEqual(prepareVisual(legacy), prepareVisual(initial));
  assert.equal(patch(legacy, 'replace m3 label amber 46 42 B').steps[2].color, 'amber');
});

test('bad or conflicting edits leave the original drawing available', () => {
  assert.equal(patch(initial, 'replace m7 dot amber 46 50'), null);
  assert.equal(patch(initial, 'remove m2', 'replace m2 dot amber 46 50'), null);
  assert.equal(patch(initial, 'add dot amber 46 50', 'remove m4'), null);
  assert.equal(patch(initial, 'replace m3 label amber 99 42 B'), null);
  assert.equal(patch(initial, ...Array(7).fill('add dot blue 46 50')), null);
  assert.equal(patch(initial, 'remove m1', 'remove m2', 'remove m3'), null);
  assert.deepEqual(prepareVisual(initial).steps, drawing.steps.map((mark, i) => 'm' + (i + 1) + ' ' + mark));
});

test('the teacher skill examples draw a graph, edit its path, and show a threshold jump', () => {
  const [, graphSteps, pathChanges, thresholdSteps] = [...boardworkInstructions.matchAll(/^~~~text\n([\s\S]+?)\n~~~$/gm)]
    .map(([, example]) => example.split('\n'));
  const graph = cleanTutorVisual({ title: 'BFS', description: 'A branching graph.', steps: graphSteps }, 'new');
  assert(graph);
  const highlighted = patch(graph, ...pathChanges);
  assert(highlighted);
  assert.deepEqual(highlighted.steps[1], graph.steps[1]);
  assert.deepEqual(highlighted.steps[0].coords, graph.steps[0].coords);
  assert.equal(highlighted.steps[0].color, 'blue');
  const threshold = cleanTutorVisual({ title: 'Threshold', description: 'A jump at the winning bid.', steps: thresholdSteps }, 'new');
  const lower = threshold.steps.find(mark => mark.kind === 'open');
  const upper = threshold.steps.find(mark => mark.kind === 'dot');
  assert.equal(lower.coords[0], upper.coords[0]);
  assert(upper.coords[1] < lower.coords[1]);
});
