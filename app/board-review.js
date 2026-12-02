import { inkInRange, paintInk } from './voice-ink.js';

const middle = row => (row.top + row.bottom) / 2;
const red = '#be392e';

function combine(row, bounds) {
  row.left = Math.min(row.left, bounds.left);
  row.right = Math.max(row.right, bounds.right);
  row.top = Math.min(row.top, bounds.top);
  row.bottom = Math.max(row.bottom, bounds.bottom);
}

function proofRows(strokes) {
  const rows = [];
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    const bounds = { left: 1, top: Infinity, right: 0, bottom: 0 };
    for (const { x, y } of stroke.points) combine(bounds, { left: x, right: x, top: y, bottom: y });
    const center = middle(bounds);
    let row;
    let distance = Infinity;
    for (const candidate of rows) {
      const gap = Math.abs(center - middle(candidate));
      const height = Math.min(candidate.bottom - candidate.top, bounds.bottom - bounds.top);
      if (gap < distance && gap <= Math.max(.019, Math.min(.036, height + .009)) &&
          Math.max(candidate.bottom, bounds.bottom) - Math.min(candidate.top, bounds.top) <= .13) {
        row = candidate;
        distance = gap;
      }
    }
    if (!row) rows.push(row = { ...bounds, strokes: [] });
    else combine(row, bounds);
    row.strokes.push(stroke);
  }
  return rows;
}

function settledInk(ink) {
  return ink.gesture?.before ?? ink.drawing.strokes;
}

export function restoreCorrectionRows(anchors, strokes) {
  if (!anchors?.length) return [];
  const rows = proofRows(strokes);
  return anchors.flatMap(indices => {
    if (!Array.isArray(indices) || !indices.length) return [];
    const anchor = { strokes: indices.map(index => strokes[index]) };
    const row = rows.find(candidate => sameProofRow(anchor, candidate));
    return row ? [row] : [];
  });
}

