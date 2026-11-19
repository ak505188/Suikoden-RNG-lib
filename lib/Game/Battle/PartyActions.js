import { ACTION_TYPES, ATTACK_RESULT } from './Actions.js';
import { SIDE, STATUS, TARGET } from '../Constants.js';
import { applySpell, isValidAllyTarget, spellRand } from '../Magic/Behavior.js';
import { magicUnite } from '../Magic/MagicUnites.js';
import { spellLag } from '../Magic/SpellLag.js';
import { DISPATCH_STATUS } from './BattleConstants.js';
import { LOG_TYPES } from './ActionLog.js';
import { UNITES } from '../Unites.js';
import { ENEMY_KEYS, UNITE_KEYS } from '../Keys.js';
import { cDiv } from '../../util/math.js';
import { ITEMS } from '../Items.js';
import { ITEM_EFFECTS } from '../ItemEffects.js';
import { ITEM_DONE_OFFSETS, ITEM_EFFECT_CONSTANTS } from './ItemTimings.js';
import { UNITE_SCHEDULES } from './UniteSchedules.js';

/** The Unites whose timing is not modelled yet, and why (every other one replays its recorded schedule); none now */
const UNITE_UNSUPPORTED = /** @type {Record<string, string>} */ ({});
import { COMMAND_RUNE_TIMINGS } from './CommandRuneTimings.js';
import { RUNE_TYPES, RUNES } from '../Magic/Runes.js';
import { applyAttackResult } from './AttackResolution.js';

/** @typedef {import('./Battle.js').Character} Character */
/** @typedef {import('./Battle.js').DispatchResult} DispatchResult */
/** @typedef {import('./Battle.js').Enemy} Enemy */
/** @typedef {import('./Battle.js').default} Battle */
/** @typedef {import('./Battle.js').EventFn} EventFn */

/**
 *
 * @param {Battle} battle
 * @param {Character} character @returns {DispatchResult}
 */
export function dispatchPlayer(battle, character) {
  switch (character.action.type) {
    case ACTION_TYPES.ATTACK:
      return resolvePartyAttack(battle, character);
    case ACTION_TYPES.RUNE:
      return resolvePartyRune(battle, character);
    case ACTION_TYPES.UNITE:
      return resolvePartyUnite(battle, character);
    case ACTION_TYPES.ITEM:
      return resolvePartyItem(battle, character);
    case ACTION_TYPES.DEFERRED:
      throw new Error(`${character.name}'s action is deferred: chooseAction before dispatching it`);
    default: // Defend, or an invalid action
      battle.record(LOG_TYPES.DEFEND, character);
      return { status: DISPATCH_STATUS.DONE, gate: 0 };
  }
}

/** The statuses that show an icon (a block the monsters' status rolls build) */
/** the statuses a monster's roll draws an icon for (VfxHeap.statusIcons) */
export const ICON_STATUSES = [STATUS.POISON, STATUS.BALLOON, STATUS.BUCKET, STATUS.SILENCE];

/**
 * How many status icons a member holds: one per Poison, Bucket and Silence, one per Balloon stage (ASK 130: a second Balloon landing builds a second icon set, and each Needle use frees one).
 * @param {import('./Combatant.js').default} c
 * @returns {number}
 */
export const iconCount = (c) =>
  ICON_STATUSES.reduce(
    (n, s) =>
      n +
      (s === STATUS.BALLOON ? Number(/** @type {any} */ (c.status)[s]) || 0 : c.status[s] ? 1 : 0),
    0,
  );

/** @param {Battle} battle @returns {number[]} how many icons each party member holds */
function statusIcons(battle) {
  return battle.party.combatants.map(iconCount);
}

/**
 * The heap hears of every status icon a party spell or item cured (the icon's blocks are freed then).
 * @param {Battle} battle
 * @param {number[]} before - statusIcons before the effect
 * @param {{ exact?: boolean, late?: number }} [when] - `exact`: the cure's clear and free are recorded (ASK 112 / 124); `late`: ticks from the effect to the clear
 */
function noteCuredIcons(battle, before, { exact = false, late = 0 } = {}) {
  statusIcons(battle).forEach((n, member) => {
    if (n < before[member])
      battle.heap?.statusCured(member, before[member] - n, {
        tick: battle.turn.tick + late,
        exact,
      });
  });
}

/**
 * A party member's Rune spell. Party spell damage uses no RNG; spellRand makes the spell's own
 * rand() calls.
 * TODO: retargeting a dead single target (ASK 138: a single-target spell on an invalid target returns -1, or retargets to a ready enemy, by its target type; which spells are which is not mapped).
 * @param {Battle} battle
 * @param {Character} character
 * @returns {DispatchResult}
 */
