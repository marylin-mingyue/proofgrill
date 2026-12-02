export const myersonDocument = {
  id: 'myerson-lecture-3', title: 'Myerson’s Lemma', pages: 9
};

let database;

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('myerson-proof-notes', 6);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('notes')) {
        const store = db.createObjectStore('notes', { keyPath: 'id' });
        store.createIndex('document', 'documentId');
      }
      if (!db.objectStoreNames.contains('materials')) db.createObjectStore('materials', { keyPath: 'boardId' });
      if (!db.objectStoreNames.contains('pdfInk')) db.createObjectStore('pdfInk', { keyPath: ['documentId', 'page'] });
      if (!db.objectStoreNames.contains('readerFile')) db.createObjectStore('readerFile');
      if (!db.objectStoreNames.contains('papers')) {
        const papers = db.createObjectStore('papers', { keyPath: 'id' });
        const files = db.createObjectStore('paperFiles');
        const previous = request.transaction.objectStore('readerFile').get('current');
        previous.onsuccess = () => {
          const { id, file } = previous.result ?? {};
          if (!id || !file) return;
          papers.put({ id, name: file.name, title: file.name.replace(/\.pdf$/i, ''), folderId: '', added: Date.now() });
          files.put(file, id);
        };
      }
      if (!db.objectStoreNames.contains('folders')) db.createObjectStore('folders', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('studyMemory')) db.createObjectStore('studyMemory');
      if (!db.objectStoreNames.contains('explanations')) {
        db.createObjectStore('explanations', { keyPath: ['documentId', 'id'] }).createIndex('document', 'documentId');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = null; };
      resolve(db);
    };
    request.onerror = request.onblocked = () => reject(request.error ?? new Error('Cannot open notes'));
  }).catch(error => {
    database = null;
    throw error;
  });
  return database;
}

export async function listProofNotes(documentId) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('notes').objectStore('notes').index('document').getAll(documentId);
    request.onsuccess = () => resolve(request.result.sort((a, b) => b.updated - a.updated));
    request.onerror = () => reject(request.error);
  });
}

export async function listBoardMaterials(boardId) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('materials').objectStore('materials').get(boardId);
    request.onsuccess = () => resolve(request.result?.files ?? []);
    request.onerror = () => reject(request.error);
  });
}

export async function saveProofNote(note, files) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(files ? ['notes', 'materials'] : 'notes', 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
    const notes = transaction.objectStore('notes');
    if (/^file:[a-f0-9]{64}$/.test(note.documentId)) {
      const request = notes.get(note.id);
      request.onsuccess = () => {
        const previous = request.result;
        notes.put({ ...note, syncRevision: previous?.syncRevision ?? 0,
          syncPending: crypto.randomUUID(), conflictOf: previous?.conflictOf });
      };
    } else notes.put(note);
    if (files) transaction.objectStore('materials').put({ boardId: note.id, files });
  });
}

export function acknowledgeProofSync(sent, revision) {
  return writeStore('notes', store => {
    const request = store.get(sent.id);
    request.onsuccess = () => {
      const current = request.result;
      if (!current || (current.syncRevision ?? 0) !== (sent.syncRevision ?? 0)) return;
      store.put({ ...current, syncRevision: revision,
        syncPending: current.syncPending === sent.syncPending ? undefined : current.syncPending });
    };
  });
}

export function applySharedProofNotes(notes) {
  return writeStore('notes', store => {
    for (const note of notes) {
      const request = store.get(note.id);
      request.onsuccess = () => {
        const current = request.result;
        if (!current || (!current.syncPending && current.syncRevision > 0 && current.syncRevision < note.syncRevision)) {
          store.put(note);
        }
      };
    }
  });
}

export async function loadPdfInk(documentId, page) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('pdfInk').objectStore('pdfInk').get([documentId, page]);
    request.onsuccess = () => resolve(request.result?.strokes ?? []);
    request.onerror = () => reject(request.error);
  });
}

export async function savePdfInk(documentId, page, strokes) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('pdfInk', 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    const store = transaction.objectStore('pdfInk');
    if (strokes.length) store.put({ documentId, page, strokes });
    else store.delete([documentId, page]);
  });
}

export async function lastReaderFile(id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['papers', 'paperFiles']);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
    const record = transaction.objectStore('papers').get(id);
    record.onsuccess = () => {
      if (!record.result || record.result.deletedAt) return resolve(null);
      const file = transaction.objectStore('paperFiles').get(id);
      file.onsuccess = () => resolve(file.result ?? null);
    };
  });
}

export async function rememberReaderFile(id, file, folderId = '') {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['papers', 'paperFiles'], 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    const papers = transaction.objectStore('papers');
    const existing = papers.get(id);
    existing.onsuccess = () => {
      if (existing.result) {
        if (existing.result.deletedAt) papers.put({ ...existing.result, deletedAt: null });
        return;
      }
      papers.put({ id, title: file.name.replace(/\.pdf$/i, ''), name: file.name, folderId, added: Date.now() });
      transaction.objectStore('paperFiles').put(file, id);
    };
  });
}

