import renderMathInElement from '/vendor/katex/contrib/auto-render.mjs';

export const palette = { ink: '#273b33', blue: '#27678f', green: '#377253', amber: '#9b5e28' };
const lift = 135;
const clamp = value => Math.min(1, Math.max(0, value));
const blend = (from, to, fraction) => from + (to - from) * fraction;

export function paintSketchShape(ctx, mark, progress, width, height) {
  const [a, b, c, d] = mark.coords;
  const x = a * width / 100;
  const y = b * height / 100;
  const color = palette[mark.color];
  ctx.lineWidth = Math.max(1.55, width / 230);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (mark.kind === 'dot' || mark.kind === 'open') {
    if (progress) {
      ctx.arc(x, y, Math.max(3, width / 100) * progress, 0, Math.PI * 2);
      if (mark.kind === 'open') ctx.fillStyle = '#fffef9';
      ctx.fill();
      if (mark.kind === 'open') ctx.stroke();
    }
    return { x, y };
  }

  if (mark.kind === 'circle') {
    const radius = c * width / 100;
    const angle = Math.PI * 2 * progress;
    if (progress) {
      ctx.arc(x, y, radius, 0, angle);
      ctx.stroke();
    }
    return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) };
  }

  const targetX = c * width / 100;
  const targetY = d * height / 100;
  if (mark.kind === 'curve') {
    const endX = mark.coords[4] * width / 100;
    const endY = mark.coords[5] * height / 100;
    const controlX = blend(x, targetX, progress);
    const controlY = blend(y, targetY, progress);
    const tipX = blend(controlX, blend(targetX, endX, progress), progress);
    const tipY = blend(controlY, blend(targetY, endY, progress), progress);
    if (progress) {
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(controlX, controlY, tipX, tipY);
      ctx.stroke();
    }
    return { x: tipX, y: tipY };
  }
  if (mark.kind === 'area') {
    if (progress) {
      ctx.save();
      ctx.globalAlpha *= .22 * progress;
      ctx.moveTo(x, y);
      for (let i = 2; i < mark.coords.length; i += 2) {
        ctx.lineTo(mark.coords[i] * width / 100, mark.coords[i + 1] * height / 100);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    return { x: blend(x, targetX, progress), y: blend(y, targetY, progress) };
  }
  const endX = blend(x, targetX, progress);
  const endY = blend(y, targetY, progress);
  if (progress) {
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    if (mark.kind === 'arrow' && progress === 1) {
      const angle = Math.atan2(targetY - y, targetX - x);
      const head = Math.max(6, width / 52);
      for (const side of [-Math.PI / 6, Math.PI / 6]) {
        ctx.moveTo(targetX, targetY);
        ctx.lineTo(targetX - head * Math.cos(angle + side), targetY - head * Math.sin(angle + side));
      }
    }
    if (mark.kind === 'dash') {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.restore();
    } else ctx.stroke();
  }
  return { x: endX, y: endY };
}

function duration(mark) {
  if (mark.kind === 'dot' || mark.kind === 'open') return 200;
  if (mark.kind === 'circle') return 690;
  if (mark.kind === 'area' || mark.kind === 'curve') return 600;
  if (mark.kind === 'math') return Math.min(1700, 510 + mark.text.length * 15);
  if (mark.kind === 'label') return Math.min(840, 250 + mark.text.length * 15);
  const [x, y, endX, endY] = mark.coords;
  return Math.min(780, 280 + Math.hypot(endX - x, endY - y) * 7);
}

export class TutorSketch {
  constructor(figure) {
    this.figure = figure;
    this.stage = figure.querySelector('.tutor-sketch-stage');
    this.canvas = this.stage.querySelector('canvas');
    this.context = this.canvas.getContext('2d');
    this.labels = this.stage.querySelector('.tutor-sketch-labels');
    this.hand = this.stage.querySelector('.tutor-sketch-hand');
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    figure.querySelector('#redraw-sketch').addEventListener('click', () => this.play());
    figure.querySelector('#close-sketch').addEventListener('click', () => this.clear());
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(this.stage);
  }

  prepare(visual, revise = false) {
    const previous = revise && !this.figure.hidden ? this.marks : [];
    const previousMarks = new Set(previous.filter(mark => mark.retained || this.elapsed >= mark.start + lift + mark.duration)
      .map(mark => JSON.stringify([mark.kind, mark.color, mark.coords, mark.text])));
    this.clear();
    this.visual = visual;
    this.figure.querySelector('#tutor-sketch-title').textContent = visual.title;
    this.figure.querySelector('#tutor-sketch-description').textContent = visual.description;
    this.total = 0;
    this.marks = visual.steps.map(mark => {
      const retained = previousMarks.has(JSON.stringify([mark.kind, mark.color, mark.coords, mark.text]));
      const row = { ...mark, retained, start: this.total, duration: duration(mark) };
      if (!retained) this.total += row.duration + lift;
      if (mark.kind === 'label' || mark.kind === 'math') {
        const label = document.createElement('span');
        label.className = 'tutor-sketch-mark' + (mark.kind === 'math' ? ' is-formula' : '');
        label.style.left = mark.coords[0] + '%';
        label.style.top = mark.coords[1] + '%';
        label.style.color = palette[mark.color];
        label.textContent = mark.kind === 'math' ? '\\(' + mark.text + '\\)' : mark.text;
        this.labels.append(label);
        if (mark.kind === 'math') {
          renderMathInElement(label, {
            delimiters: [{ left: '\\(', right: '\\)', display: false }],
            output: 'mathml', trust: false, maxExpand: 100, maxSize: 4, errorCallback() {}
          });
        }
        row.label = label;
      }
      return row;
    });
    this.elapsed = 0;
    this.hasPlayed = false;
    this.figure.hidden = false;
    this.resize();
    return () => {
      if (this.hasPlayed || this.visual !== visual) return;
      this.play();
    };
  }

  restore(visual) {
    this.prepare(visual);
    this.hasPlayed = true;
    this.paint(this.total);
  }

  resize() {
    if (!this.visual) return;
    const { width, height } = this.stage.getBoundingClientRect();
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio || 1, 3);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * scale);
    this.canvas.height = Math.round(height * scale);
    this.context.setTransform(scale, 0, 0, scale, 0, 0);
    for (const mark of this.marks) {
      const { label, coords } = mark;
      if (!label) continue;
      const available = Math.max(20, width * (1 - coords[0] / 100) - 10);
      const scale = Math.min(1, available / Math.max(1, label.offsetWidth));
      mark.labelWidth = label.offsetWidth * scale;
      label.style.setProperty('--mark-scale', scale);
    }
    this.paint(this.elapsed || 0);
  }

  play() {
    if (!this.visual) return;
    this.hasPlayed = true;
    cancelAnimationFrame(this.frame);
    if (this.motion.matches || !this.total) {
      this.paint(this.total);
      return;
    }
    const start = performance.now();
    const tick = now => {
      if (!this.visual) return;
      this.paint(Math.min(this.total, now - start));
      if (this.elapsed < this.total) this.frame = requestAnimationFrame(tick);
    };
    this.paint(0);
    this.frame = requestAnimationFrame(tick);
  }

  clear() {
    cancelAnimationFrame(this.frame);
    this.visual = null;
    this.figure.hidden = true;
    this.hand.hidden = true;
    this.labels.replaceChildren();
  }

  paint(elapsed) {
    this.elapsed = elapsed;
    if (!this.width || !this.height) return;
    const ctx = this.context;
    ctx.clearRect(0, 0, this.width, this.height);
    let previous;
    let position;
    for (const mark of this.marks) {
      const offset = elapsed - mark.start;
      const progress = mark.retained ? 1 : clamp((offset - lift) / mark.duration);
      const point = this.paintMark(mark, progress);
      if (!position && offset >= 0 && progress < 1) {
        const from = previous ?? { x: point.x + 30, y: point.y + 21 };
        const fraction = clamp(offset / lift);
        position = offset < lift
          ? { x: blend(from.x, point.x, fraction), y: blend(from.y, point.y, fraction) }
          : point;
      }
      if (progress === 1) previous = point;
    }
    this.hand.hidden = !position || elapsed >= this.total || this.motion.matches;
    if (!this.hand.hidden) {
      this.hand.style.left = position.x + 'px';
      this.hand.style.top = position.y + 'px';
    }
  }

  paintMark(mark, progress) {
    if (!mark.label) return paintSketchShape(this.context, mark, progress, this.width, this.height);
    const x = mark.coords[0] * this.width / 100;
    const y = mark.coords[1] * this.height / 100;
    mark.label.style.clipPath = `inset(0 ${100 * (1 - progress)}% 0 0)`;
    mark.label.style.visibility = progress > 0 ? 'visible' : 'hidden';
    return { x: x + mark.labelWidth * progress, y };
  }
}
