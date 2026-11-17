import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import RNG from '../../lib/rng.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import Character from '../../lib/Game/Battle/Character.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { LOG_TYPES } from '../../lib/Game/Battle/ActionLog.js';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { UNITES } from '../../lib/Game/Unites.js';
import { UNITE_SCHEDULES } from '../../lib/Game/Battle/UniteSchedules.js';

// The 32 character Unites replayed against 1, 3 and 6 enemies (the recorded setups of Suikoden-Bizhawk-HUD ASK 107: a boss, Rock Buster x2 + Wyvern, a mixed group of six) with every
// participant choosing the Unite: the damage events come on the recorded frame (frames from S, the tick after the Unite starts), a single-target Unite hits one enemy and an AoE Unite every
// living enemy once, in enemy order, and the handler's rolls are the participants' (one calc_damage each per enemy). The Unites whose timing the 3 and 6 enemy recordings do not repeat
// (it depends on the target or the enemy count) are replayed against the boss only; the ones the model does not have (UNITE_UNSUPPORTED in PartyActions.js) throw.
const SETUPS = /** @type {const} */ ({
  1: ['CRYSTAL_CORE'],
  3: ['ROCK_BUSTER', 'ROCK_BUSTER', 'WYVERN'],
  6: [
    'HELL_HOUND_2',
    'HELL_HOUND_2',
    'HELL_HOUND_2',
    'ELITE_SOLDIER_2',
    'ELITE_SOLDIER_2',
    'WHIP_MASTER',
  ],
});
const UNSUPPORTED = new Set([
  'TRICKSTER',
  'MARTIAL_ARTS',
  'MASTER_PUPIL',
  'BEAUTY_VALERIA',
  'BEAUTY_SONYA',
]);

/** @param {string} key @param {1 | 3 | 6} count */
function playUnite(key, count) {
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
  const enemies = SETUPS[count].map((k) => {
    const e = new Enemy(ENEMY_KEYS[k]);
    e.HP = 999999;
    e.stats.HP = 999999;
    // (the enemies hit for nothing: the participants must live to start the Unite)
    e.stats.PWR = 1;
    e.stats.MGC = 1;
    return e;
  });
  const rng = new RNG(0x1234);
  const battle = new Battle({ party, enemies: new EnemyParty(enemies), rng, freeWillGate: 10 });
  const rngBefore = rng.count;
  battle.playTurn(
    /** @type {any} */ (
      def.participants.map(() => ({ type: ACTION_TYPES.UNITE, uniteKey: key, target: 0 }))
    ),
  );
  const log = battle.log.entries;
  const unite = log.find((e) => e.type === LOG_TYPES.UNITE);
  const damage = log.filter((e) => e.type === LOG_TYPES.DAMAGE && e.actor === unite?.actor);
  return { unite, damage, rolls: rng.count - rngBefore, enemies, battle, log };
}

describe('the character Unites replay their recorded schedules', () => {
  for (const [key, schedule] of Object.entries(UNITE_SCHEDULES)) {
    const def = UNITES[/** @type {keyof typeof UNITES} */ (key)];
    if (UNSUPPORTED.has(key)) {
      it(`${def.name} (${key}): not modelled yet, it says so`, () => {
        assert.throws(() => playUnite(key, 1), /not modelled/);
      });
      continue;
    }
    const counts = /** @type {(1 | 3 | 6)[]} */ (schedule.independent ? [1, 3, 6] : [1]);
    for (const count of counts)
      it(`${def.name} (${key}) against ${count} enem${count === 1 ? 'y' : 'ies'}: the damage events are on the recorded frame`, () => {
        const { unite, damage } = playUnite(key, count);
        assert.ok(unite, 'the Unite ran');
        const S = unite.tick + 1;
        const expected = def.target === 'AOE' ? count : 1;
        assert.equal(damage.length, expected, 'enemies hit');
        // (a Unite that fires on its initiator's impact: the frame follows who won the turn roll)
        const frames =
          def.trigger.on === 'initiatorImpact'
            ? schedule.participants.map((p) => (p.impact ?? 0) + 1)
            : [schedule.damage[0][0]];
        for (const event of damage)
          assert.ok(frames.includes(event.tick - S), `frame ${event.tick - S} in ${frames}`);
        // the rolls up to the last hit: one calc_damage per participant per enemy hit, and the handler's own recorded rolls before it
        const own = /** @type {import("../../lib/Game/Unites.js").Unite} */ (def).unbalances?.roll
          ? schedule.other.filter(([f]) => f < damage[0].tick - S).length
          : 0;
        assert.equal(
          damage[damage.length - 1].rng - unite.rng,
          expected * def.participants.length + own,
        );
        // every hit is on the same frame
        assert.equal(new Set(damage.map((e) => e.tick)).size, 1);
      });
  }
});
