import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createAi } from '../src/ai.ts';
import { openStore } from '../src/db.ts';
import { createApp } from '../src/server.ts';

const dir = mkdtempSync(join(tmpdir(), 'stock-'));
const listen = (s: Server) => new Promise<string>(done => s.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

// Stands in for the Claude API: remembers the request, answers with whatever the test prepared.
let asked: any, reply: any, stopReason = 'end_turn';
const claude = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  asked = JSON.parse(body);
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: asked.model, stop_reason: stopReason,
    content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(reply) }], usage: { input_tokens: 1, output_tokens: 1 } }));
});

const store = openStore(dir);
let app: Server, url: string, smart: Server, smartUrl: string;

before(async () => {
  process.env.ANTHROPIC_BASE_URL = await listen(claude);
  process.env.ANTHROPIC_API_KEY = 'test-key';
  url = await listen(app = createApp(store, null));
  smartUrl = await listen(smart = createApp(store, createAi()));
});
after(() => { for (const s of [app, smart, claude]) s.close(); store.close(); rmSync(dir, { recursive: true, force: true }); });

async function call(method: string, path: string, body?: unknown, base = url) {
  const res = await fetch(`${base}/api/${path}`, { method, headers: { 'x-stock': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() as any };
}
const parts = async () => (await call('GET', 'state')).data.parts;

test('create, change, delete, and take each step back', async () => {
  const created = await call('POST', 'parts', { name: 'ESP32-S3', qty: 3, place: 'A-01' });
  assert.equal(created.status, 201);
  const [part] = await parts();
  const changed = await call('PATCH', `parts/${part.id}`, { qty: 2 });
  const removed = await call('DELETE', `parts/${part.id}`);
  assert.equal((await parts()).length, 0);
  await call('POST', `undo/${removed.data.op}`);
  await call('POST', `undo/${changed.data.op}`);
  assert.equal((await parts())[0].qty, 3);
  await call('POST', `undo/${created.data.op}`);
  assert.equal((await parts()).length, 0);
});

test('undo refuses to overwrite a later change', async () => {
  const first = await call('POST', 'parts', { name: 'M3 Mutter', qty: 5 });
  const [part] = await parts();
  await call('PATCH', `parts/${part.id}`, { qty: 9 });
  assert.equal((await call('POST', `undo/${first.data.op}`)).status, 409);
  assert.equal((await parts())[0].qty, 9);
});

test('a batch adds to what is there and is undone in one go', async () => {
  const before = await parts();
  const { data } = await call('POST', 'batch', { items: [{ id: before[0].id, add: 2 }, { name: 'BME280', qty: 1 }] });
  assert.equal((await parts()).length, before.length + 1);
  await call('POST', `undo/${data.op}`);
  assert.deepEqual(await parts(), before);
});

test('a bad batch changes nothing', async () => {
  const before = await parts();
  assert.equal((await call('POST', 'batch', { items: [{ name: 'gut' }, { name: '' }] })).status, 400);
  assert.deepEqual(await parts(), before);
});

test('bad input is refused with a sentence', async () => {
  for (const body of [{ name: '' }, { name: 'x', qty: -1 }, { name: 'x', place: 'Z-99' }, { name: 'x', photo: '../stock.db' }]) {
    const res = await call('POST', 'parts', body);
    assert.equal(res.status, 400);
    assert.ok(res.data.error);
  }
});

test('writes need the header, files stay inside their folders', async () => {
  assert.equal((await fetch(`${url}/api/parts`, { method: 'POST', body: '{"name":"x"}' })).status, 403);
  for (const path of ['/photos/..%2Fstock.db', '/..%2Fsrc%2Fserver.ts', '/stock.db']) assert.equal((await fetch(url + path)).status, 404);
  assert.match(await (await fetch(`${url}/orte/A-01`)).text(), /<title>Stock/);
});

test('a drawer with something in it cannot be removed', async () => {
  await call('POST', 'parts', { name: 'Kabel', qty: 1, place: 'B-01' });
  assert.equal((await call('DELETE', 'places/B-01')).status, 409);
  assert.equal((await call('DELETE', 'places/D-04')).status, 200);
});

test('without a model the check compares words', async () => {
  const { data } = await call('POST', 'check', { text: 'M3 Muttern\nHeißklebepistole' });
  assert.deepEqual(data.results.map((r: any) => r.verdict), ['have', 'missing']);
});

test('recognition sends the photo and drops made-up ids', async () => {
  const jpeg = await fetch(`${smartUrl}/api/photos`, { method: 'POST', headers: { 'x-stock': '1' }, body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) });
  const { name } = await jpeg.json() as any;
  reply = { items: [{ name: 'Sensor', info: '', category: 'Elektronik', qty: 0, sure: false, matchId: 999 }] };
  const { data } = await call('POST', 'recognize', { photo: name }, smartUrl);
  assert.deepEqual(data.items[0], { name: 'Sensor', info: '', category: 'Elektronik', qty: 1, sure: false, matchId: 0 });
  assert.equal(asked.model, 'claude-haiku-5-5');
  assert.equal(asked.output_config.format.type, 'json_schema');
  assert.equal(asked.messages[0].content[0].type, 'image');
});

test('the verdict comes from the stock, not from the model', async () => {
  const [part] = (await parts()).filter((p: any) => p.name === 'Kabel');
  reply = { results: [{ wanted: 'Kabel', relation: 'same', ids: [part.id] }, { wanted: 'Motor', relation: 'same', ids: [4242] }] };
  const { data } = await call('POST', 'check', { text: 'Kabel\nMotor' }, smartUrl);
  assert.deepEqual(data.results.map((r: any) => r.verdict), ['have', 'missing']);
});

test('a cut-off answer is an error, not a result', async () => {
  stopReason = 'max_tokens';
  const res = await call('POST', 'check', { text: 'Kabel' }, smartUrl);
  stopReason = 'end_turn';
  assert.equal(res.status, 502);
});

test('the same thing twice is one part with two of it, another size is not', async () => {
  const before = (await parts()).length;
  await call('POST', 'parts', { name: 'ESP32-C6', qty: 1 });
  const again = await call('POST', 'batch', { items: [{ name: 'esp32 c6', qty: 1, place: 'A-02' }] });
  let twin = (await parts()).filter((p: any) => /esp32.c6/i.test(p.name));
  assert.deepEqual([twin.length, twin[0].qty, twin[0].place], [1, 2, 'A-02']);
  await call('POST', `undo/${again.data.op}`);
  twin = (await parts()).filter((p: any) => /esp32.c6/i.test(p.name));
  assert.deepEqual([twin[0].qty, twin[0].place], [1, '']);
  await call('POST', 'batch', { items: [{ name: 'Mutter', info: 'M4', qty: 1 }, { name: 'Mutter', info: 'M5', qty: 1 }, { name: 'Mutter', info: 'M5', qty: 3 }] });
  assert.deepEqual((await parts()).filter((p: any) => p.name === 'Mutter').map((p: any) => p.qty).sort(), [1, 4]);
  assert.equal((await parts()).length, before + 3);
});
