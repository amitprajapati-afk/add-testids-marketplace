#!/usr/bin/env node
import { detectProfile } from '../lib/profile.mjs';

const target = process.argv[2] || process.cwd();
try {
  console.log(JSON.stringify(detectProfile(target), null, 2));
} catch (err) {
  console.error('add-testids detect error:', err.message);
  process.exit(1);
}
