'use strict';

const { CosmosClient } = require('@azure/cosmos');

/**
 * Azure Cosmos DB (NoSQL API) repository.
 * Container "medicines", partition key /pharmacyId.
 */
function createCosmosRepo({
  connectionString = process.env.COSMOS_CONNECTION_STRING,
  databaseId = process.env.COSMOS_DATABASE || 'gazamed',
  containerId = process.env.COSMOS_CONTAINER || 'medicines'
} = {}) {
  if (!connectionString) throw new Error('COSMOS_CONNECTION_STRING is not set');
  const container = new CosmosClient(connectionString).database(databaseId).container(containerId);

  return {
    async query({ q, neighborhood, status, limit = 100 }) {
      const where = [];
      const parameters = [];
      if (q) { where.push('CONTAINS(c.searchText, @q)'); parameters.push({ name: '@q', value: q }); }
      if (neighborhood) { where.push('c.neighborhood = @nb'); parameters.push({ name: '@nb', value: neighborhood }); }
      if (status) { where.push('c.status = @st'); parameters.push({ name: '@st', value: status }); }

      const query = `SELECT TOP ${Math.max(1, Math.min(Number(limit) | 0, 500))} * FROM c` +
        (where.length ? ' WHERE ' + where.join(' AND ') : '') +
        ' ORDER BY c.medicineName';
      const { resources } = await container.items.query({ query, parameters }).fetchAll();
      return resources;
    },

    async get(id) {
      const { resources } = await container.items
        .query({ query: 'SELECT * FROM c WHERE c.id = @id', parameters: [{ name: '@id', value: id }] })
        .fetchAll();
      return resources[0] || null;
    },

    async create(item) {
      const { resource } = await container.items.create(item);
      return resource;
    },

    async replace(item) {
      const { resource } = await container.item(item.id, item.pharmacyId).replace(item);
      return resource;
    },

    async delete(id, pharmacyId) {
      await container.item(id, pharmacyId).delete();
    },

    async neighborhoods() {
      const { resources } = await container.items
        .query('SELECT DISTINCT VALUE c.neighborhood FROM c')
        .fetchAll();
      return resources.sort();
    }
  };
}

module.exports = { createCosmosRepo };
