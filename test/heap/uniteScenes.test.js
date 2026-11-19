import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import {
  isDefendVariant,
  playUniteScene,
  sceneParty,
  uniteSceneArena,
  UNITE_SCENES,
  SCENE_CASTS,
} from '../helpers/uniteScene.js';

// ASK 121: the Unites that leave nothing allocated, and the ones that leave Unbalanced icons (built when the status lands, freed by the round-end pass of the next round), on two Kobolds (bow), seed 9e3779b1:
// the next prompt's layout is the recording's (no free or menu block differs, no word of free memory wrong), the heap flags nothing, and the five casts after it have no known word wrong and the recording's RNG
// counts. Tags ending in x: round 2 all Defend, the arena and the casts of round 3 (the icons are freed at that round's end, 40 / 40 / 52 after the menu's rebuild).
const SEED = '9e3779b1';

// (the Fight menu's object overlaps the Unite's freed blocks in the Dragon Knight's scene (Milia first), where the model claims words the Unite's sprite data overwrote; the casts are not affected. The
// Martial Arts had 745 such words in every party until it had a timed list (ASK 136): its effect sets, 52 / 80 / 80 packet blocks rewritten every frame whose last words stay when they are freed, now lie
// where the game has them, and the words under them are unknown)
/** @type {Record<string, number>} */
const MENU_WRONG = { U12DragonKnightMiliaFirst: 48 };

for (const [plain, withIcons, recorded, off] of UNITE_SCENES) {
  for (const tag of /** @type {string[]} */ (withIcons ? [plain, `${plain}x`] : [plain])) {
    describe(`${tag} (${sceneParty(tag)}), two Kobolds`, () => {
      if (!isDefendVariant(tag))
        it(`round 1 is ${recorded} frames${off ? ` (${-off} ticks short)` : ''}`, () => {
          // (the round's last tick + 22 is the round complete frame, plus 1 in the recordings' numbering)
          const { battle } = playUniteScene(tag, SEED, { rounds: 1 });
          assert.equal(battle.turn.tick + 22 - 1 - recorded, off);
        });
      it("the next prompt has the recording's layout and no wrong word in free memory", () => {
        const report = uniteSceneArena(tag, SEED);
        assert.equal(report.layoutDiffers, 0);
        assert.equal(report.byKind.free.wrong, 0);
        assert.equal(report.byKind.menu.wrong, MENU_WRONG[plain] ?? 0);
      });
      const live = liveWords(
        /** @type {any} */ (`kobold2-${tag}`),
        'after_move',
        `_${sceneParty(tag)}_cast_r${isDefendVariant(tag) ? 3 : 2}`,
      );
      // (ASK 125's fast and mixed x runs have the round-3 prompt only: their cast files are empty)
      for (const spell of Object.keys(live).length > 0 ? Object.keys(SCENE_CASTS) : []) {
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