export function resolvePartyRune(battle, character) {
  if (character.rune.type === RUNE_TYPES.COMMAND) return resolvePartyCommandRune(battle, character);
  const level = character.action.slot ?? 0;
  let spell = character.rune.spells[level];
  if (!spell)
    throw new Error(`${character.name}: no spell in ${character.rune.name} slot ${level}`);
  if (!battle.hasSpellUnlocked(character, level))
    throw new Error(
      `${character.name}: ${spell.name} is not unlocked (${battle.soulEaterLevels} Soul Eater levels)`,
    );
  const unite = level === 3 ? findMagicUnite(battle, character, spell) : null;
  if (unite) spell = unite.spell;
  /** @type {Character | Enemy | null} */
  let target = null;
  if (spell.side === SIDE.ALLY) {
    if (spell.target !== TARGET.AOE) {
      // An ally spell's target is a party index, omitted meaning the caster, like an item's. An invalid
      // target (already dead) makes the caster Defend with no MP spent, as for an item. UNVERIFIED for spells.
      target =
        battle.party.combatants[
          character.action.target ?? battle.party.combatants.indexOf(character)
        ];
      if (!target || !isValidAllyTarget(spell, /** @type {Character} */ (target))) {
        battle.record(LOG_TYPES.DEFEND, character, target ?? null, {
          detail: `${spell.name}: no target`,
        });
        return { status: DISPATCH_STATUS.DONE, gate: 0 };
      }
    }
  } else {
    // battle_select_special_ability (ASK 138): a spell on the enemy side needs a living enemy: whole-side spells read the living-enemy count, single-target ones fail on an invalid target or retarget to a ready one,
    // and with none left (every enemy fled or died before this turn: the six Holly Boys do) all three return -1. The turn then resolves as a no-op: no MP spent, nothing cast, no busy byte.
    if (battle.enemies.combatants.every((e) => e.outOfFight)) {
      battle.record(LOG_TYPES.DEFEND, character, null, { detail: `${spell.name}: no enemy left` });
      return { status: DISPATCH_STATUS.DONE, gate: 0 };
    }
    target = battle.enemies.combatants[character.action.target ?? 0];
  }
  character.spendMP(level);
  if (unite) {
    unite.partner.spendMP(3);
    unite.partner.setActed(true);
  }
  battle.record(LOG_TYPES.CAST, character, spell.target === TARGET.AOE ? null : target, {
    detail: unite ? `${spell.name} (with ${unite.partner.name})` : spell.name,
  });
  const casterIdx = battle.indexOf(character),
    targetIdx = target ? battle.indexOf(target) : -1;
  return battle.castMagic(
    character,
    (b) => {
      spellRand({
        spell,
        rng: b.rng,
        party: b.party,
        enemies: b.enemies,
        heap: b.heap,
        tick: b.turn.tick,
        casters: unite ? 2 : 1,
      });
      const downed = b.party.combatants.filter((c) => c.knockedOut);
      const icons = statusIcons(b);
      const applied = applySpell({
        actor: /** @type {Character} */ (b.combatants[casterIdx]),
        spell,
        target: targetIdx >= 0 ? b.combatants[targetIdx] : undefined,
        party: b.party,
        enemies: b.enemies,
        rng: b.rng,
      });
      if (!applied) throw new Error(`${spell.name}: effect not implemented`);
      // (Healing Wind clears at the effect's tick; Drops of Kindness at the end of its machine, one tick later, where the turn ends: ASK 112; the party-wide cures 3 ticks after theirs: ASK 124,
      // Spell.cureAfter. The icons are freed one tick after the clear in every case: Water Dragon's "+3 frames" are a half-rate stretch of its machine, every other frame a lag frame)
      noteCuredIcons(b, icons, { exact: true, late: spell.cureAfter ?? 0 });
      downed
        .filter((c) => !c.knockedOut)
        .forEach((c) => b.record(LOG_TYPES.REVIVE, null, c, { detail: spell.name }));
    },
    spell.frames,
    spell.tail,
    spell.burst?.at,
    spellLag(spell),
  );
}

/**
 * battle_check_magic_unite (0x800f5398), run as a caster resolves a Lv4 (slot 4) spell: the partner is
 * the first other party member, in index order, whose turn is still unused and who queued a Lv4 Rune
 * spell that pairs with battle one. UNVERIFIED: the game has no validity check on the partner; here
 * a dead one never matches (its turn is already used), nor one with no Lv4 charge left.
 * @param {Battle} battle
 * @param {Character} caster @param {import('../Magic/Spells.js').Spell} spell the caster's own Lv4 spell
 * @returns {{ partner: Character, spell: import('../Magic/Spells.js').Spell } | null}
 */
export function findMagicUnite(battle, caster, spell) {
  for (const partner of battle.party.combatants) {
    if (partner === caster || partner.acted) continue;
    const { action } = partner;
    if (
      action?.type !== ACTION_TYPES.RUNE ||
      action.slot !== 3 ||
      partner.rune.type !== RUNE_TYPES.MAGIC
    )
      continue;
    const partnerSpell = partner.rune.spells?.[3];
    if (!partnerSpell || !(partner.MP[3] > 0)) continue;
    const combo = magicUnite(spell, partnerSpell);
    if (combo) return { partner, spell: combo };
  }
  return null;
}

/**
 * battle_select_unite_attack (0x800f5790), on whichever participant's turn comes first. Polled
 * every tick until it succeeds or fails; neither path rolls RNG.
 *   - anyone busy, either side: wait
 *   - any participant invalid (dead, fled, HP - pending < 0): the Defend fallback. ActionType
 *     stays Unite, so no Defend halving battle round; each partner fails the same way on its own
 *     turn.
 *   - all enemies: none left -> fail. One enemy: an invalid target is retargeted to the first
 *     enemy still in the fight with HP - pending > 0, none -> fail.
 *   - otherwise the handler starts next tick (S), and holds the turn loop until it ends.
 * @param {Battle} battle
 * @param {Character} character
 * @returns {DispatchResult}
 */
