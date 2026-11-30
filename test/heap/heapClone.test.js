import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slowHeap } from '../helpers/heapFixtures.js';
import { play } from '../helpers/heapScenarios.js';
import { CLONE_FIELDS } from '../../lib/Game/Heap/VfxHeap.js';

// clone() copies the heap's fields by hand: a field the constructor or a round sets and the clone misses silently takes another value in a cloned battle (stalePool 'wipe' became 'arena').
const newHeap = (/** @type {{ stalePool?: 'arena' | 'wipe' }} */ extra = {}) =>
  slowHeap({ index: 0, ...extra });

describe('VfxHeap.clone', () => {
  // (the fields `clone()` copies itself: the party's pending Attacks, the status icons, `state` and the move being scheduled)
  const OWN = ['pendingAttacks', 'statusIcons', 'state', '_preEnemyState', '_enemyPtrs'];

  it('lists every field the constructor sets in one of the copy strategies, once', () => {
    const listed = Object.values(CLONE_FIELDS).flat();
    assert.equal(new Set(listed).size, listed.length, 'no field in two lists');
    for (const key of Object.keys(newHeap()))
      assert.ok(listed.includes(key) || OWN.includes(key), `${key} has a copy strategy`);
    // (the fields only a round sets: the clone taken mid-round copies them too)
    const fresh = newHeap();
    const lateFields = listed.filter((key) => !(key in fresh));
    assert.deepEqual(lateFields.sort(), ['_enemyScheduleInfo', 'roundRngCount']);
  });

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

  // (`uniteMove` points into `pendingMoves`, and the Unite's icons and death cut replace the entry: the copy's pointer follows its own list, the original's stays)
  it('copies a Unite that is running: its pointer into the moves, the icons it gained and the cut a death makes', () => {
    const heap = newHeap();
    assert.ok(heap.partyUnite({ uniteKey: 'FISHERMAN', member: 0, tick: 10, participants: 2 }));
    const copy = heap.clone();
    for (const key of Object.keys(heap)) {
      assert.ok(key in copy, `${key} is cloned`);
      if (key !== 'state' && key !== '_preEnemyState')
        assert.deepStrictEqual(copy[key], heap[key], key);
    }
    assert.ok(
      copy.pendingMoves.includes(copy.uniteMove),
      "the copy's pointer is into its own moves",
    );
    copy.uniteIcon({ member: 0, tick: 20 });
    assert.equal(copy.uniteMove.uniteIcons.landed.length, 1);
    assert.ok(copy.pendingMoves.includes(copy.uniteMove), 'and still is, after an icon');
    assert.equal(heap.uniteMove.uniteIcons.landed.length, 0, 'the original gained no icon');

    const arrows = newHeap();
    assert.ok(
      arrows.partyUnite({ uniteKey: 'WILD_ARROW_SYLVINA', member: 0, tick: 10, participants: 2 }),
    );
    const cut = arrows.clone();
    cut.uniteDeath({ at: 100 });
    assert.equal(cut.pendingMoves.at(-1)?.deathAt, 100);
    assert.equal(arrows.pendingMoves.at(-1)?.deathAt, undefined, 'the original is not cut');
  });
});

// (a flush sets `seq0` and fills `prior` on the moves it applies: a clone taken mid-round shares the pending move objects, so the flush works on copies)
describe('VfxHeap.clone shares no pending move state', () => {
  it('flushing the original leaves the clone’s pending moves (seq0, prior) as they were', () => {
    const heap = slowHeap({ index: 0 });
    heap.roundStart();
    heap.setFormation([{ key: 'BANSHEE', position: 2 }]);
    heap.partyHit({ member: 1, enemyKey: 'BANSHEE', character: 'VIKTOR', start: 0, tick: 46 });
    const copy = heap.clone();
    const before = copy.pendingMoves.map((m) => [
      m.seq0,
      m.prior ? [...m.prior] : undefined,
      m.prior?.first,
    ]);
    assert.ok(before.length > 0);
    heap.flushEnemyMoves();
    const after = copy.pendingMoves.map((m) => [
      m.seq0,
      m.prior ? [...m.prior] : undefined,
      m.prior?.first,
    ]);
    assert.deepStrictEqual(after, before);
  });
});
