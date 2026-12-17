import { ACTION_TYPES, ATTACK_RESULT } from './Actions.js';
import { DISPATCH_STATUS } from './BattleConstants.js';
import { STATUS } from '../Constants.js';
import { LOG_TYPES } from './ActionLog.js';
import { findCoverTarget } from './Cover.js';
import { applyAttackResult } from './AttackResolution.js';
import { clamp, cDiv } from '../../util/math.js';

/** @typedef {import('./Battle.js').Character} Character */
/** @typedef {import('./Battle.js').DispatchResult} DispatchResult */
/** @typedef {import('./Battle.js').Enemy} Enemy */
/** @typedef {import('./Battle.js').default} Battle */
/** @typedef {import('./Battle.js').EventFn} EventFn */

/**
 *
 * @param {Battle} battle
 * @param {Enemy} enemy @returns DispatchResult
 */
export function dispatchEnemy(battle, enemy) {
  // Slept mid-round: turn over (DISPATCH sets ActionTag), gate unchanged
  if (enemy.isAsleep) return { status: DISPATCH_STATUS.DONE };

  const tick = battle.turn.tick;
  const choice = enemy.selectAction({
    party: battle.party,
    enemies: battle.enemies,
    rng: battle.rng,
    tick,
    turn_count: battle.turn_count,
  });
  switch (choice.action) {
    case ACTION_TYPES.UNDETERMINED:
      battle.heap?.scanPass(enemy.key); // a target scan nobody passed: tried again next tick
      return { status: DISPATCH_STATUS.PENDING };
    case ACTION_TYPES.NOTHING:
      battle.record(LOG_TYPES.SKIP, enemy);
      return { status: DISPATCH_STATUS.DONE };
    case ACTION_TYPES.ATTACK:
      // The AI only picks targets that aren't busy, and the attack runs the same tick, so the
      // attack's own busy-target wait can't trigger here.
      return resolveEnemyAttack(battle, enemy, choice.target, false, (landed) =>
        battle.heap?.enemyMove(enemy.key, 'Attack', {
          tick,
          dispatchTick: tick,
          slot: battle.enemies.combatants.indexOf(enemy),
          landed,
          // (the hit spark on the target: its place in the party and the party's character ids by slot, which give its screen position and hit point)
          target: battle.party.combatants.indexOf(choice.target) + 1,
          characters: battle.party.combatants.map((c) => c.rosterId),
        }),
      );
    case ACTION_TYPES.ABILITY: {
      const { move, target } = choice;
      // (a move that tells the heap itself when it lands: its start is known only then; a held move's own start can be later
      // than this dispatch tick, when startAfter waits for the party to be idle: startHeld tells the heap then, with the tick
      // it actually starts on)
      if (!move.heapAtApply && !move.held)
        battle.heap?.enemyMove(enemy.key, move.name, {
          target: target && battle.party.combatants.indexOf(target) + 1,
          round: battle.turn_count,
          rng: battle.rng,
          tick,
          order: battle.party.combatants.map((c) => c.key),
          characters: battle.party.combatants.map((c) => c.rosterId),
          // (a poisoned member's sprite is in its wounded pose: the Lightning's sprites follow its hit point)
          poisoned: battle.party.combatants.map((c) => !!c.status[STATUS.POISON]),
          before: battle.party.combatants.filter((c) => c.acted).length,
          dead: battle.party.combatants.some((c) => c.outOfFight),
        });
      battle.record(LOG_TYPES.CAST, enemy, target, { detail: move.name });
      if (move.strike) return resolveEnemyStrike(battle, enemy, move, target);
      if (move.held) return resolveEnemyHeld(battle, enemy, move, target);
      return battle.castMagic(enemy, moveEvent(battle, enemy, move, target), move.cast.frames);
    }
    default:
      throw new Error(`${enemy.name}: unhandled AI result ${JSON.stringify(choice)}`);
  }
}

/**
 * Enemy basic attack. Enemies never roll a crit.
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {Character} target
 * @param {boolean} [commanded] - run on a Holly Spirit's order: a script of its own, not the turn's
 * @param {(landed: boolean) => void} [onStart] - called once the attack's result is known, before it is applied: the heap's events of the move
 * @returns {DispatchResult}
 */