export function resolvePartyUnite(battle, character) {
  if (battle.areAnyCombatantsBusy())
    return { status: DISPATCH_STATUS.PENDING, until: battle.allIdleAt() };

  const { uniteKey } = character.action;
  /** @type {import('../Unites.js').Unite} */
  const def = UNITES[uniteKey];
  const participants = def.participants.map((key) =>
    battle.party.combatants.find((c) => c.key === key),
  );
  const fail = () => {
    battle.record(LOG_TYPES.DEFEND, character, null, { detail: `${def.name} failed` });
    // (the heap: a failed Unite plays nothing, the participants' turns are Defends)
    battle.heap?.partyActionNothing({ type: ACTION_TYPES.UNITE });
    return { status: DISPATCH_STATUS.DONE, gate: 0 };
  };
  if (participants.some((p) => !p?.isValidCombatant)) return fail();

  /** @type {Enemy | null} */
  let target = null;
  if (def.target === TARGET.AOE) {
    if (!battle.enemies.combatants.some((e) => e.isValidCombatant)) return fail();
  } else {
    target = battle.enemies.combatants[character.action.target ?? 0];
    if (!target?.isValidCombatant) {
      target = battle.enemies.combatants.find((e) => !e.outOfFight && e.HP - e.pendingDamage > 0);
      if (!target) return fail();
      battle.record(LOG_TYPES.RETARGET, character, target);
    }
  }

  const schedule = UNITE_SCHEDULES[uniteKey];
  if (!schedule || UNITE_UNSUPPORTED[uniteKey])
    throw new Error(`${def.name}: ${UNITE_UNSUPPORTED[uniteKey] ?? 'timing unknown'}`);
  if (schedule.damage.some(([, rolls]) => rolls !== participants.length))
    throw new Error(`${def.name}: damage rolls per enemy differ from the participants`);

  battle.record(LOG_TYPES.UNITE, character, target, { detail: def.name });
  battle.turn.unite = {
    def,
    uniteKey,
    schedule,
    start: battle.turn.tick + 1,
    initiator: character,
    participants,
    target,
    hit: false,
  };
  return { status: DISPATCH_STATUS.PENDING };
}

/**
 * A Unite's participant gets the Unbalanced status on this tick, and its icon is built on it (the heap model, if there is one).
 * @param {Battle} battle
 * @param {Character} character
 */
function uniteUnbalance(battle, character) {
  character.unbalance();
  battle.heap?.uniteIcon({
    member: battle.party.combatants.indexOf(character),
    tick: battle.turn.tick,
  });
}

/**
 * A participant's Unbalanced roll in a Unite's own script (animation opcode 40): one rand(), and no roll and no status for a Turtle Rune wearer.
 * @param {Battle} battle
 * @param {Character} roller
 */
function rollUnbalance(battle, roller) {
  if (roller.rune?.id === RUNES.TURTLE.id) return;
  battle.rng.next();
  uniteUnbalance(battle, roller);
}

/**
 * The participant who rolls the Unite's Unbalanced status (the Unites whose `unbalances.roll` is set).
 * @param {import('./TurnState.js').UniteRun} u
 * @returns {Character}
 */
function unbalanceRoller(u) {
  const key = /** @type {NonNullable<typeof u.def.unbalances>} */ (u.def.unbalances).who[0];
  return u.participants[u.def.participants.indexOf(key)];
}

/**
 * S, the tick the handler starts: unite_gather_participants uses up every participant's turn and clears their effect flags; each is busy until its recorded busy clear (its Unite script, then the return
 * script). The plan of the Unites that follow the enemies is made here.
 * @param {Battle} battle
 * @param {import('./TurnState.js').UniteRun} u
 */
function startUnite(battle, u) {
  // the Unite's blocks come and go in this handler (the heap model, if there is one)
  battle.heap?.partyUnite({
    uniteKey: u.uniteKey,
    member: battle.party.combatants.indexOf(u.initiator),
    tick: battle.turn.tick,
    participants: u.participants.length,
    initiator: u.initiator.key,
  });
  const plan = planUnite(battle, u);
  u.plan = plan;
  u.participants.forEach((p, k) => {
    p.setActed(true);
    p.fx = 0;
    const planned = plan.busyUntil;
    const clear =
      (Array.isArray(planned) ? planned[k] : planned) ?? u.schedule.participants[k].busyClear;
    if (clear !== null)
      p.busyUntil =
        u.start + clear + (plan.shift ?? 0) + (u.schedule.delay ?? 0) + (plan.delay ?? 0);
  });
  // A roll that comes from the participant's own script after the handler has ended (Pahn's in the Beat'em Up, S + 394, ASK 108; he wears no Turtle Rune there)
  const { unbalances } = u.def;
  if (unbalances?.roll && unbalances.at !== undefined) {
    const rollerIdx = battle.indexOf(unbalanceRoller(u));
    battle.queueEvent(u.start + unbalances.at, u.initiator, (b) =>
      rollUnbalance(b, /** @type {Character} */ (b.combatants[rollerIdx])),
    );
  }
}

/**
 * The Unite handler, from S until the frame it ends, replaying the recorded schedule of the Unite (UniteSchedules.js, frames from S):
 *   S: `startUnite`.
 *   the damage frame: one calc_damage per participant, in def order, per target (every living enemy, in enemy order, for an AoE Unite); target.pending += trunc(sum * mult). No hit, crit,
 *     counter or cover roll. The frame is fixed per Unite, or the initiator's impact + 1 for the Unites whose damage fires on the initiator's impact. The target plays its reaction.
 *   the other rand() calls of the handler (a participant's Unbalanced roll) on their frames; the end: the gate is left unchanged. Participants may still be walking back.
 * @param {Battle} battle
 * @returns {DispatchResult}
 */
