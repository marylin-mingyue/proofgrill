import { readFileSync } from 'node:fs';
import { sampleProof } from '../app/sample-proof.js';

const bilingual = (en, zh) => ({ en, zh });

const sampleHandout = readFileSync(new URL('../app/independent-set-vertex-cover.txt', import.meta.url), 'utf8');
const sampleQuote = 'An independent set contains no pair of adjacent vertices. A vertex cover contains at least one endpoint of every edge.';
export const sampleExercise = {
  goal: bilingual('Prove the complement equivalence and give a polynomial-time reduction from Independent Set to Vertex Cover.',
    '证明独立集与顶点覆盖的补集等价，并给出从独立集到顶点覆盖的多项式时间归约。'),
  setup: bilingual(
    String.raw`Let \(G=(V,E)\) be a finite simple undirected graph, \(n=|V|\), and \(0\le k\le n\). Given \(G\) and \(k\), reduce the existence of an independent set of size at least \(k\) to the existence of a vertex cover of at most your chosen size.`,
    String.raw`设 \(G=(V,E)\) 是有限无向简单图，\(n=|V|\)，且 \(0\le k\le n\)。给定 \(G\) 和 \(k\)，把能否找到至少 \(k\) 个顶点的独立集转化为顶点覆盖判定问题。`),
  reference: 'Set C = V minus I. An edge has both endpoints in I exactly when C misses it. Thus I is independent iff C is a cover. Complements have sizes n minus each other, so size at least k corresponds to size at most n-k. Copy G and compute n-k in polynomial time. If a 2-approximate independent set is complemented, the cover ratio can be unbounded. A star with 2r leaves has maximum independent set size 2r and minimum cover size 1. Taking any r leaves meets the factor-2 guarantee; the complement has the center and remaining r leaves, so its ratio is r+1. Accept other valid families.',
  sources: [{ id: 'S1', name: sampleProof.name, fileId: sampleProof.id, page: null, text: sampleHandout, quote: sampleQuote }],
  checkpoints: [
    {
      criterion: 'Justifies both directions of the complement equivalence by explaining that an edge lies entirely in I exactly when its complement C misses the edge. Accept a single iff argument.',
      probe: bilingual('What does an edge missed by the complement tell you about its two endpoints?', '如果补集漏掉了一条边，这条边的两个端点分别在哪里？'),
      hints: [bilingual('Pick one edge and check where its endpoints lie.', '拿一条边，分别看看两个端点落在哪个集合里。')]
    },
    {
      criterion: 'Uses the size of the complement to show that size at least k corresponds to size at most n-k, with the inequality directions correct.',
      probe: bilingual('What inequality does an independent set of size at least k give you for its complement?', '独立集的大小至少为 k，这会给它的补集大小什么不等式？'),
      hints: [bilingual('Write the sum of the sizes of the two complementary sets.', '先写出两个互为补集的集合大小之和。')]
    },
    {
      criterion: 'Specifies the output instance (same graph and threshold n-k) and explains why copying the graph or computing the size and subtracting k takes polynomial time.',
      probe: bilingual('What is your output instance, and how do you compute it?', '归约输出什么实例？怎么计算它？'),
      hints: [bilingual('State separately what happens to the graph and to the threshold.', '分别说明图和阈值各怎么处理。')]
    }
  ],
  terms: [
    { aliases: 'vertex cover, cover, 顶点覆盖', explanation: bilingual('A vertex cover includes at least one endpoint of every edge.', '顶点覆盖包含每条边的至少一个端点。') },
    { aliases: 'independent set, independent, 独立集', explanation: bilingual('An independent set has no edge joining two of its members.', '独立集内部的任意两个顶点之间都没有边。') }
  ],
  variant: {
    question: bilingual('Can a 2-approximate independent set have a complement with an unbounded vertex-cover ratio? Give a graph family and justify the ratio.',
      '一个 2-近似独立集的补集，其顶点覆盖近似比能任意大吗？给出一族图并说明理由。'),
    criterion: 'Exhibits a graph family, a qualifying independent set of size at least half the maximum, and an unbounded ratio of complement size to minimum cover size. In a star with 2r leaves, alpha=2r, tau=1, and choosing r leaves gives complement size r+1. Accept other valid families.',
    hint: bilingual('Try keeping the minimum cover size fixed at one.', '试着让最小顶点覆盖的大小固定为 1。')
  },
  provenance: 'reviewed'
};

