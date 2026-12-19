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

// host.json sets routePrefix to "" so the same app can also serve the website;
// that is why every API route starts with "api/" here.
const routes = [
  ['medicines-list', 'GET', 'api/medicines', 'list'],
  ['medicines-create', 'POST', 'api/medicines', 'create'],
  ['medicines-get', 'GET', 'api/medicines/{id}', 'get'],
  ['medicines-update', 'PUT', 'api/medicines/{id}', 'update'],
  ['medicines-delete', 'DELETE', 'api/medicines/{id}', 'remove'],
  ['neighborhoods', 'GET', 'api/neighborhoods', 'neighborhoods'],
  ['me', 'GET', 'api/me', 'me']
];

for (const [name, method, route, handler] of routes) {
  app.http(name, { methods: [method], authLevel: 'anonymous', route, handler: wrap(handler) });
}
