import { t, uiLanguage } from './i18n.js';
import { inkInRange, inkVerticalRange, paintInk } from '/voice-ink.js';
import { paintCorrection, restoreCorrectionRows } from './board-review.js';
import { exportMathImage, paintBoardDiagram } from './export-board-diagram.js';
import { meetingLabel, meetingRating, meetingRecaps, meetingStatus } from './meeting-notes.js';
import { proofNotationParts } from './proof-notation.js';

function wrap(context, text, width) {
  const lines = [];
  let line = '';
  for (const char of text) {
    if (line && (char === '\n' || context.measureText(line + char).width > width)) {
      lines.push(line);
      line = '';
    }
    if (char !== '\n') line += char;
  }
  if (line) lines.push(line);
  return lines;
}

async function layoutGoal(context, text, width) {
  const parts = proofNotationParts(text);
  const images = await Promise.all(parts.map(part => part.formula && exportMathImage(part.formula, '#526253')));
  let line = 0;
  let x = 0;
  const runs = [];
  function append(run, length) {
    if (x && x + length > width) { line++; x = 0; }
    runs.push({ ...run, line, x });
    x += length;
  }
  for (const [index, part] of parts.entries()) {
    const image = images[index];
    if (image) {
      const scale = Math.min(.017, width / image.width, 23 / image.height);
      append({ image, scale }, image.width * scale);
      continue;
    }
    for (const token of (part.text ?? part.formula).match(/\n|[ \t]+|[\p{Script=Han}\u3000-\u303f\uff00-\uffef]|[^\s\p{Script=Han}\u3000-\u303f\uff00-\uffef]+/gu) ?? []) {
      if (token === '\n') { line++; x = 0; }
      else {
        const length = context.measureText(token).width;
        const portions = length > width ? wrap(context, token, width) : [token];
        for (const portion of portions) append({ text: portion }, context.measureText(portion).width);
      }
    }
  }
  return { runs, lines: line + 1 };
}

function paintMathRun(context, run, x, baseline) {
  if (run.image) {
    const { image, top, width, height } = run.image;
    context.drawImage(image, x + run.x, baseline + top * run.scale, width * run.scale, height * run.scale);
  } else context.fillText(run.text, x + run.x, baseline);
}

function pageImage(canvas) {
  const jpeg = atob(canvas.toDataURL('image/jpeg', .94).split(',')[1]);
  return { image: Uint8Array.from(jpeg, byte => byte.charCodeAt(0)), pixelWidth: canvas.width, pixelHeight: canvas.height };
}

function pdfWithImages(images) {
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let size = 0;
  const append = part => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    parts.push(bytes);
    size += bytes.byteLength;
  };
  const objects = [['<< /Type /Catalog /Pages 2 0 R >>'], []];
  const kids = [];
  for (const { image, pixelWidth, pixelHeight } of images) {
    const page = objects.length + 1;
    const width = 595;
    const height = Math.round(width * pixelHeight / pixelWidth);
    const content = 'q\n' + width + ' 0 0 ' + height + ' 0 0 cm\n/Note Do\nQ\n';
    kids.push(page + ' 0 R');
    objects.push(
      ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + width + ' ' + height +
        '] /Resources << /XObject << /Note ' + (page + 2) + ' 0 R >> >> /Contents ' + (page + 1) + ' 0 R >>'],
      ['<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream'],
      ['<< /Type /XObject /Subtype /Image /Width ' + pixelWidth + ' /Height ' + pixelHeight +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + image.length + ' >>\nstream\n', image, '\nendstream']
    );
  }
  objects[1] = ['<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>'];
  append('%PDF-1.4\n');
  append(new Uint8Array([37, 226, 227, 207, 211, 10]));
  for (const [index, object] of objects.entries()) {
    offsets.push(size);
    append((index + 1) + ' 0 obj\n');
    for (const item of object) append(item);
    append('\nendobj\n');
  }
  const table = size;
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
  append('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + table + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

async function boardPage(note, width, height, font, page, drawDiagram, corrections) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const margin = 22;
  context.font = '17px ' + font;
  const title = wrap(context, t(note.title), width - margin * 2);
  context.font = '16px ' + font;
  const goal = page === 0 ? await layoutGoal(context, note.goal, width - margin * 2) : { lines: 0, runs: [] };
  const diagram = drawDiagram && note.tutor?.diagram;
  const strokes = inkInRange(note.strokes, page, page + 1);
  let writtenHeight = height;
  if (diagram) {
    let lastInk = 0;
    for (const stroke of strokes) lastInk = Math.max(lastInk, (inkVerticalRange(stroke).bottom - page) * height);
    writtenHeight = strokes.length ? Math.min(height, Math.ceil(lastInk + 24)) : 0;
  }
  context.font = '650 16px ' + font;
  const diagramTitle = diagram ? wrap(context, diagram.title, width - margin * 2) : [];
  const diagramWidth = Math.min(530, width - margin * 2);
  const diagramHeight = diagramWidth / 2.16;
  const header = 44 + title.length * 23 + goal.lines * 27;
  const total = writtenHeight + header + margin + (diagram ? diagramHeight + diagramTitle.length * 22 + 32 : 0);
  const scale = Math.min(2, 4000 / Math.max(width, total));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(total * scale);
  context.scale(scale, scale);
  context.fillStyle = '#fffef9';
  context.fillRect(0, 0, width, total);
  context.fillStyle = '#26352d';
  context.font = '17px ' + font;
  let y = 28;
  for (const line of title) { context.fillText(line, margin, y); y += 23; }
  context.fillStyle = '#526253';
  context.font = '13px ' + font;
  context.fillText(page ? t('白板续页', 'Blackboard continued') : note.rangeLabel, margin, y);
  y += 22;
  context.font = '16px ' + font;
  for (const run of goal.runs) paintMathRun(context, run, margin, y + run.line * 27);
  context.strokeStyle = '#e0ded1';
  context.beginPath();
  context.moveTo(margin, header - 4);
  context.lineTo(width - margin, header - 4);
  context.stroke();
  context.save();
  context.beginPath();
  context.rect(0, header, width, writtenHeight);
  context.clip();
  context.translate(0, header - page * height);
  paintInk(context, strokes, width, height);
  for (const row of corrections) {
    if (row.bottom >= page && row.top <= page + 1) paintCorrection(context, row, width, height, 1, Infinity);
  }
  context.restore();
  if (diagram) {
    context.translate(margin, header + writtenHeight);
    if (writtenHeight) {
      context.strokeStyle = '#e0ded1';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(width - margin * 2, 0);
      context.stroke();
    }
    context.fillStyle = '#26352d';
    context.font = '650 16px ' + font;
    for (const [index, line] of diagramTitle.entries()) context.fillText(line, 0, 24 + index * 22);
    context.translate(0, 24 + diagramTitle.length * 22);
    await paintBoardDiagram(context, diagram, diagramWidth, diagramHeight);
  }
  return pageImage(canvas);
}

