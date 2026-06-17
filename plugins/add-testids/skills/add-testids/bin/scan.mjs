#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { detectProfile } from '../lib/profile.mjs';
import { findCandidates } from '../lib/candidates.mjs';

// Usage: scan.mjs <targetPath> [outFile]
const target = process.argv[2] || process.cwd();
const outFile = process.argv[3] || path.join(process.cwd(), 'add-testids.candidates.json');

const profile = detectProfile(target);

const stat = fs.statSync(target);
const roots = stat.isDirectory() ? [target] : [path.dirname(target)];
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      walk(p);
    } else if (/\.(jsx|tsx)$/.test(e.name)) {
      files.push(p);
    }
  }
};
if (stat.isDirectory()) roots.forEach(walk);
else if (/\.(jsx|tsx)$/.test(target)) files.push(target);

const candidates = [];
for (const f of files) {
  try {
    candidates.push(...findCandidates(fs.readFileSync(f, 'utf8'), profile, f));
  } catch (err) {
    console.error(`skip ${f}: ${err.message}`);
  }
}

fs.writeFileSync(outFile, JSON.stringify({ profile, candidates }, null, 2));
console.log(`add-testids: ${candidates.length} candidates across ${files.length} files -> ${outFile}`);
