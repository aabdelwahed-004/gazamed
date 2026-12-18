'use strict';

const PHARMACIST_ROLE = 'pharmacist';

/**
 * Azure Static Web Apps passes the signed-in user to the API in the
 * x-ms-client-principal header (base64-encoded JSON). The route rules in
 * staticwebapp.config.json already block anonymous writes; this check is
 * a second layer inside the API itself (defense in depth).
 */
function getClientPrincipal(headers) {
  const raw = headers && (typeof headers.get === 'function'
    ? headers.get('x-ms-client-principal')
    : headers['x-ms-client-principal']);
  if (!raw) return null;
  try {
    return JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

function isPharmacist(principal) {
  return Boolean(principal && Array.isArray(principal.userRoles) &&
    principal.userRoles.includes(PHARMACIST_ROLE));
}

module.exports = { getClientPrincipal, isPharmacist, PHARMACIST_ROLE };
