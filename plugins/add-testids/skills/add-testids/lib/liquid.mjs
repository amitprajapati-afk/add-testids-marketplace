import path from 'node:path';

/**
 * Shopify Liquid support for add-testids.
 *
 * Liquid theme files are HTML with Liquid control tags ({% ... %}) and output
 * ({{ ... }}) interleaved. There is no AST parser available the way Babel is for
 * JSX, so this module does a pragmatic, mask-then-scan pass:
 *
 *   1. Mask regions that must never be treated as markup (raw/comment/schema/
 *      style/javascript/stylesheet blocks, <script>/<style> elements, HTML
 *      comments).
 *   2. Track {% for %} / {% endfor %} (and {% tablerow %}) nesting so elements
 *      inside a loop can be tagged with a DYNAMIC key ({{ product.handle }}).
 *   3. Emit candidates using the SAME shape as the JSX finder: a char offset
 *      right after the tag name, so the existing offset-splice inserter model
 *      applies unchanged.
 *
 * Naming stays Claude's job. Loop candidates additionally carry `dynamic`,
 * `loopVar`, `loopIterable`, and `loopKeyExpr` so the naming step can append the
 * dynamic suffix.
 */

// --- element taxonomy -------------------------------------------------------

const NATIVE_INTERACTIVE = new Set([
  'button', 'input', 'select', 'textarea', 'a', 'form', 'details', 'dialog', 'label',
]);

const ROLE_BY_TAG = {
  button: 'btn',
  a: 'link',
  input: 'input',
  textarea: 'input',
  select: 'select',
  form: 'form',
  details: 'disclosure',
  dialog: 'dialog',
  label: 'label',
  tr: 'row',
  li: 'item',
};

function roleFor(tag, { isLoopRoot } = {}) {
  if (isLoopRoot) {
    if (tag === 'tr') return 'row';
    return 'card'; // the repeating unit: product card, cart line item, block
  }
  return ROLE_BY_TAG[tag] || tag.toLowerCase();
}

function moduleFromFile(file) {
  // sections/header-cart.liquid -> header-cart ; snippets/product-card.liquid -> product-card
  return path.basename(file).replace(/\.liquid$/i, '');
}

// --- masking ----------------------------------------------------------------

// Blocks whose bodies are not scannable markup. Matched as start/end pairs.
const MASK_BLOCKS = [
  [/\{%-?\s*comment\s*-?%\}/gi, /\{%-?\s*endcomment\s*-?%\}/i],
  [/\{%-?\s*raw\s*-?%\}/gi, /\{%-?\s*endraw\s*-?%\}/i],
  [/\{%-?\s*schema\s*-?%\}/gi, /\{%-?\s*endschema\s*-?%\}/i],
  [/\{%-?\s*style\s*-?%\}/gi, /\{%-?\s*endstyle\s*-?%\}/i],
  [/\{%-?\s*stylesheet\s*-?%\}/gi, /\{%-?\s*endstylesheet\s*-?%\}/i],
  [/\{%-?\s*javascript\s*-?%\}/gi, /\{%-?\s*endjavascript\s*-?%\}/i],
  [/<script\b/gi, /<\/script\s*>/i],
  [/<style\b/gi, /<\/style\s*>/i],
];

/** Compute [start,end) ranges that must be ignored by the markup scanner. */
function maskedRanges(code) {
  const ranges = [];
  // paired blocks
  for (const [openRe, closeRe] of MASK_BLOCKS) {
    openRe.lastIndex = 0;
    let m;
    while ((m = openRe.exec(code))) {
      const start = m.index;
      closeRe.lastIndex = openRe.lastIndex;
      const rest = code.slice(openRe.lastIndex);
      const cm = rest.match(closeRe);
      const end = cm ? openRe.lastIndex + cm.index + cm[0].length : code.length;
      ranges.push([start, end]);
      openRe.lastIndex = end;
    }
  }
  // HTML comments
  {
    const re = /<!--[\s\S]*?-->/g;
    let m;
    while ((m = re.exec(code))) ranges.push([m.index, m.index + m[0].length]);
  }
  return mergeRanges(ranges);
}

