import fs from 'node:fs';
import { parse, hasAttr } from './parser.mjs';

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
    const after = insertIntoSource(before, entries);
    if (after !== before) {
      try {
        parse(after, file, { errorRecovery: false });
      } catch (err) {
        process.stderr.write(`add-testids: skipped ${file} — result would not parse (${err.message})\n`);
        summary.push({ file, added: 0, skipped: true });
        continue;
      }
      fs.writeFileSync(file, after);
    }
    const added = (after.match(/data-testid="/g) || []).length -
                  (before.match(/data-testid="/g) || []).length;
    summary.push({ file, added });
  }
  return summary;
}
