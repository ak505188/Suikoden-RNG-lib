/**
 * The party's blows on monsters: spark, weapon, dodge, counter and death events with their words (ASK 76 - 102).
 */

import {
  ENEMY_MOVE_ANCHORS,
  NECLORD_PARTY_MISS,
  NECLORD_HIT_SPARK_TICKS,
  CLEO_WEAPON_EFFECT,
  PARTY_EFFECT_TIMING,
} from './EnemyMoveEvents.js';
import { OT_BASE } from './SpriteRecord.js';
import {
  hitSparkWords,
  sparkKindForEntry,
  sparkLifetime,
  SINGLE_FIGHT_CAMERA,
} from './HitSpark.js';
import { SPARK_MONSTER_HIT_POINTS } from './SparkFormations.js';
import { SPARK_ENTRIES } from './SparkEntries.js';
import { weaponWords } from './WeaponEffect.js';
import {
  GROUP_RINGS_END,
  GROUP_RINGS_START,
  RING10_START,
  RING10_TICKS,
  ring10Heads,
} from './ViktorRings.js';
import { cameraAfterOp, cameraView, presetWords } from './CameraLoad.js';
import { missWords } from './WrapperEffect.js';
/**
 * The draw array of Cleo's weapon at its spawn is (draw index + spawn tick + WEAPON_PARITY) % 2, the spawn tick counted from the round's confirmed frame as the miss's h is
 * (ASK 97: CCw, MY6 and the AH2 replay all have idx0 = 0 and array 1 at an odd spawn tick, so 0). Read off three recordings, not tested through a model run of them; the AH2
 * weapon group was matched to CCw's by address, not proved from the code.
 */
const WEAPON_PARITY = 0;

/** Viktor's camera load: the op runs 90 ticks after the special's start, 32 ticks toward look (-128, 0, 0), rotation (-768, 0, 384), scale 5120, then the snap (ASK 90) */
const VIKTOR_CAMERA_OP = 90;
const VIKTOR_CAMERA_TICKS = 32;
const VIKTOR_CAMERA = { look: [-128, 0, 0], rotation: [-768, 0, 384], scale: [5120, 5120, 5120] };
/** Whether a miss whose last draw falls inside the load gets its camera words from the ease. Not recorded yet (ASK 93): off, the words stay unknown. */
const MISS_CAMERA_LOAD_VERIFIED = false;

/**
 * The monsters whose party hit spark's words are given off Neclord: the ones whose spark was recorded (ASK 98 / 99 / 101: the header and the packets' positions and depth word for word at
 * every recorded position, the hit point and the fight's sprite slot from the extractor). A hovering species (Wyvern, Holly Fairy, Hawk Man: the actor's z at the spawn is time-dependent)
 * and every monster not recorded are left out: their sparks' events are modelled, their words are unknown.
 */
const SPARK_VERIFIED = new Set([
  'KOBOLD_SWORD',
  'KOBOLD_BOW',
  'BANSHEE',
  'CLAY_DOLL',
  'DAGON',
  'DEVIL_ARMOR',
  'ELITE_SOLDIER_1',
  'NINJA',
  'RABBIT_BIRD',
  'SIREN_2',
  'HOLLY_FAIRY',
]);

/**
 * The actor z at a party hit's spark spawn (damage + 2) of a hovering monster whose hover settles at the hit (ASK 102: Holly Fairy's z ramps to -4.0015 by the damage tick, 4 of 4 runs; the
 * projection takes the floor). Wyvern keeps hovering through the hit (its z is the clock's: not given), Hawk Man was recorded only on critical hits.
 */
const SPARK_SPAWN_Z = { HOLLY_FAIRY: -5 };

/** The spark kinds drawn on the round's class camera (a normal hit); the others are struck on the fight's own camera */
const SPARK_CLASS_CAMERA = new Set(['GENERIC', 'LUC_NORMAL', 'CLEO_NORMAL']);
const SPARK_ENTRY_BY_ROSTER = new Map(
  SPARK_ENTRIES.map(([id, normal, crit]) => [id, { normal, crit }]),
);

/**
 * The kind of spark a character's hit leaves, from its roster id (undefined: not in the table or an entry whose frames are not decoded)
 * @param {number | undefined} rosterId @param {boolean} crit
 */
