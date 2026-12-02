import { t } from './i18n.js';
import { defaultPenSize } from './voice-ink.js';

export function installPenSettings(trigger, key, defaultColor, apply) {
  let preference;
  try { preference = JSON.parse(localStorage.getItem(key)); } catch {}
  const state = {
    color: /^#[0-9a-f]{6}$/i.test(preference?.color ?? '') ? preference.color : defaultColor,
    size: Math.max(.75, Math.min(9, Number(preference?.size) || defaultPenSize))
  };
  const panel = document.createElement('dialog');
  panel.className = 'study-dialog pen-dialog';
  panel.setAttribute('aria-label', t('画笔设置'));
  panel.innerHTML = `
    <header><h2></h2><form method="dialog"><button class="close-card">×</button></form></header>
    <label class="study-field"><span class="width-label"></span><input type="range" min=".75" max="9" step=".25"><output></output></label>
    <label class="study-field"><span class="color-label"></span><input type="color"></label>
    <div class="pen-sample" aria-hidden="true"><span></span></div>`;
  document.body.append(panel);
  const width = panel.querySelector('[type="range"]');
  const color = panel.querySelector('[type="color"]');
  function paint() {
    panel.setAttribute('aria-label', t('画笔设置'));
    panel.querySelector('h2').textContent = t('画笔设置');
    panel.querySelector('.close-card').setAttribute('aria-label', t('关闭', 'Close'));
    panel.querySelector('.width-label').textContent = t('粗细');
    panel.querySelector('.color-label').textContent = t('颜色');
    width.value = state.size;
    color.value = state.color;
    panel.querySelector('output').textContent = state.size + ' px';
    const drawing = panel.querySelector('.pen-sample span');
    drawing.style.background = state.color;
    drawing.style.height = state.size + 'px';
    trigger.style.setProperty('--pen-color', state.color);
  }
  function change(values) {
    Object.assign(state, values);
    try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
    apply(state);
    paint();
  }
  width.addEventListener('input', () => change({ size: Number(width.value) }));
  color.addEventListener('input', () => change({ color: color.value }));
  trigger.addEventListener('click', () => { paint(); panel.showModal(); });
  window.addEventListener('study-language', paint);
  apply(state);
  paint();
  return { setColor(color) { change({ color }); } };
}