function mergeRanges(ranges) {
  if (!ranges.length) return [];
  const sorted = ranges.slice().sort((a, b) => a[0] - b[0]);
  const out = [sorted[0].slice()];
  for (let i = 1; i < sorted.length; i++) {
    const last = out[out.length - 1];
    if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);
    else out.push(sorted[i].slice());
  }
  return out;
}

function inRanges(offset, ranges) {
  for (const [s, e] of ranges) {
    if (offset >= s && offset < e) return true;
    if (s > offset) break;
  }
  return false;
}

// --- loop tracking ----------------------------------------------------------

/** All {% ... %} tags outside masked ranges, with position + inner text. */
function liquidTags(code, masked) {
  const re = /\{%-?\s*([\s\S]*?)\s*-?%\}/g;
  const tags = [];
  let m;
  while ((m = re.exec(code))) {
    if (inRanges(m.index, masked)) continue;
    tags.push({ start: m.index, end: m.index + m[0].length, inner: m[1].trim() });
  }
  return tags;
}

/** Build for/tablerow loop spans (start = end of the for-tag; end = start of endfor). */
function loopSpans(tags) {
  const spans = [];
  const stack = [];
  for (const t of tags) {
    const open = t.inner.match(/^(for|tablerow)\s+(\w+)\s+in\s+(.+)$/i);
    if (open) {
      stack.push({ kind: open[1].toLowerCase(), varName: open[2], iterable: open[3].trim(), bodyStart: t.end });
      continue;
    }
    const close = t.inner.match(/^end(for|tablerow)\b/i);
    if (close && stack.length) {
      const top = stack.pop();
      spans.push({ start: top.bodyStart, end: t.start, varName: top.varName, iterable: top.iterable });
    }
  }
  // unterminated loops run to EOF
  for (const top of stack) spans.push({ start: top.bodyStart, end: Infinity, varName: top.varName, iterable: top.iterable });
  return spans;
}

/** Innermost loop span containing `offset`, or null. */
function enclosingLoop(offset, spans) {
  let best = null;
  for (const s of spans) {
    if (offset >= s.start && offset < s.end) {
      if (!best || s.start > best.start) best = s;
    }
  }
  return best;
}

/**
 * Map a Shopify loop (variable + iterable) to a stable per-item output key.
 * Order matters: variant before product; cart items before generic.
 */
export function resolveLoopKey(varName, iterable = '') {
  const v = varName;
  const it = String(iterable).toLowerCase();
  if (v === 'variant' || /variants/.test(it)) return `{{ ${v}.id }}`;
  if (v === 'product' || /products/.test(it)) return `{{ ${v}.handle }}`;
  if (v === 'collection' || /collections\b/.test(it)) return `{{ ${v}.handle }}`;
  if (v === 'block' || /\.blocks\b/.test(it)) return `{{ ${v}.id }}`;
  if (/cart\.items|line_items|(^|\.)items\b/.test(it) || /item|line/.test(v)) return `{{ ${v}.key }}`;
  return `{{ forloop.index }}`;
}

// --- opening-tag reader -----------------------------------------------------

/**
 * From the index right after a tag name, find the end of the opening tag,
 * skipping quoted strings and Liquid {{ }} / {% %} that may sit inside
 * attributes. Returns { attrsText, tagEnd, selfClosing } or null.
 */
function readOpeningTag(code, afterName) {
  let i = afterName;
  const n = code.length;
  while (i < n) {
    const c = code[i];
    if (c === '"' || c === "'") {
      const close = code.indexOf(c, i + 1);
      if (close === -1) return null;
      i = close + 1;
      continue;
    }
    if (c === '{' && (code[i + 1] === '{' || code[i + 1] === '%')) {
      const closer = code[i + 1] === '{' ? '}}' : '%}';
      const close = code.indexOf(closer, i + 2);
      if (close === -1) return null;
      i = close + closer.length;
      continue;
    }
    if (c === '>') {
      const selfClosing = code[i - 1] === '/';
      const attrsEnd = selfClosing ? i - 1 : i;
      return { attrsText: code.slice(afterName, attrsEnd), tagEnd: i, selfClosing };
    }
    i++;
  }
  return null;
}

