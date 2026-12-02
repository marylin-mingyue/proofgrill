# Guided proof practice

Open the whiteboard from the PDF you want to study, or attach a handout in the whiteboard setup. Set the page range, then choose a proof goal or ask the tutor to turn a claim in those pages into a problem. The whiteboard shows the task and its assumptions. The problem source opens the relevant material.

## Reproduce the demo

1. After starting ProofGrill with `npm start`, open [Blackboard](http://127.0.0.1:8798/voice.html?standalone=1) and choose **Try a sample proof**. **Problem source** opens the bundled handout.
2. Show why an independent set misses every edge internally exactly when its complement meets every edge. Use the complement size to derive the new threshold and explain how to compute the output instance. Write and discuss the proof, or submit it through the keyboard icon.
3. Choose **Try a variation** after the tutor credits the proof. Try the approximation question. The lightbulb gives one hint after your attempt. Submit a graph family and justify the ratio.
4. Choose **End meeting**, then **Export PDF**. The export includes your writing and puts the tutor's session review after it.

This sample starts with a checked problem, proof criteria, and a fixed follow-up. The tutor assesses each submission with the signed-in Codex session.

## What the tutor can do

- Let the student attempt the proof. For an unfinished but valid step, keep the board quiet. For a concrete gap, use one question tied to the student's words or the current proof line.
- Answer a prerequisite question with a short definition or small example. The lightbulb reveals one cue for the current step after an attempt.
- After the student justifies the proof, offer an optional variation that tests the same idea. The variant has its own attempt and completion state.

Each problem has private teacher notes. They record evidence from the source, assumptions, a reference proof, criteria, short hints, and one variation. The reviewed breadth-first search exercise can match source pages that present the layer algorithm and its distance claim. For new topics the server drafts a packet, checks that citations are exact excerpts, and runs a separate model review for soundness, scope, and answer leakage before accepting and caching it. Model-assisted review is a screening step. Judging a student's argument is also a model judgment, with evidence required for each credited claim.

[The teacher skill](../.agents/skills/proof-teacher/SKILL.md) supplies the teaching rules. [Socratic questioning](../.agents/skills/socratic-questioning/SKILL.md) guides the follow-up questions and hints. The server owns the proof state and chooses from recorded prompts. A model judgment cannot supply arbitrary text to the board, request a variation before completion, or return the reference proof.

## Research and verification

- The attempt-first hint flow follows the design of a randomized high-school mathematics experiment that used teacher-authored, problem-specific hints. Guardrails mitigated a drop in unaided scores, while the guarded tutor group did not significantly outperform the unaided control group on the exam. [Bastani et al., PNAS](https://www.pnas.org/doi/10.1073/pnas.2422633122)
- Proof feedback is anchored to the learner's work. An undergraduate discrete mathematics study found higher homework performance during AI access and no detectable gain on independent exams. That distinction motivates the optional new case as a check for transfer. [Chat-Based Support Alone May Not Be Enough](https://arxiv.org/abs/2602.18807)
- A preregistered graduate finance experiment compared a structured tutor grounded in course materials with self-study where consumer AI remained available. Students with the structured tutor did better on the study assessment, while voice and text produced equivalent weekly mastery within the study's chosen bounds. This supports prioritizing the teaching sequence and testing transfer independently of voice delivery. [When AI Tutors Speak](https://arxiv.org/abs/2609.23958)
- The local checks cover correctness, locating misconceptions, and the specificity of a hint separately. They are project tests inspired by tutoring benchmarks. [MathTutorBench](https://eth-lre.github.io/mathtutorbench/)

Run `node --test` to check the attempt gate, evidence validation, one-step hints, variant access, grounding, and cached packet isolation. Automated checks evaluate tutor behavior. Measuring learning gains requires independent student work.
