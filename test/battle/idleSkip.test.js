import { describe, it } from 'node:test';
import assert from 'node:assert';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import Battle, { BATTLE_STATUS, PHASE_STATE } from '../../lib/Game/Battle/Battle.js';
import RNG from '../../lib/rng.js';
import Party from '../fixtures/battle/ain_gide_proper_full_hp_party.json' with { type: 'json' };

// skipIdleTicks only saves time: a round played tick by tick ends the same. Ekidonna's wait for the
// party (held.idleMargin, ASK 141) is the case that needs care: her Special starts 3 ticks after
// the last busy member clears (busyUntil + 1 + 2), whatever happens in between. The party is the
// recorded groups' one (check.mjs's recorded_groups_party.json, HELLION and TENGAAR swapped).

/** @typedef {import('../../lib/Game/Keys.js').EnemyKey} EnemyKey */
/** @typedef {import('../../lib/Game/Battle/Actions.js').Round} Round */
/** @typedef {import('../../lib/Game/Battle/Character.js').CharacterJSON[]} CharacterJSON */

const GUARDS_AND_EKIDONNA = [
  ENEMY_KEYS.IMPERIAL_GUARDS_SABRE,
  ENEMY_KEYS.IMPERIAL_GUARDS_SABRE,
  ENEMY_KEYS.IMPERIAL_GUARDS_SABRE,
  ENEMY_KEYS.EKIDONNA,
];

/** The groups compared tick by tick: Ekidonna's, and a few with held moves of their own. */
const GROUPS = [
  GUARDS_AND_EKIDONNA,
  [
    ENEMY_KEYS.KOBOLD_SWORD,
    ENEMY_KEYS.STRONG_ARM,
    ENEMY_KEYS.KOBOLD_SWORD,
    ENEMY_KEYS.KOBOLD_MAGE,
    ENEMY_KEYS.KOBOLD_MAGE,
  ],
  [ENEMY_KEYS.WYVERN],
  [ENEMY_KEYS.CRYSTAL_CORE],
  [ENEMY_KEYS.NECLORD],
  [ENEMY_KEYS.LARVAE, ENEMY_KEYS.LARVAE, ENEMY_KEYS.LARVAE],
];

/**
 * The recorded groups' party against `enemies`, every member at `hp` when given.
 * @param {EnemyKey[]} enemies @param {number} seed @param {number} [hp]
 */
const battle = (enemies, seed, hp) => {
  /** @type {CharacterJSON} */
  const members = structuredClone(/** @type {any} */ (Party));
  const party = PlayerParty.fromCharacterJSON(members);
  for (const c of party.combatants) if (hp !== undefined) c.HP = hp;
  return new Battle({
    party,
    enemies: new EnemyParty(enemies.map((key) => new Enemy(key))),
    rng: new RNG(seed),
    freeWillGate: 0,
  });
};

/** @returns {Round} six Defends */
const defend = () => Array.from({ length: 6 }, () => ({ type: ACTION_TYPES.DEFEND, target: 0 }));

describe('skipIdleTicks only saves time', () => {
  it('a round played tick by tick ends on the same tick with the same state', () => {
    for (const group of GROUPS) {
      for (let seed = 1; seed <= 100; seed++) {
        const played = battle(group, seed * 7919);
        const ticked = battle(group, seed * 7919);
        for (let round = 1; round <= 3; round++) {
          assert.ok(played.beginRound(defend()));
          assert.ok(played.playRound());
          assert.ok(ticked.beginRound(defend()));
          while (ticked.phase !== PHASE_STATE.ROUND_OVER) ticked.tick();
          ticked.endRound();
          const where = `${group.join('+')} seed ${seed * 7919} round ${round}`;
          assert.strictEqual(played.turn.tick, ticked.turn.tick, where);
          assert.strictEqual(played.stateKey(), ticked.stateKey(), where);
          if (played.status !== BATTLE_STATUS.IN_PROGRESS) break;
        }
      }
    }
  });
});

describe("Ekidonna's wait", () => {
  it('runs its margin out when a member dies on the tick they clear', () => {
    let waits = 0;
    let deaths = 0;
    for (let seed = 1; seed <= 600; seed++) {
      // Members at 60 HP die to the Guards as their busy clears, which must not cut her wait short
      const b = battle(GUARDS_AND_EKIDONNA, seed * 7919, 60);
      b.beginRound(defend());
      /** @type {{ busyUntil: number, slot: number } | undefined} */
      let last; // the last tick a member was busy while she waited, and who it was
      while (b.phase !== PHASE_STATE.ROUND_OVER) {
        const tick = b.turn.tick;
        const waiting = b.turn.hold?.pending && b.turn.hold.pending.from <= tick;
        if (waiting)
          for (const [slot, c] of b.party.combatants.entries())
            if (!c.outOfFight && c.busyUntil >= tick && (!last || c.busyUntil > last.busyUntil))
              last = { busyUntil: c.busyUntil, slot };
        b.tick();
        if (waiting && !b.turn.hold?.pending && last) {
          // her Special starts 3 ticks after the last busy tick (busyUntil + 1 + idleMargin 2)
          assert.strictEqual(tick, last.busyUntil + 3, `seed ${seed * 7919}`);
          waits++;
          if (b.party.combatants[last.slot].knockedOut) deaths++;
          last = undefined;
        }
        b.skipIdleTicks();
      }
    }
    // the death is what the margin rule is for: without one the test would prove nothing
    assert.ok(waits > deaths && deaths > 0, `${waits} waits, ${deaths} deaths`);
  });
});
