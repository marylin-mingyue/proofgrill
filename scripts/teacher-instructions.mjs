import { readFileSync } from 'node:fs';

const skills = new URL('../.agents/skills/', import.meta.url);

function instructions(path) {
  return readFileSync(new URL(path, skills), 'utf8')
    .replace(/^---\n[\s\S]*?\n---\n/, '').trim();
}

export const teacherInstructions = instructions('proof-teacher/SKILL.md');
export const boardworkInstructions = instructions('proof-teacher/references/boardwork.md');
export const socraticInstructions = instructions('socratic-questioning/SKILL.md');
