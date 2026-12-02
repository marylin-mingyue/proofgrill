const explicit = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<![\\$])\$(?!\$)[^$\n]+?\$(?!\$)/g;
const boundaries = '[\\p{Script=Latin}\\w./@-]';
const subscript = '(?:\\{[\\w,]+\\}|[A-Za-z0-9]{1,4})';
const powerSuffix = '\\^(?:\\*|[0-9])';
const indexed = '[A-Za-z][A-Za-z0-9]{0,5}_' + subscript + '(?:' + powerSuffix + ')?';
const power = '[A-Za-z]' + powerSuffix;
const fraction = '\\d+\\s*/\\s*\\d+';
const operand = '(?:' + indexed + '|' + power + '|' + fraction + '|OPT|[A-Za-z]|\\d+)';
const expression = operand + '(?:[ \\t]*[+−-][ \\t]*' + operand + ')*';
const comparison = expression + '[ \\t]*(?:>=|<=|≥|≤(?:_[pP])?|≠|=|∈)[ \\t]*' + expression;
const sum = '∑_(?:\\([\\w∈=,. ]{1,24}\\)|\\{[\\w∈=,. ]{1,24}\\})';
const implicit = new RegExp('(?<!' + boundaries + ')(?:' + [sum, comparison, indexed, power, fraction].join('|') + ')(?!' + boundaries + ')', 'gu');

function plainToTex(formula) {
  return formula
    .replace(/∑_\(([^()]+)\)/g, '∑_{$1}')
    .replace(/∑/g, '\\sum ')
    .replace(/_([A-Za-z0-9]+)/g, '_{$1}')
    .replace(/(\d+)\s*\/\s*(\d+)/g, '\\tfrac{$1}{$2}')
    .replace(/>=|≥/g, '\\ge ')
    .replace(/≤(?=_)/g, '\\le')
    .replace(/<=|≤/g, '\\le ')
    .replace(/≠/g, '\\ne ')
    .replace(/∈/g, '\\in ')
    .replace(/\bOPT(?=_|\b)/g, '\\mathrm{OPT}');
}

export function formatProofNotation(text) {
  const format = plain => plain.replace(implicit, formula => `\\(${plainToTex(formula)}\\)`);
  let result = '';
  let start = 0;
  for (const match of text.matchAll(explicit)) {
    result += format(text.slice(start, match.index)) + match[0];
    start = match.index + match[0].length;
  }
  return result + format(text.slice(start));
}

export function proofNotationParts(text) {
  const parts = [];
  const formatted = formatProofNotation(text);
  let start = 0;
  for (const match of formatted.matchAll(explicit)) {
    if (start < match.index) parts.push({ text: formatted.slice(start, match.index) });
    const delimiterLength = match[0].startsWith('$$') || match[0].startsWith('\\') ? 2 : 1;
    parts.push({ formula: match[0].slice(delimiterLength, -delimiterLength) });
    start = match.index + match[0].length;
  }
  if (start < formatted.length) parts.push({ text: formatted.slice(start) });
  return parts;
}
