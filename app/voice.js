import { ranges } from '/voice-proof.js';
import { ProofInk } from '/voice-ink.js';
import { BoardCorrections, captureBoardReview, sameProofRow } from '/board-review.js';
import { ProofSpeech } from '/voice-speech.js';
import { TutorSketch } from '/tutor-sketch.js';
import { installMeetingResults } from '/meeting-results.js';
import { askCodex, codexStatus } from '/agent.js';
import { getProofDocument, listProofNotes, listBoardMaterials, myersonDocument, readPaperInfo, saveProofNote } from '/proof-notes.js';
import { canSyncPaper, getPaperFile, syncLibrary, syncProofNotes } from '/study-sync.js';
import { exportProofNote } from '/export-proof-note.js';
import { readSourcePaper, relevantBoardPassages } from '/board-materials.js';
import { createMaterialsPanel } from '/materials-panel.js';
import { installSettings } from '/study-settings.js';
import { installPenSettings } from '/pen-settings.js';
import { pageLabel, t, uiLanguage } from '/i18n.js';
import { memoryGeneration, relevantMemory, rememberExchange } from '/study-memory.js';

const find = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const documentInfo = getProofDocument(params);
const isMyerson = documentInfo.id === myersonDocument.id;
const setup = find('practice-setup');
const rangeInput = find('proof-range');
const goalInput = find('proof-goal');
const practice = find('proof-practice');
const microphone = find('microphone');
const voiceReply = find('voice-reply');
const undo = find('undo-stroke');
const fingerMode = find('finger-mode');
const caption = find('proof-caption');
const captionSource = find('caption-source');
const recallCaption = find('recall-caption');
const clearCorrections = find('clear-corrections');
const corrections = new BoardCorrections(find('tutor-corrections'));
const sketch = new TutorSketch(find('tutor-sketch'));
const meetingResults = installMeetingResults(persist);
const textForm = find('proof-turn');
const modelState = find('model-state');
const modelAction = find('model-action');
const modelActionLabels = { cancel: '取消等待', skip: '跳过板书', retry: '重试' };
const genericHints = ['I am stuck on my proof goal. Please give me one hint.', '我卡在这个证明目标了，请给我一步提示。'];
let lastPresetGoal = '';
const sessions = new Map();
const savedNotes = new Map();
let session;
let currentCitation;
let readAloud = true;
let everListened = false;
let captionTimer;
let inkReviewTimer;
let coaching;
let tutorReady;
let macTranscription = false;
let speechStatus = '';
let tutorStatus = '';
let saveStatus = '';
let paperShared = false;
let noteSyncTimer;
const materialsPanel = createMaterialsPanel(() => session, async (board, files) => {
  const removed = board.materials.some(material => !files.some(file => file.id === material.id));
  if (!await persist(board, files)) throw new Error('Could not save board materials');
  board.materials = files;
  board.materialsKey = crypto.randomUUID();
  if (board === session) {
    cancelReview(coaching);
    setTutorStatus('');
    if (removed) {
      coaching.lastAnswer = '';
      coaching.lastQuestion = '';
    }
    const stillAvailable = citation => citation && (citation.fileId === board.sourcePaper?.id ||
      files.some(file => file.id === citation.fileId));
    if (!stillAvailable(currentCitation)) paintCitation();
    if (coaching.lastCaption && !stillAvailable(coaching.lastCaption.citation)) coaching.lastCaption.citation = undefined;
  }
});
void codexStatus().then(({ available, transcription }) => {
  tutorReady = available;
  macTranscription = transcription === true;
  if (session && !practice.hidden) {
    microphone.disabled = !speech.available;
    voiceReply.disabled = !speech.canSpeak;
  }
  if (!available && session && !practice.hidden) modelReady();
});

const ink = new ProofInk(find('writing-board'), changed => {
  undo.disabled = !ink.drawing.undo.length;
  find('board-placeholder').hidden = Boolean(ink.drawing.strokes.length);
  if (changed && session) {
    corrections.prune(ink);
    updateCircleAnchors();
    scheduleInkReview();
    session.finished = false;
    paintFinish();
    void persist(session);
  }
});
const penSettings = installPenSettings(find('board-pen-settings'), 'tcs-board-pen', '#28372f', ({ color, size }) => {
  ink.color = color;
  ink.size = size;
  paintTools();
});
const appleTablet = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
ink.fingerWriting = !appleTablet;
fingerMode.hidden = !navigator.maxTouchPoints;
try {
  const savedFingerMode = localStorage.getItem('proof-finger-writing');
  if (savedFingerMode !== null) ink.fingerWriting = savedFingerMode === 'true';
} catch {}

