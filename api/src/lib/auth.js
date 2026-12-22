'use strict';

const PHARMACIST_ROLE = 'pharmacist';

function header(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') return headers.get(name) || undefined;
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
  return key ? headers[key] : undefined;
}

/** Accounts allowed to edit (Google emails, GitHub usernames or account ids),
 *  from the PHARMACIST_USERS app setting, comma-separated. */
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
  const provider = String(p.auth_typ || '').toLowerCase();
  const claims = Array.isArray(p.claims) ? p.claims : [];
  const claim = (...types) => {
    for (const t of types) {
      const c = claims.find((x) => x.typ === t);
      if (c && c.val) return String(c.val);
    }
    return '';
  };
  const headerName = header(headers, 'x-ms-client-principal-name') || '';
  const userId = header(headers, 'x-ms-client-principal-id') ||
    claim('http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier', 'sub', 'urn:github:id');

  // Identifiers used for permissions. They are set by Google / GitHub and the
  // user cannot choose someone else's. The display name CAN be anything, so it
  // is only shown, never used for permissions.
  const ids = [userId];
  let email = '';
  let login = '';
  if (provider === 'google') {
    const verified = claim('email_verified').toLowerCase() !== 'false';
    email = claim('http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress', 'email') ||
      (headerName.includes('@') ? headerName : '');
    if (email && verified) ids.push(email);
  } else if (provider === 'github') {
    login = claim('urn:github:login', 'login', 'preferred_username');
    ids.push(login);
  }

  const userDetails = claim('name', p.name_typ) || headerName || email || login;
  const allow = pharmacistAllowList();
  const userRoles = ['anonymous', 'authenticated'];
  if (ids.some((v) => v && allow.includes(String(v).toLowerCase()))) {
    userRoles.push(PHARMACIST_ROLE);
  }
  return { identityProvider: provider, userId, email, login, userDetails, userRoles };
}

function isPharmacist(principal) {
  return Boolean(principal && Array.isArray(principal.userRoles) &&
    principal.userRoles.includes(PHARMACIST_ROLE));
}

module.exports = { getClientPrincipal, isPharmacist, PHARMACIST_ROLE };
