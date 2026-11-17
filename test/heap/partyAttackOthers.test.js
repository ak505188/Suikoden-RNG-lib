import { describe, it } from 'node:test';
import assert from 'node:assert';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import { loadHeapDump } from '../helpers/heapAfterMoves.js';

// ASK 98 (Kobold, Banshee, Wyvern, Clay Doll; Viktor's Attack, one round each): a monster other than Neclord that the Attack misses has no VFX heap events at the attack (Banshee,
// Wyvern); Kobold's counter builds the hit's spark (52 / 80 / 80) on the attacker 2 ticks after the counter's roll, freed 21 ticks later.
const newHeap = () => {
  const heap = new VfxHeap(loadHeapDump('crystal_core_L-fire-slow_r1_prompt'), {
    route: 'Free Will',
    party: 'L-fire-slow',
    index: 0,
  });
  heap.roundStart();
  return heap;
};
const blocks = (/** @type {VfxHeap} */ heap) =>
  JSON.stringify(heap.state.heap.freeList().sort((a, b) => a[0] - b[0]));

describe('a party Attack that a monster other than Neclord dodges or counters (ASK 98)', () => {
  for (const enemyKey of ['BANSHEE', 'WYVERN']) {
    it(`${enemyKey}'s dodge: no heap events and no queued Attack`, () => {
      const heap = newHeap();
      const before = blocks(heap);
      const unknown = heap.state.unknown.size;
      heap.partyAction({
        member: 1,
        type: 'Attack',
        tick: 0,
        targetSlot: 7,
        enemyKey,
        outcome: 'Missed',
      });
      assert.strictEqual(heap.pendingAttacks.length, 0);
      assert.strictEqual(heap.engineAttacks.size, 0);
      assert.strictEqual(heap.state.unknown.size, unknown);
      assert.strictEqual(blocks(heap), before);
    });
  }

  it("Kobold's counter: the spark's three blocks come and go, 2 and 23 ticks after the roll", () => {
    const heap = newHeap();
    const before = blocks(heap);
    const unknown = heap.state.unknown.size;
    heap.partyCountered({ member: 1, enemyKey: 'KOBOLD', tick: 91 });
    const move = heap.pendingMoves[0];
    assert.strictEqual(move.start, 93);
    assert.deepStrictEqual(move.events, [52, 80, 80, -2, -3, -1]);
    assert.deepStrictEqual(move.groups, [
      [0, 3],
      [21, 3],
    ]);
    heap.flushEnemyMoves(1000);
    assert.strictEqual(blocks(heap), before);
    assert.ok(heap.state.unknown.size - unknown >= 13 + 20 + 20);
  });
});

describe("a monster's death after a party Attack (ASK 98 batch 2, Kobold)", () => {
  it('builds one 4-byte block 37 ticks after the damage and frees it 92 ticks later', () => {
    const heap = newHeap();
    const before = blocks(heap);
    assert.strictEqual(heap.enemyDeath({ enemyKey: 'KOBOLD_SWORD', tick: 46 }), true);
    const move = heap.pendingMoves[0];
    assert.strictEqual(move.start, 83);
    assert.deepStrictEqual(move.events, [4, -1]);
    assert.deepStrictEqual(move.groups, [
      [0, 1],
      [92, 1],
    ]);
    heap.flushEnemyMoves(1000);
    assert.strictEqual(blocks(heap), before);
  });

  it('leaves a species without a recorded death alone', () => {
    const heap = newHeap();
    assert.strictEqual(heap.enemyDeath({ enemyKey: 'BANSHEE', tick: 46 }), false);
    assert.strictEqual(heap.pendingMoves.length, 0);
  });
});
