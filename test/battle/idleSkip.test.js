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
// party (ASK 141) is the case that needs care: her Special starts on the first idle tick after the
// last busy member clears (busyUntil + 1), whatever happens in between. The party is the
// recorded groups' one (check.mjs's recorded_groups_party.json, HELLION and TENGAAR swapped).
// (A second describe here tested her wait running an idleMargin out; it went with held.idleMargin,
// removed in brief 6 b2 -- 102 / no margin / 79 give the same hit in every recording.)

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
