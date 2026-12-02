import { readPaperInfo, rememberProofDocument, rememberReaderFile } from '/proof-notes.js';
import { canSyncPaper, enablePaperSync, flushSharedProofNotes, getPaperFile, studySyncAvailable, syncLibrary, syncProofNotes } from '/study-sync.js';
import { PDFReader } from '/pdf-reader.js';
import { askCodex } from '/agent.js';
import { writeReadingCopy } from '/reading-copy.js';
import { QuestionMarks, renderQuestionList, renderQuestionPins } from '/question-marks.js';
import { ExplanationMarks } from '/explanation-marks.js';
import { ReaderInk } from '/reader-ink.js';
import { proofEvidence } from '/paper-evidence.js';
import { roadmapText, StudyRoadmap } from '/study-roadmap.js';
import { installLibrary } from '/paper-library.js';
import { installStudyMusic } from '/study-music.js';
import { installSettings } from '/study-settings.js';
import { installPenSettings } from '/pen-settings.js';
import { pageLabel, t, uiLanguage } from '/i18n.js';
import { relevantMemory, rememberExchange } from '/study-memory.js';

const find = id => document.getElementById(id);
const zone = find('page-zone');
const pdfPage = find('pdf-page');
const reader = new PDFReader(zone, pdfPage);
const input = find('file');
const explain = find('explain');
const selectionActions = find('selection-actions');
const saveSelection = find('save-selection');
const saveActiveQuestion = find('save-active-question');
const questionsButton = find('saved-questions');
const questionsPanel = find('question-list-panel');
const questionsList = find('question-list');
const questionFeedback = find('question-feedback');
const card = find('agent-card');
const agentButton = find('agent-run');
const answer = find('answer');
const locate = find('locate');
const pageInput = find('page-number');
const form = find('ask-form');
const readingPrompts = find('reading-prompts');
const questionInput = find('question');
const sourceReturn = find('source-return');
const returnInCard = find('return-card-reading');
const discardExplanation = find('remove-explanation');
const ink = new ReaderInk(pdfPage, box => reader.sourceForInk(box) ?? reader.visualSourceForInk(box),
  source => openCard(source), feedback, flashHighlight);
const roadmap = new StudyRoadmap(step => void jumpToSource(step), () => void generateRoadmap(), index => {
  readingState.routeIndex = index;
  saveState();
});
const quickQuestions = {
  role: 'Explain what this passage or marked area is doing. Say what it defines, proves, or illustrates, and why it is here. Start with a small example if that helps.',
  translate: 'Translate the selected passage faithfully, keeping variables, formulas and quantifiers.',
  hint: 'I’m stuck here. Give me one concrete next move or Socratic question, grounded in the excerpt. Leave the proof to me.'
};

const readings = [];
let highlight = null;
let highlightTimer;
let explanationMarks;
let moving = false;
let currentPage = 1;
let zoom = 1;
let selected = null;
let active = null;
let running = null;
let questionMarks = null;
let proofDocument = null;
let listedQuestions = null;
let feedbackTimer;
let selectionTimer;
let resizeTimer;
let mouseStart;
let fileSaved;
let navigation = 0;
let roadmapRequest;
let previewRoadmap = false;
let readingState = {};
let trackFrame;
let trackedPage;
let trackedRoutes;
let trackedAnchors;
let readingAnchor;
const library = installLibrary(id => void reopenPaper(id));
installPenSettings(find('reader-pen-settings'), 'tcs-reader-pen', '#327957', values => ink.setPenStyle(values));

function flashHighlight(source, duration = 1600) {
  clearTimeout(highlightTimer);
  highlight = source;
  reader.highlight(source);
  if (!source) return;
  highlightTimer = setTimeout(() => {
    highlight = null;
    reader.fadeHighlight();
    highlightTimer = setTimeout(() => reader.highlight(null), 180);
  }, duration);
}

function showStatus(message, chooseFile = false) {
  find('page-status').hidden = !message;
  find('page-status-text').textContent = t(message);
  find('choose-another-pdf').hidden = !chooseFile;
  if (message) pdfPage.hidden = true;
}

function updateToolbar() {
  const count = reader.document?.numPages;
  find('page-total').textContent = count ?? '–';
  pageInput.value = currentPage;
  pageInput.max = count ?? '';
  pageInput.disabled = !count;
  find('prev').disabled = !count || currentPage <= 1;
  find('next').disabled = !count || currentPage >= count;
  find('zoom-out').disabled = !count || zoom <= .7;
  find('zoom-in').disabled = !count || zoom >= 2;
  find('zoom-fit').disabled = !count;
  find('zoom-fit').textContent = zoom === 1 ? t('适宽') : Math.round(zoom * 100) + '%';
}

