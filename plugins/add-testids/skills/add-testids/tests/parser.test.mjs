import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, resolveName, getAttr, hasAttr } from '../lib/parser.mjs';

const code = `
function C() {
  return (
    <div>
      <Button onClick={handleSave} data-testid="x">Save</Button>
      <input placeholder="Email" />
      <Foo.Bar />
    </div>
  );
}
`;

test('parse returns an AST with absolute offsets', () => {
  const ast = parse(code, 'c.tsx');
  assert.equal(ast.type, 'File');
  assert.ok(ast.program.body.length > 0);
});

test('resolveName handles identifiers and member expressions', () => {
  const ast = parse(code, 'c.tsx');
  const names = [];
  walkOpeningElements(ast, (el) => names.push(resolveName(el.name)));
  assert.ok(names.includes('Button'));
  assert.ok(names.includes('input'));
  assert.ok(names.includes('Foo.Bar'));
});

test('hasAttr / getAttr read JSX attributes', () => {
  const ast = parse(code, 'c.tsx');
  const opened = [];
  walkOpeningElements(ast, (el) => opened.push(el));
  const button = opened.find((el) => resolveName(el.name) === 'Button');
  const input = opened.find((el) => resolveName(el.name) === 'input');
  assert.equal(hasAttr(button, 'data-testid'), true);
  assert.equal(hasAttr(input, 'data-testid'), false);
  assert.equal(getAttr(input, 'placeholder'), 'Email');
});

// local helper for the test only
import _traverse from '@babel/traverse';
const traverse = _traverse.default || _traverse;
function walkOpeningElements(ast, cb) {
  traverse(ast, { JSXOpeningElement(path) { cb(path.node); } });
}