for (const type of ['gesturestart', 'gesturechange', 'touchstart', 'touchmove']) {
  document.addEventListener(type, event => {
    if (!document.body.classList.contains('is-writing') || (event.touches && event.touches.length < 2)) return;
    if (event.cancelable) event.preventDefault();
    ink.cancelFinger();
  }, { capture: true, passive: false });
}

const speech = new ProofSpeech({
  audioOnMac: () => macTranscription,
  onTurn: (utterance, language) => followProof(utterance, { language }),
  onState(message, armed) {
    if (!armed && microphone.getAttribute('aria-pressed') === 'true') {
      clearTimeout(inkReviewTimer);
      cancelReview(coaching);
      setTutorStatus('');
    }
    microphone.setAttribute('aria-pressed', String(armed));
    paintMicrophone(armed);
    find('replay-caption').hidden = !armed || !speech.canSpeak;
    setSpeechStatus(message);
  },
  aloud: () => readAloud
});

function hideCaption() {
  clearTimeout(captionTimer);
  caption.hidden = true;
  find('caption-support').textContent = '';
  find('caption-text').textContent = '';
  paintCitation();
  recallCaption.hidden = !coaching?.lastCaption;
}

function paintReplyCaption(view) {
  clearTimeout(captionTimer);
  caption.classList.toggle('near-top', view.nearTop);
  find('caption-support').textContent = view.support;
  find('caption-text').textContent = view.text;
  find('caption-text').parentElement.lang = view.language;
  paintCitation(view.citation);
  find('replay-caption').hidden = !speech.armed || !speech.canSpeak;
  recallCaption.hidden = true;
  caption.hidden = false;
}

function paintMicrophone(armed) {
  const label = t(armed ? '暂停对话' : everListened ? '继续对话' : '开始对话');
  microphone.title = label;
  find('mic-text').textContent = label;
  microphone.querySelector('use').setAttribute('href', armed ? '#i-pause' : '#i-mic');
}

function paintCitation(citation) {
  currentCitation = citation;
  captionSource.hidden = !citation;
  captionSource.textContent = citation ? citation.name + (citation.page ? ' · ' + pageLabel(citation.page) : '') : '';
}

function resetTutor(keepDrawing = false) {
  clearTimeout(inkReviewTimer);
  cancelReview(coaching);
  coaching = { history: [], dialogue: [], questions: [], drill: false, pending: null, requested: null, running: false, active: null, retry: null,
    lastQuestion: '', lastAnswer: '', lastReply: '', lastReplyAt: -Infinity };
  setTutorStatus('');
  hideCaption();
  if (!keepDrawing) {
    sketch.clear();
    corrections.clear();
    clearCorrections.hidden = true;
  }
}

function recordMeetingTurn(state, role, text) {
  if (!text) return;
  state.dialogue.push({ role, text: text.slice(0, 280) });
  if (state.dialogue.length > 24) state.dialogue.shift();
}

function updateCircleAnchors() {
  session.circles = corrections.anchors(ink);
  clearCorrections.hidden = !corrections.rows.length;
}

function setTutorStatus(message, action = '') {
  tutorStatus = message;
  const text = t(message);
  if (modelState.textContent !== text) modelState.textContent = text;
  modelAction.dataset.action = action;
  modelAction.textContent = t(modelActionLabels[action] ?? '');
  modelAction.hidden = !action;
}

function setSpeechStatus(message) {
  speechStatus = message;
  find('speech-state').textContent = t(message);
}

function setSaveStatus(message) {
  saveStatus = message;
  find('save-state').textContent = message === '已随文献保存' && documentInfo.standalone
    ? t('已保存到此浏览器', 'Saved in this browser') : t(message);
}

function cancelReview(state) {
  if (!state) return;
  state.pending = null;
  state.requested = null;
  state.retry = null;
  state.active?.abort();
}

