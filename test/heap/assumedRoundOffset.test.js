import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slowHeap } from '../helpers/heapFixtures.js';
import RNG from '../../lib/rng.js';

// A monster without a recorded round offset (RoundOffsets.js: a monster outside its tables, as no oracle covers one): when all it did was its basic Attack the draw index follows the round with the common offset (23, the value of nearly every monster recorded) instead of being lost for the rest of the battle, and the casts after it are counted (`assumedCasts`).
const attackRound = (/** @type {string} */ key, ticks = 181) => {
  const heap = slowHeap({ index: 0 });
  heap.roundStart();
  heap.enemyMove(key, 'Attack', { dispatchTick: 10, landed: true });
  heap.roundEnd({ ticks });
  return heap;
};

describe('the draw index after a basic Attack of a monster without a recorded round offset', () => {
  it('follows the round with offset 23 and is flagged assumed', () => {
    const heap = attackRound('EMPIRE_CAPTAIN');
    // (idx0 0, 181 ticks + 23 = 204: even)
    assert.equal(heap.index, 0);
    assert.equal(heap.indexAssumed, true);
    assert.equal(attackRound('EMPIRE_CAPTAIN', 182).index, 1);
  });

  it('a recorded monster is not assumed, and its offset is its own (Devil Armor 24)', () => {
    const heap = attackRound('DEVIL_ARMOR');
    assert.equal(heap.indexAssumed, false);
    assert.equal(heap.index, 1);
  });

  it('a Special of such a monster leaves the index unknown, and a cast after the assumed round is counted', () => {
    const heap = slowHeap({ index: 0 });
    heap.roundStart();
    heap.enemyMove('EMPIRE_CAPTAIN', 'Special', { dispatchTick: 10 });
    heap.roundEnd({ ticks: 181 });
    assert.equal(heap.index, undefined);
    const assumed = attackRound('EMPIRE_CAPTAIN');
    assumed.roundStart();
    assumed.castSpell('Explosion', new RNG(1));
    assert.equal(assumed.assumedCasts, 1);
  });

  it('is kept by clone()', () => {
    assert.equal(attackRound('EMPIRE_CAPTAIN').clone().indexAssumed, true);
  });
});
