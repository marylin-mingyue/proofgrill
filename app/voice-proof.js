export const ranges = {
  whole: {
    label: '式 (2)–(4) · 第 4–5 页', from: 4, to: 5,
    goal: '从两条诚实报价约束推出，固定其他人报价时，提高报价不会减少分配。'
  },
  incentives: {
    label: '式 (2) 和 (3) · 第 4–5 页', from: 4, to: 5,
    goal: '从真实估值出发，写出两种估值下的诚实报价约束，并指出它们分别限制哪一边的付款差。'
  },
  bounds: {
    label: '只练式 (4) · 第 5 页', from: 5, to: 5,
    goal: '从式 (4) 的付款差上下界推出分配规则的单调性。'
  },
  payment: {
    label: '式 (7) · 第 6 页', from: 6, to: 6,
    goal: '由付款的导数和零报价时的付款条件写出式 (7)，说明积分变量和上下限。'
  },
  custom: { label: '自定页码和目标', from: 4, to: 5, goal: '' }
};

const incentives = 'Hold the other bids fixed. A true value v is independent of the bid b. Utility is v*x(b)-p(b). Truthfulness compares bids at the SAME true value.';
const bounds = 'With y<z and D=x(y)-x(z), truthfulness implies zD <= p(y)-p(z) <= yD. Thus D<=0. Equal allocations are allowed.';
const payment = 'Equation (7) assumes smooth allocation and zero payment at bid zero. It integrates t times the derivative of x_i at (t,b_-i) with respect to t from 0 to b_i, holding b_-i fixed.';

export const referenceFacts = {
  whole: incentives + ' ' + bounds,
  incentives,
  bounds,
  payment
};