export function resolveEnemyAttack(battle, enemy, target, commanded = false, onStart = undefined) {
  const tick = battle.turn.tick;
  if (target.isBusy(tick)) return { status: DISPATCH_STATUS.PENDING }; // wait, no RNG

  const timing = enemy.attackTiming;
  if (timing.damage == null || timing.free == null)
    throw new Error(`${enemy.name}: ${timing.blocked}`);

  const rolls = battle.logging ? [] : null;
  const result = enemy.calcAttackResult(target, battle.rng, rolls);
  // battle_check_counter_attack: a hit may be taken by a cover ally, decided now at t0 (no RNG).
  // This is the only caller: party attacks and enemy special moves are never covered.
  onStart?.(result === ATTACK_RESULT.HIT);
  const cover =
    result === ATTACK_RESULT.HIT ? findCoverTarget(battle.party.combatants, target, tick) : null;
  applyAttackResult(battle, enemy, target, result, cover, rolls, commanded);
  return { status: DISPATCH_STATUS.DONE, gate: battle.freeWillGate };
}

/**
 * A monster move timed like a basic attack (e.g. Sydonia's special): it starts now, marks its
 * target busy at once, and its damage (move.apply) lands at t0 + strike.damage. No hit roll.
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').EnemyMove} move
 * @param {Character} [target] - none for a move on nobody (the Beast Commander's Command)
 * @param {boolean} [commanded] - run on a Holly Spirit's order: it neither holds nor sets the turn's gate
 * @returns {DispatchResult}
 */
export function resolveEnemyStrike(battle, enemy, move, target, commanded = false) {
  const { strike } = move;
  const t0 = battle.turn.tick;
  enemy.fx = 0;
  enemy.busyUntil = t0 + strike.free;
  enemy.attackUntil = t0 + strike.recover;
  // Released like a basic attack's recover. Live-confirmed for Red Solider Ant's Double Strike
  // (copied at recover + 1 = +83); assumed for the others.
  if (!commanded) battle.turn.releaseAt = enemy.attackUntil;
  if (target) target.busyUntil = Math.max(target.busyUntil, t0 + strike.targetFree);
  strike.onStart?.(enemy, battle);
  if (move.onClone) {
    // the clone's slot, for a fixed time from now
    battle.takeSubActor();
    battle.releaseSubActor(
      t0 + /** @type {number} */ (enemy.attackTiming.subActorReaction.cloneHold),
    );
  }
  queueDamageStep(battle, enemy, move, t0 + strike.damage, target);
  return { status: DISPATCH_STATUS.DONE, gate: strike.gate ?? battle.freeWillGate }; // live: next roll the tick after
}

/**
 * An event running a monster move's apply, on whichever battle it runs in.
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').EnemyMove} move
 * @param {Character} [target]
 * @returns {EventFn}
 */
export function moveEvent(battle, enemy, move, target) {
  const enemyIdx = battle.indexOf(enemy),
    targetIdx = target ? battle.indexOf(target) : -1;
  return (b) =>
    move.apply(/** @type {Enemy} */ (b.combatants[enemyIdx]), {
      battle: b,
      party: b.party,
      rng: b.rng,
      target: targetIdx < 0 ? undefined : /** @type {Character} */ (b.combatants[targetIdx]),
    });
}

/**
 * Queues a move's damage step (its apply) for its HP tick `hpTick`: a handler's hit
 * (`handlerHit`) for the tick before, in that tick's animation pass -- the handler runs after the
 * frame's script and move step (Battle_Algorithm.md, "Handler-applied damage"), so its rolls come
 * after that tick's commit and the HP changes on the next tick's -- as suikoden-core's
 * `MoveId::hit_queued_at`; any other move's on its HP tick, as a due event. In the animation event
 * the damage it queues is logged as `runDueEvents` does, stamped with the HP tick (the next one).
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').EnemyMove} move
 * @param {number} hpTick - the tick its HP changes
 * @param {Character} [target]
 */
