import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { openVisitorCounter, handleVisitorRequest } from '../scripts/visitor-counter.mjs';

const first = 'ab'.repeat(16);
const second = 'cd'.repeat(16);

test('unique visitors are deduplicated and survive reopening the database', t => {
  const dir = mkdtempSync(join(tmpdir(), 'utilitybench-counter-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const path = join(dir, 'visitors.sqlite');
  let counter = openVisitorCounter(path);
  try {
    assert.equal(counter.visit(first), 1);
    assert.equal(counter.visit(first), 1);
  } finally { counter.close(); }
  counter = openVisitorCounter(path);
  try {
    assert.equal(counter.visit(first), 1);
    assert.equal(counter.visit(second), 2);
    assert.equal(counter.visit('invalid'), null);
  } finally { counter.close(); }
});

test('visitor endpoint rejects invalid inputs and returns an uncached shared count', async t => {
  const counter = openVisitorCounter(':memory:');
  t.after(() => counter.close());
  async function request(body, origin = 'same-origin', method = 'POST') {
    const req = Object.assign(Readable.from([body]), {method, headers: {'content-type':'application/json', 'sec-fetch-site':origin}});
    let result;
    const res = {
      writeHead(status, headers) { result = {status, headers}; },
      end(payload) { result.body = JSON.parse(payload); },
    };
    await handleVisitorRequest(req, res, counter);
    return result;
  }
  assert.equal((await request('', 'same-origin', 'GET')).status, 405);
  assert.equal((await request(JSON.stringify({id:first}), 'cross-site')).status, 403);
  assert.equal((await request('x'.repeat(129))).status, 413);
  assert.equal((await request('{}')).status, 400);
  const visit = await request(JSON.stringify({id:second}));
  assert.equal(visit.status, 200);
  assert.equal(visit.headers['Cache-Control'], 'no-store');
  assert.deepEqual(visit.body, {total:1});
  assert.deepEqual((await request(JSON.stringify({id:second}))).body, {total:1});
});
