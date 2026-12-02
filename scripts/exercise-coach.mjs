import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { cleanDraft, crop, normalize, reviewedExercise, sampleExercise, sourceExcerpts } from './exercise-packets.mjs';
import { sampleProof } from '../app/sample-proof.js';

const say = (en, zh) => ({ en, zh });
const messages = {
  first: say('Write or say one step first. Then I can give a hint for that step.', '先写下或讲出一步，我再给你这一步的提示。'),
  try: say('Try the last hint on the board, then tell me what it gives you.', '先在白板上试试上一个提示，再告诉我你得到了什么。'),
  clarify: say('Could you say or type the step you want me to check?', '可以再讲一遍或打出你想让我检查的那一步吗？'),
  complete: say('You justified the proof goal. You can try one variation whenever you’re ready.', '你已经论证了证明目标。准备好时可以试一道变式。'),
  variantDone: say('That justifies your answer to the variation.', '你已经给出了这道变式的理由。'),
  drill: say('Tell me the first step you would use.', '先讲讲你会从哪一步开始。'),
  stop: say('Okay, you can keep working on your own.', '好，你可以继续自己写。'),
  scope: say('Which term from this problem would you like me to clarify?', '想让我解释这道题里的哪个术语？')
};

const failure = (status, message) => Object.assign(new Error(message), { status });
const cleanLanguage = input => /^zh\b|^zh-/i.test(crop(input, 25)) ? 'zh' : 'en';
const token = /^[0-9a-f-]{36}$/i;
const indexIn = (index, list) => Number.isInteger(index) && index >= 0 && index < list.length;
const hasQuote = (quote, text) => quote.length >= 3 && Boolean(text) && normalize(text).includes(normalize(quote));
const packetVersion = 1;
const publicState = (state, packet) => ({
  complete: Object.keys(state.supported).length === packet.checkpoints.length,
  variantStarted: state.variantStarted,
  variantDone: state.variantDone
});

function publicExercise(id, packet, state) {
  return { id, goal: packet.goal, setup: packet.setup, provenance: packet.provenance,
    sources: packet.sources.map(({ name, page, fileId }) => ({ name, page, fileId })),
    ...publicState(state, packet),
    ...(state.variantStarted ? { variant: packet.variant.question } : {}) };
}

function turnView(source) {
  const image = source.images?.[0]?.data;
  const hasImage = typeof image === 'string' && image.startsWith('/9j/') && image.length <= 288000 && /^[\w+/]+={0,2}$/.test(image);
  const lineIds = hasImage && Array.isArray(source.lineIds) ? [...new Set(source.lineIds.filter(id => /^L[1-8]$/.test(id)))].slice(0, 8) : [];
  return { step: crop(source.step, 500), turn: ['typed', 'spoken', 'ink'].includes(source.turn) ? source.turn : 'typed',
    lineIds, ...(lineIds.length ? { images: [{ data: image }] } : {}) };
}

function takeHint(packet, state, ink) {
  const progress = publicState(state, packet);
  if (progress.complete && !state.variantStarted) return null;
  if (state.variantDone) return null;
  if ((!state.attempted || state.variantStarted && !state.variantAttempted) && !ink) {
    return { text: messages.first, kind: 'wait' };
  }
  const checkpoint = state.variantStarted ? 'variant' : state.focus ?? packet.checkpoints.findIndex((_, index) => !state.supported[index]);
  const hints = state.variantStarted ? [packet.variant.hint] : packet.checkpoints[checkpoint]?.hints;
  const count = state.hints[checkpoint] ?? 0;
  if (!hints?.[count]) return { text: messages.try, kind: 'wait' };
  state.hints[checkpoint] = count + 1;
  return { text: hints[count], kind: 'hint' };
}

