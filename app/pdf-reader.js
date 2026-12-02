import { pageLabel } from './i18n.js';
const library = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.296/';
let libraryPromise;

async function getLibrary() {
  libraryPromise ??= import(library + 'build/pdf.mjs').then(pdf => {
    pdf.GlobalWorkerOptions.workerSrc = '/pdf-worker.js';
    return pdf;
  }).catch(error => {
    libraryPromise = undefined;
    throw error;
  });
  return libraryPromise;
}

function loadPdf(pdf, input) {
  return pdf.getDocument({
    ...input,
    cMapUrl: library + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: library + 'standard_fonts/',
    wasmUrl: library + 'wasm/',
    isEvalSupported: false
  });
}

export async function pageText(page) {
  const { items } = await page.getTextContent();
  return items.filter(item => typeof item.str === 'string')
    .map(item => item.str + (item.hasEOL ? '\n' : ' ')).join('').trim();
}

async function renderPageImage(page, area = { x: 0, y: 0, width: 1, height: 1 }, mark) {
  const original = page.getViewport({ scale: 1 });
  const scale = 1350 / Math.max(original.width * area.width, original.height * area.height);
  const viewport = page.getViewport({ scale });
  const canvas = window.document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width * area.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height * area.height));
  try {
    const transform = [1, 0, 0, 1, -viewport.width * area.x, -viewport.height * area.y];
    await page.render({ canvas, viewport, transform }).promise;
    if (mark) {
      const overlay = canvas.getContext('2d');
      const x = (mark.x - area.x) * viewport.width;
      const y = (mark.y - area.y) * viewport.height;
      const width = mark.width * viewport.width;
      const height = mark.height * viewport.height;
      overlay.strokeStyle = '#286648d4';
      overlay.lineWidth = 3;
      if (mark.height <= .023) {
        overlay.beginPath();
        overlay.moveTo(x, y + height / 2);
        overlay.lineTo(x + width, y + height / 2);
        overlay.stroke();
      } else {
        overlay.strokeRect(x, y, width, height);
      }
    }
    for (const quality of [.82, .66, .5]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (data && data.length <= 290000) return data;
    }
    return '';
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function paperFrontMatter(document) {
  const header = await document.getMetadata().catch(() => ({}));
  const { info, metadata } = header;
  function paperField(value, ignored) {
    const field = Array.isArray(value) ? value.filter(item => typeof item === 'string').join(', ') : value;
    return typeof field === 'string' && !ignored.test(field.trim()) ? field.trim().slice(0, 700) : '';
  }
  const embedded = {
    title: paperField(metadata?.get('dc:title') || info?.Title, /^(untitled|document|microsoft word.*|word|\.pdf)$/i),
    author: paperField(metadata?.get('dc:creator') || info?.Author, /^(anonymous|unknown|admin|user|microsoft.*|adobe.*|reportlab.*)$/i),
    publication: paperField(metadata?.get('prism:publicationname'), /^$/),
    date: paperField(metadata?.get('prism:publicationdate'), /^$/)
  };
  const count = document.numPages;
  const pageNumbers = [...new Set([1, 2, 3, Math.ceil(count * .35), Math.ceil(count * .65), count])]
    .filter(number => number <= count).sort((a, b) => a - b);
  const pages = [];
  for (const number of pageNumbers) {
    const page = await document.getPage(number);
    pages.push((await pageText(page).catch(() => '')).slice(0, number === 1 ? 5800 : 2250));
  }

  const amount = pages.map(text => (text.match(/\p{L}/gu) ?? []).length);
  const sparse = amount.filter(length => length < 145).length;
  const images = [];
  if (amount.reduce((sum, length) => sum + length, 0) < 360 || sparse >= Math.ceil(pages.length * .7)) {
    const middle = pageNumbers[Math.floor(pageNumbers.length / 2)];
    for (const number of new Set([1, middle, pageNumbers.at(-1)])) {
      const page = await document.getPage(number);
      const data = await renderPageImage(page).catch(() => '');
      if (data) images.push({ page: number, data });
    }
  }
  return { metadata: embedded, pages, pageNumbers, pageCount: count, images };
}

export async function readPaperFrontMatter(file) {
  const pdf = await getLibrary();
  const task = loadPdf(pdf, { data: new Uint8Array(await file.arrayBuffer()) });
  try { return await paperFrontMatter(await task.promise); }
  finally { await task.destroy().catch(() => {}); }
}

export async function extractPdfText(file, pageLimit, pageNumbers, signal) {
  const pdf = await getLibrary();
  const task = loadPdf(pdf, { data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const document = await task.promise;
    signal?.throwIfAborted();
    if (!pageNumbers && document.numPages > pageLimit) throw new Error('PDF 最多支持 ' + pageLimit + ' 页。');
    const numbers = pageNumbers?.filter(number => number >= 1 && number <= document.numPages) ??
      Array.from({ length: document.numPages }, (_, index) => index + 1);
    const pages = [];
    for (const number of numbers) {
      signal?.throwIfAborted();
      const page = await document.getPage(number);
      pages.push({ page: number, text: await pageText(page) });
      page.cleanup();
    }
    return { pages, pageCount: document.numPages };
  } finally {
    await task.destroy().catch(() => {});
  }
}

export class PDFReader {
  constructor(zone, element) {
    this.zone = zone;
    this.element = element;
    this.documentId = 0;
    this.renderId = 0;
  }

  close() {
    this.documentId++;
    this.stopRendering();
    this.loadTask?.destroy().catch(() => {});
    this.loadTask = null;
    this.document = null;
    this.identity = null;
    this.rendered = null;
    this.element.hidden = true;
    this.element.replaceChildren();
  }

  async open(source) {
    this.close();
    const id = this.documentId;

    try {
      const pdf = await getLibrary();
      const local = typeof source !== 'string';
      const input = local ? { data: new Uint8Array(await source.arrayBuffer()) } : { url: source };
      const hash = local && globalThis.crypto?.subtle
        ? await crypto.subtle.digest('SHA-256', input.data).catch(() => null)
        : null;
      if (id !== this.documentId) return null;
      this.pdf = pdf;
      this.loadTask = loadPdf(pdf, input);
      const document = await this.loadTask.promise;
      if (id !== this.documentId) return null;
      this.document = document;
      const fingerprint = document.fingerprints.filter(Boolean).join('.');
      const hashKey = hash && [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
      this.identity = local ? 'file:' + (hashKey || source.size + ':' + fingerprint) : source + ':' + fingerprint;
      return document;
    } catch (error) {
      if (id === this.documentId) throw error;
      return null;
    }
  }

  stopRendering() {
    this.renderId += 1;
    this.canvasTask?.cancel();
    this.textTask?.cancel();
    this.canvasTask = null;
    this.textTask = null;
  }

  async render(number, zoom) {
    if (!this.document) return null;
    this.stopRendering();
    const id = this.renderId;
    const document = this.document;
    try {
      const page = await document.getPage(number);
      if (id !== this.renderId) return null;
      const padding = getComputedStyle(this.zone);
      const available = this.zone.clientWidth - parseFloat(padding.paddingInlineStart) - parseFloat(padding.paddingInlineEnd);
      const fit = Math.min(available, 754) / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale: fit * zoom });
      const ratio = Math.min(devicePixelRatio || 1, 2, 4096 / Math.max(viewport.width, viewport.height));
      const canvas = window.document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
      canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
      canvas.style.width = viewport.width + 'px';
      canvas.style.height = viewport.height + 'px';
      const scale = [canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0];
      const text = window.document.createElement('div');
      text.className = 'textLayer';
      text.style.setProperty('--total-scale-factor', viewport.scale);
      const marks = window.document.createElement('div');
      marks.className = 'pdf-marks';
      marks.setAttribute('aria-hidden', 'true');
      const questionRail = window.document.createElement('div');
      questionRail.className = 'pdf-question-rail';
      const explanationRail = window.document.createElement('div');
      explanationRail.className = 'pdf-explanation-rail';
      this.canvasTask = page.render({ canvas, viewport, transform: scale });
      this.textTask = new this.pdf.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport });
      const [canvasResult, textResult] = await Promise.allSettled([this.canvasTask.promise, this.textTask.render()]);
      if (canvasResult.status === 'rejected') throw canvasResult.reason;
      if (id !== this.renderId) return null;
      this.canvasTask = null;
      this.textTask = null;
      this.element.style.width = viewport.width + 'px';
      this.element.style.height = viewport.height + 'px';
      this.element.setAttribute('aria-label', 'PDF · ' + pageLabel(number));
      if (textResult.status === 'rejected') text.replaceChildren();
      this.element.replaceChildren(canvas, text, marks, questionRail, explanationRail);
      this.element.hidden = false;
      this.rendered = { page: number, text, marks, questionRail, explanationRail, selectable: Boolean(text.textContent.trim()) };
      return this.rendered;
    } catch (error) {
      if (id === this.renderId) throw error;
      return null;
    }
  }

  keepHorizontalSelection(start, end) {
    if (!this.rendered || Math.abs(start.x - end.x) < 8 || Math.abs(start.y - end.y) > 6) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    const y = (start.y + end.y) / 2;
    const existing = [...selection.getRangeAt(0).getClientRects()].filter(rect => rect.width > 0);
    if (existing.length && existing.every(rect => rect.top <= y + 6 && rect.bottom >= y - 6)) return;

    const min = Math.min(start.x, end.x);
    const max = Math.max(start.x, end.x);
    const spans = [...this.rendered.text.querySelectorAll('span')].filter(span => {
      if (span.firstChild?.nodeType !== Node.TEXT_NODE || !span.textContent.trim()) return false;
      const rect = span.getBoundingClientRect();
      return rect.top <= y && rect.bottom >= y && rect.left <= max && rect.right >= min;
    });
    if (!spans.length) return;
    const range = document.createRange();
    range.setStart(spans[0].firstChild, 0);
    const last = spans.at(-1).firstChild;
    range.setEnd(last, last.length);
    if (!range.toString().trim()) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  selection() {
    if (!this.rendered || this.element.hidden) return null;
    const { text, page } = this.rendered;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
    const range = selection.getRangeAt(0);
    if (!text.contains(range.startContainer) || !text.contains(range.endContainer)) return null;
    const quote = selection.toString().trim();
    if (!quote) return null;

    const visibleRects = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
    if (!visibleRects.length) return null;
    const spans = [...text.querySelectorAll('span')].filter(span => span.childNodes[0]?.nodeType === Node.TEXT_NODE);
    const start = spans.findIndex(span => range.intersectsNode(span));
    const end = spans.findLastIndex(span => range.intersectsNode(span));
    const neighboring = spans.slice(Math.max(0, start - 5), end + 6);
    const context = neighboring.map(span => span.textContent).join(' ').slice(0, 800);
    return { quote, page, context, rectangles: this.normalizeRects(visibleRects.slice(0, 80)), anchor: visibleRects[0] };
  }

  normalizeRects(rectangles) {
    const page = this.element.getBoundingClientRect();
    return rectangles.map(rect => ({
      x: (rect.left - page.left) / page.width,
      y: (rect.top - page.top) / page.height,
      width: rect.width / page.width,
      height: rect.height / page.height
    }));
  }

  sourceForInk(box) {
    if (!this.rendered?.selectable) return null;
    const pageBox = this.element.getBoundingClientRect();
    const left = pageBox.left + box.left * pageBox.width;
    const right = pageBox.left + box.right * pageBox.width;
    const top = pageBox.top + box.top * pageBox.height;
    const bottom = pageBox.top + box.bottom * pageBox.height;
    if (right - left < 14) return null;

    const spans = [...this.rendered.text.querySelectorAll('span')].filter(span =>
      span.firstChild?.nodeType === Node.TEXT_NODE && span.textContent.trim());
    const underline = bottom - top <= 12;
    const candidates = spans.flatMap((span, index) => {
      const rect = span.getBoundingClientRect();
      const horizontal = Math.min(rect.right, right) - Math.max(rect.left, left);
      if (horizontal < Math.min(5, rect.width / 2) || rect.height <= 0) return [];
      if (underline) {
        const distance = Math.abs((top + bottom) / 2 - rect.bottom);
        return distance <= Math.max(10, rect.height * .7) ? [{ rect, index, distance }] : [];
      }
      const vertical = Math.min(rect.bottom, bottom) - Math.max(rect.top, top);
      return vertical >= rect.height * .4 ? [{ rect, index }] : [];
    });
    if (!candidates.length) return null;

    const baseline = underline ? candidates.toSorted((a, b) => a.distance - b.distance)[0].rect.bottom : null;
    const matches = underline ? candidates.filter(({ rect }) => Math.abs(rect.bottom - baseline) <= 4) : candidates;
    const first = matches[0].index;
    const last = matches.at(-1).index;
    const textFor = items => items.map(span => span.textContent.trim()).join(' ').replace(/\s+/g, ' ');
    const quote = textFor(matches.map(({ index }) => spans[index]));
    const shortened = quote.length > 520 ? quote.slice(0, 520).replace(/\s+\S*$/, '') || quote.slice(0, 520) : quote;
    return {
      quote: shortened, context: textFor(spans.slice(Math.max(0, first - 5), last + 6)).slice(0, 1150),
      page: this.rendered.page, rectangles: this.normalizeRects(matches.slice(0, 75).map(({ rect }) => rect)),
      origin: 'ink'
    };
  }

  visualSourceForInk(box) {
    const page = this.rendered?.page;
    if (!page) return null;
    const strokeWidth = box.right - box.left;
    const strokeHeight = box.bottom - box.top;
    const underline = strokeWidth >= .07 && strokeHeight <= .023;
    const width = Math.min(1, Math.max(underline ? .86 : .34, strokeWidth + .17));
    const height = Math.min(1, Math.max(underline ? .26 : .19, strokeHeight + .14));
    const x = Math.max(0, Math.min(1 - width, (box.left + box.right - width) / 2));
    const y = Math.max(0, Math.min(1 - height, (box.top + box.bottom - height) / 2 - .028));
    const imageArea = { x, y, width, height };
    return {
      page, quote: '', context: '', origin: 'ink', imageArea,
      rectangles: [{ x: box.left, y: box.top, width: Math.max(.008, box.right - box.left), height: Math.max(.006, box.bottom - box.top) }]
    };
  }

  async imageForSource(source) {
    const page = await this.document?.getPage(source.page);
    return page && source.imageArea ? renderPageImage(page, source.imageArea, source.rectangles[0]) : '';
  }

  findQuote(source) {
    if (this.rendered?.page !== source.page) return null;
    let full = '';
    const spans = [];
    for (const span of this.rendered.text.querySelectorAll('span')) {
      const node = span.firstChild;
      if (node?.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
      if (full) full += ' ';
      const start = full.length;
      full += node.textContent;
      spans.push({ node, start, end: full.length });
    }
    const pattern = new RegExp(source.pattern.source, source.pattern.flags.replace('g', '') + 'g');
    const pageRect = this.element.getBoundingClientRect();
    const matches = [...full.matchAll(pattern)].map(match => {
      const end = match.index + match[0].length;
      const first = spans.find(span => span.end > match.index);
      const last = spans.findLast(span => span.start < end);
      const range = document.createRange();
      range.setStart(first.node, Math.max(0, match.index - first.start));
      range.setEnd(last.node, end - last.start);
      return range;
    });
    if (!matches.length) return null;

    if (source.equation) {
      const atMargin = matches.map(range => range.getBoundingClientRect())
        .filter(rect => (rect.right - pageRect.left) / pageRect.width > .82)
        .sort((a, b) => b.right - a.right)[0];
      if (!atMargin) return null;
      const midline = (atMargin.top + atMargin.bottom) / 2;
      const spansOnRow = spans.map(span => span.node.parentElement.getBoundingClientRect())
        .filter(rect => rect.width > 0 && Math.abs((rect.top + rect.bottom) / 2 - midline) <= pageRect.height * .009);
      return { page: source.page, rectangles: this.normalizeRects(spansOnRow), citation: true };
    }
    const match = Number.isFinite(source.nearestY) ? matches.sort((a, b) => {
      const target = pageRect.top + source.nearestY * pageRect.height;
      return Math.abs(a.getBoundingClientRect().top - target) - Math.abs(b.getBoundingClientRect().top - target);
    })[0] : matches[0];
    const rectangles = [...match.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
    return { page: source.page, rectangles: this.normalizeRects(rectangles), citation: true };
  }

  findTextAnchor(step) {
    const pattern = step.quote.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/[‘’']/g, "[‘’']").replace(/[“”\"]/g, '[“”\"]')).join('\\s+');
    return pattern ? this.findQuote({ page: step.page, nearestY: step.y, pattern: new RegExp(pattern, 'iu') }) : null;
  }

  fadeHighlight() {
    this.rendered?.marks.classList.add('is-fading');
  }

  highlight(source) {
    if (!this.rendered) return;
    const { marks, page } = this.rendered;
    marks.replaceChildren();
    marks.classList.remove('is-fading');
    if (source?.page !== page) return;
    for (const rect of source.rectangles) {
      const mark = document.createElement('div');
      mark.className = source.citation ? 'pdf-mark pdf-citation' : 'pdf-mark';
      Object.assign(mark.style, {
        left: rect.x * 100 + '%',
        top: rect.y * 100 + '%',
        width: rect.width * 100 + '%',
        height: rect.height * 100 + '%'
      });
      marks.append(mark);
    }
  }
}
