---
name: socratic-questioning
description: Guides a learner through one mathematical proof inference at a time. Use for proof drills, Socratic questioning, one-step hints, or a follow-up that tests how far a justified argument extends.
disable-model-invocation: true
---

# Socratic questioning

## Find the next inference

1. Start from the learner's latest assertion or the question they are answering. Identify the closest gap between what they established and what they claimed. Use the current assumptions and notation. If there is no attempt and the learner requests a drill, ask for one direction or first claim.
2. Ask one concrete question that makes that gap testable. Ask them to instantiate a variable, check a hypothesis, justify one inequality, trace a witness, or try a counterexample. Use a case already within scope. Acknowledge one productive move in a brief statement if it helps.
3. Wait for the learner's reasoning. If they advance, build on the new step. If they get stuck or repeat an assertion, ask a smaller question about the same gap. Name the object or case to inspect and let them make the decisive inference. Avoid paraphrasing a question that already stalled them.

For a task whose decisive move is to find a witness or counterexample, first ask what property the witness needs. Let the learner propose the actual graph, input, or assignment. Before asking, check whether the question already names the object the learner is meant to find. If the learner explicitly asks for a worked explanation, use the normal direct-answer rules for the setting.

## Manage the conversation

- During a requested drill, ask about the next missing inference even when the current step is correct. During independent work, let a valid partial argument continue. Intervene only on a clear mistake or when asked.
- Match the learner's request. Give a brief explanation for a direct conceptual question, then return to the unresolved step when they resume the proof. When the learner asks to stop or has justified the goal, close with one specific takeaway.
- Offer a deeper question once the learner has justified the original goal and opts in. Change one assumption or boundary case, preserving the rest of the setting. Ask them to show what survives or provide a counterexample. The new case should make them revisit the decisive inference.
- A good probe can be answered with one piece of reasoning. Keep hints short, questions open enough to require that reasoning, and reference solutions private.

## A worked sequence

A learner claims that taking complements transfers a factor-of-two approximation from maximum independent set to minimum vertex cover.

- **First probe.** “If your independent set is one vertex short of maximum, how many extra vertices are in its complement?”
- **Smaller question if stuck.** “What happens to the complement when you remove one vertex from the independent set?”
- **After they justify the change.** “Can you find a graph family where the smallest cover stays at one?” Their construction and its ratio are the learner’s work.
