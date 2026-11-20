import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import RNG from '../../../lib/rng.js';
import Enemy from '../../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../../lib/Game/Battle/Party.js';
import Battle from '../../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS } from '../../../lib/Game/Keys.js';
import Rounds from '../../fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };

// Rounds of four all-Defend turns against a recorded enemy group (Suikoden-Bizhawk-HUD ASK 104 / 105, the slow party, seed 3c6ef362, the rand() reseeded per round): the battle's last tick equals the
// game's round frames - lag - 23 (the next prompt is 22 frames after the last busy release, and a plain Attack round has the sim one tick behind it).
const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);

/** @param {(keyof typeof ENEMY_KEYS)[]} keys @param {number} rounds @returns {number[]} the battle's tick count at each round's end */
function roundTicks(keys, rounds) {
  const characters = structuredClone(run.characters);
  characters[0].stats.SPD = 1;
  characters[3].stats.SPD = 1;
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(keys.map((k) => new Enemy(ENEMY_KEYS[k]))),
    rng,
    freeWillGate: 10,
  });
  const ticks = [];
  for (let r = 1; r <= rounds; r++) {
    battle.party.combatants.slice(0, 6).forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
    });
    rng.raw = (0x3c6ef362 + r) >>> 0;
    battle.playTurn(Array(6).fill({ type: ACTION_TYPES.DEFEND }));
    ticks.push(battle.turn.tick);
  }
  return ticks;
}

describe('the round lengths of recorded enemy groups (frames - lag - 23)', () => {
  it('the Strong Arm group: the thrown Kobold mage stays busy to t0 + 169 and the Strong Arm to t0 + 133 (ASK 105)', () => {
    assert.deepStrictEqual(
      roundTicks(['KOBOLD_BOW', 'STRONG_ARM', 'KOBOLD_BOW', 'KOBOLD_MAGE'], 4),
      [519, 520, 520, 519],
    );
  });

  it("the Red Elemental group with a Clay Doll: the Red Elemental's attack releases the next actor at t0 + 10, so the Clay Doll attacks as in the game (ASK 105)", () => {
    assert.deepStrictEqual(
      roundTicks(['RED_ELEMENTAL', 'RED_ELEMENTAL', 'RED_ELEMENTAL', 'CLAY_DOLL'], 4),
      [209, 261, 209, 209],
    );
  });

  it('the Lv52 Queen Ant alone poses (Command): her busy clears 179 ticks in, the round is 223 ticks (ASK 105 rounds 2 and 3)', () => {
    const [, second, third] = roundTicks(['QUEEN_ANT'], 3);
    assert.equal(second, 223);
    assert.equal(third, 223);
  });

  it("three Imperial Guards and Ekidonna (ASK 141): her Special starts 104 ticks after her turn began or when the party is idle (the counters' wait), 5 recorded rounds", () => {
    // (the slow party, seed 3c6ef362: frames - lag - 23 of rounds 1 to 5; rounds 1 and 2 have her Special, 3 to 5 only Attacks)
    assert.deepStrictEqual(
      roundTicks(
        ['IMPERIAL_GUARDS_SABRE', 'IMPERIAL_GUARDS_SABRE', 'IMPERIAL_GUARDS_SABRE', 'EKIDONNA'],
        5,
      ),
      [343, 345, 281, 279, 273],
    );
  });

  it('four Holly Boys: rounds 1 and 2 are the recorded ones', () => {
    const [first, second] = roundTicks(
      ['HOLLY_BOY_1', 'HOLLY_BOY_1', 'HOLLY_BOY_1', 'HOLLY_BOY_1'],
      2,
    );
    assert.equal(first, 464);
    assert.equal(second, 277);
  });
});
