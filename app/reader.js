const lesson = {
  otherBids: [5, 1],
  bids: [3, 7],
  winningRank: 2,
  transfer: { valuation: 3, fee: 8 },
  equationForType: { 3: 3, 7: 2 },
  typeForEquation: { 2: 7, 3: 3 },
  terms: {
    bids: 'y 和 z 是同一个竞拍者的两种可能估值。作者假设 y < z，也用它们表示可以提交的两个报价。',
    allocation: 'x(b) 是你报 b 时分到的东西，其他人的报价固定。这个例子只有一张票，所以中标是 1，落选是 0。',
    payment: 'p(b) 是你报 b 时实际支付的钱，由收费规则决定。报 y 对应 p(y)，报 z 对应 p(z)。',
  },
};
const storageKey = 'myerson-paper-reader-v1';
const initial = { paper: 'notes', opened: false, stage: 'example', equation: 4, valuation: 7, bid: 7, fee: 2, answer: null };
const stages = ['example', 'price', 'check'];
const equations = [2, 3, 4];

const find = (selector) => document.querySelector(selector);
const every = (selector) => [...document.querySelectorAll(selector)];
const format = (number) => String(number).replace('-', '−');
let state = restore();
let shownTerm = null;

function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
    return {
      paper: saved.paper === 'pdf' ? 'pdf' : 'notes',
      opened: saved.opened === true,
      stage: stages.includes(saved.stage) ? saved.stage : initial.stage,
      equation: equations.includes(saved.equation) ? saved.equation : initial.equation,
      valuation: lesson.bids.includes(saved.valuation) ? saved.valuation : initial.valuation,
      bid: lesson.bids.includes(saved.bid) ? saved.bid : initial.bid,
      fee: Number.isFinite(saved.fee) && saved.fee >= 0 && saved.fee <= 12 ? saved.fee : initial.fee,
      answer: lesson.bids.includes(saved.answer) ? saved.answer : null,
    };
  } catch {
    return { ...initial };
  }
}

function save() {
  try { sessionStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Storage is optional for reading. */ }
}

function drawPaper() {
  const pdf = state.paper === 'pdf';
  find('#paper-notes').hidden = pdf;
  find('#paper-pdf').hidden = !pdf;
  const frame = find('#pdf-frame');
  if (pdf && !frame.hasAttribute('src')) frame.src = frame.dataset.url;
  for (const choice of every('[data-paper]')) choice.setAttribute('aria-pressed', String(choice.dataset.paper === state.paper));
}

function drawEquation() {
  for (const row of every('[data-equation]')) {
    const active = Number(row.dataset.equation) === state.equation;
    row.dataset.active = String(active);
    if (active) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  }
  const button = find('#back-to-equation');
  button.textContent = '定位式 (' + state.equation + ')';
  button.setAttribute('aria-label', '定位到原文式 (' + state.equation + ')');
}

function drawTerm() {
  const note = find('#term-note');
  find('#term-text').textContent = shownTerm ? lesson.terms[shownTerm] : '';
  note.hidden = !shownTerm;
  for (const button of every('[data-term]')) button.setAttribute('aria-expanded', String(button.dataset.term === shownTerm));
}

function rank(bid) {
  return [...lesson.otherBids.map((value) => ({ bid: value, you: false })), { bid, you: true }]
    .sort((left, right) => right.bid - left.bid);
}

function outcome(valuation, bid, fee) {
  const place = rank(bid).findIndex((entry) => entry.you) + 1;
  const won = place === lesson.winningRank;
  return { place, won, payoff: won ? valuation - fee : 0 };
}

function addText(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
}

function drawExample() {
  const ranking = rank(state.bid);
  const list = find('#ranking');
  const items = ranking.map((entry, index) => {
    const row = document.createElement('li');
    row.dataset.self = String(entry.you);
    if (entry.you) row.classList.add(state.valuation === 3 ? 'low' : 'high');
    addText(row, 'span', '第 ' + (index + 1) + ' 名 · ' + (entry.you ? '你' : '其他人'));
    addText(row, 'strong', entry.bid + ' 元');
    addText(row, 'small', index + 1 === lesson.winningRank ? '拿到票' : '没拿到票');
    return row;
  });
  list.replaceChildren(...items);
  for (const button of every('[data-bid]')) button.setAttribute('aria-pressed', String(Number(button.dataset.bid) === state.bid));
  const yours = outcome(state.valuation, state.bid, state.fee);
  const result = find('#example-result');
  result.classList.toggle('high', state.valuation === 7);
  result.textContent = yours.won
    ? '你排第二，拿到票并付 ' + state.fee + ' 元。净收益 ' + state.valuation + ' − ' + state.fee + ' = ' + format(yours.payoff) + ' 元。'
    : '你排第 ' + yours.place + '，没拿到票，也不用付钱。净收益为 0。';
}

function payoffFeedback(valuation, fee) {
  const other = lesson.bids.find((bid) => bid !== valuation);
  const honest = outcome(valuation, valuation, fee).payoff;
  const deviating = outcome(valuation, other, fee).payoff;
  const delta = honest - deviating;
  if (delta === 0) return '如实报价和改报收益一样，都是 ' + format(honest) + ' 元。';
  if (delta > 0) return '如实报 ' + valuation + ' 元更划算，比改报多得 ' + format(delta) + ' 元。';
  return '改报 ' + other + ' 元更划算，比如实报价多得 ' + format(-delta) + ' 元。';
}

