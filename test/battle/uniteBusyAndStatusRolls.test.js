import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import RNG from '../../lib/rng.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import Character from '../../lib/Game/Battle/Character.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { LOG_TYPES } from '../../lib/Game/Battle/ActionLog.js';
import { CHARACTER_KEYS, ENEMY_KEYS, UNITE_KEYS } from '../../lib/Game/Keys.js';
import { STATUS, WEAPON_ELEMENTS } from '../../lib/Game/Constants.js';
import { UNITES } from '../../lib/Game/Unites.js';
import { UNITE_SCHEDULES } from '../../lib/Game/Battle/UniteSchedules.js';

// What ASK 131 and ASK 132 recorded about the Unites' participants, on two sleeping Rock Busters (they never act, so nothing else touches the participants or draws a value):
//  - the Master Pupil's participants are busy until their own cue is done + 46: McDohl S + 217, Kai S + 213 on two enemies (the mixed and fast recordings clear McDohl at S + 216 and Kai at S + 212 in
//    frames); they were swapped, and a Kobold's target scan then took McDohl in the mixed party;
//  - an always-applied Unbalanced (the Fisherman, the Wild Arrows, the Flash) draws one status roll per participant on the tick before its busy clears, though it always lands (the traces' rv at the
//    frame each participant's script ends);
//  - Alen's Fire Sword is a Fire weapon: the Pretty Boy's hit on a Fire-weak monster has the bonus on his roll.

/** @param {string} key @returns {{ battle: Battle, draws: number[], unite: any }} */
function play(key) {
  const def = UNITES[/** @type {keyof typeof UNITES} */ (key)];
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
  const enemies = ['ROCK_BUSTER', 'ROCK_BUSTER'].map((k) => {
    const e = new Enemy(ENEMY_KEYS[/** @type {keyof typeof ENEMY_KEYS} */ (k)]);
    e.HP = 999999;
    e.stats.HP = 999999;
    e.status[STATUS.SLEEP] = true;
    return e;
  });
  const rng = new RNG(0x1234);
  /** @type {Battle} */
  const battle = new Battle({ party, enemies: new EnemyParty(enemies), rng, freeWillGate: 10 });
  /** @type {number[]} */
  const draws = [];
  const next = rng.next.bind(rng);
  rng.next = (...args) => {
    draws.push(battle.turn.tick);
    return next(...args);
  };
  battle.playTurn(
    /** @type {any} */ (
      def.participants.map(() => ({ type: ACTION_TYPES.UNITE, uniteKey: key, target: 0 }))
    ),
  );
  const unite = battle.log.entries.find((e) => e.type === LOG_TYPES.UNITE);
  return { battle, draws, unite };
}

describe("the Unites' participants after the handler starts", () => {
  it('the Master Pupil: McDohl is busy until S + 217 and Kai until S + 213 on two enemies', () => {
    const { battle, unite } = play(UNITE_KEYS.MASTER_PUPIL);
    const S = unite.tick + 1;
    const [mcdohl, kai] = battle.party.combatants;
    assert.equal(mcdohl.key, CHARACTER_KEYS.MCDOHL);
    assert.equal(kai.key, CHARACTER_KEYS.KAI);
    assert.equal(mcdohl.busyUntil - S, 217);
    assert.equal(kai.busyUntil - S, 213);
  });

  for (const key of [
    UNITE_KEYS.WILD_ARROW_SYLVINA,
    UNITE_KEYS.WILD_ARROW_RUBI,
    UNITE_KEYS.WILD_ARROW_STALLION,
    UNITE_KEYS.FISHERMAN,
  ]) {
    it(`${key}: each participant draws its Unbalanced roll on the tick before its busy clears`, () => {
      const { battle, draws, unite } = play(key);
      const S = unite.tick + 1;
      const def = /** @type {import('../../lib/Game/Unites.js').Unite} */ (
        UNITES[/** @type {keyof typeof UNITES} */ (key)]
      );
      assert.ok(!def.unbalances?.roll);
      const clears = battle.party.combatants.map((c) => c.busyUntil);
      const who = (def.unbalances?.who ?? []).map((k) =>
        battle.party.combatants.findIndex((c) => c.key === k),
      );
      assert.ok(who.length > 0);
      for (const member of who) {
        const tick = clears[member] - 1;
        assert.ok(tick > S, 'after S');
        assert.ok(
          draws.filter((t) => t === tick).length >= 1,
          `member ${member}: a draw on tick ${tick}`,
        );
        assert.ok(battle.party.combatants[member].isUnbalanced);
      }
      // (the participants' damage rolls come first and the status rolls after them: nothing else draws after the last damage roll but the status rolls)
      const lastStatus = Math.max(...who.map((m) => clears[m] - 1));
      assert.ok(draws.filter((t) => t > lastStatus).length === 0);
      assert.ok(UNITE_SCHEDULES[key]);
    });
  }
});

describe("Alen's Fire Sword", () => {
  it('is a Fire weapon, and a Fire-weak monster takes the bonus on his roll', () => {
    const alen = new Character(CHARACTER_KEYS.ALEN);
    assert.equal(alen.weapon.element, WEAPON_ELEMENTS.FIRE);
    const kobold = new Enemy(ENEMY_KEYS.KOBOLD_BOW);
    assert.equal(kobold.elements.Fire, 'Weak');
    const strike = (/** @type {Enemy} */ target) => alen.calcAttackDamage(target, new RNG(0x1234));
    const plain = new Enemy(ENEMY_KEYS.KOBOLD_BOW);
    plain.elements = {};
    const without = strike(plain);
    const withBonus = strike(kobold);
    // (the roll is the same: the bonus is half of it)
    assert.equal(withBonus, without + Math.trunc(without / 2));
  });
});
