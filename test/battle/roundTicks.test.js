import { describe, it } from 'node:test';
import assert from 'node:assert';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import Battle, { BATTLE_STATUS, PHASE_STATE } from '../../lib/Game/Battle/Battle.js';
import { LOG_TYPES } from '../../lib/Game/Battle/ActionLog.js';
import RNG from '../../lib/rng.js';
import NeclordScript from '../../lib/Game/Battle/Scripts/Neclord.js';
import QueenAntScript from '../../lib/Game/Battle/Scripts/QueenAnt.js';
import RoundTicks from '../fixtures/battle/roundTicks.json' with { type: 'json' };
import Party from '../fixtures/battle/recorded_groups_party.json' with { type: 'json' };

/** @typedef {import('../../lib/Game/Keys.js').EnemyKey} EnemyKey */
/** @typedef {import('../../lib/Game/Battle/Actions.js').Round} Round */
/** @typedef {import('../../lib/Game/Battle/Character.js').CharacterJSON[]} CharacterJSON */
/** @typedef {import('../../lib/Game/Battle/ActionLog.js').LogEntry} LogEntry */

// The recorded rounds of roundTicks.json played the way suikoden-core's round_ticks.rs does: one
// battle per case, every group in the file, every round on it with the HP and RNG the recording had,
// six Defends, tick by tick with skipIdleTicks. Each round's RNG calls must land on the tick the game
// made them (the recorder's numbering: the roll that starts the round is on its first frame, a tick
// early, so the calls beginRound makes are at tick 1 and a tick's own calls at its turn tick + 2),
// and the round must be as long as the recording's.

/** A recorded tick less the engine's: the recorder's first frame is 1, and the roll it sees on a frame was made the tick before. */
const FIRST = 2;
/** From the engine's last tick to the next prompt, the same for every enemy. */
const TO_PROMPT = 23;

/**
 * The groups with something still off, with their rounds right and all of them. Any other has every
 * round right. These are the exceptions left after brief 6: the ones suikoden-core's round_ticks.rs
 * keeps (its TODO.md), and the Banshee, whose handler-applied damage rolls the game makes a tick
 * before the HP changes (brief 7).
 */
const OFF = [
  // brief 7: the Banshee's Silence rolls come on the HP tick in the game, the damage rolls a tick before; the library makes
  // them together
  ['banshee', 0, 36],
  // brief 7: the one-tick exception needs an enemy's damage entry, and a Dragon's Lightning that changes no HP leaves none
  // (2 rounds)
  ['dragon', 34, 36],
  // Viktor's special on Neclord: the game starts it on the turn roll that picks Viktor, the library (as suikoden-core) on his
  // dispatch two ticks later, so its 64 calls land a tick late in 6 rounds of 36
  ['neclord_hp7500', 30, 36],
  // the Slasher Rabbit's Leap: 1 round of 36 is 4 ticks short, a victim hit again during their reaction (not modelled, as in
  // suikoden-core)
  ['slasher_rabbit', 35, 36],
  // the Seifu Queen Ant with a fast party: the recordings have extra RNG calls and Command Ants' rounds run 31 ticks longer;
  // open in suikoden-core's TODO.md
  ['queen_ant_boss', 6, 18],
];

/**
 * The groups with a move whose particle rolls the library makes at once, where the game spreads them
 * over its animation (nobody else rolls meanwhile): the RNG is compared as each turn comes up, and
 * every other roll on its tick (lumpedMatch).
 */
const LUMPED = [
  'ain_gide',
  'dragon',
  'hell_unicorn',
  'magus',
  'neclord_hp10000',
  'neclord_hp7500',
  'nightmare',
  'slot_man',
  'sorcerer',
];

/**
 * The groups whose Special starts on the sprite's idle cycle: every 33 frames, on a clock that starts
 * with the battle and runs through the menus. The recorder's menus took 280 ticks from a round's end
 * to the next one's start.
 */
const IDLE_CYCLE = ['devil_armor', 'ghost_armor'];
const IDLE_PERIOD = 33;
const IDLE_START = 2;
const IDLE_MENU = 280;

/** @returns {Round} six Defends */
const defend = () => Array.from({ length: 6 }, () => ({ type: ACTION_TYPES.DEFEND, target: 0 }));

