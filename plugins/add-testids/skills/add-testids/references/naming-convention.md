# Naming convention

Pattern: `{prefix}{module}-{feature}-{role}` — all lowercase kebab-case.

- **prefix**: project-wide tag from the profile (`pos-`, `app-`, or empty). Never invent.
- **module**: the page/route the element lives in (the candidate's `moduleHint`).
- **feature**: what the element is/does — from `handlerName` (preferred) or `nearbyText`.
- **role**: element kind — `btn`, `input`, `select`, `link`, `checkbox`, `switch`,
  `radio`, `date`, `form`, `dialog`, `popover`, `row`.

Examples: `pos-cart-discount-remove-btn`, `app-login-email-input`, `orders-row`.

## Element taxonomy (default)
Interactive: native `button input select textarea a form`; components
`Button Input Select SelectTrigger Combobox Checkbox Switch Textarea Link
DatePicker RadioGroup`.
Containers: `Dialog Popover Modal Drawer Sheet`, plus list rows (`tr`/`li` inside `.map()`).
Override per project via `.add-testids.json` `elementTaxonomy`.

## Hard rules
- Static double-quoted string literals ONLY (regex-based registries ignore the rest).
- Globally unique across the repo.
- List rows: one shared static marker, used with `.nth()`/text-filter.
