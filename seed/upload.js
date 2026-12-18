'use strict';
/**
 * Creates the Cosmos DB database + container (if missing) and uploads the
 * sample records from api/data/medicines.json.
 *
 * Run from the api folder (so @azure/cosmos is found):
 *   cd api && npm install
 *   COSMOS_CONNECTION_STRING="..." node ../seed/upload.js
 */
const path = require('path');
const { CosmosClient } = require(require.resolve('@azure/cosmos', { paths: [path.join(__dirname, '..', 'api')] }));

async function main() {
  const conn = process.env.COSMOS_CONNECTION_STRING;
  if (!conn) throw new Error('Set COSMOS_CONNECTION_STRING first');
  const dbId = process.env.COSMOS_DATABASE || 'gazamed';
  const containerId = process.env.COSMOS_CONTAINER || 'medicines';

  const client = new CosmosClient(conn);
  const { database } = await client.databases.createIfNotExists({ id: dbId });
  const { container } = await database.containers.createIfNotExists({
    id: containerId,
    partitionKey: { paths: ['/pharmacyId'] }
  });

  const records = require(path.join(__dirname, '..', 'api', 'data', 'medicines.json'));
  let ok = 0;
  for (const r of records) {
    await container.items.upsert(r);
    ok += 1;
  }
  console.log(`Uploaded ${ok} records to ${dbId}/${containerId}`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
