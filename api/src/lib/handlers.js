'use strict';

const crypto = require('crypto');
const { validateMedicine, STATUSES } = require('./validate');
const { getClientPrincipal, isPharmacist } = require('./auth');
const { normalize, buildSearchText } = require('./text');

const MAX_RESULTS = 100;

// Only these fields are sent to the phone, to keep payloads small.
const PUBLIC_FIELDS = ['id', 'medicineName', 'medicineNameAr', 'strength', 'category',
  'pharmacyId', 'pharmacyName', 'neighborhood', 'phone', 'status', 'note', 'updatedAt'];

function toPublic(item) {
  const out = {};
  for (const f of PUBLIC_FIELDS) if (item[f] !== undefined && item[f] !== '') out[f] = item[f];
  return out;
}

const json = (status, body, headers = {}) =>
  ({ status, jsonBody: body, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...headers } });
const error = (status, message, details) => json(status, details ? { error: message, details } : { error: message });

/**
 * HTTP-framework-independent handlers. Each takes a plain request object
 * { query, params, body, headers } and returns { status, jsonBody, headers }.
 * The repository (Cosmos DB or in-memory) is injected, which keeps the
 * handlers easy to test.
 */
function createHandlers(repo, { now = () => new Date().toISOString() } = {}) {
  function requirePharmacist(req) {
    const principal = getClientPrincipal(req.headers);
    if (!principal) return { fail: error(401, 'Sign-in required') };
    if (!isPharmacist(principal)) return { fail: error(403, 'Pharmacist role required') };
    return { principal };
  }

  return {
    // GET /api/medicines?q=&neighborhood=&status=
    async list(req) {
      const q = normalize(req.query.q).slice(0, 60);
      const neighborhood = String(req.query.neighborhood || '').trim().slice(0, 60);
      const status = String(req.query.status || '').trim();
      if (status && !STATUSES.includes(status)) {
        return error(400, `status must be one of: ${STATUSES.join(', ')}`);
      }
      const items = await repo.query({ q, neighborhood, status, limit: MAX_RESULTS });
      return json(200, { count: items.length, items: items.map(toPublic) },
        { 'Cache-Control': 'public, max-age=30' });
    },

    // GET /api/medicines/{id}
    async get(req) {
      const item = await repo.get(req.params.id);
      if (!item) return error(404, 'Not found');
      return json(200, toPublic(item));
    },

    // POST /api/medicines  (pharmacist only)
    async create(req) {
      const auth = requirePharmacist(req);
      if (auth.fail) return auth.fail;
      const { value, errors } = validateMedicine(req.body);
      if (errors.length) return error(400, 'Invalid data', errors);

      const item = {
        ...value,
        id: crypto.randomUUID(),
        updatedAt: now(),
        updatedBy: auth.principal.userDetails || auth.principal.userId
      };
      item.searchText = buildSearchText(item);
      const created = await repo.create(item);
      return json(201, toPublic(created));
    },

    // PUT /api/medicines/{id}  (pharmacist only) — partial update, e.g. { "status": "out" }
    async update(req) {
      const auth = requirePharmacist(req);
      if (auth.fail) return auth.fail;
      const { value, errors } = validateMedicine(req.body, { partial: true });
      if (errors.length) return error(400, 'Invalid data', errors);

      const existing = await repo.get(req.params.id);
      if (!existing) return error(404, 'Not found');

      const item = {
        ...existing,
        ...value,
        updatedAt: now(),
        updatedBy: auth.principal.userDetails || auth.principal.userId
      };
      item.searchText = buildSearchText(item);
      const saved = await repo.replace(item);
      return json(200, toPublic(saved));
    },

    // DELETE /api/medicines/{id}  (pharmacist only)
    async remove(req) {
      const auth = requirePharmacist(req);
      if (auth.fail) return auth.fail;
      const existing = await repo.get(req.params.id);
      if (!existing) return error(404, 'Not found');
      await repo.delete(existing.id, existing.pharmacyId);
      return { status: 204 };
    },

    // GET /api/me — who is signed in (used by the pharmacist page)
    async me(req) {
      const principal = getClientPrincipal(req.headers);
      if (!principal) return error(401, 'Not signed in');
      return json(200, {
        userDetails: principal.userDetails, email: principal.email || '', login: principal.login || '',
        userId: principal.userId || '', userRoles: principal.userRoles
      },
        { 'Cache-Control': 'no-store' });
    },

    // GET /api/neighborhoods — list for the filter drop-down
    async neighborhoods() {
      const list = await repo.neighborhoods();
      return json(200, list, { 'Cache-Control': 'public, max-age=300' });
    }
  };
}

module.exports = { createHandlers, toPublic };
