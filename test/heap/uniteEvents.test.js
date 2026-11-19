import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import RNG from '../../lib/rng.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import Character from '../../lib/Game/Battle/Character.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { UNITES } from '../../lib/Game/Unites.js';
import {
  UNITE_EVENTS,
  UNITE_EVENT_LISTS,
  UNITE_EVENT_VARIANTS,
} from '../../lib/Game/Heap/UniteEvents.js';
import { slowHeap } from '../helpers/heapFixtures.js';

// The 32 character Unites' heap events (Suikoden-Bizhawk-HUD ASK 107): recorded lists applied as one block at the Unite's start.
const freeList = (/** @type {ReturnType<typeof slowHeap>} */ heap) =>
  JSON.stringify(heap.state.heap.freeList().sort((a, b) => a[0] - b[0]));

describe("the character Unites' heap events", () => {
  it("every Unite has a list; 4 of them have more than one (the Beauty Unites and the Beat'em Up by party speed, the Dragon Knight by initiator), and the Martial Arts' is a timed one (ASK 136)", () => {
    assert.equal(Object.keys(UNITE_EVENTS).length, 32);
    assert.deepStrictEqual(Object.keys(UNITE_EVENT_VARIANTS).sort(), [
      'BEAT_EM_UP',
      'BEAUTY_SONYA',
      'BEAUTY_VALERIA',
      'DRAGON_KNIGHT',
      'MARTIAL_ARTS',
    ]);
    // (the Martial Arts' own events with their frames from the first: 228 allocations, every one freed, the same in the slow, mixed and fast parties)
    const [list, ...others] = UNITE_EVENT_LISTS.MARTIAL_ARTS;
    assert.equal(others.length, 0);
    assert.equal(list.events.length, 456);
    assert.equal(list.ticks?.length, 456);
    assert.equal(list.events.filter((e) => e > 0).length, 228);
  });

  it('a Unite that frees everything it allocates leaves the free blocks as they were; the others leave only their Unbalanced icons', () => {
    let balanced = 0;
    for (const [key, events] of Object.entries(UNITE_EVENTS)) {
      const heap = slowHeap({ index: 0 });
      heap.roundStart();
      const before = freeList(heap);
      assert.equal(heap.partyUnite({ uniteKey: key, member: 0, tick: 100 }), true, key);
      heap.flushEnemyMoves(10000);
      const allocs = events.filter((e) => e > 0).length;
      const frees = events.filter((e) => e < 0).length;
      if (allocs === frees) {
        balanced++;
        assert.equal(freeList(heap), before, `${key}: the free blocks`);
      }
    }
    // (25 of the 32 free every block; the 7 that leave blocks are the ones that Unbalance their participants: ASK 107's cut-short fast / mixed Beauty lists, which left two more, are replaced by
    // ASK 125's complete ones and the default list of the Beauty Unites is the slow party's)
    assert.equal(balanced, 25);
  });

  it('a Battle starting a Unite tells its heap: the events are queued at the handler start', () => {
    const def = UNITES.TALISMAN;
    const heap = slowHeap({ index: 0 });
    const party = new PlayerParty(
      def.participants.map((k) =>
        new Character(k).setStats({
          PWR: 40,
          SKL: 40,
          DEF: 20,
          SPD: 30,
          MGC: 20,
          LUK: 20,
          HP: 99999,
        }),
      ),
    );
    const e = new Enemy('KOBOLD_BOW');
    e.HP = 99999;
    e.stats.HP = 99999;
    e.stats.PWR = 1;
    const battle = new Battle({
      party,
      enemies: new EnemyParty([e]),
      rng: new RNG(7),
      freeWillGate: 10,
      heap,
    });
    /** @type {{ uniteKey: string, tick: number }[]} */
    const seen = [];
    const original = heap.partyUnite.bind(heap);
    heap.partyUnite = (/** @type {any} */ u) => {
      seen.push(u);
      return original(u);
    };
    battle.playTurn(
      /** @type {any} */ (
        def.participants.map(() => ({ type: ACTION_TYPES.UNITE, uniteKey: 'TALISMAN', target: 0 }))
      ),
    );
    assert.equal(seen.length, 1);
    assert.equal(seen[0].uniteKey, 'TALISMAN');
  });
});
