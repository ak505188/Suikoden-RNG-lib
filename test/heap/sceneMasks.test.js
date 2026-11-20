import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { SCENE_MASKS, sceneMask } from '../../lib/Game/Heap/SceneMasks.js';
import { groupKey } from '../../lib/Game/Heap/RoundOffsets.js';
import { slowHeap } from '../helpers/heapFixtures.js';

// The scene window's animation-phase words (ASK 145 traces, scripts/generateSceneMasks.py) are held unknown after a round in which a monster acted.
describe('the scene masks', () => {
  it('are keyed by real enemy keys without gaps and lie inside the scene window', () => {
    for (const key of Object.keys(SCENE_MASKS)) {
      assert.equal(groupKey(key), key);
      for (const k of key.split(',')) assert.ok(k in ENEMY_KEYS, k);
      assert.equal(sceneMask(key)?.length, 640, key);
    }
  });

  it('are applied after a round in which a monster acted, and only then', () => {
    const [key] = Object.keys(SCENE_MASKS).filter((k) => !k.includes(','));
    const bits = /** @type {Uint8Array} */ (sceneMask(key));
    const from = [...bits].flatMap((b, byte) =>
      [0, 1, 2, 3, 4, 5, 6, 7].filter((bit) => b & (1 << bit)).map((bit) => byte * 8 + bit),
    )[0];
    const address = 0x80190000 + 4 * from;
    for (const acted of [false, true]) {
      const heap = slowHeap({ index: 0 });
      heap.setFormation([{ key, position: 1 }]);
      heap.state.known.set(address, 0x1234);
      heap.state.unknown.delete(address);
      heap.enemyActed = acted;
      heap.forgetSceneAnimation();
      assert.equal(heap.state.unknown.has(address), acted);
    }
  });
});
