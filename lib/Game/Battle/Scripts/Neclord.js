import { CHARACTER_KEYS, ENEMY_KEYS } from '../../Keys.js';
import { ELEMENTAL_RESISTANCES, ELEMENTS } from '../../Constants.js';
import { LOG_TYPES } from '../ActionLog.js';
import { DISPATCH_STATUS } from '../BattleConstants.js';
import BattleScript from './BattleScript.js';

/** @typedef {import('../Battle.js').default} Battle */
/** @typedef {import('../Combatant.js').default} Combatant */
/** @typedef {import('../Enemy.js').default} Enemy */

/**
 * Neclord's Castle (the winnable fight, ve3.bin; enemy_profiles/neclord_ve3/ in the HUD repo, ASK 64 / 65).
 *
 * Neclord's monster record makes him untouchable: every elemental affinity byte is 3 (zero damage), species
 * bit 15 gives a plain miss to a party Attack (no RNG) and bit 14 immunity to instant death (Deadly
 * Fingertips, Hell). Soul Eater's Dark damage skips the table and lands. Enemies.js already has all of
 * that; this script is the strip.
 *
 * Viktor's first turn is a scripted special instead of his chosen action (hook 0x800151f4, called through
 * battle+0x1334 for every actor and returning -1 for Viktor; the hook clears itself, so it only ever runs
 * once, at his FIRST turn, whatever round that is and whether or not Neclord has moved). His place in the
 * turn order is plain SPD. From his turn start:
 *   +1    64 rand() in one burst (the effect's setup), nothing else rolls
 *   +224  his busy clears
 *   +354  the record is rewritten: Fire/Water/Earth/Lightning/Wind resist, Resurrection weak, bit 15
 *         cleared (Attacks hit normally), bit 14 kept. 354 ticks in 8 of 8 recordings.
 *   +357  the next actor
 * No HP or status write, and no pending action is consumed.
 * UNVERIFIED: the roll gate after the special (1 used; the next actor came 357 ticks after the start),
 * Neclord's hit reactions during it (busy 8, not modelled), and a Viktor who is asleep or dead on his turn.
 */

/** Viktor's turn start -> the effect's setup rolls */
export const SPECIAL_ROLL_AT = 1;
export const SPECIAL_ROLLS = 64;
/** His turn start -> his busy clears */
export const SPECIAL_BUSY = 224;
/** His turn start -> the record is rewritten */
export const STRIP_AT = 354;
/** His turn start -> the turn ends (the cleanup frees are at +355) */
export const SPECIAL_END = 355;
/** The roll gate it sets as it ends (unmeasured) */
export const SPECIAL_GATE = 1;

/** Neclord's record after the strip: elements 0-4 resist, element 5 (Resurrection) weak */
export const STRIPPED_ELEMENTS = /** @type {const} */ ({
  [ELEMENTS.FIRE]: ELEMENTAL_RESISTANCES.RESISTANT,
  [ELEMENTS.WATER]: ELEMENTAL_RESISTANCES.RESISTANT,
  [ELEMENTS.EARTH]: ELEMENTAL_RESISTANCES.RESISTANT,
  [ELEMENTS.LIGHTNING]: ELEMENTAL_RESISTANCES.RESISTANT,
  [ELEMENTS.WIND]: ELEMENTAL_RESISTANCES.RESISTANT,
  [ELEMENTS.RESURRECTION]: ELEMENTAL_RESISTANCES.WEAK,
  [ELEMENTS.DARK]: ELEMENTAL_RESISTANCES.INVULNERABLE, // Soul Eater skips the table anyway
});

export default class NeclordScript extends BattleScript {
  constructor() {
    super();
    /** Viktor's special has started (the hook cleared itself) */
    this.specialStarted = false;
    /** The tick it started, -1 before */
    this.specialTick = -1;
  }

  /** @returns {NeclordScript} an independent copy, for Battle.clone */
  clone() {
    const copy = new NeclordScript();
    copy.specialStarted = this.specialStarted;
    copy.specialTick = this.specialTick;
    copy.fightEnding = this.fightEnding;
    return copy;
  }

  /** @param {Battle} battle @returns {Enemy | undefined} */
  neclord(battle) {
    return /** @type {Enemy | undefined} */ (
      battle.enemies.combatants.find((c) => c.key === ENEMY_KEYS.NECLORD)
    );
  }

  /**
   * Viktor's first dispatch starts the special and holds his turn until it ends.
   * @param {Battle} battle @param {Combatant} combatant
   */
  dispatch(battle, combatant) {
    if (this.specialStarted) return null;
    if (/** @type {{ key?: string }} */ (combatant).key !== CHARACTER_KEYS.VIKTOR) return null;
    const neclord = this.neclord(battle);
    if (!neclord) return null;

    const t0 = battle.turn.tick;
    this.specialStarted = true;
    this.specialTick = t0;
    battle.record(LOG_TYPES.CAST, combatant, neclord, { detail: "Viktor's special" });
    combatant.busyUntil = t0 + SPECIAL_BUSY;
    battle.queueEvent(t0 + SPECIAL_ROLL_AT, combatant, (b) => {
      const rolls = Array.from({ length: SPECIAL_ROLLS }, () => b.rng.next().rand);
      // the heap: the special's 131 allocations start with this tick (its first, the 80 / 52 / 40 / 40 particle groups, which the rolls place)
      b.heap?.enemyMove(neclord.key, 'ViktorSpecial', {
        // (the heap's tick: the special's first allocation is the turn roll's tick + 1 in every recording (ASK 80: hook turn F103, 116-byte block F104), the dispatch the battle runs it at is + 2)
        tick: t0 - 1,
        slot: b.enemies.combatants.indexOf(neclord),
        bulkRolls: rolls,
      });
    });
    const neclordIdx = battle.indexOf(neclord);
    battle.queueEvent(t0 + STRIP_AT, combatant, (b) => {
      const n = /** @type {Enemy} */ (b.combatants[neclordIdx]);
      n.elements = { ...STRIPPED_ELEMENTS };
      n.speciesFlags = { ...n.speciesFlags, forceMissOnHit: false };
      n.recordStripped = true;
    });
    battle.turn.hold = { end: t0 + SPECIAL_END, gate: SPECIAL_GATE };
    return { status: DISPATCH_STATUS.PENDING };
  }
}
