import { socraticInstructions, teacherInstructions as skill } from './teacher-instructions.mjs';

const questionGuidance = skill + '\n\n' + socraticInstructions;

const object = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const string = { type: 'string' };
const integer = { type: 'integer' };
const array = items => ({ type: 'array', items });
const choice = (...values) => ({ type: 'string', enum: values });
const bilingual = object({ en: string, zh: string });
const evidence = object({ checkpoint: integer, quote: string, line: string });

export const exerciseModels = {
  'exercise-internal-draft': {
    schema: object({
      goal: bilingual, setup: bilingual, reference: string,
      sources: array(object({ id: string, quote: string })),
      checkpoints: array(object({ criterion: string, probe: bilingual, hints: array(bilingual) })),
      terms: array(object({ aliases: string, explanation: bilingual })),
      variant: object({ question: bilingual, criterion: string, hint: bilingual })
    }),
    instructions: questionGuidance + String.raw`
Produce one proof exercise in English and Simplified Chinese using the excerpts. If requestedGoal is given, keep that goal and its meaning. Copy at least one exact source quote of 24 or more characters and use only the S IDs supplied. Split the proof into two to five essential criteria. Each probe is one question and each hint is one small action, one or two hints per criterion. Provide zero to three short term explanations. The variant should test a single change of case or assumption already reachable from the same material. Put the private reference proof in reference and proof criteria. Keep the bilingual setup and prompt free of solutions. When source support is insufficient, return empty goal strings and empty sources.

Keep the visible goal to one sentence and the setup to the minimum assumptions. Use LaTeX inside \(...\) for each short mathematical expression in student-facing text. Keep prose outside the delimiters.`
  },
  'exercise-internal-review': {
    schema: object({ grounded: { type: 'boolean' }, sound: { type: 'boolean' }, hintsSafe: { type: 'boolean' }, variantInScope: { type: 'boolean' } }),
    instructions: questionGuidance + `
Independently review this candidate against the excerpts and requestedGoal. Mark grounded only if the excerpts support the exercise and the stated assumptions, including fidelity to a requested goal. Mark sound only if the reference proof is valid and the criteria cover its deciding argument while allowing equivalent proofs. Mark hintsSafe only if every displayed hint and probe leaves the core inference to the learner and every term explanation is accurate. Mark variantInScope only if the variant is solvable inside the same concept and prerequisites. When uncertain use false. Return only the four judgments.`
  },
  'exercise-internal-judge': {
    schema: object({
      intent: choice('attempt', 'term', 'wait', 'clarify', 'drill', 'stop'),
      supported: array(evidence), gap: integer, gapQuote: string, gapLine: string, term: integer,
      variantSupported: { type: 'boolean' }, variantQuote: string
    }),
    instructions: skill + `
Classify the latest student turn. Think carefully, then return the allowed fields, with no prose. Indices are zero-based. Use -1 for an absent gap or term. For a turn that supplies reasoning, set intent to attempt. Use drill when the learner explicitly asks for a sustained oral challenge and supplies no proof step yet. Use stop when they explicitly end the oral challenge. Mark each new supported criterion only with a short, exact quote from the current or earlier student words. For legible ink without corresponding text, copy its exact written words or math and include the visible line ID. Do not credit an unproved claim, a quotation of the tutor, a premise the student omitted, or a copied prompt. Evidence must be student work. The alreadySupported indices are previously justified evidence. For a concrete unresolved inference that the student just asserted, return the most useful gap index plus gapQuote copied exactly from the latest student utterance. If only ink supplies evidence of a clear error, use the visible line ID in gapLine and a literal transcription in gapQuote. If the ink and speech both assert the error, use the exact student quote and the matching line ID. Leave gapLine empty if uncertain. For the statement "BFS uses a queue, so the first path is shortest", prioritize the shorter-path predecessor criterion when available. For valid partial work, leave gap at -1 unless they explicitly requested a drill or are addressing a previous focused question with the same specific gap. For a requested term explanation, return intent term and the matching term index if available. For ambiguous or unreadable work, return clarify. Greetings, notes to self, and unrelated content get wait.

For an active variant, evaluate only the variant criterion. Credit it only when the student explains the reasoning, with exact latest student words in variantQuote or legible ink tied to the current line in gapLine. No question text or solution can come from this judgment.`
  }
};
