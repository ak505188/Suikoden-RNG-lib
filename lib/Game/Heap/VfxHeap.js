import HeapModel from './HeapModel.js';
import {
  applyEvents,
  bindState,
  cloneState,
  fightMenuFrees,
  predictParticlesFrom,
  predictSoulEaterFrom,
} from './HeapPrediction.js';
import { SPELL_EVENTS } from './SpellEvents.js';
import {
  ENEMY_ATTACK_HIT,
  ENEMY_MOVE_LATE,
  ENEMY_MOVE_EVENTS,
  ENEMY_MOVE_EVENT_TICKS,
  ENEMY_START_OFFSET,
  ENEMY_STATUS_ICON,
  ENEMY_MOVE_ANCHORS,
  NECLORD_PARTY_MISS,
  NECLORD_HIT_SPARK_TICKS,
  CLEO_WEAPON_EFFECT,
  ENEMY_DEATH_BLOCK,
} from './EnemyMoveEvents.js';
import { EventSchedule } from './EventSchedule.js';
import { arenaBlocks } from './ArenaDiff.js';
import { menuObjectWrites } from './MenuObject.js';
import { ENEMY_MOVE_WORDS } from './EnemyMoveWords.js';
import { ROUND_COMMANDS } from '../Battle/Actions.js';
import { OT_BASE } from './SpriteRecord.js';
import {
  hitSparkWords,
  sparkKindForEntry,
  sparkLifetime,
  SINGLE_FIGHT_CAMERA,
} from './HitSpark.js';
import { SPARK_FORMATIONS, SPARK_MONSTER_HIT_POINTS } from './SparkFormations.js';
import { SPARK_ENTRIES } from './SparkEntries.js';
import { weaponWords } from './WeaponEffect.js';
import { MENU_RUNTIME_WORDS, MENU_VARIABLE_BLOCKS } from './MenuRuntimeWords.js';
import { menuBlockSizes, menuBuildWrites, menuParamsFromArena } from './MenuBuild.js';
import {
  GROUP_RINGS_END,
  GROUP_RINGS_START,
  RING10_START,
  RING10_TICKS,
  ring10Heads,
  viktorRingWords,
} from './ViktorRings.js';
import { windWords } from './WindStrips.js';
import { cameraAfterOp, cameraView, presetWords } from './CameraLoad.js';
import { batsContext, batsWords, missWords, viktorWords } from './WrapperEffect.js';
import { MANUAL_ROUTE_WORDS } from './MenuRouteWords.js';
import { specialEffectFrom } from './SpecialEffect.js';
import { g4Links } from './ParticleSystems.js';
import { BULK_SWAP_DISTANCE, BULK_SWAP_LINKS, BULK_SWAP_LOW } from './FastBulkSwap.js';
import { SPECIAL_LOADER_WORDS } from './SpecialLoaderWords.js';
import { ENEMY_MOVE_IMAGES } from './EnemyMoveImages.js';
import { hitChild, hitHeaders, hitPackets } from './HitEffect.js';

/** The battle struct: 13356 bytes allocated at the battle's setup, the same address in every recorded party */
const BATTLE_STRUCT = 0x80196bd0;
import { POOL_TO_END, wipeHalf, wipeRegion } from './SetupPool.js';
import { HIT_KEY_TABLES } from './HitKeyTables.js';
import { ACTION_TICKS } from './ActionTicks.js';
import { ACTION_FOOTPRINTS } from './ActionFootprints.js';
import { PARTY_ACTION_EVENTS } from './PartyActionEvents.js';
import { OTHER_SPELL_EVENTS } from './OtherSpellEvents.js';
import { drawIndex } from './ScanPrediction.js';
import { specialRolls } from './SpecialObjects.js';
import { cameraAngle } from '../Rolls.js';
import {
  AttackController,
  Engine,
  EngineMemory,
  makeSpace,
  runAttack,
  UnknownInput,
} from './Engine/EffectEngine.js';
import { CHARACTER_FILES } from './Engine/EffectData.js';
import { explosionRand, flamingArrowParticles } from '../Magic/SpellRNG/Fire.js';
import { thorRand } from '../Magic/SpellRNG/Unites.js';
import { blackShadowRand, hellRand } from '../Magic/SpellRNG/SoulEater.js';
import { glyphName, menuStream, popupPrimWords, primBuildWords, windowText } from './MenuStream.js';
import { closeMenuFrames } from './MenuClose.js';
import { applySlotWords } from './SoulEaterSlots.js';
import { applyLaunchPads, applyLaunchWords } from './AttackLaunch.js';
import { applyRingInit, applySirenRings, ringBlocks, ringKeep } from './SoulEaterRings.js';
import { BANSHEE_CAMERA } from './RingUpdate.js';
import { pushKeyInt } from '../../util/stateKey.js';
import { PACKET_SCRATCH } from './PacketScratch.js';

/** @typedef {{ member: number, type: string, slot?: number, target?: number, itemSlot?: number, tick?: number, targetSlot?: number, crit?: boolean, endsFight?: boolean, enemyKey?: string, outcome?: 'Missed' | 'Countered' }} PartyAction a non-Defend action of the party member at array position `member` (0-based) */

/** A monster's counter spark lives this many ticks (ASK 98, Kobold's) */
const COUNTER_SPARK_TICKS = 21;

/** The recorded party order of the hit key tables: the front three (and Luc); heap_attack_spawn/keys_variants 'ord' differs in 8 to 16 words */
const RECORDED_ORDER = ['MCDOHL', 'VIKTOR', 'FLIK', 'LUC'];
/** The other order recorded (heap_attack_spawn keys_variants 'ord'): Flik and Viktor swapped */
const ORD_ORDER = ['MCDOHL', 'FLIK', 'VIKTOR', 'LUC'];
/** The first draw's round frame for no failed pass: the slow party 50, the fast party 56 */
const FIRST_DRAW = { slow: 50, 'L-fire': 56 };
/** A Crystal Core Attack's first draw is this many frames after the battle tick it is dispatched on */
const TICK_TO_FRAME = 10;

/** @typedef {import('./HeapPrediction.js').HeapDump} HeapDump */
/** @typedef {import('./HeapPrediction.js').HeapState} HeapState */
/**
 * The parity of the ticks the party's actions add to a round (ACTION_TICKS), 0 when nobody does more than Defend.
 * @param {PartyAction[]} actions
 * @param {'attack' | 'special'} shape
 * @param {string[] | undefined} order - the party's member keys (the tags are in the recorded order)
 * @returns {number | undefined} undefined when an action is not in the table, or its parity depends on the seed
 */
function ownTicks(actions, shape, order) {
  let sum = 0;
  for (const action of actions) {
    if (order && !RECORDED_ORDER.every((key, i) => order[i] === key)) return undefined;
    const tag = actionTag(action, ACTION_TICKS[shape]);
    const parity =
      tag === undefined
        ? undefined
        : /** @type {Record<string, 0 | 1 | null>} */ (ACTION_TICKS[shape])[tag];
    if (parity === undefined || parity === null) return undefined;
    sum += parity;
  }
  return sum % 2;
}

/**
 * The recorded tag of a party action (member in the recorded order; Rune slot 1-based; an enemy target is 7, a party target 1-6, an area
 * spell 0; an item's slot is its inventory slot).
 * @param {PartyAction} action
 * @param {Record<string, unknown>} table - a table keyed by tag (to tell an enemy-target spell from a party-target one)
 * @returns {string | undefined}
 */
function actionTag(action, table) {
  const base = `m${action.member + 1}`;
  if (action.type === 'Attack') return `${base}A0t7`;
  if (action.type === 'Item') return `${base}I${action.itemSlot}t${(action.target ?? -1) + 1}`;
  if (action.type !== 'Rune') return undefined;
  const slot = `${base}R${(action.slot ?? 0) + 1}`;
  if (action.target === undefined) return `${slot}t0`;
  return `${slot}t7` in table ? `${slot}t7` : `${slot}t${action.target + 1}`;
}

/**
 * The bytes Luc's Flaming Arrow kill leaves that depend on the party, as [no boss move first: idx 0, idx 1, boss acts first: idx 0, idx 1]
 * (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/kill_pad_bytes_by_boss_first_idx_v10.json, 72 kill recordings; the index is the one
 * at the cast's first spawn, cast allocation tick + 65). Black Shadow word 56 is 0x80190cdc's, Thor word 0 0x80190bb4's. `undefined`: not
 * recorded (the byte stays as it is). 0x80190edf is a seed-dependent roll when the boss acted first at index 0 (11, 16 or 21): left alone.
 * @type {Record<number, (number | undefined)[]>}
 */
const KILL_PAD_BYTES = {
  0x80190237: [111, 152, 111, 152],
  0x8019030f: [1, 0, 1, 0],
  0x80190317: [0, 225, 0, 225],
  0x801905e7: [112, 154, 112, 154],
  0x801905f7: [45, 0, 45, 0],
  0x8019062f: [225, 1, 225, 1],
  0x8019070f: [112, 154, 112, 154],
  0x801907e7: [1, 46, 1, 46],
  0x801907ef: [46, 0, 46, 0],
  0x80190ad7: [0, 0, 44, 121],
  0x80190b2f: [0, 0, 44, 44],
  0x80190b9b: [5, 5, 0, 0],
  0x80190bb7: [112, 154, 112, 154],
  0x80190bf7: [255, 255, 44, 44],
  0x80190bff: [5, 5, 121, 121],
  0x80190c1b: [40, 40, 128, 128],
  0x80190cdf: [154, 112, 154, 112],
  0x80190d8b: [0, 0, 128, 128],
  0x80190edf: [255, 255, undefined, 0],
  0x80190ee7: [5, 5, 0, 44],
  0x80190f03: [40, 40, 255, 255],
  0x80190f27: [255, 255, 0, 0],
  0x80190faf: [255, 255, 0, 0],
  0x80191007: [5, 5, 128, 128],
  0x80191073: [0, 0, 255, 255],
  0x8019108f: [154, 112, 154, 112],
  0x801910cf: [0, 0, 0, 121],
  0x801910d7: [0, 0, 128, 0],
  0x801910f3: [0, 0, 9, 9],
};

/**
 * The spells whose words differ from the live ones in the recorded turn-order parties (heap_turnorder, luc1: 3 seeds each, the five casts;
 * every other spell of these parties and every spell of the parties not listed here matches or is not claimed): M-after-p0 and p2's Hell
 * (a word the boss's Attack effect residue and the kill's first-spawn index decide: the agent's kill_round note section 3 lists 16 such
 * bytes, 28 of 29 by (boss acts first, index) but not given by value), M-before-p3 and p4's Thor, Black Shadow and Hell (k0 or the
 * fillers' order differ there: not understood). A party with other speeds is not recorded: all five are unknown.
 * @type {Record<string, readonly SpellName[]>}
 */
const TURN_ORDER_TAINT = {
  '1,1,1,1,1,1': [],
  '1,149,1,1,1,1': [],
  '1,149,149,1,1,1': [],
  '1,149,149,1,124,1': [],
  '1,149,149,1,124,58': [],
  '163,1,1,126,1,1': [],
  '163,149,1,126,1,1': [],
  '163,149,149,126,1,1': [],
  '163,149,149,126,124,1': [],
  '163,149,149,126,124,58': [],
};

/**
 * The party speeds (SPD, in party order) of the recorded parties: the round lengths of the Attack and kill rounds were recorded for
 * these (the standard and the other order, slow and fast); another party's differ (the Luc-kill round is 534 + 3 per member in a way
 * the Battle's own tick count is off by 18 or 19: heap_turnorder).
 */
const RECORDED_SPEEDS = [
  [1, 112, 149, 1, 124, 58],
  [1, 149, 112, 1, 124, 58],
  [163, 112, 149, 126, 124, 58],
  [163, 149, 112, 126, 124, 58],
].map((x) => x.join());

/**
 * The Explosion's particle words a finished Special leaves behind that the heap model does not hold: the Special's animated particle
 * words. Their low 12 bits (all the Explosion reads) are a constant, whatever the seed, the kill, the party or the menu delay: the live
 * words were identical in 160 of 160 casts that came 388 or more ticks after the Special's first allocation (heap_word27, 30 seeds
 * per scenario, luc1 / luc2 / luc4 / vf1, delay 0 and 1), and the animation stops changing them 240 ticks after it. Particle index
 * (0-based) -> low 12 bits.
 */
const EXPLOSION_SETTLED = new Map([[27, 0]]);

/**
 * The turn-order parties' class by the speeds of McDohl and Luc (party order): the recorded round lengths hold for any speeds of the
 * other four ('filler') members (M-after-p0..p4, M-before-p0..p3: heap_rounds_more/turnorder, 216 runs; the standard parties are two
 * of them). A Luc-kill round is 534 + 3 x f + failed passes ticks when both are slow (Luc acts after Crystal Core's Attack) and
 * 427 + 3 x f when both are fast (Luc kills before it acts), f = the fillers faster than Luc.
 * @param {number[] | undefined} speeds
 * @returns {'slow' | 'fast' | undefined}
 */
function speedClass(speeds) {
  if (speeds === undefined) return undefined;
  if (speeds[0] === 1 && speeds[3] === 1) return 'slow';
  if (speeds[0] === 163 && speeds[3] === 126) return 'fast';
  return undefined;
}

/** @param {number[]} speeds @returns {number} the fillers (Viktor, Flik, Tengaar, Hellion) that act faster than Luc */
function fastFillers(speeds) {
  return [1, 2, 4, 5].filter((i) => speeds[i] > speeds[3]).length;
}

const SPELL_NAMES = /** @type {const} */ ([
  'FlamingArrow',
  'Explosion',
  'Thor',
  'BlackShadow',
  'Hell',
]);
/** @typedef {typeof SPELL_NAMES[number]} SpellName */

/**
 * The spells a cast changes for the casts after it, until the next Special (heap_pairs, all 25 ordered pairs, party L-fire, 3 seeds, with
 * and without a round between): any cast but Flaming Arrow and Explosion, which leave nothing the other reads (Flaming Arrow and
 * Explosion followed by themselves are modelled: the trail words they leave).
 * @type {Record<SpellName, readonly SpellName[]>}
 */
const PAIR_TAINT = {
  FlamingArrow: ['Thor', 'BlackShadow', 'Hell'],
  Explosion: ['Thor', 'BlackShadow', 'Hell'],
  Thor: SPELL_NAMES,
  // (a Black Shadow or Hell leaves its slots' end state in the struct the next Soul Eater cast lands on: modelled, the same spell in the consecutive
  // round 80 of 80 words and the RNG count, 3 seeds; the other Soul Eater spell reads other fields of it, which the cast's packets own, and the Attack's
  // launch bytes no store reaches keep what the cast left, not the recorded image's (ASK 30, castDirty): no known word is wrong, so neither is tainted;
  // the particle spells read the ring blocks' words, right where known)
  BlackShadow: [],
  Hell: [],
};

/**
 * The spells the kill of Crystal Core changes against a kill by Luc's Flaming Arrow, by method (heap_kills, 3 seeds): the Explosion words
 * are the same for every method that kills: all but Explosion are flagged for the other methods too. Thor kills the boss (the Unite heals the
 * six members by 1; kill_diag, boss at 1 and 2 HP, 3 seeds); Hell does nothing to it (no damage, no kill, no Special: an entry for Hell is never
 * reached because the Battle plays no kill).
 * A McDohl Attack kill leaves the Thor words as they were.
 * @type {Record<string, readonly SpellName[]>}
 */
const KILL_TAINT = {
  Explosion: ['FlamingArrow', 'Thor', 'BlackShadow', 'Hell'],
  BlackShadow: ['FlamingArrow', 'Thor', 'BlackShadow', 'Hell'],
  Hell: ['FlamingArrow', 'Thor', 'BlackShadow', 'Hell'],
  Thor: ['FlamingArrow', 'Thor', 'BlackShadow', 'Hell'],
  FlamingArrowOther: ['FlamingArrow', 'Thor', 'BlackShadow', 'Hell'],
  Attack1: ['FlamingArrow', 'BlackShadow', 'Hell'],
};

/**
 * Crystal Core's Attack as the battle ran it: the round's camera class (first rand() % 3), the party slot hit (1..3, party order,
 * 1-based, the party ARRAY slot, not the formation position), the failed scan passes, the round, and, if the heap did not see the earlier
 * Attacks, their failed passes (rounds 1 to round - 1). `frame`: the round frame of the first draw (the draw buffer index follows its parity;
 * 50 + passes in the recorded rounds, 56 + passes for the fast party; a dead member's shorter polls move it). `order`: which party order's tables the key indexes
 * (the recorded one, the Flik / Viktor swapped one, or another composition: none); `dead`: a party member is out of the fight.
 * @typedef {{ camera: number, target: number, passes: number, round: number, previousPasses?: number[], frame?: number, order?: 'recorded' | 'ord' | 'other', dead?: boolean }} Hit
 */
/** @typedef {import('../../rng.js').default} RNG */
/** @typedef {import('../../util/stateKey.js').KeyOut} KeyOut */

/**
 * The heap state a battle's spells read stale words from. Starts from a dump taken at a Fight prompt and follows what happens to the
 * heap after it, round by round: the Fight menu is freed at each round start, a party spell's cast and an enemy move replay their
 * recorded heap events on the allocator, and the Fight menu is rebuilt. Blocks an action allocates and fills are `unknown` (their
 * content is that action's object data, which the model cannot see); a Flaming Arrow cast leaves its 20 particle structs' trail_x
 * words as known words; a spell's loader buffer makes the 16 KB it covers known (the constant image). The next cast's stale words
 * are then read through that state.
 *
 * Validated on Crystal Core: Flaming Arrow's round-2 words from round 1's cast alone (20 seeds), and the layout after the
 * Attack and the Special (heap footprints).
 *
 * Not modelled: heap activity nobody recorded as events (hit effects, status objects, other enemies' moves, items, other
 * casters' spells), so a cast after any of those can be predicted wrongly. The simulator does not flag that: a dump is optional, and
 * whatever sets a battle up decides whether to warn.
 */
/**
 * The word the menu's gradient initialiser (FUN_800efad0) leaves at an offset of the 12776-byte menu object: 13 sub-structs (at 0x100 +
 * 0x3bc * i) of 16 + 16 G3 primitives of 28 bytes from 4 (two buffers); the RGB of the primitive t is A at +4 and +0xc and B at +0x14 (t < 8:
 * A = 16 t, B = A + 16; else A = (16 - t) * 16, B = (15 - t) * 16). The code byte 0x30 is written into the word at +4; the other two words
 * keep their top byte (`kept`).
 * @param {number} offset - the word's offset in the menu object
 * @param {number} kept - the word as it was (its top byte stays)
 * @returns {number | undefined} undefined when the word is not one of the gradient's
 */
export function gradientWord(offset, kept) {
  const rel = offset - 0x100;
  if (rel < 0 || rel >= 13 * 0x3bc) return undefined;
  const q = (rel % 0x3bc) - 4;
  if (q < 0 || q >= 32 * 0x1c) return undefined;
  const t = Math.floor(q / 0x1c) % 16;
  const field = q % 0x1c;
  if (field !== 4 && field !== 0xc && field !== 0x14) return undefined;
  const a = t < 8 ? 16 * t : (16 - t) * 16;
  const b = t < 8 ? 16 + 16 * t : (15 - t) * 16;
  const c = field === 0x14 ? b : a;
  const rgb = c | (c << 8) | (c << 16);
  return (((field === 4 ? 0x30 : kept >>> 24) << 24) | rgb) >>> 0;
}

/**
 * The frames of a round the battle's tick count does not have, by monster (and move): the recorded round frames less the lag frames equal the battle's ticks plus this (ASK 35 / 36: the draw index
 * toggles once per frame without lag, so the parity of this offset decides the next prompt's index). A monster without an entry leaves the index unknown after the round.
 * @type {Record<string, number>}
 */
/**
 * The draw array of Cleo's weapon at its spawn is (draw index + spawn tick + WEAPON_PARITY) % 2, the spawn tick counted from the round's confirmed frame as the miss's h is
 * (ASK 97: CCw, MY6 and the AH2 replay all have idx0 = 0 and array 1 at an odd spawn tick, so 0). Read off three recordings, not tested through a model run of them; the AH2
 * weapon group was matched to CCw's by address, not proved from the code.
 */
const WEAPON_PARITY = 0;
const WEAPON_PARITY_VERIFIED = true;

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
 * The menu build's inputs from a dump, undefined when the dump holds no readable menu (a hand-made arena)
 * @param {Uint8Array} arena @param {number} menu
 */
function safeMenuParams(arena, menu) {
  try {
    return menuParamsFromArena(arena, menu);
  } catch {
    return undefined;
  }
}

/** The words the menu handlers change after the build, by block index */
/** The blocks whose every word follows the menu's state (text, attributes) */
const MENU_VARIABLE = new Set(MENU_VARIABLE_BLOCKS);
const MENU_RUNTIME_BY_BLOCK = MENU_RUNTIME_WORDS.map((words) => new Set(words));

const ROUND_TICK_OFFSET = {
  KOBOLD_BOW: 23,
  KOBOLD_SWORD: 23,
  DWARF: 23,
  SIREN_1: 23,
  SIREN_2: 23,
  BANSHEE: 24,
  WYVERN: 24,
  CLAY_DOLL: 23,
  'CLAY_DOLL/Special': 22,
  DEVIL_ARMOR: 24,
  // Neclord (ASK 64-76's recordings): the frames from the confirm to the next prompt, less the lag and the round's ticks, are 21 in round 1 and 23 in round 2 (nine recordings); the model's
  // convention is one less (its `index` is the counter before the prompt's own increment), 20 and 22, so 22 here: the parity is the same in every round. The recordings wait 46 frames at the
  // Fight menu before each confirm, so their rounds after the first run with `heap.menuDelay = 1` (then the model's index at each confirm is the recorded one in 12 of 12 rounds)
  NECLORD: 22,
  // ASK 56 (2026-11-14): frames - lag - battle.turn.tick, 9 of 9 Defend/Attack rounds per party, both seeds
  COLOSSUS: 23,
  CREEPER: 23,
  DAGON: 23,
  DEATH_BOAR: 23,
  DEATH_MACHINE_SWORD: 23,
  DEATH_MACHINE_SPEAR: 23,
  DEMON_SORCERER: 23,
  EAGLE_MAN: 23,
  EARTH_GOLEM: 23,
  ELITE_SOLDIER_2: 23,
  FLYING_SQUIRREL: 23,
  GIANT_SLUG: 23,
  GIANT_SNAIL: 23,
  GRAVE_MASTER: 23,
  HAWK_MAN: 23,
  HELL_HOUND_2: 23,
  HELL_UNICORN: 23,
  HOLLY_FAIRY: 23,
  IMPERIAL_GUARDS_SABRE: 23,
  IVY: 23,
  MAD_IVY: 23,
  MIRAGE: 23,
  NINJA: 23,
  NINJA_MASTER: 23,
  OANNES: 23,
  PHANTOM: 23,
  RABBIT_BIRD: 23,
  RED_SOLDIER_ANT: 23,
  ROCK_BUSTER: 23,
  SHADOW: 23,
  SHADOW_MAN: 23,
  VETERAN_SOLDIER_SABRE: 23,
  VIPERMAN: 23,
  DELF: 23,
  NIGHTMARE: 22,
  // (ASK 56 flagged these as having no constant tick offset across Defend/Attack rounds; checked directly instead against Explosion,
  // the only spell whose stale words depend on this.index's parity: every odd value gives the same result, 9 of 9 cast contexts, so
  // the cast round's own tick-count error against these two is an even number of ticks, unlike Death Machine's, ASK 56)
  MAGIC_SHIELD: 23,
  MIRAGE_2: 23,
  // (ASK 59 follow-up: Magus's own round shape depends on its move, unlike the enemies above; Attack rounds 23, Special rounds 20,
  // confirmed against every recorded Defend/Attack/Special round)
  MAGUS: 23,
  'MAGUS/Special': 20,
  DEVIL_SHIELD: 23,
  'DEVIL_SHIELD/Special': 21,
};

// A round with no cast at all had grave_master's last group apply at its own tick, not deferred past the round-end menu rebuild the way
// Devil Armor's does (ASK 58 only confirmed the cast case, where a loader's mid-round allocation specifically interrupts it): deferring it
// in a round with no cast corrupted every later block's address (confirmed: free/menu words all wrong).
const ENEMY_MOVE_LATE_CAST_ONLY = new Set(['GRAVE_MASTER']);

