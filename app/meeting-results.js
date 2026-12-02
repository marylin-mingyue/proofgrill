import { askCodex } from './agent.js';
import { t, uiLanguage } from './i18n.js';

export function installMeetingResults(save) {
  const find = id => document.getElementById(id);
  const dialog = find('meeting-results');
  const stars = find('meeting-stars');
  const rating = find('meeting-rating');
  const status = find('meeting-status');
  const outline = find('meeting-outline');
  const questions = find('meeting-questions');
  const retry = find('meeting-retry');
  const work = new WeakMap();
  const feedback = [
    ['', ''], ['继续加油', 'Keep going'], ['开了个好头', 'Good start'],
    ['不错', 'Not bad'], ['很好', 'Good'], ['做得漂亮', 'Well done']
  ];
  let shown;

  for (let index = 0; index < 5; index++) {
    const star = find('meeting-star-template').content.firstElementChild.cloneNode(true);
    star.style.setProperty('--star-index', index);
    stars.append(star);
  }

  function fillList(list, entries) {
    list.replaceChildren(...entries.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    list.hidden = !entries.length;
  }

  function paint(reveal = false) {
    if (!shown) return;
    const { recap, goal } = shown;
    const score = recap.review?.score ?? 0;
    const pending = Boolean(work.get(shown)?.controller);
    find('meeting-goal').textContent = goal;
    stars.classList.remove('is-revealing');
    for (const [index, star] of [...stars.children].entries()) star.toggleAttribute('data-earned', index < score);
    if (score && reveal) {
      void stars.offsetWidth;
      stars.classList.add('is-revealing');
    }
    rating.textContent = score ? score + ' / 5 · ' + t(...feedback[score]) : '';
    rating.hidden = !score;
    status.textContent = pending ? t('导师正在回顾这次练习…', 'Your tutor is reviewing this meeting…') :
      recap.empty || recap.review?.score === 0 ? t('这次还没有足够的推理可评星。', 'There’s not enough reasoning to rate this meeting.') :
      !recap.review ? t('暂时无法评星。导师的问题已保留。', 'Could not rate this meeting. The tutor’s questions were saved.') : '';
    status.hidden = !status.textContent;
    fillList(outline, recap.review?.[uiLanguage()] ?? []);
    find('meeting-summary').hidden = outline.hidden;
    fillList(questions, recap.questions);
    find('meeting-no-questions').hidden = !questions.hidden;
    retry.hidden = pending || !work.has(shown) || Boolean(recap.review) || recap.empty;
  }

  function show(board) {
    shown = board;
    paint();
    if (!dialog.open) dialog.showModal();
  }

  async function grade(board) {
    const current = work.get(board);
    if (!current || current.controller) return;
    const controller = current.controller = new AbortController();
    if (shown === board) paint();
    try {
      const review = await askCodex('recap', current.source, controller.signal);
      if (work.get(board) !== current) return;
      board.recap.review = review;
      work.delete(board);
      void save(board);
    } catch {
      if (work.get(board) !== current) return;
      current.controller = null;
    }
    if (shown === board) paint(true);
  }

  retry.addEventListener('click', () => { if (shown) void grade(shown); });
  dialog.addEventListener('close', () => { if (!dialog.open) shown = null; });
  window.addEventListener('study-language', () => { if (dialog.open) paint(); });

  return {
    show,
    finish(board, { dialogue, questions: asked, image }) {
      work.get(board)?.controller?.abort();
      const empty = !image && !dialogue.some(turn => turn.role === 'student');
      board.recap = { empty, questions: [...asked], review: null };
      if (empty) work.delete(board);
      else work.set(board, { source: { goal: board.goal, dialogue, ...(image ? { images: [image] } : {}) } });
      if (!empty) void grade(board);
      show(board);
    }
  };
}