function paintReadingHint(selectable) {
  if (selectable === undefined) return;
  find('doc-hint').textContent = selectable
    ? t('Pencil 圈划后点 ✧ 提问，也可以直接选字。', 'Mark with Pencil and tap ✧, or select text to ask.')
    : t('画线或圈出图表后，点 ✧ 问这一区域。', 'Underline or circle an area, then tap ✧ to ask about it.');
}

function hidePill() {
  selectionActions.hidden = true;
  explain.hidden = true;
  selected = null;
}

async function showPage(value, scroll = false) {
  if (!reader.document) return false;
  currentPage = Math.min(reader.document.numPages, Math.max(1, Math.trunc(Number(value)) || currentPage));
  hidePill();
  ink.suspend();
  updateToolbar();
  try {
    const result = await reader.render(currentPage, zoom);
    if (!result) return false;
    showStatus('');
    paintReadingHint(result.selectable);
    void ink.mount(reader.identity, result.page);
    reader.highlight(highlight);
    paintQuestionMarks();
    paintExplanationMarks();
    updateProofEntry();
    if (scroll && pdfPage.getBoundingClientRect().top < 50) pdfPage.scrollIntoView({ block: 'start' });
    trackReading();
    return true;
  } catch (error) {
    console.warn('PDF page:', error);
    showStatus('这一页未能打开，可以尝试翻到下一页。');
    return false;
  }
}

function savedState(id) {
  try { return JSON.parse(localStorage.getItem('tcs-reader:' + id)) ?? {}; }
  catch { return {}; }
}

function saveState() {
  if (!proofDocument) return;
  try { localStorage.setItem('tcs-reader:' + proofDocument.id, JSON.stringify(readingState)); } catch {}
}

function rememberPosition() {
  if (!proofDocument || !reader.rendered || pdfPage.hidden) return;
  const visible = reader.rendered.page === currentPage;
  readingState.position = {
    page: currentPage, zoom, scroll: visible ? window.scrollY : 0, horizontal: visible ? zone.scrollLeft : 0
  };
  saveState();
}

function trackReading() {
  if (trackFrame) return;
  trackFrame = requestAnimationFrame(() => {
    trackFrame = null;
    if (!reader.rendered || pdfPage.hidden || find('reader').hidden) return;
    if (trackedPage !== reader.rendered || trackedRoutes !== roadmap.routes) {
      trackedPage = reader.rendered;
      trackedRoutes = roadmap.routes;
      trackedAnchors = new Map();
      for (const { steps } of trackedRoutes) {
        for (const step of steps) {
          if (step.page !== trackedPage.page) continue;
          const anchor = reader.findTextAnchor(step)?.rectangles[0];
          if (anchor) trackedAnchors.set(step, anchor.y + anchor.height / 2);
        }
      }
    }
    const rect = pdfPage.getBoundingClientRect();
    if (readingAnchor && (readingAnchor.step.page !== reader.rendered.page || Math.abs(readingAnchor.scroll - window.scrollY) > 6)) {
      readingAnchor = null;
    }
    const anchorY = readingAnchor && (trackedAnchors.get(readingAnchor.step) ?? readingAnchor.step.y);
    const y = anchorY ?? Math.min(1, Math.max(0, (innerHeight * .5 - rect.top) / rect.height));
    roadmap.updatePosition(reader.rendered.page, y, trackedAnchors);
  });
}

function resetReader() {
  find('sync-paper').hidden = true;
  paperSyncStatus();
  running?.controller.abort();
  roadmapRequest?.abort();
  roadmap.reset();
  previewRoadmap = false;
  ink.suspend();
  active = null;
  flashHighlight(null);
  readingAnchor = null;
  questionMarks = null;
  explanationMarks = null;
  proofDocument = null;
  closeQuestionList(false);
  paintQuestionMarks();
  questionFeedback.hidden = true;
  readings.length = 0;
  sourceReturn.hidden = true;
  card.hidden = true;
  hidePill();
  updateProofEntry();
}

function showHome(message = '') {
  navigation++;
  rememberPosition();
  resetReader();
  reader.close();
  find('reader').hidden = true;
  find('paper-home').hidden = false;
  find('home-status').hidden = !message;
  find('home-status').textContent = t(message);
  void library.refresh();
  void refreshSharedLibrary();
  window.scrollTo(0, 0);
}

