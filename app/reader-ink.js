import { ProofInk } from './voice-ink.js';
import { loadPdfInk, savePdfInk } from './proof-notes.js';
import { t } from './i18n.js';

const find = id => document.getElementById(id);

export class ReaderInk {
  constructor(page, sourceForInk, ask, feedback, flash) {
    this.page = page;
    this.sourceForInk = sourceForInk;
    this.feedback = feedback;
    this.flash = flash;
    this.pages = new Map();
    this.revision = 0;
    this.tool = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'pen' : 'read';
    this.tools = new Map(['read', 'pen', 'eraser'].map(tool => [tool, find('pdf-' + tool)]));
    this.undo = find('pdf-undo');
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pdf-annotation-ink';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.pin = document.createElement('button');
    this.pin.type = 'button';
    this.pin.className = 'pdf-annotation-ask';
    const updateLabel = () => {
      this.pin.title = t('问导师这处批注', 'Ask about this annotation');
      this.pin.setAttribute('aria-label', this.pin.title);
    };
    updateLabel();
    window.addEventListener('study-language', updateLabel);
    this.pin.innerHTML = '<span aria-hidden="true">✧</span>';
    this.pin.hidden = true;
    this.pin.addEventListener('click', () => {
      if (!this.source) return;
      const source = this.source;
      this.hidePin();
      ask(source);
    });
    this.ink = new ProofInk(this.canvas, (changed, mode) => {
      this.update();
      const record = this.current;
      if (!changed || !record) return;
      void savePdfInk(record.documentId, record.page, record.drawing.strokes).catch(() => {
        if (this.current === record) feedback(t('批注未能保存到此浏览器。', 'The annotation could not be saved in this browser.'));
      });
      if (mode === 'pen') this.offerHelp(record.drawing.strokes.at(-1));
      else this.hidePin();
    }, { target: page, accept: event => this.accepts(event) });
    this.ink.fingerWriting = false;
    for (const [tool, button] of this.tools) {
      button.addEventListener('click', () => {
        if (this.ink.gesture) return;
        this.tool = tool;
        this.hidePin();
        if (tool !== 'read') window.getSelection()?.removeAllRanges();
        this.ink.setTool(tool === 'eraser' ? 'eraser' : 'pen');
        this.update();
      });
    }
    this.undo.addEventListener('click', () => this.ink.undo());
    this.ink.setTool(this.tool === 'eraser' ? 'eraser' : 'pen', '#327957');
    this.update();
  }

  accepts(event) {
    return Boolean(this.current && this.tool !== 'read' && ['pen', 'mouse'].includes(event.pointerType) &&
      !event.target?.closest('button, a'));
  }

  setPenStyle({ color, size }) {
    this.ink.color = color;
    this.ink.size = size;
  }

  update() {
    const enabled = Boolean(this.current);
    this.page.dataset.inkTool = enabled ? this.tool : 'read';
    for (const [tool, button] of this.tools) {
      button.disabled = !enabled;
      button.setAttribute('aria-pressed', String(this.tool === tool));
    }
    this.undo.disabled = !enabled || !this.ink?.drawing.undo.length;
  }

  hidePin() {
    this.source = null;
    this.pin.hidden = true;
  }

  suspend() {
    this.revision++;
    if (this.ink.gesture) this.ink.end({ pointerId: this.ink.gesture.id, type: 'lostpointercapture' });
    this.current = null;
    this.hidePin();
    this.update();
  }

  async mount(documentId, page) {
    const revision = this.revision;
    const key = documentId + ':' + page;
    this.page.append(this.canvas, this.pin);
    let record = this.pages.get(key);
    if (!record) {
      try {
        const strokes = await loadPdfInk(documentId, page);
        record = { documentId, page, drawing: { strokes, undo: [] } };
        this.pages.set(key, record);
      } catch {
        if (revision === this.revision) this.feedback(t('暂时无法读取此页保存的批注。', 'Saved annotations could not be loaded.'));
        return;
      }
    }
    if (revision !== this.revision) return;
    this.current = record;
    this.ink.load(record.drawing);
  }

  offerHelp(stroke) {
    if (!stroke || stroke.points.length < 2) return this.hidePin();
    const box = stroke.points.reduce((bounds, { x, y }) => ({
      left: Math.min(bounds.left, x), right: Math.max(bounds.right, x),
      top: Math.min(bounds.top, y), bottom: Math.max(bounds.bottom, y)
    }), { left: 1, right: 0, top: 1, bottom: 0 });
    if (Math.max((box.right - box.left) * this.page.clientWidth, (box.bottom - box.top) * this.page.clientHeight) < 7) {
      return this.hidePin();
    }
    this.source = this.sourceForInk(box);
    this.pin.hidden = !this.source;
    if (!this.source) return;
    if (!this.source.imageArea) this.flash(this.source);
    const right = Math.max(box.right, ...this.source.rectangles.map(rect => rect.x + rect.width));
    const bottom = Math.max(box.bottom, ...this.source.rectangles.map(rect => rect.y + rect.height));
    const beside = (1 - right) * this.page.clientWidth >= 44;
    this.pin.style.left = beside ? 'calc(' + right * 100 + '% + 2px)' : 'calc(100% - 44px)';
    this.pin.style.top = 'clamp(0px, calc(' + bottom * 100 + '% ' + (beside ? '- 21px' : '+ 2px') + '), calc(100% - 44px))';
  }
}
