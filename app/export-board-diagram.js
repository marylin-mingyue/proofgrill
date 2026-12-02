import katex from '/vendor/katex/katex.mjs';
import { paintSketchShape, palette } from './tutor-sketch.js';

let mathRenderer;

function loadMathRenderer() {
  mathRenderer ??= new Promise((resolve, reject) => {
    globalThis.MathJax = {
      startup: { typeset: false },
      options: { enableMenu: false },
      svg: { fontCache: 'none' }
    };
    const script = document.createElement('script');
    script.src = '/vendor/mathjax/mml-svg.js';
    script.onload = () => resolve(globalThis.MathJax.startup.promise);
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load the export formula renderer'));
    };
    document.head.append(script);
  }).catch(error => {
    mathRenderer = undefined;
    throw error;
  });
  return mathRenderer;
}

async function mathImage(mathml, color) {
  const svg = globalThis.MathJax.mathml2svg(mathml).querySelector('svg');
  if (!svg || svg.querySelector('[data-mml-node="merror"]')) return null;
  const [, top, width, height] = (svg.getAttribute('viewBox') ?? '').trim().split(/\s+/).map(Number);
  if (!Number.isFinite(top) || !(width > 0) || !(height > 0)) return null;
  svg.setAttribute('width', Math.ceil(width * .13));
  svg.setAttribute('height', Math.ceil(height * .13));
  svg.setAttribute('color', color);
  const image = new Image();
  const loaded = new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await loaded;
  return { image, top, width, height };
}

export async function exportMathImage(formula, color) {
  try {
    const container = document.createElement('span');
    container.innerHTML = katex.renderToString(formula, {
      output: 'mathml', trust: false, maxExpand: 100, maxSize: 4
    });
    const mathml = container.querySelector('math');
    if (!mathml) return null;
    await loadMathRenderer();
    return await mathImage(mathml.outerHTML, color);
  } catch {
    return null;
  }
}

export async function paintBoardDiagram(context, diagram, width, height) {
  const formulas = diagram.steps.filter(mark => mark.kind === 'math');
  const images = new Map(await Promise.all(formulas.map(async mark => [mark, await exportMathImage(mark.text, palette[mark.color])])));
  const font = getComputedStyle(document.documentElement).getPropertyValue('--reading').trim();

  for (const mark of diagram.steps) {
    if (mark.kind !== 'label' && mark.kind !== 'math') {
      paintSketchShape(context, mark, 1, width, height);
      continue;
    }
    const x = mark.coords[0] * width / 100;
    const y = mark.coords[1] * height / 100;
    const available = Math.max(20, width - x - 10);
    const formula = images.get(mark);
    if (formula) {
      const scale = Math.min(Math.max(16, Math.min(width * .052, 27)) / 1000, available / formula.width);
      context.drawImage(formula.image, x, y + formula.top * scale, formula.width * scale, formula.height * scale);
      continue;
    }
    context.fillStyle = palette[mark.color];
    context.font = '650 ' + Math.max(12, Math.min(width * .032, 17)) + 'px ' + font;
    context.fillText(mark.text, x, y, available);
  }
}
