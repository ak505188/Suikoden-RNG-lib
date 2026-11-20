import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { ORACLES } from '../helpers/oracleManifest.js';
import { startOracle, PARTY_TAGS } from '../helpers/oracleStart.js';
import { defend } from '../helpers/heapScenarios.js';

/**
 * The draw index (the parity of the frame counter that picks which of the two packet blocks a frame draws into, README 7d.1j) at the start of every round of every oracle against the one
 * the recording holds (the rounds files' `F1 idx`, tables/drawIndices.json: the heap's `index` has its parity). The simulator carries it from round to round as the round's frames: the battle's ticks plus
 * a per-move offset; a move without a recorded offset, two moves of different parity, a lag frame the model cannot know or a first round that is longer than the ticks leave it unknown or
 * wrong, and the oracles' words mostly do not read it: this test is where it is checked. The rounds that are still unknown or wrong are the baseline (tables/drawIndexBaseline.json): a
 * new one fails, and so does a fixed one that is still listed (regenerate with `UPDATE_DRAW_INDEX_BASELINE=1 node --test test/heap/drawIndex.test.js` and commit the shorter file).
 */
const BASELINE = new URL('../fixtures/heap/tables/drawIndexBaseline.json', import.meta.url);
/** The draw index at the first frame of every recorded round, by `oracle|party|seed` (scripts/exportDrawIndices.js) @type {Record<string, number[]>} */
const indices = JSON.parse(
  fs.readFileSync(new URL('../fixtures/heap/tables/drawIndices.json', import.meta.url), 'utf8'),
);
/** @type {Record<string, 'wrong' | 'unknown'>} */
const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : {};

/** @type {Record<string, 'wrong' | 'unknown'>} */
const found = {};
let checked = 0;
for (const oracle of ORACLES) {
  const tag = PARTY_TAGS[oracle.party ?? 'L'][oracle.fast ? 'fast' : 'slow'];
  for (const seed of oracle.seeds ?? ['9e3779b1', '3c6ef362', 'daa66d13']) {
    const { heap, battle, rng, load, round } = startOracle(oracle, seed);
    const recorded = indices[`${oracle.name}|${tag}|${seed}`];
    /** @param {number} r the recorded index of round r's first frame (the heap's `index` has its parity); undefined when the run has none */
    const expected = (r) => (recorded?.[r - 1] === undefined ? undefined : recorded[r - 1] % 2);
    const key = (/** @type {number} */ r) => `${oracle.name}|${tag}|${seed}|r${r}`;
    const note = (/** @type {number} */ r) => {
      const want = expected(r);
      if (want === undefined) return;
      checked++;
      const index = heap.index;
      if (index === undefined || Number.isNaN(index)) found[key(r)] = 'unknown';
      else if ((index & 1) !== want) found[key(r)] = 'wrong';
    };
    note(1);
    for (let r = 1; r < (oracle.rounds ?? 3); r++) {
      round.n = r;
      for (const c of battle.party.combatants.slice(0, 6)) if (c.HP > 0) c.HP = c.stats.HP - 1;
      rng.raw = (parseInt(seed, 16) + r) >>> 0;
      battle.playTurn(Array(6).fill(defend));
      note(r + 1);
    }
  }
}

if (process.env.UPDATE_DRAW_INDEX_BASELINE) {
  fs.writeFileSync(BASELINE, JSON.stringify(found, null, 2) + '\n');
}

describe('the draw index at the start of every oracle round', () => {
  it('checks the recorded rounds', () => {
    assert.ok(checked > 800, `${checked} rounds checked`);
  });
  it('is known and right in every round that is not in the baseline', () => {
    const fresh = Object.entries(found).filter(([k]) => !(k in baseline));
    assert.deepStrictEqual(fresh, []);
  });
  it('is still unknown or wrong in every round the baseline lists (a fixed round leaves the baseline)', () => {
    const fixed = Object.keys(baseline).filter((k) => !(k in found));
    assert.deepStrictEqual(fixed, []);
  });
});
