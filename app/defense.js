import { askCodex, codexStatus } from './agent.js';
import { setProofMath } from './answer-math.js';
import { boardMaterialLimit, readBoardMaterial, relevantBoardPassages } from './board-materials.js';
import { defenseOfficeTypes } from './defense-formats.js';
import { pageLabel, t, uiLanguage } from './i18n.js';
import { pageText, PDFReader } from './pdf-reader.js';
import { listProofNotes, saveProofNote } from './proof-notes.js';
import { installSettings } from './study-settings.js';
import { ProofSpeech } from './voice-speech.js';

const find = id => document.getElementById(id);
const committeeCount = 3;
const documentId = 'defense-sessions';
const setup = find('defense-setup');
const room = find('defense-room');
const notes = find('defense-notes');
const mic = find('defense-mic');
const listen = find('defense-listen');
const answerLanguage = find('defense-language');
const questionLocale = 'en-US';
const slideZone = find('slide-zone');
const slidePage = find('slide-page');
const reader = new PDFReader(slideZone, slidePage);
const preparing = ['正在准备下一个问题…', 'Preparing the next question…'];
let session;
let operation;
let note;
const reviewsInFlight = new Map();
let tutor = {};
let utteranceSlide;
let setupBusy = false;
let listenEnabled = false;
let voiceState = '';
let answerDraft = '';
let answerTimer;
let openingTimer;
let retryTurn;

const speech = new ProofSpeech({
  audioOnMac: () => tutor.transcription === true,
  recognitionLocale: () => session?.answerLocale,
  aloud: () => listenEnabled,
  onState(message, armed) {
    voiceState = message;
    if (message === '正在转写…') {
      utteranceSlide = session?.page;
      clearTimeout(answerTimer);
    } else if (message === '正在听' && answerDraft) {
      scheduleAnswer();
    }
    find('defense-voice-status').textContent = t(message);
    paintAudioControl(mic, armed, t(armed ? '暂停麦克风' : '开启麦克风'));
  },
  onTurn(text) {
    if (!session || operation || room.hidden) return;
    if (session.phase === 'presentation') {
      recordPresentation(text, utteranceSlide ?? session.page);
      utteranceSlide = undefined;
      if (openingTimer) beginQuestions();
      return;
    }
    if (!session.question) return;
    const command = speechCommand(text);
    if (command && !answerDraft) {
      void advance(command);
      return;
    }
    retryTurn = undefined;
    answerDraft = [answerDraft, text].filter(Boolean).join(' ').slice(0, 1100);
    paintRoom();
    scheduleAnswer();
  }
});

function paintAudioControl(button, enabled, label) {
  button.setAttribute('aria-pressed', String(enabled));
  button.setAttribute('aria-label', label);
  button.title = label;
}

function speakQuestion() {
  const text = session?.question?.text;
  if (!listenEnabled || !text) return;
  if (speech.armed && speech.speakReply(text, false, undefined, questionLocale)) return;
  if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) return;
  const cue = new SpeechSynthesisUtterance(text);
  cue.lang = questionLocale;
  const voice = speechSynthesis.getVoices().find(voice => voice.localService && voice.lang.toLowerCase() === 'en-us');
  if (voice) cue.voice = voice;
  cue.rate = .94;
  speechSynthesis.cancel();
  speechSynthesis.speak(cue);
}

function stopPlayback() {
  speech.mute();
  globalThis.speechSynthesis?.cancel();
}

function speechCommand(text) {
  const value = text.toLowerCase().replace(/[\s,.!?，。！？、]+$/g, '').trim();
  if (/^(skip( this question)?|please skip( this question)?|跳过(这道题|此题|这题)?|请跳过(这道题|此题|这题)?)$/.test(value)) return 'skip';
  if (/^((can you |could you |please )?(repeat|rephrase|clarify)( the question| this question)?( please)?|请(重述|重复|澄清)(这个问题|一下)?|能(重述|重复|澄清)一下吗)$/.test(value)) return 'rephrase';
  return '';
}

