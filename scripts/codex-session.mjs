import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

export function createCodexSession(executable, env, directory, schema, instructions, { warmup = '', freshThread = false } = {}) {
  const listed = spawnSync(executable, ['mcp', 'list', '--json'], { cwd: directory, env, encoding: 'utf8', timeout: 5000 });
  if (listed.status !== 0) return async () => { throw new Error('Cannot isolate the voice session'); };
  const servers = JSON.parse(listed.stdout).filter(server => server.enabled);
  if (servers.some(({ name }) => !/^[\w -]+$/.test(name))) return async () => { throw new Error('Cannot isolate the voice session'); };
  const serverFlags = servers.flatMap(({ name, transport }) => ['-c', transport?.type === 'stdio'
    ? `mcp_servers.${name}={enabled=false,command="/usr/bin/false"}`
    : `mcp_servers.${name}.enabled=false`]);
  const child = spawn(executable, [
    'app-server', '--stdio', '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'hooks',
    '--disable', 'memories', '--disable', 'skill_search', '--disable', 'browser_use', '--disable', 'computer_use',
    '--enable', 'skip_host_skill_discovery',
    '-c', 'web_search="disabled"', ...serverFlags
  ], { cwd: directory, env, stdio: ['pipe', 'pipe', 'ignore'] });
  const requests = new Map();
  const turns = new Map();
  let serial = 0;
  let closed = false;
  let threadId;
  let board;
  child.stdin.on('error', fail);
  child.once('error', fail);
  child.once('exit', () => fail(new Error('Codex session exited')));

  function fail(error) {
    closed = true;
    for (const entry of requests.values()) entry.reject(error);
    requests.clear();
    for (const pending of turns.values()) pending.reject(error);
  }

  function send(method, params) {
    if (closed) return Promise.reject(new Error('Codex session unavailable'));
    const id = ++serial;
    return new Promise((resolve, reject) => {
      requests.set(id, { method, resolve, reject });
      child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
    });
  }

  createInterface({ input: child.stdout }).on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.id !== undefined && !message.method) {
      const entry = requests.get(message.id);
      requests.delete(message.id);
      if (message.error && entry) entry.reject(new Error(entry.method + ': ' + message.error.message));
      else entry?.resolve(message.result);
      return;
    }
    const current = turns.get(message.params?.threadId);
    if (!current) return;
    if (message.method === 'item/agentMessage/delta') current.onDelta?.(message.params.delta);
    if (message.method === 'item/completed' && message.params.item.type === 'agentMessage') {
      current.text = message.params.item.text;
    }
    if (message.method === 'turn/completed') {
      if (message.params.turn.status === 'completed') current.resolve(current.text);
      else current.reject(new Error('Codex session turn failed'));
    }
  });

  async function openThread() {
    const response = await send('thread/start', {
      cwd: directory, ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only',
      baseInstructions: 'You are a mathematical tutor. Do not call tools. Give only the requested JSON.',
      developerInstructions: 'Use the latest request as authoritative. Do not call tools.\n\n' + instructions
    });
    const id = response.thread.id;
    const { data, nextCursor } = await send('mcpServerStatus/list', { threadId: id, detail: 'toolsAndAuthOnly', limit: 100 });
    if (nextCursor || data.some(server => Object.keys(server.tools ?? {}).length)) {
      throw new Error('Voice session must not expose MCP tools');
    }
    return id;
  }

  async function turn(id, text, signal, onDelta, images = []) {
    signal?.throwIfAborted();
    let turnId;
    const response = new Promise((resolve, reject) => { turns.set(id, { resolve, reject, onDelta }); });
    response.catch(() => {});
    const interrupt = () => {
      turns.get(id)?.reject(signal.reason);
      if (turnId) void send('turn/interrupt', { threadId: id, turnId }).catch(() => {});
    };
    signal?.addEventListener('abort', interrupt, { once: true });
    try {
      const started = await send('turn/start', {
        threadId: id, input: [{ type: 'text', text }, ...images.map(path => ({ type: 'localImage', path }))],
        effort: 'low', outputSchema: schema
      });
      turnId = started.turn.id;
      if (signal?.aborted) interrupt();
      return JSON.parse(await response);
    } finally {
      turns.delete(id);
      signal?.removeEventListener('abort', interrupt);
    }
  }

  let queue = (async () => {
    await send('initialize', { clientInfo: { name: 'myerson_voice', title: 'Myerson voice tutor', version: '1.0.0' },
      capabilities: { experimentalApi: true } });
    child.stdin.write('{"method":"initialized"}\n');
    if (!freshThread) threadId = await openThread();
    if (warmup) await turn(threadId, warmup, AbortSignal.timeout(30000));
  })().catch(error => {
    console.warn('Codex voice session warm-up failed:', error.message);
    child.kill();
  });
  process.once('exit', () => child.kill());

  if (freshThread) return async (_key, text, signal, onDelta, images) => {
    await queue;
    signal.throwIfAborted();
    const id = await openThread();
    try {
      return await turn(id, text, signal, onDelta, images);
    } finally {
      void send('thread/unsubscribe', { threadId: id }).catch(() => {});
    }
  };

  return (key, text, signal, onDelta, images) => {
    const next = queue.then(async () => {
      signal.throwIfAborted();
      if (board && board !== key) {
        await send('thread/unsubscribe', { threadId });
        try { threadId = await openThread(); } catch (error) {
          child.kill();
          throw error;
        }
      }
      board = key;
      try {
        return await turn(threadId, text, signal, onDelta, images);
      } catch (error) {
        if (signal.aborted && !closed) {
          await send('thread/unsubscribe', { threadId }).catch(() => {});
          board = 'cancelled';
        }
        throw error;
      }
    });
    queue = next.catch(() => {});
    return new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
      void next.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  };
}
