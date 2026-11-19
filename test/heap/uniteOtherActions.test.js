import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { SCENE_CASTS } from '../helpers/uniteScene.js';
import { OTHER_KINDS, otherArena, playUniteOther } from '../helpers/uniteOtherScene.js';

// ASK 125 item 4, the heap: the Beauty Unite in the same round as McDohl's or Luc's action (UX-09-npfast: they are fast, the other action goes first; UX-09-npslow: the Unite goes first), on two Kobolds with
// 30000 HP. The Defend, Attack, Medicine (on Cleo, a Unite participant: its sparkle arrays are 80 bytes) and Healing Wind rounds leave the next prompt's layout exact and flag nothing, and the five casts
// after them have no known word wrong and the recorded RNG counts. A Flaming Arrow or an Explosion in the round leaves the layout exact and the casts with no known word wrong, but the pairs of particle spells
// are modelled only as recorded: the casts they change (Thor, Black Shadow, Hell after either) are flagged unknown, and the Explosion round's free memory has 938 words the particle systems wrote that
// the model claims otherwise (no cast reads them).
const SEED = '9e3779b1';
const EXACT = new Set(['Defend', 'Attack', 'Medicine', 'HealWind']);

for (const party of ['npfast', 'npslow'])
  for (const kind of OTHER_KINDS)
    describe(`the Beauty Unite with ${kind} (${party}), two Kobolds`, () => {
      it("the next prompt has the recording's layout", () => {
        const { heap } = playUniteOther(party, kind, { rounds: 1 });
        const report = otherArena(party, kind, heap);
        assert.equal(report.layoutDiffers, 0);
        if (EXACT.has(kind)) {
          assert.equal(report.byKind.free.wrong, 0);
          assert.equal(report.byKind.menu.wrong, 0);
          assert.equal(heap.tainted.size, 0);
        }
      });
      const live = liveWords(
        /** @type {any} */ (`kobold2-U09BeautyCleo_${party}_${kind}`),
        'after_move',
        `_UX-09-${party}_cast_r2`,
      );
      for (const spell of Object.keys(SCENE_CASTS))
        it(`${spell}: no known word wrong${EXACT.has(kind) ? ", the recording's RNG count" : ''}`, () => {
          const { pred, calls } = playUniteOther(party, kind, { spell });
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
          // (Explosion's words are unknown after a Unite round: its count is a guess there)
          if (spell !== 'Explosion' && flags.every((/** @type {boolean} */ f) => !f))
            assert.equal(calls, live[spell][SEED].calls);
        });
    });
