'use strict';

const path = require('path');
const { app } = require('@azure/functions');
const { createHandlers } = require('../lib/handlers');

// Choose the data store: Cosmos DB in the cloud, in-memory for local demos.
function createRepo() {
  if (process.env.USE_MEMORY_DB === 'true') {
    const { createMemoryRepo } = require('../lib/memoryRepo');
    const seed = require(path.join(__dirname, '..', '..', 'data', 'medicines.json'));
    return createMemoryRepo(seed);
  }
  const { createCosmosRepo } = require('../lib/cosmosRepo');
  return createCosmosRepo();
}

let handlers; // created once per function instance and reused (warm starts)
const getHandlers = () => (handlers ||= createHandlers(createRepo()));

/** Adapts an Azure Functions v4 request to the plain handler format. */
function wrap(name) {
  return async (request, context) => {
    try {
      let body;
      if (request.method === 'POST' || request.method === 'PUT') {
        try { body = await request.json(); } catch { body = null; }
      }
      const req = {
        query: Object.fromEntries(request.query.entries()),
        params: request.params || {},
        headers: request.headers,
        body
      };
      return await getHandlers()[name](req);
    } catch (err) {
      context.error(`${name} failed:`, err);
      return { status: 500, jsonBody: { error: 'Server error, please try again' } };
    }
  };
}

app.http('medicines-list', {
  methods: ['GET'], authLevel: 'anonymous', route: 'medicines', handler: wrap('list')
});
app.http('medicines-create', {
  methods: ['POST'], authLevel: 'anonymous', route: 'medicines', handler: wrap('create')
});
app.http('medicines-get', {
  methods: ['GET'], authLevel: 'anonymous', route: 'medicines/{id}', handler: wrap('get')
});
app.http('medicines-update', {
  methods: ['PUT'], authLevel: 'anonymous', route: 'medicines/{id}', handler: wrap('update')
});
app.http('medicines-delete', {
  methods: ['DELETE'], authLevel: 'anonymous', route: 'medicines/{id}', handler: wrap('remove')
});
app.http('neighborhoods', {
  methods: ['GET'], authLevel: 'anonymous', route: 'neighborhoods', handler: wrap('neighborhoods')
});