export function queueDamageStep(battle, enemy, move, hpTick, target) {
  const fn = moveEvent(battle, enemy, move, target);
  if (!move.handlerHit) {
    battle.queueEvent(hpTick, enemy, fn, enemy, move.onClone);
    return;
  }
  // the rolls on the tick before the HP change, in that tick's animation pass; what they queue is
  // committed by the next tick's commitPendingDamage as any other
  const actorIdx = battle.indexOf(enemy);
  battle.queueAnimationEvent(
    hpTick - 1,
    enemy,
    (b) => {
      const before = b.combatants.map((c) => c?.pendingDamage);
      fn(b);
      if (!b.logging) return;
      const actor = b.combatants[actorIdx];
      b.combatants.forEach((c, i) => {
        if (!c || c.pendingDamage === before[i]) return;
        // the entry's tick: the HP tick, the next one (record takes a tick from its fields)
        b.record(LOG_TYPES.DAMAGE, actor, c, {
          amount: c.pendingDamage - before[i],
          hp: clamp(c.HP - c.pendingDamage, 0, c.stats.HP),
          tick: b.turn.tick + 1,
        });
      });
    },
    move.onClone,
  );
}

/**
 * A monster move that holds its turn on fixed offsets from its start tick: its AI tick (t0), or,
 * with held.startAfter, the first tick from t0 + startAfter that no living party member is busy.
 * Damage (move.apply) at start + held.damage, the turn ending at start + held.end with the gate
 * at held.gate. Without startAfter there's no wait for anyone to be idle (the AI only runs once
 * its targets are free).
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').EnemyMove} move
 * @param {Character} [target]
 * @returns {DispatchResult}
 */
export function resolveEnemyHeld(battle, enemy, move, target) {
  const { startAfter, startAfterTurn, timed } = move.held;
  // a timed move with its recorded event ticks (Battle.timingEvents) runs on exactly those
  const events = timed ? battle.timingEvents(enemy) : undefined;
  if (timed && events) {
    startTimed(battle, enemy, move, target, events, timed);
    return { status: DISPATCH_STATUS.PENDING };
  }
  // the earliest start: startAfter ticks from now, or startAfterTurn from the tick the actor's turn began
  const from =
    startAfterTurn !== undefined
      ? battle.turn.copiedAt + startAfterTurn
      : startAfter === undefined
        ? undefined
        : battle.turn.tick + startAfter;
  // startAfter 0 starts this tick when the party is already idle
  if (
    from === undefined ||
    (from <= battle.turn.tick && battle.partyIdleAt() <= battle.turn.tick)
  ) {
    startHeld(battle, enemy, move, target);
  } else {
    battle.turn.hold = {
      end: Infinity,
      pending: {
        // clamped to this tick: a member who cleared before the wait began isn't waited for
        from: Math.max(from, battle.turn.tick),
        enemyIdx: battle.indexOf(enemy),
        move,
        targetIdx: target ? battle.indexOf(target) : -1,
      },
    };
  }
  return { status: DISPATCH_STATUS.PENDING };
}

/**
 * A move's sprite rolls before its damage roll (held.hitRolls): `times` bursts of `count` rand() calls, the first `before` ticks ahead of the hit and then every `every` ticks.
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').HeldTiming} held
 * @param {number} hit - the tick of the damage roll: the recorded hit's, or the default one
 */
function queueHitRolls(battle, enemy, held, hit) {
  if (!held.hitRolls) return;
  const { before, every, times, count } = held.hitRolls;
  for (let i = 0; i < times; i++)
    battle.queueEvent(hit - before + i * every, enemy, (b) => {
      for (let j = 0; j < count; j++) b.rng.next();
    });
}

/**
 * A timed held move on recorded ticks: the particle rolls (held.rolls.count) at events.burst, the move
 * (apply) at events.hit, the turn ending and the enemy free `timed.end` / `timed.free` ticks after the hit.
 * Nothing is derived: no wait, no wait for the party to be idle.
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').EnemyMove} move
 * @param {Character | undefined} target
 * @param {{ burst?: number, hit: number }} events
 * @param {{ end: number, free: number, targetFree?: number }} timed
 */
