import { createServer as createHTTPServer } from 'node:http';
import { createServer as createHTTPSServer } from 'node:https';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { resolve } from 'node:path';
import worker from '../dist/server/index.js';
import { createCodexTutor, proofSpeechLimit } from './codex-tutor.mjs';
import { createIpadAccess } from './ipad-access.mjs';
import { prepareMacSpeech, synthesizeMacSpeech } from './mac-speech.mjs';
import { convertDefenseSlides } from './defense-slides.mjs';

const options = process.argv.slice(2);
const ipadMode = options.includes('--ipad');
const localDefault = 8798;
const ipadDefault = 8943;
const port = Number(options.find(option => !option.startsWith('--')) || (ipadMode ? ipadDefault : localDefault));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a valid port.');
const tutor = ipadMode || options.includes('--codex') ? createCodexTutor(process.env.CODEX_TUTOR_BIN) : null;
const dataDirectory = resolve(process.env.PAPER_LAB_SYNC_DIR || resolve(import.meta.dirname, '../.study-sync'));
const studySync = tutor ? (await import('./study-sync.mjs')).createStudySync(dataDirectory, {
  directory: process.env.PAPER_LAB_COURSE_DIR, name: process.env.PAPER_LAB_COURSE_NAME
}) : null;
const exerciseCoach = tutor ? (await import('./exercise-coach.mjs')).createExerciseCoach(tutor, dataDirectory) : null;
const exerciseModes = new Set(['exercise-start', 'exercise-status', 'exercise-turn', 'exercise-hint', 'exercise-deepen']);
const transcribe = tutor && process.platform === 'darwin' ? await prepareMacSpeech() : null;
const canConnectIpad = Boolean(tutor) && process.platform === 'darwin';
const localPort = ipadMode ? localDefault : port;
const localOrigins = [`http://127.0.0.1:${localPort}`, `http://localhost:${localPort}`];
let ipadAccess;
let startingIpad;

