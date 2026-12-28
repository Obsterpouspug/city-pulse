// City Pulse on your own computer: serves the page, plus the two feeds a browser cannot fetch itself.
// They are only fetched while somebody is watching.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadMetro } from './metro.mjs';
import { loadPlanes, quota } from './planes.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = +process.env.PORT || 5180, HOST = process.env.HOST || '127.0.0.1';

// A feed refreshes at most every `every()` seconds; on failure it keeps the last good data and backs off.
class Feed {
  constructor(name, every, load) { Object.assign(this, { name, every, load, data: null, at: 0, next: 0, error: null, fails: 0 }); }
  refresh() {
    if (this.busy || Date.now() < this.next) return this.busy;
    return this.busy = this.load(this.data).then(
      d => { this.data = d; this.at = Date.now(); this.error = null; this.fails = 0; this.next = this.at + this.every() * 1000; },
      e => { this.error = String(e.message || e); this.fails++; this.next = Date.now() + Math.min(900, 30 * 2 ** this.fails) * 1000; console.warn(`[${this.name}]`, this.error); },
    ).finally(() => { this.busy = null; });
  }
  view() { return { at: this.at, data: this.data, age: this.at ? Math.round((Date.now() - this.at) / 1000) : null, error: this.error }; }
}

const planeEvery = () => quota.left > 250 ? 30 : Math.max(30, Math.ceil(quota.reset / Math.max(1, quota.left - 5)));
// The browser fetches every other feed itself (public/live.js). One metro call covers the region; 100 s apart stays under the daily limit.
const feeds = { planes: new Feed('planes', planeEvery, loadPlanes), metro: new Feed('metro', () => feeds.metro.data?.missing ? 5 : 100, () => loadMetro()) };

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const gz = new Map();
function send(req, res, status, body, type, cache = 'no-store') {
  const h = { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff', vary: 'accept-encoding' };
  if (body.length > 1000 && body.zipped !== body && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { body = body.zipped ?? zlib.gzipSync(body, { level: 6 }); h['content-encoding'] = 'gzip'; }
  res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : body);
}

http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, Buffer.from('Method not allowed'), 'text/plain');
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = feeds[/^\/live\/(\w+)\.json$/.exec(p)?.[1]];
    if (f) { const b = f.refresh(); if (!f.data && !f.fails && p.includes('planes')) await b; return send(req, res, 200, Buffer.from(JSON.stringify({ at: f.at, data: f.data, error: f.error })), MIME['.json']); }
    const file = path.normalize(path.join(ROOT, p === '/' ? 'index.html' : p));
    if (!file.startsWith(ROOT + path.sep)) return send(req, res, 403, Buffer.from('Forbidden'), 'text/plain');
    const st = await fs.promises.stat(file).catch(() => null);
    if (!st?.isFile()) return send(req, res, 404, Buffer.from('Not found'), 'text/plain');
    let c = gz.get(file);
    if (!c || c.m !== st.mtimeMs) { const b = await fs.promises.readFile(file); b.zipped = file.endsWith('.gz') ? b : zlib.gzipSync(b); gz.set(file, c = { m: st.mtimeMs, b }); }
    send(req, res, 200, c.b, MIME[path.extname(file)] || 'application/octet-stream', 'no-cache');
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) send(req, res, e instanceof URIError ? 400 : 502, Buffer.from('Something went wrong'), 'text/plain');
  }
}).listen(PORT, HOST, () => console.log(`City Pulse: http://localhost:${PORT}`));