export function continueUnite(battle) {
  const u = battle.turn.unite;
  const t = battle.turn.tick - u.start;
  if (t === 0) startUnite(battle, u);
  const { schedule } = u;
  const plan = /** @type {NonNullable<typeof u.plan>} */ (u.plan);
  // (the Unites whose effect loads first start their choreography `delay` ticks after S: the Beauty Unites, the Warrior and the Couple 12, the Blacksmiths 1)
  const delay = (schedule.delay ?? 0) + (plan.delay ?? 0);

  // the handler's rolls on their frames (Beauty's particles and the enemies' Sleep, a participant's Unbalanced roll)
  for (const e of plan.rolls) if (e.frame + delay === t) runUniteRoll(battle, u, e);
  if (u.def.unbalances?.roll)
    for (const [frame] of schedule.other)
      if (frame + delay === t) rollUnbalance(battle, unbalanceRoller(u));
  // the damage events
  const initiatorIdx = u.participants.indexOf(u.initiator);
  const hits = (
    plan.hits ?? [{ frame: damageFrame(u, schedule, initiatorIdx), targets: null }]
  ).map((h) => ({ ...h, frame: h.frame + delay }));
  for (const hit of hits.filter((h) => h.frame === t)) uniteHit(battle, u, hit.targets, hit.frame);

  const end = (plan.end ?? schedule.end ?? 0) + delay;
  if (t === end) {
    endUnite(battle, u);
    return { status: DISPATCH_STATUS.DONE };
  }
  // Nothing happens between these frames
  const next = Math.min(
    ...[
      0,
      ...hits.map((h) => h.frame),
      ...plan.rolls.map((e) => e.frame + delay),
      ...schedule.other.map(([f]) => f + delay),
      end,
    ].filter((x) => x > t),
  );
  return { status: DISPATCH_STATUS.PENDING, until: u.start + next };
}

/**
 * One of the Unite's damage events: every target (the enemies of the hit, else the Unite's, else every living enemy) takes the participants' summed calc_damage, and busies until its reaction ends.
 * @param {Battle} battle @param {import('./TurnState.js').UniteRun} u
 * @param {number[] | null} targetIdxs - the combatant indices the plan names, if it does
 * @param {number} frame - the hit's frame from S, with the Unite's `delay`
 */
function uniteHit(battle, u, targetIdxs, frame) {
  const { schedule } = u;
  const plan = /** @type {NonNullable<typeof u.plan>} */ (u.plan);
  const delay = (schedule.delay ?? 0) + (plan.delay ?? 0);
  const initiatorIdx = u.participants.indexOf(u.initiator);
  const targets = targetIdxs
    ? targetIdxs.map((i) => /** @type {Enemy} */ (battle.combatants[i]))
    : u.target
      ? [u.target]
      : battle.enemies.combatants.filter((e) => e.isValidCombatant);
  const mult10 = Math.round(u.def.mult * 10);
  const participantIdx = u.participants.map((p) => battle.indexOf(p));
  // (a Unite that fires on its initiator's impact is recorded with one initiator: the other's hit, and the reaction after it, come at its own impact)
  const delta =
    u.def.trigger.on === 'initiatorImpact'
      ? damageFrame(u, schedule, initiatorIdx) - schedule.damage[0][0]
      : 0;
  const reactionEnd =
    Math.max(0, ...schedule.reactions.map(([, end]) => end - (plan.reactionFrom ?? 0))) +
    delta +
    delay;
  for (const target of targets) {
    const reactionEndTick =
      u.start + (plan.reactionFrom === undefined ? reactionEnd : frame + PER_HIT_REACTION);
    target.busyUntil = Math.max(target.busyUntil, reactionEndTick);
    const targetIdx = battle.indexOf(target);
    // Owned by the initiator: it runs in step 2 with any other damage due battle tick
    battle.queueEvent(battle.turn.tick, u.initiator, (b) => {
      const tgt = /** @type {Enemy} */ (b.combatants[targetIdx]);
      const sum = participantIdx.reduce(
        (total, i) =>
          total + /** @type {Character} */ (b.combatants[i]).calcAttackDamage(tgt, b.rng),
        0,
      );
      tgt.takeDamage(Math.trunc((sum * mult10) / 10));
      const killed = tgt.HP - tgt.pendingDamage <= 0;
      // a Unite that kills a monster while others stay: its death script's block, as for a party blow (the heap model, if there is one; ASK 121: Fisherman, Pretty Girl, Flash on two Kobolds)
      if (
        reactionEndTick > u.start &&
        killed &&
        b.enemies.combatants.some((e) => e !== tgt && e.isValidCombatant)
      ) {
        b.heap?.enemyDeath({
          enemyKey: tgt.key,
          character: u.initiator.key,
          tick: b.turn.tick,
          // (the death script's block comes when the target's reaction ends: Fisherman 103, Pretty Girl 276, Flash 245 ticks after S)
          at: reactionEndTick,
        });
        b.heap?.uniteDeath({ at: reactionEndTick });
      }
    });
  }
}

/**
 * The handler's last frame: an always-applied Unbalanced (Fisherman, Wild Arrow, Flash) lands when the participant's own script ends, the tick before its busy clears (ASK 121: Fisherman S + 141, Flash
 * S + 283 / 284; its icon is built on the same tick); the status is not read before the next round. Its roll is drawn even though it always lands, as the Command Rune's is: one value per participant at the frame its own script ends
 * (ASK 132: U19 F222 / F234, U20 both at F234, the Flash's three).
 * @param {Battle} battle @param {import('./TurnState.js').UniteRun} u
 */