function modelReady() {
  if (tutorReady) return true;
  setTutorStatus(tutorReady === undefined ? '正在检查 Codex 连接…' : '请在运行 Codex 的 Mac 上打开本地预览以使用导师。');
  return false;
}

function showCoachReply(reply, state, passages, heardLanguage, snapshot) {
  const { support = '', question = '', answer = '', visual } = reply;
  const row = snapshot?.rows.find(item => item.id === reply.issueLine);
  if (reply.issueLine && (!corrections.current(row, ink) || corrections.marked(row))) return null;
  const replyText = answer || [support, question].join(' ').trim();
  const now = performance.now();
  if (replyText === state.lastReply && now - state.lastReplyAt < 12000 &&
      (!row || sameProofRow(state.lastCorrection, row))) return null;
  if (typeof reply.drill === 'boolean') state.drill = reply.drill;
  if (question || !state.drill) state.lastQuestion = question;
  if (question) state.questions.push(question);
  if (answer) state.lastAnswer = answer;
  recordMeetingTurn(state, 'teacher', replyText);
  state.lastReply = replyText;
  state.lastCorrection = row;
  state.lastReplyLanguage = reply.language || heardLanguage || (/\p{Script=Han}/u.test(replyText) ? 'zh' : 'en');
  state.lastReplyAt = now;
  if (row) {
    corrections.add(row);
    updateCircleAnchors();
    void persist(session);
  }
  const point = ink.drawing.strokes.at(-1)?.points?.at(-1);
  const view = state.lastCaption = {
    support, text: answer || question, language: state.lastReplyLanguage,
    nearTop: !visual && (row ? row.bottom > .62 : sketch.figure.hidden && point?.y > .68),
    citation: passages.find(passage => passage.id === reply.citation)
  };
  paintReplyCaption(view);
  const words = replyText.split(/\s+/).length;
  captionTimer = setTimeout(hideCaption, Math.min(answer ? 30000 : 12000, Math.max(6500, words * 370 + 1200)));
  let audioStarted = false;
  let startSketch;
  const audioRequested = speech.speakReply(replyText, false, () => {
    audioStarted = true;
    startSketch?.();
  }, state.lastReplyLanguage);
  function addVisual(plan, revise) {
    if (!plan) return;
    caption.classList.remove('near-top');
    session.diagram = plan;
    startSketch = sketch.prepare(plan, revise);
    void persist(session);
    if (audioRequested && !audioStarted) setTimeout(startSketch, 1500);
    else startSketch();
  }
  addVisual(visual, reply.revise);
  return {
    complete(item) {
      view.citation = passages.find(passage => passage.id === item.citation);
      if (!caption.hidden) paintCitation(view.citation);
      if (item.visual && item.visual !== visual) addVisual(item.visual, item.revise);
    }
  };
}

function followProof(utterance, { typed = false, hint = false, language = '' } = {}) {
  const step = utterance.trim().slice(0, 500);
  if (!session || !step || !tutorReady) return;
  if (session.finished) {
    session.finished = false;
    paintFinish();
    void persist(session);
  }
  clearTimeout(inkReviewTimer);
  const current = coaching;
  if (current.checkingInk) current.active?.abort();
  if (language) current.heardLanguage = language;
  const earlier = current.history.slice(-3);
  if (!hint || !genericHints.includes(step)) {
    current.history = [...earlier, step].slice(-3);
    recordMeetingTurn(current, 'student', step);
  }
  queueReview(current, session, { earlier, step, hint, typed, language });
}

function scheduleInkReview(delay = 3800) {
  clearTimeout(inkReviewTimer);
  if (!speech.armed || !tutorReady || !session || !ink.drawing.strokes.length) return;
  const board = session;
  const state = coaching;
  inkReviewTimer = setTimeout(() => {
    if (!speech.armed || session !== board || coaching !== state || board.finished ||
        state.reviewedInk === ink.drawing.strokes) return;
    if (state.running || ink.gesture || speechStatus !== '正在听' || !textForm.hidden) {
      scheduleInkReview(1600);
      return;
    }
    queueReview(state, board, { step: '', earlier: state.history.slice(-3), language: state.heardLanguage || uiLanguage(), inkOnly: true });
  }, delay);
}