async function reviewPages(recaps, font) {
  const pages = [];
  const width = 595, height = 842, margin = 42, lineHeight = 24;
  let canvas, context, y;
  function addPage() {
    if (canvas) pages.push(pageImage(canvas));
    canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    context = canvas.getContext('2d');
    context.scale(2, 2);
    context.fillStyle = '#fffef9';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#26352d';
    context.font = '650 27px ' + font;
    context.fillText(t('导师回顾', 'Tutor reviews'), margin, 61);
    y = 110;
  }
  async function lines(text, { indent = 0, weight = 400, color = '#26352d', reserve = 0, prefix = '', plain = false } = {}) {
    context.font = weight + ' 16px ' + font;
    const available = width - 2 * margin - indent;
    const layout = plain
      ? { lines: 1, runs: [{ line: 0, x: 0, text }] }
      : await layoutGoal(context, text, available);
    if (y + Math.min(3, layout.lines) * lineHeight + reserve > height - margin) addPage();
    let cursor = 0;
    for (let line = 0; line < layout.lines; line++, y += lineHeight) {
      if (y > height - margin) addPage();
      context.fillStyle = color;
      context.font = weight + ' 16px ' + font;
      if (line === 0 && prefix) context.fillText(prefix, margin, y);
      while (layout.runs[cursor]?.line === line) paintMathRun(context, layout.runs[cursor++], margin + indent, y);
    }
  }
  addPage();
  for (const [index, recap] of recaps.entries()) {
    await lines(meetingLabel(recap, index), { weight: 650, reserve: 2 * lineHeight });
    const rating = meetingRating(recap);
    if (rating) await lines(rating, { weight: 650, color: '#84591c', plain: true });
    else if (meetingStatus(recap)) await lines(meetingStatus(recap), { color: '#526253' });
    const outline = recap.review?.[uiLanguage()] ?? [];
    if (outline.length) {
      y += 6;
      await lines(t('思路回顾', 'Reasoning summary'), { weight: 650, reserve: lineHeight });
      for (const text of outline) await lines(text, { indent: 21, prefix: '•' });
    }
    y += 6;
    await lines(t('导师提问', 'Tutor questions'), { weight: 650, reserve: lineHeight });
    const questions = recap.questions ?? [];
    if (questions.length) {
      for (const [question, text] of questions.entries()) await lines(text, { indent: 24, prefix: (question + 1) + '.' });
    } else await lines(t('这次导师没有提问。', 'The tutor did not ask any questions this session.'), { color: '#526253' });
    y += 21;
  }
  pages.push(pageImage(canvas));
  return pages;
}

export async function exportProofNote(note, boardWidth, boardHeight) {
  const width = Math.max(350, boardWidth);
  const height = Math.max(260, boardHeight);
  const font = getComputedStyle(document.documentElement).getPropertyValue('--reading').trim();
  const touched = new Set([0]);
  for (const stroke of note.strokes) {
    const { top, bottom } = inkVerticalRange(stroke);
    if (!Number.isFinite(top) || !Number.isFinite(bottom)) continue;
    for (let page = Math.max(0, Math.ceil(top) - 1); page <= Math.ceil(bottom) - 1; page++) touched.add(page);
  }
  const pages = [...touched].sort((a, b) => a - b);
  const corrections = restoreCorrectionRows(note.tutor?.circles, note.strokes);
  const images = [];
  for (const page of pages) images.push(await boardPage(note, width, height, font, page, page === pages.at(-1), corrections));
  const recaps = meetingRecaps(note.tutor);
  if (recaps.length) images.push(...await reviewPages(recaps, font));
  const blob = pdfWithImages(images);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = note.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) + t(' · 证明笔记.pdf', ' · Proof notes.pdf');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
