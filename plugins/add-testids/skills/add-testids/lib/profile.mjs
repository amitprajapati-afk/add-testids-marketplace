import fs from 'node:fs';
import path from 'node:path';

// A Shopify theme root has these directories/files even without a package.json.
function isShopifyThemeRoot(dir) {
  return (
    fs.existsSync(path.join(dir, 'config', 'settings_schema.json')) ||
    fs.existsSync(path.join(dir, 'layout', 'theme.liquid')) ||
    (fs.existsSync(path.join(dir, 'sections')) && fs.existsSync(path.join(dir, 'snippets')))
  );
}

function findRoot(start) {
  let dir = fs.statSync(start).isDirectory() ? start : path.dirname(start);
  let firstShopify = null;
  while (true) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    if (!firstShopify && isShopifyThemeRoot(dir)) firstShopify = dir;
    const parent = path.dirname(dir);
    if (parent === dir) {
      if (firstShopify) return firstShopify;
      throw new Error('No package.json or Shopify theme root found above ' + start);
    }
    dir = parent;
  }
}

function detectPackageManager(root) {
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(root, 'bun.lockb'))) return 'bun';
  return 'npm';
}

function detectSourceDirs(root) {
  const candidates = ['src/pages', 'src/routes', 'src/app', 'app', 'src'];
  const found = candidates
    .map((c) => path.join(root, c))
    .filter((p) => fs.existsSync(p));
  return found.length ? found : [path.join(root, '.')];
}

// Shopify theme dirs to scan. `layout/` is intentionally excluded by default —
// theme.liquid is chrome/boilerplate, rarely worth per-element testids.
function detectShopifyDirs(root) {
  const candidates = ['sections', 'snippets', 'blocks', 'templates'];
  const found = candidates
    .map((c) => path.join(root, c))
    .filter((p) => fs.existsSync(p));
  return found.length ? found : [root];
}

function hasLiquidFiles(root) {
  const stack = [root];
  let seen = 0;
  while (stack.length && seen < 5000) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      seen++;
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
        stack.push(path.join(dir, e.name));
      } else if (/\.liquid$/i.test(e.name)) {
        return true;
      }
    }
  }
  return false;
}

function readScripts(pkg) {
  const scripts = pkg.scripts || {};
  const find = (re) => Object.keys(scripts).find((k) => re.test(k)) || null;
  return {
    generateCommand: find(/testid/i),
    verifyCommands: {
      typecheck: find(/^type-?check$/i),
      lint: find(/^lint$/i),
      format: find(/^format$/i),
    },
  };
}

// 2) read a generator's pinned prefix, e.g. `const STRIP_PREFIX = "pos"`
function prefixFromGenerator(root) {
  const dirs = ['tests/e2e', 'tests', 'scripts', '.'];
  for (const d of dirs) {
    const abs = path.join(root, d);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs)) {
      if (!/generate-?testids/i.test(f)) continue;
      const src = fs.readFileSync(path.join(abs, f), 'utf8');
      const m = src.match(/(?:STRIP_PREFIX|PREFIX)\s*=\s*['"]([^'"]*)['"]/);
      if (m) return m[1] ? m[1].replace(/-$/, '') + '-' : '';
    }
  }
  return null;
}

// 3) infer the dominant prefix from existing data-testid values
function inferPrefix(root, sourceDirs) {
  const counts = new Map();
  const seen = new Set();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
        walk(p);
      } else if (/\.(jsx|tsx|liquid)$/.test(e.name)) {
        const src = fs.readFileSync(p, 'utf8');
        for (const m of src.matchAll(/data-testid="([^"]+)"/g)) {
          // ignore dynamic tail (…-{{ product.handle }}) when learning the prefix
          const staticHead = m[1].replace(/\{\{[\s\S]*?\}\}/g, '').replace(/-+$/, '');
          const tok = staticHead.split('-')[0];
          if (staticHead.includes('-')) counts.set(tok, (counts.get(tok) || 0) + 1);
          seen.add(m[1]);
        }
      }
    }
  };
  for (const d of sourceDirs) if (fs.existsSync(d)) walk(d);
  if (!seen.size) return null;
  let best = null, bestN = 0;
  for (const [tok, n] of counts) if (n > bestN) { best = tok; bestN = n; }
  // Require a strong majority before treating a leading token as a project-wide prefix;
  // a weaker signal is more likely a common module name (e.g. "cart-") than a real prefix.
  return best && bestN >= 2 && bestN / seen.size >= 0.7 ? best + '-' : '';
}

const DEFAULT_TAXONOMY = [
  'Button', 'Input', 'Select', 'SelectTrigger', 'Combobox', 'Checkbox',
  'Switch', 'Textarea', 'Link', 'DatePicker', 'RadioGroup',
  'Dialog', 'Popover', 'Modal', 'Drawer', 'Sheet',
];

export function detectProfile(targetPath) {
  const root = findRoot(targetPath);

  // package.json is optional for pure Shopify themes.
  let pkg = {};
  const pkgPath = path.join(root, 'package.json');
  if (fs.existsSync(pkgPath)) pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };

  const isReact = !!deps.react;
  const isShopify = isShopifyThemeRoot(root) || hasLiquidFiles(root);
  if (!isReact && !isShopify) {
    throw new Error(`Not a supported project at ${root} (no "react" dep and no Liquid/Shopify theme markers)`);
  }
  const framework = isReact && isShopify ? 'mixed' : isReact ? 'react' : 'shopify-liquid';

  // Scan React source dirs and/or Shopify theme dirs, whichever exist.
  const sourceDirs = [
    ...(isReact ? detectSourceDirs(root) : []),
    ...(isShopify ? detectShopifyDirs(root) : []),
  ].filter((d, i, a) => a.indexOf(d) === i);
  const { generateCommand, verifyCommands } = readScripts(pkg);

  const globExts = [
    ...(isReact ? ['jsx', 'tsx'] : []),
    ...(isShopify ? ['liquid'] : []),
  ];

  let prefix = '';
  let casing = 'kebab';
  let elementTaxonomy = DEFAULT_TAXONOMY;
  let conventionSource = 'default';

  let cfg = null;
  const cfgPath = path.join(root, '.add-testids.json');
  if (fs.existsSync(cfgPath)) {
    cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (cfg.prefix !== undefined) prefix = cfg.prefix;
    if (cfg.casing) casing = cfg.casing;
    if (cfg.elementTaxonomy) elementTaxonomy = cfg.elementTaxonomy;
    conventionSource = 'config';
  } else {
    const gen = prefixFromGenerator(root);
    if (gen !== null) {
      prefix = gen;
      conventionSource = 'generator';
    } else {
      const inf = inferPrefix(root, sourceDirs);
      if (inf !== null) {
        prefix = inf;
        conventionSource = 'inferred';
      }
    }
  }

  // glob/casing/namePattern are informational hints consumed by the Claude naming step, not by the scripts.
  return {
    root,
    framework,
    packageManager: detectPackageManager(root),
    sourceDirs: cfg?.sourceDirs ?? sourceDirs,
    glob: globExts.length > 1 ? `**/*.{${globExts.join(',')}}` : `**/*.${globExts[0]}`,
    prefix,
    casing,
    namePattern: '{prefix}{module}-{feature}-{role}',
    elementTaxonomy,
    verifyCommands: cfg?.verifyCommands ?? verifyCommands,
    generateCommand: cfg?.generateCommand ?? generateCommand,
    conventionSource,
  };
}
