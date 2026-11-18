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

  it("the Mega medicine outside Crystal Core's fight is placed in time like the other items (ASK 110: two Kobolds), and an item that plays nothing flags nothing", () => {
    const mega = {
      member: 0,
      type: 'Item',
      itemKey: 'MEGA_MEDICINE',
      targetKey: 'MCDOHL',
      target: 0,
      tick: 50,
      itemSlot: 4,
    };
    const outside = round((h) => h.partyAction(/** @type {any} */ (mega)), [mega]);
    assert.equal(outside.tainted.size, 0);
    const nothing = round(
      (h) => h.partyActionNothing({ type: 'Item' }),
      [{ member: 0, type: 'Item', itemKey: 'NEEDLE' }],
    );
    assert.equal(nothing.tainted.size, 0);
  });

  it('a Unite that frees every block it allocates, or leaves only icons that landed, flags nothing (ASK 120 / 121); the others still flag every spell', () => {
    /** @param {string} uniteKey @param {number} participants */
    const unite = (uniteKey, participants) =>
      round(
        (h) => h.partyUnite({ uniteKey, member: 0, tick: 50, participants }),
        Array.from({ length: participants }, (_, member) => ({ member, type: 'Unite', uniteKey })),
      );
    assert.equal(unite('TALISMAN', 2).tainted.size, 0);
    assert.equal(unite('ELF', 3).tainted.size, 0);
    // (a Unite that has not used every participant's action up: the rest still flags)
    assert.equal(
      round(
        (h) => h.partyUnite({ uniteKey: 'TALISMAN', member: 0, tick: 50, participants: 1 }),
        [0, 1].map((member) => ({ member, type: 'Unite', uniteKey: 'TALISMAN' })),
      ).tainted.size,
      5,
    );
    // Fisherman leaves two Unbalanced icons: built when the status lands (ASK 121); with both landed nothing is flagged, with one missing (a Turtle Rune wearer's roll) every spell is
    const fisherman = (/** @type {number} */ icons) =>
      round(
        (h) => {
          h.partyUnite({ uniteKey: 'FISHERMAN', member: 0, tick: 50, participants: 2 });
          for (let i = 0; i < icons; i++) h.uniteIcon({ member: i, tick: 140 });
        },
        [0, 1].map((member) => ({ member, type: 'Unite', uniteKey: 'FISHERMAN' })),
      );
    assert.equal(fisherman(2).tainted.size, 0);
    assert.equal(fisherman(1).tainted.size, 5);
    // the Dragon Knight's two lists follow its initiator, the Beauty Unites' the party's speed (slow, mixed and fast parties each have a list that frees everything it allocates, ASK 125 for the last
    // two); the Beat'em Up leaves Pahn's icon (built at his roll), so without it landed every spell is flagged
    assert.equal(unite('DRAGON_KNIGHT', 2).tainted.size, 0);
    assert.equal(unite('BEAUTY_VALERIA', 3).tainted.size, 0);
    for (const party of ['L-fire', 'UX-09-mix']) {
      const beauty = slowHeap({ index: 0, party });
      beauty.roundStart();
      beauty.partyUnite({ uniteKey: 'BEAUTY_VALERIA', member: 0, tick: 50, participants: 3 });
      beauty.roundEnd({
        actions: [0, 1, 2].map((member) => ({ member, type: 'Unite', uniteKey: 'BEAUTY_VALERIA' })),
      });
      assert.equal(beauty.tainted.size, 0, party);
    }
    assert.equal(unite('BEAT_EM_UP', 2).tainted.size, 5);
  });
});
