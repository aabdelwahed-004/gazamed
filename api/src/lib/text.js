'use strict';

/**
 * Normalizes Arabic/English text for search so that small spelling
 * differences still match (e.g. "أنسولين" / "انسولين", "ة" / "ه").
 */
function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '') // tashkeel + tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Builds the field used by the search query. */
function buildSearchText(item) {
  return normalize([item.medicineName, item.medicineNameAr, item.genericName].join(' '));
}

module.exports = { normalize, buildSearchText };
