import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { slowHeap } from '../helpers/heapFixtures.js';

// A party action whose recorded events were applied (a spell, an item) leaves the five spells' words as the events leave them, outside Crystal Core's recorded rounds; an action with no
// events (or in a round whose moves are the recorded ones) still flags every spell it may change.
const round = (
  /** @type {(h: ReturnType<typeof slowHeap>) => void} */ act,
  /** @type {any[]} */ actions,
) => {
  const heap = slowHeap({ index: 0 });
  heap.roundStart();
  act(heap);
  heap.roundEnd({ actions });
  return heap;
};

describe('the spells flagged after a party action', () => {
  it('a spell with recorded events flags nothing; an action without events flags every spell', () => {
    const cast = round(
      (h) => h.castOtherSpell('Drops of Kindness'),
      [{ member: 0, type: 'Rune', slot: 0, target: 1 }],
    );
    assert.equal(cast.tainted.size, 0);
    const none = round(() => {}, [{ member: 0, type: 'Rune', slot: 0, target: 1 }]);
    assert.equal(none.tainted.size, 5);
  });

  it('an item with events flags nothing, an item without (the Dragon seal incense) flags every spell', () => {
    const item = (/** @type {string} */ itemKey) => ({
      member: 0,
      type: 'Item',
      itemKey,
      targetKey: 'FLIK',
      target: 2,
      tick: 50,
    });
    const medicine = round(
      (h) => h.partyAction(/** @type {any} */ (item('MEDICINE'))),
      [item('MEDICINE')],
    );
    assert.equal(medicine.tainted.size, 0);
    const incense = round(
      (h) => h.partyAction(/** @type {any} */ (item('DRAGON_SEAL_INCENSE'))),
      [item('DRAGON_SEAL_INCENSE')],
    );
    assert.equal(incense.tainted.size, 5);
  });

  it('a Unite still flags every spell (ASK 110: its casts differ from the events alone)', () => {
    const actions = [0, 1].map((member) => ({ member, type: 'Unite', uniteKey: 'TALISMAN' }));
    const unite = round(
      (h) => h.partyUnite({ uniteKey: 'TALISMAN', member: 0, tick: 50 }),
      actions,
    );
    assert.equal(unite.tainted.size, 5);
  });
});