function endUnite(battle, u) {
  if (!u.def.unbalances?.roll)
    for (const key of u.def.unbalances?.who ?? []) {
      const participant = u.participants[u.def.participants.indexOf(key)];
      const idx = battle.indexOf(participant);
      battle.queueEvent(Math.max(participant.busyUntil - 1, battle.turn.tick), u.initiator, (b) => {
        b.rng.next();
        uniteUnbalance(b, /** @type {Character} */ (b.combatants[idx]));
      });
    }
  battle.turn.unite = null;
}

/** The frame of a single damage event: the initiator's impact + 1 for the Unites that fire on it, else the recorded one */
function damageFrame(u, schedule, initiatorIdx) {
  const { trigger } = u.def;
  if (trigger.on === 'initiatorImpact')
    return (schedule.participants[initiatorIdx].impact ?? 0) + 1;
  // the Flash's timer runs from the initiator's own impact (Liukan 191 -> 208, Kai 192 -> 209: ASK 109, 14 of 14 runs)
  if (trigger.on === 'timer' && trigger.afterInitiatorImpact !== undefined)
    return (schedule.participants[initiatorIdx].impact ?? 0) + trigger.afterInitiatorImpact;
  return schedule.damage[0][0];
}

/** How long a monster's reaction to one of Master Pupil's hits takes (the plans with a `reactionFrom`) */
const PER_HIT_REACTION = 36;

/**
 * Martial Arts (ASK 108): each participant's cue takes the next enemy not yet taken, else the participant is done a frame later; every enemy is hit `hitAfter` after the last participant is done,
 * and the handler ends `endAfter` later, as everyone's busy clears.
 */
const MARTIAL_ARTS = {
  cues: [
    { who: 0, first: 48, period: 236 },
    { who: 1, first: 52, period: 240 },
    { who: 2, first: 48, period: 235 },
  ],
  hitAfter: 140,
  endAfter: 60,
};

/**
 * Master Pupil (ASK 122, 123, 131): the two participants' cues each take the next enemy of the list made at S and hit it `hitAfter` ticks later, else the participant is done. Kai's cue is 47 and
 * McDohl's 53, as the recorded schedule has them: the def's participants are McDohl, then Kai; `who` is the index. Each participant is busy until its own cue is done + `busyAfter`, in the def's order
 * (McDohl 217, Kai 213 on two Kobolds; the mixed and fast recordings clear McDohl at S + 216 and Kai at S + 212). They were swapped: McDohl was free first and the Kobold's scan took him. The handler
 * ends the tick before the next actor's turn roll, which comes 41 after the last cue is done (the boss recording S + 208, three enemies 327, six 446).
 */
const MASTER_PUPIL = {
  cues: [
    { who: 1, first: 47, period: 119, hitAfter: 95 },
    { who: 0, first: 53, period: 117, hitAfter: 93 },
  ],
  busyAfter: 46,
  endAfter: 40,
};

/**
 * The cue queue of a Unite that hits its enemies one participant at a time: the participant whose cue comes first (the earlier in the list on a tie) takes the next enemy and its next cue is a period
 * later; once every enemy is taken, a cue ends its participant, done a frame after it.
 * @template {{ who: number, first: number, period: number }} C
 * @param {readonly C[]} cues @param {number} enemies - how many are to be taken
 * @returns {{ takes: { cue: C, at: number }[], done: number[] }} `takes`: the cue that took each enemy, in enemy order, and the frame it came at; `done`: the frame each participant is done, by `who`
 */
function runCues(cues, enemies) {
  let open = cues.map((cue) => ({ cue, at: cue.first }));
  /** @type {{ cue: C, at: number }[]} */
  const takes = [];
  /** @type {number[]} */
  const done = [];
  while (open.length) {
    const next = open.reduce((a, b) => (b.at < a.at ? b : a));
    if (takes.length < enemies) {
      takes.push({ cue: next.cue, at: next.at });
      next.at += next.cue.period;
    } else {
      done[next.cue.who] = next.at + 1;
      open = open.filter((c) => c !== next);
    }
  }
  return { takes, done };
}

/**
 * The Unites whose timing follows the enemies (ASK 108): each one's plan, made at S from the living enemies.
 * @param {Battle} battle @param {import('./TurnState.js').UniteRun} u
 * @returns {{ hits: { frame: number, targets: number[] | null }[] | null, rolls: { frame: number, kind: string, count?: number }[], end: number | null, busyUntil: number | number[] | null, reactionFrom?: number, shift?: number, delay?: number }}
 */
