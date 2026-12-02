import { deleteExplanation, listExplanations, saveExplanation } from './proof-notes.js';
import { t } from './i18n.js';

export class ExplanationMarks {
  constructor(documentId, updated) {
    this.documentId = documentId;
    this.updated = updated;
    this.items = new Map();
    this.ready = listExplanations(documentId).then(notes => {
      for (const note of notes) this.items.set(note.id, note);
      updated();
    });
    void this.ready.catch(() => {});
  }

  find(source) {
    const anchor = source?.rectangles?.[0];
    if (!anchor) return undefined;
    return this.items.get(source.explanationId) ?? [...this.items.values()].find(note =>
      note.page === source.page && note.quote === source.quote &&
      Math.abs(note.rectangles[0].x - anchor.x) < .02 && Math.abs(note.rectangles[0].y - anchor.y) < .008);
  }

  async remember(source, signal) {
    await this.ready;
    if (signal.aborted || !source.rectangles?.length) return;
    const note = {
      documentId: this.documentId, id: this.find(source)?.id ?? crypto.randomUUID(),
      quote: source.quote, page: source.page, context: source.context, origin: source.origin, rectangles: source.rectangles,
      imageArea: source.imageArea, questionMarkId: source.questionMarkId, question: source.question, result: source.result
    };
    await saveExplanation(note);
    this.items.set(note.id, note);
    source.explanationId = note.id;
    this.updated();
    return note;
  }

  async remove(note) {
    await deleteExplanation(this.documentId, note.id);
    this.items.delete(note.id);
    this.updated();
  }

  paint(rail, page, height, open) {
    const notes = [...this.items.values()].filter(note => note.page === page).sort((a, b) => a.rectangles[0].y - b.rectangles[0].y);
    const gap = 44;
    const positions = notes.map((note, index) => {
      const rect = note.rectangles[0];
      const y = Math.max(22, Math.min(height - 22, (rect.y + rect.height / 2) * height));
      return { note, y, min: 22 + index * gap };
    });
    for (const [index, position] of positions.entries()) {
      position.y = Math.max(position.y, position.min, (positions[index - 1]?.y ?? -gap) + gap);
    }
    for (let index = positions.length - 1; index >= 0; index--) {
      const position = positions[index];
      position.y = Math.max(position.min, Math.min(position.y, (positions[index + 1]?.y ?? height + gap - 22) - gap));
    }
    rail.replaceChildren(...positions.map(({ note, y }) => {
      const marker = document.createElement('span');
      marker.className = 'explanation-anchor';
      marker.dataset.explanationId = note.id;
      marker.style.top = y + 'px';
      const label = note.quote ? note.quote.slice(0, 75) : t('划线区域', 'Marked area');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'explanation-pin';
      const symbol = document.createElement('span');
      symbol.textContent = '✧';
      symbol.setAttribute('aria-hidden', 'true');
      button.append(symbol);
      button.title = t('查看这段解释', 'View explanation');
      button.setAttribute('aria-label', button.title + ' · ' + label);
      button.addEventListener('click', () => open(note));
      marker.append(button);
      return marker;
    }));
  }
}
