'use strict';
// Unit tests for the API logic. Run: npm test   (no Azure account needed)
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandlers } = require('../src/lib/handlers');
const { createMemoryRepo } = require('../src/lib/memoryRepo');
const seed = require('../data/medicines.json');

const principal = (roles) => ({
  'x-ms-client-principal': Buffer.from(JSON.stringify({
    identityProvider: 'github', userId: 'u1', userDetails: 'pharmacist-demo', userRoles: roles
  })).toString('base64')
});
const PHARMACIST = principal(['anonymous', 'authenticated', 'pharmacist']);
const PATIENT = principal(['anonymous', 'authenticated']);

const fresh = () => createHandlers(createMemoryRepo(seed), { now: () => '2026-12-18T10:00:00.000Z' });
const newItem = {
  medicineName: 'Metformin', medicineNameAr: 'ميتفورمين', strength: '500 mg', category: 'diabetes',
  pharmacyId: 'ph-01', pharmacyName: 'صيدلية الأمل (تجريبية)', neighborhood: 'الرمال', status: 'available'
};

test('seed data has at least 50 records', () => {
  assert.ok(seed.length >= 50);
});

test('GET list returns all records without internal fields', async () => {
  const res = await fresh().list({ query: {} });
  assert.equal(res.status, 200);
  assert.equal(res.jsonBody.count, seed.length);
  assert.equal(res.jsonBody.items[0].searchText, undefined);
  assert.equal(res.jsonBody.items[0].updatedBy, undefined);
});

test('search works in English and Arabic, ignoring hamza differences', async () => {
  const h = fresh();
  const en = await h.list({ query: { q: 'insulin' } });
  const ar = await h.list({ query: { q: 'انسولين' } }); // typed without hamza
  assert.ok(en.jsonBody.count > 0);
  assert.equal(en.jsonBody.count, ar.jsonBody.count);
});

test('filter by neighborhood and status', async () => {
  const res = await fresh().list({ query: { neighborhood: 'النصيرات', status: 'available' } });
  assert.ok(res.jsonBody.items.every((i) => i.neighborhood === 'النصيرات' && i.status === 'available'));
});

test('invalid status filter is rejected', async () => {
  const res = await fresh().list({ query: { status: 'maybe' } });
  assert.equal(res.status, 400);
});

test('GET one returns 404 for unknown id', async () => {
  const res = await fresh().get({ params: { id: 'nope' } });
  assert.equal(res.status, 404);
});

test('anonymous user cannot create (401), patient cannot create (403)', async () => {
  const h = fresh();
  assert.equal((await h.create({ headers: {}, body: newItem })).status, 401);
  assert.equal((await h.create({ headers: PATIENT, body: newItem })).status, 403);
});

test('pharmacist can create, update and delete', async () => {
  const h = fresh();
  const created = await h.create({ headers: PHARMACIST, body: newItem });
  assert.equal(created.status, 201);
  const id = created.jsonBody.id;

  const updated = await h.update({ headers: PHARMACIST, params: { id }, body: { status: 'out' } });
  assert.equal(updated.status, 200);
  assert.equal(updated.jsonBody.status, 'out');
  assert.equal(updated.jsonBody.medicineName, 'Metformin');

  const deleted = await h.remove({ headers: PHARMACIST, params: { id } });
  assert.equal(deleted.status, 204);
  assert.equal((await h.get({ params: { id } })).status, 404);
});

test('validation: missing fields and bad status are rejected', async () => {
  const h = fresh();
  const res = await h.create({ headers: PHARMACIST, body: { medicineName: 'X', status: 'plenty' } });
  assert.equal(res.status, 400);
  assert.ok(res.jsonBody.details.some((d) => d.includes('status')));
  assert.ok(res.jsonBody.details.some((d) => d.includes('pharmacyId')));
});

test('validation: pharmacyId cannot be changed on update', async () => {
  const res = await fresh().update({ headers: PHARMACIST, params: { id: seed[0].id }, body: { pharmacyId: 'ph-99' } });
  assert.equal(res.status, 400);
});