function applyJudgment(packet, state, view, result) {
  if (!result || result.intent === 'wait') return null;
  if (view.step && result.intent === 'drill') return { text: messages.drill, kind: 'probe', drill: true };
  if (view.step && result.intent === 'stop') return { text: messages.stop, kind: 'wait', drill: false };
  if (result.intent === 'term') {
    const candidate = packet.terms[result.term];
    const aliases = candidate?.aliases.split(',').map(alias => normalize(alias)).filter(Boolean) ?? [];
    if (candidate && aliases.some(alias => normalize(view.step).includes(alias))) return { text: candidate.explanation, kind: 'term' };
    return view.turn === 'ink' ? null : { text: messages.scope, kind: 'clarify' };
  }
  if (result.intent === 'clarify') return view.turn === 'ink' ? null : { text: messages.clarify, kind: 'clarify' };
  if (result.intent !== 'attempt') return null;
  const source = [view.step, ...state.history];
  if (view.step) {
    state.history = [...state.history, view.step].slice(-8);
    state.attempted = true;
    if (state.variantStarted) state.variantAttempted = true;
  }
  if (state.variantStarted) {
    if (!state.variantDone && result.variantSupported === true &&
        (hasQuote(crop(result.variantQuote, 280), view.step) || view.turn === 'ink' &&
          view.lineIds.includes(result.gapLine) && crop(result.variantQuote, 280).length >= 3)) {
      state.variantDone = true;
      return { text: messages.variantDone, kind: 'complete' };
    }
    return null;
  }
  const wasComplete = publicState(state, packet).complete;
  for (const item of Array.isArray(result.supported) ? result.supported.slice(0, 5) : []) {
    if (!indexIn(item?.checkpoint, packet.checkpoints) || state.supported[item.checkpoint]) continue;
    const quote = crop(item.quote, 280);
    const line = view.lineIds.includes(item.line) ? item.line : '';
    if (source.some(text => hasQuote(quote, text)) || line && quote.length >= 3) {
      state.supported[item.checkpoint] = quote;
      state.attempted = true;
    }
  }
  if (state.focus !== null && state.supported[state.focus]) state.focus = null;
  if (!wasComplete && publicState(state, packet).complete) return { text: messages.complete, kind: 'complete', drill: false };
  const quote = crop(result.gapQuote, 220);
  const line = view.lineIds.includes(result.gapLine) ? result.gapLine : '';
  const anchored = hasQuote(quote, view.step) || line && quote.length >= 3;
  if (!anchored || !indexIn(result.gap, packet.checkpoints) || state.supported[result.gap] ||
      view.turn === 'ink' && !line) return null;
  state.attempted = true;
  state.focus = result.gap;
  const signature = result.gap + ':' + normalize(quote);
  if (state.lastProbe === signature) return null;
  state.lastProbe = signature;
  return { text: packet.checkpoints[result.gap].probe, kind: 'probe', ...(line ? { issueLine: line } : {}) };
}

