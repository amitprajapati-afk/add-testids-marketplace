import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertIntoSource } from '../lib/insert.mjs';

test('inserts a static double-quoted attribute right after the tag name', () => {
  const code = `<Button onClick={x}>Save</Button>`;
  // startOffset = index right after "Button"
  const off = code.indexOf('Button') + 'Button'.length;
  const out = insertIntoSource(code, [{ startOffset: off, testid: 'app-orders-save-btn' }]);
  assert.equal(out, `<Button data-testid="app-orders-save-btn" onClick={x}>Save</Button>`);
});

test('applies multiple inserts without offset drift (right-to-left)', () => {
  const code = `<a>1</a><a>2</a>`;
  const off1 = code.indexOf('<a') + 2;
  const off2 = code.indexOf('<a', off1) + 2;
  const out = insertIntoSource(code, [
    { startOffset: off1, testid: 'p-one-link' },
    { startOffset: off2, testid: 'p-two-link' },
  ]);
  assert.equal(out, `<a data-testid="p-one-link">1</a><a data-testid="p-two-link">2</a>`);
});

test('is idempotent: skips an element that already has data-testid', () => {
  const code = `<Button data-testid="existing">Save</Button>`;
  const off = code.indexOf('Button') + 'Button'.length;
  const out = insertIntoSource(code, [{ startOffset: off, testid: 'p-new' }]);
  assert.equal(out, code); // unchanged
});

test('skips an offset that is not a clean tag-name boundary (drifted/stale plan)', () => {
  const code = `<Button>Save</Button>`;
  const midToken = code.indexOf('Button') + 3; // lands inside "Button"
  const out = insertIntoSource(code, [{ startOffset: midToken, testid: 'p-x' }]);
  assert.equal(out, code); // unchanged — corruption prevented
});

test('skips an offset at a generic type-arg boundary "<"', () => {
  const code = `<Foo<T>>x</Foo>`;
  const afterName = code.indexOf('Foo') + 'Foo'.length; // points at "<"
  const out = insertIntoSource(code, [{ startOffset: afterName, testid: 'p-y' }]);
  assert.equal(out, code); // unchanged
});
