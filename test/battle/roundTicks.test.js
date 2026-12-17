import { describe, it } from 'node:test';
import assert from 'node:assert';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import Battle, { BATTLE_STATUS, PHASE_STATE } from '../../lib/Game/Battle/Battle.js';
import { LOG_TYPES } from '../../lib/Game/Battle/ActionLog.js';
import RNG from '../../lib/rng.js';
import RoundTicks from '../fixtures/battle/roundTicks.json' with { type: 'json' };
import Party from '../fixtures/battle/recorded_groups_party.json' with { type: 'json' };

/** @typedef {import('../../lib/Game/Keys.js').EnemyKey} EnemyKey */
/** @typedef {import('../../lib/Game/Battle/Actions.js').Round} Round */
/** @typedef {import('../../lib/Game/Battle/Character.js').CharacterJSON[]} CharacterJSON */
/** @typedef {import('../../lib/Game/Battle/ActionLog.js').LogEntry} LogEntry */

// The recorded rounds of roundTicks.json played the way suikoden-core's round_ticks.rs does: one
// battle per case, every round on it with the HP and RNG the recording had, six Defends, tick by
// tick with skipIdleTicks. Each round's RNG calls must land on the tick the game made them (the
// recorder's numbering: the roll that starts the round is on its first frame, a tick early, so the
// calls beginRound makes are at tick 1 and a tick's own calls at its turn tick + 2).

/** The groups played here (brief 5; brief 6 adds more). */
const GROUPS = ['devil_shield', 'black_elemental_shield'];

/** @returns {Round} six Defends */
const defend = () => Array.from({ length: 6 }, () => ({ type: ACTION_TYPES.DEFEND, target: 0 }));

/**
 * The battle a case plays: the recorded groups' party (McDohl and Luc at SPD 1 for L-fire-slow),
 * the case's enemies at their recorded positions (n + 1 when none), freeWillGate 10, escapable.
 * @param {any} case_
 */
const makeBattle = (case_) => {
  /** @type {CharacterJSON} */
  const members = structuredClone(/** @type {any} */ (Party));
  if (case_.party === 'L-fire-slow') {
    members[0].stats.SPD = 1;
    members[3].stats.SPD = 1;
  }
  const party = PlayerParty.fromCharacterJSON(members);
  const enemies = new EnemyParty(
    case_.enemies.map(
      (/** @type {string} */ key) => new Enemy(/** @type {EnemyKey} */ (ENEMY_KEYS[key])),
    ),
  );
  if (case_.positions)
    case_.positions.forEach(
      (/** @type {number} */ at, /** @type {number} */ n) => (enemies.combatants[n].position = at),
    );
  return new Battle({
    party,
    enemies,
    rng: new RNG(0),
    freeWillGate: 10,
    escapable: true,
  });
};

/**
 * One recorded round, played on the battle: every living member to max HP - 1, the RNG set to the
 * round's, six Defends, then tick by tick (skipIdleTicks before each tick). Returns the calls each
 * tick made as [recorder tick, calls] pairs and the round's log entries.
 * @param {Battle} battle
 * @param {number} rng
 */
function playRound(battle, rng) {
  for (const c of battle.combatants.slice(1, 7)) if (c.HP > 0) c.HP = c.stats.HP - 1;
  battle.rng = new RNG(rng);
  const played = [];
  let count = battle.rng.count;
  const from = battle.log.entries.length;
  assert.ok(battle.beginRound(defend()));
  // the roll that starts the round is on the recorder's first frame, a tick early
  if (battle.rng.count !== count) {
    played.push([1, battle.rng.count - count]);
    count = battle.rng.count;
  }
  while (battle.phase !== PHASE_STATE.ROUND_OVER) {
    battle.skipIdleTicks();
    const tick = battle.turn.tick;
    battle.tick();
    if (battle.rng.count !== count) {
      played.push([tick + 2, battle.rng.count - count]);
      count = battle.rng.count;
    }
  }
  battle.endRound();
  return { played, log: battle.log.entries.slice(from) };
}

/**
 * Whether the played calls are the recorded ones: the same ticks with the same calls, in order.
 * One exception until brief 7 removes it: the library makes a handler-applied hit's damage rolls on
 * the tick its HP changes; the game makes them a tick before. So a played entry may be exactly one
 * tick later than the recorded one, with the same calls, only when the battle log has an enemy's
 * damage entry on the turn tick that made them (the played tick less 2).
 * @param {[number, number][]} played
 * @param {[number, number][]} recorded
 * @param {LogEntry[]} log - the round's entries
 * @param {Set<string>} enemyLabels - the enemies' labels
 */
function rollsMatch(played, recorded, log, enemyLabels) {
  let i = 0;
  for (const [tick, calls] of recorded) {
    const p = played[i];
    if (!p) return false;
    if (p[0] === tick && p[1] === calls) i += 1;
    else if (
      p[0] === tick + 1 &&
      p[1] === calls &&
      log.some(
        (e) =>
          e.type === LOG_TYPES.DAMAGE &&
          e.tick === p[0] - 2 &&
          enemyLabels.has(/** @type {string} */ (e.actor)),
      )
    )
      i += 1;
    else return false;
  }
  return i === played.length;
}

describe('recorded rounds, tick by tick', () => {
  for (const group of GROUPS) {
    it(`${group}: every round's RNG calls on their recorded tick`, () => {
      const cases = /** @type {any[]} */ (RoundTicks.cases).filter((c) => c.group === group);
      assert.ok(cases.length > 0, `${group} has cases`);
      for (const case_ of cases) {
        const battle = makeBattle(case_);
        const enemyLabels = new Set(battle.enemies.combatants.map((c) => c.label));
        for (const round of case_.rounds) {
          const where = `${group} party ${case_.party} seed ${case_.seed} round ${round.round}`;
          const { played, log } = playRound(battle, round.rng);
          const recorded = round.rolls
            .split(';')
            .map((/** @type {string} */ part) => part.split(':').map(Number));
          assert.ok(
            rollsMatch(played, recorded, log, enemyLabels),
            `${where}: the round's RNG calls, played ${JSON.stringify(played)} against recorded ${JSON.stringify(recorded)}`,
          );
          // the engine's last tick to the next prompt is 23, the same for every enemy
          if (battle.status === BATTLE_STATUS.IN_PROGRESS)
            assert.strictEqual(
              battle.turn.tick + 23,
              round.ticks,
              `${where}: the round's length to the next prompt`,
            );
          if (battle.status !== BATTLE_STATUS.IN_PROGRESS) break;
        }
      }
    });
  }
});