function sendJSON(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function startIpad() {
  startingIpad ??= (async () => {
    const access = createIpadAccess(ipadMode ? port : ipadDefault);
    const server = createHTTPSServer(access.tls, (req, res) => handleRequest(req, res, access));
    server.listen(ipadMode ? port : ipadDefault, access.address);
    await once(server, 'listening');
    ipadAccess = access;
    return access;
  })().catch(error => {
    startingIpad = undefined;
    throw error;
  });
  return startingIpad;
}

async function serveIpadSetup(req, res, url) {
  if (url.pathname === '/api/ipad-setup/profile' && req.method === 'GET' && ipadAccess) {
    const profile = await readFile(ipadAccess.profilePath);
    res.writeHead(200, {
      'Content-Type': 'application/x-apple-aspen-config',
      'Content-Disposition': 'attachment; filename="Myerson-iPad-HTTPS.mobileconfig"',
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.end(profile);
  }
  if (req.method === 'GET' && url.pathname === '/api/ipad-setup') return sendJSON(res, 200, { available: canConnectIpad });
  if (req.method !== 'POST' || url.pathname !== '/api/ipad-setup') return sendJSON(res, 405, {});
  if (!canConnectIpad || req.headers.origin !== url.origin) return sendJSON(res, 403, {});
  try {
    const access = await startIpad();
    return sendJSON(res, 200, access.pairingDetails());
  } catch (error) {
    console.error('Could not start iPad access:', error.message);
    return sendJSON(res, 503, { busy: error.code === 'EADDRINUSE' });
  }
}

async function serveTutor(req, res, origin) {
  if (req.method === 'GET') return sendJSON(res, 200, { available: Boolean(tutor), transcription: Boolean(transcribe) });
  if (req.method !== 'POST') return sendJSON(res, 405, { error: '不支持此请求方法。' });
  if (req.headers.origin !== origin) return sendJSON(res, 403, { error: '请从 ProofGrill 页面发起请求。' });
  if (!tutor) return sendJSON(res, 503, { error: 'Codex 导师尚未连接到这台 Mac。' });
  if (req.headers['content-type'] !== 'application/json') return sendJSON(res, 415, { error: '需要使用 JSON 提交问题。' });

  const controller = new AbortController();
  res.on('close', () => controller.abort());
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 950000) return sendJSON(res, 413, { error: '材料过长。' });
  }
  let request;
  try {
    request = JSON.parse(body);
    if (!request || typeof request !== 'object') throw new Error('Invalid JSON');
  } catch {
    return sendJSON(res, 400, { error: '无法读取请求。' });
  }
  if (typeof request.mode === 'string' && request.mode.startsWith('exercise-internal-')) return sendJSON(res, 400, { error: '未知的练习操作。' });
  const longForm = ['roadmap', 'catalog', 'exercise-start', 'recap', 'defense', 'defense-review'].includes(request.mode);
  const pictures = ['catalog', 'read', 'proof', 'recap', 'exercise-turn', 'exercise-hint', 'exercise-deepen', 'defense'].includes(request.mode) ? request.source?.images : null;
  const textLength = Array.isArray(pictures) ? body.length - pictures.reduce(
    (total, image) => total + (typeof image?.data === 'string' ? image.data.length : 0), 0) : body.length;
  if (textLength > (longForm ? 42000 : 12000)) return sendJSON(res, 413, { error: longForm ? '材料过长。' : '问题过长。' });
  if (request.mode === 'proof' && req.headers.accept === 'application/x-ndjson') {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
    res.flushHeaders();
    const write = event => {
      if (!controller.signal.aborted && !res.writableEnded) res.write(JSON.stringify(event) + '\n');
    };
    try {
      const result = await tutor(request, controller.signal, reply => write({ type: 'reply', reply }));
      write({ type: 'complete', result });
    } catch (error) {
      write({ type: 'error', error: error.message });
    } finally {
      if (!controller.signal.aborted) res.end();
    }
    return;
  }
  try {
    const run = exerciseModes.has(request.mode) ? exerciseCoach : tutor;
    sendJSON(res, 200, { result: await run(request, controller.signal) });
  } catch (error) {
    if (!controller.signal.aborted) sendJSON(res, error.status ?? 500, { error: error.message });
  }
}

let activeTranscriptions = 0;
async function serveTranscription(req, res, url) {
  if (req.method !== 'POST') return sendJSON(res, 405, { error: '不支持此请求方法。' });
  if (req.headers.origin !== url.origin) return sendJSON(res, 403, { error: '请从白板发起转写。' });
  if (!transcribe) return sendJSON(res, 503, { error: 'Mac 转写暂不可用。' });
  if (req.headers['content-type'] !== 'audio/wav') return sendJSON(res, 415, { error: '无法读取录音格式。' });

  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 512000) return sendJSON(res, 413, { error: '这段录音太长。' });
    chunks.push(chunk);
  }
  const audio = Buffer.concat(chunks, length);
  if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') {
    return sendJSON(res, 400, { error: '无法读取录音。' });
  }
  if (activeTranscriptions >= 2) return sendJSON(res, 429, { error: '上一段录音还在转写。' });
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  activeTranscriptions += 1;
  try {
    const language = url.searchParams.get('lang');
    const fixedLanguage = url.searchParams.get('fixed') === '1';
    if (fixedLanguage && !['en-US', 'zh-CN'].includes(language)) {
      return sendJSON(res, 400, { error: '请选择英语或普通话。' });
    }
    const result = await transcribe(audio, language, controller.signal, { fixedLanguage });
    sendJSON(res, 200, result);
  } catch {
    if (!controller.signal.aborted) sendJSON(res, 502, { error: 'Mac 未能转写这段录音。' });
  } finally {
    activeTranscriptions -= 1;
  }
}

