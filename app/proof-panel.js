import { sources, steps } from '/myerson-proof.js';
import { renderAnswerMath } from '/answer-math.js';

function writeProofText(line, text) {
  for (const part of text.split(/(∫\[[a-z0-9],[a-z0-9]\])/g)) {
    const bounds = /^∫\[([a-z0-9]),([a-z0-9])\]$/.exec(part);
    if (!bounds) {
      line.append(part);
      continue;
    }
    const lower = document.createElement('sub');
    const upper = document.createElement('sup');
    lower.textContent = bounds[1];
    upper.textContent = bounds[2];
    line.append('∫', lower, upper);
  }
}

export function renderProof(panel, activeId, jump) {
  const heading = document.createElement('h3');
  heading.textContent = 'Myerson 完整证明';
  const list = document.createElement('div');
  list.className = 'proof-steps';
  for (const [index, step] of steps.entries()) {
    const details = document.createElement('details');
    details.className = 'proof-step';
    details.dataset.step = step.id;
    details.open = step.id === activeId;
    const summary = document.createElement('summary');
    const number = document.createElement('span');
    number.className = 'proof-step-number';
    number.textContent = index + 1;
    const identity = document.createElement('span');
    const title = document.createElement('span');
    title.className = 'proof-step-title';
    title.textContent = step.title;
    const goal = document.createElement('span');
    goal.className = 'proof-step-goal';
    goal.textContent = step.goal;
    identity.append(title, goal);
    summary.append(number, identity);
    details.append(summary);

    const body = document.createElement('div');
    body.className = 'proof-step-body reading-copy';
    if (step.example) {
      const example = document.createElement('aside');
      example.className = 'proof-example';
      const label = document.createElement('h4');
      label.textContent = '买一张票';
      const copy = document.createElement('p');
      copy.textContent = step.example;
      renderAnswerMath(copy);
      example.append(label, copy);
      body.append(example);
    }

    for (const part of step.parts) {
      if (part.heading) {
        const subsection = document.createElement('h4');
        subsection.textContent = part.heading;
        body.append(subsection);
      } else if (part.tex) {
        const equation = document.createElement('div');
        equation.className = 'reading-equation';
        equation.textContent = '\\[' + part.tex + '\\]';
        renderAnswerMath(equation);
        body.append(equation);
      } else {
        const line = document.createElement('p');
        if (typeof part === 'string') {
          writeProofText(line, part);
          renderAnswerMath(line);
        } else {
          writeProofText(line, part.math);
          line.className = 'proof-math reading-equation';
          line.dir = 'ltr';
        }
        body.append(line);
      }
    }
    const refs = document.createElement('div');
    refs.className = 'proof-refs';
    const referenceLabel = document.createElement('p');
    referenceLabel.className = 'proof-refs-label';
    referenceLabel.textContent = '跳到原文';
    refs.append(referenceLabel);
    for (const id of step.refs) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button proof-ref';
      button.textContent = sources[id].label;
      button.addEventListener('click', () => jump(id));
      refs.append(button);
    }
    body.append(refs);
    details.append(body);
    list.append(details);
  }
  panel.replaceChildren(heading, list);
}
