'use strict';
/**
 * Zero-dependency local demo server (no Azure account, no npm install).
 * Serves the frontend and the same API handlers on an in-memory copy of
 * the sample data, and fakes the Static Web Apps sign-in.
 *
 *   node dev-server.js                 → http://localhost:4280
 *   Patient page:     /
 *   Pharmacist page:  /pharmacist/     (signed in automatically as a pharmacist)
 *   DEV_ROLE=none node dev-server.js  → signed in but WITHOUT the pharmacist role
 *
 * For a run that matches Azure exactly, use the SWA CLI instead (see README).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createHandlers } = require('./api/src/lib/handlers');
const { createMemoryRepo } = require('./api/src/lib/memoryRepo');

const PORT = Number(process.env.PORT) || 4280;
const ROOT = path.join(__dirname, 'frontend');
const roles = process.env.DEV_ROLE === 'none'
  ? ['anonymous', 'authenticated']
  : ['anonymous', 'authenticated', 'pharmacist'];
const principal = { identityProvider: 'github', userId: 'dev', userDetails: 'pharmacist-demo', userRoles: roles };
const principalHeader = Buffer.from(JSON.stringify(principal)).toString('base64');

const h = createHandlers(createMemoryRepo(require('./api/data/medicines.json')));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (p === '/.auth/me') {
    return send(res, 200, JSON.stringify({ clientPrincipal: principal }), { 'Content-Type': 'application/json' });
  }
  if (p.startsWith('/.auth/')) return send(res, 302, '', { Location: '/' });

  if (p.startsWith('/api/')) {
    let body;
    if (req.method === 'POST' || req.method === 'PUT') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      try { body = JSON.parse(Buffer.concat(chunks).toString() || 'null'); } catch { body = null; }
    }
    const m = p.match(/^\/api\/medicines(?:\/([^/]+))?$/);
    let name;
    if (p === '/api/neighborhoods' && req.method === 'GET') name = 'neighborhoods';
    else if (m && !m[1]) name = { GET: 'list', POST: 'create' }[req.method];
    else if (m && m[1]) name = { GET: 'get', PUT: 'update', DELETE: 'remove' }[req.method];
    if (!name) return send(res, 404, JSON.stringify({ error: 'Not found' }), { 'Content-Type': 'application/json' });

    const out = await h[name]({
      query: Object.fromEntries(url.searchParams),
      params: { id: m && m[1] ? decodeURIComponent(m[1]) : undefined },
      headers: { 'x-ms-client-principal': principalHeader },
      body
    });
    return send(res, out.status, out.jsonBody === undefined ? '' : JSON.stringify(out.jsonBody),
      { 'Content-Type': 'application/json; charset=utf-8', ...(out.headers || {}) });
  }

  let file = path.normalize(path.join(ROOT, p.endsWith('/') ? p + 'index.html' : p));
  if (!file.startsWith(ROOT)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    send(res, 200, data, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  });
});

server.listen(PORT, () => console.log(`GazaMed dev server: http://localhost:${PORT}  (roles: ${roles.join(', ')})`));
