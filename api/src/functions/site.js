'use strict';

/**
 * Serves the website (the files in ./public) from the same Function App as
 * the API. One origin for site + API means: no CORS, sign-in cookies just
 * work, and one HTTPS address to share.
 */
const fs = require('fs');
const path = require('path');
const { app } = require('@azure/functions');

const PUBLIC = path.join(__dirname, '..', '..', 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; " +
    "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"
};

const cache = new Map(); // small files, kept in memory after first read

function readPublic(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return null; // block ../ tricks
  try {
    if (!fs.statSync(file).isFile()) return null;
    const data = fs.readFileSync(file);
    cache.set(rel, data);
    return data;
  } catch {
    return null;
  }
}

app.http('site', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: '{*path}',
  handler: async (request) => {
    let rel = (request.params.path || '').replace(/^\/+/, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';

    let body = readPublic(rel);
    if (!body && !path.extname(rel) && readPublic(rel + '/index.html')) {
      return { status: 301, headers: { Location: '/' + rel + '/' } }; // /pharmacist → /pharmacist/
    }
    if (!body) {
      return { status: 404, body: 'Not found', headers: { 'Content-Type': 'text/plain', ...SECURITY_HEADERS } };
    }

    const ext = path.extname(rel);
    const fresh = ext === '.html' || rel === 'sw.js' || ext === '.json';
    return {
      status: 200,
      body,
      headers: {
        'Content-Type': TYPES[ext] || 'application/octet-stream',
        'Cache-Control': fresh ? 'no-cache' : 'public, max-age=300',
        ...SECURITY_HEADERS
      }
    };
  }
});
