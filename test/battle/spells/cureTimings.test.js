import { describe, it } from 'node:test';
import assert from 'node:assert';
import RNG from '../../../lib/rng.js';
import Enemy from '../../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../../lib/Game/Battle/Party.js';
import Battle from '../../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS } from '../../../lib/Game/Keys.js';
import { STATUS } from '../../../lib/Game/Constants.js';
import { RUNES } from '../../../lib/Game/Magic/Runes.js';
import Rounds from '../../fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };

// The party heals' round lengths in battle ticks (ASK 124, the party L-fire-slow on a Banshee at seed 0x78dde6c4, whose first Special silences Tengaar and Hellion; round 1 all Defend, the spell in round 2, or round 3 after
// Tengaar's death at round 2). A recorded round's ticks are its frames to round complete minus its lag frames (the heap-free battle has none); the simulator's round-complete tick (last tick + 23) is two over them.
const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);
const SEED = 0x78dde6c4;
const defend = { type: ACTION_TYPES.DEFEND };
const rune = (/** @type {number} */ slot, target = 0) => ({
  type: ACTION_TYPES.RUNE,
  slot,
  target,
});

/**
 * [name, action round, recorded ticks, rune ids by member, actions by member, enemies' HP at 30000, the member whose HP is 1 at round 2].
 * Members: 0 McDohl, 1 Viktor, 2 Flik, 3 Luc, 4 Tengaar, 5 Hellion.
 * @type {[string, number, number, Record<number, number>, Record<number, any>, boolean, number?][]}
 */
const CASES = [
  ['control', 2, 382, {}, {}, false],
  ['Water of Kindness', 2, 702, { 0: 3 }, { 0: rune(2) }, false],
  ['Rain of Kindness', 2, 792, { 0: 3 }, { 0: rune(3) }, false],
  ['Mother Ocean', 2, 826, { 0: 28 }, { 0: rune(3) }, false],
  ['Shining Wind', 2, 780, { 2: 29 }, { 2: rune(3) }, true],
  ['control after a death', 3, 379, {}, {}, false, 4],
  ['Scream with a dead member', 3, 757, { 0: 7 }, { 0: rune(2) }, false, 4],
  ['Yell on the dead member', 3, 761, { 0: 7 }, { 0: rune(1, 4) }, false, 4],
  ['Mother Ocean reviving', 3, 823, { 0: 28 }, { 0: rune(3) }, false, 4],
  ['Thor reviving', 3, 774, { 0: 5, 3: 3 }, { 0: rune(3), 3: rune(3) }, true, 4],
  ['Water Dragon reviving', 3, 774, { 1: 4, 3: 3 }, { 1: rune(3), 3: rune(3) }, true, 4],
];

describe('the party heals, in battle ticks, on a Banshee', () => {
  for (const [name, round, ticks, runes, acts, bigHp, hp1] of CASES)
    it(`${name}: round ${round} is ${ticks} ticks`, () => {
      const characters = structuredClone(run.characters);
      characters[0].stats.SPD = 1;
      characters[3].stats.SPD = 1;
      const rng = new RNG(0);
      const battle = new Battle({
        party: PlayerParty.fromCharacterJSON(characters),
        enemies: new EnemyParty([new Enemy(ENEMY_KEYS.BANSHEE)]),
        rng,
        freeWillGate: 10,
      });
      battle.enemies.combatants.forEach((e) => {
        e.stats = { ...e.stats, HP: 30000 };
        e.HP = 30000;
      });
      let end = 0;
      for (let k = 1; k <= round; k++) {
        battle.party.combatants.forEach((c, i) => {
          if (c.HP > 0) c.HP = c.stats.HP - 1;
          if (hp1 !== undefined && k === 2 && i === hp1) c.HP = 1;
        });
        const actions = /** @type {any[]} */ (Array(6).fill(defend));
        if (k === round) {
          if (!bigHp)
            battle.enemies.combatants.forEach((e) => {
              e.HP = 30000;
            });
          for (const [i, id] of Object.entries(runes)) {
            const c = battle.party.combatants[Number(i)];
            c.setRune(/** @type {any} */ (Object.values(RUNES).find((r) => r.id === id)));
            c.MP = [9, 9, 9, 9];
            c.status[STATUS.SILENCE] = false;
          }
          for (const [i, a] of Object.entries(acts)) actions[Number(i)] = a;
        }
        rng.raw = (SEED + k) >>> 0;
        battle.playTurn(actions);
        end = battle.turn.tick + 23;
      }
      assert.strictEqual(end - ticks, 2);
    });
});
