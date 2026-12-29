import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createAi, type Ai } from './ai.ts';
import { openStore, Problem, type Store } from './db.ts';
import { checkByWords } from './match.ts';

const qrcode = createRequire(import.meta.url)('qrcode-generator');
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'";

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json', extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': type, 'x-content-type-options': 'nosniff', 'content-security-policy': CSP, 'cache-control': 'no-store', ...extra });
  res.end(type === 'application/json' ? JSON.stringify(body) : (body as string));
}

async function read(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Problem(413, 'Zu groß');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

export function createApp(store: Store, ai: Ai) {
  const photo = (name: unknown) => {
    const path = join(store.dir, 'photos', String(name));
    if (!/^[a-f0-9-]+\.jpg$/.test(String(name)) || !existsSync(path)) throw new Problem(400, 'Unbekanntes Foto');
    return readFileSync(path);
  };

  async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
    const [, , resource, key] = url.pathname.split('/');
    const method = req.method ?? 'GET';
    // A custom header cannot be sent cross-site without a preflight, which we never answer.
    if (method !== 'GET' && req.headers['x-stock'] !== '1') throw new Problem(403, 'Anfrage ohne X-Stock-Kopf');

    if (method === 'GET' && resource === 'state') return send(res, 200, { parts: store.parts(), places: store.places(), ai: !!ai });
    if (method === 'GET' && resource === 'export') {
      return send(res, 200, { parts: store.parts(), places: store.places() }, 'application/json', { 'content-disposition': 'attachment; filename="stock.json"' });
    }
    if (method === 'GET' && resource === 'qr' && key) {
      const origin = process.env.STOCK_URL || `http://${req.headers.host}`;
      const qr = qrcode(0, 'M');
      qr.addData(`${origin}/orte/${encodeURIComponent(decodeURIComponent(key))}`);
      qr.make();
      return send(res, 200, qr.createSvgTag({ scalable: true, margin: 0 }), 'image/svg+xml');
    }
    if (method === 'POST' && resource === 'photos') {
      const data = await read(req, 8_000_000);
      if (data[0] !== 0xff || data[1] !== 0xd8) throw new Problem(400, 'Nur JPEG');
      const name = `${randomUUID()}.jpg`;
      writeFileSync(join(store.dir, 'photos', name), data);
      return send(res, 201, { name });
    }

    const body = method === 'GET' ? {} : JSON.parse((await read(req, 200_000)).toString() || '{}');
    if (resource === 'parts' && method === 'POST') return send(res, 201, { op: store.create(body) });
    if (resource === 'parts' && method === 'PATCH') return send(res, 200, { op: store.change(Number(key), body) });
    if (resource === 'parts' && method === 'DELETE') return send(res, 200, { op: store.remove(Number(key)) });
    if (resource === 'batch' && method === 'POST') return send(res, 200, { op: store.batch(body.items) });
    if (resource === 'undo' && method === 'POST') { store.undo(Number(key)); return send(res, 200, {}); }
    if (resource === 'places' && method === 'PATCH') { store.savePlace(decodeURIComponent(key), body.name); return send(res, 200, {}); }
    if (resource === 'places' && method === 'DELETE') { store.removePlace(decodeURIComponent(key)); return send(res, 200, {}); }
    if (resource === 'recognize' && method === 'POST') {
      if (!ai) throw new Problem(503, 'Ohne API-Schlüssel erkennt Stock keine Fotos');
      return send(res, 200, { items: await ai.recognize(photo(body.photo), store.parts()) });
    }
    if (resource === 'check' && method === 'POST') {
      const text = String(body.text ?? '').slice(0, 5000);
      const lines = text.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 50);
      if (ai) return send(res, 200, { results: await ai.check({ text, jpeg: body.photo ? photo(body.photo) : undefined }, store.parts()) });
      if (body.photo) throw new Problem(503, 'Screenshots lesen geht nur mit API-Schlüssel');
      return send(res, 200, { results: checkByWords(lines, store.parts()) });
    }
    throw new Problem(404, 'Gibt es nicht');
  }

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://stock');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);

      const [, first, second] = url.pathname.split('/');
      let file = join(PUBLIC, 'index.html');
      if (first === 'photos' && /^[a-f0-9-]+\.jpg$/.test(second ?? '')) file = join(store.dir, 'photos', second);
      else if (/^[a-z0-9-]+\.(css|js|svg|webmanifest|woff2)$/.test(first ?? '') && !second) file = join(PUBLIC, first);
      else if (!['', 'scan', 'kaufen', 'orte'].includes(first ?? '')) throw new Problem(404, 'Gibt es nicht');
      if (!existsSync(file)) throw new Problem(404, 'Gibt es nicht');

      res.writeHead(200, {
        'content-type': TYPES[extname(file)], 'content-security-policy': CSP, 'x-content-type-options': 'nosniff',
        'cache-control': first === 'photos' ? 'private, max-age=31536000, immutable' : 'no-cache',
      });
      createReadStream(file).pipe(res);
    } catch (error) {
      if (error instanceof Problem) return send(res, error.status, { error: error.message });
      if (error instanceof SyntaxError || error instanceof URIError) return send(res, 400, { error: 'Anfrage nicht lesbar' });
      console.error(error);
      send(res, 500, { error: 'Da ist etwas schiefgegangen' });
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const store = openStore(process.env.STOCK_DATA || 'data');
  const ai = createAi();
  const port = Number(process.env.PORT || 8753);
  const host = process.env.HOST || '127.0.0.1';
  createApp(store, ai).listen(port, host, () => console.log(`Stock on http://${host}:${port}, photo recognition ${ai ? 'on' : 'off'}`));
}
