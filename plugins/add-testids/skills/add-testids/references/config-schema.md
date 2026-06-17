# .add-testids.json (optional, project root)

All keys optional; present keys override auto-detection.

| Key | Type | Meaning |
|---|---|---|
| `prefix` | string | Leading token incl. trailing dash, e.g. `"pos-"`. `""` = none. |
| `casing` | `"kebab"` | Name casing (only kebab supported in v1). |
| `elementTaxonomy` | string[] | Component names to treat as interactive/containers. |
| `sourceDirs` | string[] | Override scanned source roots. |
| `generateCommand` | string | npm script to rebuild the testid registry. |
| `verifyCommands` | object | `{ typecheck, lint, format }` npm script names. |

Example:
```json
{
  "prefix": "pos-",
  "elementTaxonomy": ["Button", "Input", "SelectTrigger", "Combobox", "DatePicker"],
  "generateCommand": "generate:testids",
  "verifyCommands": { "typecheck": "typecheck", "lint": "lint", "format": "format" }
}
```
