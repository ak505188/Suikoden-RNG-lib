import { ATTACK_RESULT } from './Actions.js';
import { LOG_TYPES } from './ActionLog.js';
import { cDiv } from '../../util/math.js';
import { ATTACK_TIMING_CONSTANTS } from './AttackTimingConstants.js';
import { RUNES } from '../Magic/Runes.js';
import { STATUS } from '../Constants.js';
import { CRIT_MULT, NO_MULT } from './DamageMultiplier.js';

/** @typedef {import('./Battle.js').AttackParticipant} AttackParticipant */
/** @typedef {import('./Battle.js').AttackRoll} AttackRoll */
/** @typedef {import('./Battle.js').AttackTiming} AttackTiming */
/** @typedef {import('./Battle.js').Character} Character */
/** @typedef {import('./Battle.js').default} Battle */
/** @typedef {import('./Combatant.js').default} Combatant */
/** @typedef {import('./Battle.js').EventFn} EventFn */

/**
 * Everything a basic attack does after its hit / crit rolls at t0 (battle tick):
 * busy windows, the damage roll(s) and effect flags, for either side.
 * @param {Battle} battle
 * @param {AttackParticipant} attacker
 * @param {AttackParticipant} target
 * @param {ATTACK_RESULT} result
 * @param {Character | null} [cover] - an ally taking battle hit for the target (findCoverTarget)
 * @param {AttackRoll[] | null} [rolls] - the rolls behind `result`, for the log
 * @param {boolean} [commanded] - the attack is a Beast Commander's order to a Flying Squirrel: a script of its
 *   own, started in the commander's turn, so it doesn't release that turn's hold
 */