async function openDocument(file, { resume = false, push = true, folderId = '' } = {}) {
  const visit = ++navigation;
  resetReader();
  currentPage = 1;
  zoom = 1;
  find('paper-home').hidden = true;
  find('reader').hidden = false;
  find('doc-title').textContent = file.name.replace(/\.pdf$/i, '');
  find('doc-hint').textContent = '';
  showStatus('正在打开 PDF…');
  window.scrollTo(0, 0);
  const loading = reader.open(file);
  updateToolbar();
  try {
    const pdf = await loading;
    if (!pdf || visit !== navigation) return;
    const id = reader.identity;
    proofDocument = { id, title: file.name.replace(/\.pdf$/i, ''), pages: pdf.numPages };
    readingState = savedState(id);
    previewRoadmap = !readingState.started;
    const savedPosition = readingState.position;
    const landing = resume && !push ? new URL(location.href) : null;
    const requestedPage = Number(landing?.searchParams.get('page'));
    const pageLink = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= pdf.numPages;
    currentPage = pageLink ? requestedPage : savedPosition?.page ?? 1;
    const position = savedPosition?.page === currentPage ? savedPosition : null;
    zoom = savedPosition?.zoom >= .7 && savedPosition.zoom <= 2 ? savedPosition.zoom : 1;
    questionMarks = new QuestionMarks(id, pdf.numPages);
    const notes = new ExplanationMarks(id, () => { if (notes === explanationMarks) paintExplanationMarks(); });
    explanationMarks = notes;
    rememberProofDocument(proofDocument);
    if (push) {
      history.pushState({ fromPaperHome: true }, '', '/?' + new URLSearchParams({ paper: id }));
      fileSaved = rememberReaderFile(id, file, folderId).then(() => library.refresh({ id, document: pdf })).catch(() => {
        feedback(t('此 PDF 未能存入文献库。', 'This PDF could not be saved to the library.'));
      });
    }
    void Promise.resolve(fileSaved).then(() => paintPaperSync(id)).catch(() => {});
    if (!(await showPage(currentPage)) || visit !== navigation) return;
    if (pageLink) {
      landing.searchParams.delete('page');
      history.replaceState(history.state, '', landing);
    }
    if (position) {
      zone.scrollLeft = position.horizontal;
      window.scrollTo(0, position.scroll);
      trackReading();
    } else {
      find('doc-title').focus({ preventScroll: true });
    }
    readingState.started = true;
    saveState();
    roadmap.begin();
    if (Array.isArray(readingState.routes)) presentRoadmap(readingState.routes);
    if (!readingState.routes?.every(route => route.titleZh && route.steps.every(step => step.titleZh && step.goalZh))) void generateRoadmap();
    trackReading();
  } catch (error) {
    if (visit !== navigation) return;
    console.warn('PDF document:', error);
    showStatus(error.name === 'PasswordException'
      ? '这份 PDF 有密码保护。请打开已解锁的副本。'
      : t('未能打开这份 PDF。', 'Could not open this PDF.'), true);
    find('choose-another-pdf').focus({ preventScroll: true });
  }
}

function presentRoadmap(routes) {
  if (routes.length && previewRoadmap) roadmap.open();
  previewRoadmap = false;
  roadmap.showRoutes(routes, true, readingState.routeIndex);
}

async function generateRoadmap() {
  if (!proofDocument || !reader.document) return;
  roadmapRequest?.abort();
  const controller = roadmapRequest = new AbortController();
  const pdf = reader.document;
  const title = proofDocument.title;
  roadmap.setStatus('正在从原文找 Setting、关键引理和主定理…');
  try {
    const excerpts = await proofEvidence(pdf, controller.signal);
    if (controller.signal.aborted) return;
    if (!excerpts.length) {
      roadmap.setStatus('这份 PDF 没有足够的可提取文字来生成路线图。');
      return;
    }
    const reply = await askCodex('roadmap', { title, excerpts }, controller.signal);
    if (controller.signal.aborted) return;
    if (reply.routes.length) {
      readingState.routes = reply.routes;
      saveState();
    }
    presentRoadmap(reply.routes);
    trackReading();
  } catch (error) {
    if (!controller.signal.aborted) roadmap.setStatus(error.message || '路线图暂时无法生成。', true);
  }
}

