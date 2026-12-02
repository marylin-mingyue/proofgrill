import { readFileSync } from 'node:fs';

const skillDirectory = new URL('../.agents/skills/proof-teacher/', import.meta.url);

export const teacherInstructions = readFileSync(new URL('SKILL.md', skillDirectory), 'utf8')
  .replace(/^---\n[\s\S]*?\n---\n/, '').trim();
export const boardworkInstructions = readFileSync(new URL('references/boardwork.md', skillDirectory), 'utf8').trim();