export function applyAttackResult(
  battle,
  attacker,
  target,
  result,
  cover = null,
  rolls = null,
  commanded = false,
) {
  battle.record(
    LOG_TYPES.ATTACK,
    attacker,
    target,
    rolls ? { detail: result, rolls } : { detail: result },
  );
  const a = attacker.attackTiming;
  // A recorded resolve tick (Battle.attackResolve: the Larvae's, whose script start follows the menu-dependent idle cycle)
  // moves the whole script: t0 is then the tick its own clock reads as its start
  const resolve = a.recordedResolve
    ? battle.attackResolve(/** @type {import('./Enemy.js').default} */ (attacker))
    : undefined;
  const t0 = resolve === undefined ? battle.turn.tick : resolve - a.damage;
  const primed = (target.fx & 0x2) !== 0; // it dodged or attacked earlier this round
  // The attacker's script sets its primed flag (0x2) at the impact frame, hit or miss, and it stays
  // set until the round ends (BizHawk state logs; opcode 26). A counter clears it (both sides).
  attacker.fx = result === ATTACK_RESULT.COUNTERED ? 0 : 0x2;
  attacker.busyUntil = t0 + a.free;
  if (a.recover == null) throw new Error(`${a.name}: recover timing unknown`);
  attacker.attackUntil = t0 + a.recover;
  if (result === ATTACK_RESULT.CRIT) battle.turn.holdFlag = true; // battle_check_crit_and_branch
  // a throw: the first other enemy in the fight and not busy is the thrown partner (the AI picked the throw on that test), busy while it flies
  const partnerBusy = /** @type {import('./EnemyAttackTimings.js').EnemyAttackTiming} */ (a)
    .partnerBusy;
  if (partnerBusy && 'speciesFlags' in attacker) {
    const partner = battle.enemies.combatants.find(
      (e) => e !== attacker && !e.outOfFight && !e.isBusy(t0),
    );
    if (partner) {
      const { at, until } = partnerBusy;
      const partnerIdx = battle.indexOf(partner);
      battle.queueAnimationEvent(t0 + at, partner, (b) => {
        const thrown = b.combatants[partnerIdx];
        thrown.busyUntil = Math.max(thrown.busyUntil, t0 + until);
      });
    }
  }

  switch (result) {
    case ATTACK_RESULT.HIT:
    case ATTACK_RESULT.CRIT: {
      const damageTick = t0 + a.damage;
      if (cover) {
        applyCoveredHit(battle, attacker, target, cover, damageTick);
        break;
      }
      const reaction = attacker.reactionFrames(target); // null: battle attack doesn't mark its target busy
      if (reaction !== null) target.busyUntil = Math.max(target.busyUntil, damageTick + reaction);
      const sub = a.subActorReaction;
      if (sub)
        battle.requestReaction(damageTick + sub.request, target, {
          busy: sub.busy,
          hold: sub.hold,
          // (a landed status builds an icon for the monster that has one: the heap is told)
          onTake:
            sub.status &&
            reactionStatusRoll(sub.status, (b) =>
              b.heap?.statusIcon(/** @type {import('./Enemy.js').default} */ (attacker).key, {
                dispatchTick: t0,
                member: b.party.combatants.indexOf(/** @type {Character} */ (target)),
              }),
            ),
        });
      const attackerIdx = battle.indexOf(attacker),
        targetIdx = battle.indexOf(target);
      const mult = result === ATTACK_RESULT.CRIT ? CRIT_MULT : NO_MULT;
      battle.queueEvent(damageTick, attacker, (b) => {
        const tgt = b.combatants[targetIdx];
        // the hit effect's spark (the heap model, if there is one): a party member's blow on a monster
        if (/** @type {Character} */ (attacker).key !== undefined && 'speciesFlags' in tgt)
          b.heap?.partyHit({
            member: b.party.combatants.indexOf(/** @type {Character} */ (attacker)),
            enemyKey: /** @type {import('./Enemy.js').default} */ (tgt).key,
            character: /** @type {Character} */ (attacker).key,
            rosterId: /** @type {Character} */ (attacker).rosterId,
            position: /** @type {import('./Enemy.js').default} */ (tgt).position,
            crit: result === ATTACK_RESULT.CRIT,
            start: t0,
            tick: damageTick,
          });
        tgt.takeDamage(
          /** @type {AttackParticipant} */ (b.combatants[attackerIdx]).calcAttackDamage(
            tgt,
            b.rng,
            mult,
          ),
        );
        // a party blow that kills a monster while others stay: its death script's block (the heap model, if there is one)
        if (
          /** @type {Character} */ (attacker).key !== undefined &&
          'speciesFlags' in tgt &&
          tgt.HP - tgt.pendingDamage <= 0 &&
          b.enemies.combatants.some((e) => e !== tgt && e.isValidCombatant)
        )
          b.heap?.enemyDeath({
            enemyKey: /** @type {import('./Enemy.js').default} */ (tgt).key,
            character: /** @type {Character} */ (attacker).key,
            tick: damageTick,
          });
      });
      queueReactionStatus(battle, a, damageTick, target, attacker, t0);
      break;
    }
    case ATTACK_RESULT.MISSED: {
      // The target plays its own dodge instead of the attacker's reaction
      attacker.busyUntil = t0 + (a.missFree ?? a.free);
      target.busyUntil = Math.max(target.busyUntil, t0 + dodgeFrames(battle, a, target));
      target.fx |= 0x2; // its dodge sets 0x2 on itself
      // the plain miss builds its effect at the miss moment (the heap model, if there is one); its setup's rolls come 2 ticks later, which the model needs for the words
      const dodgeRolls = target.attackTiming.dodge?.rolls;
      /** @type {((b: import('./Battle.js').default, rolls?: number[]) => void) | undefined} */
      let heapMiss;
      if (
        battle.heap &&
        a.dodgePoint != null &&
        'speciesFlags' in target &&
        /** @type {Character} */ (attacker).key !== undefined
      ) {
        const member = battle.party.combatants.indexOf(/** @type {Character} */ (attacker));
        const enemyKey = /** @type {import('./Enemy.js').default} */ (target).key;
        const character = /** @type {Character} */ (attacker).key;
        const tick = t0 + a.dodgePoint;
        heapMiss = (b, rolls) =>
          b.heap?.partyMiss({ member, enemyKey, character, start: t0, tick, rolls });
        if (!dodgeRolls) battle.queueEvent(tick, attacker, (b) => heapMiss?.(b));
      }
      if (dodgeRolls && a.dodgePoint != null) {
        const { count } = dodgeRolls;
        battle.queueEvent(t0 + a.dodgePoint + dodgeRolls.at, target, (b) => {
          const rolls = Array.from({ length: count }, () => b.rng.next().rand);
          heapMiss?.(b, rolls);
        });
      }
      break;
    }
    case ATTACK_RESULT.COUNTERED: {
      // The target dodges, then strikes back: calc_damage(target, attacker) mid-turn, run on
      // the target's own continuation (so it's the event's owner)
      const c = target.attackTiming.counter;
      if (!c) throw new Error(`${target.name}: counter timing unknown`);
      if (a.dodgePoint == null || a.recover == null)
        throw new Error(`${a.name}: counter timing unknown`);
      const roll = primed
        ? a.dodgePoint + c.primed
        : Math.max(a.dodgePoint + c.afterPoint, a.damage + c.afterDamage);
      const recovery = a.free - a.recover; // < 0: its attack script clears its own busy (Assassin)
      attacker.busyUntil = recovery < 0 ? t0 + a.free : t0 + roll + c.attackerDelay + recovery;
      attacker.attackUntil = t0 + roll + c.attackerDelay; // its recover waits for the counter
      target.busyUntil = Math.max(target.busyUntil, t0 + roll + c.free);
      target.fx = 0; // its dodge sets 0x2, then the counter steps clear it
      const attackerIdx = battle.indexOf(attacker),
        targetIdx = battle.indexOf(target);
      battle.queueEvent(t0 + roll, target, (b) => {
        const atk = b.combatants[attackerIdx];
        // a party member countered by a monster: the counter's spark on the member (the heap model, if there is one)
        if (
          /** @type {Character} */ (atk).key !== undefined &&
          'speciesFlags' in b.combatants[targetIdx]
        )
          b.heap?.partyCountered({
            member: b.party.combatants.indexOf(/** @type {Character} */ (atk)),
            enemyKey: /** @type {import('./Enemy.js').default} */ (b.combatants[targetIdx]).key,
            tick: t0 + roll,
          });
        // a monster countered by a party member: the blow's hit spark on the monster (the heap model, if there is one)
        if ('speciesFlags' in atk)
          b.heap?.enemyCountered(/** @type {import('./Enemy.js').default} */ (atk).key, {
            tick: t0 + roll,
          });
        atk.takeDamage(
          /** @type {AttackParticipant} */ (b.combatants[targetIdx]).calcAttackDamage(atk, b.rng),
        );
      });
      // The counter is the counterer's own attack: its hit reaction's status roll comes with it (the Holly
      // Spirit's Balloon, 2 ticks after the damage in the recording). Only a reaction with a status is
      // modelled here: whether a counter takes a sub-actor slot otherwise isn't recorded.
      const sub = target.attackTiming.subActorReaction;
      if (sub?.status)
        battle.requestReaction(t0 + roll + sub.request, attacker, {
          busy: sub.busy,
          hold: sub.hold,
          onTake: reactionStatusRoll(sub.status),
        });
      break;
    }
  }
  // The attacker's own status roll (the Rabbit Bird's self-sleep), whatever the attack's outcome
  const self = a.selfStatus;
  if (self) {
    const attackerIdx = battle.indexOf(attacker);
    battle.queueAnimationEvent(t0 + self.at, attacker, (b) => {
      const roll = cDiv(b.rng.next().rand * 100, 0x7fff) % 100;
      const me = b.combatants[attackerIdx];
      if (roll < self.below || me.outOfFight) return;
      /** @type {Record<string, unknown>} */ (me.status)[self.status] = true;
      if (self.status === STATUS.SLEEP) me.setActed(true);
    });
  }
  // Every recover script releases COPY_ACTOR's hold on its frame 0 (anim opcode 9), on any path
  if (!commanded)
    battle.turn.releaseAt = a.release !== undefined ? t0 + a.release : attacker.attackUntil;
  if (a.projectile) {
    const { at, hold, missHold } = a.projectile;
    const held =
      result === ATTACK_RESULT.MISSED || result === ATTACK_RESULT.COUNTERED
        ? (missHold ?? hold)
        : hold;
    battle.queueAnimationEvent(t0 + at, attacker, (b) => {
      b.takeSubActor();
      b.releaseSubActor(b.turn.tick + held);
    });
  }
}

