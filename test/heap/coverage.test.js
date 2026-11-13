import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { rows } from '../../scripts/heapCoverage.js';

/**
 * The coverage ratchet (lib/Game/Heap/COVERAGE_PLAN.md): an enemy's level (3 verified by an oracle, 2 events + words, 1 events, 0 nothing) never drops below the baseline's. When coverage grows,
 * regenerate the baseline with `node scripts/updateCoverageBaseline.js`.
 */
const baseline = /** @type {Record<string, number>} */ (
  JSON.parse(
    fs.readFileSync(
      new URL('../fixtures/heap/tables/coverage_baseline.json', import.meta.url),
      'utf8',
    ),
  )
);

describe('the vfxHeap coverage never drops', () => {
  it('every enemy keeps its level', () => {
    for (const r of rows)
      assert.ok(r.level >= (baseline[r.key] ?? 0), `${r.key}: ${r.level} < ${baseline[r.key]}`);
  });
  it('the baseline lists every enemy', () => {
    for (const r of rows) assert.ok(r.key in baseline, `${r.key} is not in the baseline`);
  });
});