export default class VfxHeap {
  /**
   * @param {HeapDump} dump
   * @param {{ party?: string, index?: number, stalePool?: 'arena' | 'wipe', menuFrames?: number | null, letGo?: boolean, route?: import('../Battle/Actions.js').RoundCommandType }} [options] - `index`: the draw buffer index (u32 0x8018023c) at the first confirm, if the
   *   dump is a first prompt (0 in every recorded battle): the index then follows from the rounds' ticks. Unset: unknown, the older rules
   *   `route`: the round command the player used, which decides the menu words the old menu leaves: 'Free Will' (the actions written into memory: how every oracle was recorded) or
   *   the words differ, so none is claimed ('Fight': each member's menus by hand, recorded; 'Run' and 'Bribe' are not recorded: treated like Fight). Left out, the Battle says
   *   per round (an Action[] round is Fight); given, it holds for every round
   *   `stalePool`: where the Attack packets' stale halves come from. 'arena' (default): the dump, which must be the fight's own first-prompt
   *   pool (what the simulator requires). 'wipe': the spiral-wipe model first, for a dump that is another party's pool (no first-prompt
   *   dump exists for the other party order, so its tests start from the standard one)
   *   - which recording of the party the enemy moves' block images come from (their words depend on
   *   the party's timing): 'L-fire' (default; the party acts before the enemy) or 'L-fire-slow' (the enemy moves first in the round)
   */
  constructor(dump, options = {}) {
    this.party = options.party ?? 'L-fire';
    /**
     * Where the menu's 2D stream ends in the two 6000-byte packet blocks (the cursor's TILE packet, 20 bytes, and its four 16-byte lines
     * close it): the draw writes the stream again from the block's start whenever the menu is drawn, so a word below this offset holds the
     * menu's own word again, and one above keeps what a cast left there. Unknown (0) when the dump has no cursor packet.
     */
    this.streamEnd = 0;
    /** The words an Explosion's pool C particles left, which the menu's redraw covers or not @type {Set<number>} */
    this.trailWords = new Set();
    /** The known words from before the menu rebuild's allocation, while its image is applied @type {Map<number, number> | undefined} */
    this.keptHistory = undefined;
    /** @type {number[]} */
    this.packetBlocks = [...dump.battleBlocks];
    {
      const base = 0x80182000;
      const view = new DataView(dump.arena.buffer, dump.arena.byteOffset, dump.arena.byteLength);
      const block = dump.battleBlocks[0];
      const first = block - base;
      for (let off = 0; first >= 0 && first + off + 4 <= view.byteLength && off < 6000; off += 4)
        if (view.getUint32(first + off, true) === 0xe1000220) {
          this.streamEnd = off + 20 + 64;
          break;
        }
    }
    /** The draw buffer index at the current prompt (before the menu time), undefined while unknown @type {number | undefined} */
    this.index = options.index;
    /** The frames of the closing menu drawn between the prompt and the round (ASK 29: 19, the default); `null` in the options: the older two LINE_F2 stages @type {number | undefined} */
    /** How many of the five spells cast so far read a stale word the model could not give (their RNG call count is a guess): a search should rate such a path as uncertain */
    this.uncertainCasts = 0;
    /** The rounds started so far (the first round of a fight differs for some monsters' moves) */
    this.roundCount = 0;
    /** The frame (battle tick + 2) of the cast in progress, undefined when the caller gave none @type {number | undefined} */
    this.castFrame = undefined;
    this.menuFrames = options.menuFrames === null ? undefined : (options.menuFrames ?? 19);
    /** The Fight menu offers 'Let go' in place of 'Run' (the game's test compares the party's and the enemies' strength: not modelled, so the battle says) */
    this.letGo = options.letGo ?? false;
    /** The fight's formation as SparkFormations.js has it (the spark's target positions and sprite slot), undefined when unknown @type {(typeof SPARK_FORMATIONS)[string] | undefined} */
    this.sparkFormation = undefined;
    /** How many times a kill exchanged the two packet buffers' streams (the draw index then meets the other block) */
    this.bufferSwaps = 0;
    /** @type {'arena' | 'wipe'} */
    this.stalePool = options.stalePool ?? 'arena';
    /** The draw buffer index at the current round's confirm @type {number | undefined} */
    this.idx0 = options.index;
    /** The words a party action's blocks covered this round: a move's recorded image, applied at the round's end, must not claim them @type {Set<number>} */
    this.actionDirty = new Set();
    /** The words a cast allocated over since the round's last enemy move: the move's image, applied again at the round's end, must not claim them @type {Set<number>} */
    this.castDirty = new Set();
    /** @type {{ attack?: number, special: boolean, casts: number, castList: string[], round?: number, trail: [number, number][] }} */
    this.roundMoves = { special: false, casts: 0, castList: [], trail: [], unmodelled: false };
    /** The draw buffer index at the last draw of each round's Attack, by round (when the heap follows the index) @type {Map<number, number>} */
    this.attackIndex = new Map();
    /** The last enemy move's blocks, [pointer, words] @type {[number, number][]} */
    this.lastMoveBlocks = [];
    /** Frames the menu took before the next confirm (a recorded input; the draw buffer index counts them) */
    this.menuDelay = 0;
    const heap = new HeapModel(dump.arena, dump.rover);
    /** The Fight menu build's inputs, as the first prompt's menu holds them (the build is computed from them at every rebuild) @type {import('./MenuBuild.js').MenuParams | undefined} */
    this.menuParams = safeMenuParams(dump.arena, dump.menuState);
    /** The Fight menu's blocks, freed at every round start (the rebuilt menu sits at the same addresses) */
    this.menuBlocks = fightMenuFrees(heap, dump);
    /**
     * The request sizes that rebuild the Fight menu at a round's end, in allocation order: the blocks carve from the tail of the free
     * block, so allocation order is descending address; each block's size is read off its header (units: a request of (units - 1) * 8
     * bytes takes the same). Rebuilt at the same addresses (the Crystal Core footprints: the 44 rebuilt blocks are the 44 freed ones).
     */
    this.menuRebuild = [...this.menuBlocks]
      .sort((a, b) => b - a)
      .map((p) => (heap.u32(p - 4) - 1) * 8);
    /** @type {HeapState} */
    this.state = bindState({ heap, known: new Map(), unknown: new Set() });
    /** The last derived Special's known words and its loader buffer's address @type {{ known: Map<number, number>, loader: number } | undefined} */
    this.specialWords = undefined;
    /** @type {Set<number> | undefined} */
    this.specialUnknown = undefined;
    /** The Special's object words its rolls gave, and whether a draw of another action came between them @type {Map<number, number> | undefined} */
    this.specialRollWords = undefined;
    this.rollsInterleaved = false;
    /** the members whose Attack ran on the effect-script engine in this round @type {Set<number>} */
    this.engineAttacks = new Set();
    /** a Special's blocks were not where the recorded image has them (a party Attack before it moved them): the later Specials' recorded images do not apply @type {boolean} */
    this.specialShifted = false;
    /** the party Attacks that wait for the round's enemy move (they run amid its events) @type {PartyAction[]} */
    this.pendingAttacks = [];
    /** @type {number[] | undefined} */
    this.roster = undefined;
    /** party Attacks run on the effect-script engine (off: the recorded footprint). Off until the engine's words are verified against recorded party hits. */
    this.useEngine = true;
    /** A party Attack happened in this battle: the recorded Special images (the Luc recipe's rolls) are not this battle's @type {boolean} */
    this.partyAttacked = false;
    /** A party Attack's own hit effect (not modelled) has allocated over the arena: the words a later effect leaves unwritten are not the dump's any more @type {boolean} */
    this.partyAttackHistory = false;
    /** The draw buffer index at the first spawn of Luc's kill cast, once he killed Crystal Core (see `applyKillPad`) @type {number | undefined} */
    this.killPadIdx = undefined;
    /** The enemy count changed the menu's block sizes at the last rebuild @type {boolean} */
    this.menuSizeChanged = false;
    /** The Fight menu's payload address ranges [start, end), for words an in-round image must not claim (the rebuilt menu overwrites them later) */
    this.menuRanges = this.menuBlocks.map((p) => [p, p + (heap.u32(p - 4) - 1) * 8]);
    /**
     * The next-prompt image of this round's enemy move, applied when the menu is rebuilt: the final state of the move's blocks (words
     * the rebuild does not touch, e.g. block headers it leaves alone) and the rebuilt menu's blocks. `ptrs` are the move's allocations.
     * @type {{ image: import('./EnemyMoveImages.js').BlockSet, ptrs: (number | null)[], derived?: boolean, kill?: import('./EnemyMoveImages.js').BlockSet, byPhase?: { fast?: import('./EnemyMoveImages.js').BlockSet, slow?: import('./EnemyMoveImages.js').BlockSet } } | null}
     */
    this.pendingMenuImage = null;
    /** The hit effect's words the key fixed, applied again after the next-prompt image at the round's end @type {{ blocks: import('./EnemyMoveImages.js').BlockImage[], ptrs: (number | null)[] } | null} */
    this.pendingHit = null;
    /** The enemy moves this heap has applied (a move's image is only valid the first time unless it is marked `repeatable`) */
    this.movesSeen = new Set();
    /** Moves that ran before this heap's dump was taken, 'ENEMY/Move' (a Battle started from a later dump sets them: like `repeat` for `enemyMove`) @type {Set<string>} */
    this.assumedMoves = new Set();
    /** The round's camera roll % 3 (the first rand() of the round), given by the battle; undefined until it is */
    this.camera = undefined;
    /** Crystal Core's failed target scan passes this round (each one frame later), counted by the battle */
    this.scanPasses = 0;
    /**
     * The Crystal Core Attacks whose hit effect this heap has seen, by round: the later hit effect's packets and the second Special's
     * particle phase follow from the failed scan passes of the first.
     * @type {{ round: number, passes: number, camera: number, target: number, shift?: number }[]}
     */
    this.attacks = [];
    /**
     * How the next repeated Special's particles end, as a recorded input (heap_special_phase_scenarios.txt): which of the two images
     * the round gets is not a function of the bulk alloc frame, the failed passes or the round lengths in every scenario. Set it
     * from the recording; unset, it follows from the draw buffer index at the cast round's start and the members that acted before Crystal Core.
     * @type {'fast' | 'slow' | undefined}
     */
    this.specialPhase = undefined;
    /** How many party members had acted before the last Special (Crystal Core's turn comes after theirs) @type {number | undefined} */
    this.specialBefore = undefined;
    /** Spells whose stale words something the model has no events for changed (a party action, a kill, a death): their words are unknown @type {Set<SpellName>} */
    this.tainted = new Set();
    /** Spells an earlier cast changed, until the next Special @type {Set<SpellName>} */
    this.pairTainted = new Set();
    /** Words a Soul Eater cast has written in its struct: a recorded image over one is another run's history, so the word stays unknown after it @type {Set<number>} */
    this.slotWords = new Set();
    /** The round's enemy moves waiting to be applied together, in tick order @type {{ events: number[], groups: [number, number][], start: number, seq0?: number, name?: string, enemyKey?: string, late?: number, prior?: Map<number, number | undefined>, words?: [number, [number, number, number?][]][] | ((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]), after?: { rel: number, apply: (ptrs: (number | null)[]) => void } }[]} */
    this.pendingMoves = [];
    /** The events a move leaves for after the menu rebuild, with the pointers of its allocations @type {{ slice: number[], ptrs: (number | null)[] }[]} */
    this.lateEvents = [];
    /** The words a move table made known this round (ASK 45) @type {Set<number>} */
    this.moveTableWords = new Set();
    /** The move table words whose top byte is the arena's (the low 24 bits are known), with the allocator's write sequence number when they were applied @type {Map<number, [number, number]>} */
    this.moveTablePartial = new Map();
    /** The words of Neclord's move tables (the ones the menu rebuild restores over its blocks) @type {Set<number>} */
    this.restoreTableWords = new Set();
    /** The names the menu shows (read at the round's start) @type {{ party: string[], enemies: string[] } | undefined} */
    this.menuNames = undefined;
    /** The packet words the closing menu draws (address -> value, undefined: the word is not known), from the round's start @type {Map<number, number | undefined>} */
    this.streamOverlay = new Map();
    /** The party members (0-based) that hold the status the monsters' status rolls give (its icon is built and stays) @type {Set<number>} */
    this.statusHeld = new Set();
    /** The Fight menu's blocks and their known words at the round's start (the rebuild draws the same menu again) @type {Map<number, { size: number, words: Map<number, number> }>} */
    this.menuSnapshot = new Map();
    /** @type {Map<number, number>} the old menu's words as the closing animation leaves them, known (freezeOldMenu) */
    this.frozenWords = new Map();
    /** @type {Set<number>} the old menu's words the closing animation changed, not known */
    this.frozenUnknown = new Set();
    /** Whether an enemy's move was dispatched this round (its popup is what the closing menu's cursor and popup arrays hold) */
    this.enemyActed = false;
    /**
     * The round command the player used for this round's confirm (the Battle sets it each round unless the option fixed it): Free Will writes the actions into memory (how every oracle was
     * recorded); Fight goes through each member's menus, and leaves other words in the menu blocks (MenuRouteWords.js): under any other command those are unknown from the confirm on.
     * @type {import('../Battle/Actions.js').RoundCommandType}
     */
    this.route = options.route ?? ROUND_COMMANDS.FREE_WILL;
    /** The option fixed the command for every round */
    this.routeFixed = options.route !== undefined;
    /** The party members whose Attack hit a monster this round and was given its heap events (the hit spark): the round's taint skips them @type {Set<number>} */
    this.hitMembers = new Set();
    /** The tick Viktor's special started this round (its camera is what a plain miss's last draw sees once the special's load is done), undefined before it */
    this.viktorStart = undefined;
    /** The allocations of Viktor's special this round (its ring10's link records head ordering-table buckets the plain miss draws into) @type {(number | null)[] | undefined} */
    this.viktorPtrs = undefined;

    /** @type {Set<string>} the `KEY.Move` names the enemies used this round (PACKET_SCRATCH) */
    this.roundEnemyMoves = new Set();
  }

  /**
   * The game tick at which the last Special's first particle roll happens, before any lag frame: 113 + 3 per party member that acted
   * before Crystal Core (heap_turnorder, 40 of 40; 122 for the slow party, 128 for L-fire), plus the lag frames (rendering load, a
   * recorded input per run) that came before it: the first roll's frame. The bulk alloc is 65 ticks earlier. Lags move the frame
   * clock only, nothing else (not the words, not the RNG).
   * @param {number} [lags]
   * @returns {number | undefined}
   */
  specialStartTick(lags = 0) {
    return this.specialBefore === undefined ? undefined : 113 + 3 * this.specialBefore + lags;
  }

  clone() {
    const copy = Object.create(VfxHeap.prototype);
    copy.party = this.party;
    copy.movesSeen = new Set(this.movesSeen);
    copy.assumedMoves = new Set(this.assumedMoves);
    copy.camera = this.camera;
    copy.scanPasses = this.scanPasses;
    copy.attacks = [...this.attacks];
    copy.specialPhase = this.specialPhase;
    copy.specialBefore = this.specialBefore;
    copy.tainted = new Set(this.tainted);
    copy.partyAttackHistory = this.partyAttackHistory;
    copy.partyAttacked = this.partyAttacked;
    copy.specialRollWords = this.specialRollWords;
    copy.rollsInterleaved = this.rollsInterleaved;
    copy.engineAttacks = new Set(this.engineAttacks);
    copy.specialShifted = this.specialShifted;
    copy.pendingAttacks = this.pendingAttacks.map((a) => ({ ...a }));
    copy.roster = this.roster;
    copy.useEngine = this.useEngine;
    copy.specialUnknown = this.specialUnknown;
    copy.killPadIdx = this.killPadIdx;
    copy.menuSizeChanged = this.menuSizeChanged;
    copy.pairTainted = new Set(this.pairTainted);
    copy.slotWords = new Set(this.slotWords);
    copy.pendingMoves = [...this.pendingMoves];
    copy.lateEvents = [...this.lateEvents];
    copy.menuParams = this.menuParams;
    copy.moveTableWords = new Set(this.moveTableWords);
    copy.moveTablePartial = new Map(this.moveTablePartial);
    copy.restoreTableWords = new Set(this.restoreTableWords);
    copy.menuNames = this.menuNames;
    copy.streamOverlay = this.streamOverlay;
    copy.statusHeld = new Set(this.statusHeld);
    copy.menuSnapshot = this.menuSnapshot;
    copy.frozenWords = this.frozenWords;
    copy.frozenUnknown = this.frozenUnknown;
    copy.enemyActed = this.enemyActed;
    copy.hitMembers = new Set(this.hitMembers);
    copy.route = this.route;
    copy.routeFixed = this.routeFixed;
    copy.roundEnemyMoves = new Set(this.roundEnemyMoves);
    copy.viktorStart = this.viktorStart;
    copy.viktorPtrs = this.viktorPtrs;
    copy.streamEnd = this.streamEnd;
    copy.trailWords = new Set(this.trailWords);
    copy.packetBlocks = this.packetBlocks;
    copy.index = this.index;
    copy.roundMoves = { ...this.roundMoves };
    copy.actionDirty = new Set(this.actionDirty);
    copy.castDirty = new Set(this.castDirty);
    copy.attackIndex = new Map(this.attackIndex);
    copy.lastMoveBlocks = this.lastMoveBlocks;
    copy.idx0 = this.idx0;
    copy.menuDelay = this.menuDelay;
    copy.menuFrames = this.menuFrames;
    copy.roundCount = this.roundCount;
    copy.uncertainCasts = this.uncertainCasts;
    copy.letGo = this.letGo;
    copy.sparkFormation = this.sparkFormation;
    copy.bufferSwaps = this.bufferSwaps;
    copy.menuBlocks = this.menuBlocks;
    copy.menuRebuild = this.menuRebuild;
    copy.menuRanges = this.menuRanges;
    copy.pendingMenuImage = this.pendingMenuImage;
    copy.pendingHit = this.pendingHit;
    copy.stalePool = this.stalePool;
    copy.keptHistory = this.keptHistory;
    copy.specialWords = this.specialWords;
    copy.castFrame = this.castFrame;
    copy.roundRngCount = this.roundRngCount;
    // (the move being scheduled when the clone is taken mid-round: the state before it, its pointers and the schedule the party Attacks interleave with)
    copy._preEnemyState = this._preEnemyState && cloneState(this._preEnemyState);
    copy._enemyPtrs = this._enemyPtrs && [...this._enemyPtrs];
    copy._enemyScheduleInfo = this._enemyScheduleInfo;
    copy.state = cloneState(this.state);
    return copy;
  }

  /**
   * The round starts and the game frees the Fight menu (the 44 blocks, in the order they were freed in the dump).
   * @param {RNG} [rng] - the battle's RNG as the round starts (the Special's rolls count from it)
   */
  roundStart(rng) {
    this.roundRngCount = rng?.count;
    // the menu as it stands: the rebuild at the round's end allocates the same blocks and draws the same menu into them
    this.menuSnapshot = new Map();
    for (const p of this.menuBlocks) {
      const words = new Map();
      const size = (this.state.heap.u32(p - 4) - 1) * 8;
      for (let a = p; a < p + size; a += 4) {
        const known = this.state.known.get(a);
        if (known !== undefined) words.set(a, known);
        else if (!this.state.unknown.has(a)) words.set(a, this.state.heap.u32(a));
      }
      this.menuSnapshot.set(p, { size, words });
    }
    this.roundCount++;
    this.state.heap.allocRanges = [];
    this.moveTableWords = new Set();
    /** The move table words whose top byte is the arena's (the low 24 bits are known), with the allocator's write sequence number when they were applied @type {Map<number, [number, number]>} */
    this.moveTablePartial = new Map();
    /** The words of Neclord's move tables (the ones the menu rebuild restores over its blocks) @type {Set<number>} */
    this.restoreTableWords = new Set();
    this.frozenWords = new Map();
    this.frozenUnknown = new Set();
    this.enemyActed = false;
    this.hitMembers = new Set();
    this.viktorStart = undefined;
    this.viktorPtrs = undefined;
    this.roundEnemyMoves = new Set();
    this.menuNames = this.readMenuNames();
    // (the round starts at menu frame 43: the closing menu has run through frame 42, ASK 42; the recorded preconfirm dump is frame 19, `closedMenu`)
    this.closeMenuStream(
      this.menuFrames !== undefined && this.menuFrames >= 19 ? 42 : this.menuFrames,
    );
    // (and in the heap itself: the blocks hold them when the round is over, whether the rebuilt menu lies there or not)
    this.applyStreamOverlay();
    if (this.route !== ROUND_COMMANDS.FREE_WILL) this.forgetRouteWords();
    for (const p of this.menuBlocks) this.state.heap.free(p);
    this.scanPasses = 0;
    this.rollsInterleaved = false;
    this.flushAttacks();
    this.engineAttacks.clear();
    this.actionDirty.clear();
    this._preEnemyState = undefined;
    this._enemyScheduleInfo = undefined;
    this._enemyPtrs = undefined;
    /** What the round has done so far: Crystal Core's Attack (its failed passes), its Special, the party's casts, the Attack's round @type {{ recorded?: boolean, unmodelled?: boolean, bulk?: boolean, tickOffset?: number, parity?: number, attack?: number, special: boolean, casts: number, castList: string[], round?: number, trail: [number, number][] }} */
    this.roundMoves = { special: false, casts: 0, castList: [], trail: [], unmodelled: false };
    // the draw buffer index at this round's confirm: the index at the prompt, moved by the menu time
    this.idx0 = this.index === undefined ? undefined : (this.index + this.menuDelay) % 2;
    this.menuDelay = 0;
  }

  /**
   * What the round did that the heap has no events for changes the stale words some spells read later: a party action (per action, from
   * the 104 recorded jobs), the kill of Crystal Core by something but Luc's Flaming Arrow, a party member dying. Those spells' words are
   * unknown from now on (their value is kept: the best guess).
   * @param {{ partyAttacked: boolean, bossDied: boolean, actions: PartyAction[], order?: string[], died: number[] }} round
   */
  taintRound({ partyAttacked, bossDied, actions, order, died }) {
    const { casts, castList, attack, special } = this.roundMoves;
    if (died.length > 0) for (const spell of SPELL_NAMES) this.tainted.add(spell);
    if (bossDied) {
      /** @type {readonly SpellName[]} */
      let changed;
      const casters = actions.filter((a) => a.type === 'Rune').map((a) => a.member);
      const attackers = actions.filter((a) => a.type === 'Attack').map((a) => a.member);
      if (castList.length === 1 && castList[0] === 'FlamingArrow' && casters.length === 1) {
        // Luc's Flaming Arrow is the recorded kill; another member's is a kill of its own
        changed = casters[0] === 3 ? [] : KILL_TAINT.FlamingArrowOther;
      } else if (castList.length === 1) changed = KILL_TAINT[castList[0]] ?? SPELL_NAMES;
      else if (castList.length === 0 && partyAttacked) {
        const who = [...new Set(attackers)].sort().join();
        // Viktor + Flik's Attack is the recorded kill by Attack; McDohl's alone is another
        changed = who === '1,2' ? [] : who === '0' ? KILL_TAINT.Attack1 : SPELL_NAMES;
      } else changed = SPELL_NAMES;
      for (const spell of changed) this.tainted.add(spell);
    } else if (actions.length > 0 && casts === 0) {
      const shape = special ? 'special' : attack !== undefined ? 'attack' : undefined;
      // (an Attack that ran on the effect-script engine has put its own words in the heap: nothing to flag for it)
      for (const action of actions.filter(
        (a) =>
          !(
            a.type === 'Attack' &&
            (this.engineAttacks.has(a.member) || this.hitMembers.has(a.member))
          ),
      )) {
        const table = shape && ACTION_FOOTPRINTS[shape];
        const tag =
          table && !(order && !RECORDED_ORDER.every((k, i) => order[i] === k))
            ? actionTag(action, table)
            : undefined;
        const changed = tag === undefined ? undefined : table?.[tag];
        for (const spell of changed ?? SPELL_NAMES)
          this.tainted.add(/** @type {SpellName} */ (spell));
      }
    }
  }

  /**
   * A prediction with the spells' words the model cannot vouch for flagged unknown.
   * @template {{ unknown?: boolean[], staleResidualUnknown?: boolean[], staleScaleUnknown?: boolean[], complete: boolean }} T
   * @param {SpellName} spell
   * @param {T} p
   * @returns {T}
   */
  withTaint(spell, p) {
    if (!this.tainted.has(spell) && !this.pairTainted.has(spell)) return p;
    const all = (/** @type {boolean[] | undefined} */ list) => list?.map(() => true);
    return {
      ...p,
      ...(p.unknown ? { unknown: all(p.unknown) } : {}),
      ...(p.staleResidualUnknown
        ? {
            staleResidualUnknown: all(p.staleResidualUnknown),
            staleScaleUnknown: all(p.staleScaleUnknown),
          }
        : {}),
      complete: false,
    };
  }

