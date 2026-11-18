import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import {
  playUniteScene,
  uniteSceneArena,
  UNITE_SCENES,
  SCENE_CASTS,
} from '../helpers/uniteScene.js';

// ASK 121: the Unites that leave nothing allocated, and the ones that leave Unbalanced icons (built when the status lands, freed by the round-end pass of the next round), on two Kobolds (bow), seed 9e3779b1:
// the next prompt's layout is the recording's (no free or menu block differs, no word of free memory wrong), the heap flags nothing, and the five casts after it have no known word wrong and the recording's RNG
// counts. Tags ending in x: round 2 all Defend, the arena and the casts of round 3 (the icons are freed at that round's end, 40 / 40 / 52 after the menu's rebuild).
const SEED = '9e3779b1';

for (const [plain, withIcons] of UNITE_SCENES) {
  for (const tag of /** @type {string[]} */ (withIcons ? [plain, `${plain}x`] : [plain])) {
    const idx = tag.slice(1, 3);
    describe(`${tag} (UX-${idx}-slow), two Kobolds`, () => {
      it("the next prompt has the recording's layout and no wrong word in free memory or the menu", () => {
        const report = uniteSceneArena(tag, SEED);
        assert.equal(report.layoutDiffers, 0);
        assert.equal(report.byKind.free.wrong, 0);
        // (one word of the Fight menu's object, at +0x170 / +0x220 in the 4 and 5 member parties with Unbalanced icons, is the party's size on the recording: 4 / 5, where the model states 6; not the Unite's)
        assert.ok(report.byKind.menu.wrong <= 1, `${report.byKind.menu.wrong} wrong menu words`);
      });
      const live = liveWords(
        /** @type {any} */ (`kobold2-${tag}`),
        'after_move',
        `_UX-${idx}-slow_cast_r${tag.endsWith('x') ? 3 : 2}`,
      );
      for (const spell of Object.keys(SCENE_CASTS)) {
        it(`${spell}: nothing flagged for the Unite, no known word wrong, the recording's RNG count`, () => {
          const { heap, pred, calls } = playUniteScene(tag, SEED, { spell });
          assert.equal(heap.tainted.size, 0);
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
          // (Explosion's words are under the Unite's blocks: unknown, and its RNG count follows them)
          if (flags.every((/** @type {boolean} */ f) => !f))
            assert.equal(calls, live[spell][SEED].calls);
        });
      }
    });
  }
}
