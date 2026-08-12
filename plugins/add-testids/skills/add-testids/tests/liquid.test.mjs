import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findLiquidCandidates,
  insertIntoLiquid,
  resolveLoopKey,
} from '../lib/liquid.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, 'fixtures', 'proj-shopify', 'sections', 'collection.liquid');
const code = fs.readFileSync(fixture, 'utf8');
const cands = findLiquidCandidates(code, { prefix: '' }, fixture);

test('resolveLoopKey maps Shopify iterables to standard keys', () => {
  assert.equal(resolveLoopKey('product', 'collection.products'), '{{ product.handle }}');
  assert.equal(resolveLoopKey('variant', 'product.variants'), '{{ variant.id }}');
  assert.equal(resolveLoopKey('item', 'cart.items'), '{{ item.key }}');
  assert.equal(resolveLoopKey('block', 'section.blocks'), '{{ block.id }}');
  assert.equal(resolveLoopKey('collection', 'collections'), '{{ collection.handle }}');
  assert.equal(resolveLoopKey('row', 'some.thing'), '{{ forloop.index }}');
});

test('finds interactive elements outside loops as static candidates', () => {
  const search = cands.find((c) => c.tag === 'input');
  assert.ok(search, 'search input found');
  assert.equal(search.dynamic, undefined);
  assert.equal(search.role, 'input');
  assert.equal(search.nearbyText, 'Search');
});

test('marks elements inside a product loop as dynamic with the handle key', () => {
  const addBtn = cands.find(
    (c) => c.tag === 'button' && c.dynamic && /Add/.test(c.nearbyText || ''),
  );
  assert.ok(addBtn, 'add-to-cart button found inside loop');
  assert.equal(addBtn.loopKeyExpr, '{{ product.handle }}');
});

test('claims the first element in a loop as the card root', () => {
  const root = cands.find((c) => c.role === 'card' && c.tag === 'li');
  assert.ok(root, 'li card root found');
  assert.equal(root.dynamic, true);
  assert.equal(root.loopKeyExpr, '{{ product.handle }}');
});

test('section.blocks loop resolves to block.id', () => {
  const promoBtn = cands.find((c) => c.loopVar === 'block');
  assert.ok(promoBtn, 'block-loop candidate found');
  assert.equal(promoBtn.loopKeyExpr, '{{ block.id }}');
});

test('ignores markup inside comment and schema blocks', () => {
  // The only <button>s are: submit Go, add-to-cart, promo cta = 3 (none from comment).
  const buttons = cands.filter((c) => c.tag === 'button');
  assert.equal(buttons.length, 3);
});

test('insertIntoLiquid splices static and dynamic testids at the right spot', () => {
  const plan = [
    { file: fixture, startOffset: cands.find((c) => c.tag === 'input').startOffset, testid: 'search-q-input' },
    {
      file: fixture,
      startOffset: cands.find((c) => c.role === 'card' && c.tag === 'li').startOffset,
      testid: 'product-card-{{ product.handle }}',
    },
  ];
  const out = insertIntoLiquid(code, plan);
  assert.match(out, /<input data-testid="search-q-input"/);
  assert.match(out, /<li data-testid="product-card-\{\{ product\.handle \}\}"/);
});

test('insertIntoLiquid is idempotent', () => {
  const c = cands.find((c) => c.tag === 'input');
  const once = insertIntoLiquid(code, [{ file: fixture, startOffset: c.startOffset, testid: 'search-q-input' }]);
  const reCands = findLiquidCandidates(once, { prefix: '' }, fixture);
  // the tagged input is no longer a candidate
  assert.ok(!reCands.some((x) => x.startOffset === c.startOffset));
});
