import { formatProofNotation } from './proof-notation.js';
import renderMathInElement from '/vendor/katex/contrib/auto-render.mjs';

export function setProofMath(element, text) {
  text ??= '';
  if (element.dataset.proofText === text) return;
  element.dataset.proofText = text;
  element.textContent = formatProofNotation(text);
  renderAnswerMath(element);
}

const delimiters = [
  { left: '$$', right: '$$', display: true },
  { left: '\\[', right: '\\]', display: true },
  { left: '\\(', right: '\\)', display: false },
  { left: '$', right: '$', display: false }
];

export function renderAnswerMath(element) {
  renderMathInElement(element, {
    delimiters,
    output: 'mathml',
    trust: false,
    strict: 'ignore',
    maxExpand: 1000,
    maxSize: 8,
    preProcess: formula => formula.replace(/\\_(?=\{)/g, '_'),
    // Preserve the original text when a generated expression is incomplete.
    errorCallback() {}
  });
}