const bfs = {
  goal: bilingual('Prove that BFS records the shortest distance when it first discovers a vertex.',
    '证明 BFS 第一次发现顶点时记录的距离等于从起点到它的最短距离。'),
  setup: bilingual('Use FIFO BFS on an unweighted graph from s. Mark vertices on discovery and count edges.',
    '从起点 s 在无权图上运行 FIFO BFS。首次发现顶点时标记，距离按边数计算。'),
  reference: 'Each assigned distance is the length of a path via discovery parents. FIFO processes successive distance layers because new distance-k+1 vertices join after all remaining distance-k vertices. Induct along a true shortest path: the predecessor of a vertex at true distance d has recorded distance d-1 and is processed before any layer > d-1; the vertex is discovered by then with distance at most d. The path witness gives the reverse inequality. A correct layer invariant or equivalent induction is acceptable.',
  checkpoints: [
    {
      criterion: 'Shows every recorded distance is realized by a path, e.g. following discovery parents increases the length by one per edge.',
      probe: bilingual('What path has exactly the distance you just recorded?', '哪条路径的长度恰好等于你刚记录的距离？'),
      hints: [bilingual('Look at the vertex that discovered v.', '先看发现 v 的那个顶点。')]
    },
    {
      criterion: 'Justifies FIFO layer order: distance-d vertices already in the queue precede newly appended distance-(d+1) vertices.',
      probe: bilingual('When processing layer d, where are newly discovered vertices queued relative to the rest of layer d?',
        '处理第 d 层时，新发现的顶点和队列里剩下的第 d 层顶点，谁先出队？'),
      hints: [bilingual('Separate the vertices already in the queue from the new arrivals.', '先区分已经在队列里的顶点和刚入队的顶点。')]
    },
    {
      criterion: 'Rules out a shorter path by using its predecessor in an earlier true layer and the FIFO ordering, or an equivalent induction that gives the shortest-path lower bound.',
      probe: bilingual('Suppose there is a shorter path to v. When would its predecessor on that path have been processed?',
        '假设有一条到 v 的更短路径，那条路径上 v 的前驱会在什么时候被处理？'),
      hints: [bilingual('Mark the distance of that predecessor first.', '先标出那个前驱的距离。'),
        bilingual('Compare the predecessor’s layer with the layer that first discovered v.', '比较前驱所在的层和首次发现 v 的顶点所在的层。')]
    }
  ],
  terms: [
    { aliases: 'FIFO, queue, 队列, 先进先出',
      explanation: bilingual('FIFO means the vertex that entered first leaves first. Think of a line at a ticket counter.',
        'FIFO 就是先进先出。比如排队买票，先来的人先走到窗口。') },
    { aliases: 'predecessor, previous vertex, 前驱',
      explanation: bilingual('On a path s → a → v, the predecessor of v is a, the vertex one edge before it.',
        '在路径 s → a → v 上，v 的前驱是 a，也就是 v 前一条边连着的顶点。') }
  ],
  variant: {
    question: bilingual('Two shortest paths to v have the same length. Does changing the order of neighbor visits change the recorded distance? Justify it.',
      '两条到 v 的最短路一样长。交换邻接点的遍历顺序，记录的距离会变吗？请说明理由。'),
    criterion: 'Distance stays the same: either discovering predecessor is in the same previous layer; only which parent is chosen may change.',
    hint: bilingual('Compare the layers containing the two possible predecessors.', '比较两个可能的前驱分别在哪一层。')
  },
  provenance: 'reviewed'
};

