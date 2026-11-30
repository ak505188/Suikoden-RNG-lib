import { describe, it } from 'node:test';
import assert from 'node:assert';
import { ORACLES } from '../helpers/oracleManifest.js';
import { castOracle } from '../helpers/oracleStart.js';

// The last casts that read a word the model did not know (scripts/castCoverage.js counted 7, then 5, then 1 of 7559): each is certain now.
// A rule that makes one of them read an unknown word again fails here, in seconds, not in the 10-minute census.
/** @type {{ name: string, fast: boolean, spell: string, seeds: string[], before: number[], why: string }[]} */
const CASES = [
  {
    name: 'banshee',
    fast: false,
    spell: 'Explosion',
    seeds: ['9e3779b1', 'daa66d13'],
    before: [1, 2, 3],
    why: 'menu words of the previous prompts: structs, blank text cells, packet words (ASK 209, 210, 212)',
  },
  {
    name: 'mosquito',
    fast: true,
    spell: 'Thor',
    seeds: ['daa66d13'],
    before: [1],
    why: "the round's first hit spark's +0x24 words are derived (ASK 211; that the Red Soldier Ant's missed Attack overlays them in other seeds is guarded by the oracle word tests)",
  },
];

describe('casts that once read an unknown word', () => {
  for (const c of CASES) {
    const oracle = ORACLES.find((o) => o.name === c.name && !!o.fast === c.fast);
    for (const seed of c.seeds)
      for (const before of c.before)
        it(`${c.name}${c.fast ? ' (fast)' : ''} ${c.spell} seed ${seed} after ${before} round(s): ${c.why}`, () => {
          assert.ok(oracle, `${c.name} has no oracle`);
          const s = castOracle(oracle, seed, before, c.spell);
          assert.deepStrictEqual(
            (s.pred?.unknownAddresses ?? []).map((/** @type {number} */ a) => a.toString(16)),
            [],
          );
          assert.strictEqual(s.uncertain, 0);
        });
  }
});