  /** The words of the last enemy move's blocks stop being known (something else allocated over them). */
  forgetMoveBlocks() {
    for (const [ptr, words] of this.lastMoveBlocks)
      for (let i = 0; i < words; i++) {
        this.state.known.delete(ptr + 4 * i);
        this.state.partial.delete(ptr + 4 * i);
        this.state.unknown.add(ptr + 4 * i);
      }
    this.lastMoveBlocks = [];
  }

  /**
   * The round's camera roll (the first rand() of the round) has been made.
   * @param {number} rand
   */
  cameraRoll(rand) {
    this.camera = cameraAngle(rand).index;
  }

  /**
   * Crystal Core's target scan found nobody this tick and tries again on the next one (one frame later).
   * @param {string} enemyKey
   */
  scanPass(enemyKey) {
    if (enemyKey === 'CRYSTAL_CORE') this.scanPasses++;
  }

  /**
   * The round ends and the Fight menu is built again for the next prompt (its content is the menu's own data: unknown).
   * @param {{ partyAttacked?: boolean, bossDied?: boolean, actions?: PartyAction[], order?: string[], dead?: boolean[], died?: number[], speeds?: number[], enemies?: number, hp?: number[], maxHp?: number[], enemyAlive?: boolean[], ticks?: number }} [round] - what else happened in the round
   *   (`actions`: the party's non-Defend actions, whose recorded ticks join the round's). The draw buffer index toggles once
   *   per game tick, so the next round's index is this one's plus the round's ticks and the 2 frames of the wait (plus the menu time,
   *   `menuDelay`); the ticks are a recorded function of the round's shape (heap_rounds, 240 runs, 960 of 960 transitions): an Attack
   *   round 211 + failed passes, an Attack round in which Luc's Flaming Arrow kills 546 + failed passes, a Special round 392, a round in
   *   which the party's Attack kills before Crystal Core acts 221-223 (odd with the wait): the parity is odd + passes, passes, even, odd.
   *   Another shape leaves the index unknown.
   *   `enemies`: the living enemies at the round's end: the enemy window's two blocks scale with it (30 and 15 bytes each per enemy,
   *   Crystal Core alone is 1); unset: as many as the menu before.
   * @returns {(number | null)[]} the rebuilt blocks' payload pointers
   */
  roundEnd({
    partyAttacked = false,
    bossDied = false,
    actions = [],
    order,
    dead = [],
    died = [],
    speeds,
    enemies,
    hp,
    maxHp,
    enemyAlive,
    ticks,
  } = {}) {
    this.castFrame = undefined;
    this.flushEnemyMoves();
    // a party Attack's own effect allocates over the freed blocks of an earlier move: its words are not known any more
    this.flushAttacks();
    // (the Attacks that ran on the effect-script engine have put their own words there)
    const attackers = actions.filter((a) => a.type === 'Attack').map((a) => a.member);
    const engineOnly =
      partyAttacked && attackers.length > 0 && attackers.every((m) => this.engineAttacks.has(m));
    if (partyAttacked && !engineOnly) this.forgetMoveBlocks();
    if (partyAttacked) this.partyAttacked = true;
    // (a party Attack's hit effect and a boss kill's heap use are not modelled either: the arena under later effects is not the dump's)
    if (partyAttacked || bossDied) this.partyAttackHistory = true;
    this.taintRound({ partyAttacked, bossDied, actions, order, died });
    // the images are the recorded parties': another party's speeds change when the moves' particles end (the second Special's words
    // differ from them in the turn-order parties: Black Shadow word 56 in M-after-p0), so the words they read are unknown. Only a round
    // that used an image (Crystal Core's moves) has that: every other monster's move is events, which do not depend on the party's speeds.
    if (
      this.roundMoves.recorded &&
      speeds !== undefined &&
      !RECORDED_SPEEDS.includes(speeds.join())
    )
      for (const spell of TURN_ORDER_TAINT[speeds.join()] ?? SPELL_NAMES) this.tainted.add(spell);
    this.advanceDrawIndex({ partyAttacked, bossDied, actions, order, dead, died, speeds, ticks });
    this.resizeEnemyWindow(enemies);
    // (the words the rebuild's allocation is about to make unknown: the object's stale words are the earlier owner's)
    const roundRanges = [...this.state.heap.allocRanges];
    // (the old menu's words the closing animation changed: not what the prompt had; a Special with a recorded image has them in the image)
    if (!this.pendingMenuImage) this.freezeOldMenu(roundRanges);
    const knownBefore = new Map(this.state.known);
    const unknownBefore = new Set(this.state.unknown);
    const ptrs = applyEvents(this.state, this.menuRebuild);
    this.restoreMoveTableWords(ptrs, knownBefore);
    // the move's frees that come after the rebuild's allocations in the game's frame
    for (const { slice, ptrs: owner } of this.lateEvents.splice(0))
      applyEvents(this.state, slice, {}, owner);
    this.state.afterLoader = undefined;
    const headers = this.restoreOldMenuWords(ptrs, roundRanges);
    // the menu object's words the build writes (the gradients' primitives and headers, the table of ones, the window pointers): known in every rebuild without a recorded image
    if (!this.pendingMenuImage) this.applyMenuObject(ptrs, knownBefore, unknownBefore, roundRanges);
    if (this.menuSizeChanged || this.menuMoved(ptrs)) this.relayoutMenuBlocks(ptrs);
    if (this.pendingMenuImage)
      this.applyPendingMenuImage(ptrs, knownBefore, unknownBefore, bossDied);
    if (this.pendingHit) {
      this.applyImage(
        this.pendingHit.blocks,
        this.pendingHit.ptrs,
        (_p, n) => n - 1,
        (a) => this.actionDirty.has(a) || this.castDirty.has(a),
      );
      this.pendingHit = null;
    }
    this.restoreStreamTailWords(knownBefore, headers);
    // the next prompt's text and stream, from the party's HP and the living enemies
    // (a round in which the party drew something of its own, an Attack's or a cast's sprites, leaves the stream's start to them: not drawn here; nor under a recorded image, which holds the words of its recording)
    const partyDrew =
      actions.length > 0 ||
      this.roundMoves.casts > 0 ||
      this.engineAttacks.size > 0 ||
      this.actionDirty.size > 0;
    if (hp && maxHp && this.menuNames && !partyDrew && !this.roundMoves.recorded)
      // (only a move with a big block (a loader, rings: `bulk`) rewrites the words under it; a plain spark leaves the old menu's words past the stream, as the oracles show)
      this.drawMenu(ptrs, {
        hp,
        maxHp,
        enemyAlive,
        roundRanges: this.roundMoves.bulk ? roundRanges : [],
      });
    // words that follow the fight, not the menu (the Elite Soldier and Hawk Man oracles): the packet buffers hold scratchpad stack pointers (0x7e3fb...) whose value follows the call depth of the draw that ran last (8 or 16 bytes
    // off with the enemy) at positions that move with the text
    if (!this.pendingMenuImage) this.forgetPacketScratch(ptrs);
    return ptrs;
  }

  /**
   * The round's draw buffer index at the next prompt: this one's plus the round's ticks (a recorded function of the round's shape, or the battle's ticks), unknown for a shape not recorded.
   * @param {{ partyAttacked: boolean, bossDied: boolean, actions: PartyAction[], order?: string[], dead: boolean[], died: number[], speeds?: number[], ticks?: number }} round
   */
  advanceDrawIndex({ partyAttacked, bossDied, actions, order, dead, died, speeds, ticks }) {
    const fast = this.party === 'L-fire';
    // (the round lengths are a function of McDohl's and Luc's speeds and of the fillers faster than Luc; the images are the party's)
    const cls = speeds === undefined ? (fast ? 'fast' : 'slow') : speedClass(speeds);
    const fillers = speeds === undefined ? (fast ? 1 : 4) : fastFillers(speeds);
    if (this.index !== undefined) {
      const { attack, special, casts } = this.roundMoves;
      /** @type {number | undefined} */
      let toggles;
      // the party's own actions add ticks to the round: their parity, from the recorded table (unknown: the index is lost)
      const own = ownTicks(actions, special ? 'special' : 'attack', order);
      const out = dead.flatMap((d, i) => (d ? [i] : []));
      // an Attack round is 1 + the failed passes ticks (odd with the wait) shifted by the frames the Attack's draw is early: a dead second
      // or third member polls 3 frames less (fast party: any dead member 1), and the slow party's dead front member shortens the round by
      // one more tick (heap_attack_spawn keys_variants_rounds, keys_fast: 72 of 72 each); other deaths were not recorded
      // (the slow party's dead member in slots 4-6 too: heap_rounds_more/dead456, 72 of 72 each)
      const known = out.length === 0 || (out.length === 1 && (out[0] < 3 || !fast));
      // a death costs 3 ticks (an odd change of every later round's index): a member of slots 4 and 6 killed in the round shortens that
      // round; slot 5's death costs the 3 ticks from the next round on; every Special round after it is 3 ticks shorter per dead member
      // (heap_rounds_more/deaths: 216 of 216 transitions). Slots 1-3 and the fast party were not recorded.
      const deathKnown = died.every((i) => i >= 3) && (!fast || died.length === 0);
      const diedHere = died.filter((i) => i === 3 || i === 5).length;
      const deadSpecial =
        out.length === 0 ? 0 : out.every((i) => i >= 3) && !fast ? out.length : undefined;
      // the round lengths of the Attack and kill rounds are the speed class's (the Special round is 392 for every party)
      const recordedParty = cls === (fast ? 'fast' : 'slow');
      // (a party action that came first shifts the Attack's draw too; its ticks are in `own` already)
      const shift =
        actions.length > 0 || (speeds !== undefined && !RECORDED_SPEEDS.includes(speeds.join()))
          ? 0
          : (this.attacks.find((a) => a.round === this.roundMoves.round)?.shift ?? 0);
      const plus =
        1 +
        shift -
        (!fast && out.length === 1 && (out[0] === 0 || out[0] === 3 || out[0] === 5) ? 1 : 0);
      if (special && !attack)
        toggles =
          own === undefined || deadSpecial === undefined || !deathKnown
            ? undefined
            : (own + deadSpecial + diedHere) % 2;
      else if (!recordedParty) toggles = undefined;
      else if (
        attack !== undefined &&
        !special &&
        (!partyAttacked || actions.length > 0) &&
        (casts === 0 || (actions.length > 0 && own !== undefined)) &&
        !bossDied
      )
        toggles =
          own === undefined || !known || !deathKnown
            ? undefined
            : (((plus + attack + own + diedHere) % 2) + 2) % 2;
      else if (attack !== undefined && !special && !partyAttacked && casts === 1 && bossDied)
        toggles = out.length ? undefined : (attack + fillers) % 2;
      else if (
        attack === undefined &&
        !special &&
        casts === 1 &&
        bossDied &&
        !partyAttacked &&
        fast
      )
        // the fast party's Luc kills before Crystal Core acts: a round of 427 + 3 per filler faster than Luc (430 for the standard party)
        toggles = out.length ? undefined : (1 + fillers) % 2;
      else if (attack === undefined && !special && partyAttacked && bossDied && casts === 0)
        // a Viktor + Flik kill: 221-223 ticks for the slow party (odd with the wait; 223 with a dead member of slots 4-6 too), 226 for the fast one
        toggles =
          died.length > 0 || (fast ? out.length > 0 : out.some((i) => i < 3))
            ? undefined
            : fast
              ? 0
              : 1;
      // (a round shape the table does not cover: the draw index toggles once per tick and a lag frame repeats it, ASK 35; the battle's ticks are the frames without the lag)
      // (the monsters' round frames are the battle's ticks plus the monster's offset: ROUND_TICK_OFFSET; unknown for a monster without one)
      // (the tables above are Crystal Core's round shapes: with the battle's ticks given the fight is another's)
      if (ticks !== undefined) {
        const offset = this.roundMoves.tickOffset;
        toggles = offset === undefined || Number.isNaN(offset) ? undefined : (ticks + offset) % 2;
      }
      // (ASK 59: two Devil Shields' Special in the same round has its own parity (offset 19, 6 of 6 recorded rounds), distinct from
      // either one acting alone; a single enemyMove() call cannot know in advance the round will turn out this way, so this is resolved
      // here, once the round's moves are all known)
      if (ticks !== undefined && this.roundEnemyMoves.has('DEVIL_SHIELD.Specialx2'))
        toggles = (ticks + 19) % 2;
      this.index = toggles === undefined ? undefined : ((this.idx0 ?? this.index) + toggles) % 2;
      // Luc's Flaming Arrow killed Crystal Core this round: its first spawn's draw buffer index is the next prompt's
      if (
        casts === 1 &&
        bossDied &&
        !partyAttacked &&
        this.roundMoves.castList[0] === 'FlamingArrow'
      )
        this.killPadIdx = this.index;
    }
  }

  /**
   * The enemy window's two blocks scale with the living enemies (15 cells each, 2 and 1 bytes per cell): the rebuild's sizes follow.
   * @param {number | undefined} enemies
   */
  resizeEnemyWindow(enemies) {
    // the enemy window (the second of the eight: blocks 7 and 8 of the 44) is 15 cells per living enemy, 2 and 1 bytes per cell
    if (enemies !== undefined && enemies > 0) {
      const [text, attr] = [30 * enemies, 15 * enemies].map((n) => Math.ceil(n / 8) * 8);
      if (this.menuRebuild[7] !== text || this.menuRebuild[8] !== attr) {
        this.menuRebuild = [...this.menuRebuild];
        this.menuRebuild[7] = text;
        this.menuRebuild[8] = attr;
        this.menuSizeChanged = true;
      }
    }
  }

  /**
   * The rebuild's blocks lie over the round's move blocks: the words the move table gave stay where the menu build does not write (the build's bits are its own).
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   * @param {Map<number, number>} knownBefore - the known words before the rebuild
   */
  restoreMoveTableWords(ptrs, knownBefore) {
    // the rebuild's blocks lie over the round's move blocks: the move table's words there are what the move wrote (the menu builder's own words come after and win)
    const payloads = ptrs.flatMap((p, i) =>
      p === null ? [] : [[p, p + (this.state.heap.u32(p - 4) - 1) * 8, i]],
    );
    // (the allocator's own words, the blocks' headers, are never the move's: the rebuild's allocations and frees wrote them over its blocks)
    const headerWords = new Set(
      this.restoreTableWords.size === 0
        ? []
        : (arenaBlocks(this.state.heap) ?? []).flatMap((b) => [b.addr, b.addr + 4]),
    );
    // (the bits the build writes, for this party and enemy count, in the blocks it just allocated)
    const sizes = this.menuParams ? menuBlockSizes(this.menuParams) : [];
    const buildWrites =
      this.menuParams &&
      ptrs.length === 44 &&
      ptrs.every((p, i) => p !== null && (this.state.heap.u32(p - 4) - 1) * 8 === sizes[i])
        ? menuBuildWrites(/** @type {number[]} */ (ptrs), this.menuParams)
        : undefined;
    /** @param {number} a @returns {[number, number] | undefined} the word's built bits and their values */
    const builtAt = (a) => {
      let mask = 0;
      let value = 0;
      for (let i = 0; i < 4; i++) {
        const byte = buildWrites?.get(a + i);
        if (!byte) continue;
        mask |= byte[0] << (8 * i);
        value |= (byte[1] & byte[0]) << (8 * i);
      }
      return mask === 0 ? undefined : [mask >>> 0, value >>> 0];
    };
    for (const a of this.restoreTableWords) {
      if (headerWords.has(a)) {
        if (this.state.known.has(a) || this.state.partial.has(a)) {
          this.state.known.delete(a);
          this.state.partial.delete(a);
        }
        continue;
      }
      const partialEntry = this.moveTablePartial.get(a);
      // (a word the allocator wrote since is its own)
      if (partialEntry && (this.state.allocWrites?.get(a) ?? 0) > partialEntry[1]) continue;
      const partialWord = partialEntry?.[0];
      const table = partialWord ?? knownBefore.get(a);
      if (table === undefined || (partialWord === undefined && this.state.known.has(a))) continue;
      // (only inside a rebuilt block's payload: the allocator's own words are not the move's)
      const block = payloads.find(([lo, hi]) => a >= lo && a < hi);
      if (!block) continue;
      const [lo, , index] = block;
      const wordIndex = (a - lo) / 4;
      // (a word the menu handlers change after the build is not the move's nor the build's)
      if (MENU_RUNTIME_BY_BLOCK[index]?.has(wordIndex) || MENU_VARIABLE.has(index)) {
        this.state.heap.over.set(a, table);
        this.state.known.delete(a);
        this.state.partial.delete(a);
        this.state.unknown.add(a);
        continue;
      }
      // (the menu object's first words are lists and counters the build mostly does not write: what they held is not what the move left)
      if (index === 0 && wordIndex < 64 && !builtAt(a)) {
        this.state.known.delete(a);
        this.state.partial.delete(a);
        this.state.unknown.add(a);
        continue;
      }
      // (the bits the build writes are its own, the rest of the word is the move's)
      const built = builtAt(a);
      // (a small block, a window's object or the cursor, holds the earlier menu's words where the build does not write: not the move's residue)
      if (block[1] - block[0] < 360 && !(built && built[0] === 0xffffffff)) {
        this.state.known.delete(a);
        this.state.partial.delete(a);
        this.state.unknown.add(a);
        continue;
      }
      if (built) {
        const [mask, value] = built;
        const known = partialWord === undefined ? 0xffffffff : 0x00ffffff;
        const word = ((value & mask) | (table & known & ~mask)) >>> 0;
        if ((known | mask) >>> 0 === 0xffffffff) {
          this.state.heap.over.set(a, word);
          this.state.known.set(a, word);
          this.state.partial.delete(a);
          this.state.unknown.delete(a);
        } else if (((known | mask) & 0x00ffffff) === 0x00ffffff) {
          this.state.heap.over.set(a, word & 0x00ffffff);
          this.state.known.delete(a);
          this.state.partial.add(a);
          this.state.unknown.add(a);
        }
        continue;
      }
      this.state.heap.over.set(a, table);
      if (partialWord !== undefined) {
        this.state.known.delete(a);
        this.state.partial.add(a);
        this.state.unknown.add(a);
        continue;
      }
      this.state.known.set(a, table);
      this.state.partial.delete(a);
      this.state.unknown.delete(a);
    }
  }

  /**
   * A rebuilt menu block that lies where the same-sized one did holds the words that menu held, when no recorded image says otherwise.
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   * @param {[number, number][]} roundRanges - the blocks the round allocated
   * @returns {Set<number>} the allocator's header words of the rebuilt blocks (they are its own)
   */
  restoreOldMenuWords(ptrs, roundRanges) {
    // a rebuilt menu block that lies where the same-sized one did holds the words that menu held, when no recorded image says otherwise:
    // the packet buffers' words past the menu's stream, and inside it the words both buffers hold alike (the scene's animated primitives differ
    // frame by frame, so between the two buffers); the other blocks only in a round without a move or a cast
    const quiet =
      this.roundMoves.attack === undefined &&
      !this.roundMoves.special &&
      !this.roundMoves.unmodelled &&
      this.roundMoves.casts === 0 &&
      this.engineAttacks.size === 0 &&
      this.actionDirty.size === 0;
    // (the allocator's header words of the rebuilt blocks are its own)
    const headers = new Set(ptrs.flatMap((p) => (p === null ? [] : [p - 8, p - 4])));
    // a carved block's first header word is the memory's stale one (the free list's pointer is written only into free blocks): after a round with a move it lies in the move's blocks' words, which are not modelled
    if (this.roundMoves.unmodelled)
      for (const p of ptrs) {
        if (p === null) continue;
        this.state.known.delete(p - 8);
        this.state.partial.delete(p - 8);
        this.state.unknown.add(p - 8);
      }
    if (!this.pendingMenuImage)
      for (const p of ptrs) {
        const was = p === null ? undefined : this.menuSnapshot.get(p);
        if (!was || (this.state.heap.u32(p - 4) - 1) * 8 !== was.size) continue;
        const packet = this.packetBlocks.includes(p);
        const other = packet
          ? this.menuSnapshot.get(this.packetBlocks.find((q) => q !== p) ?? 0)
          : undefined;
        for (const [a, word] of was.words) {
          if (headers.has(a) || this.frozenUnknown.has(a)) continue;
          const w = this.frozenWords.get(a) ?? word;
          // (a word under a block the round's move allocated holds what the move wrote there: only a move table's words are known; the Elite Soldier, Hawk Man oracles)
          if (roundRanges.some(([lo, hi]) => a >= lo && a < hi) && !this.moveTableWords.has(a))
            continue;
          // (and a move table's word there stays the table's: the old menu's word is not what the move wrote)
          if (
            this.restoreTableWords.has(a) &&
            (this.state.known.has(a) || this.moveTablePartial.has(a))
          )
            continue;
          if (packet) {
            const inStream = a < p + this.streamEnd;
            const twin = other?.words.get(a - p + (this.packetBlocks.find((q) => q !== p) ?? 0));
            if (inStream && (!quiet || twin === undefined || twin !== w)) continue;
          } else if (!quiet) continue;
          this.state.heap.over.set(a, w);
          this.state.known.set(a, w);
          this.state.partial.delete(a);
          this.state.unknown.delete(a);
        }
      }
    return headers;
  }

  /**
   * The rebuild moved the menu (a window of another size): the next round frees the blocks where they are now, and the packet blocks' old words are not the game's.
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   */
  relayoutMenuBlocks(ptrs) {
    // the blocks carve from the tail of the free block, so a window of another size moves every later block: the next round frees the
    // new ones (in the menu's destroy order: per window the text, attribute, two prim arrays, the window; then the object, the menu, the buffers)
    const at = /** @type {number[]} */ (ptrs);
    this.menuBlocks = [];
    for (let k = 0; k < 8; k++)
      this.menuBlocks.push(
        at[2 + 5 * k],
        at[3 + 5 * k],
        at[4 + 5 * k],
        at[5 + 5 * k],
        at[1 + 5 * k],
      );
    this.menuBlocks.push(at[41], at[0], at[42], at[43]);
    // (the two 6000-byte packet blocks moved with them: the old ones' words are not what the game's draws left there, so they are not known)
    for (const old of this.packetBlocks)
      if (
        old !== at[42] &&
        old !== at[43] &&
        old >= 0x80182000 &&
        old + 6000 <= 0x80182000 + 0x18000
      )
        for (let w = old; w < old + 6000; w += 4) {
          this.state.known.delete(w);
          this.state.partial.delete(w);
          this.state.unknown.add(w);
        }
    this.packetBlocks = [at[42], at[43]];
    this.menuRanges = this.menuBlocks.map((p) => [p, p + (this.state.heap.u32(p - 4) - 1) * 8]);
    this.menuSizeChanged = false;
  }

  /**
   * A round's move left a recorded image (Crystal Core's Special and kills): its words over the rebuilt menu, then the kill cast's trail words.
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   * @param {Map<number, number>} knownBefore
   * @param {Set<number>} unknownBefore
   * @param {boolean} bossDied
   */
  applyPendingMenuImage(ptrs, knownBefore, unknownBefore, bossDied) {
    const { ptrs: moveBlocks, kill, byPhase, derived } = this.pendingMenuImage;
    const killed = this.roundMoves.casts > 0 && bossDied && kill !== undefined;
    const image =
      (killed ? kill : undefined) ??
      (byPhase && this.idx0 !== undefined
        ? this.idx0 === 1
          ? byPhase.slow
          : byPhase.fast
        : undefined) ??
      this.pendingMenuImage.image;
    if (killed) this.pendingHit = null;
    const trail = killed ? this.roundMoves.trail : [];
    // the blocks of the move first (a block of the move that lies under the menu holds the menu's words now: the menu image after it
    // says the same, constant words only)
    // (a Special derived from its code keeps its words outside the rebuilt menu: the rebuild leaves them as they were)
    if (this.party !== 'L-fire')
      this.applyImage(
        image.blocks,
        moveBlocks,
        (_i, n) => n - 1,
        (a) =>
          this.actionDirty.has(a) ||
          // (the kill image is the kill cast's own words: they are the image's)
          (!killed && this.castDirty.has(a)) ||
          (derived && !this.menuRanges.some(([lo, hi]) => a >= lo - 8 && a < hi)),
      );
    // (a Special derived from its code: the menu object's words are the build's own writes over the move's words, below)
    const object = /** @type {number} */ (ptrs[0]);
    // (its stale bytes are the Special's only while nothing unmodelled has used the heap since the dump)
    // (the recorded image is the arena's only for the layout it was recorded in: where an Attack before the Special moved its blocks the model's
    // words are the only ones there are)
    const sameLayout = image.blocks.every(([n, ptr]) => moveBlocks[n - 1] === ptr);
    const objectDerived = derived && (!this.partyAttackHistory || !sameLayout);
    this.keptHistory = knownBefore;
    this.applyImage(
      image.menu,
      ptrs,
      (i) => i,
      (a) =>
        // (a word the Special's rolls gave and the rebuilt menu has not written: the image calls it varying, which it is from seed to seed)
        (!this.rollsInterleaved && this.specialRollWords?.has(a) === true) ||
        (objectDerived && a >= object - 8 && a < object + 12776),
    );
    this.keptHistory = undefined;
    if (objectDerived) this.applyMenuObject(ptrs, knownBefore, unknownBefore);
    // the kill image was recorded with the draw index 0 at the rebuild: at 1 the two packet buffers hold the other frames
    if (killed && this.idx0 === 1) this.swapPacketBuffers(/** @type {number[]} */ (ptrs));
    // the kill cast's own particle words: the low bits are the cast's (the next cast reads them), the top byte is the history the
    // cast did not write: the word is not known, but the heap holds the cast's value for the prediction
    for (const [addr, trailWord] of trail) {
      // a word that now lies in the rebuilt menu object: the gradient initialiser (FUN_800efad0) wrote its low 24 bits (the RGB) and,
      // in the words at p + 4 of its primitives, the code byte 0x30; the other words keep the cast particle's top byte
      // (ASK 4, kw_9e3779b1_kr*.txt)
      const word = gradientWord(addr - object, trailWord) ?? trailWord;
      this.state.heap.over.set(addr, word);
      this.state.known.delete(addr);
      this.state.partial.add(addr);
      this.state.unknown.add(addr);
    }
    this.pendingMenuImage = null;
    // (the Special's roll words that lie under the rebuilt menu are not the recorded run's either)
    if (this.roundMoves.special && this.specialUnknown) this.forgetSpecialRolls();
  }