function planUnite(battle, u) {
  const schedule = u.schedule;
  const enemies = battle.enemies.combatants.filter((e) => e.isValidCombatant);
  const idx = (/** @type {Enemy[]} */ list) => list.map((e) => battle.indexOf(e));
  const none = { hits: null, rolls: [], end: null, busyUntil: null };
  switch (u.uniteKey) {
    case UNITE_KEYS.BEAUTY_VALERIA:
    case UNITE_KEYS.BEAUTY_SONYA: {
      // 30 particles roll 5 times at S; a particle whose first roll (rand % 32) is 30 or 31 skips the first re-randomisation burst, so the 90 re-randomisations
      // (3 rolls each) of the three bursts come to 90 - those; then every living enemy rolls Sleep, and the damage frame comes (the 116 / 118 / 119 sphere calls of the recordings)
      return {
        ...none,
        rolls: [
          { frame: 0, kind: 'particles' },
          { frame: 160, kind: 'bursts' },
          { frame: 291, kind: 'sleep' },
        ],
      };
    }
    case UNITE_KEYS.TRICKSTER: {
      // the sweep starts at x 0 and drops 8 a tick after the 64-tick first phase: each enemy is hit on the first tick it has passed, 163 + floor(-home x / 8)
      const hits = enemies
        .map((e) => ({
          e,
          frame: 163 + Math.floor(-(e.homeX ?? (e.position <= 3 ? -88 : -188)) / 8),
        }))
        .sort((a, b) => a.frame - b.frame || battle.indexOf(a.e) - battle.indexOf(b.e))
        .map(({ e, frame }) => ({ frame, targets: idx([e]) }));
      return { ...none, hits, end: schedule.end };
    }
    case UNITE_KEYS.MARTIAL_ARTS: {
      const { done } = runCues(MARTIAL_ARTS.cues, enemies.length);
      const hit = Math.max(...done) + MARTIAL_ARTS.hitAfter;
      return {
        ...none,
        hits: [{ frame: hit, targets: null }],
        end: hit + MARTIAL_ARTS.endAfter,
        busyUntil: hit + MARTIAL_ARTS.endAfter,
      };
    }
    case UNITE_KEYS.MASTER_PUPIL: {
      const { takes, done } = runCues(MASTER_PUPIL.cues, enemies.length);
      const hits = takes
        .map(({ cue, at }, k) => ({ frame: at + cue.hitAfter, targets: idx([enemies[k]]) }))
        .sort((a, b) => a.frame - b.frame);
      return {
        ...none,
        hits,
        end: Math.max(...done) + MASTER_PUPIL.endAfter,
        busyUntil: done.map((d) => d + MASTER_PUPIL.busyAfter),
        reactionFrom: 0,
      };
    }
    case UNITE_KEYS.FLASH: {
      // everything after the damage moves with it (the initiator's impact): the recorded schedule is the boss's, Kai's (209)
      const delta =
        damageFrame(u, schedule, u.participants.indexOf(u.initiator)) - schedule.damage[0][0];
      return {
        ...none,
        busyUntil: null,
        end: (schedule.end ?? 0) + delta,
        shift: delta,
      };
    }
    default:
      return none;
  }
}

/**
 * One of the handler's own rolls (see planUnite).
 * @param {Battle} battle @param {import('./TurnState.js').UniteRun} u @param {{ frame: number, kind: string, count?: number }} e
 */
function runUniteRoll(battle, u, e) {
  if (e.kind === 'particles') {
    // (30 particles, 5 rolls each; the first is rand() % 32)
    let skipping = 0;
    for (let i = 0; i < 150; i++) {
      const r = battle.rng.next().rand;
      if (i % 5 === 0 && r % 32 >= 30) skipping++;
    }
    u.burstRolls = 3 * (90 - skipping);
  } else if (e.kind === 'bursts') {
    for (let i = 0; i < (u.burstRolls ?? 0); i++) battle.rng.next();
  } else if (e.kind === 'sleep') {
    // every living enemy's reaction rolls Sleep: it lands at roll >= 30 (70%), with no immunity check on this branch (ASK 108)
    for (const enemy of battle.enemies.combatants.filter((x) => x.isValidCombatant)) {
      const roll = cDiv(battle.rng.next().rand * 100, 0x7fff) % 100;
      if (roll >= 30) /** @type {Record<string, unknown>} */ (enemy.status)[STATUS.SLEEP] = true;
    }
  }
}

/**
 * A Command rune (the Rune command, AbilitySlot 0; no MP or charge cost). Starts on the tick it
 * resolves (t0, the ActionTag flip) and holds the turn until timing.end, leaving the gate
 * unchanged. Damage: calc_damage * mult on the target's own +0x50 step, so the target owns the
 * event. No hit or crit roll.
 * @param {Battle} battle
 * @param {Character} character
 * @returns {DispatchResult}
 */
export function resolvePartyCommandRune(battle, character) {
  const { rune } = character;
  const def = rune.command;
  const timing = COMMAND_RUNE_TIMINGS[rune.id];
  if (!def || !timing) throw new Error(`${character.name}: ${rune.name} Rune not implemented`);
  if (def.target !== TARGET.ANY)
    throw new Error(`${rune.name}: targeting ${def.target} not implemented`);
  if (def.unbalances && timing.unbalanceRoll == null)
    throw new Error(`${rune.name}: Unbalanced roll timing unknown`);

  if (battle.areAnyCombatantsBusy())
    return { status: DISPATCH_STATUS.PENDING, until: battle.allIdleAt() };

  let target = battle.enemies.combatants[character.action.target ?? 0];
  if (!target?.isValidCombatant) {
    target = battle.enemies.combatants.find((e) => !e.outOfFight && e.HP - e.pendingDamage > 0); // battle_find_first_ready_enemy
    if (!target) {
      battle.record(LOG_TYPES.DEFEND, character, null, { detail: `${rune.name} Rune: no target` });
      return { status: DISPATCH_STATUS.DONE, gate: 0 };
    }
    battle.record(LOG_TYPES.RETARGET, character, target);
  }

  battle.record(LOG_TYPES.CAST, character, target, { detail: `${rune.name} Rune` });
  const S = battle.turn.tick + (timing.start ?? 0);
  const userIdx = battle.indexOf(character),
    targetIdx = battle.indexOf(target);
  /** @type {EventFn} */
  const goBusy = (b) => {
    const tgt = b.combatants[targetIdx];
    b.combatants[userIdx].busyUntil = S + timing.free;
    tgt.busyUntil = Math.max(tgt.busyUntil, S + timing.targetFree);
  };
  // Going busy after t0 happens in the cast entry on S; nothing else runs on battle side before then
  if (S === battle.turn.tick) goBusy(battle);
  else battle.queueEvent(S, character, goBusy);

  const mult = { mul: Math.round(def.mult * 10), div: 10 };
  battle.queueEvent(
    S + timing.damage,
    target,
    (b) => {
      const tgt = /** @type {Enemy} */ (b.combatants[targetIdx]);
      const user = /** @type {Character} */ (b.combatants[userIdx]);
      tgt.takeDamage(user.calcAttackDamage(tgt, b.rng, mult));
    },
    character,
  );
  // the rune's recorded heap events, from S (ASK 125: Pahn's Boar Rune)
  battle.heap?.partyCommandRune({
    runeId: rune.id,
    member: battle.party.combatants.indexOf(character),
    tick: S,
  });
  if (def.unbalances) {
    battle.queueAnimationEvent(S + timing.unbalanceRoll, character, (b) => {
      b.rng.next(); // chance 100: always lands
      // (the status icon is built on the roll's tick, ASK 125: S + 344)
      uniteUnbalance(b, /** @type {Character} */ (b.combatants[userIdx]));
    });
  }
  battle.turn.hold = { end: S + timing.end };
  return { status: DISPATCH_STATUS.PENDING };
}