async function syncLocation() {
  const id = new URLSearchParams(location.search).get('paper');
  if (!id) {
    showHome();
    return;
  }
  if (proofDocument?.id === id) return;
  const visit = ++navigation;
  await fileSaved;
  const file = await getPaperFile(id).catch(() => null);
  if (visit !== navigation) return;
  if (file) await openDocument(file, { resume: true, push: false });
  else {
    history.replaceState(null, '', '/');
    showHome(t('这份 PDF 目前不在文库中。可从「最近删除」恢复，或重新上传。', 'This PDF is no longer in the library. Restore it from Recently deleted or upload it again.'));
  }
}

async function reopenPaper(id) {
  await fileSaved;
  const file = await getPaperFile(id).catch(() => null);
  if (file) await openDocument(file, { resume: true });
  else showHome(t('未能打开文献库中的这个文件。', 'This file could not be opened from the library.'));
}

const paperSyncButton = find('sync-paper');
let paperSyncMessage = '';
let oversizedSyncPaper;

function paperSyncStatus(message = '') {
  paperSyncMessage = message;
  const output = find('paper-sync-status');
  output.textContent = t(message);
  output.hidden = !message;
}

async function paintPaperSync(id) {
  if (!canSyncPaper(id) || proofDocument?.id !== id) return;
  const paper = await readPaperInfo(id);
  if (proofDocument?.id !== id || paperSyncButton.disabled) return;
  paperSyncButton.hidden = !paper || !(studySyncAvailable() || paper.shared || paper.syncRequested);
  if (!paper) return;
  const label = paper.shared ? '这篇论文已同步到 Mac' : '同步这篇论文';
  paperSyncButton.title = t(label);
  paperSyncButton.setAttribute('aria-label', t(label));
  paperSyncButton.classList.toggle('is-shared', Boolean(paper.shared));
  paperSyncStatus(oversizedSyncPaper === id ? '同步支持不超过 64 MB 的 PDF' :
    paper.shared ? '这篇论文已同步到 Mac' : paper.syncRequested ? '论文在此设备，等待同步到 Mac' : '');
}

async function refreshSharedLibrary() {
  try {
    if (await syncLibrary()) await library.refresh();
    await paintPaperSync(proofDocument?.id);
    await flushSharedProofNotes();
  } catch {}
}

paperSyncButton.addEventListener('click', async () => {
  const id = proofDocument?.id;
  if (!canSyncPaper(id)) return;
  paperSyncButton.disabled = true;
  paperSyncStatus('同步到 Mac 中…');
  try {
    await fileSaved;
    await enablePaperSync(id);
    await syncProofNotes(id);
  } catch {}
  finally {
    paperSyncButton.disabled = false;
    void paintPaperSync(proofDocument?.id).catch(() => {});
  }
});
window.addEventListener('paper-sync-error', event => {
  if (event.detail.status === 413) oversizedSyncPaper = event.detail.id;
});

function updateProofEntry() {
  const entry = find('voice-entry');
  entry.hidden = !proofDocument;
  if (!proofDocument) return;
  const query = new URLSearchParams({ doc: proofDocument.id, pages: String(proofDocument.pages), page: String(currentPage) });
  entry.href = '/voice.html?' + query;
}

function positionPill() {
  if (mouseStart) return;
  const source = reader.selection();
  if (!source || source.anchor.bottom < 40 || source.anchor.top > innerHeight) {
    hidePill();
    return;
  }
  selected = source;
  ink.hidePin();
  const alreadySaved = Boolean(questionMarks?.find(source));
  saveSelection.disabled = !questionMarks || alreadySaved;
  saveSelection.textContent = t(alreadySaved ? '已记下' : '先记个问号');
  explain.hidden = false;
  selectionActions.hidden = false;
  const { width, height } = selectionActions.getBoundingClientRect();
  const { left, top, bottom } = source.anchor;
  const y = bottom + height + 9 > innerHeight ? top - height - 8 : bottom + 7;
  selectionActions.style.left = Math.max(8, Math.min(left, innerWidth - width - 8)) + 'px';
  selectionActions.style.top = Math.max(46, y) + 'px';
}

function schedulePill() {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(positionPill, 110);
}

function paintSaveButton() {
  const saved = active && questionMarks?.find(active);
  saveActiveQuestion.hidden = !active?.quote || !questionMarks;
  saveActiveQuestion.disabled = Boolean(saved);
  saveActiveQuestion.textContent = t(saved ? '已记下' : '先记个问号');
  questionInput.placeholder = t(saved ? '先写下问题，稍后再问' : '你想问这段什么？');
}