function scheduleAnswer() {
  clearTimeout(answerTimer);
  if (!speech.armed || !answerDraft || operation) return;
  answerTimer = setTimeout(() => {
    if (answerDraft && session?.phase === 'questions' && !operation) void advance('answer', answerDraft);
  }, 1600);
}

function recordPresentation(text, slide = session.page) {
  const value = text.trim().slice(0, 1100);
  if (value) session.presentation.push({ slide, text: value });
}

function roomStatus(text = '') {
  find('defense-status').textContent = text;
}

function paintRoom() {
  const presenting = session.phase === 'presentation';
  find('defense-start-questions').hidden = !presenting;
  find('defense-start-questions').disabled = Boolean(operation || openingTimer);
  find('defense-finish').hidden = presenting;
  const question = find('defense-question');
  setProofMath(question, session.question?.text ?? '');
  find('defense-captions').hidden = !session.question;
  find('defense-try-again').hidden = !retryTurn || Boolean(operation);
  mic.disabled = !speech.available;
  listen.disabled = !speech.canSpeak;
  paintAudioControl(mic, speech.armed, t(speech.armed ? '暂停麦克风' : '开启麦克风'));
  paintAudioControl(listen, listenEnabled, t(listenEnabled ? '关闭听筒' : '开启听筒'));
}

function beginQuestions() {
  clearTimeout(openingTimer);
  openingTimer = undefined;
  if (!session || session.phase !== 'presentation' || operation) return;
  void advance('ask');
}

async function goToSlide(page) {
  const active = session;
  if (!active || page < 1 || page > active.pages) return;
  if (page !== active.page) slideZone.scrollTop = 0;
  active.page = page;
  find('slide-count').textContent = page + ' / ' + active.pages;
  find('slide-prev').disabled = page === 1;
  find('slide-next').disabled = page === active.pages;
  find('slide-status').textContent = '';
  slidePage.setAttribute('aria-busy', 'true');
  try {
    await reader.render(page, 1);
  } catch {
    if (session === active && active.page === page) find('slide-status').textContent = t('这一页未能打开，可以尝试翻到下一页。');
  } finally {
    if (session === active && active.page === page) slidePage.removeAttribute('aria-busy');
  }
}

const extensionOf = name => name.slice(name.lastIndexOf('.') + 1).toLowerCase();

function presentationPageLabel(name, page) {
  return /\.docx?$/i.test(name) ? pageLabel(page) : t('幻灯片 ', 'Slide ') + page;
}

async function openPresentation(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error(t('文件大小不能超过 25 MB。', 'Files must be 25 MB or smaller.'));
  const extension = extensionOf(file.name);
  if (extension === 'pdf') return file;
  if (!Object.hasOwn(defenseOfficeTypes, extension)) {
    throw new Error(t('请选择 PowerPoint、PDF 或 Word 文件。', 'Choose a PowerPoint, PDF, or Word file.'));
  }
  let response;
  try {
    response = await fetch('/api/defense/slides', {
      method: 'POST', headers: { 'Content-Type': defenseOfficeTypes[extension] }, body: file, signal: AbortSignal.timeout(60000)
    });
  } catch {
    throw new Error(t('文件转换失败，可以改传 PDF。', 'Could not convert the file. Try uploading a PDF.'));
  }
  if (!response.ok) {
    const { error, zh } = await response.json().catch(() => ({}));
    throw new Error(t(zh ?? '请使用 Mac 本地预览打开此文件，或上传 PDF。', error ?? 'Use the local preview on your Mac to open this file, or upload a PDF.'));
  }
  return response.blob();
}