/**
 * An attacker's reaction status roll (EnemyAttackTiming.reactionStatus), if it has one: anim
 * opcode 40 in its hit reaction, which plays on `victim` (the target, or the ally covering it).
 * Party owner -> lands on roll < chance. In the damage tick's animation pass, in the victim's own
 * update, so before its death check: a lethal hit still rolls.
 * @param {Battle} battle
 * @param {AttackTiming} a
 * @param {number} damageTick
 * @param {Combatant} victim
 * @param {Combatant} [attacker] - with `t0` (the tick the attack started on): a status the roll lands is told to the heap (the monster's status icon)
 * @param {number} [t0]
 */
export function queueReactionStatus(battle, a, damageTick, victim, attacker, t0) {
  const rs = a.reactionStatus;
  if (!rs) return;
  const victimIdx = battle.indexOf(victim);
  battle.queueAnimationEvent(damageTick + (rs.delay ?? 0), victim, (b) => {
    const v = /** @type {Character} */ (b.combatants[victimIdx]);
    if (v.rune?.id === RUNES.TURTLE.id) return; // Turtle Rune: no roll
    const roll = cDiv(b.rng.next().rand * 100, 0x7fff) % 100;
    // On/off statuses (Poison); a counted one (Balloon) would need its own amount here
    if (roll < rs.chance && !v.status[rs.status]) {
      /** @type {Record<string, unknown>} */ (v.status)[rs.status] = true;
      if (rs.status === STATUS.SLEEP) v.setActed(true); // asleep: out of the turn-order poll from now on
      if (attacker && t0 !== undefined)
        b.heap?.statusIcon(/** @type {import('./Enemy.js').default} */ (attacker).key, {
          dispatchTick: t0,
          member: b.party.combatants.indexOf(/** @type {Character} */ (v)),
        });
    }
    for (const more of rs.also ?? []) reactionStatusRoll(more)(b, v);
  });
}