  /**
   * The two 6000-byte packet blocks are allocated again with the menu, over what the last round left in them: the words a cast, a Special and a Soul Eater cast left there past the stream stay.
   * @param {Map<number, number>} knownBefore
   * @param {Set<number>} headers - the rebuilt blocks' allocator header words
   */
  restoreStreamTailWords(knownBefore, headers) {
    // the two 6000-byte packet blocks are allocated again with the menu, over what the last round left in them: the draw writes the
    // prompt's stream from the start (the dump's words, while the text is the same) and what lies past its end is still what a cast left.
    // The words the Explosion left (its pool C trail words) are the ones followed.
    for (const addr of this.trailWords) {
      const word = this.inMenuStream(addr) ? this.state.heap.u32(addr) : knownBefore.get(addr);
      if (word === undefined) continue;
      this.state.known.set(addr, word >>> 0);
      this.state.partial.delete(addr);
      this.state.unknown.delete(addr);
    }
    // (so are the words a Crystal Core Special wrote there: its impact objects' packets lie in the packet block past the stream, where the rebuild
    // writes nothing: ASK 31, the impact packets' corners are the arena's words at the next prompt)
    for (const [addr, word] of this.rollsInterleaved ? [] : (this.specialRollWords ?? [])) {
      if (
        headers.has(addr) ||
        this.inMenuStream(addr) ||
        !this.packetBlocks.some((b) => addr >= b && addr < b + 6000)
      )
        continue;
      this.state.heap.over.set(addr, word >>> 0);
      this.state.known.set(addr, word >>> 0);
      this.state.partial.delete(addr);
      this.state.unknown.delete(addr);
    }
    // (so are the words a Soul Eater cast wrote there: the ring blocks' words the stream does not reach)
    for (const addr of this.slotWords) {
      if (
        headers.has(addr) ||
        this.inMenuStream(addr) ||
        !this.packetBlocks.some((b) => addr >= b && addr < b + 6000)
      )
        continue;
      const word = knownBefore.get(addr);
      if (word === undefined) continue;
      this.state.heap.over.set(addr, word >>> 0);
      this.state.known.set(addr, word >>> 0);
      this.state.partial.delete(addr);
      this.state.unknown.delete(addr);
    }
  }

  /**
   * Words that follow the fight, not the menu: the scratchpad stack pointers and the words a Special's draws overwrite in the packet buffers are not known.
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   */
  forgetPacketScratch(ptrs) {
    const forget = (/** @type {number} */ a) => {
      this.state.known.delete(a);
      this.state.partial.delete(a);
      this.state.unknown.add(a);
    };
    for (const p of [ptrs[42], ptrs[43]]) {
      if (p === null) continue;
      for (let o = 0; o < 6000; o += 4) {
        const w = this.state.known.get(p + o);
        if (w !== undefined && w >>> 12 === 0x7e3fb) forget(p + o);
      }
    }
    // (what a Special draws into the packet buffers: the words the oracles show it overwrites, scripts/learnPacketScratch.js)
    const plain = [...this.roundEnemyMoves].filter((m) => !/\.AttackHit(x2)?$/.test(m)).sort();
    // (a move's own words, and the words of the combination when the round had several: Attack missed and a Special, each also drew its own)
    for (const move of plain.length > 1 ? [...plain, plain.join('+')] : plain) {
      const scratch = PACKET_SCRATCH[move];
      if (!scratch) continue;
      for (const [buffer, offsets] of Object.entries(scratch)) {
        // ('free': absolute addresses in free memory, the stale words of a merged-away header the game overwrote)
        if (buffer === 'free') {
          for (const a of offsets) forget(a);
          continue;
        }
        const p = this.menuBlocks[Number(buffer)];
        if (p !== null && p !== undefined) for (const o of offsets) forget(p + o);
      }
    }
  }

  /**
   * The names the Fight menu shows, read from the prompt's text cells (the party's in window 0, the enemies' in window 1): they do not change in a fight.
   * @returns {{ party: string[], enemies: string[] } | undefined}
   */
  readMenuNames() {
    const [t0, t1] = [this.menuBlocks[0], this.menuBlocks[5]];
    if (t0 === undefined || t1 === undefined) return undefined;
    const cells = (
      /** @type {number} */ ptr,
      /** @type {number} */ from,
      /** @type {number} */ n,
    ) => {
      const out = [];
      for (let i = from; i < from + n; i++) {
        const a = ptr + ((2 * i) & ~3);
        const word =
          this.state.known.get(a) ??
          (this.state.unknown.has(a) ? undefined : this.state.heap.u32(a));
        // (an enemy row's last cell, the odd one of a lone enemy's text block, is blank under any name that fits: a name has at most 14 characters)
        if (word === undefined && n === 15 && i === from + 14) {
          out.push(0x10);
          continue;
        }
        if (word === undefined) return undefined;
        out.push(i % 2 === 0 ? word & 0xffff : word >>> 16);
      }
      return out;
    };
    const party = [];
    for (let r = 0; r < 6; r++) {
      const row = cells(t0, r * 17, 8);
      const name = row && glyphName(row);
      if (name === undefined || name === '') return undefined;
      party.push(name);
    }
    const enemies = [];
    const rows = Math.floor(((this.state.heap.u32(t1 - 4) - 1) * 8) / 30);
    for (let r = 0; r < rows; r++) {
      const row = cells(t1, r * 15, 15);
      const name = row && glyphName(row);
      if (name === undefined || name === '') return undefined;
      enemies.push(name);
    }
    return { party, enemies };
  }

  /**
   * The next prompt's Fight menu: the text cells and attributes of the three windows and the stream the draw writes into the two packet blocks, from the
   * party's HP at the round's end (the menu stream tests: every word of 162 prompts). A text cell with a blank has no packet, so the stream's length follows the
   * digits of the HP; what lies past it is what the closing menu and the earlier stream left.
   * @param {(number | null)[]} ptrs - the rebuild's blocks
   * @param {{ hp: number[], maxHp: number[], enemyAlive?: boolean[], roundRanges?: [number, number][] }} info - `roundRanges`: the blocks the round allocated before the rebuild
   */
  drawMenu(ptrs, { hp, maxHp, enemyAlive, roundRanges = [] }) {
    const names = /** @type {{ party: string[], enemies: string[] }} */ (this.menuNames);
    const living = names.enemies.filter((_, i) => enemyAlive?.[i] ?? true);
    const windows = windowText({
      party: names.party.map((name, i) => ({ name, hp: hp[i] ?? 0, maxHp: maxHp[i] ?? 0 })),
      enemies: living,
      canRun: !this.letGo,
    });
    if (!windows) return;
    /** @type {(addr: number, word: number) => void} */
    const put = (addr, word) => {
      this.state.heap.over.set(addr, word >>> 0);
      this.state.known.set(addr, word >>> 0);
      this.state.partial.delete(addr);
      this.state.unknown.delete(addr);
    };
    // the text (two 16-bit cells a word) and the attributes (a byte a cell) of window k, in the blocks the rebuild allocated
    windows.forEach((win, k) => {
      const [text, attr] = [ptrs[2 + 5 * k], ptrs[3 + 5 * k]];
      // (the last cells of a window whose size is not a whole word: the rest of the word is what the same block held in the menu before, where the snapshot has it)
      /** @param {number | null | undefined} block @param {number} offset @param {number} value @param {number} mask */
      const partWord = (block, offset, value, mask) => {
        if (block === null || block === undefined || this.roundMoves.bulk) return;
        const addr = block + (offset & ~3);
        const old = this.menuSnapshot.get(block)?.words.get(addr);
        if (old !== undefined) put(addr, ((old & ~mask) | (value & mask)) >>> 0);
      };
      if (text !== null && text !== undefined)
        for (let i = 0; i + 1 < win.text.length; i += 2)
          put(text + 2 * i, win.text[i] | (win.text[i + 1] << 16));
      if (win.text.length % 2 === 1) {
        const i = win.text.length - 1;
        partWord(text, 2 * i, win.text[i] << (16 * (i % 2)), 0xffff << (16 * (i % 2)));
      }
      if (attr !== null && attr !== undefined)
        for (let i = 0; i + 3 < win.attr.length; i += 4)
          put(
            attr + i,
            win.attr[i] |
              (win.attr[i + 1] << 8) |
              (win.attr[i + 2] << 16) |
              (win.attr[i + 3] << 24),
          );
      if (win.attr.length % 4 !== 0) {
        let value = 0;
        let mask = 0;
        for (let i = win.attr.length - (win.attr.length % 4); i < win.attr.length; i++) {
          value |= win.attr[i] << (8 * (i % 4));
          mask |= 0xff << (8 * (i % 4));
        }
        partWord(attr, win.attr.length - 1, value >>> 0, mask >>> 0);
      }
    });
    // the build's uv words of all eight windows' prims, the ones the draw never reaches (windows 3-5 and 7) included
    for (let k = 0; k < 4; k++)
      for (const buffer of [0, 1]) {
        const array = ptrs[4 + 5 * k + buffer];
        if (array === null || array === undefined) continue;
        for (const [a, w] of primBuildWords(k, array)) put(a, w);
      }
    let end = 0;
    for (const buffer of [0, 1]) {
      const block = ptrs[42 + buffer];
      if (block === null || block === undefined) continue;
      const words = menuStream({
        windows,
        buffer,
        block,
        prims: (k) => /** @type {number} */ (ptrs[4 + 5 * k + buffer]),
      });
      for (const [a, w] of words) {
        put(a, w);
        if (a >= block && a < block + 6000) end = Math.max(end, a + 4 - block);
      }
      // past the stream: what the closing menu and the earlier stream left, where the heap knows it
      const was = this.menuSnapshot.get(block);
      for (const [a, w] of was?.words ?? []) {
        if (a < block + end || a >= block + 6000 || this.streamBackupHeader(a, ptrs)) continue;
        // (a word under a block the round's move allocated holds what that move wrote there: only a move table's words are known)
        if (roundRanges.some(([lo, hi]) => a >= lo && a < hi) && !this.moveTableWords.has(a))
          continue;
        if (
          this.restoreTableWords.has(a) &&
          (this.state.known.has(a) || this.moveTablePartial.has(a))
        )
          continue;
        // (the closing menu's packets over it, or unknown where their words are)
        const v = this.streamOverlay.has(a) ? this.streamOverlay.get(a) : w;
        if (v !== undefined) put(a, v);
      }
    }
    if (end > 0) this.streamEnd = end;
  }

  /** @param {number} a @param {(number | null)[]} ptrs */
  streamBackupHeader(a, ptrs) {
    return ptrs.some((p) => p !== null && (a === p - 8 || a === p - 4));
  }

  /**
   * Replays recorded block images as known writes: every payload word that is constant between the recorded seeds becomes known; a
   * varying word stays unknown. A block whose pointer is not where the image was recorded (another layout) is skipped.
   * @param {import('./EnemyMoveImages.js').BlockImage[]} blocks
   * @param {(number | null)[]} ptrs - the pointers the allocations got, by allocation index
   * @param {(index: number, n: number) => number} indexOf - the block's index in `ptrs`, from its position in `blocks` and its number
   * @param {(addr: number) => boolean} skip - words the image must not claim
   * @param {Map<number, number>} [history] - the known words from before the move's allocations: a word the move only wrote the low three
   *   bytes of (`topOnly`) keeps its top byte from there, when it was known (the word stays unknown, holding that estimate)
   * @param {boolean} [applyKept] - the image's kept words are applied too: the heap built that history itself (it ran the recorded
   *   scenario, whose history the image holds), so it has no better value; a heap started from a dump keeps the dump's words
   * @returns {number} the number of words made known
   */
  applyImage(blocks, ptrs, indexOf, skip, history, applyKept = false) {
    let known = 0;
    blocks.forEach(([n, ptr, hex, varying, keep, topOnly, low12], position) => {
      if (ptrs[indexOf(position, n)] !== ptr) return;
      const skipWord = new Set(varying);
      const kept = new Set(keep);
      const top = new Set(topOnly);
      const low = new Set(low12);
      for (let i = 0; i < hex.length / 8; i++) {
        const addr = ptr + 4 * i;
        // a kept word is the battle's history, left as the heap has it
        if (skip(addr)) continue;
        if (this.slotWords.has(addr) && !(kept.has(i) && !applyKept)) {
          // (the image's word is the recording's cast history there: the words this heap's cast left are not known to survive it)
          this.state.known.delete(addr);
          this.state.partial.delete(addr);
          this.state.unknown.add(addr);
          continue;
        }
        if (kept.has(i) && !applyKept) {
          // the move did not write it: it holds what the dump had there (the heap's own words were made unknown by the allocation)
          if (!this.state.known.has(addr)) {
            const { view, base } = this.state.heap;
            // (a word known before the rebuild's allocation, a cast's trail word: it is that word still)
            this.state.known.set(
              addr,
              this.keptHistory?.get(addr) ?? view.getUint32(addr - base, true),
            );
            this.state.partial.delete(addr);
            this.state.unknown.delete(addr);
          }
          continue;
        }
        if (top.has(i) && !skip(addr)) {
          const before = history?.get(addr) ?? this.state.heap.over.get(addr);
          if (before !== undefined) {
            const low = parseInt(hex.slice(i * 8, i * 8 + 8), 16) & 0xffffff;
            // the top byte is the battle's history as this heap has it, which the recording does not confirm: the word stays unknown,
            // with the best value in the heap (the spells read the low bits)
            this.state.heap.over.set(addr, (((before >>> 24) << 24) | low) >>> 0);
            this.state.known.delete(addr);
            this.state.partial.add(addr);
            this.state.unknown.add(addr);
            continue;
          }
        }
        if (low.has(i) && skipWord.has(i)) {
          // varies between seeds in the high bits only: the low 12 bits are the same in every seed and are all a particle spell reads
          this.state.heap.over.set(addr, parseInt(hex.slice(i * 8, i * 8 + 8), 16) >>> 0);
          this.state.known.delete(addr);
          this.state.partial.add(addr);
          this.state.unknown.add(addr);
          continue;
        }
        if (skipWord.has(i)) {
          // a word that varies between seeds: its value is not known, whatever an earlier image said
          this.state.known.delete(addr);
          this.state.partial.delete(addr);
          this.state.unknown.add(addr);
          continue;
        }
        this.state.known.set(addr, parseInt(hex.slice(i * 8, i * 8 + 8), 16) >>> 0);
        this.state.partial.delete(addr);
        this.state.unknown.delete(addr);
        known++;
      }
    });
    return known;
  }

  /**
   * The words of the freed Fight menu's blocks as they stand in a round before the menu is rebuilt: constant words known, varying
   * words unknown (nothing allocated them, so no event marks them unknown), kept words left as the heap has them.
   * @param {import('./EnemyMoveImages.js').BlockImage[]} blocks
   */
  applyStaleMenu(blocks) {
    const menu = new Set(this.menuBlocks);
    for (const [, ptr, hex, varying, keep] of blocks) {
      if (!menu.has(ptr)) continue;
      const varies = new Set(varying);
      const kept = new Set(keep);
      for (let i = 0; i < hex.length / 8; i++) {
        if (kept.has(i)) continue;
        const addr = ptr + 4 * i;
        if (varies.has(i)) {
          this.state.known.delete(addr);
          this.state.partial.delete(addr);
          this.state.unknown.add(addr);
        } else {
          this.state.known.set(addr, parseInt(hex.slice(i * 8, i * 8 + 8), 16) >>> 0);
          this.state.partial.delete(addr);
          this.state.unknown.delete(addr);
        }
      }
    }
  }

  /**
   * An action's recorded heap events (the HeapSpellEvents format) happen, e.g. an enemy move's footprint including the rebuilt menu
   * at its end.
   * @param {number[]} events
   * @returns {(number | null)[]} the payload pointer of each allocation
   */
  applyEvents(events) {
    return applyEvents(this.state, events);
  }

  /**
   * An enemy's move runs: its recorded heap events, if there are any (Crystal Core's Attack and Special so far). A move without
   * recorded events leaves the model as it is.
   * @param {string} enemyKey - the ENEMY_KEYS value
   * @param {string} moveName
   * @param {{ repeat?: boolean, phase?: 'fast' | 'slow', hit?: Hit, target?: number, round?: number, tick?: number, order?: string[], before?: number, dead?: boolean, rng?: RNG, landed?: boolean, statusRolls?: number[], statusGained?: number, bulkRolls?: number[], slot?: number, dispatchTick?: number, targetPosition?: number }} [options] - `rng`: the battle's RNG as the move starts (the Special's rolls follow it); `landed`: the Attack hit (a monster whose events differ); `statusRolls`: the six status rolls (0-99, party order) of a move that builds status icons, or `statusGained`: how many members gained the status (the battle's own); `slot`: the monster's place in its party (0-based); `targetPosition`: the formation position (1-6) of the member a move's swarm flies to; `dispatchTick`: the battle's tick the move was dispatched on (the first allocation's frame comes from it, `ENEMY_START_OFFSET`, when no `tick` is given); `repeat`: the move has
   *   run before in this battle although this heap has not seen it (the heap started from a dump taken after it): its image is then
   *   only used if the image is `repeatable`.
   *   `phase`: how a repeated Special's particles end ('fast' or 'slow'; heap_special_particle_end_frames.txt): each has its own
   *   in-round image. Not given: slow when round 1's Attack had an odd number of failed scan passes (23 of 23 slow seeds, 17 of 17
   *   fast ones), if this heap saw that Attack.
   *   `hit`: the Attack's hit-effect packets. Not given: made from the battle's own camera roll and scan passes (`cameraRoll`,
   *   `scanPass`) with `target` (the party slot hit, 1-based in party order) and `round`.
   * @returns {boolean} whether the move had recorded events
   */
  enemyMove(enemyKey, moveName, options = {}) {
    const { repeat = false, round = 1, tick, landed, dispatchTick } = options;
    this.enemyActed = true;
    {
      const name = `${enemyKey}.${moveName === 'Attack' && landed ? 'AttackHit' : moveName}`;
      // (a second use of the same move in the round is its own name: two Specials draw and free differently from one)
      this.roundEnemyMoves.add(this.roundEnemyMoves.has(name) ? `${name}x2` : name);
    }
    // (a monster without recorded events: its basic Attack's hit effect is the generic one, its other moves are not modelled)
    const events =
      (landed && moveName === 'Attack' ? ENEMY_MOVE_EVENTS[enemyKey]?.AttackHit : undefined) ??
      ENEMY_MOVE_EVENTS[enemyKey]?.[moveName] ??
      (moveName === 'Attack' && !ENEMY_MOVE_EVENTS[enemyKey] ? ENEMY_ATTACK_HIT : undefined);
    // (Crystal Core's moves come with recorded images of their own: the stream of the next prompt is theirs then)
    if (ENEMY_MOVE_ANCHORS[enemyKey]) this.roundMoves.recorded = true;
    else {
      // (the round's offset in frames, by the monster's move: two moves of different parity leave the index unknown)
      const offset = ROUND_TICK_OFFSET[`${enemyKey}/${moveName}`] ?? ROUND_TICK_OFFSET[enemyKey];
      const was = this.roundMoves.tickOffset;
      this.roundMoves.tickOffset =
        offset === undefined || (was !== undefined && (was - offset) % 2 !== 0)
          ? Number.NaN
          : (was ?? offset);
    }
    if (!events) {
      // (a move nobody modelled drew scene primitives all the same)
      this.roundMoves.unmodelled = true;
      return false;
    }
    // a monster whose moves are plain events with ticks (no image, no engine): the moves of a round are applied together in tick order, since two
    // monsters' moves overlap in time (one's spark is built while another's blocks are freed)
    const tickTable = ENEMY_MOVE_EVENT_TICKS[enemyKey];
    const startTick =
      dispatchTick === undefined
        ? tick
        : dispatchTick + (ENEMY_START_OFFSET[enemyKey]?.[moveName] ?? 0);
    const deferTicks =
      tickTable && !ENEMY_MOVE_ANCHORS[enemyKey] && startTick !== undefined
        ? ((landed && moveName === 'Attack' ? tickTable.AttackHit : undefined) ??
          // (a move whose timing depends on the party and the first round: the move's name, + Fast, + First)
          tickTable[
            `${moveName}${this.party === 'L-fire' ? 'Fast' : ''}${this.roundCount === 1 ? 'First' : ''}`
          ] ??
          tickTable[moveName])
        : undefined;
    // a monster's Special without its start tick cannot be placed among the round's other allocations (its loader and objects live 200 ticks): not modelled then
    if (
      !deferTicks &&
      moveName === 'Special' &&
      tickTable?.[moveName] &&
      !ENEMY_MOVE_ANCHORS[enemyKey]
    ) {
      this.roundMoves.unmodelled = true;
      return false;
    }
    if (deferTicks)
      return this.queueTimedEnemyMove(enemyKey, moveName, events, deferTicks, startTick, options);
    return this.applyRecordedEnemyMove(enemyKey, moveName, events, options);
  }

  /**
   * The ring builders of a monster's Special that run after the move's bulk (the Siren's and the Banshee's ring Specials): they write the ring blocks' words at the move's `rel` tick.
   * @param {string} enemyKey @param {string} moveName @param {number | undefined} startTick @param {number | undefined} slot - the monster's place in its party @param {number[] | undefined} bulkRolls
   * @returns {{ rel: number, apply: (ptrs: (number | null)[]) => void } | undefined}
   */
  specialRingHook(enemyKey, moveName, startTick, slot, bulkRolls) {
    /** @type {{ rel: number, apply: (ptrs: (number | null)[]) => void } | undefined} */
    let after;
    if (enemyKey.startsWith('SIREN') && moveName === 'Special')
      after = {
        rel: 22,
        apply: (ptrs) => {
          // (the rings sit at their caster (ASK 27: slot 7 y +0x32, slot 8 -0x32; SIREN_1 and SIREN_2 are slots 7 and 8), and the draw buffer of their last tick is
          // the one of the bulk's frame + 127)
          const bufferLast =
            this.idx0 === undefined ? undefined : (this.idx0 + startTick + 22 + 127 + 1) % 2;
          // (the first monster of the party is actor slot 7 at y +0x32, the second slot 8 at -0x32)
          const casterY = (slot ?? (enemyKey === 'SIREN_1' ? 0 : 1)) === 0 ? 0x32 : -0x32;
          // (and what the rings meet in their ordering-table buckets: the actors' sprites and the wrapper objects, from the bulk's 16 rolls)
          const objects =
            bulkRolls?.length === 16 && this.roster?.length === 6
              ? { rolls: bulkRolls, members: this.roster.length }
              : undefined;
          for (const a of applySirenRings(this.state, ptrs, { bufferLast, casterY, objects }))
            this.slotWords.add(a);
        },
      };
    // the Banshee's ring Special is the Siren's machine without wrapper objects (ASK 34): four rings of 32 segments at the actor's position (x, y, z - 70), the rings after the 48 of its second frame
    if (enemyKey === 'BANSHEE' && moveName === 'Special')
      after = {
        rel: 22,
        apply: (ptrs) => {
          const bufferLast =
            this.idx0 === undefined ? undefined : (this.idx0 + startTick + 22 + 127 + 1) % 2;
          for (const a of applySirenRings(this.state, ptrs, {
            bufferLast,
            casterY: 0,
            n: 32,
            z: -0x46,
            first: 2,
            camera: BANSHEE_CAMERA,
            objects:
              this.roster?.length === 6
                ? { members: 6, enemies: [{ slot: 7, position: [-128, 0, 0] }] }
                : undefined,
          }))
            this.slotWords.add(a);
          // the Special's control blocks at its end (ASK 36 part 2): the 48-byte one holds the four rings' header pointers, the centre (x, y, z - 70) and the counters; the 20-byte one its link to it
          const set = (
            /** @type {number | null | undefined} */ base,
            /** @type {number[]} */ words,
          ) => {
            if (base === null || base === undefined) return;
            words.forEach((w, k) => {
              if (w === undefined) return;
              const at = base + 4 * k;
              this.state.heap.over.set(at, w >>> 0);
              this.state.known.set(at, w >>> 0);
              this.state.unknown.delete(at);
              this.state.partial.delete(at);
            });
          };
          const rings = [2, 7, 12, 17].map((k) => ptrs[k] ?? 0);
          set(ptrs[1], [
            ...rings,
            -128,
            0,
            -70,
            /** @type {any} */ (undefined),
            70,
            2,
            0,
            0x01000000,
          ]);
          set(ptrs[0], [0, 0, /** @type {any} */ (undefined), ptrs[1] ?? 0, 0]);
        },
      };
    return after;
  }

