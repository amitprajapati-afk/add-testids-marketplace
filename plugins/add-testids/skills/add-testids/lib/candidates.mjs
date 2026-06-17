import path from 'node:path';
import _traverse from '@babel/traverse';
import { parse, resolveName, hasAttr, getAttr } from './parser.mjs';

const traverse = _traverse.default || _traverse;

const NATIVE_INTERACTIVE = new Set(['button', 'input', 'select', 'textarea', 'a', 'form']);
const CONTAINER_HINTS = new Set(['Dialog', 'Popover', 'Modal', 'Drawer', 'Sheet']);

const ROLE_BY_TAG = {
  button: 'btn', Button: 'btn',
  a: 'link', Link: 'link',
  input: 'input', Input: 'input', textarea: 'input', Textarea: 'input',
  select: 'select', Select: 'select', SelectTrigger: 'select', Combobox: 'select',
  form: 'form',
  Checkbox: 'checkbox', Switch: 'switch', RadioGroup: 'radio',
  DatePicker: 'date', tr: 'row', li: 'row',
};

function roleFor(tag) {
  if (ROLE_BY_TAG[tag]) return ROLE_BY_TAG[tag];
  if (CONTAINER_HINTS.has(tag)) return tag.toLowerCase();
  return tag.toLowerCase();
}

function moduleFromFile(file, sourceDirs) {
  // first path segment under the deepest matching source dir
  let rel = path.basename(path.dirname(file));
  for (const d of sourceDirs) {
    const norm = d.replace(/[\\/]+$/, '');
    if (file.startsWith(norm + path.sep)) {
      const after = file.slice(norm.length + 1).split(path.sep);
      if (after.length > 1) rel = after[0];
      break;
    }
  }
  return rel.replace(/\.(jsx|tsx)$/, '');
}

function handlerFromAttrs(openingEl) {
  const ev = openingEl.attributes.find(
    (a) => a.type === 'JSXAttribute' && /^on[A-Z]/.test(a.name.name || ''),
  );
  if (!ev || !ev.value || ev.value.type !== 'JSXExpressionContainer') return null;
  const expr = ev.value.expression;
  let name = null;
  if (expr.type === 'Identifier') name = expr.name;
  else if (expr.type === 'MemberExpression' && expr.property.type === 'Identifier') name = expr.property.name;
  if (!name) return null;
  // handleAddFilter -> addFilter ; onSave -> save
  name = name.replace(/^handle/, '').replace(/^on/, '');
  return name ? name[0].toLowerCase() + name.slice(1) : null;
}

function firstText(jsxElementNode) {
  for (const child of jsxElementNode.children || []) {
    if (child.type === 'JSXText') {
      const t = child.value.trim();
      if (t) return t;
    }
  }
  return null;
}

function nearbyText(openingEl, jsxElementNode) {
  return (
    getAttr(openingEl, 'aria-label') ||
    getAttr(openingEl, 'placeholder') ||
    getAttr(openingEl, 'title') ||
    firstText(jsxElementNode) ||
    null
  );
}

export function findCandidates(code, profile, file) {
  const ast = parse(code, file);
  const taxonomy = new Set(profile.elementTaxonomy || []);
  const out = [];

  traverse(ast, {
    JSXElement(p) {
      const openingEl = p.node.openingElement;
      const tag = resolveName(openingEl.name);
      if (hasAttr(openingEl, 'data-testid')) return;
      // Generic component (<Foo<T> ...>): splicing at name.end would land before the type args.
      if (code[openingEl.name.end] === '<') return;

      const isInteractive = NATIVE_INTERACTIVE.has(tag) || taxonomy.has(tag);
      const isContainer = CONTAINER_HINTS.has(tag) || taxonomy.has(tag);
      const insideMap = p.findParent(
        (pp) =>
          pp.isCallExpression() &&
          pp.node.callee.type === 'MemberExpression' &&
          pp.node.callee.property.type === 'Identifier' &&
          pp.node.callee.property.name === 'map',
      );
      const isRow = !!insideMap && /^(tr|li)$/.test(tag);

      if (!isInteractive && !isContainer && !isRow) return;

      out.push({
        file,
        startOffset: openingEl.name.end, // insert ` data-testid=...` right after the tag name
        line: openingEl.loc ? openingEl.loc.start.line : null,
        tag,
        role: isRow ? 'row' : roleFor(tag),
        nearbyText: nearbyText(openingEl, p.node),
        handlerName: handlerFromAttrs(openingEl),
        moduleHint: moduleFromFile(file, profile.sourceDirs || []),
      });
    },
  });

  return out;
}
