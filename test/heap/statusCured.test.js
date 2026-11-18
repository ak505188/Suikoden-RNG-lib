import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import RNG from '../../lib/rng.js';
import Character from '../../lib/Game/Battle/Character.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { CHARACTER_KEYS, ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { STATUS } from '../../lib/Game/Constants.js';
import { slowHeap } from '../helpers/heapFixtures.js';

// A party spell that cures a status icon: the heap hears of it (ASK 112). Healing Wind's cure of an icon the heap knows frees its three blocks (40, 40, 52) one tick after the clear; any other cure flags every spell.
const HEALING_WIND_SLOT = 2;

/** @param {boolean} silenced @param {(typeof RUNES)[keyof typeof RUNES]} [rune] @param {number} [slot] */
function cure(silenced, rune = RUNES.WIND, slot = HEALING_WIND_SLOT) {
  const heap = slowHeap({ index: 0 });
  const cleo = new Character(CHARACTER_KEYS.CLEO)
    .setLVL(22)
    .setRune(rune)
    .setStats({ PWR: 67, SKL: 82, DEF: 75, SPD: 74, MGC: 93, LUK: 53, HP: 217 })
    .rest();
  const gremio = new Character(CHARACTER_KEYS.GREMIO)
    .setLVL(22)
    .setStats({ PWR: 64, SKL: 68, DEF: 84, SPD: 49, MGC: 39, LUK: 66, HP: 201 })
    .rest();
  const battle = new Battle({
    party: new PlayerParty([cleo, gremio]),
    enemies: new EnemyParty([new Enemy(ENEMY_KEYS.KOBOLD_SWORD)]),
    rng: new RNG(0x12345678),
    heap,
  });
  /** @type {[number, number, boolean | undefined, number][]} */
  const cures = [];
  const original = heap.statusCured.bind(heap);
  heap.statusCured = (member, n, when) => {
    cures.push([member, n, when.exact, when.tick]);
    original(member, n, when);
  };
  gremio.status[STATUS.SILENCE] = silenced;
  battle.playTurn([{ type: ACTION_TYPES.RUNE, slot, target: 1 }]);
  return { cures, heap };
}

describe('a cure of a status icon', () => {
  it("Healing Wind on a silenced ally tells the heap, and the heap flags every spell's words", () => {
    const { cures, heap } = cure(true);
    assert.deepEqual(
      cures.map(([m, n, exact]) => [m, n, exact]),
      [[1, 1, true]],
    );
    assert.equal(heap.tainted.size, 5);
  });

  it('a cure that takes no icon away tells the heap nothing', () => {
    const { cures } = cure(false);
    assert.deepEqual(cures, []);
  });
});

describe('the free of a status icon (ASK 112)', () => {
  /** @param {number} tick */
  const silenced = (tick) => {
    const heap = slowHeap({ index: 0 });
    heap.roundStart();
    heap.enemyMove('BANSHEE', 'Special', { tick: 0, slot: 0, statusMembers: [1] });
    heap.flushEnemyMoves();
    return { heap, tick };
  };
  /** @param {import('../../lib/Game/Heap/VfxHeap.js').default} heap @param {number} p */
  const isFree = (heap, p) =>
    heap.state.heap.freeList().some(([a, units]) => p >= a && p < a + units * 8);

  it("Healing Wind's cure of the one icon frees its three blocks and flags nothing", () => {
    const { heap } = silenced(300);
    assert.equal(heap.statusIcons.length, 1);
    const [h52, a40, b40] = heap.statusIcons[0].ptrs.map(Number);
    assert.ok(!isFree(heap, h52) && !isFree(heap, a40) && !isFree(heap, b40));
    heap.statusCured(1, 1, { tick: 300, exact: true });
    heap.flushEnemyMoves();
    assert.equal(heap.statusIcons.length, 0);
    assert.ok(isFree(heap, h52) && isFree(heap, a40) && isFree(heap, b40));
    assert.equal(heap.tainted.size, 0);
  });

  it('another cure, or another member, flags every spell and keeps the blocks', () => {
    const { heap } = silenced(300);
    heap.statusCured(1, 1, { tick: 300 });
    assert.equal(heap.tainted.size, 5);
    assert.equal(heap.statusIcons.length, 1);
    const other = silenced(300).heap;
    other.statusCured(2, 1, { tick: 300, exact: true });
    assert.equal(other.tainted.size, 5);
  });
});

describe("Drops of Kindness' cure (ASK 112)", () => {
  it('is exact, one tick after the effect where Healing Wind clears at it', () => {
    const wind = cure(true).cures[0];
    const drops = cure(true, RUNES.WATER, 0).cures[0];
    assert.equal(drops[2], true);
    // (Drops' effect comes at its 319th tick (ASK 117: battle ticks, without the 2 lag frames of a slow caster's loader window) and the clear one later, Healing Wind's at its 301st)
    assert.equal(drops[3] - wind[3], 319 + 1 - 301);
  });
});