export function createExerciseCoach(tutor, dataDirectory) {
  mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dataDirectory, 'exercises.sqlite'));
  process.once('exit', () => db.close());
  db.exec(`PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS exercises (id TEXT PRIMARY KEY, packet TEXT NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS exercise_packets (cache_key TEXT PRIMARY KEY, packet TEXT NOT NULL)`);
  const insert = db.prepare('INSERT INTO exercises VALUES (?, ?, ?, 0)');
  const get = db.prepare('SELECT * FROM exercises WHERE id = ?');
  const update = db.prepare('UPDATE exercises SET state = ?, revision = revision + 1 WHERE id = ? AND revision = ?');
  const readPacket = db.prepare('SELECT packet FROM exercise_packets WHERE cache_key = ?');
  const savePacket = db.prepare('INSERT OR IGNORE INTO exercise_packets VALUES (?, ?)');

  return async ({ mode, source }, signal) => {
    if (!source || typeof source !== 'object') throw failure(400, '缺少练习信息。');
    const model = (action, input) => tutor({ mode: 'exercise-internal-' + action, source: input }, signal);
    if (mode === 'exercise-start') {
      if (source.sample !== undefined && source.sample !== sampleProof.id) throw failure(400, '未知的示例练习。');
      const excerpts = sourceExcerpts(source.excerpts);
      const requestedGoal = crop(source.goal, 180);
      if (!source.sample && !excerpts.length) throw failure(422, '这些页没有可用于出题的文字。请选择有文字的页。');
      let packet = source.sample ? sampleExercise : reviewedExercise(excerpts, requestedGoal);
      if (!packet) {
        const material = excerpts.map(({ id, name, page, text }) => ({ id, name, page, text }));
        const key = createHash('sha256').update(JSON.stringify([packetVersion, requestedGoal, material])).digest('hex');
        const cached = readPacket.get(key);
        if (cached) {
          const saved = JSON.parse(cached.packet);
          packet = { ...saved, sources: saved.sources.map(source => ({ ...excerpts.find(item => item.id === source.id), quote: source.quote })) };
        } else {
          const draft = cleanDraft(await model('draft', { excerpts: material, requestedGoal }), excerpts);
          if (!draft) throw failure(422, '材料还不足以支持一道能核对的证明题。请选择其他页或调整目标。');
          const review = await model('review', { excerpts: material, requestedGoal, draft });
          if (![review?.grounded, review?.sound, review?.hintsSafe, review?.variantInScope].every(value => value === true)) {
            throw failure(422, '这道题未通过材料与证明检查。请选择其他页或调整目标。');
          }
          signal.throwIfAborted();
          savePacket.run(key, JSON.stringify({ ...draft, sources: draft.sources.map(({ id, quote }) => ({ id, quote })) }));
          packet = draft;
        }
      }
      signal.throwIfAborted();
      const id = randomUUID();
      const state = { supported: {}, history: [], hints: {}, focus: null, attempted: false, lastProbe: '', variantStarted: false,
        variantAttempted: false, variantDone: false, lastRequest: '', lastResponse: null };
      insert.run(id, JSON.stringify(packet), JSON.stringify(state));
      return publicExercise(id, packet, state);
    }
    const id = crop(source.id, 36);
    const row = token.test(id) && get.get(id);
    if (!row) throw failure(404, '找不到这道练习。请在原来的 Mac 上打开，或从材料重新出题。');
    const packet = JSON.parse(row.packet);
    const state = JSON.parse(row.state);
    if (mode === 'exercise-status') return publicExercise(id, packet, state);
    const requestId = crop(source.requestId, 36);
    if (!token.test(requestId)) throw failure(400, '缺少答题回合编号。');
    if (requestId === state.lastRequest) return state.lastResponse;
    const lang = cleanLanguage(source.language);
    const view = turnView(source);
    const inkSignature = view.images && /^[a-f0-9]{64}$/.test(source.inkSignature ?? '') ? source.inkSignature : '';
    let action;
    if (mode === 'exercise-hint') {
      action = takeHint(packet, state, Boolean(view.images && (!state.variantStarted || inkSignature && inkSignature !== state.variantInk)));
    } else if (mode === 'exercise-deepen') {
      if (!publicState(state, packet).complete || state.variantStarted) throw failure(409, '补齐原证明后可以做一次变式。');
      state.variantStarted = true;
      state.variantInk = inkSignature;
      action = { text: packet.variant.question, kind: 'variant' };
    } else if (mode === 'exercise-turn') {
      if (!view.step && (!view.images || state.variantStarted && (!inkSignature || inkSignature === state.variantInk))) {
        return { exercise: publicExercise(id, packet, state), reply: null };
      }
      const result = await model('judge', {
        board: id,
        goal: packet.goal[lang], setup: packet.setup[lang], reference: packet.reference,
        sources: packet.sources.map(({ page, quote }) => ({ page, quote })),
        criteria: packet.checkpoints.map(item => item.criterion), terms: packet.terms.map(item => item.aliases),
        alreadySupported: Object.keys(state.supported).map(Number), previousStudentTurns: state.history,
        ...(state.variantStarted ? { variant: packet.variant.criterion, variantQuestion: packet.variant.question[lang] } : {}),
        drill: source.drill === true, ...view
      });
      action = applyJudgment(packet, state, view, result);
    } else throw failure(400, '未知的练习操作。');
    signal.throwIfAborted();
    const field = ['probe', 'variant', 'clarify'].includes(action?.kind) ? 'question' : 'answer';
    const reply = action ? { [field]: action.text[lang], language: lang, ...(action.issueLine ? { issueLine: action.issueLine } : {}),
      ...(typeof action.drill === 'boolean' ? { drill: action.drill } : {}) } : null;
    const response = { exercise: publicExercise(id, packet, state), reply, kind: action?.kind ?? 'silence' };
    state.lastRequest = requestId;
    state.lastResponse = response;
    if (update.run(JSON.stringify(state), id, row.revision).changes !== 1) {
      const current = JSON.parse(get.get(id).state);
      if (current.lastRequest === requestId) return current.lastResponse;
      throw failure(409, '另一台设备刚刚更新了这道题，请再试一次。');
    }
    return response;
  };
}
