import fs from 'node:fs';
import { parse, hasAttr } from './parser.mjs';
import { insertIntoLiquid } from './liquid.mjs';

const isLiquid = (file) => /\.liquid$/i.test(file);

/**
 * Splice ` data-testid="<id>"` into `code` at each entry's startOffset
 * (the char index right after the JSX tag name). Right-to-left so earlier
 * splices don't shift later offsets. Idempotent: an element that already
 * carries data-testid is skipped via an AST re-check.
 */
export function insertIntoSource(code, entries) {
  // Build a set of opening-element name-end offsets that already have data-testid.
  const taken = new Set();
  try {
    const ast = parse(code);
    walk(ast.program, (node) => {
      if (node && node.type === 'JSXOpeningElement' && hasAttr(node, 'data-testid')) {
        taken.add(node.name.end);
      }
    });
  } catch (err) {
    process.stderr.write(
      `add-testids: idempotency parse failed, proceeding without guard (${err.message})\n`,
    );
  }

  const sorted = [...entries]
    .filter((e) => !taken.has(e.startOffset))
    // only splice at a clean tag-name boundary; rejects drifted/stale offsets and generic `<`
    .filter((e) => /[\s/>]/.test(code[e.startOffset] ?? ''))
    .sort((a, b) => b.startOffset - a.startOffset);

  let out = code;
  for (const e of sorted) {
    const insert = ` data-testid="${e.testid}"`;
    out = out.slice(0, e.startOffset) + insert + out.slice(e.startOffset);
  }
  return out;
}

/**
 * Cheap structural check for Liquid edits. We only ever splice
 * ` data-testid="…"`, so:
 *  - HTML tag starts, `>`, and Liquid control tags {% %} must be UNCHANGED
 *    (we never add markup or control tags);
 *  - {{ }} may grow, but only in balanced pairs (dynamic keys add `{{ x }}`);
 *  - the data-testid count must increase.
 */
function liquidSane(before, after) {
  const count = (s, re) => (s.match(re) || []).length;
  const unchanged = [/<[a-zA-Z]/g, />/g, /\{%/g, /%\}/g];
  for (const re of unchanged) {
    if (count(before, re) !== count(after, re)) return false;
  }
  const openA = count(after, /\{\{/g);
  const closeA = count(after, /\}\}/g);
  if (openA !== closeA) return false; // output-tag delimiters must stay balanced
  if (openA < count(before, /\{\{/g)) return false; // never remove
  return count(after, /data-testid="/g) > count(before, /data-testid="/g);
}

function walk(node, cb) {
  if (!node || typeof node !== 'object') return;
  cb(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    const val = node[key];
    if (Array.isArray(val)) val.forEach((c) => walk(c, cb));
    else if (val && typeof val.type === 'string') walk(val, cb);
  }
}

/** Apply a plan grouped by file; returns { file, added } summary rows. */
export function applyPlan(planEntries) {
  const byFile = new Map();
  for (const e of planEntries) {
    if (!byFile.has(e.file)) byFile.set(e.file, []);
    byFile.get(e.file).push(e);
  }
  const summary = [];
  for (const [file, entries] of byFile) {
    const before = fs.readFileSync(file, 'utf8');
    const after = isLiquid(file)
      ? insertIntoLiquid(before, entries)
      : insertIntoSource(before, entries);
    if (after !== before) {
      if (isLiquid(file)) {
        // No AST for Liquid; sanity-check that we only inserted attributes and
        // did not unbalance Liquid delimiters or angle brackets.
        if (!liquidSane(before, after)) {
          process.stderr.write(`add-testids: skipped ${file} — result failed Liquid sanity check\n`);
          summary.push({ file, added: 0, skipped: true });
          continue;
        }
      } else {
        try {
          parse(after, file, { errorRecovery: false });
        } catch (err) {
          process.stderr.write(`add-testids: skipped ${file} — result would not parse (${err.message})\n`);
          summary.push({ file, added: 0, skipped: true });
          continue;
        }
      }
      fs.writeFileSync(file, after);
    }
    const added = (after.match(/data-testid="/g) || []).length -
                  (before.match(/data-testid="/g) || []).length;
    summary.push({ file, added });
  }
  return summary;
}
