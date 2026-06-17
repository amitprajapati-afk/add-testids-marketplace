import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCandidates } from '../lib/candidates.mjs';

const profile = {
  elementTaxonomy: ['Button', 'Input', 'Dialog', 'SelectTrigger'],
  sourceDirs: ['/proj/src'],
};

const code = `
function OrdersPage() {
  return (
    <div>
      <Button onClick={handleAddFilter}>Add</Button>
      <Button data-testid="orders-existing-btn">Keep</Button>
      <input placeholder="Search orders" />
      <span>label</span>
      <Dialog>modal</Dialog>
      {rows.map((r) => (<tr key={r.id}>{r.name}</tr>))}
    </div>
  );
}
`;

test('flags interactive + containers lacking data-testid', () => {
  const c = findCandidates(code, profile, '/proj/src/orders/page.tsx');
  const tags = c.map((x) => x.tag);
  assert.ok(tags.includes('Button'));   // the one without testid
  assert.ok(tags.includes('input'));
  assert.ok(tags.includes('Dialog'));
  assert.ok(tags.includes('tr'));       // list row inside .map
});

test('skips elements that already have data-testid', () => {
  const c = findCandidates(code, profile, '/proj/src/orders/page.tsx');
  const keep = c.find((x) => x.nearbyText === 'Keep');
  assert.equal(keep, undefined);
});

test('skips non-interactive non-container elements', () => {
  const c = findCandidates(code, profile, '/proj/src/orders/page.tsx');
  assert.equal(c.find((x) => x.tag === 'span'), undefined);
});

test('captures naming context', () => {
  const c = findCandidates(code, profile, '/proj/src/orders/page.tsx');
  const addBtn = c.find((x) => x.tag === 'Button');
  assert.equal(addBtn.moduleHint, 'orders');
  assert.equal(addBtn.handlerName, 'addFilter');  // handleAddFilter -> addFilter
  assert.equal(addBtn.nearbyText, 'Add');
  assert.equal(addBtn.role, 'btn');
  assert.equal(typeof addBtn.startOffset, 'number');
});

test('skips generic JSX components', () => {
  const genericCode = `function P(){return (<Button<string> onClick={x}>Go</Button>);}`;
  const c = findCandidates(genericCode, profile, '/proj/src/x/page.tsx');
  assert.equal(c.find((x) => x.tag === 'Button'), undefined);
});
