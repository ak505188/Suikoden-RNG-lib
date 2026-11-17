import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import { loadHeapDump } from '../helpers/heapAfterMoves.js';
import { play } from '../helpers/heapScenarios.js';

// clone() copies the heap's fields by hand: a field the constructor or a round sets and the clone misses silently takes another value in a cloned battle (stalePool 'wipe' became 'arena').
const newHeap = (/** @type {{ stalePool?: 'arena' | 'wipe' }} */ extra = {}) =>
  new VfxHeap(loadHeapDump('crystal_core_L-fire-slow_r1_prompt'), {
    route: 'Free Will',
    party: 'L-fire-slow',
    index: 0,
    ...extra,
  });

describe('VfxHeap.clone', () => {
  it('keeps the stale pool option', () => {
    assert.equal(newHeap({ stalePool: 'wipe' }).clone().stalePool, 'wipe');
  });

  it('copies every field of a heap that has played a round start and a party hit, equal to the original', () => {
    const heap = newHeap();
    heap.roundStart();
    heap.setFormation([{ key: 'BANSHEE', position: 2 }]);
    heap.partyHit({ member: 1, enemyKey: 'BANSHEE', character: 'VIKTOR', start: 0, tick: 46 });
    const copy = heap.clone();
    for (const key of Object.keys(heap)) {
      assert.ok(key in copy, `${key} is cloned`);
      if (key !== 'state' && key !== '_preEnemyState')
        assert.deepStrictEqual(copy[key], heap[key], key);
    }
    // (and the copy's own collections are its own: a change to the clone leaves the original)
    copy.pendingMoves.length = 0;
    assert.equal(heap.pendingMoves.length, 1);
  });

  it('copies every field of a heap that played whole rounds with a cast (Black Shadow after a Luc kill)', () => {
    const { heap } = play('luc1', 'c8dff797', { spell: 'BlackShadow' });
    const copy = heap.clone();
    for (const key of Object.keys(heap)) {
      assert.ok(key in copy, `${key} is cloned`);
      if (key !== 'state' && key !== '_preEnemyState')
        assert.deepStrictEqual(copy[key], heap[key], key);
    }
  });
});
