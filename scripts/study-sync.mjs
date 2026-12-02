import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const prefix = '/api/study-sync/papers';
const paperPattern = /^file:[a-f0-9]{64}$/;
const tokenPattern = /^[a-zA-Z0-9-]{1,100}$/;
const paperLimit = 64 * 1024 * 1024;
const noteLimit = 12 * 1024 * 1024;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' };

function json(res, status, data) {
  res.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function payload(req, limit) {
  if (Number(req.headers['content-length']) > limit) throw Object.assign(new Error('Sync item is too large.'), { status: 413 });
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw Object.assign(new Error('Sync item is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

function noteData(value, paper, id) {
  if (!value || value.documentId !== paper || value.id !== id || typeof value.goal !== 'string' ||
      value.goal.length > 180 || typeof value.title !== 'string' || !Array.isArray(value.strokes) ||
      !Number.isSafeInteger(value.from) || !Number.isSafeInteger(value.to) || value.from < 1 || value.to < value.from) return null;
  return { id, documentId: paper, scope: value.scope, title: value.title, goal: value.goal, from: value.from, to: value.to,
    rangeLabel: value.rangeLabel, strokes: value.strokes, tutor: value.tutor, finished: value.finished === true };
}

export function createStudySync(directory, course) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(directory, 'library.sqlite'));
  process.once('exit', () => db.close());
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS papers (id TEXT PRIMARY KEY, name TEXT NOT NULL, added INTEGER NOT NULL, pdf BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS course_papers (
      id TEXT PRIMARY KEY REFERENCES papers(id), folder_id TEXT NOT NULL, folder_name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notes (
      paper TEXT NOT NULL REFERENCES papers(id), id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(paper, id)
    );
    CREATE TABLE IF NOT EXISTS note_writes (
      paper TEXT NOT NULL, id TEXT NOT NULL, mutation TEXT NOT NULL, revision INTEGER NOT NULL,
      PRIMARY KEY(paper, id, mutation)
    );
  `);
  const listPapers = db.prepare(`SELECT papers.id, name, added, folder_id, folder_name
    FROM papers LEFT JOIN course_papers ON papers.id = course_papers.id ORDER BY added DESC`);
  const paperInfo = db.prepare('SELECT id, name, added FROM papers WHERE id = ?');
  const readPaper = db.prepare('SELECT name, pdf FROM papers WHERE id = ?');
  const addPaper = db.prepare('INSERT OR IGNORE INTO papers (id, name, added, pdf) VALUES (?, ?, ?, ?)');
  if (course?.name?.trim() && course.directory) {
    const name = course.name.trim().slice(0, 70);
    const folderId = 'course-' + createHash('sha256').update(name).digest('hex').slice(0, 24);
    const register = db.prepare('INSERT OR IGNORE INTO course_papers VALUES (?, ?, ?)');
    const files = readdirSync(course.directory, { withFileTypes: true })
      .filter(file => file.isFile() && /\.pdf$/i.test(file.name) && !file.name.startsWith('.'));
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const file of files) {
        const path = join(course.directory, file.name);
        if (statSync(path).size > paperLimit) continue;
        const pdf = readFileSync(path);
        if (pdf.indexOf('%PDF-') < 0 || pdf.indexOf('%PDF-') > 1024) continue;
        const id = 'file:' + createHash('sha256').update(pdf).digest('hex');
        addPaper.run(id, file.name, Date.now(), pdf);
        register.run(id, folderId, name);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const listNotes = db.prepare('SELECT revision, body FROM notes WHERE paper = ?');
  const readNote = db.prepare('SELECT revision, body FROM notes WHERE paper = ? AND id = ?');
  const readWrite = db.prepare('SELECT revision FROM note_writes WHERE paper = ? AND id = ? AND mutation = ?');
  const addWrite = db.prepare('INSERT INTO note_writes (paper, id, mutation, revision) VALUES (?, ?, ?, ?)');
  const putNote = db.prepare(`
    INSERT INTO notes (paper, id, revision, body) VALUES (?, ?, ?, ?)
    ON CONFLICT(paper, id) DO UPDATE SET revision = excluded.revision, body = excluded.body
  `);

  function saveNote(paper, note, baseRevision, mutation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const recorded = readWrite.get(paper, note.id, mutation);
      if (recorded) {
        db.exec('COMMIT');
        return recorded.revision;
      }
      const previous = readNote.get(paper, note.id);
      const original = previous && JSON.parse(previous.body);
      const revision = (previous?.revision ?? 0) + 1;
      if (previous && previous.revision !== baseRevision) {
        const copy = { ...original, id: randomUUID(), conflictOf: original.conflictOf ?? original.id };
        putNote.run(paper, copy.id, 1, JSON.stringify(copy));
      }
      const next = { ...note, updated: Date.now(), conflictOf: original?.conflictOf };
      putNote.run(paper, note.id, revision, JSON.stringify(next));
      addWrite.run(paper, note.id, mutation, revision);
      db.exec('COMMIT');
      return revision;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return async (req, res, url) => {
    const method = req.method;
    if ((req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
        (req.headers.origin && req.headers.origin !== url.origin) || (method === 'PUT' && req.headers.origin !== url.origin)) {
      return json(res, 403, { error: 'Open the private library to sync.' });
    }
    if (url.pathname === prefix && method === 'GET') {
      return json(res, 200, { papers: listPapers.all().map(({ folder_id, folder_name, ...paper }) => ({
        ...paper, ...(folder_id ? { folder: { id: folder_id, name: folder_name } } : {})
      })) });
    }
    const [paper, area, id, extra] = url.pathname.slice(prefix.length + 1).split('/');
    if (!paperPattern.test(paper) || extra !== undefined) return json(res, 404, { error: 'Sync item not found.' });
    try {
      if (!area && method === 'PUT' && req.headers['content-type'] === 'application/pdf') {
        if (paperInfo.get(paper)) return json(res, 200, { paper: paperInfo.get(paper) });
        let name;
        try { name = decodeURIComponent(req.headers['x-paper-name'] ?? ''); } catch {}
        if (!name || name.length > 500 || !/\.pdf$/i.test(name) || /[\u0000-\u001f/\\]/.test(name)) {
          return json(res, 400, { error: 'A PDF filename is required.' });
        }
        const pdf = await payload(req, paperLimit);
        if (pdf.indexOf('%PDF-') < 0 || pdf.indexOf('%PDF-') > 1024 ||
            'file:' + createHash('sha256').update(pdf).digest('hex') !== paper) {
          return json(res, 400, { error: 'The PDF does not match its document ID.' });
        }
        addPaper.run(paper, name, Date.now(), pdf);
        return json(res, 200, { paper: paperInfo.get(paper) });
      }
      if (!area && method === 'GET') {
        const record = readPaper.get(paper);
        if (!record) return json(res, 404, { error: 'PDF is not synced.' });
        res.writeHead(200, { ...headers, 'Content-Type': 'application/pdf', 'Content-Length': record.pdf.length,
          'X-Paper-Name': encodeURIComponent(record.name) });
        return res.end(record.pdf);
      }
      if (area !== 'notes' || !paperInfo.get(paper)) return json(res, 404, { error: 'Sync item not found.' });
      if (method === 'GET' && !id) {
        const seen = new Map((url.searchParams.get('seen') ?? '').split(',').map(pair => pair.split(':')));
        return json(res, 200, { notes: listNotes.all(paper).flatMap(({ revision, body }) => {
          const note = JSON.parse(body);
          return seen.get(note.id) === String(revision) ? [] : [{ ...note, syncRevision: revision }];
        }) });
      }
      if (method === 'PUT' && tokenPattern.test(id ?? '') && req.headers['content-type'] === 'application/json') {
        let request;
        const body = await payload(req, noteLimit);
        try { request = JSON.parse(body); } catch {}
        const note = noteData(request?.note, paper, id);
        if (!note || !Number.isSafeInteger(request.baseRevision) || request.baseRevision < 0 || !tokenPattern.test(request.mutation ?? '')) {
          return json(res, 400, { error: 'Invalid proof note.' });
        }
        return json(res, 200, { revision: saveNote(paper, note, request.baseRevision, request.mutation) });
      }
      return json(res, 405, { error: 'Unsupported sync request.' });
    } catch (error) {
      return json(res, error.status ?? 503, { error: error.status === 413 ? 'Sync item is too large.' : 'The Mac could not save or load the sync item.' });
    }
  };
}
