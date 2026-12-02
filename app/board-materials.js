import { extractPdfText } from './pdf-reader.js';

export const boardMaterialLimit = 8;
const fileLimit = 20 * 1024 * 1024;
const pageLimit = 200;
const passageSize = 840;
const overlap = 110;
const stopWords = new Set('about again am an and another answer are as at be been board but by can could did do does doing down each every example explain for from give had handout has have help here hint how if in into is it its just know like mean more my next no not notes now of on only or other our out page please question say show so some step stuck than that the their them then there these they this those through to too type up us using want was we well were what when where which while who why will with would you your'.split(' '));
const passageIndexes = new WeakMap();
const equivalents = [
  ['单调', 'monotone monotonicity nondecreasing'], ['支付|付款', 'payment payments'],
  ['估值|真实价值', 'value valuation valuations'], ['分配', 'allocation allocate'],
  ['诚实|真实性|真实报价', 'truthful truthfulness incentive dsic'], ['拍卖|竞价', 'auction auctions bid bids'],
  ['上下界|上界|下界', 'bound bounds upper lower'], ['归约', 'reduction reduce reduces'],
  ['割|最大流', 'cut flow capacity'], ['反例', 'counterexample'], ['不等式', 'inequality inequalities'],
  ['积分', 'integral integration'], ['概率', 'probability'], ['递推|递归', 'recursion recurrence'],
  ['匹配', 'matching'], ['定理|引理', 'theorem lemma'], ['证明', 'proof']
].map(([chinese, english]) => ({ chinese: new RegExp(chinese), english }));

function keywords(text) {
  const normalized = text.normalize('NFKC').toLowerCase();
  const words = new Set(normalized.match(/[a-z][a-z0-9]{1,}/g)?.filter(word => !stopWords.has(word)) ?? []);
  for (const run of normalized.match(/\p{Script=Han}{2,}/gu) ?? []) {
    for (let index = 0; index < run.length - 1; index++) words.add(run.slice(index, index + 2));
  }
  for (const term of equivalents) {
    if (term.chinese.test(normalized)) for (const word of term.english.split(' ')) words.add(word);
  }
  return words;
}

function passagesFor(page, content) {
  const text = content.replace(/[\t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const passages = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + passageSize, text.length);
    if (end < text.length) {
      const breakAt = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf('。', end), text.lastIndexOf(' ', end));
      if (breakAt > start + passageSize * .7) end = breakAt + 1;
    }
    passages.push({ page, text: text.slice(start, end).trim() });
    if (end === text.length) break;
    start = end - overlap;
    const nextSpace = text.indexOf(' ', start);
    if (nextSpace >= start && nextSpace < start + 28) start = nextSpace + 1;
  }
  return passages;
}

export async function readBoardMaterial(file, { pageNumbers, signal, id = crypto.randomUUID() } = {}) {
  const extension = file.name.split('.').at(-1).toLowerCase();
  const kind = extension === 'pdf' ? 'pdf' : ['txt', 'md', 'markdown'].includes(extension) ? 'text' : '';
  if (!kind) throw new Error('支持 PDF、TXT 和 Markdown。');
  if (file.size > fileLimit) throw new Error('单份资料最多 20 MB。');
  const { pages, pageCount } = kind === 'pdf' ? await extractPdfText(file, pageLimit, pageNumbers, signal) :
    { pages: [{ page: null, text: await file.text() }], pageCount: null };
  if (pageCount > pageLimit) throw new Error('PDF 最多支持 ' + pageLimit + ' 页。');
  if (pages.reduce((length, page) => length + page.text.length, 0) > 700000) {
    throw new Error('资料文字太长，请拆成几份。');
  }
  const passages = pages.flatMap(({ page, text }) => passagesFor(page, text));
  if (!passages.length && !(kind === 'pdf' && pageNumbers?.length === 0)) {
    throw new Error(kind === 'pdf' ? '没有可提取的文字。扫描件请先做 OCR。' : '文件没有文字。');
  }
  return { id, name: file.name, kind, pageCount, file, passages };
}