function sparkKindOf(rosterId, crit) {
  const entries = rosterId === undefined ? undefined : SPARK_ENTRY_BY_ROSTER.get(rosterId);
  return entries ? sparkKindForEntry(crit ? entries.crit : entries.normal, crit) : undefined;
}

/**
 * A party member's blow on a monster and what comes of it on the heap (the spark, Cleo's weapon, a dodge, a counter, a death), placed in time (README 7d.1b). VfxHeap delegates its
 * `partyHit` / `partyMiss` / `partyCountered` / `enemyDeath` here; this class reads and queues through the heap it belongs to.
 */
export class PartyEffects {
  /** @param {import('./VfxHeap.js').default} heap */
  constructor(heap) {
    this.heap = heap;
  }

  /**
   * The party hit spark's target on a monster, when its words are given: the actor home, hit point, sprite slot and clut, and the fight's camera (a critical hit zooms to another camera whose
   * words are not checked: not given).
   * @param {string} enemyKey @param {number | undefined} position - the monster's formation slot @param {boolean} crit
   * @returns {import('./HitSpark.js').SparkTarget | undefined}
   */
  sparkTarget(enemyKey, position, crit) {
    const formation = this.heap.sparkFormation;
    const home = position === undefined ? undefined : formation?.homes[position - 1];
    const hitPoint = SPARK_MONSTER_HIT_POINTS[enemyKey];
    if (crit || !SPARK_VERIFIED.has(enemyKey) || !home || !hitPoint || !formation) return undefined;
    const z = /** @type {Record<string, number>} */ (SPARK_SPAWN_Z)[enemyKey];
    return {
      home: z === undefined ? home : [home[0], home[1], z],
      hitPoint,
      tableSlot: formation.slot,
      clutRow: formation.clut,
      camera: SINGLE_FIGHT_CAMERA,
    };
  }

  /**
   * A party member's blow lands on a monster (after Viktor's strip, Neclord's blows all land): the hit builds one spark (a 52-byte header and two 80-byte arrays), 2
   * ticks after the damage, and frees it 19 ticks later (Luc's 21, Cleo's 18), the arrays first (ASK 76 / 79: every member; the footprint is the same, only the timing
   * and Cleo's weapon effect differ). The spark's words are given for Neclord (HitSpark.js) and for the monsters whose spark was recorded (sparkTarget); the others' are unknown.
   * @param {{ member: number, enemyKey: string, character?: string, rosterId?: number, position?: number, crit?: boolean, start?: number, tick: number }} hit - `position`: the monster's formation slot; `crit`: a critical hit (its own spark and camera); `start`: the attack's start tick, `tick`: the damage tick
   * @returns {boolean} whether the blow had events
   */
  partyHit({ member, enemyKey, character, rosterId, position, crit = false, start, tick }) {
    if (!this.timedTarget(enemyKey)) return false;
    // (Neclord's geometry is the words' only: another monster's spark and weapon words are not modelled, the events are)
    const neclord = enemyKey === 'NECLORD';
    const kind = sparkKindOf(rosterId, crit);
    const life = kind ? sparkLifetime(kind) : NECLORD_HIT_SPARK_TICKS.default;
    const cleo = character === 'CLEO' && start !== undefined;
    const sparkAt = tick + PARTY_EFFECT_TIMING.sparkAfterDamage;
    if (cleo) {
      // her weapon effect is built 25 ticks after the start and freed in the frame of the spark's allocation, after it
      const weaponAt = start + PARTY_EFFECT_TIMING.weaponAfterStart;
      const sparkRel = tick + PARTY_EFFECT_TIMING.sparkAfterDamage - weaponAt;
      this.heap.queueTimed({
        member,
        events: [...CLEO_WEAPON_EFFECT, 52, 80, 80, -2, -3, -1, -5, -6, -4, -8, -9, -7],
        groups: [
          [0, 6],
          [sparkRel, 3],
          [sparkRel, 6],
          [sparkRel + life, 3],
        ],
        start: weaponAt,
        enemyKey,
        words: this.joinWords(
          // (a critical hit's camera is its own: the weapon's, drawn before it, is not known then)
          neclord ? this.cleoWeaponWords(member, weaponAt, false, crit) : undefined,
          neclord ? this.partySparkWords(kind, sparkAt, 6) : undefined,
        ),
      });
      return true;
    }
    this.heap.queueTimed({
      member,
      events: [52, 80, 80, -2, -3, -1],
      groups: [
        [0, 3],
        [life, 3],
      ],
      start: sparkAt,
      enemyKey,
      words: neclord
        ? this.partySparkWords(kind, sparkAt, 0)
        : this.otherSparkWords(kind, sparkAt, enemyKey, position, crit),
    });
    return true;
  }