function paintQuestionMarks() {
  const items = questionMarks?.all() ?? [];
  questionsButton.hidden = !items.length;
  questionsButton.textContent = t('问号') + ' ' + items.length;
  const page = reader.rendered;
  if (page) {
    renderQuestionPins(page.questionRail, items.filter(item => item.page === page.page),
      pdfPage.offsetHeight, openSavedQuestion, openQuestionList);
  }
  if (!questionsPanel.hidden) {
    const visible = listedQuestions ? items.filter(item => listedQuestions.has(item.id)) : items;
    renderQuestionList(questionsList, visible, openSavedQuestion, removeSavedQuestion);
    find('question-list-empty').hidden = Boolean(visible.length);
  }
}

function paintExplanationMarks() {
  const page = reader.rendered;
  if (page) explanationMarks?.paint(page.explanationRail, page.page, pdfPage.offsetHeight,
    note => openCard(note, note));
}

async function removeExplanation(note) {
  const notes = explanationMarks;
  if (notes?.find(active)?.id === note.id) {
    running?.controller.abort();
    closeCard(false);
    active = null;
    flashHighlight(null);
  }
  for (const previous of readings) {
    if (notes?.find(previous.active)?.id !== note.id) continue;
    previous.active = null;
    previous.cardOpen = false;
  }
  try {
    await notes?.remove(note);
    if (notes === explanationMarks) pageInput.focus({ preventScroll: true });
  } catch {
    feedback(t('未能移除解释。', 'Could not remove the explanation.'));
  }
}

function focusPassage() {
  const id = explanationMarks?.find(active)?.id;
  const markers = reader.rendered?.explanationRail.children ?? [];
  const marker = [...markers].find(item => item.dataset.explanationId === id);
  (marker?.querySelector('.explanation-pin') ?? pageInput).focus({ preventScroll: true });
}

function feedback(message) {
  clearTimeout(feedbackTimer);
  questionFeedback.textContent = t(message);
  questionFeedback.hidden = false;
  feedbackTimer = setTimeout(() => { questionFeedback.hidden = true; }, 2200);
}

function openQuestionList(items) {
  listedQuestions = items ? new Set(items.map(item => item.id)) : null;
  card.hidden = true;
  sourceReturn.hidden = true;
  questionsPanel.hidden = false;
  questionsButton.setAttribute('aria-expanded', 'true');
  paintQuestionMarks();
  find('question-list-title').focus({ preventScroll: true });
}

function closeQuestionList(restore = true) {
  if (questionsPanel.hidden) return;
  questionsPanel.hidden = true;
  listedQuestions = null;
  questionsButton.setAttribute('aria-expanded', 'false');
  if (!restore) return;
  sourceReturn.hidden = !readings.length;
  (questionsButton.hidden ? pageInput : questionsButton).focus({ preventScroll: true });
}

