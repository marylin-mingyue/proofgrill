import { renderAnswerMath } from '/answer-math.js';

export function writeReadingCopy(container, text) {
  const formatted = document.createElement('div');
  formatted.textContent = text;
  renderAnswerMath(formatted);

  let paragraph;
  function appendInline(part) {
    if (!paragraph) {
      if (typeof part === 'string' && !part.trim()) return;
      paragraph = document.createElement('p');
      container.append(paragraph);
    }
    paragraph.append(part);
  }

  for (const node of [...formatted.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      const paragraphs = node.data.split(/\r?\n[ \t]*\r?\n/);
      for (const [index, part] of paragraphs.entries()) {
        if (index) paragraph = null;
        appendInline(paragraph ? part : part.trimStart());
      }
    } else if (node.querySelector?.('math[display="block"]')) {
      const equation = document.createElement('div');
      equation.className = 'reading-equation';
      equation.append(node);
      container.append(equation);
      paragraph = null;
    } else {
      appendInline(node);
    }
  }
}