function attrValue(attrsText, name) {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = attrsText.match(re);
  if (!m) return null;
  return (m[1] ?? m[2] ?? '').trim() || null;
}

function hasTestid(attrsText) {
  return /\bdata-testid\s*=/.test(attrsText);
}

/** First visible text run after the opening tag, Liquid + tags stripped. */
function firstText(code, fromIndex) {
  const nextTag = code.indexOf('<', fromIndex);
  const slice = code.slice(fromIndex, nextTag === -1 ? fromIndex + 200 : nextTag);
  const text = slice
    .replace(/\{\{[\s\S]*?\}\}/g, ' ')
    .replace(/\{%[\s\S]*?%\}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

function nearbyText(attrsText, code, tagEnd) {
  return (
    attrValue(attrsText, 'aria-label') ||
    attrValue(attrsText, 'placeholder') ||
    attrValue(attrsText, 'title') ||
    attrValue(attrsText, 'name') ||
    firstText(code, tagEnd + 1)
  );
}

// --- candidate finder -------------------------------------------------------

export function findLiquidCandidates(code, profile, file) {
  const masked = maskedRanges(code);
  const spans = loopSpans(liquidTags(code, masked));
  const rootAssigned = new Set(); // loop span -> first element claimed
  const moduleHint = moduleFromFile(file);
  const out = [];

  const tagRe = /<([a-zA-Z][a-zA-Z0-9-]*)/g;
  let m;
  while ((m = tagRe.exec(code))) {
    const at = m.index;
    if (inRanges(at, masked)) continue;
    const tag = m[1].toLowerCase();
    const afterName = at + 1 + m[1].length;

    // Mark loop root before the testid-skip so already-tagged elements still
    // claim their loop (prevents the next untagged sibling becoming a false root).
    const loop = enclosingLoop(at, spans);
    let isLoopRoot = false;
    if (loop && !rootAssigned.has(loop)) {
      isLoopRoot = true;
      rootAssigned.add(loop);
    }

    const opening = readOpeningTag(code, afterName);
    if (!opening) continue;
    const { attrsText, tagEnd } = opening;
    if (hasTestid(attrsText)) continue;

    const interactive = NATIVE_INTERACTIVE.has(tag);
    if (!interactive && !isLoopRoot) continue; // plain wrappers are noise

    const cand = {
      file,
      startOffset: afterName, // splice ` data-testid=...` right after the tag name
      line: lineOf(code, at),
      tag,
      role: roleFor(tag, { isLoopRoot }),
      nearbyText: nearbyText(attrsText, code, tagEnd),
      handlerName: null,
      moduleHint,
    };
    if (loop) {
      cand.dynamic = true;
      cand.loopVar = loop.varName;
      cand.loopIterable = loop.iterable;
      cand.loopKeyExpr = resolveLoopKey(loop.varName, loop.iterable);
    }
    out.push(cand);
  }
  return out;
}

function lineOf(code, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < code.length; i++) if (code[i] === '\n') line++;
  return line;
}

// --- inserter ---------------------------------------------------------------

/**
 * Splice ` data-testid="<id>"` into Liquid source at each entry's startOffset
 * (right after the tag name), right-to-left. Idempotent: any opening tag that
 * already carries data-testid is skipped by re-reading the tag at that offset.
 */
export function insertIntoLiquid(code, entries) {
  const sorted = [...entries]
    // only splice at a clean tag-name boundary; rejects drifted/stale offsets
    .filter((e) => /[\s/>]/.test(code[e.startOffset] ?? ''))
    // skip tags that already have data-testid (idempotent)
    .filter((e) => {
      const opening = readOpeningTag(code, e.startOffset);
      return opening && !hasTestid(opening.attrsText);
    })
    .sort((a, b) => b.startOffset - a.startOffset);

  let out = code;
  for (const e of sorted) {
    out = out.slice(0, e.startOffset) + ` data-testid="${e.testid}"` + out.slice(e.startOffset);
  }
  return out;
}
