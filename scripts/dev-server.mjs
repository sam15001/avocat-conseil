// Serveur local : sert dist/ et route /api/* vers les mêmes handlers que Netlify.
// Usage : npm run dev   (port 8888 par défaut)
// VERCEL_EMULATE=1 : passe par api/index.mjs avec la même réécriture d'URL que vercel.json (test de l'hébergement Vercel)
import './env.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { apiHandler, interactionsHandler } from '../server/api.mjs';
import * as vercelApi from '../api/index.mjs';

const VERCEL = process.env.VERCEL_EMULATE === '1';
// waitUntil de Vercel : en local, la suite est attendue avant d'envoyer la réponse (tests déterministes)
let pending = [];
if (VERCEL) globalThis[Symbol.for('@vercel/request-context')] = { get: () => ({ waitUntil: p => pending.push(p) }) };

const PORT = Number(process.env.PORT || 8888);
const ROOT = path.resolve('dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      let target = url;
      if (VERCEL) { // { "source": "/api/:path*", "destination": "/api/index?__path=:path*" }
        target = new URL(url); target.pathname = '/api/index';
        target.search = new URLSearchParams([['__path', url.pathname.slice(5)], ...url.searchParams]).toString();
      }
      const request = new Request(target, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
      let response;
      if (VERCEL) {
        response = await vercelApi[req.method](request);
        const jobs = pending; pending = []; await Promise.all(jobs);
      } else response = url.pathname === '/api/discord/interactions' ? await interactionsHandler(request) : await apiHandler(request);
      const headers = {};
      response.headers.forEach((v, k) => { if (k !== 'set-cookie') headers[k] = v; });
      const cookies = response.headers.getSetCookie?.() || [];
      if (cookies.length) headers['set-cookie'] = cookies;
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    let file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404, { 'content-type': TYPES['.html'] }); return res.end(fs.readFileSync(path.join(ROOT, '404.html'))); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    res.writeHead(500); res.end('Erreur serveur');
  }
}).listen(PORT, () => console.log(`BullHead Law Firm - Avocat & Conseil — http://localhost:${PORT}`));
