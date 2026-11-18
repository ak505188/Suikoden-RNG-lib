import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CURE_SCENARIOS, playCure, recordedSpells } from '../helpers/cureOracle.js';

// ASK 124: the party's cures and deaths with a status icon on a member, on a Banshee (Silence on Tengaar and Hellion), two Oannes (Flik poisoned) and a Holly Fairy (a Balloon). Round 1 all Defend,
// the action in round 2 (3 for the deaths), the five casts after it. What the simulator must do: free the icons one tick after the clear (the clear 3 ticks after the heal for the +300 / +500 spells
// and the Unites' party half, 31 / 12 after an Antitoxin's / a Needle's resolve, the hit's own tick for a death), leave the arena at the next prompt in the recorded layout, the round the recorded
// number of ticks (over the control's: the simulator's own offset to the recording is 1 on the Banshee and 2 on the Oannes and the Holly Fairy) and the casts with no known word wrong.
/** @type {Record<string, { free: number, menu: number }>} the wrong words the arena diff still finds at the prompt (the Fight menu's HP digits after an item, a dead member's row...) */
const ARENA = {
  control: { free: 0, menu: 0 },
  WaterOfKindness: { free: 0, menu: 0 },
  RainOfKindness: { free: 0, menu: 0 },
  MotherOcean: { free: 0, menu: 0 },
  ShiningWindRig: { free: 0, menu: 0 },
  oannesControl: { free: 1, menu: 0 },
  Antitoxin: { free: 0, menu: 33 },
  AntitoxinNoStatus: { free: 1, menu: 0 },
  hollyControl: { free: 0, menu: 0 },
  Needle: { free: 0, menu: 0 },
  NeedleSameRound: { free: 0, menu: 0 },
  NeedleNoStatus: { free: 0, menu: 0 },
  DeathOnly: { free: 2, menu: 2 },
  DeathYell: { free: 2, menu: 6 },
  DeathScream: { free: 0, menu: 0 },
  DeathMotherOcean: { free: 0, menu: 0 },
  DeathThor: { free: 0, menu: 0 },
  DeathWaterDragon: { free: 0, menu: 1 },
};
/** The simulator's round-complete tick over the recording's, by monster (its own offset: the controls) */
const OFFSET = { banshee: 1, oannes: 2, holly_fairy: 2 };

for (const [tag, sc] of Object.entries(CURE_SCENARIOS)) {
  describe(`${tag} (${sc.monster})`, () => {
    it('leaves the next prompt in the recorded layout and the round the recorded length', () => {
      const { arena, ticks } = playCure(tag, 'FlamingArrow');
      assert.equal(arena.report.layoutDiffers, 0, 'layout');
      assert.ok(arena.report.byKind.free.wrong <= ARENA[tag].free, 'wrong free words');
      assert.ok(arena.report.byKind.menu.wrong <= ARENA[tag].menu, 'wrong menu words');
      assert.equal(
        ticks - arena.ticks,
        OFFSET[/** @type {keyof typeof OFFSET} */ (sc.monster)],
        'round length',
      );
    });
    for (const spell of recordedSpells(tag)) {
      it(`${spell}: no known word wrong, the recording's RNG count when nothing is unknown`, () => {
        const { wrong, flagged, calls, want } = playCure(tag, spell);
        assert.equal(wrong, 0);
        if (flagged === 0) assert.equal(calls, want.calls);
      });
    }
  });
}

describe('the cures the heap is told of', () => {
  it('the party-wide spells clear both silenced members on one tick, 3 after the heal', () => {
    for (const [tag, tick] of /** @type {const} */ ([
      ['WaterOfKindness', 588],
      ['RainOfKindness', 738],
      ['MotherOcean', 708],
      ['ShiningWindRig', 430],
    ])) {
      const { cures } = playCure(tag, 'FlamingArrow');
      assert.deepEqual(
        cures.filter((c) => c.tick > 300),
        [
          { member: 4, n: 1, tick },
          { member: 5, n: 1, tick },
        ],
        tag,
      );
    }
  });
  it('a member with an icon who dies is cleared on the death tick', () => {
    const { cures } = playCure('DeathOnly', 'FlamingArrow');
    assert.equal(cures.length, 1);
    assert.equal(cures[0].member, 4);
  });
  it('Water Dragon and Thor cure the party like Mother Ocean (the Unites cleared the Silence at 369 and 720)', () => {
    assert.deepEqual(
      playCure('DeathWaterDragon', 'FlamingArrow').cures.map((c) => [c.member, c.tick]),
      [
        [4, 273],
        [5, 369],
      ],
    );
    assert.deepEqual(
      playCure('DeathThor', 'FlamingArrow').cures.map((c) => [c.member, c.tick]),
      [
        [4, 273],
        [5, 720],
      ],
    );
  });
});