  /**
   * A monster's move that is plain events with ticks (no image, no engine): queued at its start tick, applied with the round's other moves in tick order.
   * @param {string} enemyKey @param {string} moveName @param {number[]} events @param {[number, number][]} deferTicks - the move's tick groups
   * @param {number | undefined} startTick @param {Parameters<VfxHeap['enemyMove']>[2]} options
   * @returns {boolean}
   */
  queueTimedEnemyMove(enemyKey, moveName, events, deferTicks, startTick, options = {}) {
    const { landed, statusRolls, statusGained, bulkRolls, slot, targetPosition } = options;
    if (enemyKey === 'NECLORD' && moveName === 'ViktorSpecial') this.viktorStart = startTick;
    this.roundMoves.unmodelled = true;
    // (a move with a big block (a loader, rings) lands over the old menu's blocks: their words are not the old menu's)
    if (events.some((e) => e >= 1000)) this.roundMoves.bulk = true;
    let moveEvents = events;
    let groups = deferTicks;
    // the status icons the move builds for the members that gain the status (before the frees of the same frame)
    const status = ENEMY_STATUS_ICON[enemyKey];
    if (status && status.move === moveName && (statusRolls || statusGained !== undefined)) {
      const gained =
        statusGained ??
        /** @type {number[]} */ (statusRolls).filter((roll, i) => {
          if (roll >= status.chance || this.statusHeld.has(i)) return false;
          this.statusHeld.add(i);
          return true;
        }).length;
      // (the icon goes before the first group at or after its tick: Neclord's Bats has none at the icon's own)
      const at = deferTicks.findIndex(([rel]) => rel >= status.at);
      if (gained > 0 && at >= 0) {
        const offset = deferTicks.slice(0, at).reduce((n, [, count]) => n + count, 0);
        const icons = Array.from({ length: gained }, () => status.icon).flat();
        // (the icons' allocations come in the middle of the list: the frees after them that name a later allocation count them)
        const allocsBefore = events.slice(0, offset).filter((e) => e > 0).length;
        moveEvents = [
          ...events.slice(0, offset),
          ...icons,
          ...events.slice(offset).map((e) => (e < 0 && -e > allocsBefore ? e - icons.length : e)),
        ];
        groups = [...deferTicks.slice(0, at), [status.at, icons.length], ...deferTicks.slice(at)];
      }
    }
    const after = this.specialRingHook(enemyKey, moveName, startTick, slot, bulkRolls);
    // (the move's last group the game does after the round's menu rebuild)
    const late =
      ENEMY_MOVE_LATE[enemyKey]?.[moveName === 'Attack' && landed ? 'AttackHit' : moveName] ?? 0;
    this.pendingMoves.push({
      events: moveEvents,
      groups,
      start: startTick,
      after,
      late,
      enemyKey,
      name: moveName,
      prior: new Map(),
      // (the generated tables of a missed Attack are `AttackMiss`; a hand-written `Attack` table serves both)
      words:
        this.wrapperWords(enemyKey, moveName, bulkRolls, startTick, targetPosition) ??
        (moveName === 'Attack' && !landed
          ? (ENEMY_MOVE_WORDS[enemyKey]?.AttackMiss ?? ENEMY_MOVE_WORDS[enemyKey]?.Attack)
          : ENEMY_MOVE_WORDS[enemyKey]?.[moveName]),
    });
    return true;
  }

  /**
   * A move whose heap use is a recorded image or runs on the effect engine (Crystal Core's Attack and Special): its events in order with the party Attacks that wait for it, the image's words, the Special's derived blocks.
   * @param {string} enemyKey @param {string} moveName @param {number[]} events @param {Parameters<VfxHeap['enemyMove']>[2]} options
   * @returns {boolean}
   */
  applyRecordedEnemyMove(enemyKey, moveName, events, options = {}) {
    let { phase, hit } = options;
    const {
      repeat = false,
      target,
      round = 1,
      tick,
      order,
      before,
      dead,
      rng,
      landed,
      dispatchTick,
    } = options;
    // the Special's rolls from the RNG as it starts, when nothing else draws between its rolls (a party action that follows in the round
    // does: partyAction / the casts then say so)
    const rolls = moveName === 'Special' && rng ? specialRolls(rng) : undefined;
    this.specialRollWords = undefined;
    this.castDirty.clear();
    const history = new Map(this.state.known);
    // (the words the heap has no information on yet: the dump's arena words are the real ones everywhere else)
    const unknownBefore =
      moveName === 'Attack' || moveName === 'Special' ? new Set(this.state.unknown) : undefined;
    const tickGroups =
      (landed && moveName === 'Attack' ? ENEMY_MOVE_EVENT_TICKS[enemyKey]?.AttackHit : undefined) ??
      ENEMY_MOVE_EVENT_TICKS[enemyKey]?.[moveName];
    const anchor = ENEMY_MOVE_ANCHORS[enemyKey]?.[moveName];
    if (tickGroups && anchor && this.useEngine && this.roster && tick !== undefined) {
      this._preEnemyState = cloneState(this.state);
      this._enemyScheduleInfo = { events, tickGroups, tick, anchor };
    }
    // the party Attacks that were waiting for this move: they run amid its events, in frame order
    const waiting = this.pendingAttacks.splice(0);
    const merged =
      // (in a Special round only the Attacks whose whole run ends before the Special starts: the lag frames of its window are not computable)
      waiting.length > 0 && tickGroups && anchor && tick !== undefined
        ? this._mergeAttacks(
            waiting,
            events,
            tickGroups,
            tick + anchor.offset,
            moveName === 'Special',
          )
        : undefined;
    if (!merged) for (const action of waiting) this._footprint(action);
    const ptrs =
      merged ??
      (tickGroups
        ? new EventSchedule(this.state, events, tickGroups).applyAll()
        : applyEvents(this.state, events));
    if (this._preEnemyState) this._enemyPtrs = ptrs;
    const images = ENEMY_MOVE_IMAGES[enemyKey]?.[moveName];
    {
      const shape = images?.[this.party]?.next ?? images?.['L-fire']?.next;
      this.lastMoveBlocks = (shape?.blocks ?? [])
        .filter(([n, ptr]) => ptrs[n - 1] === ptr)
        .map(([, ptr, hex]) => /** @type {[number, number]} */ ([ptr, hex.length / 8]));
    }
    let mine = images?.[this.party];
    const key = `${enemyKey}/${moveName}`;
    // an image is what the move wrote the first time (the Special's particles end at a frame that depends on the round's timing): a
    // move that runs again leaves its blocks unknown unless the image was checked on a repeat
    // `modeled`: this heap applied the move's image itself earlier (a heap started from a dump after it holds the real words instead)
    const modeled = this.movesSeen.has(key);
    const repeated = repeat || modeled || this.assumedMoves.has(key);
    if (moveName === 'Special' && repeated) {
      phase ??= this.specialPhase;
      // the draw buffer index at the Special's bulk alloc is the phase (0 fast, 1 slow): the cast round's start index plus one tick per
      // party member that has acted before Crystal Core, plus one (heap_turnorder, 40 of 40; with 3 members before it the earlier 62 of 62)
      if (this.idx0 !== undefined && before !== undefined)
        phase ??= (this.idx0 + before + 1) % 2 === 1 ? 'slow' : 'fast';
    }
    if (moveName === 'Special' && before !== undefined) this.specialBefore = before;
    // the Special's own blocks were derived from its code (the image then only supplies the words the Fight menu covers)
    let specialDerived = false;
    const phased =
      phase === 'fast'
        ? mine?.inRoundFast
        : phase === 'slow' && repeated
          ? mine?.inRoundSlow
          : undefined;
    // (the hit effect's blocks are the same allocations on every Attack: its tables, not the image, give their words)
    const hitImage = mine;
    if (!phased && repeated && !mine?.repeatable) mine = undefined;
    this.movesSeen.add(key);
    // the menu is rebuilt at the round's end; its image is that party's next-prompt one, else the first recording's
    const next = (mine ?? images?.[this.party])?.next ?? images?.['L-fire']?.next;
    // the Special's bulk index: the round's index plus the ticks to the bulk allocation (48 + 3 per member polled before Crystal Core)
    const specialBulk =
      this.idx0 !== undefined && before !== undefined
        ? (this.idx0 + before + 1) % 2
        : (phase ?? (this.party === 'L-fire' ? 'fast' : 'slow')) === 'slow'
          ? 1
          : 0;
    if (phased) {
      // a repeated Special lands over the first one's freed blocks and the rebuilt menu: its own words from the model of its code, with the
      // heap's words from before as the stale ones; the image only supplies what the menu's blocks cover
      // (a repeated Special's recorded image holds the words the recorded first Special left: when an earlier Special's blocks were not where the image was recorded,
      // the model's words (the history's top bytes kept) are the only ones there are)
      specialDerived =
        moveName === 'Special' &&
        (!this.partyAttackHistory || this.specialShifted) &&
        this.applySpecialModel(ptrs, history, unknownBefore ?? new Set(), specialBulk, rolls);
      const inMenuHeader = (/** @type {number} */ a) =>
        this.menuRanges.some(([lo, hi]) => a >= lo - 8 && a < hi);
      this.applyImage(
        phased.blocks,
        ptrs,
        (_position, n) => n - 1,
        specialDerived ? (a) => !inMenuHeader(a) : () => false,
        history,
        modeled,
      );
      // the menu words the repeated round rewrites (two blocks swap contents): the phase image has their values
      // and, for a heap that built the first Special's history itself, the history words that follow the phase
      this.applyStaleMenu((modeled && phased.menuModeled) || phased.menu);
    } else if (mine?.inRound) {
      // the arena as a cast in this round sees it: the move's blocks, and the freed Fight menu's blocks as they stand (not rebuilt yet),
      // except the words the round did not change (the image lists them): those are the battle's history (e.g. the kill spell's residue).
      // The Special's own blocks come from the model of its code when it covers them (the image otherwise)
      if (
        moveName === 'Special' &&
        !repeated &&
        !mine.inRound.blocks.every(([n, ptr]) => ptrs[n - 1] === ptr)
      )
        this.specialShifted = true;
      specialDerived =
        moveName === 'Special' &&
        !repeated &&
        this.applySpecialModel(
          ptrs,
          history,
          unknownBefore ?? new Set(),
          // (the index at the round's confirm, plus the ticks to the bulk allocation: 48 + 3 per member polled before Crystal Core;
          // without the index, the recorded party's own: 1 for the slow party, 0 for the fast one)
          this.idx0 !== undefined && before !== undefined
            ? (this.idx0 + before + 1) % 2
            : (phase ?? (this.party === 'L-fire' ? 'fast' : 'slow')) === 'slow'
              ? 1
              : 0,
          rolls,
        );
      // (the words the Fight menu's blocks cover stay the image's for now: the freed menu keeps being drawn into them every frame, and
      // its window draw is not modelled; elsewhere the model's words are the move's own)
      // (a block's 8-byte header, which the rebuild's allocation rewrites, counts with it)
      const inMenu = (/** @type {number} */ a) =>
        this.menuRanges.some(([lo, hi]) => a >= lo - 8 && a < hi);
      this.applyImage(
        mine.inRound.blocks,
        ptrs,
        (_position, n) => n - 1,
        specialDerived ? (a) => !inMenu(a) : () => false,
      );
      this.applyStaleMenu(mine.inRound.menu);
      // (a word the model leaves to a roll is not the recorded run's: the image's value is another run's roll)
      if (specialDerived) this.forgetSpecialRolls();
      if (repeated)
        for (const addr of mine.repeatUnknown ?? []) {
          this.state.known.delete(addr);
          this.state.partial.delete(addr);
          this.state.unknown.add(addr);
        }
    } else if (mine?.next) {
      // the image is the arena at the next prompt; a cast later in this round runs before the menu is rebuilt, so the words the rebuilt
      // menu covers are not the image's yet (the menu's own image is applied when it is rebuilt)
      const inMenu = (/** @type {number} */ a) =>
        this.menuRanges.some(([lo, hi]) => a >= lo && a < hi);
      this.applyImage(mine.next.blocks, ptrs, (_position, n) => n - 1, inMenu);
    }
    // the launch blocks' never-stored bytes are the arena's, not the recorded run's (ASK 30)
    if (enemyKey === 'CRYSTAL_CORE' && moveName === 'Attack' && mine && !phased) {
      const burst = tick !== undefined && anchor ? tick + anchor.offset : undefined;
      applyLaunchPads(this.state, ptrs, {
        parity:
          burst !== undefined && this.idx0 !== undefined ? (this.idx0 + burst - 1) % 2 : undefined,
        history,
        unknownBefore: unknownBefore ?? new Set(),
      });
    }
    // a Crystal Core Attack without a recorded image (a repeat, or a party the image was not recorded for): the launch groups' words from the
    // builder's rules, over what the heap held there
    if (enemyKey === 'CRYSTAL_CORE' && moveName === 'Attack' && !mine && !phased) {
      const burst = tick !== undefined && anchor ? tick + anchor.offset : undefined;
      applyLaunchWords(this.state, ptrs, {
        members: this.roster?.length ?? 6,
        parity:
          burst !== undefined && this.idx0 !== undefined ? (this.idx0 + burst - 1) % 2 : undefined,
      });
    }
    // the fast party's first Special is its bulk-0 image: at bulk index 1 the two draw buffers' G4 records swap contents
    if (
      moveName === 'Special' &&
      !phased &&
      !specialDerived &&
      this.party === 'L-fire' &&
      specialBulk === 1
    )
      this.applyBulkSwap(ptrs);
    if (moveName === 'Special') {
      this.roundMoves.special = true;
      // a Special rewrites what the earlier casts left (the kill scenarios' casts after it are exact)
      this.pairTainted.clear();
    }
    if (moveName === 'Attack') {
      this.roundMoves.attack = hit?.passes ?? this.scanPasses;
      this.roundMoves.round = hit?.round ?? round;
      hit ??=
        this.camera === undefined || target === undefined
          ? undefined
          : {
              camera: this.camera,
              target,
              passes: this.scanPasses,
              round,
              // the battle's tick of the Attack is 10 frames before its first draw in all 316 recorded runs (both parties)
              frame: tick === undefined ? undefined : tick + TICK_TO_FRAME,
              // the tables hold for the recorded party order (McDohl, Viktor, Flik, Luc) and the other order (McDohl, Flik, Viktor, Luc,
              // its own round-1 images); any other composition has other words
              order:
                order === undefined || RECORDED_ORDER.every((key, i) => order[i] === key)
                  ? 'recorded'
                  : ORD_ORDER.every((key, i) => order[i] === key)
                    ? 'ord'
                    : 'other',
              dead,
            };
      if (hit) this.hitEffect(hit, hitImage, ptrs, history, unknownBefore);
      this.scanPasses = 0;
    }
    this.pendingMenuImage = next
      ? {
          image: next,
          ptrs,
          // the same round's next-prompt image when Luc's cast kills Crystal Core after its Attack, and by the first Special's phase
          kill: moveName === 'Attack' ? mine?.nextKill : undefined,
          derived: specialDerived,
          byPhase:
            moveName === 'Special' && !repeated
              ? { fast: mine?.nextFast, slow: mine?.nextSlow }
              : undefined,
        }
      : null;
    return true;
  }

  /**
   * The words of Crystal Core's Attack hit effect (its GPU packets) as the key fixes them: the 24 forty-byte packets from the round's
   * key table, the other blocks (52 and 80 bytes) from the round-1 block table of that camera, slot and buffer index (round 1's index in round 2 too). A round the
   * tables do not cover (the first three Attacks of the battle, each round an Attack with everyone Defending) leaves them unknown.
   * @param {Hit} hit
   * @param {import('./EnemyMoveImages.js').MoveImage | undefined} mine
   * @param {(number | null)[]} ptrs
   * @param {Map<number, number>} [history] - the known words from before the Attack's allocations (the packets' stale padding)
   * @param {Set<number>} [unknownBefore] - the words that were unknown then: any other word is the arena's, the dump's value if nothing wrote it
   */
  hitEffect(
    { camera, target, passes, round, previousPasses, frame, order = 'recorded', dead = false },
    mine,
    ptrs,
    history,
    unknownBefore,
  ) {
    // the failed passes of rounds 1..round-1, from the Attacks this heap saw (all of them must have been Attacks) or given
    const before =
      previousPasses ??
      Array.from(
        { length: round - 1 },
        (_, i) => this.attacks.find((a) => a.round === i + 1)?.passes,
      );
    // frames the round's first draw is off from the recorded 50 (56) + passes: the buffer index parity follows the actual frame
    const shift =
      frame === undefined
        ? 0
        : frame - FIRST_DRAW[this.party === 'L-fire' ? 'L-fire' : 'slow'] - passes;
    this.attacks.push({ round, passes, camera, target, ...(shift ? { shift } : {}) });
    if (order === 'other') {
      // another party order has other words in the same places (8 to 16 packet words differ, same positions): nothing the image or the
      // tables hold for the recorded order is claimed, also not after the next-prompt image
      const unknownAll = /** @type {import('./EnemyMoveImages.js').BlockImage[]} */ (
        ((mine?.inRound ?? mine?.next)?.blocks ?? []).map(([n, ptr, hex]) => [
          n,
          ptr,
          hex,
          Array.from({ length: hex.length / 8 }, (_, i) => i),
        ])
      );
      this.applyImage(
        unknownAll,
        ptrs,
        (_p, n) => n - 1,
        () => false,
      );
      this.pendingHit = { blocks: unknownAll, ptrs };
      return;
    }
    // the index at the last draw: from the draw buffer index at the round's confirm and the draw's frame when the heap follows the
    // index (idx0 + frame + 1: 0 + 50 + failed passes even gives 1 in round 1), else from the passes of all the rounds so far
    /** @type {number} */
    let index;
    /** @type {number | undefined} */
    let first;
    if (this.idx0 !== undefined && frame !== undefined) {
      index = (this.idx0 + frame + 1) % 2;
      this.attackIndex.set(round, index);
      first = this.attackIndex.get(1);
    } else {
      if (before.length !== round - 1 || before.some((p) => p === undefined)) return;
      const earlier = /** @type {number[]} */ (before);
      first = drawIndex(1, (round === 1 ? passes : earlier[0]) + (round === 1 ? shift : 0));
      index = drawIndex(round, earlier.reduce((x, y) => x + y, 0) + passes + shift);
    }
    if (first === undefined) return;
    // a front-row member behind a dead one: with a dead member the formation moves up and the slot-4 images are not the recorded ones
    const back = target > 3;
    const ordered =
      order === 'ord' ? HIT_KEY_TABLES.ord[this.party === 'L-fire' ? 'fast' : 'slow'] : undefined;
    // the 52- and 80-byte blocks follow round 1's draw index (the second Attack's too: 104 of 104 runs; slots 4-6 too); the other order
    // has its own
    const rest =
      back && dead && round > 1
        ? undefined
        : (ordered ?? HIT_KEY_TABLES).blocks[`${camera}/${target}/${first}`];
    // (the fast party has the next-prompt image only: the same blocks at the same allocation numbers)
    const blocks = (mine?.inRound ?? mine?.next)?.blocks;
    if (!blocks) return;
    /** @type {import('./EnemyMoveImages.js').BlockImage[]} */
    const keyed = [];
    // every block but the packets is derived below: placeholders, all words unknown until then
    for (const [n, ptr, hex] of blocks)
      if (hex.length !== 80)
        keyed.push([
          n,
          ptr,
          '0'.repeat(hex.length),
          Array.from({ length: hex.length / 8 }, (_, i) => i),
        ]);
    // the packets from the game's own code (HitEffect.js, SetupPool.js); the stale padding of words 7 and 9 is the
    // arena's word at the block of the buffer that was current at the build (the buffer index of the last draw)
    let derived = false;
    /** @type {{ hex: string, varying: number[] }[] | undefined} */
    let derivedHeaders;
    /** @type {((address: number) => number | undefined) | undefined} */
    let halfOf;
    /** @type {((half: (address: number) => number | undefined) => ReturnType<typeof hitChild>) | undefined} */
    let childOf;
    if (!(back && dead && round > 1) && target >= 1 && target <= 6 && camera >= 0 && camera <= 2) {
      const mine80 = blocks.filter(([, , hex]) => hex.length === 80);
      if (mine80.length === 24) {
        const addresses = mine80.map(([, ptr]) => ptr);
        const words = hitPackets({ camera, slot: target, newest: 1 - index, addresses });
        // the spiral wipe's pool lies under the Attack's allocations (the first block, resource 0's header, is 48 bytes above the first
        // packet and ends 56 bytes above it); T pair: the buffer of the wipe's last tick, by the party order (recorded for the slow party)
        const slow = round === 1 && (order === 'recorded' || order === 'ord');
        const pool = addresses[0] + 48 + 56 - POOL_TO_END;
        const region = slow
          ? wipeRegion(pool, order === 'ord' ? [236, 240] : [240, 236])
          : undefined;
        // the halfword the arena had at an address before this Attack. The vfxPool is taken at the first prompt, so the input arena is the
        // authority: what the heap knows from before the move's allocations, else the arena's word where nothing wrote it since. The
        // spiral wipe's model fills only what neither knows (a heap started without that pool), and is a test cross-check otherwise
        const half = (/** @type {number} */ address) => {
          const wiped = () => (region ? wipeHalf(region, pool, address) : undefined);
          if (this.stalePool === 'wipe') {
            const w = wiped();
            if (w !== undefined) return w;
          }
          const base = address - (address % 4);
          const shift = address % 4 === 2 ? 16 : 0;
          const word = history?.get(base);
          if (word !== undefined) return (word >>> shift) & 0xffff;
          if (unknownBefore && !unknownBefore.has(base))
            return (this.state.heap.u32(base) >>> shift) & 0xffff;
          return wiped();
        };
        mine80.forEach(([n, ptr], p) => {
          const source = addresses[(p & ~1) + index];
          const stale7 = half(source + 0x1e);
          const stale9 = half(source + 0x26);
          /** @type {number[]} */
          const varying = [];
          if (stale7 === undefined) varying.push(7);
          if (stale9 === undefined) varying.push(9);
          const hex = words[p]
            .map((w, i) =>
              w.length === 4
                ? ((i === 7 ? stale7 : stale9) ?? 0).toString(16).padStart(4, '0') + w
                : w,
            )
            .join('');
          keyed.push([n, ptr, hex, varying]);
        });
        derivedHeaders = hitHeaders({
          camera,
          slot: target,
          headers: blocks
            .filter(([, , hex]) => hex.length === 104)
            .map(([, ptr]) => ptr)
            .slice(0, 12),
          packets: Array.from({ length: 12 }, (_, r) => [addresses[2 * r], addresses[2 * r + 1]]),
          half,
        });
        const childBlocks = blocks.filter(([, , hex]) => hex.length === 104)[12];
        const arrayBlocks = blocks.filter(([, , hex]) => hex.length === 160);
        if (childBlocks && arrayBlocks.length === 2)
          childOf = (h) =>
            hitChild({
              camera,
              slot: target,
              order,
              bufferAtSpawn: index,
              header: childBlocks[1],
              arrays: [arrayBlocks[0][1], arrayBlocks[1][1]],
              half: h,
              resource: (slot) => this.partyPackets(slot),
            });
        derived = true;
        halfOf = half;
      }
    }
    // the 12 launch resources' headers and the child's header and packet words from the code too (the child's ordering-table links
    // stay the table's: they point at other prims of the frame)
    if (derivedHeaders) {
      let r = 0;
      for (const entry of keyed)
        if (entry[2].length === 104 && r < 12) {
          entry[2] = derivedHeaders[r].hex;
          entry[3] = derivedHeaders[r].varying;
          r++;
        }
    }
    if (childOf && halfOf) {
      const child = childOf(halfOf);
      const childHeader = keyed.filter((e) => e[2].length === 104)[12];
      if (childHeader) {
        childHeader[2] = child.header.hex.join('');
        childHeader[3] = child.header.varying;
      }
      // the arrays' ordering-table links (the previous head of a bucket: another prim of the frame) are the table's: 4 words per key
      keyed
        .filter((e) => e[2].length === 160)
        .forEach((entry, b) => {
          const link = (/** @type {number} */ i) =>
            rest?.slice((2 * b + (i < 10 ? 0 : 1)) * 8, (2 * b + (i < 10 ? 0 : 1)) * 8 + 8);
          // (derived from the party's resource addresses in the arena; the table only when they cannot be read)
          const words = child.arrays[b].hex.map((w, i) => w ?? link(i) ?? '00000000');
          entry[2] = words.join('');
          entry[3] = [
            ...child.arrays[b].varying,
            ...(rest || child.arrays[b].hex[0] !== null ? [] : [0, 10]),
          ];
        });
    }
    // the other order's image has words the recorded order's image would claim (8 to 16 packet words differ): a part the order's
    // tables do not cover is unknown, not the recorded order's
    if (ordered)
      for (const [n, ptr, hex] of blocks)
        if (hex.length === 80 ? !derived : !rest)
          keyed.push([n, ptr, hex, Array.from({ length: hex.length / 8 }, (_, i) => i)]);
    this.applyImage(
      keyed,
      ptrs,
      (_p, n) => n - 1,
      () => false,
    );
    // the next-prompt image (applied when the round ends) must not take them back: they are what the key fixes
    this.pendingHit = { blocks: keyed, ptrs };
  }

