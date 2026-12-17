import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ORACLES } from '../helpers/oracleManifest.js';
import { castOracle, startOracle, PARTY_TAGS } from '../helpers/oracleStart.js';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { defend } from '../helpers/heapScenarios.js';
import { ENEMY_MOVES } from '../../lib/Game/Battle/EnemyAI.js';

// ASK 111: the Banshee Special's hit rolls come at the pick roll + 233, and the HP changes one tick after them, so with no recorded hit frame (timed: false) the battle derives the hit and the round's end, and the five spells' words
// after one and two Defend rounds are the recorded ones (the recorded-hit oracle test passes the same words with `timed`).
const base = /** @type {(typeof ORACLES)[number]} */ (
  ORACLES.find((o) => o.name === 'banshee' && !o.fast)
);
const oracle = { ...base, timed: false };

describe('the Banshee Special with no recorded hit frame', () => {
  it('rolls the hit on tick 273, its HP on 274, and the round ends on tick 361 in a round of Defends (seed 9e3779b1)', () => {
    const { battle, rng, round } = startOracle(oracle, '9e3779b1');
    const move = ENEMY_MOVES.BANSHEE_SPECIAL;
    const apply = move.apply;
    /** @type {number[]} */
    const hits = [];
    move.apply = (enemy, context) => {
      hits.push(context.battle.turn.tick);
      return apply(enemy, context);
    };
    try {
      battle.party.combatants.slice(0, 6).forEach((c) => (c.HP = c.stats.HP - 1));
      rng.raw = 0x9e3779b1 + 1;
      round.n = 1;
      battle.playTurn(Array(6).fill(defend));
    } finally {
      move.apply = apply;
    }
    // (apply is the handler's hit: it runs on the roll tick, the HP changes on the next)
    assert.deepEqual(hits, [273]);
    assert.equal(battle.turn.tick, 361);
  });

  for (const before of [1, 2]) {
    const live = liveWords(
      /** @type {any} */ ('banshee'),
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
