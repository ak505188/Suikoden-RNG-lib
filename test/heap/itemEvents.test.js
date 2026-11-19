import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slowHeap } from '../helpers/heapFixtures.js';

// A party item's heap events follow the item, not its inventory slot: the recorded events are the Mega medicine's (the recorded party held it in slot 4); another item has none recorded.
const use = (/** @type {Record<string, unknown>} */ action) => {
  const heap = slowHeap({ index: 0 });
  heap.roundStart();
  const before = JSON.stringify(heap.state.heap.freeList().sort((a, b) => a[0] - b[0]));
  const applied = heap.partyAction(
    /** @type {any} */ ({ member: 0, type: 'Item', target: 1, ...action }),
  );
  return {
    heap,
    applied,
    unchanged: JSON.stringify(heap.state.heap.freeList().sort((a, b) => a[0] - b[0])) === before,
  };
};

describe("a party item's heap events", () => {
  it('the Mega medicine has the recorded events in whatever inventory slot it sits', () => {
    const recorded = use({ itemSlot: 4 });
    assert.equal(recorded.applied, true);
    const moved = use({ itemSlot: 2, itemKey: 'MEGA_MEDICINE' });
    assert.equal(moved.applied, true);
    assert.deepStrictEqual(
      moved.heap.state.heap.freeList().sort((a, b) => a[0] - b[0]),
      recorded.heap.state.heap.freeList().sort((a, b) => a[0] - b[0]),
    );
    assert.equal(moved.heap.state.unknown.size, recorded.heap.state.unknown.size);
  });

  it("another item in the recorded Mega medicine's slot has no events (not claimed)", () => {
    const other = use({ itemSlot: 4, itemKey: 'MEDICINE' });
    assert.equal(other.applied, false);
    assert.equal(
      other.heap.state.unknown.size,
      use({ itemSlot: 4, itemKey: 'MEDICINE' }).heap.state.unknown.size,
    );
  });
});

describe('ItemEvents (ASK 106)', () => {
  it("the Mega medicine's events are the recorded lists: 80-byte arrays on McDohl, 40 on the others", async () => {
    const { itemEvents } = await import('../../lib/Game/Heap/ItemEvents.js');
    const { PARTY_ACTION_EVENTS } = await import('../../lib/Game/Heap/PartyActionEvents.js');
    assert.deepStrictEqual(
      itemEvents('MEGA_MEDICINE', 'MCDOHL')?.events,
      PARTY_ACTION_EVENTS.m1I4t1,
    );
    for (const [target, tag] of /** @type {[string, string][]} */ ([
      ['VIKTOR', 'm1I4t2'],
      ['FLIK', 'm1I4t3'],
      ['LUC', 'm1I4t4'],
    ]))
      assert.deepStrictEqual(itemEvents('MEGA_MEDICINE', target)?.events, PARTY_ACTION_EVENTS[tag]);
  });

  it('the Medicine builds 4 sparkles, freed 64 ticks later; the Needle one block, freed 4 later; the unrecorded give nothing', async () => {
    const { itemEvents } = await import('../../lib/Game/Heap/ItemEvents.js');
    const medicine = itemEvents('MEDICINE', 'FLIK');
    assert.deepStrictEqual(medicine?.groups, [
      [0, 13],
      [64, 13],
    ]);
    assert.equal(medicine?.events.filter((e) => e > 0).length, 13);
    assert.deepStrictEqual(itemEvents('NEEDLE', undefined)?.events, [368, -1]);
    assert.deepStrictEqual(itemEvents('NEEDLE', undefined)?.groups, [
      [0, 1],
      [4, 1],
    ]);
    // (the Dragon seal incense needs the party: every member gets a Medicine's effect; ASK 130's table has Kasumi, 40-byte arrays)
    assert.equal(itemEvents('DRAGON_SEAL_INCENSE', 'FLIK'), undefined);
    assert.equal(itemEvents('MEDICINE', 'KASUMI')?.events[2], 40);
    assert.equal(itemEvents('MEDICINE', 'NOBODY'), undefined);
  });

  it('a Medicine used at a tick is queued at it and leaves the free blocks as they were', () => {
    const heap = slowHeap({ index: 0 });
    heap.roundStart();
    const before = JSON.stringify(heap.state.heap.freeList().sort((a, b) => a[0] - b[0]));
    const applied = heap.partyAction(
      /** @type {any} */ ({
        member: 0,
        type: 'Item',
        itemKey: 'MEDICINE',
        targetKey: 'FLIK',
        target: 2,
        tick: 100,
      }),
    );
    assert.equal(applied, true);
    assert.equal(heap.pendingMoves[0].start, 100);
    heap.flushEnemyMoves(1000);
    assert.equal(JSON.stringify(heap.state.heap.freeList().sort((a, b) => a[0] - b[0])), before);
  });
});