/**
 * The battle a case plays: the recorded groups' party (McDohl and Luc at SPD 1 for L-fire-slow),
 * the case's enemies at their recorded positions (n + 1 when none), freeWillGate 10, escapable, the
 * script a scripted fight takes (Neclord on his own, or a Queen Ant group), and the idle-cycle wait
 * of the armors when it has one.
 * @param {any} case_
 * @param {(enemy: Enemy, tick: number) => number} [idleTimer]
 */
const makeBattle = (case_, idleTimer) => {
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
  /** @type {import('../../lib/Game/Battle/Scripts/BattleScript.js').default | null} */
  let script = null;
  if (case_.enemies.length === 1 && case_.enemies[0] === 'NECLORD') script = new NeclordScript();
  if (case_.enemies.includes('QUEEN_ANT_BOSS')) script = new QueenAntScript();
  return new Battle({
    party,
    enemies,
    rng: new RNG(0),
    freeWillGate: 10,
    escapable: true,
    script,
    idleTimer,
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

/** The calls made by a tick, in all. @param {[number, number][]} rolls @param {number} tick */
const sumBy = (rolls, tick) =>
  rolls.reduce((sum, [t, calls]) => (t <= tick ? sum + calls : sum), 0);

/** Whether the round's log has an enemy's damage entry on a tick. @param {LogEntry[]} log @param {Set<string>} enemyLabels @param {number} tick */
const hasEnemyDamage = (log, enemyLabels, tick) =>
  log.some(
    (e) =>
      e.type === LOG_TYPES.DAMAGE &&
      e.tick === tick &&
      enemyLabels.has(/** @type {string} */ (e.actor)),
  );

/**
 * Whether the played calls are the recorded ones: the same ticks with the same calls, in order.
 * One exception until brief 7 removes it: the library makes a handler-applied hit's damage rolls on
 * the tick its HP changes; the game makes them a tick before. So a played entry may be exactly one
 * tick later than the recorded one, with the same calls, only when the battle log has an enemy's
 * damage entry on the turn tick that made them (the played tick less 2).
 * @returns {string | null} null when they match, else the first difference
 * @param {[number, number][]} played
 * @param {[number, number][]} recorded
 * @param {LogEntry[]} log - the round's entries
 * @param {Set<string>} enemyLabels - the enemies' labels
 */
function rollsMatch(played, recorded, log, enemyLabels) {
  let i = 0;
  for (const [tick, calls] of recorded) {
    const p = played[i];
    if (!p) return `recorded ${tick}:${calls} with nothing played for it`;
    if (p[0] === tick && p[1] === calls) i += 1;
    else if (p[0] === tick + 1 && p[1] === calls && hasEnemyDamage(log, enemyLabels, p[0] - 2))
      i += 1;
    else return `recorded ${tick}:${calls} against played ${p[0]}:${p[1]}`;
  }
  return i === played.length
    ? null
    : `the played calls run on past the recording, from ${played[i][0]}:${played[i][1]}`;
}

/**
 * The calls of a round whose move the library lumps: every tick it rolls on is one the game rolls on,
 * and the calls made by then agree on each of them, but where it makes a lump (more calls on its tick
 * than the game, which spread them before or after it: particle effects). The same calls in all, with
 * the brief 5 exception folded in as in rollsMatch: an entry one tick late, on a tick with an enemy's
 * damage entry, read on the recorded tick before (a lump there too).
 * @returns {string | null} null when they match, else the first difference
 * @param {[number, number][]} played
 * @param {[number, number][]} recorded
 * @param {LogEntry[]} log
 * @param {Set<string>} enemyLabels
 */
function lumpedMatch(played, recorded, log, enemyLabels) {
  for (const [tick, calls] of played) {
    const game = recorded.find(([t]) => t === tick);
    if (game) {
      if (calls > game[1] || sumBy(played, tick) === sumBy(recorded, tick)) continue;
      return `recorded ${game[0]}:${game[1]} against played ${tick}:${calls}`;
    }
    // a handler's hit one tick late (brief 7), its lump included: read it on the tick before
    const late = recorded.find(([t]) => t === tick - 1);
    if (
      late &&
      hasEnemyDamage(log, enemyLabels, tick - 2) &&
      (calls >= late[1] || sumBy(played, tick) === sumBy(recorded, tick - 1))
    )
      continue;
    return `recorded ${late ? `${late[0]}:${late[1]}` : '-'} against played ${tick}:${calls}`;
  }
  const playedTotal = sumBy(played, Infinity);
  const recordedTotal = sumBy(recorded, Infinity);
  return playedTotal === recordedTotal
    ? null
    : `recorded ${recordedTotal} calls in all against played ${playedTotal}`;
}

/**
 * The RNG count at each enemy or party turn log entry against the recorded calls up to that entry's
 * tick: a lumped move's calls are all made at once, so the round is read as each turn comes up.
 * @returns {string | null} null when they agree, else the first turn that differs
 * @param {LogEntry[]} log
 * @param {[number, number][]} recorded
 */
function turnsMatch(log, recorded) {
  const start = log[0].rng - 1;
  for (const e of log.filter((e) => e.type === LOG_TYPES.TURN)) {
    const byThen = sumBy(recorded, e.tick + FIRST);
    if (byThen !== e.rng - start)
      return `turn ${e.actor} at ${e.tick}: ${byThen} recorded calls by then against ${e.rng - start} played`;
  }
  return null;
}

describe('recorded rounds, tick by tick', () => {
  it("every group: every round's RNG calls on their recorded tick", () => {
    /** @type {Map<string, [number, number]>} the rounds right and all of them, per group */
    const groups = new Map();
    /** @type {Map<string, string>} the first round that differs, per group */
    const samples = new Map();
    for (const case_ of /** @type {any[]} */ (RoundTicks.cases)) {
      const group = case_.group;
      // The armors' Special waits for the sprite's 33-tick idle cycle, on a clock that starts at 2
      // with the battle and adds each round's last tick plus the recorder's 280-tick menu. The wait
      // is read when the move starts, so the clock here is the one the round before left.
      let idleClock = IDLE_START;
      const idleTimer = IDLE_CYCLE.includes(group)
        ? /** @param {Enemy} _enemy @param {number} tick */
          (_enemy, tick) => ((-(idleClock + tick) % IDLE_PERIOD) + IDLE_PERIOD) % IDLE_PERIOD
        : undefined;
      const battle = makeBattle(case_, idleTimer);
      const enemyLabels = new Set(battle.enemies.combatants.map((c) => c.label));
      for (const round of case_.rounds) {
        const where = `${group} party ${case_.party} seed ${case_.seed} round ${round.round}`;
        const { played, log } = playRound(battle, round.rng);
        idleClock += battle.turn.tick + IDLE_MENU;
        const recorded = /** @type {[number, number][]} */ (
          round.rolls.split(';').map((/** @type {string} */ part) => part.split(':').map(Number))
        );
        const lumped = LUMPED.includes(group);
        const diff = lumped
          ? (turnsMatch(log, recorded) ?? lumpedMatch(played, recorded, log, enemyLabels))
          : rollsMatch(played, recorded, log, enemyLabels);
        // the engine's last tick to the next prompt is 23, the same for every enemy
        const off =
          battle.status === BATTLE_STATUS.IN_PROGRESS
            ? battle.turn.tick + TO_PROMPT - round.ticks
            : 0;
        const [right, all] = groups.get(group) ?? [0, 0];
        groups.set(group, [right + (diff === null && off === 0 ? 1 : 0), all + 1]);
        if ((diff !== null || off !== 0) && !samples.has(group))
          samples.set(
            group,
            `${where}: ${diff ?? `the round's length, ${off} ticks off the recording's`}`,
          );
        // a battle that ends (the last Holly Boy fled) goes on to its results, not the next prompt
        if (battle.status !== BATTLE_STATUS.IN_PROGRESS) break;
      }
    }
    const wrong = [...groups]
      .filter(([, [right, all]]) => right !== all)
      .map(([group, [right, all]]) => [group, right, all]);
    assert.deepStrictEqual(
      wrong,
      OFF,
      `the groups with a round that differs: rounds right, of all\n${[...samples]
        .map(([, sample]) => sample)
        .join('\n')}`,
    );
    assert.ok(groups.size > OFF.length, 'most groups have every round right');
  });
});
