# Known projects (worked example — not skill logic)

## Mokobara workspace
- **store** (`posx-mokobara-store`, pnpm): generator regex `/data-testid="([^"]+)"/g`,
  prefix `pos-` (from `STRIP_PREFIX`), pages in `src/pages/`. detect.mjs reports
  `conventionSource: generator`, `prefix: pos-`.
- **admin** (`posx-mokobara-admin`, npm): same generator, NO prefix, ~1,017 `.tsx`
  files → always use repo-sweep batching here. Routes in `src/routes/`.
- Both expose `generate:testids`, `typecheck`, `lint`, `format` — auto-detected, so
  the skill works here with zero config.

Validation expectation: running `bin/detect.mjs` in each repo matches the existing
`pos-`/admin- scheme automatically.

## Live validation (2026-06-17, read-only)
- `detect.mjs` store → `{ packageManager: pnpm, prefix: "pos-", conventionSource: generator, generateCommand: generate:testids }`.
- `detect.mjs` admin → `{ packageManager: npm, prefix: "", conventionSource: generator, generateCommand: generate:testids }`.
- Audit scan of `posx-mokobara-store/src/pages/orders` → 11 candidates across 6 files,
  `moduleHint: orders`, features extracted from handlers/text (e.g. `saveNewAddress`,
  `+ Add New Shipping Address`, `Cancel`). Some had no handler/text (`feat=?`) — those
  are the ambiguous ones the skill flags for human naming.
- `git status` of the store repo was clean before AND after the scan — audit mode
  writes nothing to the target repo.
