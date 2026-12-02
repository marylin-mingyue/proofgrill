import { pageLabel, t } from './i18n.js';
const quoteLimit = 550;
const questionLimit = 250;

function sameSelection(first, second) {
  // Selection runs can shift slightly with viewport and font rounding.
  return first.page === second.page && first.quote === second.quote.slice(0, quoteLimit) &&
    Math.abs(first.rectangles[0].y - second.rectangles[0].y) < .008 &&
    Math.abs(first.rectangles[0].x - second.rectangles[0].x) < .02;
}

export class QuestionMarks {
  constructor(identity, pageCount) {
    this.prefix = 'myerson-reader:question-marks:v1:' + identity + ':';
    this.pageCount = pageCount;
    this.items = new Map();
    this.reload();
  }

  reload() {
    const items = new Map();
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(this.prefix)) continue;
        try {
          const item = JSON.parse(localStorage.getItem(key));
          if (item && this.prefix + item.id === key &&
              Number.isInteger(item.page) && item.page >= 1 && item.page <= this.pageCount &&
              typeof item.quote === 'string' && typeof item.context === 'string' && typeof item.draft === 'string' &&
              Array.isArray(item.rectangles) && item.rectangles.length &&
              item.rectangles.every(rect => rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite))) {
            items.set(item.id, item);
          }
        } catch {
          // An unreadable entry should not hide the other saved questions.
        }
      }
    } catch {
      return;
    }
    this.items = items;
  }

  all() {
    return [...this.items.values()].sort((a, b) => a.page - b.page || a.rectangles[0].y - b.rectangles[0].y);
  }

  find(source) {
    if (!source?.rectangles.length) return null;
    return this.items.get(source.questionMarkId) ??
      [...this.items.values()].find(item => sameSelection(item, source));
  }

  save(source, draft = '') {
    const existing = this.find(source);
    if (existing) return draft.trim() ? this.update(existing.id, draft) : existing;
    return this.write({
      id: crypto.randomUUID(),
      quote: source.quote.slice(0, quoteLimit),
      page: source.page,
      context: source.context.slice(0, 800),
      rectangles: source.rectangles,
      draft: draft.slice(0, questionLimit)
    });
  }

  update(id, draft) {
    const item = this.items.get(id);
    if (!item) return null;
    if (item.draft === draft) return item;
    return this.write({ ...item, draft: draft.slice(0, questionLimit) });
  }

  write(item) {
    try {
      localStorage.setItem(this.prefix + item.id, JSON.stringify(item));
      this.items.set(item.id, item);
      return item;
    } catch {
      return null;
    }
  }

  remove(id) {
    try {
      localStorage.removeItem(this.prefix + id);
      this.items.delete(id);
      return true;
    } catch {
      return false;
    }
  }
}

export function renderQuestionPins(rail, items, pageHeight, openOne, openMany) {
  const minimumGap = 30;
  const groups = [];
  for (const item of items) {
    const rect = item.rectangles[0];
    const y = Math.max(15, Math.min(pageHeight - 15, (rect.y + rect.height / 2) * pageHeight));
    const previous = groups.at(-1);
    if (previous && y - previous.y < minimumGap) previous.items.push(item);
    else groups.push({ y, items: [item] });
  }

  rail.replaceChildren(...groups.map(group => {
    const button = document.createElement('button');
    const item = group.items[0];
    const count = group.items.length;
    button.type = 'button';
    button.className = 'question-pin';
    button.textContent = count === 1 ? '?' : '?' + count;
    button.style.top = group.y + 'px';
    button.setAttribute('aria-label', count === 1
      ? t('打开记下的问题', 'Open saved question') + ' · ' + pageLabel(item.page) + ' · ' + (item.draft.trim() || item.quote).slice(0, 50)
      : t('打开此处的 ' + count + ' 个问号', 'Open ' + count + ' saved questions here'));
    button.addEventListener('click', () => count === 1 ? openOne(item) : openMany(group.items));
    return button;
  }));
}

export function renderQuestionList(list, items, openOne, remove) {
  list.replaceChildren(...items.map(item => {
    const row = document.createElement('li');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'question-list-entry';
    const page = document.createElement('span');
    page.className = 'question-entry-page';
    page.textContent = pageLabel(item.page);
    const draft = document.createElement('span');
    draft.className = 'question-entry-draft';
    draft.textContent = item.draft.trim();
    draft.hidden = !item.draft.trim();
    const quote = document.createElement('span');
    quote.className = 'question-entry-quote';
    quote.textContent = item.quote;
    quote.dir = 'auto';
    open.append(page, draft, quote);
    open.addEventListener('click', () => openOne(item));
    const discard = document.createElement('button');
    discard.className = 'question-list-remove';
    discard.type = 'button';
    discard.textContent = t('移除');
    discard.setAttribute('aria-label', t('移除问号', 'Remove saved question') + ' · ' + pageLabel(item.page) + ' · ' + (item.draft.trim() || item.quote).slice(0, 30));
    discard.addEventListener('click', () => remove(item));
    row.append(open, discard);
    return row;
  }));
}
