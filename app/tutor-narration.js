const spokenOperators = {
  '=': 'equals', '≤': 'is at most', '≥': 'is at least', '≠': 'does not equal',
  '≈': 'is approximately', '×': 'times', '−': 'minus',
  '∈': 'is in', '∉': 'is not in', '∪': 'union', '∩': 'intersection',
  '⊆': 'is a subset of', '⊂': 'is a proper subset of'
};
const texOperators = {
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', times: '×',
  in: '∈', notin: '∉', cup: '∪', cap: '∩', subseteq: '⊆', subset: '⊂'
};
const asciiComparisons = { '<=': '≤', '>=': '≥', '!=': '≠' };

export function spokenTutorText(text) {
  return text
    .replace(/\[\[[\s\S]*?\]\]|\[\[|\]\]/g, ' ')
    .replace(/\\\(([^\n]*?)\\\)|\\\[([^\n]*?)\\\]/g, '$1$2')
    .replace(/\$(?=\s*[A-Za-z\\])([^$\n]+)\$/g, '$1')
    .replace(/\*\*|`/g, '')
    .replace(/\\([A-Za-z]+)/g, (command, name) => Object.hasOwn(texOperators, name) ? texOperators[name] : command)
    .replace(/<=|>=|!=/g, operator => asciiComparisons[operator])
    .replace(/\b(is|are|was|were)\s*([≤≥≈∈∉⊆⊂])/g,
      (_, verb, operator) => verb + ' ' + spokenOperators[operator].slice(3) + ' ')
    .replace(/[=≤≥≠≈×−∈∉∪∩⊆⊂]/g, operator => ' ' + spokenOperators[operator] + ' ')
    .replace(/\b([A-Za-z])_(?:\{([A-Za-z0-9]+)\}|([A-Za-z0-9])\b)/g,
      (_, variable, group, index) => variable + ' sub ' + (group || index))
    .replace(/\b([A-Za-z])(?:\^2\b|²)/g, '$1 squared')
    .replace(/\b([A-Za-z])(?:\^3\b|³)/g, '$1 cubed')
    .replace(/\b(NP|DSIC|BFS|DFS|MST|TCS)\b([-‑–]?)/g,
      (_, acronym, hyphen) => acronym.split('').join(' ') + (hyphen ? ' ' : ''))
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