  /**
   * The Fight menu's two 6000-byte packet buffers with the draw index at the rebuild flipped (ASK 5 (1): luc2 = luc4 against luc1 = luc5):
   * each frame is drawn into the buffer of its draw index, so the buffers exchange their words at the same offset; a packet tag's low 24
   * bits (the next packet, inside the own buffer) and the OT links (the own bucket) stay with the buffer.
   * @param {number[]} ptrs - the rebuilt menu's blocks (the buffers are the last two)
   */
  swapPacketBuffers(ptrs) {
    this.bufferSwaps++;
    const { heap, known, unknown, partial } = this.state;
    const [a, b] = [ptrs[42], ptrs[43]];
    const size = (heap.u32(a - 4) - 1) * 8;
    const words = Math.min(size / 4, (this.streamEnd - 4) / 4);
    /**
     * The word of the buffer `from` as it lies in the other buffer `to`: a link into `from` follows to `to`; a link anywhere else in the
     * arena (an OT bucket, a primitive of the menu object) is the buffer's own and stays (undefined), except in the first word, where
     * only the length byte moves.
     * @param {number} from
     * @param {number} to
     * @param {number} word
     * @param {number} kept - the word of `to` at that offset
     * @param {boolean} first
     * @returns {number | undefined}
     */
    const moved = (from, to, word, kept, first) => {
      const low = word & 0xffffff;
      if (word >>> 24 < 1 || word >>> 24 > 0x0f || low < 0x180000 || low >= 0x1c0000)
        return word >>> 0;
      const target = (0x80000000 | low) >>> 0;
      if (target >= from && target < from + size)
        return ((word & 0xff000000) | ((target - from + to) & 0xffffff)) >>> 0;
      return first ? ((word & 0xff000000) | (kept & 0xffffff)) >>> 0 : undefined;
    };
    /** @type {[number, number | undefined, boolean, boolean, number | undefined][]} */
    const out = [];
    for (let i = 0; i < words; i++) {
      for (const [from, to] of [
        [a, b],
        [b, a],
      ]) {
        const [src, dst] = [from + 4 * i, to + 4 * i];
        const k = known.get(src);
        const v = heap.u32(src);
        const kept = known.get(dst) ?? heap.u32(dst);
        const mk = k === undefined ? undefined : moved(from, to, k, kept, i === 0);
        const mv = moved(from, to, v, kept, i === 0);
        // (a link that stays: the word stays as it is)
        if ((k !== undefined && mk === undefined) || mv === undefined) continue;
        out.push([dst, mk, unknown.has(src), partial.has(src), mv]);
      }
    }
    for (const [at, k, u, p, v] of out) {
      if (k === undefined) known.delete(at);
      else known.set(at, k);
      if (u) unknown.add(at);
      else unknown.delete(at);
      if (p) partial.add(at);
      else partial.delete(at);
      if (k === undefined) heap.over.set(at, /** @type {number} */ (v));
    }
  }

  /**
   * The fast party's first Special at bulk index 1 from its bulk-0 image: the G4 record blocks of the two draw buffers exchange words
   * (FastBulkSwap.js) and the records' link words follow the new draw order.
   * @param {(number | null)[]} ptrs - the move's allocations
   */
  applyBulkSwap(ptrs) {
    const state = this.state;
    const word = (/** @type {number} */ a) => (state.known.has(a) ? state.known.get(a) : undefined);
    const isKnown = (/** @type {number} */ a) => state.known.has(a);
    const set = (/** @type {number} */ a, /** @type {number | undefined} */ w) => {
      if (w === undefined) {
        state.known.delete(a);
        state.partial.delete(a);
        state.unknown.add(a);
      } else {
        state.known.set(a, w);
        state.partial.delete(a);
        state.unknown.delete(a);
      }
    };
    const pairs = BULK_SWAP_LOW.map((a) => [a, a + BULK_SWAP_DISTANCE]);
    // (the words are read all before any is written: a swap of two known words, an unknown one leaves its partner unknown)
    const before = pairs.map(([a, b]) => [
      isKnown(a) ? word(a) : undefined,
      isKnown(b) ? word(b) : undefined,
    ]);
    pairs.forEach(([a, b], i) => {
      set(a, before[i][1]);
      set(b, before[i][0]);
    });
    const at = [3, 8, 13].map((first) => ({
      g4: /** @type {[number, number]} */ ([ptrs[first + 1] ?? 0, ptrs[first + 3] ?? 0]),
      dr: /** @type {[number, number]} */ ([ptrs[first + 2] ?? 0, ptrs[first + 4] ?? 0]),
    }));
    if (at.some((s) => !s.g4[0] || !s.g4[1])) return;
    const links = g4Links(at, 1, (slot) => this.partyPackets(slot));
    const wanted = new Set(BULK_SWAP_LINKS);
    links.forEach((system, n) =>
      system.forEach((buffer, b) =>
        buffer.forEach((record, i) => {
          const addr = at[n].g4[b] + 36 * i;
          if (wanted.has(addr)) set(addr, record >>> 0);
        }),
      ),
    );
  }

  /**
   * The Crystal Core Special's blocks from the model of the game's code (SpecialEffect.js): every word it derives becomes known, the words
   * that depend on a roll, on the glow's projection or on an unknown stale word stay unknown.
   * @param {(number | null)[]} ptrs - the move's allocations
   * @param {Map<number, number>} history - the known words from before the move
   * @param {Set<number>} unknownBefore - the words that were unknown then
   * @param {number | undefined} bulkIndex - the draw buffer index at the bulk allocation; undefined: not known
   * @param {{ xi: number, yr: number }[]} [rolls] - the groups' last rolls, when the RNG at the Special's start is known
   * @returns {boolean} whether the model covered the move
   */
  applySpecialModel(ptrs, history, unknownBefore, bulkIndex, rolls) {
    const loaderBase = ptrs[2];
    if (loaderBase === null || loaderBase === undefined) return false;
    const loader = new Map(SPECIAL_LOADER_WORDS.map(([off, w]) => [loaderBase + off, w]));
    const heap = this.state.heap;
    const pre = (/** @type {number} */ a) => loader.get(a) ?? history.get(a) ?? heap.u32(a);
    const run = (/** @type {number} */ bulk) =>
      specialEffectFrom({
        ptrs,
        bulkIndex: bulk,
        pre,
        // (after a party Attack the words nothing here wrote are whatever its unmodelled hit effect left)
        // (a word of the loader buffer that the table of the Special's own loader words does not hold is the loader file's data, which the model does not
        // know: not the arena's word from before the decode)
        isUnknown: (a) =>
          !loader.has(a) &&
          ((a >= loaderBase && a < loaderBase + 16384) ||
            (this.partyAttackHistory && !history.has(a)) ||
            (!history.has(a) && unknownBefore.has(a - (a % 4)))),
        packets: (slot) => this.partyPackets(slot),
        rolls,
        cameraClass: this.camera,
      });
    // the draw buffer index at the bulk allocation fixes which buffer holds the last call: unknown, the words of the two buffers that differ
    // between the two parities are unknown
    const model = bulkIndex === undefined ? run(0) : run(bulkIndex);
    if (!model) return false;
    if (bulkIndex === undefined) {
      const other = run(1);
      if (!other) return false;
      for (const [addr, w] of [...model.known])
        if (other.known.get(addr) !== w) {
          model.known.delete(addr);
          model.unknown.add(addr);
        }
    }
    // (kept for the menu rebuild at the round's end: the words it leaves unwritten are the Special's, not what a cast's loader fill later left)
    this.specialWords = { known: new Map(model.known), loader: loaderBase };
    this.specialUnknown = new Set(model.unknown);
    this.specialRollWords = model.rolled;
    for (const [addr, w] of model.known) {
      this.state.known.set(addr, w);
      this.state.partial.delete(addr);
      this.state.unknown.delete(addr);
    }
    for (const addr of model.unknown) {
      this.state.known.delete(addr);
      this.state.partial.delete(addr);
      this.state.unknown.add(addr);
    }
    // (a word whose top byte is the unknown stale one: its low 24 bits are the model's)
    for (const [addr, w] of model.partial ?? []) {
      this.state.heap.over.set(addr, w);
      this.state.partial.add(addr);
    }
    return true;
  }

  /**
   * The encounter's levels, for the Fight menu's Run / Let go (FUN_800ef108, ASK 34): Run iff the party's mean level is below the enemies' mean level (the game's integer
   * arithmetic: 60 times the sum over the count), or the group record's sign bit is set (the scripted Crystal Core fight); else "Let go".
   * @param {{ partyLevels: number[], enemyLevels: number[], alwaysRun?: boolean }} encounter
   */
  setEncounter({ partyLevels, enemyLevels, alwaysRun = false }) {
    const mean = (/** @type {number[]} */ levels) =>
      Math.trunc((60 * levels.reduce((a, b) => a + b, 0)) / levels.length);
    this.letGo = !(alwaysRun || mean(partyLevels) < mean(enemyLevels));
  }

  /**
   * The fight's formation: the enemies' keys and formation slots (1-6), from which the spark of a party hit finds its target's home and the fight's sprite slot (SparkFormations.js).
   * @param {{ key: string, position: number }[]} enemies
   */
  setFormation(enemies) {
    const slots = Array.from(
      { length: 6 },
      (_, i) => enemies.find((e) => e.position === i + 1)?.key,
    );
    while (slots.length > 0 && slots[slots.length - 1] === undefined) slots.pop();
    this.sparkFormation = enemies.some((e) => !(e.position >= 1))
      ? undefined
      : SPARK_FORMATIONS[slots.map((k) => k ?? '-').join(',')];
  }

