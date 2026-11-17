import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slowHeap } from '../helpers/heapFixtures.js';
import RNG from '../../lib/rng.js';

// A monster without a recorded round offset (ROUND_TICK_OFFSET): when all it did was its basic Attack the draw index follows the round with the common offset (23, the value of 41 of the 46
// monsters recorded) instead of being lost for the rest of the battle, and the casts after it are counted (`assumedCasts`).
const attackRound = (/** @type {string} */ key, ticks = 181) => {
  const heap = slowHeap({ index: 0 });
  heap.roundStart();
  heap.enemyMove(key, 'Attack', { dispatchTick: 10, landed: true });
  heap.roundEnd({ ticks });
  return heap;
};

describe('the draw index after a basic Attack of a monster without a recorded round offset', () => {
  it('follows the round with offset 23 and is flagged assumed', () => {
    const heap = attackRound('ORC');
    // (idx0 0, 181 ticks + 23 = 204: even)
    assert.equal(heap.index, 0);
    assert.equal(heap.indexAssumed, true);
    assert.equal(attackRound('ORC', 182).index, 1);
  });

  it('a recorded monster is not assumed, and its offset is its own (Banshee 24)', () => {
    const heap = attackRound('BANSHEE');
    assert.equal(heap.indexAssumed, false);
    assert.equal(heap.index, 1);
  });

  it('a Special of such a monster leaves the index unknown, and a cast after the assumed round is counted', () => {
    const heap = slowHeap({ index: 0 });
    heap.roundStart();
    heap.enemyMove('ORC', 'Special', { dispatchTick: 10 });
    heap.roundEnd({ ticks: 181 });
    assert.equal(heap.index, undefined);
    const assumed = attackRound('ORC');
    assumed.roundStart();
    assumed.castSpell('Explosion', new RNG(1));
    assert.equal(assumed.assumedCasts, 1);
  });

  it('is kept by clone()', () => {
    assert.equal(attackRound('ORC').clone().indexAssumed, true);
  });
});
