// Rewrites test/fixtures/heap/tables/coverage_baseline.json from the current coverage levels (run after coverage grew: node scripts/updateCoverageBaseline.js, then node scripts/heapCoverage.js).
import fs from 'node:fs';
import { rows } from './heapCoverage.js';

/** @type {Record<string, number>} */
const levels = {};
for (const r of rows) levels[r.key] = r.level;
fs.writeFileSync(
  new URL('../test/fixtures/heap/tables/coverage_baseline.json', import.meta.url),
  `${JSON.stringify(levels, null, 1)}\n`,
);
console.log(`${rows.length} enemies written`);