function startTimed(battle, enemy, move, target, events, timed) {
  const { held } = move;
  enemy.busyUntil = events.hit + timed.free;
  if (held.rolls && events.burst !== undefined) {
    const { count = 0, run } = held.rolls;
    battle.queueEvent(events.burst, enemy, (b) => {
      if (run) run(b.rng);
      enemy.bulkRolls = Array.from({ length: count }, () => b.rng.next().rand);
    });
  }
  queueHitRolls(battle, enemy, held, events.hit);
  queueDamageStep(battle, enemy, move, events.hit, target);
  // the stored target's hit reaction keeps it busy this long after the hit (when the move declares it)
  if (target && timed.targetFree !== undefined)
    target.busyUntil = Math.max(target.busyUntil, events.hit + timed.targetFree);
  battle.turn.hold = { end: events.hit + timed.end, gate: held.gate };
  if (held.script) {
    const { at, pick, branches, heapMoves } = held.script;
    const enemyIdx = battle.indexOf(enemy);
    // (the script's roll counts from the move's earliest start, the tick after the choice: a recorded hit holds no wait)
    battle.queueEvent(battle.turn.tick + 1 + at, enemy, (b) => {
      const self = /** @type {Enemy} */ (b.combatants[enemyIdx]);
      self.scriptPick = pick(cDiv(b.rng.next().rand * 100, 0x7fff));
      // (the heap: the branch's effect starts a frame before the roll, in the frame numbering of the recordings where a tick's frame is tick + 2)
      if (heapMoves)
        b.heap?.enemyMove(self.key, heapMoves[self.scriptPick], {
          tick: b.turn.tick + 1,
          slot: 0,
          poisoned: b.party.combatants.map((c) => !!c.status[STATUS.POISON]),
        });
      const { end, gate, free } = branches[self.scriptPick];
      self.busyUntil = events.hit + free;
      b.turn.hold = { end: events.hit + end, gate };
    });
  }
}

/**
 * A held move whose own script rolls once and so decides its length (HeldTiming.script with `hit`, the Wyvern's breath, ASK 118): the roll at t0 + `at` picks the branch, whose
 * heap move starts there, and the hit comes `hit[branch]` ticks after t0, the turn's end, gate and the enemy's free from it as in startTimed. Until the roll the turn is held open.
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').EnemyMove} move
 * @param {Character} [target]
 */
function startScripted(battle, enemy, move, target) {
  const { held } = move;
  const { at, pick, branches, heapMoves, hit } = /** @type {NonNullable<typeof held.script>} */ (
    held.script
  );
  const t0 = battle.turn.tick;
  const enemyIdx = battle.indexOf(enemy);
  enemy.busyUntil = Infinity;
  battle.turn.hold = { end: Infinity, gate: held.gate };
  battle.queueEvent(t0 + at, enemy, (b) => {
    const self = /** @type {Enemy} */ (b.combatants[enemyIdx]);
    self.scriptPick = pick(cDiv(b.rng.next().rand * 100, 0x7fff));
    // (the heap: the branch's effect starts a frame before the roll, as in startTimed)
    if (heapMoves)
      b.heap?.enemyMove(self.key, heapMoves[self.scriptPick], {
        tick: b.turn.tick + 1,
        slot: 0,
        poisoned: b.party.combatants.map((c) => !!c.status[STATUS.POISON]),
      });
    const at = t0 + /** @type {number[]} */ (hit)[self.scriptPick];
    const { end, gate, free } = branches[self.scriptPick];
    queueDamageStep(b, self, move, at, target);
    self.busyUntil = at + free;
    b.turn.hold = { end: at + end, gate };
  });
}

/**
 * Starts a held move's script battle tick.
 * @param {Battle} battle
 * @param {Enemy} enemy
 * @param {import('./EnemyAI.js').EnemyMove} move
 * @param {Character} [target]
 */