  /**
   * A party blow kills a monster while others stay (ASK 98 / 103, the same on every species recorded): the monster's death script builds a 4-byte block (a fade counter) 37 ticks after the
   * damage (29 after Cleo's) and frees it 92 ticks later. The block's words are not modelled: unknown. A kill that ends the fight (the victory sequence) was not recorded, and is not needed.
   * @param {{ enemyKey: string, tick: number, character?: string, at?: number }} death - `tick`: the damage tick; `at`: the tick the block is allocated on, when the killer's own timing gives it (a Unite's: the end of the
   *   target's reaction)
   * @returns {boolean} whether the death had events
   */
  enemyDeath({ enemyKey, tick, character, at }) {
    this.heap.queueTimed({
      events: [4, -1],
      groups: [
        [0, 1],
        [PARTY_EFFECT_TIMING.deathBlockLife, 1],
      ],
      start:
        at ??
        tick +
          (character === 'CLEO'
            ? PARTY_EFFECT_TIMING.deathBlockAfterCleoDamage
            : PARTY_EFFECT_TIMING.deathBlockAfterDamage),
      enemyKey,
    });
    return true;
  }

  /**
   * A monster's counter strikes back at a party member (ASK 98, Kobold): the same spark as a hit (a 52-byte header and two 80-byte arrays) on the attacker, built 2 ticks after the counter's
   * damage roll (t0 + 91 -> t0 + 93) and freed 21 ticks later (not 19), the arrays first. The words are not recorded (not dumped): unknown.
   * @param {{ member: number, enemyKey: string, tick: number }} counter - `tick`: the counter's damage roll
   */
  partyCountered({ member, enemyKey, tick }) {
    this.heap.queueTimed({
      member,
      events: [52, 80, 80, -2, -3, -1],
      groups: [
        [0, 3],
        [PARTY_EFFECT_TIMING.counterSparkLife, 3],
      ],
      start: tick + PARTY_EFFECT_TIMING.sparkAfterDamage,
      enemyKey,
    });
  }

  /**
   * Cleo's weapon effect's words (WeaponEffect.js, ASK 87 / 95: the recorded hit and miss, 47 words each): the draw array of the spawn follows from the round's draw index.
   * @param {number} member @param {number} spawn - the effect's spawn tick @param {boolean} miss @param {boolean} crit
   * @returns {((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]) | undefined}
   */
  cleoWeaponWords(member, spawn, miss, crit) {
    if (this.heap.idx0 === undefined || crit || this.heap.camera === undefined) return undefined;
    const cameraClass = this.heap.camera;
    const buffer = (this.heap.idx0 + spawn + WEAPON_PARITY) % 2;
    return (ptrs, prior) =>
      weaponWords({ cameraClass, slot: member + 1, miss, buffer, ptrs, first: 0, prior });
  }

  /**
   * Two word functions of one move's blocks, one after the other (a later word of the same block wins).
   * @param {...(((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]) | undefined)} parts
   * @returns {((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]) | undefined}
   */
  joinWords(...parts) {
    const given = parts.filter((f) => f !== undefined);
    if (given.length === 0) return undefined;
    return (ptrs, prior) =>
      given.flatMap((f) => /** @type {NonNullable<typeof f>} */ (f)(ptrs, prior));
  }

  /**
   * The words of a party hit's spark on a monster other than Neclord, when they are given (sparkTarget).
   * @param {import('./HitSpark.js').SparkKindName | undefined} kind @param {number} spawn @param {string} enemyKey @param {number | undefined} position @param {boolean} crit
   */
  otherSparkWords(kind, spawn, enemyKey, position, crit) {
    const target = this.sparkTarget(enemyKey, position, crit);
    return target ? this.partySparkWords(kind, spawn, 0, target) : undefined;
  }

