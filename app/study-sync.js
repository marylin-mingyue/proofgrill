import {
  acknowledgeProofSync, applySharedProofNotes, cacheSharedPaper, lastReaderFile,
  listLibrary, listProofNotes, readPaperInfo, registerSharedPapers, requestPaperSync
} from './proof-notes.js';

const endpoint = '/api/study-sync/papers';
export const canSyncPaper = id => /^file:[a-f0-9]{64}$/.test(id ?? '');
const inFlight = new Map();
let available;

export function studySyncAvailable() { return available === true; }

async function request(path = '', options) {
  const response = await fetch(endpoint + path, { cache: 'no-store', signal: AbortSignal.timeout(25000), ...options });
  if (!response.ok) throw Object.assign(new Error('Paper sync request failed.'), { status: response.status });
  return response;
}

function runOnce(key, execute) {
  if (inFlight.has(key)) return inFlight.get(key);
  const run = navigator.locks ? navigator.locks.request('study-sync:' + key, execute) : execute();
  const promise = run.finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

export async function getPaperFile(id) {
  const local = await lastReaderFile(id);
  if (local || !canSyncPaper(id) || available === false || (await readPaperInfo(id))?.deletedAt) return local;
  try {
    const response = await request('/' + id);
    const name = decodeURIComponent(response.headers.get('x-paper-name') || 'Paper.pdf');
    const file = new File([await response.blob()], name, { type: 'application/pdf' });
    return await cacheSharedPaper({ id, name }, file) ? file : null;
  } catch {
    return null;
  }
}

export async function enablePaperSync(id) {
  if (!canSyncPaper(id)) return;
  await inFlight.get('papers');
  await requestPaperSync(id);
  await syncLibrary();
}

export function syncLibrary() {
  if (available === false) return Promise.resolve(false);
  return runOnce('papers', async () => {
    let changed = false;
    try {
      const { papers } = await (await request()).json();
      available = true;
      changed = await registerSharedPapers(papers);
      const { papers: local } = await listLibrary();
      for (const paper of local) {
        if (!paper.syncRequested || paper.deletedAt) continue;
        const file = await lastReaderFile(paper.id);
        if (!file) continue;
        try {
          if (file.size > 64 * 1024 * 1024) throw Object.assign(new Error('PDF is too large to sync.'), { status: 413 });
          const { paper: shared } = await (await request('/' + paper.id, { method: 'PUT',
            headers: { 'Content-Type': 'application/pdf', 'X-Paper-Name': encodeURIComponent(file.name) }, body: file })).json();
          changed = await registerSharedPapers([shared]) || changed;
        } catch (error) {
          window.dispatchEvent(new CustomEvent('paper-sync-error', { detail: { id: paper.id, status: error.status } }));
        }
      }
    } catch (error) {
      if (error.status === 404) available = false;
    }
    return changed;
  });
}

export const proofNeedsSync = note => !note.syncRevision || Boolean(note.syncPending);

export function syncProofNotes(id, { pull = false } = {}) {
  if (!canSyncPaper(id) || available === false) return Promise.resolve('local');
  const key = 'notes:' + id;
  const previous = inFlight.get(key);
  if (previous) return pull ? previous.then(() => syncProofNotes(id, { pull: true })) : previous;
  return runOnce(key, async () => {
    const paper = await readPaperInfo(id);
    if (!paper?.shared || paper.deletedAt) return 'local';
    const path = '/' + id + '/notes';
    try {
      let local = await listProofNotes(id);
      let oversized = false;
      for (const note of local.filter(proofNeedsSync)) {
        try {
          const response = await request(path + '/' + note.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ note, baseRevision: note.syncRevision ?? 0, mutation: note.syncPending ?? 'legacy-' + note.id }) });
          const { revision } = await response.json();
          await acknowledgeProofSync(note, revision);
        } catch (error) {
          if (error.status === 413) oversized = true;
          else if (error.status !== 400) throw error;
        }
      }
      local = await listProofNotes(id);
      if (pull) {
        const seen = local.filter(note => note.syncRevision).map(note => note.id + ':' + note.syncRevision).join(',');
        const { notes } = await (await request(path + (seen.length < 5400 ? '?seen=' + seen : ''))).json();
        await applySharedProofNotes(notes);
      }
      return oversized ? 'oversized' : local.some(proofNeedsSync) ? 'pending' : 'synced';
    } catch {
      return 'pending';
    }
  });
}

export async function flushSharedProofNotes() {
  if (!studySyncAvailable()) return;
  const { papers } = await listLibrary();
  for (const paper of papers) {
    if (paper.shared && !paper.deletedAt && (await listProofNotes(paper.id)).some(proofNeedsSync)) await syncProofNotes(paper.id);
  }
}