function queueReview(state, board, turn, priority = turn.typed || turn.hint) {
  state.retry = null;
  if (priority) {
    state.requested = turn;
    state.pending = null;
    state.active?.abort();
  } else {
    state.pending = turn;
  }
  if (!state.running) void reviewSteps(state, board);
}

async function reviewSteps(state, board) {
  state.running = true;
  try {
    while (state === coaching && (state.requested || state.pending)) {
      const turn = state.requested ?? state.pending;
      if (state.requested) state.requested = null;
      else state.pending = null;
      const { step, earlier, hint, typed, language, inkOnly } = turn;
      state.checkingInk = inkOnly;
      const controller = state.active = new AbortController();
      const isCurrent = () => state === coaching && !controller.signal.aborted;
      const receipt = hint ? t('已请求提示', 'Hint requested') : t(typed ? '已送出' : '已听到', typed ? 'Sent ' : 'Heard ') + '“' + step.slice(0, 48) + (step.length > 48 ? '…”' : '”');
      if (!inkOnly) setTutorStatus(receipt, 'cancel');
      let presented;
      const waiting = !inkOnly && setTimeout(() => {
        if (isCurrent() && !presented) setTutorStatus(t('可以继续写', 'Keep writing') + ' · ' + receipt, 'cancel');
      }, 4000);
      try {
        await Promise.all([board.materialsReady, board.sourceReady]);
        if (!isCurrent()) continue;
        const references = board.sourcePaper ? [...board.materials, board.sourcePaper] : board.materials;
        const passages = relevantBoardPassages(references, { goal: board.goal, step, earlier, hint });
        const memory = await relevantMemory(documentInfo.id, step + ' ' + board.goal);
        if (!isCurrent()) continue;
        const context = board.materialsKey + ':' + memoryGeneration();
        if (state.context !== context) {
          state.context = context;
          state.thread = board.id + ':' + crypto.randomUUID();
        }
        const snapshot = captureBoardReview(ink);
        if (inkOnly && (!snapshot?.latest || snapshot.strokes === state.reviewedInk)) continue;
        state.reviewedInk = snapshot?.strokes;
        const canPresent = reply => isCurrent() && reply && (reply.answer || hint || !state.pending) &&
          (!reply.issueLine || (speechStatus !== '正在转写…' && (!inkOnly || snapshot.strokes === ink.drawing.strokes)));
        const reply = await askCodex('proof', {
          board: state.thread, scope: board.scope, goal: board.goal,
          lastQuestion: state.lastQuestion, lastAnswer: state.lastAnswer, step, earlier, hint, language, memory, drill: state.drill,
          turn: inkOnly ? 'ink' : typed ? 'typed' : 'spoken',
          previousVisual: board.diagram,
          ...(snapshot ? { images: [snapshot.image], lineIds: snapshot.rows.map(row => row.id),
            activeLine: snapshot.latest, markedLine: snapshot.rows.find(row => sameProofRow(corrections.rows.at(-1), row))?.id } : {}),
          materials: passages.map(({ id, name, page, text }) => ({ id, name: name.slice(0, 150), page, text }))
        }, controller.signal, early => {
          if (!canPresent(early)) return;
          presented = showCoachReply(early, state, passages, language, snapshot);
          if (presented) setTutorStatus('已收到导师回复', early.answer ? 'skip' : '');
        });
        if (!isCurrent()) continue;
        if (presented && reply) presented.complete(reply);
        else if (canPresent(reply)) presented = showCoachReply(reply, state, passages, language, snapshot);
        if (presented && step && reply) rememberExchange(documentInfo.id, 'proof', step, reply.answer || [reply.support, reply.question].join(' ').trim());
        if (hint && !reply) {
          state.retry = turn;
          setTutorStatus('这次没有收到提示', 'retry');
        } else {
          setTutorStatus(typed && !reply ? '已读，可以继续写' : '');
        }
      } catch (error) {
        if (!isCurrent() || inkOnly) continue;
        if (presented) setTutorStatus('已收到口头回复，后续内容未完成。');
        else {
          state.retry = turn;
          setTutorStatus(error.message || '导师回复中断', 'retry');
        }
      } finally {
        clearTimeout(waiting);
        state.active = null;
        state.checkingInk = false;
      }
    }
  } finally {
    state.running = false;
  }
}