async function readStore(store, key = undefined) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const objects = db.transaction(store).objectStore(store);
    const request = key === undefined ? objects.getAll() : objects.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writeStore(store, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    action(transaction.objectStore(store));
  });
}

export async function listLibrary() {
  const [papers, folders] = await Promise.all([readStore('papers'), readStore('folders')]);
  return { papers, folders };
}

export function readPaperInfo(id) { return readStore('papers', id); }

export function requestPaperSync(id) {
  return writeStore('papers', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const paper = request.result;
      if (paper && !paper.shared && !paper.deletedAt) store.put({ ...paper, syncRequested: true });
    };
  });
}

function sharedPaper(entry, existing = {}) {
  return { id: entry.id, name: entry.name, title: entry.name.replace(/\.pdf$/i, ''), added: entry.added ?? Date.now(),
    folderId: entry.folder?.id ?? '', ...existing, ...(entry.folder ? { courseMaterial: true } : {}),
    shared: true, syncRequested: false };
}

export async function registerSharedPapers(entries) {
  let changed = false;
  const folders = new Map(entries.filter(entry => entry.folder).map(entry => [entry.folder.id, entry.folder]));
  if (folders.size) await writeStore('folders', store => {
    for (const [id, folder] of folders) {
      const request = store.get(id);
      request.onsuccess = () => {
        if (request.result) return;
        store.put({ ...folder, color: 'ocean' });
        changed = true;
      };
    }
  });
  await writeStore('papers', store => {
    for (const entry of entries) {
      const request = store.get(entry.id);
      request.onsuccess = () => {
        if (request.result?.shared && (!entry.folder || request.result.courseMaterial)) return;
        changed = true;
        store.put(sharedPaper(entry, request.result));
      };
    }
  });
  return changed;
}

export async function cacheSharedPaper(entry, file) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['papers', 'paperFiles'], 'readwrite');
    const papers = transaction.objectStore('papers');
    const request = papers.get(entry.id);
    let cached = false;
    request.onsuccess = () => {
      if (request.result?.deletedAt) return;
      papers.put(sharedPaper(entry, request.result));
      transaction.objectStore('paperFiles').put(file, entry.id);
      cached = true;
    };
    transaction.oncomplete = () => resolve(cached);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

export function saveFolder(folder) {
  return writeStore('folders', store => store.put(folder));
}

export function movePaper(id, folderId) {
  return writeStore('papers', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result) store.put({ ...request.result, folderId });
    };
  });
}

export function setPaperDeleted(id, deleted) {
  return writeStore('papers', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const paper = request.result;
      if (paper && Boolean(paper.deletedAt) !== deleted) {
        store.put({ ...paper, deletedAt: deleted ? Date.now() : null });
      }
    };
  });
}

export function savePaperCatalog(id, catalog) {
  return writeStore('papers', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const paper = request.result;
      if (paper && (!paper.catalog?.complete || catalog.complete)) store.put({ ...paper, catalog });
    };
  });
}

export async function listExplanations(documentId) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('explanations').objectStore('explanations').index('document').getAll(documentId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function saveExplanation(note) { return writeStore('explanations', store => store.put(note)); }

export async function deleteExplanation(documentId, id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['explanations', 'studyMemory'], 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    transaction.objectStore('explanations').delete([documentId, id]);
    const memory = transaction.objectStore('studyMemory');
    const request = memory.get(documentId);
    request.onsuccess = () => {
      if (!request.result?.some(entry => entry.explanationId === id)) return;
      memory.put(request.result.filter(entry => entry.explanationId !== id), documentId);
    };
  });
}

export async function listStudyMemory(id) { return (await readStore('studyMemory', id)) ?? []; }

export function appendStudyMemory(id, entry) {
  return writeStore('studyMemory', store => {
    const request = store.get(id);
    request.onsuccess = () => store.put([...(request.result ?? []), entry].slice(-16), id);
  });
}

export function clearStudyMemory(id) { return writeStore('studyMemory', store => store.delete(id)); }

export function rememberProofDocument(info) {
  try {
    localStorage.setItem('proof-document:' + info.id, JSON.stringify(info));
  } catch {
    // Pages and notes can still be opened when browser settings block metadata storage.
  }
}

export function getProofDocument(params) {
  if (params.get('standalone') === '1') return { id: 'standalone-whiteboard', title: '白板', pages: 1, standalone: true };
  const id = params.get('doc');
  if (!id || !/^file:[a-f0-9:.\-]{1,124}$/i.test(id)) return myersonDocument;
  try {
    const metadata = JSON.parse(localStorage.getItem('proof-document:' + id));
    if (metadata?.id === id && typeof metadata.title === 'string' && Number.isInteger(metadata.pages) && metadata.pages > 0) return metadata;
  } catch {
    // Opening a copied link is still possible without the original PDF metadata.
  }
  const pages = Number(params.get('pages'));
  return { id, title: '本地 PDF', pages: Number.isInteger(pages) && pages > 0 ? pages : 1 };
}