export const crop = (value, size) => typeof value === 'string' ? value.trim().slice(0, size) : '';
export const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const readText = (value, length) => {
  const en = crop(value?.en, length);
  const zh = crop(value?.zh, length);
  return en && zh ? bilingual(en, zh) : null;
};

export function sourceExcerpts(value) {
  return (Array.isArray(value) ? value.slice(0, 12) : []).flatMap((item, index) => {
    const name = crop(item?.name, 160);
    const text = crop(item?.text, 750);
    const page = Number.isInteger(item?.page) && item.page > 0 && item.page <= 200 ? item.page : null;
    return name && text ? [{ id: 'S' + (index + 1), name, text, page, fileId: crop(item.fileId, 80) }] : [];
  });
}

export function reviewedExercise(excerpts, goal) {
  const text = excerpts.map(item => item.text).join(' ');
  const traversal = /\bbfs\b|breadth[ -]first|广度优先/i;
  const distance = /shortest|distance exactly|最短|距离恰好/i;
  const unit = /unweighted|unit[ -]weight|无权|单位权/i;
  const queue = /\bfifo\b|\bqueue\b|队列/i;
  const layered = /earlier layer|layer.{0,20}at a time|前一层|逐层/i.test(text) &&
    /consists of all nodes at distance exactly|恰好.{0,15}距离/i.test(text);
  if (!traversal.test(text) || !distance.test(text) || !(unit.test(text) && queue.test(text) || layered)) return null;
  if (goal && (!(traversal.test(goal) || /first discover|first find|第一次|首次/i.test(goal)) ||
      !distance.test(goal) || /\bweighted\b|负权|加权|复杂度|complexity/i.test(goal))) return null;
  const ranked = [...excerpts].sort((a, b) =>
    [traversal, distance, unit].filter(pattern => pattern.test(b.text)).length -
    [traversal, distance, unit].filter(pattern => pattern.test(a.text)).length);
  return { ...bfs, sources: ranked.slice(0, 3).map(item => ({ ...item, quote: item.text })) };
}

export function cleanDraft(result, excerpts) {
  const goal = readText(result?.goal, 180);
  const setup = readText(result?.setup, 360);
  const reference = crop(result?.reference, 2200);
  const checks = Array.isArray(result?.checkpoints) && result.checkpoints.length <= 5 ? result.checkpoints : [];
  const checkpoints = checks.map(item => {
    const criterion = crop(item?.criterion, 350);
    const probe = readText(item?.probe, 200);
    const hints = Array.isArray(item?.hints) && item.hints.length <= 2 ? item.hints.map(hint => readText(hint, 170)) : [];
    return criterion && probe && hints.length && hints.every(Boolean) ? { criterion, probe, hints } : null;
  });
  const sources = (Array.isArray(result?.sources) ? result.sources.slice(0, 3) : []).map(item => {
    const source = excerpts.find(entry => entry.id === item?.id);
    const quote = crop(item?.quote, 420);
    return source && quote.length >= 24 && normalize(source.text).includes(normalize(quote)) ? { ...source, quote } : null;
  });
  const terms = (Array.isArray(result?.terms) ? result.terms.slice(0, 3) : []).flatMap(item => {
    const aliases = crop(item?.aliases, 160);
    const explanation = readText(item?.explanation, 185);
    return aliases && explanation ? [{ aliases, explanation }] : [];
  });
  const question = readText(result?.variant?.question, 200);
  const criterion = crop(result?.variant?.criterion, 320);
  const hint = readText(result?.variant?.hint, 180);
  if (!goal || !setup || !reference || checkpoints.length < 2 || !checkpoints.every(Boolean) ||
      !sources.length || !sources.every(Boolean) || !question || !criterion || !hint) return null;
  return { goal, setup, reference, checkpoints, sources, terms, variant: { question, criterion, hint }, provenance: 'model-reviewed' };
}
