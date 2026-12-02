export async function askCodex(mode, source, signal, onReply) {
  const headers = { 'Content-Type': 'application/json' };
  if (onReply) headers.Accept = 'application/x-ndjson';
  const response = await fetch('/api/agent', {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode, source }),
    signal
  });
  if (response.ok && response.headers.get('content-type')?.includes('application/x-ndjson')) {
    return readReplyStream(response, onReply);
  }
  const message = await response.json();
  if (!response.ok) throw Object.assign(new Error(message.error), { status: response.status });
  return message.result;
}

async function readReplyStream(response, onReply) {
  let output;
  let complete = false;
  function event(line) {
    if (!line.trim()) return;
    const message = JSON.parse(line);
    if (message.type === 'reply') onReply?.(message.reply);
    else if (message.type === 'complete') {
      output = message.result;
      complete = true;
    } else if (message.type === 'error') throw new Error(message.error);
  }
  if (response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let carry = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (carry + decoder.decode(value, { stream: true })).split('\n');
        carry = lines.pop();
        for (const line of lines) event(line);
      }
      event(carry + decoder.decode());
    } finally {
      reader.releaseLock();
    }
  } else {
    for (const line of (await response.text()).split('\n')) event(line);
  }
  if (!complete) throw new Error('Codex 回复还未完成，连接已中断。');
  return output;
}

export async function codexStatus() {
  try {
    const response = await fetch('/api/agent', { cache: 'no-store' });
    if (response.ok) return await response.json();
  } catch {}
  return { available: false, transcription: false };
}
