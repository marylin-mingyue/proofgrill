const penColor = '#28372f';
export const defaultPenSize = 2.35;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const pointDistance = (a, b, width, height) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height);

function distanceToSegment(point, a, b, width, height) {
  const x = (point.x - a.x) * width;
  const y = (point.y - a.y) * height;
  const dx = (b.x - a.x) * width;
  const dy = (b.y - a.y) * height;
  const length = dx * dx + dy * dy;
  const along = length ? clamp((x * dx + y * dy) / length, 0, 1) : 0;
  return Math.hypot(x - along * dx, y - along * dy);
}

function inPolygon(point, path) {
  let inside = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const a = path[i];
    const b = path[j];
    if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function bounds(strokes) {
  const box = { left: 1, right: 0, top: Infinity, bottom: 0 };
  for (const stroke of strokes) {
    for (const point of stroke.points) {
      box.left = Math.min(box.left, point.x);
      box.right = Math.max(box.right, point.x);
      box.top = Math.min(box.top, point.y);
      box.bottom = Math.max(box.bottom, point.y);
    }
  }
  return box;
}

function drawSegment(context, from, to, width, height, color, size = defaultPenSize) {
  const weight = size * (1.05 + 2.6 * (from.pressure + to.pressure) / 2) / defaultPenSize;
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = weight;
  context.lineCap = 'round';
  context.beginPath();
  if (from === to) {
    context.arc(to.x * width, to.y * height, weight / 2, 0, Math.PI * 2);
    context.fill();
  } else {
    context.moveTo(from.x * width, from.y * height);
    context.lineTo(to.x * width, to.y * height);
    context.stroke();
  }
}

export function paintInk(context, strokes, width, height) {
  for (const { points, color = penColor, size = defaultPenSize } of strokes) {
    if (!points.length) continue;
    drawSegment(context, points[0], points[0], width, height, color, size);
    for (let i = 1; i < points.length; i++) drawSegment(context, points[i - 1], points[i], width, height, color, size);
  }
}

const strokeRanges = new WeakMap();

export function inkVerticalRange(stroke) {
  const cached = strokeRanges.get(stroke);
  if (cached?.length === stroke.points.length) return cached;
  let top = Infinity;
  let bottom = 0;
  for (const point of stroke.points) {
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  const range = { top, bottom, length: stroke.points.length };
  strokeRanges.set(stroke, range);
  return range;
}

export function inkInRange(strokes, top, bottom) {
  return strokes.filter(stroke => {
    const range = inkVerticalRange(stroke);
    return range.bottom >= top && range.top <= bottom;
  });
}

export class ProofInk {
  constructor(canvas, onChange, { target = canvas, accept = () => true, viewport } = {}) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.onChange = onChange;
    this.target = target;
    this.accept = accept;
    this.viewport = viewport;
    this.tool = 'pen';
    this.color = penColor;
    this.size = defaultPenSize;
    this.drawing = { strokes: [], undo: [] };
    this.selection = [];
    this.lastPen = -Infinity;
    this.fingerWriting = true;
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(canvas);
    target.addEventListener('pointerdown', event => this.start(event));
    target.addEventListener('pointermove', event => this.move(event));
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      target.addEventListener(end, event => this.end(event));
    }
    const pencilEvents = { touchstart: 'pointerdown', touchmove: 'pointermove', touchend: 'pointerup', touchcancel: 'pointercancel' };
    for (const [touchEvent, pointerEvent] of Object.entries(pencilEvents)) {
      target.addEventListener(touchEvent, event => this.handleStylus(event, pointerEvent), { passive: false });
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.width = rect.width;
    this.height = rect.height;
    const scale = Math.min(globalThis.devicePixelRatio || 1, 3);
    this.canvas.width = Math.round(this.width * scale);
    this.canvas.height = Math.round(this.height * scale);
    this.context.setTransform(scale, 0, 0, scale, 0, 0);
    this.paint();
  }

  load(drawing) {
    this.drawing = drawing;
    this.gesture = null;
    this.selection = [];
    this.lastPen = -Infinity;
    this.resize();
    this.onChange();
  }

  setTool(tool, color = this.color) {
    if (this.gesture) return false;
    this.tool = tool;
    this.color = color;
    if (tool !== 'lasso') this.selection = [];
    this.paint();
    return true;
  }

  point(event, rect) {
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top + this.scrollOffset()) / rect.height, 0, this.paperExtent()),
      pressure: (event.pointerType === 'pen' || this.gesture?.kind === 'pen') && event.pressure > 0
        ? clamp(event.pressure, 0, 1) : .5
    };
  }

  scrollOffset() {
    return this.viewport?.scrollTop ?? 0;
  }

  paperExtent() {
    return this.viewport && this.height ? Math.max(1, this.viewport.scrollHeight / this.height) : 1;
  }

  paintSegment(from, to, stroke) {
    this.context.save();
    this.context.translate(0, -this.scrollOffset());
    drawSegment(this.context, from, to, this.width, this.height, stroke.color, stroke.size);
    this.context.restore();
  }

  handleStylus(event, type) {
    const active = this.gesture;
    const touch = Array.from(event.changedTouches).find(item => item.touchType === 'stylus' &&
      (type === 'pointerdown' || active?.kind === 'pen'));
    if (!touch) return;
    const sample = {
      type, pointerType: 'pen', pointerId: 'stylus-' + touch.identifier, button: 0,
      clientX: touch.clientX, clientY: touch.clientY, pressure: touch.force, target: event.target,
      preventDefault: () => event.preventDefault()
    };
    if (active?.kind === 'pen' && active.id !== sample.pointerId) {
      event.preventDefault();
      return;
    }
    if (type === 'pointerdown') this.start(sample, false);
    else if (type === 'pointermove') {
      event.preventDefault();
      this.extend(sample);
    } else this.end(sample);
  }

  cancelFinger() {
    if (this.gesture?.kind === 'touch') this.end({ pointerId: this.gesture.id, type: 'pointercancel' });
  }

  start(event, capture = true) {
    const kind = event.pointerType;
    if (!this.width || !this.accept(event) || (kind === 'mouse' && event.button !== 0)) return;
    if (kind === 'touch' && (!this.fingerWriting || performance.now() - this.lastPen < 850)) return;
    if (this.gesture) {
      if (kind !== 'pen' || this.gesture.kind !== 'touch') return;
      this.end({ pointerId: this.gesture.id, type: 'pointercancel' });
    }
    event.preventDefault();
    if (kind === 'pen') this.lastPen = performance.now();
    const rect = this.canvas.getBoundingClientRect();
    const point = this.point(event, rect);
    const before = this.drawing.strokes;
    const gesture = { id: event.pointerId, kind, rect, mode: this.tool, before, previous: point };
    if (capture) {
      try { this.target.setPointerCapture(event.pointerId); } catch {}
    }
    this.gesture = gesture;
    if (gesture.mode === 'pen') {
      gesture.stroke = { color: this.color, size: this.size, time: performance.now(), points: [point] };
      this.drawing.strokes = [...before, gesture.stroke];
      this.paintSegment(point, point, gesture.stroke);
      this.onChange();
    } else if (gesture.mode === 'eraser') {
      this.erase(point, point);
    } else if (this.selection.length && this.inSelection(point)) {
      gesture.mode = 'move';
      gesture.origin = point;
      gesture.box = bounds(this.selection.map(index => before[index]));
    } else {
      this.selection = [];
      gesture.path = [point];
      this.repaint();
    }
  }

  move(event) {
    if (event.pointerId !== this.gesture?.id) return;
    const samples = event.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) this.extend(sample);
  }

  extend(event) {
    const gesture = this.gesture;
    const point = this.point(event, gesture.rect);
    const previous = gesture.previous;
    const distance = pointDistance(previous, point, this.width, this.height);
    if (distance < .55) return;
    if (gesture.mode === 'pen') {
      const count = Math.max(1, Math.ceil(distance / 3));
      let from = previous;
      for (let index = 1; index <= count; index++) {
        const fraction = index / count;
        const to = {
          x: previous.x + (point.x - previous.x) * fraction,
          y: previous.y + (point.y - previous.y) * fraction,
          pressure: previous.pressure + (point.pressure - previous.pressure) * fraction
        };
        gesture.stroke.points.push(to);
        this.paintSegment(from, to, gesture.stroke);
        from = to;
      }
    } else if (gesture.mode === 'eraser') {
      this.erase(previous, point);
    } else if (gesture.mode === 'move') {
      const { box, origin } = gesture;
      const dx = clamp(point.x - origin.x, -box.left, 1 - box.right);
      const dy = clamp(point.y - origin.y, -box.top, this.paperExtent() - box.bottom);
      const indices = new Set(this.selection);
      this.drawing.strokes = !dx && !dy ? gesture.before : gesture.before.map((stroke, index) => indices.has(index)
        ? { ...stroke, points: stroke.points.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) } : stroke);
      this.repaint();
    } else {
      gesture.path.push(point);
      this.repaint();
    }
    gesture.previous = point;
  }

  end(event) {
    const gesture = this.gesture;
    if (event.pointerId !== gesture?.id) return;
    if (gesture.kind === 'pen') this.lastPen = performance.now();
    if (event.type === 'pointerup') this.extend(event);
    this.gesture = null;
    const pencilStroke = gesture.kind === 'pen' && event.type === 'pointercancel' && gesture.stroke?.points.length > 1;
    if (event.type !== 'pointerup' && !pencilStroke) {
      this.drawing.strokes = gesture.before;
      this.selection = [];
    } else if (gesture.mode === 'lasso') {
      if (gesture.path.length >= 3) {
        this.selection = this.drawing.strokes.flatMap((stroke, index) =>
          stroke.points.some(point => inPolygon(point, gesture.path)) ? [index] : []);
      }
    } else if (gesture.before !== this.drawing.strokes) {
      if (gesture.stroke) gesture.stroke.time = performance.now();
      this.drawing.undo.push(gesture.before);
      if (this.drawing.undo.length > 50) this.drawing.undo.shift();
      this.onChange(true, gesture.mode);
    }
    this.repaint();
    this.onChange();
  }

  inSelection(point) {
    const box = bounds(this.selection.map(index => this.drawing.strokes[index]));
    return point.x >= box.left - 10 / this.width && point.x <= box.right + 10 / this.width &&
      point.y >= box.top - 10 / this.height && point.y <= box.bottom + 10 / this.height;
  }

  erase(from, to) {
    const kept = [];
    let changed = false;
    for (const stroke of this.drawing.strokes) {
      if (!stroke.points.some(point => distanceToSegment(point, from, to, this.width, this.height) <= 13)) {
        kept.push(stroke);
        continue;
      }
      changed = true;
      let points = [];
      for (const point of stroke.points) {
        if (distanceToSegment(point, from, to, this.width, this.height) <= 13) {
          if (points.length) kept.push({ ...stroke, points });
          points = [];
        } else points.push(point);
      }
      if (points.length) kept.push({ ...stroke, points });
    }
    if (changed) {
      this.drawing.strokes = kept;
      this.repaint();
    }
  }

  undo() {
    if (this.gesture || !this.drawing.undo.length) return;
    this.drawing.strokes = this.drawing.undo.pop();
    this.selection = [];
    this.paint();
    this.onChange(true, 'undo');
  }

  repaint() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.paint();
    });
  }

  paint() {
    if (!this.width || !this.height) return;
    const { context, width, height } = this;
    context.clearRect(0, 0, width, height);
    context.save();
    const offset = this.scrollOffset();
    context.translate(0, -offset);
    const strokes = this.viewport ? inkInRange(this.drawing.strokes, (offset - 12) / height, (offset + height + 12) / height) : this.drawing.strokes;
    paintInk(context, strokes, width, height);
    context.strokeStyle = '#527b64';
    context.setLineDash([4, 4]);
    if (this.gesture?.path?.length > 1) {
      context.beginPath();
      const [first, ...rest] = this.gesture.path;
      context.moveTo(first.x * width, first.y * height);
      for (const point of rest) context.lineTo(point.x * width, point.y * height);
      context.stroke();
    } else if (this.selection.length) {
      const box = bounds(this.selection.map(index => this.drawing.strokes[index]));
      context.strokeRect(box.left * width - 6, box.top * height - 6, (box.right - box.left) * width + 12, (box.bottom - box.top) * height + 12);
    }
    context.restore();
  }
}
