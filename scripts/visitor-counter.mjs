import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openVisitorCounter(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS totals (id INTEGER PRIMARY KEY CHECK (id = 1), count INTEGER NOT NULL);
    INSERT OR IGNORE INTO totals SELECT 1, count(*) FROM visitors;
    CREATE TRIGGER IF NOT EXISTS count_new_visitor AFTER INSERT ON visitors
      BEGIN UPDATE totals SET count = count + 1 WHERE id = 1; END;
  `);
  const register = db.prepare('INSERT OR IGNORE INTO visitors (id) VALUES (?)');
  const readTotal = db.prepare('SELECT count FROM totals WHERE id = 1');
  return {
    visit(id) {
      if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id)) return null;
      register.run(createHash('sha256').update(id).digest('hex'));
      return readTotal.get().count;
    },
    close: () => db.close(),
  };
}

export async function handleVisitorRequest(req, res, counter) {
  const send = (status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'POST') return send(405, { error: 'Method not allowed' }, { Allow: 'POST' });
  if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
    return send(403, { error: 'Same-origin requests only' });
  }
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    return send(415, { error: 'Expected JSON' });
  }
  let body = '';
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    body += chunk;
    if (body.length > 128) {
      req.resume();
      return send(413, { error: 'Request too large' });
    }
  }
  let id;
  try { id = JSON.parse(body)?.id; }
  catch { return send(400, { error: 'Invalid JSON' }); }
  const total = counter.visit(id);
  if (total === null) return send(400, { error: 'Invalid visitor ID' });
  return send(200, { total });
}