async function openSavedQuestion(item) {
  if (moving) return;
  const documentId = reader.documentId;
  const fromList = !questionsPanel.hidden;
  const previous = fromList ? captureReading(questionsButton) : null;
  moving = true;
  try {
    if (reader.rendered?.page !== item.page && !(await showPage(item.page))) return;
    if (documentId !== reader.documentId || item.page !== reader.rendered?.page) return;
    if (previous) readings.push(previous);
    openCard({ ...item, questionMarkId: item.id });
    if (fromList) {
      find('source-arrival').textContent = pageLabel(item.page);
      const mark = pdfPage.querySelector('.pdf-mark');
      mark?.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  } finally {
    moving = false;
  }
}

function removeSavedQuestion(item) {
  if (!questionMarks?.remove(item.id)) {
    feedback('问号暂时无法移除');
    return;
  }
  paintQuestionMarks();
  paintSaveButton();
  const next = questionsList.querySelector('.question-list-entry') || find('close-questions');
  next.focus({ preventScroll: true });
  feedback('问号已移除');
}

function rememberQuestion(source, draft) {
  const item = questionMarks?.save(source, draft);
  if (!item) {
    feedback('浏览器暂时无法保存问号');
    return false;
  }
  paintQuestionMarks();
  feedback('已记下。想问时，点行边的问号。');
  return item;
}

function showAnswer(label, content, note) {
  answer.replaceChildren();
  if (label) {
    const heading = document.createElement('p');
    heading.className = 'answer-label';
    heading.textContent = t(label);
    answer.append(heading);
  }
  if (content) {
    const copy = document.createElement('div');
    copy.className = 'reading-copy';
    writeReadingCopy(copy, content);
    answer.append(copy);
  }
  if (note) {
    const footer = document.createElement('p');
    footer.className = 'answer-note';
    footer.textContent = t(note);
    answer.append(footer);
  }
}

function localizedAnswer(answer) {
  return typeof answer === 'string' ? answer : answer?.[uiLanguage()] ?? '';
}

function paintCard() {
  if (!active) return;
  const original = find('quote');
  original.textContent = active.imageArea ? t('已选中划线附近的页面区域', 'Selected area near your mark') : active.quote;
  find('line-source').textContent = (active.origin === 'ink' ? t('批注选区', 'Annotation') : t('原文', 'Source')) + ' · ' + pageLabel(active.page);
  find('agent-title').textContent = t('问这段');
  paintSaveButton();
  returnInCard.hidden = !readings.length;
  discardExplanation.hidden = !explanationMarks?.find(active);
  const unavailable = active.quote.length > 550;
  form.hidden = unavailable;
  readingPrompts.hidden = unavailable;
  for (const prompt of readingPrompts.querySelectorAll('button')) prompt.disabled = running?.entry === active;
  if (unavailable) showAnswer('', t('选一句或一小段即可。请把选区缩短到 550 字符以内。'));
  else if (active.result) showAnswer('Codex 助教', localizedAnswer(active.result), '生成内容请对照原文核验。');
  else if (active.progress) showAnswer('Codex 助教', t(active.progress));
  else if (active.error) showAnswer('Codex 助教', t(active.error));
  else showAnswer('', '');
  agentButton.hidden = unavailable || !active.question || !active.error;
  agentButton.textContent = t('重试回答');
}

function openCard(source, note) {
  running?.controller.abort();
  const saved = source.quote && questionMarks?.find(source);
  const explanation = note ?? explanationMarks?.find(source);
  active = {
    ...source, question: explanation?.question ?? '', result: explanation?.result, explanationId: explanation?.id,
    questionMarkId: saved?.id
  };
  closeQuestionList(false);
  roadmap.close();
  window.getSelection()?.removeAllRanges();
  hidePill();
  card.hidden = false;
  sourceReturn.hidden = true;
  questionInput.value = saved?.draft ?? '';
  if (!active.imageArea) flashHighlight(active);
  paintCard();
  card.scrollTop = 0;
  find('agent-title').focus({ preventScroll: true });
}

function closeCard(focus = true) {
  if (card.hidden) return;
  card.hidden = true;
  sourceReturn.hidden = !readings.length;
  if (focus && active) {
    if (readings.length) find('return-reading').focus({ preventScroll: true });
    else focusPassage();
  }
}

function captureReading(focusTarget) {
  return {
    page: reader.rendered?.page ?? currentPage, zoom, scroll: window.scrollY, horizontal: zone.scrollLeft,
    active, cardOpen: !card.hidden, readingAnchor, focusTarget, arrival: find('source-arrival').textContent
  };
}

async function jumpToSource(step) {
  if (moving || !proofDocument) return;
  const documentId = reader.documentId;
  const previous = captureReading(roadmap.trigger);
  moving = true;
  card.hidden = true;
  flashHighlight(null);
  try {
    if (reader.rendered?.page !== step.page && !(await showPage(step.page))) return;
    if (documentId !== reader.documentId) return;
    readings.push(previous);
    flashHighlight(reader.findTextAnchor(step), 2200);
    const mark = pdfPage.querySelector('.pdf-citation');
    if (mark) mark.scrollIntoView({ block: 'center', inline: 'nearest' });
    else {
      const rect = pdfPage.getBoundingClientRect();
      window.scrollTo(0, window.scrollY + rect.top + step.y * rect.height - innerHeight / 2);
    }
    readingAnchor = { step, scroll: window.scrollY };
    const status = pageLabel(step.page) + (mark ? ' · ' + roadmapText(step, 'title') : t(' · 附近段落', ' · Nearby passage'));
    find('source-arrival').textContent = status;
    find('announcement').textContent = t('已到达 ', 'Opened ') + status;
    sourceReturn.hidden = false;
    find('return-reading').focus({ preventScroll: true });
    trackReading();
  } finally {
    moving = false;
  }
}

async function returnToReading() {
  if (!readings.length || moving) return;
  const previous = readings.at(-1);
  const documentId = reader.documentId;
  moving = true;
  try {
    const resize = previous.zoom !== zoom;
    zoom = previous.zoom;
    if ((resize || reader.rendered?.page !== previous.page) && !(await showPage(previous.page))) return;
    if (documentId !== reader.documentId) return;
    readings.pop();
    active = previous.active;
    readingAnchor = previous.readingAnchor;
    flashHighlight(null);
    zone.scrollLeft = previous.horizontal;
    window.scrollTo(0, previous.scroll);
    card.hidden = !previous.cardOpen;
    sourceReturn.hidden = !readings.length || !card.hidden;
    find('source-arrival').textContent = previous.arrival;
    if (!card.hidden && active) paintCard();
    (previous.focusTarget?.isConnected && !previous.focusTarget.hidden ? previous.focusTarget : roadmap.trigger)
      .focus({ preventScroll: true });
    find('announcement').textContent = t('已返回原来的阅读位置');
    trackReading();
  } finally {
    moving = false;
  }
}

async function askAgent(entry) {
  if (!entry || entry === running?.entry) return;
  running?.controller.abort();
  const request = { entry, controller: new AbortController() };
  running = request;
  entry.error = '';
  entry.progress = '正在结合原文准备解释…';
  paintCard();
  try {
    const { quote, context, question, page, previous } = entry;
    const id = proofDocument?.id;
    const picture = entry.imageArea ? await reader.imageForSource(entry) : '';
    if (entry.imageArea && !picture) throw new Error('未能读取划线区域。');
    const memory = await relevantMemory(id, question + ' ' + quote);
    const images = picture ? [{ page, data: picture }] : undefined;
    entry.result = await askCodex('read', { quote, context, question, page, previous, bilingual: true, memory, images }, request.controller.signal);
    const explanation = localizedAnswer(entry.result);
    if (!request.controller.signal.aborted && explanation) {
      const note = await explanationMarks?.remember(entry, request.controller.signal).catch(() => {
        if (active === entry) feedback(t('未能保存这条解释。', 'Could not save this explanation.'));
      });
      if (!request.controller.signal.aborted) rememberExchange(id, 'reading', question, explanation, note?.id);
    }
  } catch (error) {
    if (!request.controller.signal.aborted) entry.error = error.message || 'Codex 暂时未能回答。';
  } finally {
    entry.progress = '';
    if (running === request) running = null;
    paintCard();
  }
}

find('upload').addEventListener('click', () => input.click());
find('choose-another-pdf').addEventListener('click', () => input.click());
input.addEventListener('change', () => {
  const file = input.files[0];
  input.value = '';
  if (file) void openDocument(file, { folderId: library.folderId() });
});
find('back-home').addEventListener('click', () => {
  if (history.state?.fromPaperHome) history.back();
  else {
    history.replaceState(null, '', '/');
    showHome();
  }
});
find('voice-entry').addEventListener('click', async event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const href = event.currentTarget.href;
  rememberPosition();
  await fileSaved;
  location.assign(href);
});
find('return-reading').addEventListener('click', () => void returnToReading());
window.addEventListener('popstate', () => void syncLocation());
window.addEventListener('pagehide', rememberPosition);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) rememberPosition();
  else void refreshSharedLibrary();
});
window.addEventListener('online', () => void refreshSharedLibrary());
window.addEventListener('pageshow', event => { if (event.persisted) void refreshSharedLibrary(); });
setInterval(() => { if (!document.hidden) void refreshSharedLibrary(); }, 12000);
function submitQuestion(question) {
  if ((!active?.quote && !active?.imageArea) || running?.entry === active) return;
  if (!question) return;
  if (active.result && active.question) active.previous = { question: active.question, answer: localizedAnswer(active.result).slice(0, 900) };
  active.question = question;
  active.result = '';
  active.error = '';
  void askAgent(active);
}
form.addEventListener('submit', event => {
  event.preventDefault();
  submitQuestion(questionInput.value.trim());
});
for (const button of readingPrompts.querySelectorAll('[data-reading-prompt]')) {
  button.addEventListener('click', () => submitQuestion(quickQuestions[button.dataset.readingPrompt]));
}
find('prev').addEventListener('click', () => void showPage(currentPage - 1, true));
find('next').addEventListener('click', () => void showPage(currentPage + 1, true));
pageInput.addEventListener('change', () => void showPage(pageInput.value, true));
pageInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') pageInput.blur();
});
find('zoom-out').addEventListener('click', () => {
  zoom = Math.max(.7, Math.round((zoom - .15) * 100) / 100);
  void showPage(currentPage);
});
find('zoom-in').addEventListener('click', () => {
  zoom = Math.min(2, Math.round((zoom + .15) * 100) / 100);
  void showPage(currentPage);
});
find('zoom-fit').addEventListener('click', () => {
  zoom = 1;
  void showPage(currentPage);
});
pdfPage.addEventListener('pointerdown', event => {
  if (ink.accepts(event) && event.button === 0) {
    window.getSelection()?.removeAllRanges();
    ink.hidePin();
    hidePill();
  } else if (event.pointerType === 'mouse' && !event.target.closest('button, a')) {
    mouseStart = { x: event.clientX, y: event.clientY };
    hidePill();
  }
});
window.addEventListener('pointerup', event => {
  const start = mouseStart;
  mouseStart = null;
  if (start) {
    requestAnimationFrame(() => reader.keepHorizontalSelection(start, { x: event.clientX, y: event.clientY }));
  }
  schedulePill();
});
window.addEventListener('pointercancel', () => {
  mouseStart = null;
  schedulePill();
});
document.addEventListener('selectionchange', schedulePill);
window.addEventListener('scroll', () => {
  schedulePill();
  trackReading();
}, { passive: true, capture: true });
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => void showPage(currentPage), 180);
});
selectionActions.addEventListener('pointerdown', event => {
  if (event.pointerType === 'mouse') event.preventDefault();
});
explain.addEventListener('click', () => {
  if (selected) openCard(selected);
});
saveSelection.addEventListener('click', event => {
  if (!selected || !rememberQuestion(selected)) return;
  window.getSelection()?.removeAllRanges();
  hidePill();
  if (event.detail === 0) questionsButton.focus({ preventScroll: true });
});
saveActiveQuestion.addEventListener('click', () => {
  if (!active?.quote) return;
  const item = rememberQuestion(active, questionInput.value);
  if (item) {
    active.questionMarkId = item.id;
    paintSaveButton();
  }
});
questionInput.addEventListener('input', () => {
  const id = active?.questionMarkId;
  if (id && questionMarks?.items.has(id) && !questionMarks.update(id, questionInput.value)) {
    feedback('这次改动暂未保存');
  }
});
questionsButton.addEventListener('click', () => {
  if (questionsPanel.hidden) openQuestionList();
  else closeQuestionList();
});
find('close-questions').addEventListener('click', () => closeQuestionList());
window.addEventListener('storage', event => {
  if (!questionMarks || (event.key && !event.key.startsWith(questionMarks.prefix))) return;
  questionMarks.reload();
  paintQuestionMarks();
  paintSaveButton();
});
find('close-card').addEventListener('click', () => closeCard());
agentButton.addEventListener('click', () => void askAgent(active));
locate.addEventListener('click', async () => {
  if (!active || moving) return;
  const source = active;
  const previous = captureReading(locate);
  moving = true;
  try {
    if (reader.rendered?.page !== source.page && !(await showPage(source.page))) return;
    if (active !== source) return;
    readings.push(previous);
    closeCard(false);
    flashHighlight({ ...source, citation: true }, 2200);
    const mark = pdfPage.querySelector('.pdf-mark');
    (mark || pdfPage).scrollIntoView({ block: 'center', inline: 'nearest' });
    find('source-arrival').textContent = pageLabel(source.page);
    find('return-reading').focus({ preventScroll: true });
    find('announcement').textContent = t('已定位原文', 'Found in PDF') + ' · ' + pageLabel(source.page);
  } finally {
    moving = false;
  }
});
returnInCard.addEventListener('click', () => void returnToReading());
discardExplanation.addEventListener('click', () => {
  const note = active && explanationMarks?.find(active);
  if (note) void removeExplanation(note);
});
for (const event of ['pointerdown', 'keydown', 'wheel']) {
  window.addEventListener(event, () => { previewRoadmap = false; }, { capture: true, passive: true });
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (!questionsPanel.hidden) closeQuestionList();
  else if (!card.hidden) closeCard();
  else if (!roadmap.panel.hidden) roadmap.close(true);
  else ink.hidePin();
});
installStudyMusic();
installSettings(() => proofDocument?.id);
window.addEventListener('study-language', () => {
  updateToolbar();
  paintReadingHint(reader.rendered?.selectable);
  if (active) paintCard();
  if (reader.rendered) pdfPage.setAttribute('aria-label', 'PDF · ' + pageLabel(reader.rendered.page));
  paintQuestionMarks();
  paintExplanationMarks();
  paperSyncStatus(paperSyncMessage);
  void paintPaperSync(proofDocument?.id).catch(() => {});
  if (!selectionActions.hidden) positionPill();
});
find('upload').disabled = false;
void syncLocation();
void refreshSharedLibrary();
