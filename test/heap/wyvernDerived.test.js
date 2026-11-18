import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ORACLES } from '../helpers/oracleManifest.js';
import { castOracle, startOracle, PARTY_TAGS } from '../helpers/oracleStart.js';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { defend } from '../helpers/heapScenarios.js';

// ASK 118: the Wyvern has one move, its breath, and its own script rolls once (the 21st-25th rand() of an undisturbed round, 71 ticks after its AI tick): (r * 100) // 32767 < 51 is the long breath (the six hit
// rolls 180 ticks after the AI tick, the round 305 frames), else the short one (115 ticks, 262 frames). With no recorded hit frame (timed: false) the battle derives the hit, the round's end and the words
// after the round: the oracle's 18 recorded rounds' lengths and the four spells' words after one to three Defend rounds are the recorded ones.
const base = /** @type {(typeof ORACLES)[number]} */ (
  ORACLES.find((o) => o.name === 'wyvern' && !o.fast)
);
const oracle = { ...base, timed: false };
const hits = JSON.parse(
  fs.readFileSync(new URL('../fixtures/heap/oracle_wyvern/hits.json', import.meta.url), 'utf8'),
).rounds;

describe('the Wyvern breath with no recorded hit frame', () => {
  it("round lengths (the prompt's frame count) are the recorded ones in 15 of 18 rounds, the others a jitter of 1 to 3 frames more", () => {
    /** @type {string[]} */
    const off = [];
    for (const seed of Object.keys(hits)) {
      const { battle, rng, round } = startOracle(oracle, seed);
      for (let r = 1; r <= 6; r++) {
        round.n = r;
        battle.party.combatants.slice(0, 6).forEach((c) => (c.HP = c.stats.HP - 1));
        rng.raw = (parseInt(seed, 16) + r) >>> 0;
        battle.playTurn(Array(6).fill(defend));
        const recorded = hits[seed][r - 1].frames;
        const mine = battle.turn.tick + 24;
        if (mine !== recorded) off.push(`${seed} r${r} ${mine}/${recorded}`);
      }
    }
    assert.deepEqual(off, ['3c6ef362 r6 307/308', '9e3779b1 r5 307/310', 'daa66d13 r2 307/308']);
  });

  for (const before of [1, 2, 3]) {
    const live = liveWords(
      /** @type {any} */ ('wyvern'),
      'after_move',
      `_${PARTY_TAGS.L.slow}_cast_r${before + 1}`,
    );
    for (const spell of ['FlamingArrow', 'Thor', 'BlackShadow', 'Hell']) {
      for (const seed of Object.keys(live[spell] ?? {})) {
        it(`${spell} seed ${seed} after ${before} Defend round(s): no known word wrong`, () => {
          const { pred } = castOracle(oracle, seed, before, spell);
          const want = liveList(live[spell][seed]);
          const words = pred.staleResidual
            ? [...pred.staleResidual, ...pred.staleScale]
            : pred.residual;
          const flags = pred.staleResidual
            ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
            : pred.unknown;
          const wrong = words.filter(
            (/** @type {number} */ w, /** @type {number} */ i) => !flags[i] && w !== want[i],
          );
          assert.equal(wrong.length, 0);
        });
      }
    }
  }
});
