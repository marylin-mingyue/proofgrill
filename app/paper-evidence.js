function headingScore(text) {
  let score = 0;
  if (/\b(?:abstract|model|preliminaries|problem statement|setting)\b|摘要|问题设定/i.test(text)) score += 5;
  if (/\b(?:main result|main theorem|our (?:first |second )?(?:main |new )?result)\b|主要结果|主定理/i.test(text)) score += 9;
  if (/\b(?:theorem|lemma|proposition|claim|corollary)\s+[\dA-Z]|定理\s*[\d一二三]|引理\s*[\d一二三]/i.test(text)) score += 8;
  if (/\b(?:proof of|by (?:theorem|lemma|proposition)|combining|follows from|implies)\b|证明|结合引理/i.test(text)) score += 6;
  return score;
}

function pageLines(items, viewport) {
  const lines = [];
  let current;
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    if (!current || Math.abs(current.y - y) > Math.max(3, item.height * .55)) {
      current = { y, text: '' };
      lines.push(current);
    }
    current.text += (current.text ? ' ' : '') + item.str.trim();
    if (item.hasEOL) current = null;
  }
  return lines.map(line => ({ y: Math.min(1, Math.max(0, line.y / viewport.height)), text: line.text }));
}

export async function proofEvidence(document, signal) {
  const excerpts = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    signal.throwIfAborted();
    const page = await document.getPage(pageNumber);
    const { items } = await page.getTextContent();
    const lines = pageLines(items, page.getViewport({ scale: 1 }));
    for (let index = 0; index < lines.length; index += 3) {
      const window = lines.slice(index, index + 4);
      const text = window.map(line => line.text).join(' ').slice(0, 690).trim();
      if (text.length < 36) continue;
      const score = Math.max(...window.map(line => headingScore(line.text))) + (pageNumber <= 3 ? 4 : 0);
      if (score || index === 0) excerpts.push({ page: pageNumber, y: window[0].y, text, score });
    }
  }
  signal.throwIfAborted();
  const counts = new Map();
  const picked = [];
  for (const excerpt of excerpts.sort((a, b) => b.score - a.score || a.page - b.page || a.y - b.y)) {
    if (picked.length >= 42) break;
    const count = counts.get(excerpt.page) ?? 0;
    if (count >= (excerpt.page <= 3 ? 9 : 4)) continue;
    counts.set(excerpt.page, count + 1);
    picked.push(excerpt);
  }
  return picked.sort((a, b) => a.page - b.page || a.y - b.y).map(({ page, y, text }, index) => ({
    id: 'E' + (index + 1), page, y: Math.round(y * 1000) / 1000, text
  }));
}
