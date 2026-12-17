import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import RNG from '../../../lib/rng.js';
import Enemy from '../../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../../lib/Game/Battle/Party.js';
import Battle from '../../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS } from '../../../lib/Game/Keys.js';
import { LOG_TYPES } from '../../../lib/Game/Battle/ActionLog.js';
import Rounds from '../../fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };

// Two Kobold Swords, a Strong Arm and two Kobold Mages (the Pannu Yakuta group of five, Suikoden-Bizhawk-HUD ASK 143 item 2, the slow party, seed 3c6ef362, the rand() reseeded per round, four all-Defend turns
// each): the recording's round lengths are frames - lag - 22 or 23 (662, 655, 652, 822, 821 ticks in rounds 1 to 5). Round 2 has a Mage's Attack first and the other Mage's Special after it, which the game starts
// 9 ticks after the Attack's recover (112 ticks after its start): the simulator started it on its AI tick and the round came out 123 ticks short.
const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);

/** @param {number} rounds @returns {Battle} the battle after the rounds, and its log is the last round's */
function play(rounds) {
  const characters = structuredClone(run.characters);
  characters[0].stats.SPD = 1;
  characters[3].stats.SPD = 1;
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(
      ['KOBOLD_SWORD', 'STRONG_ARM', 'KOBOLD_SWORD', 'KOBOLD_MAGE', 'KOBOLD_MAGE'].map(
        (k) => new Enemy(ENEMY_KEYS[/** @type {keyof typeof ENEMY_KEYS} */ (k)]),
      ),
    ),
    rng,
    freeWillGate: 10,
  });
  for (let r = 1; r <= rounds; r++) {
    battle.party.combatants.slice(0, 6).forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
    });
    rng.raw = (0x3c6ef362 + r) >>> 0;
    battle.playTurn(Array(6).fill({ type: ACTION_TYPES.DEFEND }));
  }
  return battle;
}

describe('the Pannu Yakuta group of five (ASK 143 item 2)', () => {
  it('has the recorded round lengths (frames - lag - 23: 662, 655, 652, 822 and 821 without the lag)', () => {
    const ticks = [1, 2, 3, 4, 5].map((r) => play(r).turn.tick);
    assert.deepStrictEqual(ticks, [639, 632, 629, 799, 798]);
  });

  it("starts a Mage's Special that follows the other Mage's Attack the tick after its target is free, 113 after that Attack's start", () => {
    const entries = play(2).log.entries.filter((e) => e.round === 2);
    const attack = entries.find((e) => e.type === LOG_TYPES.ATTACK && /mage/.test(e.actor ?? ''));
    const damage = entries.find(
      (e) => e.type === LOG_TYPES.DAMAGE && /mage/.test(e.actor ?? '') && e.tick > 200,
    );
    assert.ok(attack && damage, 'a Mage attacked and a Mage cast');
    // (the Special waits for the party: its HP changes 241 ticks after its start, 354 after the Attack's, ASK 143 item 2)
    assert.equal(damage.tick, attack.tick + 113 + 241);
  });

  it("the Strong Arm throws a Mage in every round of the recording: the Mage's busy has cleared by the throw", () => {
    for (let r = 1; r <= 5; r++) {
      const strongArm = play(r).enemies.combatants.find((e) => e.key === ENEMY_KEYS.STRONG_ARM);
      assert.equal(strongArm?.attackVariant, 'throw', `round ${r}`);
    }
  });
});
