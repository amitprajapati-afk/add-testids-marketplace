# add-testids — Claude Code plugin marketplace

A Claude Code plugin that adds semantic, statically-quoted `data-testid` attributes
to **React/JSX and Shopify Liquid** components for QA / Playwright testing.
Project-agnostic: it learns each project's testid convention instead of hardcoding one.

## Install

This repo is a Claude Code **plugin marketplace**. In Claude Code:

```
/plugin marketplace add amitprajapati-afk/add-testids-marketplace
/plugin install add-testids@add-testids-marketplace
```

> Private repo: invitees must have GitHub access and be authenticated (`gh auth login`)
> for the marketplace add to clone it.

Then trigger it by asking, e.g. *"add test ids to the orders page"*, *"audit testid
coverage on this page"*, or run the modes below.

## What it does

Hybrid approach — scripts do the deterministic work, Claude does the naming:

1. **detect** — learns the project's convention with this precedence:
   `.add-testids.json` config → an existing testid generator's pinned prefix →
   inference from existing `data-testid` values → kebab default. Also auto-detects
   framework (`react`, `shopify-liquid`, or `mixed`), package manager, source dirs,
   and verify/generate npm scripts.
2. **scan** — finds interactive / container / list-row elements that lack a
   `data-testid`. JSX uses a Babel AST; Liquid uses a mask-then-scan parser that
   handles `{% for %}` loops, masked blocks (`{% schema %}`, `{% comment %}`, etc.),
   and emits dynamic loop keys (`{{ product.handle }}`, `{{ variant.id }}`, etc.).
3. **name** *(Claude)* — assigns `{prefix}{module}-{feature}-{role}`, kebab-case,
   globally unique, static double-quoted strings only. Loop candidates get a dynamic
   suffix (e.g. `product-card-btn-{{ product.handle }}`).
4. **apply** — splices the attribute in via offset-located positions, idempotent.
   JSX: strict re-parse guard. Liquid: structural sanity check (tag/delimiter counts).

### Supported project types
| Type | Files scanned | Detected by |
|---|---|---|
| React / Next.js | `**/*.{jsx,tsx}` | `react` in `package.json` deps |
| Shopify theme | `sections/`, `snippets/`, `blocks/`, `templates/` | `layout/theme.liquid` or `config/settings_schema.json` |
| Mixed (React + Shopify) | both | both markers present |

`layout/theme.liquid` is excluded by default (chrome/boilerplate).

### Modes
- **Page/route** (default) — instrument one page, section, or snippet.
- **Repo sweep** — whole source tree or theme, batched with review pauses.
- **Audit-only** — report elements missing a testid, change nothing.
- **Runtime probe** — tag a deployed app's DOM at runtime (ephemeral) to seed names.

## Per-project config (optional)

Drop a `.add-testids.json` at a project root to pin rules — see
[`config-schema.md`](plugins/add-testids/skills/add-testids/references/config-schema.md).

## Layout

```
.claude-plugin/marketplace.json          # marketplace manifest
plugins/add-testids/
  .claude-plugin/plugin.json             # plugin manifest
  skills/add-testids/
    SKILL.md  lib/  bin/  references/  tests/
    node_modules/                         # @babel/parser+traverse vendored (self-contained)
```

## Development

```
cd plugins/add-testids/skills/add-testids
node --test        # 26 tests (JSX + Liquid)
```

Bundled deps are vendored (committed) so the plugin works offline with no install step.