function paintTools() {
  for (const tool of document.querySelectorAll('[data-tool]')) {
    tool.setAttribute('aria-pressed', String(tool.dataset.tool === ink.tool));
  }
  for (const swatch of document.querySelectorAll('[data-color]')) {
    swatch.setAttribute('aria-pressed', String(swatch.dataset.color === ink.color));
  }
  find('tool-hint').hidden = ink.tool !== 'lasso';
  fingerMode.setAttribute('aria-pressed', String(ink.fingerWriting));
  fingerMode.title = t(ink.fingerWriting ? '手指可写' : 'Pencil 优先');
  find('writing-board').dataset.tool = ink.tool;
}

function paintFinish() {
  find('finish-board').hidden = Boolean(session?.finished);
  find('export-note').hidden = !session?.finished;
  find('review-meeting').hidden = !session?.recap;
}

function noteRecord(item) {
  return {
    id: item.id, documentId: documentInfo.id, scope: item.scope,
    title: documentInfo.title, goal: item.goal, from: item.from, to: item.to, rangeLabel: rangeLabel(item.scope, item.from, item.to),
    strokes: (item === session && ink.gesture?.before) || item.drawing.strokes,
    tutor: { circles: item.circles, diagram: item.diagram, ...(item.recap ? { recap: item.recap } : {}) },
    finished: item.finished, updated: Date.now()
  };
}

async function persist(item, files) {
  const update = noteRecord(item);
  const revision = item.revision = (item.revision ?? 0) + 1;
  if (!files) savedNotes.set(item.id, update);
  if (item === session) setSaveStatus('保存中…');
  try {
    await saveProofNote(update, files);
    if (files && revision === item.revision) savedNotes.set(item.id, update);
    item.persisted = true;
    if (item === session && revision === item.revision) setSaveStatus(paperShared ? '本机已保存，等待同步' : '已随文献保存');
    if (paperShared) {
      clearTimeout(noteSyncTimer);
      noteSyncTimer = setTimeout(() => void syncLinkedNotes(false), item.finished ? 0 : 550);
    }
    return true;
  } catch {
    if (item === session && revision === item.revision) setSaveStatus('保存失败，可导出 PDF');
    return false;
  }
}

async function loadSavedNotes() {
  const records = await listProofNotes(documentInfo.id);
  if (!practice.hidden) return;
  for (const note of records) {
    const cached = savedNotes.get(note.id);
    if (cached?.updated !== note.updated && cached?.syncRevision !== note.syncRevision && note.syncRevision) sessions.delete(note.id);
    savedNotes.set(note.id, note);
  }
  renderSavedNotes();
}

async function syncLinkedNotes(pull = practice.hidden) {
  const id = documentInfo.id;
  if (!canSyncPaper(id)) return;
  try {
    if (!paperShared && pull) await syncLibrary();
    paperShared = Boolean((await readPaperInfo(id))?.shared);
    if (!paperShared) return;
    const board = session;
    const revision = board?.revision;
    const result = await syncProofNotes(id, { pull });
    if (pull) await loadSavedNotes();
    if (board?.persisted && session === board && board.revision === revision && saveStatus !== '保存中…') {
      setSaveStatus(result === 'synced' ? '已同步到 Mac' :
        result === 'oversized' ? '有笔记过大，已保存在本机' : '本机已保存，等待同步');
    }
  } catch {}
}

function rangeLabel(scope, from, to) {
  if (documentInfo.standalone) return t('自由白板', 'Free whiteboard');
  if (scope !== 'custom' && ranges[scope]) return t(ranges[scope].label);
  return from === to ? pageLabel(from) : t('第 ' + from + '–' + to + ' 页', 'Pages ' + from + '–' + to);
}

function updateSetup() {
  const range = ranges[rangeInput.value];
  const custom = rangeInput.value === 'custom' && !documentInfo.standalone;
  lastPresetGoal = goalInput.value = t(range.goal);
  find('custom-pages').hidden = !custom;
  for (const id of ['start-page', 'end-page']) find(id).disabled = !custom;
  find('end-page').setCustomValidity('');
}

