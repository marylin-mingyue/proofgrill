import assert from 'node:assert/strict';
import test from 'node:test';
import { formatProofNotation, proofNotationParts } from '../app/proof-notation.js';

test('renders legacy proof notation without splitting a comparison', () => {
  const parts = proofNotationParts('取 x_v ≥ 1/2。边约束 x_u+x_v>=1，目标含 ∑_(v∈V) 与 OPT_LP≤OPT。');
  assert.deepEqual(parts.filter(part => part.formula).map(part => part.formula), [
    'x_{v} \\ge  \\tfrac{1}{2}', 'x_{u}+x_{v}\\ge 1', '\\sum _{v\\in V}', '\\mathrm{OPT}_{LP}\\le \\mathrm{OPT}'
  ]);
});

test('keeps explicit LaTeX, URLs, file names and topic names intact', () => {
  const mixed = String.raw`Reduce 3-SAT using \(x_v^2\) and $$\sum_{v\in V} x_v$$. Open notes_v2.pdf or https://example.org/1/2.`;
  assert.equal(formatProofNotation(mixed), mixed);
});