let activePlayback = 0;
async function servePlayback(req, res, url) {
  if (req.method !== 'POST') return sendJSON(res, 405, { error: '不支持此请求方法。' });
  if (req.headers.origin !== url.origin) return sendJSON(res, 403, { error: '请从白板播放语音。' });
  if (!transcribe) return sendJSON(res, 503, { error: 'Mac 朗读暂不可用。' });
  if (req.headers['content-type']?.split(';')[0] !== 'text/plain') return sendJSON(res, 415, { error: '无法读取朗读内容。' });
  req.setEncoding('utf8');
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > proofSpeechLimit) return sendJSON(res, 413, { error: '朗读内容太长。' });
  }
  if (!text.trim()) return sendJSON(res, 400, { error: '缺少朗读内容。' });
  if (activePlayback >= 2) return sendJSON(res, 429, { error: 'Mac 正在准备语音。' });
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  activePlayback += 1;
  try {
    const language = url.searchParams.get('lang') ?? 'en';
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(language)) return sendJSON(res, 400, { error: '无法识别朗读语言。' });
    const audio = await synthesizeMacSpeech(text, controller.signal, language);
    res.writeHead(200, { 'Content-Type': 'audio/mp4', 'Content-Length': audio.length, 'Cache-Control': 'no-store' });
    res.end(audio);
  } catch {
    if (!controller.signal.aborted) sendJSON(res, 502, { error: 'Mac 未能准备语音。' });
  } finally {
    activePlayback -= 1;
  }
}

async function handleRequest(req, res, ipad = null) {
  try {
    const origin = (ipad ? 'https' : 'http') + '://' + req.headers.host?.toLowerCase();
    if (!(ipad?.origins ?? localOrigins).includes(origin)) return sendJSON(res, 400, { error: '无法识别此访问地址。' });
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return sendJSON(res, 400, { error: '无法识别此请求地址。' });
    if (/^\/api\/ipad-setup(?:\/profile)?$/.test(url.pathname)) {
      if (ipad) return sendJSON(res, 404, {});
      return await serveIpadSetup(req, res, url);
    }
    if (ipad && url.pathname === '/pair') return await ipad.pair(req, res, url);
    if (ipad && !ipad.authorized(req)) {
      if (url.pathname.startsWith('/api/')) return sendJSON(res, 401, { error: '请打开白板并重新配对。' });
      const next = encodeURIComponent((url.pathname + url.search).slice(0, 180));
      res.writeHead(303, { 'Location': '/pair?next=' + next, 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (url.pathname === '/api/transcribe') return await serveTranscription(req, res, url);
    if (url.pathname === '/api/defense/slides') {
      if (req.method !== 'POST') return sendJSON(res, 405, {});
      if (req.headers.origin !== url.origin) return sendJSON(res, 403, {});
      const controller = new AbortController();
      res.on('close', () => controller.abort());
      try {
        const pdf = await convertDefenseSlides(req, controller.signal);
        res.writeHead(200, { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store', 'Content-Length': pdf.length });
        res.end(pdf);
      } catch (error) {
        if (!controller.signal.aborted) sendJSON(res, error.status ?? 500, { error: error.message, zh: error.zh });
      }
      return;
    }
    if (url.pathname === '/api/speak') return await servePlayback(req, res, url);
    if (url.pathname === '/api/agent') return await serveTutor(req, res, origin);
    if (studySync && /^\/api\/study-sync\/papers(?:\/|$)/.test(url.pathname)) return await studySync(req, res, url);
    const result = await worker.fetch(new Request(url, {
      method: req.method,
      headers: req.headers.range ? { Range: req.headers.range } : undefined
    }));
    const headers = Object.fromEntries(result.headers);
    if (ipad) {
      headers['Cache-Control'] = 'private, no-store';
      headers['X-Frame-Options'] = 'DENY';
      headers['Referrer-Policy'] = 'same-origin';
    }
    res.writeHead(result.status, headers);
    if (result.body) Readable.fromWeb(result.body).pipe(res);
    else res.end();
  } catch {
    if (!res.headersSent) sendJSON(res, 500, { error: '白板服务暂时遇到错误。' });
    else res.end();
  }
}

if (ipadMode) {
  const ipad = await startIpad();
  for (const origin of ipad.origins) console.log(origin + '/');
  console.log('iPad pairing code ' + ipad.code);
  console.log('iPad certificate profile ' + ipad.profilePath);
}
const server = createHTTPServer((req, res) => handleRequest(req, res));
server.listen(localPort, '127.0.0.1');
try {
  await once(server, 'listening');
  console.log(localOrigins[0]);
} catch (error) {
  if (!ipadMode || error.code !== 'EADDRINUSE') throw error;
  console.error('The Mac library port is already in use. The iPad address above is still available.');
}