  /**
   * The words a party hit's spark on Neclord leaves (HitSpark.js; ASK 81 / 82 / 83 / 91: 53 of 53 words for the normal and critical hits of the party's six, in the draw buffer of the spawn;
   * the kind follows from the character's entries, SparkEntries.js).
   * @param {import('./HitSpark.js').SparkKindName | undefined} kind @param {number} spawn - the spark's tick @param {number} first - the spark's header among the move's allocations @param {import('./HitSpark.js').SparkTarget} [target] - a monster other than Neclord (sparkTarget)
   * @returns {((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]) | undefined}
   */
  partySparkWords(kind, spawn, first, target) {
    const cameraClass = this.heap.camera;
    // (a monster other than Neclord: the recorded sparks are the generic kind's, Viktor's)
    if (target && kind !== 'GENERIC') return undefined;
    if (
      !kind ||
      this.heap.idx0 === undefined ||
      (!target && SPARK_CLASS_CAMERA.has(kind) && cameraClass === undefined)
    )
      return undefined;
    // (the party's spark takes the draw buffer the other way round from Viktor's, which uses idx0 + tick + 1: AH2, both sparks, one round start index)
    const buffer = (this.heap.idx0 + spawn) % 2;
    return (ptrs, prior) => {
      const [header, a0, a1] = [ptrs[first], ptrs[first + 1], ptrs[first + 2]];
      if (header == null || a0 == null || a1 == null) return [];
      return hitSparkWords({
        kind,
        cameraClass,
        target,
        buffer,
        header,
        arrays: [a0, a1],
        blocks: [first, first + 1, first + 2],
        prior,
      });
    };
  }

  /**
   * Whether a party hit on this monster is placed in time (partyHit, partyMiss, partyCountered: its events at the damage tick's offsets, ASK 98) rather than from the recorded footprint
   * or the effect engine at the Attack's dispatch: every monster but the ones the engine's enemy overlay is extracted for (their moves are anchored, Crystal Core).
   * @param {string} enemyKey
   */
  timedTarget(enemyKey) {
    return enemyKey === 'NECLORD' || !ENEMY_MOVE_ANCHORS[enemyKey];
  }

  /**
   * A party member's Attack on Neclord before Viktor's strip is a plain miss: at the miss moment a 20-byte block, 2 ticks later 49 blocks (the dodge's wrapper
   * effect), all freed 124 ticks after it (ASK 79: five members, the same events). Cleo's weapon effect is built 25 ticks after the start and freed 72 ticks
   * after it. The blocks' words are not modelled: unknown.
   * @param {{ member: number, enemyKey: string, character?: string, start?: number, tick: number, rolls?: number[] }} miss - `tick`: the miss moment; `rolls`: the setup's 48 rolls
   * @returns {boolean} whether the miss had events
   */
  partyMiss({ member, enemyKey, character, start, tick, rolls }) {
    const cleo = character === 'CLEO' && start !== undefined;
    if (enemyKey !== 'NECLORD') {
      // (ASK 98: a monster's own dodge builds nothing; Cleo's weapon group still comes 25 ticks after the start and goes 72 later, Banshee, no words: another geometry)
      if (!this.timedTarget(enemyKey) || !cleo) return false;
      this.queueCleoMissWeapon(member, enemyKey, /** @type {number} */ (start));
      return true;
    }
    this.heap.queueTimed({
      member,
      events: [...NECLORD_PARTY_MISS.events],
      groups: NECLORD_PARTY_MISS.ticks.map(([rel, count]) => [rel, count]),
      start: tick + NECLORD_PARTY_MISS.delay,
      enemyKey,
      words: this.partyMissWords(tick, rolls),
    });
    // (the weapon is built 25 ticks after the attack's start, hit or miss: MY6 has it 12 ticks before the miss moment, 37 - 25)
    if (cleo)
      this.queueCleoMissWeapon(
        member,
        enemyKey,
        /** @type {number} */ (start),
        this.cleoWeaponWords(
          member,
          /** @type {number} */ (start) + PARTY_EFFECT_TIMING.weaponAfterStart,
          true,
          false,
        ),
      );
    return true;
  }

