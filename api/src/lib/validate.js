'use strict';

const STATUSES = ['available', 'limited', 'out'];

const CATEGORIES = ['diabetes', 'hypertension', 'cardiac', 'respiratory', 'thyroid', 'kidney', 'other'];

// Fields a pharmacist is allowed to set, with max lengths.
const FIELDS = {
  medicineName: 80,
  medicineNameAr: 80,
  genericName: 80,
  strength: 40,
  category: 20,
  pharmacyId: 40,
  pharmacyName: 80,
  neighborhood: 60,
  phone: 20,
  status: 10,
  note: 140
};

const REQUIRED_ON_CREATE = ['medicineName', 'pharmacyId', 'pharmacyName', 'neighborhood', 'status'];

/**
 * Validates a body for create (partial=false) or update (partial=true).
 * Returns { value, errors } — value only holds known, trimmed fields.
 */
function validateMedicine(body, { partial = false } = {}) {
  const errors = [];
  const value = {};

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { value, errors: ['Body must be a JSON object'] };
  }

  for (const [field, max] of Object.entries(FIELDS)) {
    if (body[field] === undefined || body[field] === null) continue;
    if (typeof body[field] !== 'string') {
      errors.push(`${field} must be a string`);
      continue;
    }
    const v = body[field].trim();
    if (v.length > max) errors.push(`${field} must be at most ${max} characters`);
    value[field] = v;
  }

  if (!partial) {
    for (const field of REQUIRED_ON_CREATE) {
      if (!value[field]) errors.push(`${field} is required`);
    }
  } else if (Object.keys(value).length === 0) {
    errors.push('Nothing to update');
  }

  if (value.status !== undefined && !STATUSES.includes(value.status)) {
    errors.push(`status must be one of: ${STATUSES.join(', ')}`);
  }
  if (value.category !== undefined && value.category !== '' && !CATEGORIES.includes(value.category)) {
    errors.push(`category must be one of: ${CATEGORIES.join(', ')}`);
  }
  if (partial && value.pharmacyId !== undefined) {
    errors.push('pharmacyId cannot be changed; delete and re-create the entry instead');
  }

  return { value, errors };
}

module.exports = { validateMedicine, STATUSES, CATEGORIES };
