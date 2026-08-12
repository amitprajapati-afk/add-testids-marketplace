import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { detectProfile } from '../lib/profile.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = (p) => path.join(here, 'fixtures', p);

test('config file wins (conventionSource=config)', () => {
  const prof = detectProfile(fx('proj-config'));
  assert.equal(prof.framework, 'react');
  assert.equal(prof.packageManager, 'pnpm');
  assert.equal(prof.prefix, 'app-');
  assert.equal(prof.conventionSource, 'config');
  assert.deepEqual(prof.sourceDirs, ['/custom/src']);
  assert.equal(prof.generateCommand, 'gen:tid');
  assert.equal(prof.verifyCommands.typecheck, 'tc');
});

test('generator prefix is read (conventionSource=generator)', () => {
  const prof = detectProfile(fx('proj-generator'));
  assert.equal(prof.packageManager, 'npm');
  assert.equal(prof.prefix, 'pos-');
  assert.equal(prof.conventionSource, 'generator');
  assert.equal(prof.generateCommand, 'generate:testids');
  assert.equal(prof.verifyCommands.typecheck, 'typecheck');
  assert.equal(prof.verifyCommands.lint, 'lint');
});

test('prefix inferred from existing testids (conventionSource=inferred)', () => {
  const prof = detectProfile(fx('proj-bare'));
  assert.equal(prof.packageManager, 'yarn');
  assert.equal(prof.prefix, 'shop-');
  assert.equal(prof.conventionSource, 'inferred');
});

test('unsupported project (no react, no liquid) throws a clear error', () => {
  assert.throws(() => detectProfile(fx('proj-unsupported')), /react/i);
});