/**
 * battle_execute_enemy_attack (named backwards in Ghidra): a party member's basic Attack.
 * Runs every tick until it returns DONE.
 * @param {Battle} battle
 * @param {Character} character
 * @returns {DispatchResult}
 */
export function resolvePartyAttack(battle, character) {
  const tick = battle.turn.tick;
  const target = battle.enemies.combatants[character.action.target ?? 0];

  // Queued target gone: retarget to the first valid enemy in combatant order (no range or
  // row check, no RNG). The attack runs against it on the next tick.
  if (!target?.isValidCombatant) {
    const retarget = battle.enemies.combatants.findIndex((enemy) => enemy.isValidCombatant);
    if (retarget === -1) return { status: DISPATCH_STATUS.DONE, gate: 0 }; // BizHawk, Golem: the next roll comes on the next tick, not 10 later
    character.action = { ...character.action, target: retarget };
    battle.record(LOG_TYPES.RETARGET, character, battle.enemies.combatants[retarget]);
    return { status: DISPATCH_STATUS.PENDING };
  }

  // Busy, or about to die from pending damage: wait (no RNG). The attacker keeps waiting on a
  // dying target until it's out of the fight, then retargets.
  if (!target.isReadyTarget(tick))
    return { status: DISPATCH_STATUS.PENDING, until: battle.readyAt(target) };

  // t0: hit and crit rolls now, everything else later
  const rolls = battle.logging ? [] : null;
  const result = character.calcAttackResult(target, battle.rng, rolls);
  applyAttackResult(battle, character, target, result, null, rolls);
  // the hit effect's blocks (the heap model, if there is one)
  battle.heap?.partyAction({
    member: battle.party.combatants.indexOf(character),
    type: ACTION_TYPES.ATTACK,
    tick,
    targetSlot: battle.combatants.indexOf(target),
    enemyKey: /** @type {import('./Enemy.js').default} */ (target).key,
    crit: result === ATTACK_RESULT.CRIT,
    outcome:
      result === ATTACK_RESULT.MISSED
        ? 'Missed'
        : result === ATTACK_RESULT.COUNTERED
          ? 'Countered'
          : undefined,
    // the blow that ends the fight: no enemy move allocates in this round (the heap model's call order is the game's only then)
    endsFight:
      !battle.secondFormAtRoundStart &&
      battle.enemies.combatants.every((enemy) => !enemy.isValidCombatant),
  });
  return { status: DISPATCH_STATUS.DONE, gate: battle.freeWillGate };
}

/**
 * battle_try_special_attack: a party member uses an item from their own inventory. The menu
 * only offers items they hold, so a plan naming one they don't have (e.g. already used up on
 * an earlier turn) is invalid. `action.target` is a party index; omitted means the user.
 * Polled each tick until it resolves (R), then the turn is held until R + the user's itemDone and
 * ends with the gate unchanged. No RNG.
 * @param {Battle} battle
 * @param {Character} character
 * @returns {DispatchResult}
 */
