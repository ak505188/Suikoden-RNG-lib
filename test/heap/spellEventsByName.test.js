import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SPELLS } from '../../lib/Game/Magic/Spells.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { OTHER_SPELL_EVENTS } from '../../lib/Game/Heap/OtherSpellEvents.js';
import { SPELL_EVENTS } from '../../lib/Game/Heap/SpellEvents.js';
import { SPELL_EVENTS_BY_NAME } from '../../lib/Game/Heap/SpellEventsByName.js';
import { slowHeap } from '../helpers/heapFixtures.js';

// Every party spell but the five particle ones has recorded heap events (the rune slots' casts of SpellEvents.js, the magic Unites, OtherSpellEvents.js), found by the spell's name.
const PARTICLE = ['Flaming Arrows', 'Explosion', 'Black Shadow', 'Hell', 'Thor'];
const names = Object.values(SPELLS).map((s) => s.name);

describe('the heap events of the party spells by name', () => {
  it('cover 33 of the 38 spells: all but the five particle spells, which have their own casts', () => {
    assert.deepStrictEqual(
      names.filter((n) => !SPELL_EVENTS_BY_NAME[n]),
      PARTICLE,
    );
  });

  it('agree where a spell was recorded twice (by name and by rune slot: 12 spells, independent recordings)', () => {
    let both = 0;
    for (const rune of Object.values(RUNES))
      /** @type {{ name: string }[]} */ (/** @type {any} */ (rune).spells ?? []).forEach(
        (spell, i) => {
          const slot = SPELL_EVENTS[`${rune.name} slot ${i + 1}`];
          if (!spell || !slot || !OTHER_SPELL_EVENTS[spell.name]) return;
          both++;
          assert.deepStrictEqual(OTHER_SPELL_EVENTS[spell.name], slot, spell.name);
        },
      );
    assert.equal(both, 12);
  });

  it('a cast applies its events and leaves the free blocks as they were (every allocation is freed)', () => {
    const blocks = (/** @type {ReturnType<typeof slowHeap>} */ heap) =>
      JSON.stringify(heap.state.heap.freeList().sort((a, b) => a[0] - b[0]));
    for (const name of names.filter((n) => !PARTICLE.includes(n))) {
      const heap = slowHeap({ index: 0 });
      heap.roundStart();
      const before = blocks(heap);
      assert.equal(heap.castOtherSpell(name), true, name);
      assert.equal(blocks(heap), before, `${name}: the free blocks`);
    }
  });

  it('a particle spell is not applied here', () => {
    for (const name of PARTICLE) assert.equal(slowHeap({ index: 0 }).castOtherSpell(name), false);
  });
});
