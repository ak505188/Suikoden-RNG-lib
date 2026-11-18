import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { diffArena } from '../../lib/Game/Heap/ArenaDiff.js';
import { COMMAND_RUNE_EVENTS } from '../../lib/Game/Heap/CommandRuneEvents.js';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { castAfterRound } from '../helpers/uniteOracle.js';

// ASK 125 item 7: Pahn's Boar Rune (the "Command Rune", id 8) on two Kobolds (HP 30000), party U-00-slow, seed 9e3779b1. Its cast frees everything it allocates and lands Unbalanced on Pahn, whose
// icon (52, 40, 40) is built on the roll's tick (S + 344) and freed at the round-end pass of the next round (the Unites' icons). Round 1 the Boar, the casts in round 2; or round 2 all Defend (the
// icon's free) and the casts in round 3.
const FIXTURES = new URL('../fixtures/heap/', import.meta.url);
const SEED = '9e3779b1';
const SPELLS = ['FlamingArrow', 'Explosion', 'Thor', 'BlackShadow', 'Hell'];
/** The simulator's round-complete tick over the recording's frames on two Kobolds (its own offset, as the controls') */
const OFFSET = 2;

describe("Pahn's Boar Rune", () => {
  it('has a recorded list that frees every block it allocates', () => {
    const { events } = COMMAND_RUNE_EVENTS[8];
    const live = new Set();
    let n = 0;
    for (const e of events) {
      if (e > 0) live.add(++n);
      else assert.ok(live.delete(-e), 'a free of a block that is not live');
    }
    assert.equal(live.size, 0);
    assert.equal(n, 76);
  });

  for (const round of [2, 3]) {
    describe(`the casts in round ${round}`, () => {
      const live = liveWords(
        /** @type {any} */ ('kobold2-BoarPahn'),
        'after_move',
        `_U-00-slow_cast_r${round}`,
      );
      it('leaves the next prompt in the recorded layout, with nothing flagged', () => {
        castAfterRound(
          'U-00-slow',
          SEED,
          'FlamingArrow',
          'boar',
          'kobold2',
          (r, heap, battle) => {
            if (r !== round - 1) return;
            const stem = `oracle_ask125_boar/kobold2-BoarPahn_U-00-slow_${SEED}_r${round}_prompt`;
            const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8'));
            const report = diffArena(heap, {
              arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
              sidecar,
            });
            assert.equal(report.layoutDiffers, 0);
            assert.equal(report.byKind.free.wrong, 0);
            assert.equal(report.byKind.menu.wrong, 0);
            assert.equal(heap.tainted.size, 0);
            if (round === 3)
              assert.equal(battle.turn.tick + 23 - sidecar.actionRoundTiming.ticks, OFFSET);
          },
          round,
        );
      });
      for (const spell of SPELLS)
        it(`${spell}: no known word wrong, the recording's RNG count`, () => {
          const { pred, calls } = castAfterRound(
            'U-00-slow',
            SEED,
            spell,
            'boar',
            'kobold2',
            undefined,
            round,
          );
          const want = live[spell][SEED];
          const words = pred.staleResidual
            ? [...pred.staleResidual, ...pred.staleScale]
            : pred.residual;
          const flags = pred.staleResidual
            ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
            : pred.unknown;
          const lw = liveList(want);
          assert.equal(
            words.filter(
              (/** @type {number} */ w, /** @type {number} */ i) => !flags[i] && w !== lw[i],
            ).length,
            0,
          );
          // (Explosion's words are unknown after any round with a party action the lib does not model word by word: its count is a guess only there)
          if (flags.every((/** @type {boolean} */ f) => !f)) assert.equal(calls, want.calls);
        });
    });
  }
});