test('neighborhoods endpoint returns a unique sorted list', async () => {
  const res = await fresh().neighborhoods({});
  assert.equal(new Set(res.jsonBody).size, res.jsonBody.length);
  assert.ok(res.jsonBody.includes('الرمال'));
});

// ---- Azure App Service authentication ("Easy Auth") format ----
const easyAuth = (login, id = '123', displayName = 'Some Name') => ({
  'x-ms-client-principal': Buffer.from(JSON.stringify({
    auth_typ: 'github', name_typ: 'urn:github:name',
    claims: [{ typ: 'urn:github:name', val: displayName }, { typ: 'urn:github:login', val: login }]
  })).toString('base64'),
  'x-ms-client-principal-name': displayName,
  'x-ms-client-principal-id': id
});

test('Easy Auth: user in PHARMACIST_USERS can create; others get 403', async () => {
  process.env.PHARMACIST_USERS = 'Pharma-One, 999';
  try {
    const h = fresh();
    assert.equal((await h.create({ headers: easyAuth('pharma-one'), body: newItem })).status, 201);
    assert.equal((await h.create({ headers: easyAuth('someone', '999'), body: newItem })).status, 201); // by id
    assert.equal((await h.create({ headers: easyAuth('stranger'), body: newItem })).status, 403);
    // A display name copied from a pharmacist must NOT give access
    assert.equal((await h.create({ headers: easyAuth('stranger', '5', 'Pharma-One'), body: newItem })).status, 403);
  } finally {
    delete process.env.PHARMACIST_USERS;
  }
});

test('GET /api/me returns 401 when signed out and roles when signed in', async () => {
  const h = fresh();
  assert.equal((await h.me({ headers: {} })).status, 401);
  const res = await h.me({ headers: PHARMACIST });
  assert.equal(res.status, 200);
  assert.ok(res.jsonBody.userRoles.includes('pharmacist'));
});

// ---- Google sign-in ----
const googleAuth = (email, { sub = 'g-1', verified = 'true', name = 'Pharmacy Name' } = {}) => ({
  'x-ms-client-principal': Buffer.from(JSON.stringify({
    auth_typ: 'google', name_typ: 'name',
    claims: [
      { typ: 'name', val: name },
      { typ: 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress', val: email },
      { typ: 'email_verified', val: verified }
    ]
  })).toString('base64'),
  'x-ms-client-principal-name': email,
  'x-ms-client-principal-id': sub
});

test('Google: allow-listed email can create; other emails get 403', async () => {
  process.env.PHARMACIST_USERS = 'Pharmacy.Bahr@gmail.com';
  try {
    const h = fresh();
    assert.equal((await h.create({ headers: googleAuth('pharmacy.bahr@gmail.com'), body: newItem })).status, 201);
    assert.equal((await h.create({ headers: googleAuth('someone@gmail.com'), body: newItem })).status, 403);
    // A display name equal to the allowed email gives no access
    assert.equal((await h.create({ headers: googleAuth('x@gmail.com', { name: 'pharmacy.bahr@gmail.com' }), body: newItem })).status, 403);
  } finally {
    delete process.env.PHARMACIST_USERS;
  }
});

test('Google: unverified email is not trusted', async () => {
  process.env.PHARMACIST_USERS = 'pharmacy.bahr@gmail.com';
  try {
    const res = await fresh().create({ headers: googleAuth('pharmacy.bahr@gmail.com', { verified: 'false' }), body: newItem });
    assert.equal(res.status, 403);
  } finally {
    delete process.env.PHARMACIST_USERS;
  }
});

test('Google: /api/me returns the email so it can be added to the list', async () => {
  const res = await fresh().me({ headers: googleAuth('new.pharmacist@gmail.com') });
  assert.equal(res.jsonBody.email, 'new.pharmacist@gmail.com');
  assert.ok(!res.jsonBody.userRoles.includes('pharmacist'));
});
