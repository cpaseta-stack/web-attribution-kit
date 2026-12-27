#!/usr/bin/env node
/**
 * Minimal test runner for web-attribution-kit.
 * Run: node tests/run-tests.js
 */
import { run } from 'node:test';
import { spec } from 'node:test/reporters';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testsDir = path.join(__dirname);
const files = readdirSync(testsDir)
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => path.join(testsDir, f));
if (files.length === 0) {
  console.log('No test files found.');
  process.exit(0);
}

const stream = run({ files });
stream.compose(spec).pipe(process.stdout);
await new Promise((resolve, reject) => {
  stream.on('end', resolve);
  stream.on('error', reject);
});
process.exit(stream.result?.failureCount > 0 ? 1 : 0);