function renderSavedNotes() {
  const notes = [...savedNotes.values()].sort((a, b) => b.updated - a.updated);
  find('saved-boards').hidden = !notes.length;
  find('saved-boards-list').replaceChildren(...notes.map(note => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.className = 'button';
    button.type = 'button';
    button.textContent = note.goal;
    const label = document.createElement('small');
    label.textContent = rangeLabel(note.scope, note.from, note.to) + ' · ' + t(note.finished ? '已完成' : '草稿') +
      (note.conflictOf ? ' · ' + t('同时编辑的副本') : '');
    button.append(label);
    button.addEventListener('click', async () => {
      await waitForNotes();
      if (practice.hidden) openBoard(savedNotes.get(note.id) ?? note);
    });
    row.append(button);
    return row;
  }));
}

function createSession(input) {
  return {
    id: input.id ?? crypto.randomUUID(), scope: input.scope, goal: input.goal,
    from: input.from, to: input.to, rangeLabel: input.rangeLabel,
    drawing: { strokes: input.strokes ?? [], undo: [] }, finished: Boolean(input.finished),
    circles: input.tutor?.circles ?? [], diagram: input.tutor?.diagram ?? null, recap: input.tutor?.recap ?? null,
    persisted: Boolean(input.id), materials: [], materialsKey: '', materialsBusy: false
  };
}

function openBoard(input) {
  speech.stop('');
  resetTutor();
  session = input.id && sessions.get(input.id) || createSession(input);
  sessions.set(session.id, session);
  const board = session;
  if (documentInfo.id.startsWith('file:')) {
    board.sourceReady ??= getPaperFile(documentInfo.id).then(file =>
      file && readSourcePaper(file, board.from, board.to)
    ).then(source => { board.sourcePaper = source; }).catch(() => {}).finally(() => {
      if (session === board) materialsPanel.paint();
    });
  }
  if (!board.materialsReady) board.materialsBusy = board.persisted;
  board.materialsReady ??= board.persisted ? listBoardMaterials(board.id).then(files => {
    board.materials = files;
    if (files.length) board.materialsKey = crypto.randomUUID();
  }).catch(() => {
    if (session === board) find('materials-status').textContent = t('未能读取白板资料，请重新打开页面。');
  }).finally(() => {
    board.materialsBusy = false;
    if (session === board) materialsPanel.paint();
  }) : Promise.resolve();
  everListened = false;
  find('current-goal').textContent = session.goal;
  find('current-range').textContent = rangeLabel(session.scope, session.from, session.to);
  find('practice-source').href = readingUrl(session.from);
  find('practice-source').setAttribute('aria-label', t(documentInfo.standalone ? '返回上传页' : '返回阅读'));
  find('setup-view').hidden = true;
  practice.hidden = false;
  document.body.classList.add('is-writing');
  ink.load(session.drawing);
  corrections.restore(session.circles, session.drawing.strokes);
  clearCorrections.hidden = !corrections.rows.length;
  if (session.diagram) sketch.restore(session.diagram);
  paintTools();
  paintFinish();
  materialsPanel.paint();
  closeText();
  microphone.disabled = !speech.available;
  voiceReply.disabled = !speech.canSpeak;
  setSpeechStatus(!speech.available ? '在 Safari 使用语音，或点「打字」。' : '');
  paintMicrophone(false);
  setSaveStatus(session.persisted ? paperShared && input.syncRevision && !input.syncPending ? '已同步到 Mac' : '已随文献保存' : '');
  if (tutorReady === false) modelReady();
  find('current-goal').focus({ preventScroll: true });
}

async function start() {
  const scope = rangeInput.value;
  const goal = goalInput.value.trim();
  if (!goal) {
    goalInput.focus();
    return;
  }
  const from = documentInfo.standalone ? 1 : scope === 'custom' ? find('start-page').valueAsNumber : ranges[scope].from;
  const to = documentInfo.standalone ? 1 : scope === 'custom' ? find('end-page').valueAsNumber : ranges[scope].to;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > documentInfo.pages || from > to) {
    find('end-page').setCustomValidity(t('结束页要在起始页之后或与起始页相同。'));
    find('end-page').reportValidity();
    return;
  }
  await waitForNotes();
  const saved = [...savedNotes.values()].find(note => !note.conflictOf && note.scope === scope &&
    note.goal === goal && note.from === from && note.to === to);
  openBoard(saved ?? { scope, goal, from, to, rangeLabel: rangeLabel(scope, from, to) });
}