async function readDefenseMaterial(file) {
  if (!Object.hasOwn(defenseOfficeTypes, extensionOf(file.name))) return readBoardMaterial(file);
  const pdf = await openPresentation(file);
  const pdfName = file.name.replace(/\.[^.]+$/, '.pdf');
  const material = await readBoardMaterial(new File([pdf], pdfName, { type: 'application/pdf' }));
  return { ...material, name: file.name };
}

function spreadSlides(count, maximum = 14) {
  const sample = Math.min(count, maximum);
  return Array.from({ length: sample }, (_, index) => 1 + Math.round(index * (count - 1) / Math.max(1, sample - 1)));
}

async function evidence(active, response) {
  const slideNumbers = new Set([active.page, ...active.presentation.slice(-3).reverse().map(item => item.slide), ...spreadSlides(active.pages)]);
  const document = reader.document;
  const data = await Promise.all([...slideNumbers].map(async page => {
    if (!active.slideText.has(page)) active.slideText.set(page, (async () => {
      try { return (await pageText(await document.getPage(page))).trim().slice(0, 500); }
      catch { return ''; }
    })());
    const text = await active.slideText.get(page);
    return { id: 's' + page, page, label: presentationPageLabel(active.deck, page),
      text: text || (page === active.page ? '[Current page image, if supplied]' : '') };
  }));
  const materials = relevantBoardPassages(active.materials, {
    goal: active.field, step: [active.question?.text, response, active.presentation.at(-1)?.text].filter(Boolean).join(' '),
    earlier: active.presentation.slice(-3).map(item => item.text)
  });
  const fallback = active.materials.slice(0, 3).flatMap(file => file.passages.slice(0, 1).map(passage => ({ ...passage, name: file.name })));
  const supporting = (materials.length ? materials : fallback).map((item, index) => ({
    id: 'm' + (index + 1), text: item.text.slice(0, 650), label: item.name + (item.page ? ' · ' + t('第 ', 'p. ') + item.page + (uiLanguage() === 'zh' ? ' 页' : '') : '')
  }));
  return [...supporting, ...data.filter(item => item.text)].slice(0, 20);
}

function slideImage() {
  const canvas = slidePage.querySelector('canvas');
  if (!canvas || reader.rendered?.page !== session.page) return [];
  const scale = Math.min(1, 1050 / Math.max(canvas.width, canvas.height));
  const image = document.createElement('canvas');
  image.width = Math.max(1, Math.round(canvas.width * scale));
  image.height = Math.max(1, Math.round(canvas.height * scale));
  const context = image.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, image.width, image.height);
  context.drawImage(canvas, 0, 0, image.width, image.height);
  const data = image.toDataURL('image/jpeg', .60).split(',')[1];
  return data && data.length <= 288000 ? [{ page: session.page, data }] : [];
}

function modelContext(active, history = active.history) {
  return {
    field: active.field, language: uiLanguage(),
    presentation: spreadSlides(active.presentation.length, 18).map(index => {
      const item = active.presentation[index - 1];
      return { ...item, text: item.text.slice(0, 450) };
    }),
    history: history.map(item => ({ ...item, answer: item.answer.slice(0, 750) }))
  };
}

