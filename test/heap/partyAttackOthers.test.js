import { describe, it } from 'node:test';
import assert from 'node:assert';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import { slowHeap } from '../helpers/heapFixtures.js';

// ASK 98 (Kobold, Banshee, Wyvern, Clay Doll; Viktor's Attack, one round each): a monster other than Neclord that the Attack misses has no VFX heap events at the attack (Banshee,
// Wyvern); Kobold's counter builds the hit's spark (52 / 80 / 80) on the attacker 2 ticks after the counter's roll, freed 21 ticks later.
const newHeap = () => {
  const heap = slowHeap({ index: 0 });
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

describe("a monster's death after a party Attack (ASK 98 / 103: the same block on every species)", () => {
  for (const [
    enemyKey,
    character,
    alloc,
  ] of /** @type {[string, string | undefined, number][]} */ ([
    ['KOBOLD_SWORD', 'VIKTOR', 83],
    ['BANSHEE', 'VIKTOR', 83],
    ['HAWK_MAN', 'FLIK', 83],
    ['KOBOLD_SWORD', 'CLEO', 75],
  ]))
    it(`${enemyKey} killed by ${character}: one 4-byte block, ${alloc - 46} ticks after the damage, freed 92 ticks later`, () => {
      const heap = slowHeap({ index: 0 });
      const before = blocks(heap);
      assert.strictEqual(heap.enemyDeath({ enemyKey, character, tick: 46 }), true);
      const move = heap.pendingMoves[0];
      assert.strictEqual(move.start, alloc);
      assert.deepStrictEqual(move.events, [4, -1]);
      assert.deepStrictEqual(move.groups, [
        [0, 1],
        [92, 1],
      ]);
      heap.flushEnemyMoves(1000);
      assert.strictEqual(blocks(heap), before);
    });
});

describe("a party hit on a monster other than Neclord is placed in time (ASK 98: the damage tick's offsets)", () => {
  it("Viktor's hit on a Banshee: the spark's three blocks 2 ticks after the damage, freed 19 ticks later, and no footprint at the dispatch", () => {
    const heap = newHeap();
    assert.strictEqual(
      heap.partyAction({ member: 1, type: 'Attack', tick: 0, targetSlot: 7, enemyKey: 'BANSHEE' }),
      false,
    );
    assert.strictEqual(heap.pendingAttacks.length, 0);
    assert.strictEqual(heap.engineAttacks.size, 0);
    assert.strictEqual(
      heap.partyHit({ member: 1, enemyKey: 'BANSHEE', character: 'VIKTOR', start: 0, tick: 46 }),
      true,
    );
    const move = heap.pendingMoves[0];
    assert.strictEqual(move.start, 48);
    assert.deepStrictEqual(move.events, [52, 80, 80, -2, -3, -1]);
    assert.deepStrictEqual(move.groups, [
      [0, 3],
      [19, 3],
    ]);
    assert.strictEqual(move.words, undefined);
  });

  it("Cleo's hit on a Kobold: the weapon group 25 ticks after the start, the spark's life 18, no words", () => {
    const heap = newHeap();
    heap.partyHit({
      member: 5,
      enemyKey: 'KOBOLD_SWORD',
      character: 'CLEO',
      rosterId: 1,
      start: 0,
      tick: 40,
    });
    const move = heap.pendingMoves[0];
    assert.strictEqual(move.start, 25);
    assert.strictEqual(move.words, undefined);
    assert.deepStrictEqual(move.groups.at(-1), [42 - 25 + 18, 3]);
  });

  it("Cleo's miss on a Banshee: the weapon group at 25, freed 47 ticks later, nothing else", () => {
    const heap = newHeap();
    assert.strictEqual(
      heap.partyMiss({ member: 5, enemyKey: 'BANSHEE', character: 'CLEO', start: 0, tick: 37 }),
      true,
    );
    assert.strictEqual(heap.pendingMoves.length, 1);
    assert.strictEqual(heap.pendingMoves[0].start, 25);
    assert.deepStrictEqual(heap.pendingMoves[0].groups, [
      [0, 6],
      [47, 6],
    ]);
    assert.strictEqual(
      heap.partyMiss({ member: 1, enemyKey: 'BANSHEE', character: 'VIKTOR', start: 0, tick: 37 }),
      false,
    );
  });

  it("Crystal Core's blows keep the engine / footprint path", () => {
    const heap = newHeap();
    assert.strictEqual(
      heap.partyHit({
        member: 1,
        enemyKey: 'CRYSTAL_CORE',
        character: 'VIKTOR',
        start: 0,
        tick: 46,
      }),
      false,
    );
    assert.strictEqual(heap.pendingMoves.length, 0);
  });
});