function drawPrice() {
  const fee = find('#fee');
  fee.value = state.fee;
  fee.setAttribute('aria-valuetext', state.fee + ' 元');
  find('#fee-output').textContent = state.fee + ' 元';
  const chart = find('#payment-plot');
  chart.style.setProperty('--fee-percent', 100 * state.fee / Number(fee.max) + '%');
  chart.setAttribute('aria-label', '中标收费 ' + state.fee + ' 元。真实估值为 3 元时，收费不超过 3 元才愿意如实报价。真实估值为 7 元时，收费至少为 7 元才愿意如实报价。');
  for (const row of every('[data-plot]')) row.dataset.selected = String(Number(row.dataset.plot) === state.valuation);
  const result = find('#price-result');
  result.classList.toggle('high', state.valuation === 7);
  find('#price-feedback').textContent = '票值 ' + state.valuation + ' 元时，' + payoffFeedback(state.valuation, state.fee);
  if (state.equation === 4) {
    find('#bridge-label').textContent = '式 (4) 要求';
    find('#bridge-formula').textContent = '7 ≤ 收费 ≤ 3';
    find('#bridge-verdict').textContent = '无解';
  } else {
    const other = lesson.bids.find((bid) => bid !== state.valuation);
    const honest = outcome(state.valuation, state.valuation, state.fee).payoff;
    const deviating = outcome(state.valuation, other, state.fee).payoff;
    find('#bridge-label').textContent = '代入式 (' + lesson.equationForType[state.valuation] + ')';
    find('#bridge-formula').textContent = format(honest) + ' ≥ ' + format(deviating);
    find('#bridge-verdict').textContent = honest >= deviating ? '成立' : '不成立';
  }
}

function drawQuiz() {
  const { valuation, fee } = lesson.transfer;
  for (const button of every('[data-answer]')) button.setAttribute('aria-pressed', String(Number(button.dataset.answer) === state.answer));
  const result = find('#quiz-result');
  result.hidden = state.answer === null;
  if (state.answer === null) return;
  const honest = outcome(valuation, valuation, fee).payoff;
  const selectedPayoff = outcome(valuation, state.answer, fee).payoff;
  result.textContent = state.answer === valuation
    ? '这样会拿到票，净收益是 ' + valuation + ' − ' + fee + ' = ' + format(honest) + ' 元。再想想，落选会怎样？'
    : '对。报 ' + state.answer + ' 元落选，净收益 ' + selectedPayoff + ' 元，比拿到票的 ' + format(honest) + ' 元更高。';
}

function drawLab() {
  find('#lab-intro').hidden = state.opened;
  find('#lab-active').hidden = !state.opened;
  for (const panel of every('.phase')) panel.hidden = panel.id !== 'phase-' + state.stage;
  for (const control of every('nav [data-stage]')) {
    control.setAttribute('aria-pressed', String(control.dataset.stage === state.stage));
  }
  for (const button of every('[data-value]')) button.setAttribute('aria-pressed', String(Number(button.dataset.value) === state.valuation));
  drawExample();
  drawPrice();
  drawQuiz();
}

function render() {
  drawPaper();
  drawEquation();
  drawLab();
}

function openExperiment(number) {
  const mobile = matchMedia('(max-width: 760px)').matches;
  if (state.opened && state.equation === number && state.stage !== 'check') {
    if (mobile) find('#lab').scrollIntoView({ block: 'start' });
    return;
  }
  if (!state.opened || state.stage === 'check') {
    state.stage = 'example';
  }
  if (lesson.typeForEquation[number] && state.equation !== number) {
    state.valuation = lesson.typeForEquation[number];
    if (!state.opened) state.bid = state.valuation;
  }
  state.opened = true;
  state.equation = number;
  render();
  save();
  if (mobile) find('#lab').scrollIntoView({ block: 'start' });
}

function goToEquation(number) {
  state.paper = 'notes';
  state.equation = number;
  drawPaper();
  drawEquation();
  drawPrice();
  save();
  const anchor = find('#eq-' + number);
  anchor.scrollIntoView({ block: 'nearest' });
  anchor.querySelector('button').focus({ preventScroll: true });
}

for (const button of every('[data-paper]')) {
  button.addEventListener('click', () => {
    state.paper = button.dataset.paper;
    drawPaper();
    save();
  });
}
for (const button of every('[data-term]')) {
  button.addEventListener('click', () => {
    if (shownTerm === button.dataset.term) return;
    shownTerm = button.dataset.term;
    drawTerm();
  });
}
find('#close-term').addEventListener('click', () => {
  const focusedTerm = shownTerm;
  shownTerm = null;
  drawTerm();
  find('[data-term="' + focusedTerm + '"]')?.focus();
});
for (const button of every('[data-open]')) {
  button.addEventListener('click', () => openExperiment(Number(button.dataset.open)));
}
for (const button of every('[data-stage]')) {
  button.addEventListener('click', () => {
    state.stage = button.dataset.stage;
    if (state.stage === 'check') state.equation = lesson.equationForType[lesson.transfer.valuation];
    drawLab();
    drawEquation();
    save();
  });
}
for (const button of every('[data-value]')) {
  button.addEventListener('click', () => {
    state.valuation = Number(button.dataset.value);
    state.equation = lesson.equationForType[state.valuation];
    drawLab();
    drawEquation();
    save();
  });
}
for (const button of every('[data-bid]')) {
  button.addEventListener('click', () => {
    state.bid = Number(button.dataset.bid);
    drawExample();
    save();
  });
}
find('#fee').addEventListener('input', (event) => {
  state.fee = event.currentTarget.valueAsNumber;
  drawPrice();
  save();
});
for (const button of every('[data-answer]')) {
  button.addEventListener('click', () => {
    state.answer = Number(button.dataset.answer);
    drawQuiz();
    save();
  });
}
find('#back-to-equation').addEventListener('click', () => goToEquation(state.equation));
find('#show-combined').addEventListener('click', () => goToEquation(4));
find('#read-on').addEventListener('click', () => goToEquation(4));

drawTerm();
render();