async function advance(action, response = '') {
  if (!session || operation) return;
  clearTimeout(answerTimer);
  retryTurn = undefined;
  stopPlayback();
  const active = session;
  const previous = active.question;
  const answered = action === 'answer' || action === 'skip';
  const history = answered ? [...active.history, {
    committee: active.committee, question: previous.text, answer: response,
    source: previous.source?.label ?? '', skipped: action === 'skip'
  }] : active.history;
  const committee = active.committee + (action === 'skip' ? 1 : 0);
  if (committee === committeeCount) {
    active.history = history;
    active.question = undefined;
    void finish();
    return;
  }
  const controller = new AbortController();
  const pending = operation = { controller, history };
  paintRoom();
  roomStatus(t(...preparing));
  try {
    const references = await evidence(active, response);
    if (operation !== pending) return;
    const result = await askCodex('defense', {
      ...modelContext(active, history), language: 'en', references, images: slideImage(), activeSlide: active.page,
      committee, action: action === 'skip' ? 'ask' : action,
      question: previous?.text ?? '', followup: previous?.followup ?? false, answer: response
    }, AbortSignal.any([controller.signal, AbortSignal.timeout(73000)]));
    if (operation !== pending) return;
    active.history = history;
    if (answered) answerDraft = '';
    operation = undefined;
    if (result.action === 'complete') {
      active.question = undefined;
      void finish();
      return;
    }
    active.committee = committee + (action === 'answer' && result.action === 'question' ? 1 : 0);
    active.question = {
      text: result.question, followup: result.action === 'followup' || action === 'rephrase' && previous.followup,
      source: action === 'rephrase' ? previous.source : references.find(item => item.id === result.sourceId)
    };
    active.phase = 'questions';
    roomStatus(speech.armed ? '' : t('开麦后可以直接回答。', 'Enable your microphone to answer aloud.'));
    if (action !== 'rephrase' && active.question.source?.page && active.question.source.page !== active.page) {
      void goToSlide(active.question.source.page);
    }
    speakQuestion();
  } catch {
    if (operation !== pending) return;
    retryTurn = { action, response };
    roomStatus(t('暂时未能回复。可以重试。', 'Could not respond. Try again.'));
  } finally {
    if (operation === pending) operation = undefined;
    if (active === session && !room.hidden) paintRoom();
  }
}

