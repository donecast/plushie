'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./harness');

const goat = { name: 'Year of the Goat', handle: 'year-of-the-goat-plush-stuffed-animal', tags: [] };

test('an unreleased plush reads Coming Soon, not Sold Out', () => {
  const app = loadApp();
  assert.equal(app.call('itemStatus', { ...goat, available: false }), 'coming_soon');
});

test('it reads normally once the shop sells it, and other sold-outs are unchanged', () => {
  const app = loadApp();
  assert.equal(app.call('itemStatus', { ...goat, available: true }), 'available');
  assert.equal(app.call('itemStatus', { name: 'Owl', handle: 'owl', tags: [], available: false }), 'sold_out');
});
