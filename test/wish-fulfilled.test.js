'use strict';
// Adding a plush to the collection from the Catalog must take it off the wish
// list, otherwise the catalog says "Owned" while My Crypt still says wished.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./harness');

function setup(seed) {
  const app = loadApp();
  const writes = [];
  app.setGlobal('crypto', require('node:crypto').webcrypto);
  app.setGlobal('data', {
    put: async (kind, rec) => { writes.push(['put', kind, rec.catalogId]); },
    delete: async (kind, id, opts) => { writes.push(['delete', kind, id, opts?.keepPhoto === true]); },
  });
  app.exec('loadAll = async () => {}; render = () => {}; toast = () => {};');
  app.seedState({
    catalog: [{ id: 'goat', name: 'Year of the Goat', handle: 'goat', available: true }],
    collection: [],
    wishlist: [{ id: 'w1', catalogId: 'goat' }, { id: 'w2', catalogId: 'other' }],
    ...seed,
  });
  return { app, writes };
}

const deletes = (writes) => writes.filter((w) => w[0] === 'delete');

test('"Have" removes the matching wish and keeps its photo', async () => {
  const { app, writes } = setup();
  await app.exec("addFromCatalog('goat', 'collection')");
  assert.deepEqual(deletes(writes), [['delete', 'wishlist', 'w1', true]]);
});

test('"Add another" removes the matching wish too', async () => {
  const { app, writes } = setup({ collection: [{ id: 'p1', catalogId: 'goat', quantity: 1 }] });
  await app.exec("addFromCatalog('goat', 'collection')");
  assert.deepEqual(deletes(writes), [['delete', 'wishlist', 'w1', true]]);
});

test('"Want" never removes anything', async () => {
  const { app, writes } = setup({ wishlist: [] });
  await app.exec("addFromCatalog('goat', 'wishlist')");
  assert.deepEqual(deletes(writes), []);
});