/**
 * A status roll the hit reaction spends when it takes its sub-actor slot (the Squirrel's, anim opcode 40
 * in its slot-2 script, like reactionStatus but in the sub-actor's own update): the same roll and the
 * same Turtle Rune exception. A member out of the fight spends the roll and takes no status.
 * @param {{ status: import('../Constants.js').Status, chance: number }} rs
 * @param {(b: Battle) => void} [onLanded] - called when the roll landed the status (or a stage of a counted one)
 * @returns {(b: Battle, victim: Combatant) => void}
 */
export function reactionStatusRoll(rs, onLanded) {
  return (b, victim) => {
    const v = /** @type {Character} */ (victim);
    if (v.rune?.id === RUNES.TURTLE.id) return;
    const roll = cDiv(b.rng.next().rand * 100, 0x7fff) % 100;
    // After the roll, not before: the roll is spent either way (Bats' recordings count it, and
    // whether the game rolls for a dead victim isn't known), but a member out of the fight takes
    // no status. Bats' Poison rolls 21 ticks after the hit; a member it killed is dead by then.
    if (v.outOfFight) return;
    const status = /** @type {Record<string, unknown>} */ (v.status);
    // a counted status (Balloon) escalates a stage per landing; the others are on or off
    if (roll < rs.chance && typeof status[rs.status] === 'number') {
      status[rs.status] = Number(status[rs.status]) + 1;
      onLanded?.(b);
    } else if (roll < rs.chance && !status[rs.status]) {
      status[rs.status] = true;
      if (rs.status === STATUS.SLEEP) v.setActed(true); // asleep: out of the turn-order poll from now on
      onLanded?.(b);
    }
  };
}

