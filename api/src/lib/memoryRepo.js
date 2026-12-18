'use strict';

/**
 * In-memory repository with the same interface as cosmosRepo.
 * Used by the unit tests and for local development without a database
 * (set USE_MEMORY_DB=true). Data is lost when the process stops.
 */
function createMemoryRepo(seed = []) {
  const items = new Map(seed.map((i) => [i.id, { ...i }]));

  const sortFn = (a, b) =>
    (a.medicineName || '').localeCompare(b.medicineName || '') ||
    (a.pharmacyName || '').localeCompare(b.pharmacyName || '');

  return {
    async query({ q, neighborhood, status, limit = 100 }) {
      return [...items.values()]
        .filter((i) => !q || (i.searchText || '').includes(q))
        .filter((i) => !neighborhood || i.neighborhood === neighborhood)
        .filter((i) => !status || i.status === status)
        .sort(sortFn)
        .slice(0, limit);
    },
    async get(id) {
      const item = items.get(id);
      return item ? { ...item } : null;
    },
    async create(item) {
      items.set(item.id, { ...item });
      return { ...item };
    },
    async replace(item) {
      items.set(item.id, { ...item });
      return { ...item };
    },
    async delete(id) {
      items.delete(id);
    },
    async neighborhoods() {
      return [...new Set([...items.values()].map((i) => i.neighborhood))].sort();
    }
  };
}

module.exports = { createMemoryRepo };