function closeText() {
  textForm.hidden = true;
  find('toggle-text').setAttribute('aria-expanded', 'false');
  find('written-turn').value = '';
}

for (const [id, range] of Object.entries(ranges)) {
  if (!isMyerson && id !== 'custom') continue;
  const option = document.createElement('option');
  option.value = id;
  option.textContent = t(range.label);
  rangeInput.append(option);
}
const initial = params.get('scope');
rangeInput.value = !isMyerson ? 'custom' : Object.hasOwn(ranges, initial) ? initial : 'whole';
find('setup-document').textContent = documentInfo.standalone ? '' : t(documentInfo.title);
rangeInput.hidden = Boolean(documentInfo.standalone);
find('proof-range-label').hidden = Boolean(documentInfo.standalone);
const page = Math.max(1, Math.min(documentInfo.pages, Number(params.get('page')) || (isMyerson ? 4 : 1)));
function readingUrl(number) {
  if (documentInfo.standalone) return '/';
  if (isMyerson) return '/built-in/myerson.pdf#page=' + number;
  return '/?' + new URLSearchParams({ paper: documentInfo.id, page: String(number) });
}
find('setup-source').href = readingUrl(page);
find('setup-source').textContent = t(documentInfo.standalone ? '← 返回上传' : '← 返回阅读');
find('start-page').value = page;
find('end-page').value = isMyerson ? Math.min(9, page + 1) : page;
for (const id of ['start-page', 'end-page']) {
  find(id).max = documentInfo.pages;
  find(id).addEventListener('input', () => find('end-page').setCustomValidity(''));
}

const notesReady = loadSavedNotes().then(() => syncLinkedNotes(true)).catch(() => {});
async function waitForNotes() {
  await Promise.race([notesReady, new Promise(resolve => setTimeout(resolve, 1100))]);
}