/**
 * A hit taken by a cover ally (battle_check_counter_attack, then apply_covered_attack_damage
 * 0x800f5e90). The attacker's animation still plays at the original target, and both it and the
 * ally are busy from t0. At the damage tick the ally takes calc_damage(attacker, ally) (its own
 * DEF and Defend; no hit roll, so it can't dodge or counter) and the attacker's reaction, so any
 * reaction status too; the target takes nothing. The ally is free after the attacker's reaction on
 * it. The target's 0x8016c2b4 polls the ally's busy byte in its own animation-pass update and is
 * free 10 frames after it sees the ally free: coverTargetAfterAlly (11) after the ally's FINAL
 * free, so if the ally is attacked again first, the target waits for that hit too. Live-confirmed
 * (3Mosquito1Ant.State, 42 covers); a target at a higher index than its ally is walker-only.
 * @param {Battle} battle
 * @param {AttackParticipant} attacker
 * @param {AttackParticipant} target
 * @param {Character} ally
 * @param {number} damageTick
 */
export function applyCoveredHit(battle, attacker, target, ally, damageTick) {
  battle.record(LOG_TYPES.COVER, ally, target);
  const reaction = attacker.reactionFrames(ally) ?? 0;
  ally.busyUntil = Math.max(ally.busyUntil, damageTick + reaction);
  target.busyUntil = Infinity; // until the poll below sees the ally free

  const attackerIdx = battle.indexOf(attacker),
    allyIdx = battle.indexOf(ally),
    targetIdx = battle.indexOf(target);
  battle.queueEvent(damageTick, attacker, (b) => {
    const al = b.combatants[allyIdx];
    al.takeDamage(
      /** @type {AttackParticipant} */ (b.combatants[attackerIdx]).calcAttackDamage(al, b.rng),
    );
  });
  queueReactionStatus(
    battle,
    attacker.attackTiming,
    damageTick,
    ally,
    attacker,
    damageTick - attacker.attackTiming.damage,
  );

  const afterAlly = ATTACK_TIMING_CONSTANTS.coverTargetAfterAlly;
  /** @type {EventFn} */
  const poll = (b) => {
    const al = b.combatants[allyIdx],
      tgt = b.combatants[targetIdx],
      tick = b.turn.tick;
    // A lower-index ally has already had battle frame's update, so its busy may have cleared now
    const allyFree = al.busyUntil < tick || (al.busyUntil === tick && allyIdx < targetIdx);
    if (allyFree) {
      tgt.busyUntil = tick + afterAlly - 1;
      return;
    }
    // An ally who is a cover target herself waits at Infinity until her own poll frees her: the
    // game reads her busy byte every frame (cover script 0x8016c2b4, opcode 44, mask 9), so this
    // poll follows her a frame at a time instead of parking at Infinity. Live (5 Bandits, RNG count
    // 18248): the Hero is covered by Cleo at t380, Cleo by Pahn at t489; Cleo frees at t607, the
    // Hero at t618 (+11), the round ends at t824.
    const next =
      al.busyUntil === Infinity
        ? tick + 1
        : Math.max(tick + 1, allyIdx < targetIdx ? al.busyUntil : al.busyUntil + 1);
    b.queueAnimationEvent(next, tgt, poll);
  };
  battle.queueAnimationEvent(
    ally.busyUntil === Infinity ? Math.max(damageTick, battle.turn.tick) + 1 : ally.busyUntil,
    target,
    poll,
  );
}

/**
 * A missed basic attack: t0 -> the frame the target's own dodge script (table slot 3) stops
 * being busy.
 * @param {Battle} battle
 * @param {AttackTiming} attackerTiming
 * @param {AttackParticipant} target
 * @returns {number}
 */
export function dodgeFrames(battle, attackerTiming, target) {
  const { dodge } = target.attackTiming;
  if (!dodge) throw new Error(`${target.name}: dodge timing unknown`);
  if (attackerTiming.dodgePoint == null || attackerTiming.recover == null)
    throw new Error(`${attackerTiming.name}: miss timing unknown`);
  const afterPoint = attackerTiming.dodgePoint + dodge.afterPoint;
  // afterRecover null: battle dodge doesn't wait for the attacker to finish (FurFur, BonBon)
  if (dodge.afterRecover === null) return afterPoint;
  return Math.max(afterPoint, attackerTiming.recover + dodge.afterRecover);
}
