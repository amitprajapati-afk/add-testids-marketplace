---
name: add-testids
description: Use when adding data-testid attributes to React/JSX OR Shopify Liquid templates for QA/Playwright testing — instrumenting a page/section/snippet, a whole repo or theme, auditing testid coverage, or runtime-tagging a deployed app. Handles .jsx/.tsx and .liquid (auto-detected). Triggers on "add test ids", "add data-testid", "instrument for testing", "testid coverage", "Shopify testids", "Liquid selectors".
---

# add-testids

Adds semantic `data-testid` attributes to React/JSX and Shopify Liquid templates.
The scripts find candidates and apply names deterministically; YOU assign the names
(that's the part that needs judgment). File type is auto-detected: `.jsx`/`.tsx` use
the JSX/Babel path, `.liquid` uses the Liquid path — a repo or theme can mix both.

## Workflow

### Step 0 — Detect the project
Run from the target project (or pass a path):
```
node "${CLAUDE_PLUGIN_ROOT}/skills/add-testids/bin/detect.mjs" <path>
```
Report the profile back to the user, especially `framework`, `conventionSource` and
`prefix`. If `conventionSource` is `default` or `inferred`, confirm the prefix with
the user before proceeding. `framework` is `react`, `shopify-liquid`, or `mixed`.
For Shopify, the scan covers `sections/`, `snippets/`, `blocks/`, `templates/`;
`layout/theme.liquid` is skipped by default (chrome/boilerplate). Stop only if the
project is neither React nor a Liquid/Shopify theme.

### Step 1 — Pick a mode
- **Page/route (default):** pass a single page dir/file as `<path>`.
- **Repo sweep:** pass the source root; process **one directory at a time**, pausing
  for review between batches (mandatory for large repos — hundreds+ of files).
- **Audit-only:** run the scan, report candidates, change NOTHING.
- **Runtime probe:** use `references/runtime-probe.md` (deployed app, no source edits).

### Step 2 — Scan
```
node "${CLAUDE_PLUGIN_ROOT}/skills/add-testids/bin/scan.mjs" <path> add-testids.candidates.json
```

### Step 3 — Name (your job)
Read `add-testids.candidates.json`. For each candidate produce a name:
`{prefix}{moduleHint}-{feature}-{role}`, where:
- `prefix` comes from the profile (don't invent one).
- `feature` comes from `handlerName` or `nearbyText`, kebab-cased and concise.
- `role` is the candidate's `role` field (`btn`, `input`, `select`, `link`, `row`, `dialog`...).

Rules (NON-NEGOTIABLE — see `references/naming-convention.md`):
- Static, lowercase, kebab-case. **No template literals, no dynamic parts.**
- **Globally unique.** Load existing ids first:
  `grep -rho 'data-testid="[^"]*"' <sourceDir> | sort -u` and dedupe against them
  AND within your own batch.
- List rows get ONE static marker shared by all rows (e.g. `orders-row`), used with
  `.nth()` / text-filter in tests — never a per-item id.
- If a candidate is ambiguous, leave it out and report it for a human decision.

**Liquid (`.liquid`) candidates — dynamic loop keys.** A candidate scanned inside a
`{% for %}` / `{% tablerow %}` block carries `dynamic: true` plus a `loopKeyExpr`
(e.g. `{{ product.handle }}`). For these, name the STATIC base as usual, then append
the key so each rendered element is unique:
`{prefix}{module}-{feature}-{role}-{loopKeyExpr}` →
e.g. `collection-product-card-{{ product.handle }}`.
- Use the `loopKeyExpr` verbatim from the candidate — the scanner already picked the
  Shopify-standard key: `product`→`.handle`, `variant`→`.id`, cart `item`→`.key`,
  `block`→`.id`, `collection`→`.handle`, everything else →`{{ forloop.index }}`.
- The FIRST element inside each loop is flagged as the card root (`role: card`); give
  it the loop's dynamic id (e.g. `cart-line-item-{{ item.key }}`). Interactive children
  in the same loop also get the dynamic suffix so per-card buttons stay unique.
- Elements OUTSIDE any loop are static, exactly like JSX.
- The `{{ … }}` in a testid is the ONE allowed exception to "no dynamic parts" — it is
  server-rendered by Liquid into a static string before the DOM ever reaches Playwright.
  See `references/liquid.md`.

Write `add-testids.plan.json`: `[{ "file", "startOffset", "testid" }]`
(copy `file` and `startOffset` verbatim from the candidate).

### Step 4 — Apply
```
node "${CLAUDE_PLUGIN_ROOT}/skills/add-testids/bin/apply.mjs" add-testids.plan.json
```
Then run the project's formatter if present (e.g. `pnpm format` / `npm run format`).

### Step 5 — Verify (before claiming done)
Using the profile's detected commands, run whichever exist:
1. `generateCommand` (e.g. `generate:testids`) — report before/after id count.
2. `verifyCommands.typecheck`, then `verifyCommands.lint`.
Show the user the diff summary: files touched, ids added, anything skipped.

## Safeguards
- Work on a git branch in the target repo.
- The scripts never touch an element that already has a `data-testid` (idempotent),
  for both JSX and Liquid.
- Delete the scratch `add-testids.*.json` files when done.
- Backend code is out of scope. `detect.mjs` refuses projects that are neither React
  nor a Liquid/Shopify theme.
- Liquid has no AST parser here, so edits are verified with a structural sanity check
  (tag/`>`/`{% %}` counts unchanged, `{{ }}` balanced) instead of a re-parse. After
  applying, eyeball the diff or run the theme through `shopify theme check` if present.

## References
- `references/naming-convention.md` — the full convention + element taxonomy (JSX + Liquid).
- `references/liquid.md` — Shopify Liquid specifics: loop keys, what gets tagged, gotchas.
- `references/config-schema.md` — `.add-testids.json` to pin a project's rules.
- `references/runtime-probe.md` — Playwright runtime DOM tagging recipe.
- `references/known-projects.md` — worked example (Mokobara store/admin).