function add(parent, tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function noteDate(value) {
  return new Intl.DateTimeFormat(uiLanguage() === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(value);
}

function paintNote() {
  const article = find('defense-note');
  const reviewing = reviewsInFlight.has(note.id);
  article.replaceChildren();
  add(article, 'h2', note.field);
  add(article, 'p', note.deck + ' · ' + noteDate(note.updated));
  if (note.materials.length) add(article, 'p', t('补充材料', 'Supporting materials') + ' · ' + note.materials.join(' · '));
  if (note.presentation.length) {
    const transcript = add(article, 'details');
    add(transcript, 'summary', t('陈述记录', 'Presentation transcript'));
    for (const item of note.presentation) {
      setProofMath(add(transcript, 'p'), presentationPageLabel(note.deck, item.slide) + ' · ' + item.text);
    }
  }
  if (note.history.length) {
    const section = add(article, 'section');
    add(section, 'h3', t('答辩问答', 'Questions and answers'));
    for (const turn of note.history) {
      setProofMath(add(section, 'p'), turn.question);
      if (turn.source) add(section, 'small', turn.source);
      const status = turn.skipped ? t('已跳过', 'Skipped') : turn.answer
        ? t('回答', 'Answer') + ' · ' + turn.answer : t('未回答', 'Unanswered');
      setProofMath(add(section, 'p'), status);
    }
  }
  const recap = add(article, 'section');
  add(recap, 'h3', t('答辩回顾', 'Defense review'));
  if (note.review) {
    for (const [key, heading] of [['strength', t('亮点', 'Strengths')], ['gap', t('需要补强', 'Gaps')], ['next', t('下一次练习', 'Next practice')]]) {
      const entries = [...new Set(note.review.map(item => item[key]).filter(Boolean))];
      if (!entries.length) continue;
      add(recap, 'h4', heading);
      const list = add(recap, 'ul');
      for (const value of entries) setProofMath(add(list, 'li'), value);
    }
  } else {
    add(recap, 'p', reviewing ? t('正在整理答辩回顾…', 'Writing the defense review…') :
      t('答辩记录已保留。', 'The defense record is available.'));
  }
  find('defense-note-print').disabled = reviewing;
  find('defense-review-retry').hidden = Boolean(note.review) || reviewing ||
    !(note.history.length || note.presentation.length);
}

async function showSaved() {
  try {
    const entries = await listProofNotes(documentId);
    const list = find('defense-saved-list');
    list.replaceChildren(...entries.map(item => {
      const row = document.createElement('li');
      const button = add(row, 'button', item.field + ' · ' + noteDate(item.updated));
      button.className = 'button';
      button.type = 'button';
      button.addEventListener('click', () => openNote(item));
      return row;
    }));
    find('defense-saved').hidden = !entries.length;
  } catch {
    find('defense-setup-status').textContent = t('暂时无法读取本机笔记。', 'Saved notes are unavailable in this browser.');
  }
}

function openNote(item) {
  note = reviewsInFlight.get(item.id) ?? item;
  room.hidden = true;
  setup.hidden = true;
  notes.hidden = false;
  find('defense-note-status').textContent = '';
  paintNote();
}

async function save(item) {
  try {
    await saveProofNote(item);
  } catch {
    if (note === item) find('defense-note-status').textContent = t('本机保存失败。你仍可打印或另存为 PDF。', 'Saving failed. You can still print or save as PDF.');
  }
}

async function grade(item) {
  if (reviewsInFlight.has(item.id) || item.review || !(item.presentation.length || item.history.length)) return;
  reviewsInFlight.set(item.id, item);
  if (item === note) {
    find('defense-note-status').textContent = '';
    paintNote();
  }
  try {
    item.review = await askCodex('defense-review', modelContext(item), AbortSignal.timeout(73000));
    await save(item);
  } catch {
    if (note === item) find('defense-note-status').textContent = t('回顾生成失败，可以重试。', 'The review could not be generated. Try again.');
  } finally {
    reviewsInFlight.delete(item.id);
    if (note === item) paintNote();
    void showSaved();
  }
}

async function finish() {
  const active = session;
  if (!active || room.hidden) return;
  clearTimeout(openingTimer);
  clearTimeout(answerTimer);
  openingTimer = undefined;
  const history = operation?.history ?? (active.question ? [...active.history, {
    committee: active.committee, question: active.question.text, answer: answerDraft,
    source: active.question.source?.label ?? '', skipped: false
  }] : active.history);
  operation?.controller.abort();
  operation = undefined;
  speech.stop('');
  const item = {
    id: active.id, documentId, updated: Date.now(), field: active.field, deck: active.deck,
    materials: active.materials.map(file => file.name), presentation: active.presentation, history
  };
  reader.close();
  session = undefined;
  openNote(item);
  await save(item);
  void grade(item);
}

find('defense-setup-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (setupBusy) return;
  const field = find('defense-field').value.trim();
  const answerLocale = answerLanguage.value === 'zh-CN' ? 'zh-CN' : 'en-US';
  const file = find('defense-slides').files[0];
  const inputs = [...find('defense-materials').files];
  const status = find('defense-setup-status');
  if (!field || !file) return;
  if (inputs.length > boardMaterialLimit) {
    status.textContent = t('补充材料最多 ', 'Upload up to ') + boardMaterialLimit + t(' 份。', ' supporting files.');
    return;
  }
  setupBusy = true;
  const button = event.currentTarget.querySelector('[type=submit]');
  button.disabled = true;
  status.textContent = t('正在打开答辩材料…', 'Opening defense materials…');
  try {
    const slides = await openPresentation(file);
    const materials = [];
    for (const input of inputs) {
      try { materials.push(await readDefenseMaterial(input)); }
      catch (error) { throw new Error(input.name + ' · ' + t(error.message)); }
    }
    const slidesDocument = await reader.open(slides);
    if (!slidesDocument) throw new Error(t('无法打开主讲材料。', 'Could not open the presentation material.'));
    session = { id: crypto.randomUUID(), field, answerLocale, deck: file.name, materials, pages: slidesDocument.numPages,
      page: 1, slideText: new Map(), presentation: [], history: [], committee: 0, phase: 'presentation' };
    status.textContent = '';
    setup.hidden = true;
    room.hidden = false;
    answerDraft = '';
    retryTurn = undefined;
    utteranceSlide = undefined;
    roomStatus('');
    paintRoom();
    if (tutor.available === false) {
      roomStatus(t('导师还未连接，请在 Mac 本地预览开启 Codex。', 'The tutor is offline. Start the local preview with Codex on the Mac.'));
    }
    await goToSlide(1);
  } catch (error) {
    status.textContent = error.message || t('无法打开主讲材料。', 'Could not open the presentation material.');
  } finally {
    setupBusy = false;
    button.disabled = false;
  }
});

find('slide-prev').addEventListener('click', () => void goToSlide(session?.page - 1));
find('slide-next').addEventListener('click', () => void goToSlide(session?.page + 1));
document.addEventListener('keydown', event => {
  if (!session || room.hidden || event.target.matches('input, textarea, button, select, a') || document.querySelector('dialog[open]')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    void goToSlide(session.page + (event.key === 'ArrowRight' ? 1 : -1));
  }
});
let resizeTimer;
let slideWidth;
new ResizeObserver(() => {
  if (slideZone.clientWidth === slideWidth) return;
  slideWidth = slideZone.clientWidth;
  clearTimeout(resizeTimer);
  if (session && !room.hidden) resizeTimer = setTimeout(() => void goToSlide(session?.page), 120);
}).observe(slideZone);

find('defense-start-questions').addEventListener('click', () => {
  if (voiceState === '正在转写…') {
    openingTimer = setTimeout(beginQuestions, 6500);
    paintRoom();
    roomStatus(t('正在等最后一段陈述转写…', 'Finishing the presentation transcript…'));
  } else beginQuestions();
});
find('defense-try-again').addEventListener('click', () => {
  if (retryTurn) void advance(retryTurn.action, retryTurn.response);
});
find('defense-finish').addEventListener('click', () => void finish());
mic.addEventListener('click', () => {
  if (speech.armed) {
    clearTimeout(answerTimer);
    speech.stop('');
  } else {
    const replay = Boolean(listenEnabled && globalThis.speechSynthesis?.speaking);
    stopPlayback();
    speech.start();
    if (session.phase === 'questions' && !operation && !retryTurn) roomStatus('');
    if (replay) speakQuestion();
  }
});
listen.addEventListener('click', () => {
  listenEnabled = !listenEnabled;
  if (listenEnabled) speakQuestion();
  else stopPlayback();
  paintRoom();
});
find('defense-note-print').addEventListener('click', () => window.print());
let collapsedTranscript;
window.addEventListener('beforeprint', () => {
  const transcript = find('defense-note').querySelector('details');
  if (transcript && !transcript.open) {
    collapsedTranscript = transcript;
    transcript.open = true;
  }
});
window.addEventListener('afterprint', () => {
  if (collapsedTranscript) collapsedTranscript.open = false;
  collapsedTranscript = undefined;
});
find('defense-review-retry').addEventListener('click', () => { if (note) void grade(note); });
find('defense-note-back').addEventListener('click', () => {
  notes.hidden = true;
  setup.hidden = false;
  note = undefined;
  void showSaved();
});
window.addEventListener('study-language', () => {
  if (session && !room.hidden) paintRoom();
  if (note && !notes.hidden) paintNote();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && speech.armed) speech.stop(''); });
void codexStatus().then(status => {
  tutor = status;
  if (session && !room.hidden) paintRoom();
});
installSettings(() => documentId);
try {
  const savedLocale = localStorage.getItem('paper-lab-defense-answer-language');
  if (savedLocale === 'en-US' || savedLocale === 'zh-CN') answerLanguage.value = savedLocale;
} catch {}
answerLanguage.addEventListener('change', () => {
  try { localStorage.setItem('paper-lab-defense-answer-language', answerLanguage.value); } catch {}
});
void showSaved();
