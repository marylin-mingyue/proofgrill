import { setProofMath } from './answer-math.js';
import { askCodex } from './agent.js';
import { t, uiLanguage } from './i18n.js';
import { meetingLabel, meetingRating, meetingStatus } from './meeting-notes.js';

export function installMeetingResults(save) {
  const find = id => document.getElementById(id);
  const dialog = find('meeting-results');
  const stars = find('meeting-stars');
  const rating = find('meeting-rating');
  const status = find('meeting-status');
  const outline = find('meeting-outline');
  const questions = find('meeting-questions');
  const retry = find('meeting-retry');
  const picker = find('meeting-review-select');
  const work = new WeakMap();
  let shown;
  let selected;

  for (let index = 0; index < 5; index++) {
    const star = find('meeting-star-template').content.firstElementChild.cloneNode(true);
    star.style.setProperty('--star-index', index);
    stars.append(star);
  }

  function fillList(list, entries) {
    list.replaceChildren(...entries.map(text => {
      const item = document.createElement('li');
      setProofMath(item, text);
      return item;
    }));
    list.hidden = !entries.length;
  }

  function paint(reveal = false) {
    if (!shown) return;
    const { goal } = shown;
    const recap = selected;
    const score = recap.review?.score ?? 0;
    const pending = Boolean(work.get(recap)?.promise);
    picker.hidden = shown.recaps.length < 2;
    if (!picker.hidden) {
      picker.replaceChildren(...shown.recaps.map((item, index) => new Option(meetingLabel(item, index), String(index))));
      picker.value = String(shown.recaps.indexOf(recap));
    }
    setProofMath(find('meeting-goal'), shown.selectedGoal ?? shown.exercise?.goal[uiLanguage()] ?? goal);
    stars.classList.remove('is-revealing');
    for (const [index, star] of [...stars.children].entries()) star.toggleAttribute('data-earned', index < score);
    if (score && reveal) {
      void stars.offsetWidth;
      stars.classList.add('is-revealing');
    }
    rating.textContent = meetingRating(recap);
    rating.hidden = !score;
    status.textContent = pending ? t('导师正在回顾这次练习…', 'Your tutor is reviewing this meeting…') : meetingStatus(recap);
    status.hidden = !status.textContent;
    fillList(outline, recap.review?.[uiLanguage()] ?? []);
    find('meeting-summary').hidden = outline.hidden;
    fillList(questions, recap.questions ?? []);
    find('meeting-no-questions').hidden = !questions.hidden;
    retry.hidden = pending || !work.has(recap) || Boolean(recap.review) || recap.empty;
  }

  function show(board) {
    if (!board?.recaps.length) return;
    shown = board;
    selected = board.recaps.at(-1);
    paint(true);
    if (!dialog.open) dialog.showModal();
  }

  function grade(board, recap) {
    const current = work.get(recap);
    if (!current || current.promise) return;
    current.promise = (async () => {
      try {
        recap.review = await askCodex('recap', current.source, AbortSignal.timeout(42000));
        await save(board);
        work.delete(recap);
      } catch {
        // Keep the attempt available for a retry while this board is open.
      } finally {
        current.promise = null;
        if (shown === board && selected === recap) paint(true);
      }
    })();
    if (shown === board && selected === recap) paint();
  }

  retry.addEventListener('click', () => { if (shown) grade(shown, selected); });
  picker.addEventListener('change', () => {
    selected = shown.recaps[Number(picker.value)];
    paint();
  });
  dialog.addEventListener('close', () => { if (!dialog.open) shown = selected = null; });
  window.addEventListener('study-language', () => { if (dialog.open) paint(); });

  return {
    show,
    pending(recaps) { return recaps.some(recap => work.get(recap)?.promise); },
    waitForReviews(recaps) { return Promise.all(recaps.map(recap => work.get(recap)?.promise)); },
    finish(board, { dialogue, questions: asked, image }) {
      const empty = !image && !dialogue.some(turn => turn.role === 'student');
      const recap = { endedAt: Date.now(), empty, questions: [...asked], review: null };
      board.recaps.push(recap);
      if (!empty) {
        work.set(recap, { source: { goal: board.goal, dialogue, ...(image ? { images: [image] } : {}) } });
        grade(board, recap);
      }
    }
  };
}
