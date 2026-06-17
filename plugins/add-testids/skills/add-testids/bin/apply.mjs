#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { applyPlan } from '../lib/insert.mjs';

// Usage: apply.mjs <planFile>
const planFile = process.argv[2] || path.join(process.cwd(), 'add-testids.plan.json');
const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
const entries = Array.isArray(plan) ? plan : plan.entries;

if (!Array.isArray(entries)) {
  console.error('apply: plan must be an array of {file, startOffset, testid} or {entries:[...]}');
  process.exit(1);
}

const summary = applyPlan(entries);
const total = summary.reduce((n, r) => n + r.added, 0);
console.log(`add-testids: inserted ${total} testids across ${summary.length} files`);
for (const r of summary) console.log(`  +${r.added}  ${r.file}`);
