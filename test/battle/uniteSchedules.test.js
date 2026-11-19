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
  2: ['ROCK_BUSTER', 'ROCK_BUSTER'],
  3: ['ROCK_BUSTER', 'ROCK_BUSTER', 'WYVERN'],
  4: ['ROCK_BUSTER', 'ROCK_BUSTER', 'WYVERN', 'WYVERN'],
  5: ['ROCK_BUSTER', 'ROCK_BUSTER', 'WYVERN', 'WYVERN', 'ROCK_BUSTER'],
  6: [
    'HELL_HOUND_2',
    'HELL_HOUND_2',
    'HELL_HOUND_2',
    'ELITE_SOLDIER_2',
    'ELITE_SOLDIER_2',
    'WHIP_MASTER',
  ],
});
/** The Unites whose damage follows the enemies: tested below against the recorded frames of each setup (ASK 108) */
const DYNAMIC = new Set([
  'TRICKSTER',
  'MARTIAL_ARTS',
  'MASTER_PUPIL',
  'BEAUTY_VALERIA',
  'BEAUTY_SONYA',
]);

/** @param {string} key @param {1 | 2 | 3 | 4 | 5 | 6} count */
function playUnite(key, count, homes = /** @type {number[]} */ ([])) {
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
  const enemies = SETUPS[count].map((k, i) => {
    const e = new Enemy(ENEMY_KEYS[k]);
    e.homeX = homes[i];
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
  const damage = log.filter(
    (e) => e.type === LOG_TYPES.DAMAGE && e.actor === unite?.actor && e.tick > (unite?.tick ?? 0),
  );
  return { unite, damage, rolls: rng.count - rngBefore, enemies, battle, log };
}

describe('the character Unites replay their recorded schedules', () => {
  for (const [key, schedule] of Object.entries(UNITE_SCHEDULES)) {
    const def = /** @type {import('../../lib/Game/Unites.js').Unite} */ (
      UNITES[/** @type {keyof typeof UNITES} */ (key)]
    );
    if (DYNAMIC.has(key)) continue;
    const counts = /** @type {(1 | 2 | 3 | 4 | 5 | 6)[]} */ (
      schedule.independent ? [1, 2, 3, 4, 5, 6] : [1]
    );
    for (const count of counts)
      it(`${def.name} (${key}) against ${count} enem${count === 1 ? 'y' : 'ies'}: the damage events are on the recorded frame`, () => {
        const { unite, damage } = playUnite(key, count);
        assert.ok(unite, 'the Unite ran');
        // (S, the tick the gather runs: the Unites whose effect loads first, the Beauty Unites, the Warrior and the Couple, start the choreography `delay` ticks after the tick after the Unite starts)
        const S = unite.tick + 1 + schedule.delay;
        const expected = def.target === 'AOE' ? count : 1;
        assert.equal(damage.length, expected, 'enemies hit');
        // (a Unite that fires on its initiator's impact: the frame follows who won the turn roll)
        const { trigger } = def;
        const frames =
          trigger.on === 'initiatorImpact'
            ? schedule.participants.map((p) => (p.impact ?? 0) + 1)
            : trigger.on === 'timer' && trigger.afterInitiatorImpact !== undefined
              ? schedule.participants.map(
                  (p) => (p.impact ?? 0) + (trigger.afterInitiatorImpact ?? 0),
                )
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

describe('the Unites that follow the enemies (ASK 108)', () => {
  /** the damage frames, from S, of the first Unite of a battle against a setup */
  const frames = (
    /** @type {string} */ key,
    /** @type {1 | 2 | 3 | 4 | 5 | 6} */ count,
    homes = /** @type {number[]} */ ([]),
  ) => {
    const { unite, damage } = playUnite(key, count, homes);
    assert.ok(unite);
    return damage.map((e) => e.tick - (unite.tick + 1 + UNITE_SCHEDULES[key].delay));
  };

  it('the Trickster hits each enemy as the sweep passes it: 163 + floor(-x / 8)', () => {
    assert.deepStrictEqual(frames('TRICKSTER', 1, [-128]), [179]);
    assert.deepStrictEqual(frames('TRICKSTER', 3, [-88, -88, -188]), [174, 174, 186]);
    assert.deepStrictEqual(
      frames('TRICKSTER', 6, [-88, -88, -88, -188, -188, -188]),
      [174, 174, 174, 186, 186, 186],
    );
  });

  it('the Martial Arts hits every enemy at D + 140: 425, 433 and 673 for 1, 3 and 6 enemies', () => {
    for (const [count, frame] of /** @type {[1 | 2 | 3 | 4 | 5 | 6, number][]} */ ([
      [1, 425],
      [2, 425],
      [3, 433],
      [4, 659],
      [5, 661],
      [6, 673],
    ])) {
      const f = frames('MARTIAL_ARTS', count);
      assert.equal(f.length, count);
      assert.deepStrictEqual([...new Set(f)], [frame]);
    }
  });

  it('the Master Pupil hits each enemy of the list once, as its two cues take them', () => {
    assert.deepStrictEqual(frames('MASTER_PUPIL', 1), [142]);
    assert.deepStrictEqual(frames('MASTER_PUPIL', 2), [142, 146]);
    assert.deepStrictEqual(frames('MASTER_PUPIL', 3), [142, 146, 261]);
    assert.deepStrictEqual(frames('MASTER_PUPIL', 4), [142, 146, 261, 263]);
    assert.deepStrictEqual(frames('MASTER_PUPIL', 5), [142, 146, 261, 263, 380]);
    assert.deepStrictEqual(frames('MASTER_PUPIL', 6), [142, 146, 261, 263, 380, 380]);
  });

  for (const key of ['BEAUTY_VALERIA', 'BEAUTY_SONYA'])
    for (const count of /** @type {(1 | 3 | 6)[]} */ ([1, 3, 6]))
      it(`${key} against ${count}: the particles' rolls, each enemy's Sleep roll, then 3 damage rolls per enemy on frame 318`, () => {
        const { unite, damage, log } = playUnite(key, count);
        assert.ok(unite);
        assert.deepStrictEqual(
          [...new Set(damage.map((e) => e.tick - (unite.tick + 1 + UNITE_SCHEDULES[key].delay)))],
          [318],
        );
        assert.equal(damage.length, count);
        // (the particles roll 150 times at S; those whose first roll is 30 or 31 (mod 32) skip the first burst of the 90 re-randomisations, 3 rolls each)
        const rng = new RNG(0x1234).jump(unite.rng);
        let skipping = 0;
        for (let i = 0; i < 150; i++)
          if (i % 5 === 0 && rng.next().rand % 32 >= 30) skipping++;
          else if (i % 5 !== 0) rng.next();
        const expected = 150 + 3 * (90 - skipping) + count + 3 * count;
        assert.equal(damage[damage.length - 1].rng - unite.rng, expected);
        assert.ok(log.length > 0);
      });

  it("Pahn's Unbalanced roll in the Beat'em Up comes at S + 394, after the handler: one more roll, and he is Unbalanced", () => {
    const { battle } = playUnite('BEAT_EM_UP', 1);
    const pahn = battle.party.combatants.find((c) => c.key === 'PAHN');
    assert.ok(pahn);
    // (Unbalanced 2 when it lands, 1 after the round's decay)
    assert.equal(pahn.status.Unbalanced, 1);
    assert.equal(battle.party.combatants.find((c) => c.key === 'RONNIE')?.status.Unbalanced, 0);
  });

  it('the Beauty Sleep has no immunity check: Crystal Core (instant-death immune, flag 0x4000) falls asleep on a roll of 30 or more', () => {
    let slept = false;
    for (let seed = 1; seed < 40 && !slept; seed++) {
      const def = UNITES.BEAUTY_VALERIA;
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
      const boss = new Enemy(ENEMY_KEYS.CRYSTAL_CORE);
      boss.HP = 999999;
      boss.stats.HP = 999999;
      boss.stats.PWR = 1;
      assert.ok(boss.speciesFlags.statusImmune);
      const battle = new Battle({
        party,
        enemies: new EnemyParty([boss]),
        rng: new RNG(seed),
        freeWillGate: 10,
      });
      battle.playTurn(
        /** @type {any} */ (
          def.participants.map(() => ({
            type: ACTION_TYPES.UNITE,
            uniteKey: 'BEAUTY_VALERIA',
            target: 0,
          }))
        ),
      );
      slept = boss.status.Sleep === true;
    }
    assert.ok(slept);
  });
});
