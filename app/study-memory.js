import { appendStudyMemory, listStudyMemory } from './proof-notes.js';

const memoryKey = 'tcs-study-memory';
const generationKey = memoryKey + '-generation';
let generation = '';
try { generation = localStorage.getItem(generationKey) ?? ''; } catch {}
export function memoryGeneration() { return generation; }
export function changeMemoryGeneration() {
  generation = crypto.randomUUID();
  try { localStorage.setItem(generationKey, generation); } catch {}
  window.dispatchEvent(new Event('study-memory'));
}
window.addEventListener('storage', event => {
  if (event.key !== generationKey) return;
  generation = event.newValue ?? '';
  window.dispatchEvent(new Event('study-memory'));
});
export function memoryEnabled() {
  try { return localStorage.getItem(memoryKey) !== 'off'; }
  catch { return true; }
}

export function setMemoryEnabled(value) {
  try { localStorage.setItem(memoryKey, value ? 'on' : 'off'); } catch {}
  changeMemoryGeneration();
}

function terms(text) {
  return new Set(text.toLowerCase().match(/[a-z0-9]{3,}|\p{Script=Han}/gu) ?? []);
}

export async function relevantMemory(id, prompt) {
  if (!id || !memoryEnabled()) return [];
  const entries = await listStudyMemory(id).catch(() => []);
  const words = terms(prompt);
  const ranked = entries.map((entry, index) => {
    const matches = [...terms(entry.question)].filter(word => words.has(word)).length;
    return { entry, score: matches * 5 + index / 16 };
  }).sort((a, b) => b.score - a.score);
  return ranked.slice(0, 3).map(({ entry }) => ({ question: entry.question, answer: entry.answer, kind: entry.kind }));
}

export function rememberExchange(id, kind, question, answer, explanationId) {
  if (!id || !question || !answer || !memoryEnabled()) return;
  void appendStudyMemory(id, { kind, question: question.slice(0, 450), answer: answer.slice(0, 650), date: Date.now(), explanationId }).catch(() => {});
}