export async function readSourcePaper(file, from, to) {
  const length = to - from + 1;
  const count = Math.min(length, 8);
  const numbers = Array.from({ length: count }, (_, index) =>
    from + Math.round(index * (length - 1) / Math.max(1, count - 1)));
  const { pages, pageCount } = await extractPdfText(file, pageLimit, numbers);
  const passages = pages.flatMap(({ page, text }) => passagesFor(page, text.slice(0, 12000)));
  if (!passages.length) return null;
  return { id: 'source-paper', name: file.name, kind: 'pdf', pageCount, from, to, file, passages };
}

function indexPassages(files) {
  let rows = passageIndexes.get(files);
  if (!rows) {
    rows = files.flatMap(file => {
      const title = keywords(file.name);
      return file.passages.map(passage => ({ file, passage, words: keywords(passage.text), title }));
    });
    passageIndexes.set(files, rows);
  }
  return rows;
}

export function relevantBoardPassages(files, { step, goal, earlier = [], hint = false }) {
  if (!files.length) return [];
  const query = keywords(step);
  const context = keywords(earlier.slice(-2).join(' '));
  const goalWords = keywords(goal);
  const requestedPage = step.match(/\b(?:page\s*|p\.\s*)(\d+)|第\s*(\d+)\s*页/i);
  const page = Number(requestedPage?.[1] ?? requestedPage?.[2]);
  const explicitlyUsingMaterials = /notes|handout|lecture|upload|attached|资料|讲义|文件|第\s*\d+\s*页/i.test(step);
  const lookingForHint = hint || /\b(?:stuck|lost|hint)\b|卡住|没思路|提示/i.test(step);
  const rows = indexPassages(files);
  const weights = new Map();
  for (const [words, weight] of [[goalWords, 1], [context, lookingForHint ? 3 : 1], [query, 5]]) {
    for (const token of words) weights.set(token, (weights.get(token) ?? 0) + weight);
  }
  for (const [word, weight] of weights) {
    const frequency = rows.reduce((total, row) => total + Number(row.words.has(word)), 0);
    weights.set(word, weight * Math.log1p((rows.length + 1) / (frequency + 1)));
  }
  const ranked = rows.map(row => {
    let score = row.passage.page === page ? 16 : 0;
    let direct = Boolean(score);
    for (const [token, weight] of weights) {
      if (row.words.has(token) || row.title.has(token)) {
        score += weight;
        direct ||= query.has(token);
      }
    }
    return { ...row, score, direct };
  }).filter(row => row.direct || (lookingForHint || explicitlyUsingMaterials) && row.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!ranked.length && (lookingForHint || explicitlyUsingMaterials) && rows.length === 1) ranked.push(rows[0]);

  const picked = [];
  for (const { file, passage } of ranked) {
    if (picked.length === 3) break;
    if (picked.some(item => item.fileId === file.id && item.page === passage.page &&
      item.text.slice(-60) && passage.text.includes(item.text.slice(-60)))) continue;
    picked.push({ id: 'R' + (picked.length + 1), fileId: file.id, name: file.name, ...passage });
  }
  return picked;
}

export function exerciseExcerpts(material, goal, from, to) {
  if (!material) return [];
  const inRange = material.passages.filter(({ page }) => page === null || page >= from && page <= to);
  const ranked = goal ? relevantBoardPassages([{ ...material, passages: inRange }], { step: goal, goal }) : [];
  const remaining = inRange.filter(passage => !ranked.some(item => item.page === passage.page && item.text === passage.text));
  const count = Math.min(remaining.length, 12 - ranked.length);
  const spread = Array.from({ length: count }, (_, index) =>
    remaining[Math.round(index * (remaining.length - 1) / Math.max(1, count - 1))]);
  return [...ranked, ...spread].map(({ page, text }) => ({ page, text: text.slice(0, 750), name: material.name, fileId: material.id }));
}