export function resolvePartyItem(battle, character) {
  const { itemKey } = character.action;
  if (!itemKey || !character.inventory.canUseInBattle(itemKey)) {
    throw new Error(`${character.name} can't use ${itemKey ?? 'no item'} in battle`);
  }
  const effect = ITEM_EFFECTS[itemKey];
  if (!effect) throw new Error(`${itemKey}: item effect not implemented`);
  const name = ITEMS[itemKey].name;
  const tick = battle.turn.tick;

  // battle_check_all_combatants_idle: wait, no RNG
  if (battle.areAnyCombatantsBusy())
    return { status: DISPATCH_STATUS.PENDING, until: battle.allIdleAt() };

  /** @type {Character[]} */
  let targets;
  /** @type {Character | null} */
  let target = null;
  if (effect.target === TARGET.AOE) {
    targets = battle.party.combatants.filter((c) => c.isValidCombatant);
  } else {
    target =
      battle.party.combatants[
        character.action.target ?? battle.party.combatants.indexOf(character)
      ];
    // Not a valid combatant (e.g. already dead): Defend, nothing used up
    if (!target?.isValidCombatant) {
      battle.record(LOG_TYPES.DEFEND, character, target ?? null, { detail: `${name}: no target` });
      return { status: DISPATCH_STATUS.DONE, gate: 0 };
    }
    // check_combatant_alive fails (at 0 HP, death routine not run yet): wait
    if (!target.isReadyTarget(tick))
      return { status: DISPATCH_STATUS.PENDING, until: battle.readyAt(target) };
    targets = [target];
  }

  // Antitoxin and Needle on a target without the status play nothing: no busy, no cure
  // (Items.md "Battle use timing": the handlers return 0 at once). The user's own script runs to
  // its end, the ally value, self-use included.
  const { itemDone, itemUserFreeAlly } = character.attackTiming;
  const afflicted = !effect.cure || !target || !!target.status[effect.cure];

  // R: used up, the user's item-use script starts. Its length is the user's own.
  character.inventory.use(itemKey);
  battle.record(LOG_TYPES.ITEM, character, target, { detail: name });
  const allyFree = tick + itemUserFreeAlly;
  const script = itemScript(effect);
  // Dragon Seal Incense fires once everyone is idle: the user's own script is the last thing
  // running, so one tick after it ends (Items.md, handler 0x800f09f0)
  const done =
    effect.target === TARGET.AOE
      ? allyFree + ITEM_EFFECT_CONSTANTS.incenseFireAfterUserFree
      : tick + itemDone;
  character.busyUntil = afflicted && target === character ? done + script.freeAfter : allyFree;
  if (!afflicted) {
    // (the item plays nothing, so it leaves the heap as it was: ASK 110, the Needle's casts are the control's)
    battle.heap?.partyActionNothing({ type: ACTION_TYPES.ITEM });
    battle.turn.hold = { end: done };
    return { status: DISPATCH_STATUS.PENDING };
  }

  // At done: the handler starts each target's script (busy). Then the script's own steps: the HP
  // change and the cure.
  // the item's effect allocates when the handler starts the target's script (the heap model, if there is one)
  if (battle.heap && targets[0]) {
    const member = battle.party.combatants.indexOf(character);
    battle.queueEvent(
      done,
      targets[0],
      (b) =>
        b.heap?.partyAction({
          member,
          type: ACTION_TYPES.ITEM,
          itemSlot: b.itemSlots[member],
          itemKey: character.action.itemKey,
          targetKey: /** @type {Character | undefined} */ (targets[0])?.key,
          targetKeys: targets.map((t) => t.key),
          tick: b.turn.tick,
          target: character.action.target,
          crystalCore: b.enemies.combatants.some((e) => e.key === ENEMY_KEYS.CRYSTAL_CORE),
        }),
      character,
    );
  }
  for (const t of targets) {
    const targetIdx = battle.indexOf(t);
    /** @type {[number | null, EventFn][]} */
    const steps = [
      [
        0,
        (b) => {
          const tgt = b.combatants[targetIdx];
          tgt.busyUntil = Math.max(tgt.busyUntil, done + script.freeAfter);
        },
      ],
      [
        script.healAfter,
        (b) => {
          if (effect.heal) b.combatants[targetIdx].takeDamage(-effect.heal);
        },
      ],
      [
        script.cureAfter,
        (b) => {
          const { cure } = effect;
          if (!cure) return;
          const status = /** @type {Record<string, number | boolean>} */ (
            b.combatants[targetIdx].status
          );
          const icons = statusIcons(b);
          // Poison is on or off; Needle clears one Balloon stage per use
          status[cure] = cure === STATUS.BALLOON ? Math.max(0, Number(status[cure]) - 1) : false;
          // (an Antitoxin or a Needle: the icon's free comes one tick after the clear, ASK 124)
          noteCuredIcons(b, icons, { exact: true });
        },
      ],
    ];
    for (const [after, fn] of steps)
      if (after !== null) battle.queueEvent(done + after, t, fn, character);
  }
  battle.turn.hold = { end: done };
  return { status: DISPATCH_STATUS.PENDING };
}

/**
 * What an item's script does, in frames after it starts (Items.md "Battle use timing",
 * ITEM_EFFECT_CONSTANTS, ITEM_DONE_OFFSETS).
 * @param {import('../ItemEffects.js').ItemEffect} effect
 * @returns {{ healAfter: number | null, freeAfter: number, cureAfter: number | null }}
 *   the HP change, the target's busy clearing, and the cure applying
 */
function itemScript(effect) {
  const k = ITEM_EFFECT_CONSTANTS;
  if (effect.target === TARGET.AOE) {
    // Dragon Seal Incense: Medicine's script plus one frame
    return {
      healAfter: effect.heal ? k.incenseHpChangeAfterFire : null,
      freeAfter: k.incenseMemberFreeAfterFire,
      cureAfter: null,
    };
  }
  if (effect.cure === STATUS.POISON)
    return {
      healAfter: null,
      freeAfter: k.cureAntitoxinTargetFreeAfterDone,
      cureAfter: k.cureAntitoxinStatusClearAfterDone,
    };
  if (effect.cure === STATUS.BALLOON)
    return {
      healAfter: null,
      freeAfter: k.cureNeedleTargetFreeAfterDone,
      cureAfter: k.cureNeedleStatusClearAfterDone,
    };
  return {
    healAfter: effect.heal ? ITEM_DONE_OFFSETS.healAfterDone : null,
    freeAfter: ITEM_DONE_OFFSETS.targetFreeAfterDone,
    cureAfter: null,
  };
}
