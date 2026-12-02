import { execFile, execFileSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { spokenTutorText } from '../app/tutor-narration.js';

const run = promisify(execFile);
const workspace = resolve(import.meta.dirname, '../.ipad-preview');
const source = resolve(import.meta.dirname, 'mac-transcribe.swift');
const executable = resolve(workspace, 'mac-transcribe');
const say = '/usr/bin/say';
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });
let voices;
const whisperModel = resolve(workspace, 'whisper-multilingual.bin');
const whisperCommands = ['/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli'];

async function macTutorVoice(language) {
  voices ??= run(say, ['-v', '?'], { timeout: 2000 }).then(({ stdout }) => stdout.split('\n').flatMap(line => {
    const match = line.match(/^(.+?)\s+([a-z]{2,3})_([A-Z]{2})\s+#/);
    return match ? [{ name: match[1].trim(), language: match[2], locale: match[2] + '-' + match[3] }] : [];
  })).catch(() => []);
  const base = language.toLowerCase().split('-')[0];
  const installed = await voices;
  if (base === 'en') {
    return ['Ava (Premium)', 'Ava (Enhanced)', 'Samantha (Enhanced)', 'Samantha'].find(name =>
      installed.some(voice => voice.name === name)) ?? 'Samantha';
  }
  const local = installed.filter(voice => voice.language === base);
  const standard = { zh: 'Tingting', es: 'Mónica', fr: 'Thomas', ja: 'Kyoko', de: 'Anna', ko: 'Yuna', it: 'Alice', pt: 'Luciana' }[base];
  return local.find(voice => voice.locale.toLowerCase() === language.toLowerCase())?.name ??
    local.find(voice => voice.name === standard)?.name ?? local[0]?.name;
}

function pausedNarration(text) {
  return [...sentences.segment(spokenTutorText(text))].map(({ segment, index }) => {
    const pause = index > 0 && /^(?:for (?:example|instance)|now\b|try\b|what if\b)/i.test(segment);
    return (pause ? '[[slnc 140]] ' : '') + segment.trim();
  }).join(' ');
}

export async function synthesizeMacSpeech(text, signal, language = 'en') {
  const directory = await mkdtemp(resolve(tmpdir(), 'myerson-reply-'));
  try {
    const input = resolve(directory, 'reply.txt');
    const output = resolve(directory, 'reply.m4a');
    const voice = await macTutorVoice(language);
    if (!voice) throw new Error('No installed voice for this language');
    const english = /^en(?:-|$)/i.test(language);
    await writeFile(input, english ? pausedNarration(text) : text.replace(/\[\[[\s\S]*?\]\]|\[\[|\]\]/g, ' '), { mode: 0o600 });
    const render = name => run(say, ['-v', name, '-r', '165', '--file-format=m4af', '--data-format=aac',
      '-f', input, '-o', output], { signal, timeout: 8000 });
    try {
      await render(voice);
    } catch (error) {
      if (!english || voice === 'Samantha' || signal?.aborted) throw error;
      await rm(output, { force: true });
      await render('Samantha');
    }
    return await readFile(output);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function prepareMacSpeech() {
  const installed = await Promise.all(whisperCommands.map(file => access(file).then(() => file).catch(() => null)));
  const whisper = installed.find(Boolean);
  if (whisper && await access(whisperModel).then(() => true).catch(() => false)) return whisperTranscription(whisper);
  try {
    await mkdir(workspace, { recursive: true, mode: 0o700 });
    const current = await stat(executable).catch(() => null);
    if (!current || current.mtimeMs < (await stat(source)).mtimeMs) {
      execFileSync('swiftc', ['-parse-as-library', '-O', '-o', executable, source], { timeout: 30000, stdio: 'ignore' });
    }
  } catch {
    return null;
  }
  return async (wav, language, signal) => {
    const directory = await mkdtemp(resolve(tmpdir(), 'myerson-speech-'));
    try {
      const input = resolve(directory, 'phrase.wav');
      await writeFile(input, wav, { mode: 0o600 });
      const locale = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(language ?? '') ? language : 'en-US';
      const { stdout } = await run(executable, [input, locale],
        { signal, timeout: 28000, maxBuffer: 8192 });
      return { transcript: stdout.trim().slice(0, 600), language: locale };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };
}

function whisperTranscription(executable) {
  return async (wav, language, signal, { fixedLanguage = false } = {}) => {
    const directory = await mkdtemp(resolve(tmpdir(), 'tcs-whisper-'));
    try {
      const input = resolve(directory, 'speech.wav');
      const output = resolve(directory, 'result');
      await writeFile(input, wav, { mode: 0o600 });
      const modelLanguage = fixedLanguage ? (language === 'zh-CN' ? 'zh' : 'en') : 'auto';
      await run(executable, ['-m', whisperModel, '-l', modelLanguage, '-oj', '-np', '-sns', '-f', input, '-of', output],
        { signal, timeout: 28000, maxBuffer: 65536 });
      const decoded = JSON.parse(await readFile(output + '.json', 'utf8'));
      const transcript = decoded.transcription.map(segment => segment.text).join(' ').replace(/\s+/g, ' ').trim();
      return { transcript: transcript.slice(0, 600), language: fixedLanguage ? language : decoded.result.language };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };
}