export function paintCorrection(context, row, width, height, progress = 1, paperHeight = height) {
  const left = Math.max(3, row.left * width - 9);
  const right = Math.min(width - 3, row.right * width + 9);
  const top = Math.max(3, row.top * height - 7);
  const bottom = Math.min(paperHeight - 3, row.bottom * height + 7);
  if (right <= left || bottom <= top) return;
  context.strokeStyle = red;
  context.lineWidth = 2.25;
  context.lineCap = 'round';
  context.beginPath();
  context.ellipse((left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2,
    0, Math.PI, Math.PI + progress * Math.PI * 2);
  context.stroke();
}

export function sameProofRow(first, second) {
  return first?.strokes.length === second.strokes.length &&
    second.strokes.every((stroke, index) => stroke === first.strokes[index]);
}

export function captureBoardReview(ink, { recent = false } = {}) {
  const strokes = settledInk(ink);
  const { width, height } = ink;
  if (!width || !height || !strokes.length) return null;
  const order = new Map(strokes.map((stroke, index) => [stroke, index]));
  const topOfView = recent ? Math.max(0, (strokes.at(-1)?.points.at(-1)?.y ?? 1) - .85) : ink.scrollOffset() / height;
  const rows = proofRows(inkInRange(strokes, topOfView - .06, topOfView + 1.06))
    .filter(row => row.right - row.left >= .019 && row.bottom - row.top <= .13);
  if (!rows.length) return null;
  const lastStroke = row => order.get(row.strokes.at(-1));
  rows.sort((a, b) => lastStroke(b) - lastStroke(a));
  rows.length = Math.min(8, rows.length);
  const latest = rows[0].strokes.at(-1) === strokes.at(-1) ? rows[0] : null;
  rows.sort((a, b) => middle(a) - middle(b));
  rows.forEach((row, index) => { row.id = 'L' + (index + 1); });
  const left = Math.max(0, Math.min(...rows.map(row => row.left)) * width - 14);
  const end = Math.min(width, Math.max(...rows.map(row => row.right)) * width + 14);
  const top = Math.max(0, Math.min(...rows.map(row => row.top)) * height - 14);
  const bottom = Math.min(height * ink.paperExtent(), Math.max(...rows.map(row => row.bottom)) * height + 14);
  const scale = Math.min(2, 1160 / (end - left), 950 / (bottom - top));
  const margin = 57;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((end - left) * scale) + margin;
  canvas.height = Math.ceil((bottom - top) * scale) + 24;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fffefa';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.setTransform(scale, 0, 0, scale, margin - left * scale, 12 - top * scale);
  const selected = new Set(rows.flatMap(row => row.strokes));
  paintInk(context, strokes.filter(stroke => selected.has(stroke)), width, height);
  context.resetTransform();
  context.font = 'bold 15px system-ui';
  context.textBaseline = 'middle';
  let labelY = 0;
  for (const row of rows) {
    const y = 12 + (middle(row) * height - top) * scale;
    labelY = Math.max(10, y, labelY + 16);
    context.fillStyle = '#26604c';
    context.fillText(row.id, 6, Math.min(canvas.height - 8, labelY));
    context.strokeStyle = '#79948a';
    context.beginPath();
    context.moveTo(27, Math.min(canvas.height - 8, labelY));
    context.lineTo(margin + (row.left * width - left) * scale - 4, y);
    context.stroke();
  }
  let data = canvas.toDataURL('image/jpeg', .77).split(',')[1];
  if (data?.length > 288000) data = canvas.toDataURL('image/jpeg', .57).split(',')[1];
  return data && data.length <= 288000 ? { rows, strokes, latest: latest?.id ?? '', image: { data } } : null;
}

export class BoardCorrections {
  constructor(canvas, viewport) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.rows = [];
    this.viewport = viewport;
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    new ResizeObserver(() => this.paint()).observe(canvas);
  }

  current(row, ink, rows = proofRows(ink.drawing.strokes)) {
    if (!row || ink.gesture?.mode === 'eraser' || ink.gesture?.mode === 'move') return false;
    return rows.some(candidate => sameProofRow(row, candidate));
  }

  prune(ink) {
    if (!this.rows.length) return;
    const rows = proofRows(ink.drawing.strokes);
    this.rows = this.rows.filter(row => this.current(row, ink, rows));
    this.paint();
  }

  add(row) {
    this.rows.push({ ...row, since: performance.now() });
    this.paint();
  }

  marked(row) {
    return this.rows.some(mark => sameProofRow(mark, row));
  }

  anchors(ink) {
    if (!this.rows.length) return [];
    const positions = new Map(settledInk(ink).map((stroke, index) => [stroke, index]));
    return this.rows.map(row => row.strokes.map(stroke => positions.get(stroke)))
      .filter(indices => indices.every(index => index !== undefined));
  }

  restore(anchors, strokes) {
    this.rows = restoreCorrectionRows(anchors, strokes).map(row => ({ ...row, since: -Infinity }));
    this.paint();
  }

  clear() {
    this.rows = [];
    this.paint();
  }

  paint() {
    cancelAnimationFrame(this.frame);
    const { canvas, context } = this;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const scale = Math.min(3, devicePixelRatio || 1);
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * scale)) canvas.width = Math.round(width * scale);
    if (canvas.height !== Math.round(height * scale)) canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    const offset = this.viewport?.scrollTop ?? 0;
    context.translate(0, -offset);
    let running = false;
    for (const row of this.rows) {
      if (row.bottom * height < offset - 12 || row.top * height > offset + height + 12) continue;
      const progress = this.motion.matches ? 1 : Math.min(1, (performance.now() - row.since) / 430);
      running ||= progress < 1;
      paintCorrection(context, row, width, height, progress, this.viewport?.scrollHeight ?? height);
    }
    if (running) this.frame = requestAnimationFrame(() => this.paint());
  }
}
