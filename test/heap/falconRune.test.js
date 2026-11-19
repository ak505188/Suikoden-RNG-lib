import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { COMMAND_RUNE_EVENTS } from '../../lib/Game/Heap/CommandRuneEvents.js';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { CASTS, SEED, playUniteAnywhere, uniteAnywhereArena } from '../helpers/uniteAnywhere.js';

// ASK 130 part 5: Valeria's Falcon Rune (id 10, slot 0: it lands no status, no icon) on two Kobolds and on the Banshee (the enemies' HP at 30000), party UX-09-slow, in round 1; the casts follow in round 2, or in
// round 3 after a Defend round. The cast has its recorded events (all freed, 30 allocations from S + 65): the round has the recorded length (the Kobolds' own offset 1, the Banshee's 0), both prompts' arenas are the
// recording's, nothing is flagged and the casts have no known word wrong and the recorded RNG counts (the Banshee's casts read some of the unknown words the cast's blocks left).
const RECORDED = { kobold2: { 1: 419, 2: 207 }, banshee: { 1: 578, 2: 379 } };
const OFFSET = { kobold2: 1, banshee: 0 };

describe("Valeria's Falcon Rune", () => {
  it('has a recorded list that frees every block it allocates', () => {
    const { events } = COMMAND_RUNE_EVENTS[10];
    const live = new Set();
    let n = 0;
    for (const e of events) {
      if (e > 0) live.add(++n);
      else assert.ok(live.delete(-e));
    }
    assert.equal(live.size, 0);
    assert.equal(n, 30);
  });

  for (const scene of /** @type {const} */ (['kobold2', 'banshee']))
    describe(`on ${scene}`, () => {
      const base = {
        scene,
        tag: 'FalconValeria',
        partyTag: 'UX-09-slow',
        command: { key: 'VALERIA', runeId: 10, slot: 0 },
      };
      it('has the recorded round lengths and both prompts as recorded, nothing flagged', () => {
        for (const round of /** @type {const} */ ([1, 2])) {
          const { heap, battle } = playUniteAnywhere({ ...base, uniteRound: 1 }, { rounds: round });
          assert.equal(
            battle.turn.tick + 22 - RECORDED[scene][round],
            OFFSET[scene],
            `round ${round}`,
          );
          const { report } = uniteAnywhereArena({ ...base, uniteRound: 1 }, heap, round + 1);
          assert.equal(report.layoutDiffers, 0, `round ${round}`);
          assert.equal(report.byKind.free.wrong, 0);
          assert.equal(report.byKind.menu.wrong, 0);
          assert.equal(heap.tainted.size, 0);
        }
      });
      for (const castRound of [2, 3]) {
        const live = liveWords(
          /** @type {any} */ (`${scene}-FalconValeria`),
          'after_move',
          `_UX-09-slow_cast_r${castRound}`,
        );
        for (const spell of Object.keys(CASTS.UX))
          it(`${spell} in round ${castRound}: no known word wrong, the recording's RNG count when nothing is unknown`, () => {
            const { pred, calls } = playUniteAnywhere(
              { ...base, uniteRound: castRound - 1 },
              { spell },
            );
            const want = liveList(live[spell][SEED]);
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
            if (flags.every((/** @type {boolean} */ f) => !f))
              assert.equal(calls, live[spell][SEED].calls);
          });
      }
    });
});
