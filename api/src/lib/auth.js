'use strict';

const PHARMACIST_ROLE = 'pharmacist';

function header(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') return headers.get(name) || undefined;
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

/** GitHub usernames allowed to edit, from the PHARMACIST_USERS app setting. */
function pharmacistAllowList() {
  return String(process.env.PHARMACIST_USERS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/**
 * Reads the signed-in user that Azure's built-in authentication
 * (App Service "Easy Auth") passes to the app in the x-ms-client-principal
 * header. Azure removes any copy of this header sent by the browser, so it
 * cannot be faked from outside.
 *
 * Returns a normalized { identityProvider, userId, userDetails, userRoles }
 * or null when nobody is signed in. Also accepts the Azure Static Web Apps
 * format (which already contains userRoles), used by the local dev server.
 */
function getClientPrincipal(headers) {
  const raw = header(headers, 'x-ms-client-principal');
  if (!raw) return null;
  let p;
  try {
    p = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (Array.isArray(p.userRoles)) return p; // Static Web Apps / dev format

  // App Service authentication format: { auth_typ, claims: [{typ, val}], name_typ }
  const claims = Array.isArray(p.claims) ? p.claims : [];
  const claim = (typ) => (claims.find((c) => c.typ === typ) || {}).val;
  const userDetails = header(headers, 'x-ms-client-principal-name') || claim(p.name_typ) || '';
  const userId = header(headers, 'x-ms-client-principal-id') ||
    claim('http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier') || '';

  const userRoles = ['anonymous', 'authenticated'];
  if (userDetails && pharmacistAllowList().includes(userDetails.toLowerCase())) {
    userRoles.push(PHARMACIST_ROLE);
  }
  return { identityProvider: p.auth_typ, userId, userDetails, userRoles };
}

function isPharmacist(principal) {
  return Boolean(principal && Array.isArray(principal.userRoles) &&
    principal.userRoles.includes(PHARMACIST_ROLE));
}

module.exports = { getClientPrincipal, isPharmacist, PHARMACIST_ROLE };
