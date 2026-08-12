# Shopify Liquid support

`.liquid` files are HTML with Liquid control tags (`{% … %}`) and output (`{{ … }}`)
interleaved. There's no Babel-style AST, so the Liquid path masks non-markup regions,
tracks loop nesting, and splices `data-testid` right after a tag name — the same
offset model the JSX path uses.

## What gets tagged

- **All native interactive elements**, anywhere: `button a input select textarea form
  details dialog label`.
- **The first element inside each loop** — the repeating "card" unit (product card,
  cart line item, `section.blocks` block). It's flagged `role: card` (or `row` for
  `<tr>`).
- Plain wrappers (`div`/`span`/`p`) are skipped unless they are a loop's card root —
  otherwise every layout `<div>` would get noise.

## Static vs dynamic

- **Outside a loop → static**, identical to JSX: `search-q-input`.
- **Inside `{% for %}` / `{% tablerow %}` → dynamic.** The candidate carries
  `loopKeyExpr`; append it so each rendered instance is unique.

The scanner picks the Shopify-standard key from the loop variable + iterable:

| Loop | Example | Key appended |
|---|---|---|
| products | `{% for product in collection.products %}` | `{{ product.handle }}` |
| variants | `{% for variant in product.variants %}` | `{{ variant.id }}` |
| cart items | `{% for item in cart.items %}` | `{{ item.key }}` |
| section blocks | `{% for block in section.blocks %}` | `{{ block.id }}` |
| collections | `{% for c in collections %}` | `{{ c.handle }}` |
| anything else | — | `{{ forloop.index }}` |

Result example: `collection-product-card-{{ product.handle }}`,
`cart-line-item-remove-btn-{{ item.key }}`.

### Why a `{{ }}` in the testid is allowed

The "no dynamic parts" rule for JSX exists because a JS template literal is evaluated
in the browser and can drift. A Liquid `{{ product.handle }}` is **server-rendered into
a static string before the HTML is sent**, so the DOM Playwright sees is fully static
and stable (`data-testid="collection-product-card-blue-duffle"`). It's the Liquid
equivalent of a hardcoded id, not a runtime expression.

## Using them in Playwright

```ts
// all product cards
const cards = page.getByTestId(/^collection-product-card-/);
// one specific product
await page.getByTestId('collection-product-card-blue-duffle').click();
// scope a per-card action
const card = page.getByTestId('collection-product-card-blue-duffle');
await card.getByTestId(/-add-btn-/).click();
```

If you prefer a single shared marker + `.nth()`/text-filter (the JSX "list row"
style), give every card the SAME static id and drop the dynamic suffix — but the
dynamic handle is usually the more robust selector for D2C stores.

## Ignored regions

The scanner never tags markup inside: `{% comment %}`, `{% raw %}`, `{% schema %}`,
`{% style %}` / `{% stylesheet %}`, `{% javascript %}`, `<script>`, `<style>`, and
HTML comments. Liquid inside tag attributes (`href="{{ product.url }}"`,
`class="{% if x %}…{% endif %}"`) is handled — the attribute scan skips over `{{ }}`
and `{% %}` when locating the end of the opening tag.

## Gotchas

- **`layout/theme.liquid` is skipped by default** — it's global chrome. Pass it
  explicitly as the target if you really want to tag it.
- **Nested loops:** `forloop.index` (the fallback key) refers to the innermost loop.
  For a stable key prefer a real property (`.handle` / `.id` / `.key`); use
  `forloop.parentloop.index` by hand if you must disambiguate an outer loop.
- **Snippets (`{% render 'card' %}`)** are separate files and are scanned on their own
  — that's usually where the reusable card markup lives, so tag them there once rather
  than at every call site.
- No AST means edits are verified structurally, not by re-parsing. Run
  `shopify theme check` after a large sweep if it's available.