  /**
   * The party hit spark's target on a monster, when its words are given: the actor home, hit point, sprite slot and clut, and the fight's camera (a critical hit zooms to another camera whose
   * words are not checked: not given).
   * @param {string} enemyKey @param {number | undefined} position - the monster's formation slot @param {boolean} crit
   * @returns {import('./HitSpark.js').SparkTarget | undefined}
   */
  sparkTarget(enemyKey, position, crit) {
    const formation = this.sparkFormation;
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
   * The party roster (the game's roster ids by member): with it a party Attack runs on the effect-script engine, from the files of the
   * characters, instead of replaying the recorded hit child.
   * @param {number[]} rosterIds
   */
  setRoster(rosterIds) {
    this.roster = rosterIds;
  }

  /**
   * A party Attack on the effect-script engine: the attacker's slot-1 script from the frame of the hit roll, the hit script on the target.
   * The heap model takes the engine's allocations and words; an input the engine cannot get (an unknown byte, a character without a file,
   * the round's draw index) leaves the heap as it was and the recorded footprint is used.
   * @param {PartyAction & { tick?: number, targetSlot?: number }} action
   * @returns {boolean} whether the engine ran
   */
  engineAttack({ member, tick, targetSlot, crit = false, endsFight = false }) {
    if (
      !this.useEngine ||
      !this.roster ||
      tick === undefined ||
      targetSlot === undefined ||
      this.idx0 === undefined
    )
      return false;
    if (!endsFight) return this._interleavedEngineAttack({ member, tick, targetSlot, crit });
    return this._standaloneAttack({ member, type: 'Attack', tick, targetSlot, crit }, true);
  }

  /**
   * A party Attack on the engine with no enemy move in the way (the heap as it stands).
   * @param {PartyAction} action
   * @param {boolean} [anyMember] - the Attack that ends the fight runs for every member (verified for Viktor and Flik); a flushed one only for the eligible
   * @returns {boolean}
   */
  _standaloneAttack({ member, tick, targetSlot, crit = false }, anyMember = false) {
    if (!this.useEngine || !this.roster || tick === undefined || targetSlot === undefined)
      return false;
    if (
      this.idx0 === undefined ||
      (!anyMember && !this._attackEligible({ member, tick, targetSlot }))
    )
      return false;
    const files = this.roster
      .slice(0, 6)
      .map(
        (rosterId) => Object.entries(CHARACTER_FILES).find(([, f]) => f.rosterId === rosterId)?.[0],
      );
    if (files.some((code) => code === undefined)) return false;
    const trial = cloneState(this.state);
    try {
      const mem = new EngineMemory(trial);
      const party = files.map((code, i) => ({
        code: /** @type {string} */ (code),
        base: (mem.u32(Engine.BATTLE + 0x50 + 0x8c * (i + 1) + 8) - 0x34) >>> 0,
      }));
      const { sp, info } = makeSpace(party);
      const frame = tick + 2;
      runAttack(mem, sp, info, {
        attacker: member + 1,
        target: targetSlot,
        tick: frame,
        buf: (this.idx0 + frame) % 2,
        crit,
      });
      mem.commit();
      this.state = trial;
      for (const [, kind, n, ptr] of mem.events)
        if (kind === 'a')
          for (let a = ptr; a < ptr + ((n + 7) >> 3) * 8; a += 4) this.actionDirty.add(a);
      this.engineAttacks.add(member);
      return true;
    } catch (error) {
      if (
        error instanceof UnknownInput ||
        /not in the effect data|not ported/.test(String(error?.message))
      )
        return false;
      throw error;
    }
  }

  /**
   * Party engine Attacks run step by step against an enemy move's events: each frame the move's events up to it are applied, then every
   * running attack takes a tick (its words are committed after each tick, so a block the move reuses is the move's afterwards). The heap
   * is replaced by the merged one when all of them ran; otherwise nothing changes and the caller uses the recorded footprints.
   * @param {PartyAction[]} attacks
   * @param {number[]} events - the move's heap events
   * @param {[number, number][]} tickGroups
   * @param {number} A - the frame of the move's first allocation
   * @param {boolean} [beforeOnly] - give up (undefined) unless every engine event comes before A (10 frames of margin)
   * @returns {(number | null)[] | undefined} the move's allocation pointers
   */
  _mergeAttacks(attacks, events, tickGroups, A, beforeOnly = false) {
    const files = this.roster?.slice(0, 6).map((_, i) => this._rosterCode(i));
    if (!files || files.some((code) => code === undefined)) return undefined;
    const trial = cloneState(this.state);
    try {
      const schedule = new EventSchedule(trial, events, tickGroups);
      const mem = new EngineMemory(trial);
      const party = files.map((code, i) => ({
        code: /** @type {string} */ (code),
        base: (mem.u32(Engine.BATTLE + 0x50 + 0x8c * (i + 1) + 8) - 0x34) >>> 0,
      }));
      const { sp, info } = makeSpace(party);
      const runs = attacks
        .map((a) => ({
          a,
          frame: /** @type {number} */ (a.tick) + 2,
          /** @type {Engine | null} */ eng: null,
          /** @type {AttackController | null} */ ctl: null,
          done: false,
          ticks: 0,
        }))
        .sort((x, y) => x.frame - y.frame);
      let f = runs[0].frame;
      for (let guard = 0; guard < 600 && runs.some((r) => !r.done); guard++, f++) {
        // the move's events up to this frame first, then the attacks that start on it
        schedule.applyTo(f - A);
        for (const r of runs) {
          if (r.eng || r.frame !== f) continue;
          const member = /** @type {number} */ (r.a.member);
          const eng = new Engine(sp, mem, { nparty: 6, nenemy: 1 });
          eng.drawEnabled = true;
          eng.loadActorsFromArena();
          mem.tick = f;
          eng.tickNo = f;
          eng.buf = /** @type {number} */ ((this.idx0 ?? 0) + f) % 2;
          const crit = r.a.crit ?? false;
          const script = sp.u32(info[member].scriptTable + 4 * (crit ? 8 : 2));
          const ctl = new AttackController(
            member + 1,
            /** @type {number} */ (r.a.targetSlot),
            script,
          );
          eng.controllers.push(ctl);
          eng.start(
            member + 1,
            /** @type {number} */ (r.a.targetSlot),
            sp.u32(info[member].scriptTable + 4),
          );
          r.eng = eng;
          r.ctl = ctl;
        }
        schedule.applyTo(f + 1 - A);
        for (const r of runs) {
          const { eng, ctl } = r;
          if (!eng || !ctl || r.done || eng.tickNo !== f) continue;
          mem.tick = f + 1;
          eng.tick();
          r.ticks++;
          if (ctl.started !== null && eng.tickNo > ctl.started + 5) {
            let finished = true;
            for (let s = 8; s < 0x14; s++) if (eng.A[s].active !== 0) finished = false;
            if (finished) r.done = true;
          }
          if (r.ticks >= 200) throw new Error('an engine Attack did not end');
        }
        mem.commit();
      }
      for (const r of runs) r.eng?.forgetScene();
      if (beforeOnly && mem.events.some((e) => e[0] >= A - 10)) return undefined;
      const ptrs = schedule.applyAll();
      mem.commit();
      this.state = trial;
      for (const [, kind, n, ptr] of mem.events)
        if (kind === 'a')
          for (let a = ptr; a < ptr + ((n + 7) >> 3) * 8; a += 4) this.actionDirty.add(a);
      for (const a of attacks) this.engineAttacks.add(/** @type {number} */ (a.member));
      return ptrs;
    } catch (error) {
      if (
        error instanceof UnknownInput ||
        /not in the effect data|not ported|did not end/.test(String(error?.message))
      )
        return undefined;
      throw error;
    }
  }

  /**
   * An engine Attack interleaved with the current round's enemy move: the engine's allocations land at their game frame amid the enemy
   * move's, via the EventSchedule. McDohl and Luc fall near the Special's lag boundary and Hellion's K is 1: they stay on the footprint.
   * @param {{ member: number, tick: number, targetSlot: number, crit: boolean }} action
   * @returns {boolean}
   */
  _interleavedEngineAttack({ member, tick, targetSlot, crit }) {
    const files = /** @type {(string | undefined)[]} */ (
      this.roster
        ?.slice(0, 6)
        .map(
          (rosterId) =>
            Object.entries(CHARACTER_FILES).find(([, f]) => f.rosterId === rosterId)?.[0],
        )
    );
    if (!files || files.some((code) => code === undefined)) return false;
    const schedInfo = this._enemyScheduleInfo;
    const preState = this._preEnemyState;
    if (!schedInfo || !preState) return false;
    const trial = cloneState(preState);
    try {
      const schedule = new EventSchedule(trial, schedInfo.events, schedInfo.tickGroups);
      const mem = new EngineMemory(trial);
      const party = files.map((c, i) => ({
        code: /** @type {string} */ (c),
        base: (mem.u32(Engine.BATTLE + 0x50 + 0x8c * (i + 1) + 8) - 0x34) >>> 0,
      }));
      const { sp, info } = makeSpace(party);
      const frame = tick + 2;
      const buf = /** @type {number} */ (this.idx0 + frame) % 2;
      const nparty = 6;
      const eng = new Engine(sp, mem, { nparty, nenemy: 1 });
      eng.drawEnabled = true;
      eng.loadActorsFromArena();
      mem.tick = frame;
      eng.tickNo = frame;
      eng.buf = buf;
      const script = sp.u32(info[member].scriptTable + 4 * (crit ? 8 : 2));
      const ctl = new AttackController(member + 1, targetSlot, script);
      eng.controllers.push(ctl);
      eng.start(member + 1, targetSlot, sp.u32(info[member].scriptTable + 4));
      // A: the enemy move's first allocation frame (absolute)
      const A =
        schedInfo.anchor.anchor === 'hitRoll'
          ? schedInfo.tick + schedInfo.anchor.offset
          : schedInfo.tick + schedInfo.anchor.offset;
      // apply enemy events that happen before the engine starts
      if (!schedule.done && A + schedule.nextTick <= frame) schedule.applyTo(frame - A);
      for (let n = 0; n < 200;) {
        // apply enemy events up to the engine's next frame (enemy first at the same tick)
        const nextFrame = eng.tickNo + 1;
        if (!schedule.done) schedule.applyTo(nextFrame - A);
        eng.tick();
        n++;
        if (ctl.started !== null && eng.tickNo > ctl.started + 5) {
          let done = true;
          for (let s = nparty + 2; s < 0x14; s++) if (eng.A[s].active !== 0) done = false;
          if (done) break;
        }
      }
      schedule.applyAll();
      eng.forgetScene();
      mem.commit();
      // transfer the image-derived words from the non-interleaved state to the interleaved one
      this._transferEnemyWords(trial, schedule.ptrs);
      this.state = trial;
      for (const [, kind, n, ptr] of mem.events)
        if (kind === 'a')
          for (let a = ptr; a < ptr + ((n + 7) >> 3) * 8; a += 4) this.actionDirty.add(a);
      this.engineAttacks.add(member);
      this._preEnemyState = undefined;
      return true;
    } catch (error) {
      if (
        error instanceof UnknownInput ||
        /not in the effect data|not ported/.test(String(error?.message))
      )
        return false;
      throw error;
    }
  }

  /**
   * Transfers the image/model-derived word knowledge from the non-interleaved enemy move (this.state) to the interleaved state.
   * For each enemy alloc whose address changed, the known/partial/unknown status is remapped from the old address to the new one.
   * @param {import('./HeapPrediction.js').HeapState} interleavedState
   * @param {(number | null)[]} newPtrs - the interleaved enemy alloc pointers
   */
  _transferEnemyWords(interleavedState, newPtrs) {
    const oldPtrs = this._enemyPtrs;
    const events = this._enemyScheduleInfo?.events;
    if (!oldPtrs || !events) return;
    let allocIdx = 0;
    for (const ev of events) {
      if (ev <= 0) continue;
      const oldPtr = oldPtrs[allocIdx];
      const newPtr = newPtrs[allocIdx];
      allocIdx++;
      if (oldPtr === null || newPtr === null || oldPtr === newPtr) continue;
      const words = ((ev + 7) >> 3) * 2;
      for (let w = 0; w < words; w++) {
        const oldAddr = oldPtr + w * 4;
        const newAddr = newPtr + w * 4;
        const k = this.state.known.get(oldAddr);
        if (k !== undefined) {
          interleavedState.known.set(newAddr, k);
          interleavedState.unknown.delete(newAddr);
          interleavedState.partial?.delete(newAddr);
        } else if (this.state.partial?.has(oldAddr)) {
          interleavedState.known.delete(newAddr);
          interleavedState.unknown.add(newAddr);
          interleavedState.partial?.add(newAddr);
        }
      }
    }
  }

  /** The Special's roll-dependent words (the model's unknown ones) are not known, whatever the recorded images say about them. */
  forgetSpecialRolls(rollsOnly = false) {
    // (the words its rolls gave are the rolls', when no other action drew between them: they overwrite what an image says)
    const rolled = this.rollsInterleaved ? undefined : this.specialRollWords;
    for (const addr of rollsOnly ? [] : (this.specialUnknown ?? [])) {
      if (rolled?.has(addr)) continue;
      this.state.known.delete(addr);
      this.state.partial.delete(addr);
      this.state.unknown.add(addr);
    }
    for (const [addr, word] of rolled ?? []) {
      // (a word the rebuilt menu wrote in full, or its packet stream, is the menu's)
      if (this.state.partial.has(addr)) {
        // (the image's value of a word the Special wrote and nothing rewrote has the low 12 bits of a roll word clear: it is another
        // run's roll; a word with other low bits is one the menu rewrote)
        // (the menu rewrote the low half and left the roll's high half)
        const image = this.state.heap.u32(addr);
        // (a word of the menu's gradient: the initialiser wrote its RGB, the roll's top byte stays)
        const object = this.menuBlocks[41];
        const gradient = object === undefined ? undefined : gradientWord(addr - object, word);
        if (gradient !== undefined) {
          this.state.heap.over.set(addr, gradient);
          continue;
        }
        this.state.heap.over.set(
          addr,
          (image & 0xfff) === 0 ? word : ((word & 0xffff0000) | (image & 0xffff)) >>> 0,
        );
        continue;
      }
      // (a word under one of the rebuilt menu's blocks that the heap has no value for was rewritten by the menu: not the roll's)
      if (
        this.state.known.has(addr) ||
        this.inMenuStream(addr) ||
        this.menuRanges.some(([lo, hi]) => addr >= lo - 8 && addr < hi)
      )
        continue;
      this.state.known.set(addr, word);
      this.state.partial.delete(addr);
      this.state.unknown.delete(addr);
    }
  }

  /**
   * The rebuilt Fight menu object's words from the build code: a word whose bytes the build writes in full is known; a word it writes
   * part of keeps the earlier owner's other bytes, known when the heap knew them before the rebuild's allocation.
   * @param {(number | null)[]} ptrs - the 44 rebuilt blocks, in allocation order
   * @param {Map<number, number>} knownBefore - the known words before the rebuild
   * @param {Set<number>} unknownBefore - the unknown words before the rebuild
   * @param {[number, number][]} [roundRanges] - the blocks the round allocated: a part-written word under one of them keeps nothing of the earlier owner (the move's block words, not modelled, are there); without, every part-written word keeps the earlier owner's bytes
   */
  applyMenuObject(ptrs, knownBefore, unknownBefore, roundRanges) {
    const at = /** @type {number[]} */ (ptrs);
    const menu = at[0];
    const heap = this.state.heap;
    const windows = Array.from({ length: 8 }, (_, k) => at[1 + 5 * k]);
    // (several writes can set different bytes of one word: join them)
    /** @type {Map<number, [number, number]>} */
    const writes = new Map();
    for (const [offset, value, mask] of menuObjectWrites({ windows, cursor: at[41] })) {
      const [v, m] = writes.get(offset) ?? [0, 0];
      writes.set(offset, [((v & ~mask) | (value & mask)) >>> 0, (m | mask) >>> 0]);
    }
    // the words the build does not write keep what the memory held (ASK 44, 46: the gradients are never drawn, the old menu's blocks are at their frozen state): a word the heap
    // knew before the rebuild's allocation is known still, unless a block the round allocated lies over it (only the words of a move table are known there)
    /** @type {Map<number, number>} */
    const carried = new Map();
    if (roundRanges)
      for (let offset = 0x100; offset < 0x3188; offset += 4) {
        // (the tail's window words, +0x30f0 and from +0x3188, are the menu handlers' own)
        if (offset === 0x30f0) continue;
        const addr = menu + offset;
        if (
          roundRanges.some(([lo, hi]) => addr >= lo && addr < hi) &&
          !this.moveTableWords.has(addr)
        )
          continue;
        const word =
          knownBefore.get(addr) ?? (unknownBefore.has(addr) ? undefined : heap.u32(addr));
        if (word === undefined) continue;
        carried.set(addr, word);
        this.state.known.set(addr, word);
        this.state.partial.delete(addr);
        this.state.unknown.delete(addr);
      }
    for (const [offset, [value, mask]] of writes) {
      const addr = menu + offset;
      let word;
      if (mask === 0xffffffff) word = value;
      else if (roundRanges) {
        const stale = carried.get(addr);
        word = stale === undefined ? undefined : ((stale & ~mask) | (value & mask)) >>> 0;
      } else {
        const special = this.specialWords;
        const inLoader = special && addr >= special.loader && addr < special.loader + 16384;
        // the earlier owner's word: the Special's own final word where it wrote one; the loader buffer's other words are file data
        const stale = special?.known.has(addr)
          ? special.known.get(addr)
          : inLoader
            ? undefined
            : (knownBefore.get(addr) ?? (unknownBefore.has(addr) ? undefined : heap.u32(addr)));
        word = stale === undefined ? undefined : ((stale & ~mask) | (value & mask)) >>> 0;
      }
      if (word === undefined) continue;
      this.state.known.set(addr, word);
      this.state.partial.delete(addr);
      this.state.unknown.delete(addr);
    }
  }

  /**
   * A word of the arena as it stands before a cast's allocations, if the heap knows it: a known word, or a dump word nothing has
   * made unknown.
   * @param {number} address
   * @returns {number | undefined}
   */
  wordBeforeCast(address) {
    const known = this.state.known.get(address);
    if (known !== undefined) return known;
    return this.state.unknown.has(address) ? undefined : this.state.heap.u32(address);
  }

  /**
   * The two packet block addresses of a battle actor's sprite resource (party slots 1.., the enemy after them), read from the arena: the
   * battle struct (0x80196bd0) holds the actor records at +0x50 + 0x8c * slot, whose +0x84 is the 52-byte resource header with the
   * packet blocks at +0x28 and +0x2c [observed, 4 parties; the same addresses in every first prompt]
   * @param {number} slot
   * @returns {[number, number]}
   */
  partyPackets(slot) {
    const header = this.state.heap.u32(BATTLE_STRUCT + 0x50 + 0x8c * slot + 0x84);
    return [this.state.heap.u32(header + 0x28), this.state.heap.u32(header + 0x2c)];
  }

  /**
   * Whether the rebuilt menu's blocks are not where the heap had them: an earlier action's blocks changed the allocator, so the rebuild
   * (and the next round's free of it) is somewhere else.
   * @param {(number | null)[]} ptrs - the 44 rebuilt blocks, in allocation order
   */
  menuMoved(ptrs) {
    const at = /** @type {number[]} */ (ptrs);
    const last = new Set(this.menuBlocks);
    return at.some((p) => !last.has(p));
  }

  /** The round command of the round that is starting (what the Battle was given); ignored when the option fixed it @param {import('../Battle/Actions.js').RoundCommandType} command */
  setRoute(command) {
    if (!this.routeFixed) this.route = command;
  }

  /**
   * A player who reached the confirm by hand (Fight, the member menus) leaves other words in the menu blocks than the Free Will route: those words are not known.
   */
  forgetRouteWords() {
    for (const [k, runs] of MANUAL_ROUTE_WORDS) {
      const p = this.menuBlocks[k];
      if (p === undefined || p === null) continue;
      for (const [first, count] of runs)
        for (let w = first; w < first + count; w++) {
          const a = p + 4 * w;
          if (a < 0x80182000 || a >= 0x80182000 + 0x18000) continue;
          this.state.known.delete(a);
          this.state.partial.delete(a);
          this.state.unknown.add(a);
          // (the rebuilt menu does not hold what the old one did there either)
          this.menuSnapshot.get(p)?.words.delete(a);
        }
    }
  }

  /**
   * A party member's blow lands on a monster (after Viktor's strip, Neclord's blows all land): the hit builds one spark (a 52-byte header and two 80-byte arrays), 2
   * ticks after the damage, and frees it 19 ticks later (Luc's 21, Cleo's 18), the arrays first (ASK 76 / 79: every member; the footprint is the same, only the timing
   * and Cleo's weapon effect differ). The spark's words are not modelled yet: unknown.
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
    if (cleo) {
      // her weapon effect is built 25 ticks after the start and freed in the frame of the spark's allocation, after it
      const sparkRel = tick + 2 - (start + 25);
      this.queueTimed({
        member,
        events: [...CLEO_WEAPON_EFFECT, 52, 80, 80, -2, -3, -1, -5, -6, -4, -8, -9, -7],
        groups: [
          [0, 6],
          [sparkRel, 3],
          [sparkRel, 6],
          [sparkRel + life, 3],
        ],
        start: start + 25,
        enemyKey,
        words: this.joinWords(
          // (a critical hit's camera is its own: the weapon's, drawn before it, is not known then)
          neclord ? this.cleoWeaponWords(member, start + 25, false, crit) : undefined,
          neclord ? this.partySparkWords(kind, tick + 2, 6) : undefined,
        ),
      });
      return true;
    }
    this.queueTimed({
      member,
      events: [52, 80, 80, -2, -3, -1],
      groups: [
        [0, 3],
        [life, 3],
      ],
      start: tick + 2,
      enemyKey,
      words: neclord
        ? this.partySparkWords(kind, tick + 2, 0)
        : this.otherSparkWords(kind, tick + 2, enemyKey, position, crit),
    });
    return true;
  }

  /**
   * A party Attack kills a monster while others stay (ASK 98 batch 2, Kobold): its death script builds a 4-byte block 37 ticks after the damage and frees it 92 ticks later. The
   * block's words are not modelled: unknown. Species without a recorded death (ENEMY_DEATH_BLOCK) are left as they were.
   * @param {{ enemyKey: string, tick: number }} death - `tick`: the damage tick
   * @returns {boolean} whether the death had events
   */
  enemyDeath({ enemyKey, tick }) {
    const block = ENEMY_DEATH_BLOCK[enemyKey];
    if (!block) return false;
    this.queueTimed({
      events: [4, -1],
      groups: [
        [0, 1],
        [block.life, 1],
      ],
      start: tick + block.alloc,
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
    this.queueTimed({
      member,
      events: [52, 80, 80, -2, -3, -1],
      groups: [
        [0, 3],
        [COUNTER_SPARK_TICKS, 3],
      ],
      start: tick + 2,
      enemyKey,
    });
  }

  /**
   * Cleo's weapon effect's words (WeaponEffect.js, ASK 87 / 95: the recorded hit and miss, 47 words each): the draw array of the spawn follows from the round's draw index.
   * @param {number} member @param {number} spawn - the effect's spawn tick @param {boolean} miss @param {boolean} crit
   * @returns {((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]) | undefined}
   */
  cleoWeaponWords(member, spawn, miss, crit) {
    if (this.idx0 === undefined || crit || this.camera === undefined) return undefined;
    const cameraClass = this.camera;
    const buffer = WEAPON_PARITY_VERIFIED ? (this.idx0 + spawn + WEAPON_PARITY) % 2 : undefined;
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
    const cameraClass = this.camera;
    // (a monster other than Neclord: the recorded sparks are the generic kind's, Viktor's)
    if (target && kind !== 'GENERIC') return undefined;
    if (
      !kind ||
      this.idx0 === undefined ||
      (!target && SPARK_CLASS_CAMERA.has(kind) && cameraClass === undefined)
    )
      return undefined;
    // (the party's spark takes the draw buffer the other way round from Viktor's, which uses idx0 + tick + 1: AH2, both sparks, one round start index)
    const buffer = (this.idx0 + spawn) % 2;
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
    this.queueTimed({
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
        this.cleoWeaponWords(member, /** @type {number} */ (start) + 25, true, false),
      );
    return true;
  }

  /**
   * Cleo's weapon group of a missed Attack: built 25 ticks after the attack's start, freed 47 ticks after that.
   * @param {number} member @param {string} enemyKey @param {number} start @param {ReturnType<VfxHeap['cleoWeaponWords']>} [words]
   */
  queueCleoMissWeapon(member, enemyKey, start, words) {
    this.queueTimed({
      member,
      events: [...CLEO_WEAPON_EFFECT, -2, -3, -1, -5, -6, -4],
      groups: [
        [0, 6],
        [47, 6],
      ],
      start: start + 25,
      enemyKey,
      words,
    });
  }

  /**
   * Queues a party or monster effect's heap events at their ticks (the pending moves, applied in frame order with the round's others): the round then has an enemy-side move the heap
   * only partly models, and the member (when a party member's) is marked as having struck.
   * @param {{ member?: number, events: number[], groups: [number, number][], start: number, enemyKey: string, words?: (typeof this.pendingMoves)[number]['words'] }} move
   */
  queueTimed({ member, ...move }) {
    if (member !== undefined) this.hitMembers.add(member);
    this.enemyActed = true;
    this.roundMoves.unmodelled = true;
    this.pendingMoves.push({ ...move, prior: new Map() });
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
    const phi = this.idx0 === undefined ? undefined : (this.idx0 + tick + 2) % 2;
    return (ptrs, prior) => {
      // (the camera of the last draw (miss moment + 121) and of the draw before it: Viktor's special loads its camera 90 ticks after its start, over 32 ticks and a snap: CameraLoad.js)
      const start = this.viktorStart;
      /** @type {Parameters<typeof missWords>[0]['camera']} */
      let camera = false;
      if (start !== undefined) {
        const k = tick + NECLORD_PARTY_MISS.delay + 121 - (start + VIKTOR_CAMERA_OP);
        if (k > VIKTOR_CAMERA_TICKS) camera = true;
        else if (
          MISS_CAMERA_LOAD_VERIFIED &&
          this.camera !== undefined &&
          this.roundEnemyMoves.size <= 1
        )
          camera = {
            last: cameraView(
              cameraAfterOp(presetWords(this.camera), VIKTOR_CAMERA, VIKTOR_CAMERA_TICKS, k),
            ),
            before: cameraView(
              cameraAfterOp(presetWords(this.camera), VIKTOR_CAMERA, VIKTOR_CAMERA_TICKS, k - 1),
            ),
          };
      }
      // (what drew into the ordering-table buckets before the miss's last draws: Viktor's ring10 while it runs, ASK 94; nothing when his special is not near)
      const h = tick + NECLORD_PARTY_MISS.delay;
      /** @param {number} array @param {number} slot */
      const foreign = (array, slot) => {
        if (phi === undefined) return undefined;
        const draw = h + 121 - (array === phi ? 0 : 1);
        if (start === undefined) return this.roundEnemyMoves.size === 0 ? null : undefined;
        const j = draw - start;
        if (j < RING10_START || j > GROUP_RINGS_END) return null;
        if (j >= GROUP_RINGS_START) return undefined;
        const k = j - RING10_START;
        // (ring10's first tick is j = RING10_START: its tick 1 is the one after)
        if (k < 1 || k > RING10_TICKS) return undefined;
        const bucket = (slot - (OT_BASE + 0x800 * array)) / 4;
        const segment = ring10Heads(k).get(bucket);
        const viktor = this.viktorPtrs;
        if (segment === undefined || !viktor) return undefined;
        // (ring10's records: the buffer of that tick is the array)
        const records = viktor[array === 0 ? 99 : 101];
        return records === null || records === undefined ? undefined : records + 12 * segment;
      };
      return missWords({ rolls, phi, camera, foreign })(ptrs, prior);
    };
  }

  /**
   * A party member's Attack or item happens: its hit effect's (or the Mega medicine's) allocations and frees, in the recorded order, so
   * the allocator is where the game has it for whatever comes next (Crystal Core's move, a cast). The blocks' words are unknown. Only the
   * recorded actions have events (the party L-fire-slow's Attack, and item slot 4 on each target); another action leaves the heap as it
   * was and is covered by the round's taint.
   * @param {PartyAction} action
   * @returns {boolean} whether the action had recorded events
   */
  partyAction(action) {
    if (this.roundMoves.special) this.rollsInterleaved = true;
    // a blow on Neclord: its heap events come with the hit (partyHit), not from the recorded Crystal Core footprints
    if (
      action.type === 'Attack' &&
      action.enemyKey !== undefined &&
      this.timedTarget(action.enemyKey)
    )
      return false;
    // a monster's plain miss or counter builds no hit spark on the monster (ASK 98: Banshee, Wyvern and Kobold's misses allocate nothing in the VFX heap at the attack; Kobold's counter
    // builds its own spark on the attacker, partyCountered)
    if (action.type === 'Attack' && action.outcome) return true;
    if (action.type === 'Attack') {
      // an Attack that comes before the round's enemy move in call order waits for it: the engine's allocations land amid the move's
      if (!action.endsFight && !this._enemyScheduleInfo && this._attackEligible(action)) {
        this.pendingAttacks.push(action);
        return true;
      }
      this.flushAttacks();
      if (this.engineAttack(action)) return true;
    } else this.flushAttacks();
    return this._footprint(action);
  }

  /**
   * The recorded footprint of a party action: its heap events, applied now.
   * @param {PartyAction} action
   * @returns {boolean}
   */
  _footprint(action) {
    const tag = actionTag(action, ACTION_FOOTPRINTS.attack);
    const events = tag === undefined ? undefined : PARTY_ACTION_EVENTS[tag];
    if (!events || events.length === 0) return false;
    this.recordDirty(events, applyEvents(this.state, events));
    return true;
  }

  /**
   * A monster's Attack hit landed a status on its target: the icon is built in the frame of the spark's allocation, after the spark, and stays (ASK 24).
   * @param {string} enemyKey
   * @param {{ dispatchTick: number }} options - the battle's tick the Attack was dispatched on
   */
  statusIcon(enemyKey, { dispatchTick }) {
    const status = ENEMY_STATUS_ICON[enemyKey];
    const offset = ENEMY_START_OFFSET[enemyKey]?.Attack;
    if (!status || offset === undefined) return;
    this.pendingMoves.push({
      events: status.icon,
      groups: [[0, status.icon.length]],
      start: dispatchTick + offset + status.attackAt,
    });
  }

  /**
   * The Fight menu closing at the round's confirm draws into the two 6000-byte packet blocks (ASK 28; the blocks are not drawn again in the round): after Free Will is
   * chosen window 2 (21 text cells) closes, its cells replaced by four LINE_F2 packets (16 bytes: the tag, 0x40808080, two points) at stream offset 24 K + 0, 16, 32, 48,
   * with K = the text cells of windows 0 and 1 = the prompt's cells - 21; the F1 draw puts four LINE_F2 at offsets 0..63. The packets' second words are 0x40808080; their tag
   * (the link) and points are not known. The prompt's cell count is found from where the cursor's TILE packet (second word 0xe1000220) lies in the block. Taken at the
   * round's start (the prompt's stream is still in the blocks), applied to what a cast reads.
   */
  closeMenuStream(frames = this.menuFrames) {
    this.streamOverlay =
      frames === undefined ? this.menuLines([0, 1]) : this.menuFramesOverlay(frames);
  }

  /**
   * The closing menu as `menuFrames` frames of it (ASK 29, MenuClose.js) over the prompt's two packet blocks: the words of the frames, known where the prompt's stream is.
   * @param {number} frames
   * @returns {Map<number, number | undefined>}
   */
  menuFramesOverlay(frames) {
    const [b0, b1] = this.packetBlocks;
    if (this.index === undefined || b0 === undefined || b1 === undefined) return new Map();
    if ([b0, b1].some((b) => b < 0x80182000 || b + 6000 > 0x80182000 + 0x18000)) return new Map();
    const read = (/** @type {number} */ a) =>
      this.state.known.get(a) ?? (this.state.unknown.has(a) ? undefined : this.state.heap.u32(a));
    let tile = -1;
    for (let off = 0; off + 4 <= 6000; off += 4)
      if (read(b0 + off) === 0xe1000220) {
        tile = off;
        break;
      }
    const cells = (tile - 4) / 24;
    if (tile < 4 || !Number.isInteger(cells) || cells < (this.letGo ? 23 : 21)) return new Map();
    const enemies = this.menuNames?.enemies.length ?? 1;
    return closeMenuFrames({
      blocks: [b0, b1],
      read,
      cells,
      window2: this.letGo ? 23 : 21,
      enemies,
      // (`index` is the counter before the prompt's own increment: the prompt's draw index, which MenuClose.js uses, is the next one)
      promptIdx: (this.index + 1) & 1,
      frames,
    });
  }

  /**
   * The old menu's words that the closing animation changes between the prompt and the round's first frame (ASK 46): the object's runtime words, the window objects, the
   * highlight text arrays, the cursor block, the popup's prim arrays and window 7's blocks. They are what the memory holds when the menu is freed; not known here.
   * @param {[number, number][]} [roundRanges] - the blocks the round allocated (their words are not the old menu's)
   */
  freezeOldMenu(roundRanges = /** @type {[number, number][]} */ ([])) {
    /** @type {[number, number, number][]} block index, from, to (byte offsets, [from, to)) */
    const parts = [
      [41, 4, 8],
      [41, 0x30f0, 0x30f4],
      [41, 0x3188, 0x31c4],
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(
        (k) => /** @type {[number, number, number]} */ ([5 * k + 4, 0, 88]),
      ),
      ...[2, 3, 4, 5, 6, 7].flatMap(
        (k) =>
          /** @type {[number, number, number][]} */ ([
            [5 * k, 0, 400],
            [5 * k + 1, 0, 400],
          ]),
      ),
      ...[35, 36, 37, 38, 39].map((i) => /** @type {[number, number, number]} */ ([i, 0, 400])),
    ];
    // the words the old menu holds at its frozen state, known (ASK 46): the cursor block over the popup, the object's runtime words, the popup's prim arrays as the closing frames drew them
    /** @type {Map<number, number>} */
    const frozen = new Map();
    const at = (/** @type {number} */ index) => this.menuBlocks[index];
    // (a round in which no enemy acted shows no popup: the cursor block and the popup arrays are in another state, not the closing menu's)
    if (!this.enemyActed) parts.push([32, 0, 360], [33, 0, 360]);
    if (!this.enemyActed && at(40) !== undefined) parts.push([40, 0, 0x40]);
    if (this.enemyActed && at(40) !== undefined) {
      const cursor = at(40);
      [
        1, 0x01050100, 0xfff8ffec, 0x000c0028, 0xfff8ffec, 0x000c0028, 0xfff8ffec, 0x000c0028,
      ].forEach((w, i) => frozen.set(cursor + 4 * i, w));
      if (at(34) !== undefined) frozen.set(cursor + 32, at(34));
    }
    if (at(41) !== undefined) {
      frozen.set(at(41) + 0x10, 0xffffffff);
      frozen.set(at(41) + 0x14, 0);
      frozen.set(at(41) + 0x18, 6);
    }
    if (at(11) !== undefined) [0, 0, 0].forEach((w, i) => frozen.set(at(11) + 4 * i, w));
    for (const buffer of this.enemyActed ? [0, 1] : [])
      if (at(32 + buffer) !== undefined && this.packetBlocks[buffer] !== undefined)
        for (const [a, w] of popupPrimWords(at(32 + buffer), this.packetBlocks[buffer]))
          frozen.set(a, w);
    // (what the closing animation changed, for the rebuild's restore of an unchanged block: the frozen words, and the words that are not known)
    this.frozenWords = new Map();
    this.frozenUnknown = new Set();
    for (const [a, w] of frozen) {
      if (roundRanges.some(([lo, hi]) => a >= lo && a < hi)) continue;
      this.frozenWords.set(a, w >>> 0);
      this.state.heap.over.set(a, w >>> 0);
      this.state.known.set(a, w >>> 0);
      this.state.partial.delete(a);
      this.state.unknown.delete(a);
    }
    for (const [index, from, to] of parts) {
      const block = this.menuBlocks[index];
      if (block === undefined) continue;
      const size = (this.state.heap.u32(block - 4) - 1) * 8;
      for (let off = from; off < Math.min(to, size); off += 4) {
        const a = block + off;
        // (a word under a block the round allocated was written by it, after the menu was frozen)
        if (frozen.has(a) || roundRanges.some(([lo, hi]) => a >= lo && a < hi)) continue;
        this.frozenUnknown.add(a);
        this.state.known.delete(a);
        this.state.partial.delete(a);
        this.state.unknown.add(a);
      }
    }
  }

  /** The closing menu's words written into the heap's state (what the blocks hold when the round starts) */
  applyStreamOverlay() {
    for (const [a, v] of this.streamOverlay) {
      if (v === undefined) {
        this.state.known.delete(a);
        this.state.unknown.add(a);
      } else {
        this.state.heap.over.set(a, v);
        this.state.known.set(a, v);
        this.state.unknown.delete(a);
      }
      this.state.partial.delete(a);
    }
  }

  /**
   * A copy of the heap as it stands at the round's start, the Fight menu closed over the packet blocks (the recorded `preconfirm` dumps).
   * @returns {VfxHeap}
   */
  closedMenu() {
    const copy = this.clone();
    copy.menuNames = copy.readMenuNames();
    copy.closeMenuStream();
    copy.applyStreamOverlay();
    return copy;
  }

  /**
   * The closing menu's LINE_F2 packets over the packet blocks as they stand: `stages` 0 = the F1 draw (offset 0), 1 = the draw after Free Will is chosen (offset 24 K).
   * @param {number[]} stages
   * @returns {Map<number, number | undefined>} address -> value (undefined: not known)
   */
  menuLines(stages) {
    /** @type {Map<number, number | undefined>} */
    const overlay = new Map();
    for (const block of this.packetBlocks) {
      // (an in-round dump has no packet blocks of its own)
      if (block < 0x80182000 || block + 6000 > 0x80182000 + 0x18000) continue;
      let tile = -1;
      for (let off = 0; off + 4 <= 6000; off += 4) {
        const a = block + off;
        const word =
          this.state.known.get(a) ??
          (this.state.unknown.has(a) ? undefined : this.state.heap.u32(a));
        if (word === 0xe1000220) {
          tile = off;
          break;
        }
      }
      if (tile < 4) continue;
      const cells = (tile - 4) / 24;
      // (window 2's text cells: Fight, Run, Bribe, Free Will = 21 (a blank makes no packet); 'Let go' for 'Run' makes 23)
      const window2 = this.letGo ? 23 : 21;
      if (!Number.isInteger(cells) || cells < window2) continue;
      for (const stage of stages) {
        const start = stage === 0 ? 0 : 24 * (cells - window2);
        for (let line = 0; line < 4; line++)
          for (let w = 0; w < 4; w++)
            overlay.set(block + start + 16 * line + 4 * w, w === 1 ? 0x40808080 : undefined);
      }
    }
    return overlay;
  }

  /**
   * The state a cast reads: the heap's with the closing menu's packets over the stream, except the words a move allocated over after it (they are unknown already).
   * @returns {import('./HeapPrediction.js').HeapState}
   */
  castState() {
    if (this.streamOverlay.size === 0) return this.state;
    const state = cloneState(this.state);
    for (const [a, value] of this.streamOverlay) {
      if (value === undefined || state.unknown.has(a)) {
        if (value === undefined) {
          state.known.delete(a);
          state.unknown.add(a);
          state.partial.delete(a);
        }
        continue;
      }
      state.heap.over.set(a, value);
      state.known.set(a, value);
    }
    return state;
  }

  /** Applies the round's pending enemy moves together, in tick order (the monsters whose moves are events with ticks). */
  flushEnemyMoves(until = Infinity) {
    if (this.pendingMoves.length === 0) return;
    const moves = this.pendingMoves.splice(0);
    const ptrs = moves.map(() => /** @type {(number | null)[]} */ ([]));
    const groups = moves.flatMap((m, i) => {
      let offset = 0;
      return m.groups.map(([rel, count], g) => {
        const slice = m.events.slice(offset, offset + count);
        offset += count;
        return { at: m.start + rel, move: i, g, slice, rel, last: g === m.groups.length - 1 };
      });
    });
    groups.sort((a, b) => a.at - b.at || a.move - b.move || a.g - b.g);
    for (const { move, slice, rel, at, last } of groups) {
      if (at > until) break;
      moves[move].seq0 ??= this.state.allocSeq ?? 0;
      if (moves[move].name === 'ViktorSpecial') this.viktorPtrs = ptrs[move];
      // (the move's last group: the words it left in its blocks, known from here on: a later allocation of the round makes them unknown again)
      const deferrable = until !== Infinity || !ENEMY_MOVE_LATE_CAST_ONLY.has(moves[move].enemyKey);
      if (last && moves[move].late && deferrable) {
        if (moves[move].words)
          this.applyMoveWords(
            moves[move].words,
            ptrs[move],
            moves[move].prior,
            moves[move].enemyKey === 'NECLORD',
            moves[move].seq0,
          );
        this.lateEvents.push({ slice, ptrs: ptrs[move] });
        // (a cast of the round allocates its loader buffer before these frees: the Devil Armor's last six come 2 frames after it, ASK 43)
        const pending = [...this.lateEvents];
        this.state.afterLoader = (st) => {
          for (const l of pending) applyEvents(st, l.slice, {}, l.ptrs);
        };
        continue;
      }
      // a Special's ring group: the ring blocks keep the words nobody writes (the builder sets some bytes of a word, the rest is what the memory held); its other blocks (objects) are written by the handler every tick, unmodelled
      const ringGroup = moves[move].after?.rel === rel;
      const first = ptrs[move].length;
      applyEvents(
        this.state,
        slice,
        ringGroup
          ? {
              keep: new Set(
                slice
                  .filter((e) => e > 0)
                  .flatMap((size, i) => ([84, 288, 384, 864, 1152].includes(size) ? [i] : [])),
              ),
              prior: moves[move].prior,
            }
          : { prior: moves[move].prior },
        ptrs[move],
      );
      if (ringGroup) {
        // (the padding the allocator rounds a request up by is nobody's: unknown, whatever the dump held there)
        slice
          .filter((e) => e > 0)
          .forEach((size, i) => {
            if (![84, 288, 384, 864, 1152].includes(size)) return;
            const ptr = ptrs[move][first + i];
            if (ptr === null || ptr === undefined) return;
            for (let pad = ptr + size; pad < ptr + Math.ceil(size / 8) * 8; pad += 4) {
              if (pad % 4 !== 0) continue;
              this.state.known.delete(pad);
              this.state.partial.delete(pad);
              this.state.unknown.add(pad);
            }
          });
      }
      if (moves[move].after?.rel === rel) moves[move].after.apply(ptrs[move]);
      if (last && moves[move].words)
        this.applyMoveWords(
          moves[move].words,
          ptrs[move],
          moves[move].prior,
          moves[move].enemyKey === 'NECLORD',
          moves[move].seq0,
        );
    }
  }

  /**
   * Whether a party Attack can run on the engine at all: the roster's files are known and the round's draw index is known (the frame constants D and K are
   * the agent's, confirmed for McDohl, Viktor, Luc, Hellion and Tengaar in Attack and Special rounds).
   * @param {{ member: number, tick?: number, targetSlot?: number }} action
   */
  _attackEligible({ member, tick, targetSlot }) {
    if (!this.useEngine || !this.roster || tick === undefined || targetSlot === undefined)
      return false;
    if (this.idx0 === undefined) return false;
    const code = this._rosterCode(member);
    return code !== undefined;
  }

  /** @param {number} member @returns {string | undefined} the character file of a party member */
  _rosterCode(member) {
    const id = this.roster?.[member];
    return Object.entries(CHARACTER_FILES).find(([, f]) => f.rosterId === id)?.[0];
  }

  /** The queued Attacks that no enemy move came for run now, alone, or use their footprint. */
  flushAttacks() {
    const pending = this.pendingAttacks.splice(0);
    for (const action of pending) if (!this._standaloneAttack(action)) this._footprint(action);
  }

  /**
   * @param {number[]} events - an action's events
   * @param {(number | null)[]} ptrs - the payload pointer of each allocation
   */
  recordDirty(events, ptrs) {
    let i = 0;
    for (const ev of events) {
      if (ev <= 0) continue;
      const ptr = ptrs[i++];
      if (ptr === null || ptr === undefined) continue;
      for (let a = ptr; a < ptr + ((ev + 7) >> 3) * 8; a += 4) this.actionDirty.add(a);
    }
  }

  /**
   * A rune spell other than the five particle spells is cast: its recorded allocations and frees (the loader buffer first, the post-cast
   * blocks included), so the allocator is where the game has it for what follows. The blocks' words are unknown, except the loader's.
   * @param {string} name - the spell's name
   * @returns {boolean} whether the spell has recorded events
   */
  /**
   * The next cast's battle tick: the enemy moves' events up to it are applied before the cast's own (a slow party's cast comes mid-move).
   * @param {number} tick
   */
  castAt(tick) {
    this.castFrame = tick + 2;
  }

  castOtherSpell(name) {
    this.flushEnemyMoves(this.castFrame);
    this.flushAttacks();
    if (this.roundMoves.special) this.rollsInterleaved = true;
    const events = OTHER_SPELL_EVENTS[name];
    if (!events) return false;
    const otherPtrs = applyEvents(this.state, events, { loader: true });
    this.lateDone();
    this.recordDirty(events, otherPtrs);
    return true;
  }

  /**
   * The words of Neclord's wrapper-object effects (Viktor's special, Bats) at their end, from the move's rolls: derived from the effect's code
   * (WrapperEffect.js), so they hold for any seed. Viktor's packet arrays also need the draw buffer parity at the build, which follows the
   * round's start index and the build's tick.
   * @param {string} enemyKey @param {string} moveName @param {number[] | undefined} rolls @param {number | undefined} startTick @param {number | undefined} targetPosition
   * @returns {((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]) | undefined}
   */
  wrapperWords(enemyKey, moveName, rolls, startTick, targetPosition) {
    if (enemyKey !== 'NECLORD') return undefined;
    if (moveName === 'Wind') {
      // (the strips' draw buffer of tick n after the setup is (n + phi) % 2: the setup tick's parity, calibrated on the F1 flow)
      if (this.idx0 === undefined || startTick === undefined) return undefined;
      return windWords({ phi: (this.idx0 + startTick) % 2 });
    }
    if (moveName === 'ViktorSpecial' && rolls?.length === 64) {
      // (the draw index formulas below were calibrated on the battle's dispatch tick, which is 1 after the special's heap start)
      const dispatch = startTick === undefined ? undefined : startTick + 1;
      const phi =
        this.idx0 === undefined || dispatch === undefined ? undefined : (this.idx0 + dispatch) % 2;
      // (the hit spark is built 155 ticks after the start: the draw index of that tick)
      const sparkBuffer =
        this.idx0 === undefined || dispatch === undefined
          ? undefined
          : (this.idx0 + dispatch + 155 + 1) % 2;
      // (the rings: the group's last draw is the tick of the ring free minus 73; its draw buffer is that tick's parity, one off the index of the setups' ticks: calibrated on the F1 flow)
      const ringBuffer =
        this.idx0 === undefined || dispatch === undefined
          ? undefined
          : (this.idx0 + dispatch + 354 - 73 + 1) % 2;
      const eventsWords = viktorWords({ rolls, first: 1, phi, sparkBuffer });
      if (ringBuffer === undefined) return eventsWords;
      const rings = viktorRingWords({ lastBuffer: ringBuffer });
      return (ptrs, prior) =>
        /** @type {any} */ ([...eventsWords(ptrs, prior), ...rings(ptrs, prior)]);
    }
    if (moveName === 'Bats' && rolls?.length === 80)
      return batsWords({
        rolls,
        first: 2,
        context: batsContext(targetPosition),
        targetPosition,
        cameraClass: this.camera,
        phi:
          this.idx0 === undefined || startTick === undefined
            ? undefined
            : (this.idx0 + startTick) % 2,
      });
    return undefined;
  }

  /**
   * The words a move left in its blocks (ASK 45).
   * @param {[number, [number, number, number?][]][] | ((ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][])} table - allocation index -> [byte offset, word], or the table from the move's blocks and the words they held before
   * @param {(number | null)[]} ptrs - the move's blocks
   * @param {Map<number, number | undefined>} [prior] - each block word's value before the move allocated it
   * @param {boolean} [restore] - the words are Neclord's: the menu rebuild restores them over its blocks
   */
  applyMoveWords(table, ptrs, prior, restore = false, seq0 = 0) {
    for (const [index, words] of typeof table === 'function' ? table(ptrs, prior) : table) {
      const ptr = ptrs[index];
      if (ptr === null || ptr === undefined) continue;
      for (const [offset, word, partial] of /** @type {[number, number, number?][]} */ (words)) {
        const a = ptr + offset;
        // (a word the allocator wrote after the move began, a free's or a merge's header, is the allocator's: Neclord's moves, ASK 86)
        if (restore && (this.state.allocWrites?.get(a) ?? 0) > seq0) continue;
        if (partial === 2) {
          // (the move overwrote part of the word and what is left is not known: the earlier claim on it goes)
          this.state.known.delete(a);
          this.state.partial.delete(a);
          this.state.unknown.add(a);
          this.moveTablePartial.delete(a);
          this.restoreTableWords.delete(a);
          this.moveTableWords.delete(a);
          continue;
        }
        this.state.heap.over.set(a, word);
        this.moveTableWords.add(a);
        if (restore) this.restoreTableWords.add(a);
        if (partial) {
          // (the top byte is the arena's, not known: the low 24 bits are)
          this.state.known.delete(a);
          this.state.partial.add(a);
          this.state.unknown.add(a);
          if (restore) this.moveTablePartial.set(a, [word, this.state.allocSeq ?? 0]);
          continue;
        }
        this.moveTablePartial.delete(a);
        this.state.known.set(a, word);
        this.state.partial.delete(a);
        this.state.unknown.delete(a);
      }
    }
  }

  /** The move's last frees were done between a cast's loader allocation and its free: they are not left for the menu rebuild */
  lateDone() {
    this.lateEvents = [];
    this.state.afterLoader = undefined;
  }

  /**
   * A party spell's cast: its recorded event list (HeapSpellEvents, e.g. 'Fire slot 1', 'Unite Lightning+Water'), loader buffer first.
   * @param {string} name
   * @returns {(number | null)[]} the payload pointer of each allocation
   */
  castEvents(name) {
    const events = SPELL_EVENTS[name];
    if (!events) throw new Error(`no recorded heap events for ${name}`);
    const ptrs = applyEvents(this.state, events, { loader: true });
    this.lateDone();
    this.markCast(events, ptrs);
    return ptrs;
  }

  /**
   * @param {number[]} events - a cast's events
   * @param {(number | null)[]} ptrs - the payload pointer of each allocation
   */
  markCast(events, ptrs) {
    let i = 0;
    for (const ev of events) {
      if (ev <= 0) continue;
      const ptr = ptrs[i++];
      if (ptr === null || ptr === undefined) continue;
      for (let a = ptr; a < ptr + ((ev + 7) >> 3) * 8; a += 4) this.castDirty.add(a);
    }
  }

  /**
   * A Black Shadow or Hell cast's events: the particle rings' blocks keep the words the builder does not write, and hold the words it
   * does (`SoulEaterRings`); a ring the cast has drawn has had its projected points, links and group colours rewritten, which are not known.
   * @param {string} name
   * @param {'BlackShadow' | 'Hell'} spell
   * @param {import('../Magic/SpellRNG/SoulEater.js').SoulEaterFinal} final - the slots as the cast leaves them (the next cast's stale words)
   * @param {readonly boolean[]} slotUnknown - the slots whose end state depends on an unknown word
   * @param {number} [step]
   */
  castSoulEaterEvents(name, spell, final, slotUnknown, step) {
    const events = SPELL_EVENTS[name];
    if (!events) throw new Error(`no recorded heap events for ${name}`);
    const ptrs = applyEvents(this.state, events, { loader: true, keep: ringKeep(events) });
    this.lateDone();
    this.markCast(events, ptrs);
    for (const a of applyRingInit(this.state, ringBlocks(events, ptrs), { ticked: true, spell }))
      this.slotWords.add(a);
    if (ptrs[1] !== null)
      for (const a of applySlotWords(this.state, ptrs[1], spell, final, slotUnknown, step))
        this.slotWords.add(a);
    return ptrs;
  }

  /**
   * What each of the five spells would read if it were cast now (does not change the heap).
   * @param {'FlamingArrow' | 'Explosion' | 'Thor'} spell
   */
  predictParticles(spell) {
    this.flushEnemyMoves(this.castFrame);
    this.applyKillPad();
    const prediction = predictParticlesFrom(this.castState(), spell);
    const afterSpecial = [...this.movesSeen, ...this.assumedMoves].some((k) =>
      k.endsWith('/Special'),
    );
    if (spell === 'Explosion' && afterSpecial) {
      for (const [index, low] of EXPLOSION_SETTLED) {
        if (!prediction.unknown[index]) continue;
        prediction.residual[index] = low;
        prediction.unknown[index] = false;
        prediction.unknownWords--;
      }
      prediction.complete = prediction.unknownWords === 0;
    }
    return this.withTaint(spell, prediction);
  }

  /** @param {'BlackShadow' | 'Hell'} spell */
  predictSoulEater(spell) {
    this.flushEnemyMoves(this.castFrame);
    this.applyKillPad();
    return this.withTaint(spell, predictSoulEaterFrom(this.castState(), spell));
  }

  /**
   * Runs one Flaming Arrow cast on the heap: predicts its 20 stale words, burns the RNG with them, replays the cast's heap events and
   * leaves the particles' final words behind.
   * @param {RNG} rng
   * @returns {number} the RNG calls it made
   */
  castFlamingArrow(rng) {
    this.flushEnemyMoves(this.castFrame);
    this.flushAttacks();
    if (this.roundMoves.special) this.rollsInterleaved = true;
    this.roundMoves.casts++;
    this.roundMoves.castList.push('FlamingArrow');
    const { residual, unknown, particlePtrs } = this.predictParticles('FlamingArrow');
    const anyUnknown = unknown.some(Boolean);
    if (anyUnknown) this.uncertainCasts++;
    // each particle struct's words as the arena held them before the cast (the low 12 bits of words 0-5 stay)
    const stale = particlePtrs.map((ptr) =>
      Array.from({ length: 9 }, (_, k) =>
        k === 3 ? residual[particlePtrs.indexOf(ptr)] : this.wordBeforeCast(ptr + 4 * k),
      ),
    );
    const { calls, particles } = flamingArrowParticles(
      rng,
      residual,
      stale.map((words) => words.map((w) => w ?? 0)),
    );
    const ptrs = this.castEvents('Fire slot 1');
    // the pool recipe numbers its allocations from the 200-byte context, which is the cast's second allocation (after the loader)
    particlePtrs.forEach((ptr, i) => {
      if (!ptrs.includes(ptr)) throw new Error('particle struct not in the cast events');
      const words = /** @type {NonNullable<typeof particles>} */ (particles)[i].words;
      if (anyUnknown) {
        // the cast's rolls and carries depend on the stale low bits of all six cells (the despawn tests, the roll count): one unknown
        // cell leaves every output unknown (the guess is what the heap holds)
        this.state.heap.over.set(ptr + 0xc, words[3]);
        this.state.known.delete(ptr + 0xc);
        this.state.partial.delete(ptr + 0xc);
        this.state.unknown.add(ptr + 0xc);
      } else {
        this.state.known.set(ptr + 0xc, words[3]);
        this.state.partial.delete(ptr + 0xc);
        this.state.unknown.delete(ptr + 0xc);
        this.roundMoves.trail.push([ptr + 0xc, words[3]]);
      }
      // the other words the cast writes (head, trail y and z, velocity): exact when the stale low 12 bits are known
      for (let k = 0; k < 9; k++) {
        if (k === 3 || (k < 6 && stale[i][k] === undefined)) continue;
        this.state.known.set(ptr + 4 * k, words[k]);
        this.state.partial.delete(ptr + 4 * k);
        this.state.unknown.delete(ptr + 4 * k);
      }
    });
    for (const other of PAIR_TAINT.FlamingArrow) this.pairTainted.add(other);
    return calls;
  }

  /**
   * Runs one cast of Explosion, Thor, Black Shadow or Hell on the heap: predicts the stale words the spell reads from the heap as it
   * stands, burns the RNG with them, then replays the cast's heap events (the blocks it allocates are unknown afterwards; unlike
   * Flaming Arrow's, the words these casts leave behind are not tracked).
   * @param {'Explosion' | 'Thor' | 'BlackShadow' | 'Hell'} spell
   * @param {RNG} rng
   * @returns {number} the RNG calls it made
   */
  castSpell(spell, rng) {
    this.flushEnemyMoves(this.castFrame);
    this.flushAttacks();
    if (this.roundMoves.special) this.rollsInterleaved = true;
    this.roundMoves.casts++;
    this.roundMoves.castList.push(spell);
    const start = rng.count;
    switch (spell) {
      case 'Explosion': {
        const { residual, unknown, particlePtrs } = this.predictParticles('Explosion');
        if (unknown.some(Boolean)) this.uncertainCasts++;
        const { trailX } = explosionRand(rng, residual, true);
        this.castEvents('Fire slot 3');
        // pool C's particle structs keep their trail word: the next cast that allocates the same struct reads it as its stale word
        particlePtrs.forEach((ptr, i) => {
          this.trailWords.add(ptr + 0xc);
          // (a word under the menu's stream is redrawn with it before the next cast: it holds the menu's word again)
          if (this.inMenuStream(ptr + 0xc)) return;
          this.state.known.set(ptr + 0xc, trailX[i] >>> 0);
          this.state.partial.delete(ptr + 0xc);
          this.state.unknown.delete(ptr + 0xc);
        });
        break;
      }
      case 'Thor': {
        const p = this.predictParticles('Thor');
        if (p.unknown.some(Boolean)) this.uncertainCasts++;
        thorRand(rng, p.residual);
        this.castEvents('Unite Lightning+Water');
        break;
      }
      case 'BlackShadow': {
        const p = this.predictSoulEater('BlackShadow');
        if ([...p.staleResidualUnknown, ...p.staleScaleUnknown].some(Boolean) || p.accumUnknown)
          this.uncertainCasts++;
        const final = { lowY: p.lowY, lowZ: p.lowZ };
        blackShadowRand(rng, p.scale, p.residual, p.scaleAccumInit, final);
        this.castSoulEaterEvents('Soul Eater slot 2', 'BlackShadow', final, p.slotUnknown);
        break;
      }
      case 'Hell': {
        const p = this.predictSoulEater('Hell');
        if ([...p.staleResidualUnknown, ...p.staleScaleUnknown].some(Boolean) || p.accumUnknown)
          this.uncertainCasts++;
        const final = {};
        hellRand(rng, p, final);
        this.castSoulEaterEvents(
          'Soul Eater slot 3',
          'Hell',
          final,
          p.slotUnknown,
          p.scaleIncrement,
        );
        break;
      }
    }
    for (const other of PAIR_TAINT[spell]) this.pairTainted.add(other);
    return rng.count - start;
  }

  /**
   * Whether the Fight menu's stream, drawn again between casts, covers a word of the two packet blocks.
   * @param {number} addr
   * @returns {boolean}
   */
  inMenuStream(addr) {
    return this.packetBlocks.some((block) => addr >= block && addr < block + this.streamEnd);
  }

  /**
   * Luc's kill cast's sprite-object pad bytes (`KILL_PAD_BYTES`) hold the draw buffer index at its first spawn in whatever words still
   * hold them: the recorded images are one party's, a later Special does not touch them.
   */
  applyKillPad() {
    if (this.killPadIdx === undefined) return;
    for (const [addr, byIdx] of Object.entries(KILL_PAD_BYTES)) {
      const word = (Number(addr) & ~3) >>> 0;
      if (!this.state.known.has(word) && !this.state.partial?.has(word)) continue;
      // (a Special whose blocks lie over the kill cast's objects has written the whole word since: the pad byte is gone)
      if (this.specialShifted && this.specialWords?.known.has(word)) continue;
      const shift = 8 * (Number(addr) & 3);
      const old = this.state.known.get(word) ?? this.state.heap.u32(word);
      const bossFirst = this.party !== 'L-fire';
      let byte = byIdx[(bossFirst ? 2 : 0) + this.killPadIdx];
      // the boss-first, idx 0 byte is the Attack's sprite packet's camera class term: 11 + 5 x (the round's first rand() % 3)
      // (kill_round_edf_rule_v10.json, 6 of 6 seeds); the round of the latest Attack is the kill round
      if (Number(addr) === 0x80190edf && bossFirst && this.killPadIdx === 0) {
        const last = this.attacks.reduce((a, b) => (b.round > a.round ? b : a), this.attacks[0]);
        byte = last === undefined ? undefined : 11 + 5 * last.camera;
      }
      if (byte === undefined) continue;
      const value = ((old & ~(0xff << shift)) | (byte << shift)) >>> 0;
      this.state.heap.over.set(word, value);
      this.state.known.set(word, value);
      this.state.unknown.delete(word);
      this.state.partial?.delete(word);
    }
  }

  /** @param {KeyOut} out */
  stateKeyInto(out) {
    const { known, unknown } = this.state;
    pushKeyInt(out, this.state.heap.rover);
    for (const [addr, size] of this.state.heap.freeList()) {
      pushKeyInt(out, addr);
      pushKeyInt(out, size);
    }
    pushKeyInt(out, this.movesSeen.size);
    pushKeyInt(out, this.assumedMoves.size);
    pushKeyInt(out, this.camera ?? -1);
    pushKeyInt(out, this.scanPasses);
    for (const a of this.attacks) pushKeyInt(out, a.round * 64 + a.passes + 4096 * a.camera);
    pushKeyInt(out, this.specialPhase === undefined ? -1 : this.specialPhase === 'fast' ? 0 : 1);
    pushKeyInt(out, this.index ?? -1);
    pushKeyInt(out, this.idx0 ?? -1);
    pushKeyInt(out, this.killPadIdx ?? -1);
    pushKeyInt(out, this.menuDelay);
    for (const a of this.pendingAttacks)
      pushKeyInt(out, a.member * 4096 + (a.tick ?? 0) * 2 + (a.crit ? 1 : 0));
    for (const spell of SPELL_NAMES)
      pushKeyInt(out, (this.tainted.has(spell) ? 1 : 0) + (this.pairTainted.has(spell) ? 2 : 0));
    pushKeyInt(out, known.size);
    for (const [addr, word] of [...known].sort((a, b) => a[0] - b[0])) {
      pushKeyInt(out, addr);
      pushKeyInt(out, word);
    }
    pushKeyInt(out, unknown.size);
  }
}