  /**
   * Cleo's weapon group of a missed Attack: built 25 ticks after the attack's start, freed 47 ticks after that.
   * @param {number} member @param {string} enemyKey @param {number} start @param {ReturnType<PartyEffects['cleoWeaponWords']>} [words]
   */
  queueCleoMissWeapon(member, enemyKey, start, words) {
    this.heap.queueTimed({
      member,
      events: [...CLEO_WEAPON_EFFECT, -2, -3, -1, -5, -6, -4],
      groups: [
        [0, 6],
        [PARTY_EFFECT_TIMING.weaponMissLife, 6],
      ],
      start: start + PARTY_EFFECT_TIMING.weaponAfterStart,
      enemyKey,
      words,
    });
  }

  /**
   * The words the plain miss's blocks hold at its end (WrapperEffect.js missWords, ASK 84 part A). The packet and header words that depend on the camera are given when Viktor's
   * special has run its camera load before the miss's last draw (the load ends 130 ticks after the special's start, the last draw is 121 ticks after the miss moment): the camera is
   * Viktor's then; another case is not known.
   * @param {number} tick - the miss moment @param {number[] | undefined} rolls
   * @returns {((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]) | undefined}
   */
  partyMissWords(tick, rolls) {
    if (rolls?.length !== 48) return undefined;
    // (the draw index of the setup tick, 2 after the miss moment)
    const phi = this.heap.idx0 === undefined ? undefined : (this.heap.idx0 + tick + 2) % 2;
    return (ptrs, prior) => {
      // (the camera of the last draw (miss moment + 121) and of the draw before it: Viktor's special loads its camera 90 ticks after its start, over 32 ticks and a snap: CameraLoad.js)
      const start = this.heap.viktorStart;
      /** @type {Parameters<typeof missWords>[0]['camera']} */
      let camera = false;
      if (start !== undefined) {
        const k = tick + NECLORD_PARTY_MISS.delay + 121 - (start + VIKTOR_CAMERA_OP);
        if (k > VIKTOR_CAMERA_TICKS) camera = true;
        else if (
          MISS_CAMERA_LOAD_VERIFIED &&
          this.heap.camera !== undefined &&
          this.heap.roundEnemyMoves.size <= 1
        )
          camera = {
            last: cameraView(
              cameraAfterOp(presetWords(this.heap.camera), VIKTOR_CAMERA, VIKTOR_CAMERA_TICKS, k),
            ),
            before: cameraView(
              cameraAfterOp(
                presetWords(this.heap.camera),
                VIKTOR_CAMERA,
                VIKTOR_CAMERA_TICKS,
                k - 1,
              ),
            ),
          };
      }
      // (what drew into the ordering-table buckets before the miss's last draws: Viktor's ring10 while it runs, ASK 94; nothing when his special is not near)
      const h = tick + NECLORD_PARTY_MISS.delay;
      /** @param {number} array @param {number} slot */
      const foreign = (array, slot) => {
        if (phi === undefined) return undefined;
        const draw = h + 121 - (array === phi ? 0 : 1);
        if (start === undefined) return this.heap.roundEnemyMoves.size === 0 ? null : undefined;
        const j = draw - start;
        if (j < RING10_START || j > GROUP_RINGS_END) return null;
        if (j >= GROUP_RINGS_START) return undefined;
        const k = j - RING10_START;
        // (ring10's first tick is j = RING10_START: its tick 1 is the one after)
        if (k < 1 || k > RING10_TICKS) return undefined;
        const bucket = (slot - (OT_BASE + 0x800 * array)) / 4;
        const segment = ring10Heads(k).get(bucket);
        const viktor = this.heap.viktorPtrs;
        if (segment === undefined || !viktor) return undefined;
        // (ring10's records: the buffer of that tick is the array)
        const records = viktor[array === 0 ? 99 : 101];
        return records === null || records === undefined ? undefined : records + 12 * segment;
      };
      return missWords({ rolls, phi, camera, foreign })(ptrs, prior);
    };
  }
}
