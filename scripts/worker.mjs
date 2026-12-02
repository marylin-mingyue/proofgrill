const lecture = 'https://theory.stanford.edu/~tim/f13/l/l3.pdf';
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', txt: 'text/plain' };

function audioResponse(request, encoded) {
  const size = encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
  const headers = new Headers({ 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' });
  const range = request.headers.get('range');
  let start = 0;
  let end = size - 1;
  if (range) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) {
      start = Math.max(0, size - Number(match[2]));
    } else {
      start = size;
    }
    if (start >= size || end < start) {
      headers.set('Content-Range', 'bytes */' + size);
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  }
  headers.set('Content-Length', String(end - start + 1));
  let body = null;
  if (request.method !== 'HEAD') {
    const firstBlock = Math.floor(start / 3);
    const lastBlock = Math.ceil((end + 1) / 3);
    const decoded = atob(encoded.slice(firstBlock * 4, lastBlock * 4));
    body = Uint8Array.from(decoded.slice(start - firstBlock * 3, end + 1 - firstBlock * 3), char => char.charCodeAt(0));
  }
  return new Response(body, { status: range ? 206 : 200, headers });
}

export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const path = new URL(request.url).pathname;
    const head = request.method === 'HEAD';
    if (path === '/built-in/myerson.pdf') {
      try {
        const upstream = await fetch(lecture, { method: request.method, signal: AbortSignal.timeout(12000) });
        if (!upstream.ok || !upstream.headers.get('content-type')?.includes('application/pdf')) {
          await upstream.body?.cancel();
          return new Response('Lecture PDF unavailable', { status: 502 });
        }
        return new Response(upstream.body, {
          headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, max-age=3600' }
        });
      } catch {
        return new Response('Lecture PDF unavailable', { status: 502 });
      }
    }

    if (Object.hasOwn(recordings, path)) {
      const { default: encoded } = await recordings[path]();
      return audioResponse(request, encoded);
    }
    const file = path === '/' ? '/index.html' : path;
    if (!Object.hasOwn(assets, file)) return new Response('Not found', { status: 404 });
    const asset = assets[file];
    const isText = typeof asset === 'string';
    const body = head ? null : isText ? asset : Uint8Array.from(atob(asset.base64), char => char.charCodeAt(0));
    return new Response(body, {
      headers: {
        'Content-Type': isText ? mime[file.split('.').at(-1)] + '; charset=utf-8' : 'image/png',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache'
      }
    });
  }
};
