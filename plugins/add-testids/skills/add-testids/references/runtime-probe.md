# Runtime probe (ephemeral, deployed app)

Use when you can't edit source (e.g. live UAT). Tags the DOM at runtime and dumps a
suggested-name map. NOTHING persists — output only seeds a later source pass.

```js
// probe.spec.js — run with the project's Playwright
import { test } from '@playwright/test';
import fs from 'node:fs';

test('probe testid candidates', async ({ page }) => {
  await page.addInitScript(() => {
    window.__suggest = () => {
      const sel = 'button,input,select,textarea,a,[role=button],[role=dialog]';
      return [...document.querySelectorAll(sel)]
        .filter((el) => !el.getAttribute('data-testid'))
        .map((el) => ({
          tag: el.tagName.toLowerCase(),
          text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40),
          role: el.getAttribute('role') || null,
        }));
    };
  });
  await page.goto(process.env.PROBE_URL);
  const found = await page.evaluate(() => window.__suggest());
  fs.writeFileSync('add-testids.runtime.json', JSON.stringify(found, null, 2));
});
```

Then name the entries (same convention) and apply to SOURCE — runtime tags don't survive a reload.