setup.addEventListener('submit', event => {
  event.preventDefault();
  void start();
});
rangeInput.addEventListener('change', updateSetup);
find('change-range').addEventListener('click', () => {
  materialsPanel.close();
  speech.stop('');
  resetTutor();
  practice.hidden = true;
  document.body.classList.remove('is-writing');
  find('setup-view').hidden = false;
  renderSavedNotes();
  void syncLinkedNotes(true);
  rangeInput.focus({ preventScroll: true });
});
for (const tool of document.querySelectorAll('[data-tool]')) {
  tool.addEventListener('click', () => {
    if (ink.setTool(tool.dataset.tool)) paintTools();
  });
}
for (const swatch of document.querySelectorAll('[data-color]')) {
  swatch.addEventListener('click', () => {
    if (!ink.setTool('pen')) return;
    penSettings.setColor(swatch.dataset.color);
  });
}
undo.addEventListener('click', () => ink.undo());
fingerMode.addEventListener('click', () => {
  ink.fingerWriting = !ink.fingerWriting;
  try { localStorage.setItem('proof-finger-writing', String(ink.fingerWriting)); } catch {}
  paintTools();
});
microphone.addEventListener('click', () => {
  if (speech.armed) {
    speech.stop('对话已暂停');
  } else if (modelReady()) {
    everListened = true;
    speech.start();
  }
});
voiceReply.addEventListener('click', () => {
  readAloud = !readAloud;
  voiceReply.setAttribute('aria-pressed', String(readAloud));
  voiceReply.title = t(readAloud ? '关闭朗读' : '打开朗读');
  voiceReply.querySelector('use').setAttribute('href', readAloud ? '#i-sound' : '#i-muted');
  if (!readAloud) speech.mute();
});
find('replay-caption').addEventListener('click', () => speech.speakReply(coaching.lastReply, true, undefined, coaching.lastReplyLanguage));
recallCaption.addEventListener('click', () => {
  if (!coaching?.lastCaption) return;
  paintReplyCaption(coaching.lastCaption);
  find('dismiss-caption').focus({ preventScroll: true });
});
find('dismiss-caption').addEventListener('click', () => {
  hideCaption();
  if (!recallCaption.hidden) recallCaption.focus({ preventScroll: true });
});
clearCorrections.addEventListener('click', () => {
  corrections.clear();
  updateCircleAnchors();
  void persist(session);
  microphone.focus({ preventScroll: true });
});
captionSource.addEventListener('click', () => {
  if (currentCitation) materialsPanel.cite(currentCitation);
});
modelAction.addEventListener('click', () => {
  const action = modelAction.dataset.action;
  if (action === 'cancel' || action === 'skip') {
    cancelReview(coaching);
    setTutorStatus(action === 'skip' ? '已跳过这次板书' : '已取消等待');
  } else if (coaching.retry && modelReady()) {
    queueReview(coaching, session, coaching.retry, true);
  }
});
find('toggle-text').addEventListener('click', () => {
  const opening = textForm.hidden;
  if (!opening) closeText();
  else {
    textForm.hidden = false;
    find('toggle-text').setAttribute('aria-expanded', 'true');
    find('written-turn').focus();
  }
});
textForm.addEventListener('submit', event => {
  event.preventDefault();
  const text = find('written-turn').value.trim();
  if (!text || !modelReady()) return;
  closeText();
  followProof(text, { typed: true });
});
find('hint-board').addEventListener('click', () => {
  if (!modelReady()) return;
  const text = find('written-turn').value.trim();
  closeText();
  const language = text ? '' : coaching.heardLanguage || uiLanguage();
  followProof(text || genericHints[language.startsWith('zh') ? 1 : 0], { typed: true, hint: true, language });
});
find('finish-board').addEventListener('click', () => {
  const board = session;
  const { dialogue, questions } = coaching;
  const image = captureBoardReview(ink)?.image;
  speech.stop('');
  resetTutor(true);
  closeText();
  board.finished = true;
  meetingResults.finish(board, { dialogue, questions, image });
  paintFinish();
  void persist(board);
});
find('review-meeting').addEventListener('click', () => meetingResults.show(session));
const exportButton = find('export-note');
exportButton.addEventListener('click', async () => {
  const board = session;
  exportButton.disabled = true;
  try {
    await exportProofNote(noteRecord(board), ink.width, ink.height);
  } catch {
    if (session === board) setTutorStatus(t('未能导出 PDF，请重试。', 'Could not export PDF. Try again.'));
  } finally {
    exportButton.disabled = false;
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && speech.armed) speech.stop('对话已暂停');
  if (!document.hidden) void syncLinkedNotes();
  else if (paperShared) void syncLinkedNotes(false);
});
window.addEventListener('online', () => void syncLinkedNotes());
window.addEventListener('pageshow', event => { if (event.persisted) void syncLinkedNotes(); });
setInterval(() => { if (!document.hidden) void syncLinkedNotes(); }, 12000);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (!textForm.hidden) closeText();
  else if (!caption.hidden) hideCaption();
});
installSettings(() => documentInfo.id);
window.addEventListener('study-memory', () => {
  if (!coaching) return;
  cancelReview(coaching);
  coaching.lastAnswer = '';
  coaching.lastQuestion = '';
  setTutorStatus('');
});
window.addEventListener('study-language', () => {
  const defaultGoal = ranges[rangeInput.value].goal;
  if (goalInput.value === lastPresetGoal) lastPresetGoal = goalInput.value = t(defaultGoal);
  for (const option of rangeInput.options) option.textContent = t(ranges[option.value].label);
  find('setup-source').textContent = t(documentInfo.standalone ? '← 返回上传' : '← 返回阅读');
  find('setup-document').textContent = documentInfo.standalone ? '' : t(documentInfo.title);
  find('practice-source').setAttribute('aria-label', t(documentInfo.standalone ? '返回上传页' : '返回阅读'));
  if (session) find('current-range').textContent = rangeLabel(session.scope, session.from, session.to);
  paintMicrophone(speech.armed);
  paintTools();
  paintCitation(currentCitation);
  voiceReply.title = t(readAloud ? '关闭朗读' : '打开朗读');
  setTutorStatus(tutorStatus, modelAction.dataset.action);
  setSpeechStatus(speechStatus);
  setSaveStatus(saveStatus);
  renderSavedNotes();
});
updateSetup();