export function startHeld(battle, enemy, move, target) {
  const { held } = move;
  const t0 = battle.turn.tick;
  if (held.script?.hit) return startScripted(battle, enemy, move, target);
  if (!move.heapAtApply)
    battle.heap?.enemyMove(enemy.key, move.name, {
      target: target && battle.party.combatants.indexOf(target) + 1,
      round: battle.turn_count,
      rng: battle.rng,
      tick: t0,
      order: battle.party.combatants.map((c) => c.key),
      before: battle.party.combatants.filter((c) => c.acted).length,
      dead: battle.party.combatants.some((c) => c.outOfFight),
      poisoned: battle.party.combatants.map((c) => !!c.status[STATUS.POISON]),
      reels: enemy.reelShown,
      particles: enemy.particleRolls,
    });
  const idle = held.idleTimer ? battle.idleTimer(enemy, t0) : 0;
  const { end, free } = held;
  if (end === undefined || free === undefined)
    throw new Error(`${move.name}: no end or free to start on`);
  enemy.busyUntil = t0 + free + idle;
  if (target && held.targetFree)
    target.busyUntil = Math.max(target.busyUntil, t0 + held.targetFree);
  if (held.partyBusy) {
    const { from, free } = held.partyBusy;
    battle.queueEvent(t0 + from, enemy, (b) => {
      for (const c of b.party.combatants)
        if (!c.outOfFight) c.busyUntil = Math.max(c.busyUntil, t0 + free);
    });
  }
  if (held.rolls) {
    const { count = 0, run } = held.rolls;
    battle.queueEvent(t0 + held.rolls.at + idle, enemy, (b) => {
      if (run) run(b.rng);
      // (the values are kept: the Siren Special's wrapper objects start at their roll's angle)
      enemy.bulkRolls = Array.from({ length: count }, () => b.rng.next().rand);
    });
  }
  if (held.damage !== undefined) {
    // (the effect's sprite rolls before the damage roll, from the default damage tick as from the recorded hit: the Sunshine's 16 rolls, ASK 140: the six damage rolls of its recorded rounds follow them)
    queueHitRolls(battle, enemy, held, t0 + held.damage + idle);
    queueDamageStep(battle, enemy, move, t0 + held.damage + idle, target);
  }
  battle.turn.hold = { end: t0 + end + idle, gate: held.gate };
}

/**
 * One tick of a Holly Spirit's Command walk (holly_spirit_continuation, phase 1): the enemies in index
 * order, each one that hasn't acted, isn't busy and is in the fight runs its own AI. An AI that has
 * nothing to do yet (a scan with no acceptor) leaves the walk going to the next enemy in the same tick, a
 * skip too (it is marked acted); one that attacks, flees or starts its own command takes the tick and
 * is marked acted. Its action runs on this tick like one from its own turn, without that turn's
 * hold or gate.
 * @param {Battle} battle
 * @returns {boolean} whether some enemy took the tick
 */
export function commandWalkTick(battle) {
  const tick = battle.turn.tick;
  for (const enemy of battle.enemies.combatants) {
    if (enemy.acted || enemy.outOfFight || enemy.isBusy(tick)) continue;
    const choice = enemy.selectAction({
      party: battle.party,
      enemies: battle.enemies,
      rng: battle.rng,
      tick,
      turn_count: battle.turn_count,
    });
    switch (choice.action) {
      case ACTION_TYPES.UNDETERMINED:
        continue;
      case ACTION_TYPES.NOTHING:
        battle.record(LOG_TYPES.SKIP, enemy);
        enemy.setActed(true);
        continue;
      case ACTION_TYPES.ATTACK:
        enemy.setActed(true);
        resolveEnemyAttack(battle, enemy, choice.target, true);
        return true;
      case ACTION_TYPES.ABILITY: {
        const { move, target } = choice;
        enemy.setActed(true);
        battle.record(LOG_TYPES.CAST, enemy, target, { detail: move.name });
        if (move.strike) resolveEnemyStrike(battle, enemy, move, target, true);
        // a command script of its own (a back-row Spirit's): nothing else happens in the sim
        return true;
      }
      default:
        throw new Error(`${enemy.name}: unhandled AI result ${JSON.stringify(choice)}`);
    }
  }
  return false;
}
