#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { detectProfile } from '../lib/profile.mjs';
import { findCandidates } from '../lib/candidates.mjs';
import { findLiquidCandidates } from '../lib/liquid.mjs';

const SCAN_RE = /\.(jsx|tsx|liquid)$/;
const findFor = (file, code, profile) =>
  /\.liquid$/i.test(file)
    ? findLiquidCandidates(code, profile, file)
    : findCandidates(code, profile, file);

// Usage: scan.mjs <targetPath> [outFile]
const target = process.argv[2] || process.cwd();
const outFile = process.argv[3] || path.join(process.cwd(), 'add-testids.candidates.json');

const profile = detectProfile(target);

const stat = fs.statSync(target);
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      walk(p);
    } else if (SCAN_RE.test(e.name)) {
      files.push(p);
    }
  }
};
if (stat.isDirectory()) {
  // For Shopify themes, honour profile.sourceDirs so layout/theme.liquid is
  // excluded (chrome/boilerplate). For React or an explicit user-supplied path
  // we walk the target as-is.
  const roots =
    profile.framework === 'shopify-liquid' || profile.framework === 'mixed'
      ? profile.sourceDirs.filter((d) => fs.existsSync(d))
      : [target];
  roots.forEach(walk);
} else if (SCAN_RE.test(target)) {
  files.push(target);
}

const candidates = [];
for (const f of files) {
  try {
    candidates.push(...findFor(f, fs.readFileSync(f, 'utf8'), profile));
  } catch (err) {
    console.error(`skip ${f}: ${err.message}`);
  }
}

fs.writeFileSync(outFile, JSON.stringify({ profile, candidates }, null, 2));
console.log(`add-testids: ${candidates.length} candidates across ${files.length} files -> ${outFile}`);
