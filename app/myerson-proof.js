export const sources = {
  environment: { page: 2, label: '单参数环境 · 第 2 页', pattern: /single.parameter environments/i },
  utility: { page: 2, label: '效用模型 · 第 2 页', pattern: /quasilinear utility model/i },
  dsic: { page: 4, label: '固定其他报价 · 第 4 页', pattern: /for now, fix/i },
  theorem: { page: 4, label: '定理 4.3 · 第 4 页', pattern: /theorem\s+4\.3\s*\(myerson/i },
  monotone: { page: 3, label: '定义 4.2 · 第 3 页', pattern: /definition\s+4\.2\s*\(monotone/i },
  high: { page: 4, label: '式 (2) · 第 4 页', pattern: /\(2\)/g, equation: true },
  low: { page: 5, label: '式 (3) · 第 5 页', pattern: /\(3\)/g, equation: true },
  bounds: { page: 5, label: '式 (4) · 第 5 页', pattern: /\(4\)/g, equation: true },
  missing: { page: 5, label: '原文留给读者的一步 · 第 5 页', pattern: /do you see why/i },
  jumps: { page: 5, label: '分段常数付款式 · 第 5 页', pattern: /\(6\)/g, equation: true },
  smooth: { page: 6, label: '可微情形付款式 · 第 6 页', pattern: /\(7\)/g, equation: true },
  verify: { page: 6, label: '验证诚实报价 · 第 6 页', pattern: /we give a proof by picture/i }
};

export const smoothPaymentExplanation = String.raw`比如你报 7 元，其他人的报价固定，就把自己的试探报价 $z$ 从 0 扫到 7。每一小段的付款增量，是当前报价乘这一小段带来的分配量变化。

原讲义式 (7) 假设分配函数可微，并把报 0 时的付款设为 0。竞拍者 $i$ 报 $b_i$ 时，付款为
\[
p_i(b_i,b_{-i})=\int_0^{b_i} z\,\frac{\mathrm{d}}{\mathrm{d}z}x_i(z,b_{-i})\,\mathrm{d}z.
\]
$b_{-i}$ 是其他竞拍者的报价向量。在积分过程中它固定，变化的是自己的试探报价 $z$。`;

export const steps = [
  {
    id: 'model', title: '固定其他人的报价', goal: '把一个多人的机制问题化成一条分配曲线。',
    parts: [
      '固定任意一个竞拍者 i，以及其他人的报价 b₋ᵢ。用 x(t) 和 p(t) 记 i 报价 t 时拿到的数量和实际付款。x(t) 可以是一张票的中标概率。真实估值 v 是每单位分配给他带来的价值，报价 t 是他交给机制的数字。',
      { math: 'uᵥ(t) = v · x(t) − p(t)' },
      'DSIC 要求所有真实估值 v 和所有备选报价 t 都满足 uᵥ(v) ≥ uᵥ(t)。固定的 i 和 b₋ᵢ 都是任意的。',
      { math: 'uᵥ(v) ≥ uᵥ(t)　对所有 v, t ≥ 0' }
    ],
    refs: ['environment', 'utility', 'dsic']
  },
  {
    id: 'incentives', title: '写出两种估值的激励约束', goal: '同一套收费必须同时服务心里估值不同的人。',
    parts: [
      '任选两种可能的估值 0 ≤ y < z。先令真实估值为 z，比较诚实报 z 和改报 y。两种收益都用真实估值 z 计算。',
      { math: 'z · x(z) − p(z) ≥ z · x(y) − p(y)　　 (2)' },
      '再令真实估值为 y，比较诚实报 y 和改报 z。现在两种收益都用真实估值 y 计算。',
      { math: 'y · x(y) − p(y) ≥ y · x(z) − p(z)　　 (3)' }
    ],
    refs: ['high', 'low']
  },
  {
    id: 'bounds', title: '把两条约束变成同一个付款差', goal: '让两条不等式的中间量完全相同。',
    parts: [
      '记 D = x(y) − x(z)，Δp = p(y) − p(z)。式 (2) 两边加 p(y) 再减 z · x(z)，得到 Δp ≥ zD。它给出了下界。',
      { math: 'p(y) − p(z) ≥ z · x(y) − z · x(z) = zD' },
      '式 (3) 两边加 p(y) 再减 y · x(z)，得到 yD ≥ Δp。它给出了上界。把两条约束放在一起就是式 (4)。',
      { math: 'zD ≤ Δp ≤ yD　　 (4)' }
    ],
    refs: ['high', 'low', 'bounds']
  },
  {
    id: 'monotonicity', title: '补齐从式 (4) 到单调性的证明', goal: '原文在这里邀请读者自己推出结论。',
    parts: [
      '由式 (4) 的传递性，去掉中间的 Δp 得到 zD ≤ yD。两边减去 yD，得到',
      { math: '(z − y)D ≤ 0' },
      '因为 z > y，z − y 是正数。两边除以它时不等号方向保持不变，所以 D ≤ 0。代回 D 的定义得到',
      { math: 'x(y) ≤ x(z)　对所有 0 ≤ y < z' },
      '由于 i、b₋ᵢ、y 和 z 都是任意选的，这正是分配规则单调的定义。DSIC 因此要求 x 单调。等号允许两种报价获得相同分配。'
    ],
    refs: ['bounds', 'missing', 'monotone']
  },
  {
    id: 'uniqueness', title: '为什么付款规则是唯一的', goal: '给定分配曲线，诚实报价的收益就被确定了。',
    example: String.raw`其他人最高报 5 元，报价超过 5 元就能拿到票。你报 7 元，分配曲线下的面积是 $7-5=2$，所以支付 $7-2=5$ 元。`,
    parts: [
      { heading: '先比较两种估值' },
      String.raw`令 $U(t)=t\,x(t)-p(t)$，表示估值为 $t$ 时诚实报价的收益。取 $0\le a<t$。估值 $t$ 的人可以改报 $a$，估值 $a$ 的人也可以改报 $t$。分别应用 DSIC，得到下面两条约束。`,
      { tex: String.raw`\begin{aligned}U(t)&\ge U(a)+(t-a)x(a)\\U(a)&\ge U(t)-(t-a)x(t)\end{aligned}` },
      { heading: '把约束沿报价区间相加' },
      '移项后，同一个收益差同时有下界和上界。',
      { tex: String.raw`(t-a)x(a)\le U(t)-U(a)\le (t-a)x(t)` },
      String.raw`将 $[0,b]$ 划分为 $0=t_0<\cdots<t_m=b$。在每个小区间上应用这个双边界并相加。中间的收益项相消，于是 $U(b)-U(0)$ 夹在 $x$ 的左端点和与右端点和之间。`,
      { heading: '把分割变细，推出付款公式' },
      String.raw`由于 $x$ 单调，上下和之差至多为「最长小区间的长度 × $[x(b)-x(0)]$」。最长长度趋于零时，两和收敛到同一个黎曼积分。由 $p(0)=0$ 得 $U(0)=0$，于是诚实收益与付款都由分配曲线确定。`,
      { tex: String.raw`\begin{aligned}U(b)&=\int_0^b x(t)\,\mathrm{d}t\\p(b)&=b\,x(b)-\int_0^b x(t)\,\mathrm{d}t\end{aligned}` },
      String.raw`右边只取决于给定的分配曲线，所以每个竞拍者在每组其他报价下的付款都唯一。分段常数的曲线给出按跳点收费的式 (6)。若 $x$ 连续可微，分部积分给出式 (7)。`
    ],
    refs: ['theorem', 'bounds', 'jumps', 'smooth']
  },
  {
    id: 'existence', title: '验证按这个公式收费确实能诚实实现', goal: '分别检查低报和高报都不能增加收益。',
    parts: [
      '给定任何单调的可行分配 x，按上一步的公式定义 p。真实估值 v、报价 b 时，代入付款得到 uᵥ(b) = (v − b)x(b) + ∫[0,b] x(t) dt，诚实效用为 uᵥ(v) = ∫[0,v] x(t) dt。',
      '如果低报 b < v，诚实与低报的收益差为下式。区间内 x(t) ≥ x(b)，所以差非负。',
      { math: 'uᵥ(v) − uᵥ(b) = ∫[b,v] [x(t) − x(b)] dt ≥ 0' },
      '如果高报 b > v，收益差为下式。区间内 x(t) ≤ x(b)，所以差同样非负。b = v 时差为零。',
      { math: 'uᵥ(v) − uᵥ(b) = ∫[v,b] [x(b) − x(t)] dt ≥ 0' },
      '每个竞拍者对任意其他报价都能以诚实报价取得最大收益，因此机制是 DSIC。又因为 0 ≤ x(t) ≤ x(b)（0 ≤ t ≤ b），付款满足 0 ≤ p(b) ≤ b · x(b)，也符合讲义的付款约束。'
    ],
    refs: ['utility', 'smooth', 'verify']
  }
];

export function topicForSelection(source) {
  const line = source.quote.replace(/\s+/g, ' ');
  const hasEquation = (number, page) => source.page === page && new RegExp('\\(' + number + '\\)').test(line);
  if (hasEquation(4, 5) || (source.formulas?.includes(4) && /[≤≥]|x\s*\(|p\s*\(/.test(line))) return 'bounds';
  if (hasEquation(2, 4) || hasEquation(3, 5) || source.formulas?.some(number => number === 2 || number === 3)) return 'incentives';
  if (source.page === 5 && /do you see why|major component/i.test(line)) return 'monotonicity';
  if (source.page === 4 && /monoton|implementable/i.test(line)) return 'monotonicity';
  if (source.page === 5 && (source.formulas?.includes(6) || /payment formula|jump in|\(6\)/i.test(line))) return 'uniqueness';
  if (source.page === 6 && (source.formulas?.includes(7) || /\(7\)|differentiable/i.test(line))) return 'uniqueness';
  return 'model';
}
