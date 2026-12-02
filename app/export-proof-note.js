import { t } from './i18n.js';
import { paintInk } from '/voice-ink.js';
import { paintCorrection, restoreCorrectionRows } from './board-review.js';
import { paintBoardDiagram } from './export-board-diagram.js';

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

function pdfWithImage(image, pixelWidth, pixelHeight) {
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let size = 0;
  const append = part => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    parts.push(bytes);
    size += bytes.byteLength;
  };
  const width = 595;
  const height = Math.round(width * pixelHeight / pixelWidth);
  const content = 'q\n' + width + ' 0 0 ' + height + ' 0 0 cm\n/Note Do\nQ\n';
  const objects = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + width + ' ' + height +
      '] /Resources << /XObject << /Note 5 0 R >> >> /Contents 4 0 R >>'],
    ['<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream'],
    ['<< /Type /XObject /Subtype /Image /Width ' + pixelWidth + ' /Height ' + pixelHeight +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + image.length + ' >>\nstream\n', image, '\nendstream']
  ];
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

export async function exportProofNote(note, boardWidth, boardHeight) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const width = Math.max(350, boardWidth);
  const height = Math.max(260, boardHeight);
  const margin = 22;
  context.font = '17px system-ui, sans-serif';
  const title = wrap(context, t(note.title), width - margin * 2);
  const goal = wrap(context, note.goal, width - margin * 2);
  const diagram = note.tutor?.diagram;
  let writtenHeight = height;
  if (diagram) {
    let lastInk = 0;
    for (const stroke of note.strokes) {
      for (const point of stroke.points) lastInk = Math.max(lastInk, point.y * height);
    }
    writtenHeight = note.strokes.length ? Math.min(height, Math.ceil(lastInk + 24)) : 0;
  }
  context.font = '650 16px system-ui, sans-serif';
  const diagramTitle = diagram ? wrap(context, diagram.title, width - margin * 2) : [];
  const diagramWidth = Math.min(530, width - margin * 2);
  const diagramHeight = diagramWidth / 2.16;
  const header = 44 + (title.length + goal.length) * 23;
  const total = writtenHeight + header + margin + (diagram ? diagramHeight + diagramTitle.length * 22 + 32 : 0);
  const scale = Math.min(2, 4000 / Math.max(width, total));
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(total * scale);
  context.scale(scale, scale);
  context.fillStyle = '#fffef9';
  context.fillRect(0, 0, width, total);
  context.fillStyle = '#26352d';
  context.font = '17px system-ui, sans-serif';
  let y = 28;
  for (const line of title) { context.fillText(line, margin, y); y += 23; }
  context.fillStyle = '#526253';
  context.font = '13px system-ui, sans-serif';
  context.fillText(note.rangeLabel, margin, y);
  y += 22;
  context.font = '16px system-ui, sans-serif';
  for (const line of goal) { context.fillText(line, margin, y); y += 22; }
  context.strokeStyle = '#e0ded1';
  context.beginPath();
  context.moveTo(margin, header - 4);
  context.lineTo(width - margin, header - 4);
  context.stroke();
  context.translate(0, header);
  paintInk(context, note.strokes, width, height);
  for (const row of restoreCorrectionRows(note.tutor?.circles, note.strokes)) paintCorrection(context, row, width, height);
  if (diagram) {
    context.translate(margin, writtenHeight);
    if (writtenHeight) {
      context.strokeStyle = '#e0ded1';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(width - margin * 2, 0);
      context.stroke();
    }
    context.fillStyle = '#26352d';
    context.font = '650 16px system-ui, sans-serif';
    for (const [index, line] of diagramTitle.entries()) context.fillText(line, 0, 24 + index * 22);
    context.translate(0, 24 + diagramTitle.length * 22);
    await paintBoardDiagram(context, diagram, diagramWidth, diagramHeight);
  }
  const jpeg = atob(canvas.toDataURL('image/jpeg', .94).split(',')[1]);
  const blob = pdfWithImage(Uint8Array.from(jpeg, byte => byte.charCodeAt(0)), canvas.width, canvas.height);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = note.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) + t(' · 证明笔记.pdf', ' · Proof notes.pdf');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
