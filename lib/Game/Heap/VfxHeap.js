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
  ENEMY_MISS_ALLOCATES_NOTHING,
} from './EnemyMoveEvents.js';
import { MenuModel } from './MenuModel.js';
import { PartyEffects } from './PartyEffects.js';
import { EventSchedule } from './EventSchedule.js';
import { arenaBlocks } from './ArenaDiff.js';
import { ENEMY_MOVE_WORDS } from './EnemyMoveWords.js';
import { WORD_FLAG } from './MoveWordFlags.js';
import { loaderImage } from './LoaderImage.js';
import { armorShadowWords } from './ArmorShadow.js';
import {
  fourFirst,
  fourWords,
  particleWords,
  particlesFirst,
  swarmFirst,
  swarmWords,
  threeFirst,
  threeWords,
} from './SlotManEffects.js';
import {
  LIGHTNING_AFTER_BATS,
  LIGHTNING_AFTER_WIND,
  LIGHTNING_CASTLE,
  LIGHTNING_FINAL,
  LIGHTNING_FIRST,
  LIGHTNING_FIRST_FAST,
  LIGHTNING_GROUPS_AT,
  LIGHTNING_LATER,
  LIGHTNING_LATER_FAST,
  LIGHTNING_PAD_LOW,
  LIGHTNING_POISON_SHIFT,
  LIGHTNING_SLOW_DIFFERS,
  LIGHTNING_SPRITE_AT,
  LIGHTNING_SPRITE_CORNER,
  LIGHTNING_VICTIMS,
} from './LightningTables.js';
import { ROUND_COMMANDS } from '../Battle/Actions.js';
import { SPARK_FORMATIONS, SPARK_SPRITE_SLOTS } from './SparkFormations.js';

/**
 * Grave Master's hit spark: the top half of set 2's object +0x10 at the cast (the y of the hit's last draw, its xy3 word), by camera class and target slot 1-3 (ASK 194).
 * @type {number[][]}
 */
const GRAVE_SPARK_Y = [
  [0x22, 0x0f, 0x0c],
  [0x19, 0xffff, 0xfffa],
  [0x0a, 0xfff4, 0xfff8],
];

/**
 * The scene window's words (absolute, [from, to)) of the hit spark's three blocks, for the monsters whose Attack builds it at a fixed place: in a round where none of their Attacks lands the spark is
 * never built and its words keep their value (the scene mask has them because the rounds that spawn it rewrite them). Read off the Kerberos and Demon Hound oracles (ASK 189 / 190).
 * @type {Record<string, [number, number]>}
 */
const SPARK_SCENE_SPAN = {
  KERBEROS: [0x80190a58, 0x80190b44],
  DEMON_HOUND: [0x801907b8, 0x801908a4],
};
import { MENU_RUNTIME_WORDS, MENU_VARIABLE_BLOCKS } from './MenuRuntimeWords.js';
import { menuBlockSizes, menuBuildWrites, menuParamsFromArena } from './MenuBuild.js';
import { viktorRingWords } from './ViktorRings.js';
import { windWords } from './WindStrips.js';
import { TRAIL_OBJECTS, homeSets, trailSets } from './TrailEffect.js';
import { batsContext, batsWords, lightningWords, viktorWords } from './WrapperEffect.js';
import { specialEffectFrom } from './SpecialEffect.js';
import { g4Links } from './ParticleSystems.js';
import { BULK_SWAP_DISTANCE, BULK_SWAP_LINKS, BULK_SWAP_LOW } from './FastBulkSwap.js';
import { SPECIAL_LOADER_WORDS } from './SpecialLoaderWords.js';
import { ENEMY_MOVE_IMAGES } from './EnemyMoveImages.js';
import { hitChild, hitHeaders, hitPackets } from './HitEffect.js';

/**
 * A table's words from hex strings: null is not known, a '~' prefix is a word of which only the low 16 bits are (LOW16)
 * @param {(string | null)[]} hexes
 * @returns {[number, number, number?][]}
 */
const takeWords = (hexes) => {
  /** @type {[number, number, number?][]} */
  const out = [];
  hexes.forEach((w, i) => {
    if (w === null) return;
    if (w.startsWith('~')) out.push([4 * i, parseInt(w.slice(1), 16) >>> 0, WORD_FLAG.LOW16]);
    else out.push([4 * i, parseInt(w, 16) >>> 0]);
  });
  return out;
};

/** @param {number} x @param {number} y */
const xyWord = (x, y) => (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;

/**
 * Neclord's Bats after the first round: the interior words of its sprite blocks that its alloc burst writes once (ASK 167: the same in the fast and the slow party, the word of the first round is another, 'by_round1' in the ASK 45 tables):
 * [allocation index, [byte offset, word]].
 * @type {[number, [number, number][]][]}
 */
const BATS_LATER = [
  [
    39,
    [
      [16, 0xffe81000],
      [28, 0xdefc0001],
    ],
  ],
  [35, [[16, 0x00701000]]],
  [30, [[72, 0x0020207f]]],
  [27, [[16, 0x00001000]]],
  [22, [[72, 0x0030307f]]],
  [
    19,
    [
      [16, 0x061e1000],
      [28, 0x80800001],
    ],
  ],
  [
    15,
    [
      [28, 0x9fff0001],
      [52, 0x06000001],
    ],
  ],
  [10, [[72, 0x9fff107f]]],
  [6, [[72, 0x0050507f]]],
];

/** The battle struct: 13356 bytes allocated at the battle's setup, the same address in every recorded party */
const BATTLE_STRUCT = 0x80196bd0;
import { POOL_TO_END, wipeHalf, wipeRegion } from './SetupPool.js';
import { HIT_KEY_TABLES } from './HitKeyTables.js';
import { ACTION_TICKS } from './ActionTicks.js';
import { ACTION_FOOTPRINTS } from './ActionFootprints.js';
import { COMMAND_RUNE_EVENTS } from './CommandRuneEvents.js';
import { PARTY_ACTION_EVENTS } from './PartyActionEvents.js';
import { itemEvents } from './ItemEvents.js';
import { UNITE_EVENTS, UNITE_EVENT_LISTS } from './UniteEvents.js';
import { UNITE_KEYS } from '../Keys.js';

/**
 * Where a Unite's list builds the Unbalanced icons it leaves: the 52 / 40 / 40 allocations (consecutive) that nothing frees are the icons of the participants the status landed on. They are built when the
 * status lands (the participant's own script: ASK 121), which is a tick of the battle's, so the list is split there when the Unite's events are applied (`finalizeUnite`).
 * @param {number[]} events
 * @returns {{ at: number[] } | undefined} the events' indexes of the icons' 52-byte allocations; undefined: nothing left allocated, or what is left is not icons
 */
function splitUniteIcons(events) {
  /** @type {number[]} */
  const sizes = [];
  /** @type {number[]} */
  const index = [];
  events.forEach((e, i) => {
    if (e > 0) {
      sizes.push(e);
      index.push(i);
    }
  });
  const freed = new Set(events.filter((e) => e < 0).map((e) => -e));
  const left = sizes.flatMap((_, i) => (freed.has(i + 1) ? [] : [i + 1]));
  if (left.length === 0 || left.length % 3 !== 0) return undefined;
  for (let i = 0; i < left.length; i += 3)
    if (
      left[i + 1] !== left[i] + 1 ||
      left[i + 2] !== left[i] + 2 ||
      sizes[left[i] - 1] !== 52 ||
      sizes[left[i + 1] - 1] !== 40 ||
      sizes[left[i + 2] - 1] !== 40
    )
      return undefined;
  return { at: left.filter((_, i) => i % 3 === 0).map((k) => index[k - 1]) };
}

/**
 * Where a monster's death block comes in a Unite's list: the Unite's last hit spark (a 52, 80, 80 set, one per target hit) is freed 18 ticks after it is built, and the dying monster's death script
 * allocates its block right after that (ASK 130 part 3, three Rock Busters: the Wild Arrow F573 / F574), before the Unite's end-of-script frees. The index of the event after the last of those frees.
 * @param {number[]} events
 * @returns {number | undefined} undefined: the list has no such set, or it is never freed
 */
function hitSetEnd(events) {
  let ordinal = 0;
  /** @type {number[] | undefined} */
  let last;
  events.forEach((e, i) => {
    if (e <= 0) return;
    ordinal++;
    if (e === 52 && events[i + 1] === 80 && events[i + 2] === 80)
      last = [ordinal, ordinal + 1, ordinal + 2];
  });
  if (!last) return undefined;
  const found = last;
  const freed = events.flatMap((e, i) => (e < 0 && found.includes(-e) ? [i] : []));
  return freed.length === 3 ? Math.max(...freed) + 1 : undefined;
}

/** @type {WeakMap<number[], number | undefined>} */
const HIT_SET_ENDS = new WeakMap();
/** @param {number[]} events @returns {number | undefined} */
const uniteHitSetEnd = (events) => {
  if (!HIT_SET_ENDS.has(events)) HIT_SET_ENDS.set(events, hitSetEnd(events));
  return HIT_SET_ENDS.get(events);
};

/** @type {WeakMap<number[], { at: number[] } | undefined>} */
const SPLITS = new WeakMap();
/** @param {number[]} events @returns {{ at: number[] } | undefined} */
const uniteSplit = (events) => {
  if (!SPLITS.has(events)) SPLITS.set(events, splitUniteIcons(events));
  return SPLITS.get(events);
};

/**
 * The groups of consecutive events on one tick.
 * @param {number[]} ticks - each event's tick, not decreasing
 * @returns {[number, number][]}
 */
function timeGroups(ticks) {
  /** @type {[number, number][]} */
  const groups = [];
  for (const tick of ticks) {
    const last = groups[groups.length - 1];
    if (last && last[0] === tick) last[1]++;
    else groups.push([tick, 1]);
  }
  return groups;
}

/** The Unites whose event lists differ by the party's speed: the Beauty Unites and the Beat'em Up */
const SPEED_LISTS = new Set(
  /** @type {string[]} */ ([
    UNITE_KEYS.BEAUTY_VALERIA,
    UNITE_KEYS.BEAUTY_SONYA,
    UNITE_KEYS.BEAT_EM_UP,
  ]),
);

/** The Unites whose list is cut where a monster's death block comes (the Wild Arrows': the Talisman, Fisherman and Fatal are exact with or without the cut, the Flash's and the Beat'em Up's recorded kills (ASK 121) only without it) */
const CUT_AT_DEATH = new Set(
  /** @type {string[]} */ ([
    UNITE_KEYS.WILD_ARROW_SYLVINA,
    UNITE_KEYS.WILD_ARROW_RUBI,
    UNITE_KEYS.WILD_ARROW_STALLION,
  ]),
);

/** The `enemyKey` of the pending moves a party action makes (their events are not a monster's) */
const PARTY_MOVE = /** @type {const} */ ({
  UNITE: 'PARTY_UNITE',
  COMMAND_RUNE: 'PARTY_COMMAND_RUNE',
  ITEM: 'PARTY_ITEM',
});

/**
 * The event list a Unite runs with. Most have one; the Beauty Unites and the Beat'em Up have a list per party speed (the slow party's 402 events, which two Kobolds in a slow party recorded too, ASK 121; the mixed party's
 * and the fast party's, 414 and 432 from ASK 125's traces: ASK 107's, cut short, had 326), and the Dragon Knight's follows its initiator (Futch's impact fires the damage 6 ticks after Milia's, so the
 * spark comes after the effect's frees instead of before them): ASK 107's runs.
 * @param {string} uniteKey @param {{ speed: 'slow' | 'mix' | 'fast', initiator?: string }} who
 * @returns {{ events: number[], ticks?: number[] } | undefined} the events and, for the lists made from a trace, each event's tick from the first
 */
function uniteList(uniteKey, { speed, initiator }) {
  const lists = UNITE_EVENT_LISTS[uniteKey];
  if (!lists) {
    const events = UNITE_EVENTS[uniteKey];
    return events && { events };
  }
  if (SPEED_LISTS.has(uniteKey))
    return lists.find((l) => l.runs.every((r) => r.includes(`_${speed}_`))) ?? lists[0];
  if (uniteKey === UNITE_KEYS.DRAGON_KNIGHT)
    return (
      lists.find((l) => l.initiator === (initiator === 'FUTCH' ? 'FUTCH' : 'MILIA')) ?? lists[0]
    );
  return lists[0];
}

/**
 * Whether a Unite's list accounts for everything the Unite leaves in the heap: a list that frees every block it allocates leaves the heap as the Defend round has it, and one that leaves Unbalanced icons does
 * too once each icon is built when the status lands (`uniteIcon`) and freed by the round-end pass (`roundEnd`'s `unbalancedEnded`). Only the words of the Unite's own blocks are unknown (ASK 120 / 121:
 * Talisman, the Elf Unite and five more plain Unites; Fisherman, Wild Arrow x3, Pretty Girl and Flash with icons, on two Kobolds (bow): the layout of the next prompt exact, the five casts with no known word
 * wrong and the recording's RNG counts), and the Beauty Unites in a fast or mixed party (ASK 125).
 * @param {string} uniteKey @param {number[]} events
 */
const unitePlain = (uniteKey, events) =>
  uniteSplit(events) !== undefined ||
  events.filter((e) => e > 0).length === events.filter((e) => e < 0).length;
import { SPELL_EVENTS_BY_NAME } from './SpellEventsByName.js';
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
import { applySlotWords } from './SoulEaterSlots.js';
import { applyLaunchPads, applyLaunchWords } from './AttackLaunch.js';
import { applyRingInit, applySirenRings, ringBlocks, ringKeep } from './SoulEaterRings.js';
import { BANSHEE_CAMERA } from './RingUpdate.js';
import { pushKeyInt } from '../../util/stateKey.js';
import { PACKET_SCRATCH } from './PacketScratch.js';
import { sceneMask } from './SceneMasks.js';
import {
  PARTY_ONLY_ROUND_OFFSET,
  groupKey,
  moveRoundOffset,
  specialFirstRoundOffset,
} from './RoundOffsets.js';

/** @typedef {{ member: number, type: string, targetKeys?: string[], crystalCore?: boolean, slot?: number, target?: number, itemSlot?: number, itemKey?: string, targetKey?: string, tick?: number, targetSlot?: number, crit?: boolean, endsFight?: boolean, enemyKey?: string, outcome?: 'Missed' | 'Countered' }} PartyAction a non-Defend action of the party member at array position `member` (0-based) */

/** The recorded party order of the hit key tables: the front three (and Luc); heap_attack_spawn/keys_variants 'ord' differs in 8 to 16 words */
const RECORDED_ORDER = ['MCDOHL', 'VIKTOR', 'FLIK', 'LUC'];
/** The other order recorded (heap_attack_spawn keys_variants 'ord'): Flik and Viktor swapped */
const ORD_ORDER = ['MCDOHL', 'FLIK', 'VIKTOR', 'LUC'];
/** The first draw's round frame for no failed pass: the slow party 50, the fast party 56 */
const FIRST_DRAW = { slow: 50, 'L-fire': 56 };
/** A Crystal Core Attack's first draw is this many frames after the battle tick it is dispatched on */
const TICK_TO_FRAME = 10;

/**
 * The indices (among a move's allocations) of the hit-effect triples: a 52-byte object and its two 80-byte arrays.
 * @param {number[]} sizes the move's allocation sizes, in order
 * @returns {number[]}
 */
function effectTriples(sizes) {
  return sizes.flatMap((n, k) =>
    n === 52 && sizes[k + 1] === 80 && sizes[k + 2] === 80 ? [k] : [],
  );
}

/** @typedef {Map<number, number | undefined> & { first?: Map<number, number | undefined> }} PriorWords the words a move's blocks held before it (`first`: as the first block over them found them, set by `keepAtAlloc` for the moves that ask for it) */
/** A move's prior words, copied with its `first` map. @param {PriorWords | undefined} prior @returns {PriorWords | undefined} */
const copyPrior = (prior) => {
  if (!prior) return prior;
  /** @type {PriorWords} */
  const copy = new Map(prior);
  if (prior.first) copy.first = new Map(prior.first);
  return copy;
};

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

/** The inventory slot (0-based) each recorded item sat in, in the recorded party: the tags of PARTY_ACTION_EVENTS (m1I4t*: the Mega medicine) */
const RECORDED_ITEM_SLOT = /** @type {Record<string, number>} */ ({ MEGA_MEDICINE: 4 });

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
  if (action.type === 'Item') {
    // (an item whose key is known is told by it: the recorded tags are the inventory slots of the recorded party, where slot 4 held the Mega medicine; the other items' events are not recorded)
    const slot =
      action.itemKey === undefined ? action.itemSlot : RECORDED_ITEM_SLOT[action.itemKey];
    return slot === undefined ? undefined : `${base}I${slot}t${(action.target ?? -1) + 1}`;
  }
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

/** @type {WeakMap<VfxHeap, MenuModel>} */
const MENU_MODELS = new WeakMap();

/** @type {WeakMap<VfxHeap, PartyEffects>} */
const PARTY_EFFECTS = new WeakMap();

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

/** The blocks whose every word follows the menu's state (text, attributes) */
const MENU_VARIABLE = new Set(MENU_VARIABLE_BLOCKS);
/** The words the menu handlers change after the build, by block index */
const MENU_RUNTIME_BY_BLOCK = MENU_RUNTIME_WORDS.map((words) => new Set(words));

/**
 * How `clone()` copies each of the heap's fields (every field the constructor or a round sets is in one list: test/heap/heapClone.test.js checks a played heap's fields against its clone). `value`: a primitive or a
 * structure that a round replaces and never edits, shared with the copy; `set` and `map`: copied; `array` and `object`: copied one level deep (their entries are replaced, not edited, as `pendingMoves` is). The
 * fields that need more than that (`state` and the move being scheduled mid-round, the party's pending Attacks and the status icons) are copied in `clone()` itself.
 */
export const CLONE_FIELDS = {
  value: [
    'enemySlots',
    '_enemyScheduleInfo',
    'assumedCasts',
    'bufferSwaps',
    'camera',
    'castFrame',
    'enemyActed',
    'frozenUnknown',
    'frozenWords',
    'idx0',
    'partialBefore',
    'streamPartialBefore',
    'quietOld',
    'streamHeld',
    'streamWritten',
    'streamWrittenPrev',
    'streamClosing',
    'streamClosingPrev',
    'streamAttrXy',
    'low16Before',
    'streamHeldPartial',
    'packetMoved',
    'prevIdx0',
    'streamAttrXyPrev',
    'index',
    'indexAssumed',
    'keptHistory',
    'killPadIdx',
    'lastMoveBlocks',
    'letGo',
    'menuBlocks',
    'menuDelay',
    'menuDelayEveryRound',
    'menuFrames',
    'menuNames',
    'menuParams',
    'menuRanges',
    'menuRebuild',
    'menuSizeChanged',
    'menuSnapshot',
    'packetBlocks',
    'party',
    'partyAttackHistory',
    'partyAttacked',
    'partySize',
    'pendingHit',
    'pendingMenuImage',
    'rollsInterleaved',
    'roster',
    'roundCount',
    'anyDead',
    'diedThisRound',
    'roundRngCount',
    'roundSeq0',
    'chainInfo',
    'route',
    'routeFixed',
    'scanPasses',
    'sparkFormation',
    'formationKey',
    'specialBefore',
    'specialPhase',
    'specialRollWords',
    'specialShifted',
    'specialUnknown',
    'specialWords',
    'stalePool',
    'streamEnd',
    'streamOverlay',
    'uncertainCasts',
    'uniteMove',
    'useEngine',
    'viktorPtrs',
    'viktorStart',
    'flushAtRoundEnd',
  ],
  set: [
    'actionDirty',
    'assumedMoves',
    'castDirty',
    'engineAttacks',
    'eventedEver',
    'hitMembers',
    'moveTableWords',
    'movesSeen',
    'specialsPlayed',
    'pairTainted',
    'restoreTableWords',
    'batsLaterWords',
    'padKept',
    'suppressedIcons',
    'trustedTopWords',
    'roundEnemyMoves',
    'prevRoundMoves',
    'slotWords',
    'statusHeld',
    'tainted',
    'trailWords',
  ],
  map: ['attackIndex', 'moveTablePartial'],
  array: ['attacks', 'lateEvents', 'pendingMoves'],
  object: ['eventedActions', 'roundMoves'],
};

// A round with no cast at all had grave_master's last group apply at its own tick, not deferred past the round-end menu rebuild the way
// Devil Armor's does (ASK 58 only confirmed the cast case, where a loader's mid-round allocation specifically interrupts it): deferring it
// in a round with no cast corrupted every later block's address (confirmed: free/menu words all wrong).
const ENEMY_MOVE_LATE_CAST_ONLY = new Set(['GRAVE_MASTER']);
/**
 * The monsters whose frees on a frame come after the allocations of every move on that frame (the three Rock Busters act 12 frames apart, so one's second set and the next one's first set share a frame: the game
 * allocates both and frees the first set afterwards, which keeps a freed block's neighbours allocated: ASK 138 / 139, the rb3 cast round). Not general: Neclord's Bats flows order them the other way.
 */
const FREES_AFTER_ALLOCS = new Set(['ROCK_BUSTER']);

export default class VfxHeap {
  /**
   * @param {HeapDump} dump
   * @param {{ party?: string, index?: number, stalePool?: 'arena' | 'wipe', menuFrames?: number | null, menuDelay?: number, letGo?: boolean, route?: import('../Battle/Actions.js').RoundCommandType }} [options] - `index`: the draw buffer index (u32 0x8018023c) at the first confirm, if the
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
    // --- Options ---
    this.party = options.party ?? 'L-fire';
    this.menuFrames = options.menuFrames === null ? undefined : (options.menuFrames ?? 19);
    /** The Fight menu offers 'Let go' in place of 'Run' (the game's test compares the party's and the enemies' strength: not modelled, so the battle says) */
    this.letGo = options.letGo ?? false;
    /** @type {'arena' | 'wipe'} */
    this.stalePool = options.stalePool ?? 'arena';
    /**
     * The round command the player used for this round's confirm (the Battle sets it each round unless the option fixed it): Free Will writes the actions into memory (how every oracle was
     * recorded); Fight goes through each member's menus, and leaves other words in the menu blocks (MenuRouteWords.js): under any other command those are unknown from the confirm on.
     * @type {import('../Battle/Actions.js').RoundCommandType}
     */
    this.route = options.route ?? ROUND_COMMANDS.FREE_WILL;
    /** The option fixed the command for every round */
    this.routeFixed = options.route !== undefined;

    // --- The draw buffer index (the battle's ticks and the menu time move it) ---
    /** The draw buffer index at the current prompt (before the menu time), undefined while unknown @type {number | undefined} */
    this.index = options.index;
    /** The frames of the closing menu drawn between the prompt and the round (ASK 29: 19, the default); `null` in the options: the older two LINE_F2 stages @type {number | undefined} */
    /** How many of the five spells cast so far read a stale word the model could not give (their RNG call count is a guess): a search should rate such a path as uncertain */
    this.uncertainCasts = 0;
    /** The draw buffer index rests on an assumed round offset (a monster without a recorded one) */
    this.indexAssumed = false;
    /** How many casts were made while the draw index rested on an assumed offset (a search may rate such a path as less certain than `uncertainCasts` says) */
    this.assumedCasts = 0;
    /** The frame (battle tick + 2) of the cast in progress, undefined when the caller gave none @type {number | undefined} */
    this.castFrame = undefined;
    /** How many times a kill exchanged the two packet buffers' streams (the draw index then meets the other block) */
    this.bufferSwaps = 0;
    /** The draw buffer index at the current round's confirm @type {number | undefined} */
    this.idx0 = options.index;
    /** The draw buffer index at the last draw of each round's Attack, by round (when the heap follows the index) @type {Map<number, number>} */
    this.attackIndex = new Map();
    /** Frames the menu took before the next confirm (a recorded input; the draw buffer index counts them); each round starts with `menuDelayEveryRound` */
    this.menuDelay = options.menuDelay ?? 0;
    /** The words the memory held under the rebuilt packet streams before the rebuild (the draw keeps those it does not write) @type {Map<number, number>} */
    this.streamHeld = new Map();
    /** The packet-stream addresses the last menu draw wrote, and the draw before it (applyMenuObject rotates them) @type {Set<number>} */
    this.streamWritten = new Set();
    /** @type {Set<number>} */
    this.streamWrittenPrev = new Set();
    /** The words of the last draw's stream the closing menu's frames rewrite (the 12 line packets at the block's start, the cursor's packets), and the draw before it @type {Set<number>} */
    this.streamClosing = new Set();
    /** @type {Set<number>} */
    this.streamClosingPrev = new Set();
    /** @type {Set<number>} the enemy list's cell xy words the last draw wrote (the highlighted row's y is rewritten by the closing frames, its x is not) */
    this.streamAttrXy = new Set();
    /** @type {Map<number, number>} */
    this.low16Before = new Map();
    /** @type {Map<number, number>} */
    this.streamHeldPartial = new Map();
    /** The rebuild moved the packet blocks (the new blocks lie over the old ones' words) */
    this.packetMoved = false;
    /** The draw index of the previous round (the round that allocated the menu now being replaced) @type {number | undefined} */
    this.prevIdx0 = undefined;
    /** @type {Set<number>} */
    this.streamAttrXyPrev = new Set();
    /** The words known to their low 24 bits before the last menu rebuild (address -> the word) @type {Map<number, number>} */
    this.partialBefore = new Map();
    /** The packet streams' words known to their low 24 bits before the last menu rebuild (address -> the word) @type {Map<number, number>} */
    this.streamPartialBefore = new Map();
    /** The old windows 3-7 words the last freeze forgot, with their value (restored where the new menu does not lie over them) @type {Map<number, number>} */
    this.quietOld = new Map();
    /** The frames of every round's menu time (the castle Neclord recordings wait at the Fight menu: 1, which the ASK 142 hp 7500 package shares) */
    this.menuDelayEveryRound = options.menuDelay ?? 0;
    /** The draw buffer index at the first spawn of Luc's kill cast, once he killed Crystal Core (see `applyKillPad`) @type {number | undefined} */
    this.killPadIdx = undefined;

    // --- The arena and the Fight menu ---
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
    /** The names the menu shows (read at the round's start) @type {{ party: string[], enemies: string[] } | undefined} */
    /** The slots of the battle's enemies the Fight menu lists, in order (the menu lists the living ones only: a name's position is not its slot once an enemy has left) @type {number[] | undefined} */
    this.enemySlots = undefined;
    this.menuNames = undefined;
    /** The packet words the closing menu draws (address -> value, undefined: the word is not known), from the round's start @type {Map<number, number | undefined>} */
    this.streamOverlay = new Map();
    /** The Fight menu's blocks and their known words at the round's start (the rebuild draws the same menu again) @type {Map<number, { size: number, words: Map<number, number> }>} */
    this.menuSnapshot = new Map();
    /** @type {Map<number, number>} the old menu's words as the closing animation leaves them, known (freezeOldMenu) */
    this.frozenWords = new Map();
    /** @type {Set<number>} the old menu's words the closing animation changed, not known */
    this.frozenUnknown = new Set();

    // --- The round ---
    /** How many party actions of each type this round had their events applied (a spell, an item): the round's taint skips them outside Crystal Core's recorded rounds @type {Record<string, number>} */
    this.eventedActions = {};
    /** The types of the party actions whose events were applied in any round of the fight @type {Set<string>} */
    this.eventedEver = new Set();
    /** Whether the enemy moves being flushed are written for the prompt (the round's end) and not for a cast */
    this.flushAtRoundEnd = true;
    /** The rounds started so far (the first round of a fight differs for some monsters' moves) */
    this.roundCount = 0;
    /** A party member is out of the fight (the last round's end said so): the menu's state words then differ */
    this.anyDead = false;
    /** A party member fell in the last round (its words in the menu object differ in that round only, MenuModel.drawMenu) */
    this.diedThisRound = false;
    /** @type {{ attack?: number, special: boolean, casts: number, castList: string[], round?: number, trail: [number, number][], unite?: boolean }} */
    this.roundMoves = { special: false, casts: 0, castList: [], trail: [], unmodelled: false };
    /** The round's camera roll % 3 (the first rand() of the round), given by the battle; undefined until it is */
    this.camera = undefined;
    /** Crystal Core's failed target scan passes this round (each one frame later), counted by the battle */
    this.scanPasses = 0;
    /** Whether an enemy's move was dispatched this round (its popup is what the closing menu's cursor and popup arrays hold) */
    this.enemyActed = false;
    /** @type {Set<string>} the `KEY.Move` names the enemies used this round (PACKET_SCRATCH) */
    this.roundEnemyMoves = new Set();
    /** the enemy moves of the round before @type {Set<string>} */
    this.prevRoundMoves = new Set();
    /** the Lightning chain of the round, for the pad words under the menu's stamps: its blocks, its loader's base, the array the keyframe copy lands in, the words the memory held @type {{ ptrs: (number | null)[], base: number | null, dest: number, prior: any } | undefined} */
    this.chainInfo = undefined;
    /** The allocator's write sequence number at the round's start: its writes after it are this round's */
    this.roundSeq0 = 0;

    // --- The monsters' moves and the Specials ---
    /** The fight's formation as SparkFormations.js has it (the spark's target positions and sprite slot), undefined when unknown @type {(typeof SPARK_FORMATIONS)[string] | undefined} */
    this.sparkFormation = undefined;
    /** The formation's key, the enemies' keys by position (`-` for an empty one), undefined when unknown @type {string | undefined} */
    this.formationKey = undefined;
    /** The rounds so far in which monsters acted and none of them cast a Special (the first of them is longer in some groups, GROUP rounds' `/first` offsets) */
    /** The last enemy move's blocks, [pointer, words] @type {[number, number][]} */
    this.lastMoveBlocks = [];
    /** The last derived Special's known words and its loader buffer's address @type {{ known: Map<number, number>, loader: number } | undefined} */
    this.specialWords = undefined;
    /** @type {Set<number> | undefined} */
    this.specialUnknown = undefined;
    /** The Special's object words its rolls gave, and whether a draw of another action came between them @type {Map<number, number> | undefined} */
    this.specialRollWords = undefined;
    this.rollsInterleaved = false;
    /** a Special's blocks were not where the recorded image has them (a party Attack before it moved them): the later Specials' recorded images do not apply @type {boolean} */
    this.specialShifted = false;
    /** The enemy moves this heap has applied (a move's image is only valid the first time unless it is marked `repeatable`) */
    this.movesSeen = new Set();
    /** The monsters whose first Special of the fight has been played (their tables for it are `SpecialStart`, when they have them: Ain Gide's first has six more allocations) @type {Set<string>} */
    this.specialsPlayed = new Set();
    /** Moves that ran before this heap's dump was taken, 'ENEMY/Move' (a Battle started from a later dump sets them: like `repeat` for `enemyMove`) @type {Set<string>} */
    this.assumedMoves = new Set();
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
    /** Words a Soul Eater cast has written in its struct: a recorded image over one is another run's history, so the word stays unknown after it @type {Set<number>} */
    this.slotWords = new Set();
    /** The round's enemy moves waiting to be applied together, in tick order @type {{ events: number[], groups: [number, number][], start: number, seq0?: number, name?: string, enemyKey?: string, late?: number, prior?: PriorWords, words?: [number, [number, number, number?, number?][]][] | ((ptrs: (number | null)[], prior?: PriorWords) => [number, [number, number, number?, number?][]][]), after?: { rel: number, apply: (ptrs: (number | null)[]) => void }, setWords?: { rel: number, words: (ptrs: (number | null)[], prior?: PriorWords, atRoundEnd?: boolean) => [number, [number, number, number?][]][] }[], icons?: { member: number | undefined, index: number, taken?: boolean }[], owner?: (number | null)[], times?: number[], uniteIcons?: { at: number[], landed: { member: number, tick: number }[] }, uniteCut?: number, deathAt?: number, keepAtAlloc?: { limit: number, table?: boolean, skip?: number[] } }[]} */
    this.pendingMoves = [];
    /** The events a move leaves for after the menu rebuild, with the pointers of its allocations @type {{ slice: number[], ptrs: (number | null)[] }[]} */
    this.lateEvents = [];
    /** The Unite whose events are pending (its icons' ticks come while the round plays) @type {(typeof this.pendingMoves)[number] | undefined} */
    this.uniteMove = undefined;
    /** The words a move table made known this round (ASK 45) @type {Set<number>} */
    this.moveTableWords = new Set();
    /** The words BATS_LATER gave (a later round's moves that allocate over them make them unknown again) @type {Set<number>} */
    this.batsLaterWords = new Set();
    /** The words a hit spark's pad rule gave (ASK 207), which the scene mask's frames do not rewrite even over the old menu's blocks @type {Set<number>} */
    this.padKept = new Set();
    /** The party members whose next status icon is not built (set by test/helpers/oracleStart.js only: the harness clears a caster's Silence without freeing its icon, and the recording makes no second one; the next status roll takes the set and clears it, used or not) @type {Set<number>} */
    this.suppressedIcons = new Set();
    /** the chain's words whose top byte a build's write of the low 24 bits leaves (the hand-given words of the first Lightning) */
    this.trustedTopWords = new Set();
    /** The move table words whose top byte is the arena's (the low 24 bits are known), with the allocator's write sequence number when they were applied @type {Map<number, [number, number]>} */
    this.moveTablePartial = new Map();
    /** The words of Neclord's move tables (the ones the menu rebuild restores over its blocks) @type {Set<number>} */
    this.restoreTableWords = new Set();
    /** The tick Viktor's special started this round (its camera is what a plain miss's last draw sees once the special's load is done), undefined before it */
    this.viktorStart = undefined;
    /** The allocations of Viktor's special this round (its ring10's link records head ordering-table buckets the plain miss draws into) @type {(number | null)[] | undefined} */
    this.viktorPtrs = undefined;

    // --- The party's actions, what they may have changed, and the status icons ---
    /** The words a party action's blocks covered this round: a move's recorded image, applied at the round's end, must not claim them @type {Set<number>} */
    this.actionDirty = new Set();
    /** The words a cast allocated over since the round's last enemy move: the move's image, applied again at the round's end, must not claim them @type {Set<number>} */
    this.castDirty = new Set();
    /** the members whose Attack ran on the effect-script engine in this round @type {Set<number>} */
    this.engineAttacks = new Set();
    /** the party Attacks that wait for the round's enemy move (they run amid its events) @type {PartyAction[]} */
    this.pendingAttacks = [];
    /** @type {number[] | undefined} */
    this.roster = undefined;
    /** The party's size, from the round's end (`order`): the closing menu's state word @type {number | undefined} */
    this.partySize = undefined;
    /** party Attacks run on the effect-script engine (off: the recorded footprint). Off until the engine's words are verified against recorded party hits. */
    this.useEngine = true;
    /** A party Attack happened in this battle: the recorded Special images (the Luc recipe's rolls) are not this battle's @type {boolean} */
    this.partyAttacked = false;
    /** A party Attack's own hit effect (not modelled) has allocated over the arena: the words a later effect leaves unwritten are not the dump's any more @type {boolean} */
    this.partyAttackHistory = false;
    /** Spells whose stale words something the model has no events for changed (a party action, a kill, a death): their words are unknown @type {Set<SpellName>} */
    this.tainted = new Set();
    /** Spells an earlier cast changed, until the next Special @type {Set<SpellName>} */
    this.pairTainted = new Set();
    /** The party members (0-based) that hold the status the monsters' status rolls give (its icon is built and stays) @type {Set<number>} */
    this.statusHeld = new Set();
    /** The status icons' blocks that are allocated (a monster's status roll built them, 52 / 40 / 40 each, party members only) until a cure frees them: the member (undefined: not known) and the three pointers @type {{ member: number | undefined, ptrs: (number | null)[] }[]} */
    this.statusIcons = [];
    /** The party members whose Attack hit a monster this round and was given its heap events (the hit spark): the round's taint skips them @type {Set<number>} */
    this.hitMembers = new Set();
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

  /** Whether the party is a fast one (acts before the monsters: the L party's 'L-fire', the N party's 'N-fast'); Crystal Core's recorded images are the L party's and test `party` itself */
  get fastParty() {
    return this.party === 'L-fire' || this.party === 'N-fast';
  }

  clone() {
    /** @type {any} */
    const copy = Object.create(VfxHeap.prototype);
    /** @type {any} */
    const mine = this;
    for (const field of CLONE_FIELDS.value) copy[field] = mine[field];
    for (const field of CLONE_FIELDS.set) copy[field] = new Set(mine[field]);
    for (const field of CLONE_FIELDS.map) copy[field] = new Map(mine[field]);
    for (const field of CLONE_FIELDS.array) copy[field] = [...mine[field]];
    for (const field of CLONE_FIELDS.object) copy[field] = { ...mine[field] };
    copy.pendingAttacks = this.pendingAttacks.map((a) => ({ ...a }));
    copy.statusIcons = this.statusIcons.map((i) => ({ member: i.member, ptrs: [...i.ptrs] }));
    // (the move being scheduled when the clone is taken mid-round: the state before it, its pointers and the schedule the party Attacks interleave with)
    copy._preEnemyState = this._preEnemyState && cloneState(this._preEnemyState);
    copy._enemyPtrs = this._enemyPtrs && [...this._enemyPtrs];
    copy.state = cloneState(this.state);
    return copy;
  }

  /**
   * The round starts and the game frees the Fight menu (the 44 blocks, in the order they were freed in the dump).
   * @param {RNG} [rng] - the battle's RNG as the round starts (the Special's rolls count from it)
   */
  roundStart(rng) {
    this.eventedActions = {};
    this.roundRngCount = rng?.count;
    // the menu as it stands: the rebuild at the round's end allocates the same blocks and draws the same menu into them
    this.menuSnapshot = new Map();
    this.packetMoved = false;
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
    this.padKept = new Set();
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
    this.prevRoundMoves = this.roundEnemyMoves;
    this.chainInfo = undefined;
    this.roundEnemyMoves = new Set();
    this.roundSeq0 = this.state.allocSeq ?? 0;
    this.menuNames = this.readMenuNames();
    // (the round starts at menu frame 43: the closing menu has run through frame 42, ASK 42; the recorded preconfirm dump is frame 19, `closedMenu`)
    this.closeMenuStream(
      this.menuFrames !== undefined && this.menuFrames >= 19 ? 42 : this.menuFrames,
    );
    // (and in the heap itself: the blocks hold them when the round is over, whether the rebuilt menu lies there or not)
    this.applyStreamOverlay();
    if (this.route !== ROUND_COMMANDS.FREE_WILL) this.forgetRouteWords();
    // (the Free Will navigation, ASK 187, 188: every oracle was recorded on this route, but only the Neclord fights read the old menu's rewritten words after it; ungated, the other packages' next-prompt menu gaps move by a few words in both directions and no cast changes: 190 of 7559 either way)
    else if (this.party !== 'none' && this.formationKey?.startsWith('NECLORD'))
      this.menuModel.navigationWrites();
    for (const p of this.menuBlocks) this.state.heap.free(p);
    this.scanPasses = 0;
    this.rollsInterleaved = false;
    this.flushAttacks();
    this.engineAttacks.clear();
    this.actionDirty.clear();
    this._preEnemyState = undefined;
    this._enemyScheduleInfo = undefined;
    this._enemyPtrs = undefined;
    /** What the round has done so far: Crystal Core's Attack (its failed passes), its Special, the party's casts, the Attack's round @type {{ recorded?: boolean, unmodelled?: boolean, bulk?: boolean, tickOffset?: number, offsetAssumed?: boolean, parity?: number, offsetFromSpecial?: boolean, unite?: boolean, attack?: number, special: boolean, casts: number, castList: string[], round?: number, trail: [number, number][] }} */
    this.roundMoves = { special: false, casts: 0, castList: [], trail: [], unmodelled: false };
    // the draw buffer index at this round's confirm: the index at the prompt, moved by the menu time
    this.prevIdx0 = this.idx0;
    this.idx0 = this.index === undefined ? undefined : (this.index + this.menuDelay) % 2;
    this.menuDelay = this.menuDelayEveryRound;
  }

  /**
   * A party action's recorded events were applied (a spell, an item).
   * @param {'Rune' | 'Item' | 'Unite'} type
   */
  noteEvented(type) {
    this.eventedActions[type] = (this.eventedActions[type] ?? 0) + 1;
    this.eventedEver.add(type);
  }

  /**
   * What the round did that the heap has no events for changes the stale words some spells read later: a party action (per action, from
   * the 104 recorded jobs), the kill of Crystal Core by something but Luc's Flaming Arrow, a party member dying. Those spells' words are
   * unknown from now on (their value is kept: the best guess).
   * @param {{ partyAttacked: boolean, bossDied: boolean, actions: PartyAction[], order?: string[], died: number[] }} round
   */
  taintRound({ partyAttacked, bossDied, actions, order, died }) {
    const { casts, castList, attack, special } = this.roundMoves;
    // (a party member's death allocates and frees nothing: the icon's free of a member who had one, ASK 124 (Tengaar, killed by the Banshee's Special), is the only event, and ASK 125's Cleo, killed by a Kobold's
    // Attack with no icon, leaves the next two prompts' arenas exact. What a dead member changes is the later moves: Crystal Core's are recorded images made for the whole party, so after a death in a round
    // that used one, every spell is flagged (the recorded deaths' casts have known words wrong otherwise); the derived moves of the other monsters follow the living members)
    if (died.length > 0 && this.roundMoves.recorded)
      for (const spell of SPELL_NAMES) this.tainted.add(spell);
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
      // (an action whose recorded events were applied has put its blocks over the words it overwrites: nothing to flag for it, when the round's other events are placed in time. Crystal Core's rounds
      // are the exception: its moves' events are applied whole at their start, and the footprint table, measured in them, says which spells the action changes)
      const left = { ...this.eventedActions };
      for (const action of actions.filter(
        (a) =>
          !(
            (a.type === 'Attack' &&
              (this.engineAttacks.has(a.member) || this.hitMembers.has(a.member))) ||
            (!this.roundMoves.recorded && (left[a.type] ?? 0) > 0 && left[a.type]--)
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
    this.sceneCameraWords();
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
   * @param {{ partyAttacked?: boolean, bossDied?: boolean, actions?: PartyAction[], order?: string[], dead?: boolean[], died?: number[], speeds?: number[], enemies?: number, hp?: number[], maxHp?: number[], enemyAlive?: boolean[], ticks?: number, unbalancedEnded?: number[] }} [round] - what else happened in the round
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
    unbalancedEnded = [],
  } = {}) {
    this.castFrame = undefined;
    if (order !== undefined) this.partySize = order.length;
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
    this.anyDead = dead.some(Boolean) || died.length > 0;
    this.diedThisRound = died.length > 0;
    this.advanceDrawIndex({ partyAttacked, bossDied, actions, order, dead, died, speeds, ticks });
    // the round-end pass cleared the Unbalanced status of these members: each icon's blocks are freed one frame later, after the menu's rebuild (40, 40, 52, in slot order: ASK 121)
    for (const member of [...unbalancedEnded].sort((a, b) => a - b)) {
      const held = this.statusIcons.findIndex((i) => i.member === member);
      if (held < 0) {
        for (const spell of SPELL_NAMES) this.tainted.add(spell);
        continue;
      }
      const [icon] = this.statusIcons.splice(held, 1);
      this.lateEvents.push({ slice: [-2, -3, -1], ptrs: icon.ptrs });
    }
    this.resizeEnemyWindow(enemies);
    // (the words the rebuild's allocation is about to make unknown: the object's stale words are the earlier owner's)
    const roundRanges = [...this.state.heap.allocRanges];
    // (the old menu's words the closing animation changed: not what the prompt had; a Special with a recorded image has them in the image)
    // (before the rebuild: the closing menu's stream then writes its own words over it)
    this.forgetSceneAnimation();
    this.sceneCameraWords();
    if (!this.pendingMenuImage) this.freezeOldMenu(roundRanges);
    const knownBefore = new Map(this.state.known);
    const unknownBefore = new Set(this.state.unknown);
    // (the words known to their low 24 bits only, which a carried word must stay)
    // (only the old object's: the words the carry-over reads; a copy of every partial word of a long battle's state was 4 GB over the cast coverage's thousands of clones)
    this.partialBefore = new Map();
    /** @type {Map<number, number>} the old object's words known to their low 16 bits */
    this.low16Before = new Map();
    this.streamPartialBefore = new Map();
    for (const stream of [this.menuBlocks[42], this.menuBlocks[43]])
      if (stream !== undefined)
        for (let a = stream; a < stream + 6000; a += 4)
          if (this.state.partial.has(a)) this.streamPartialBefore.set(a, this.state.heap.u32(a));
    const oldObject = this.menuBlocks[41];
    if (oldObject !== undefined)
      for (let a = oldObject; a < oldObject + 12776; a += 4)
        if (this.state.partial.has(a)) {
          if (this.state.low16.has(a)) this.low16Before.set(a, this.state.heap.u32(a) & 0xffff);
          else this.partialBefore.set(a, this.state.heap.u32(a));
        }
    const ptrs = applyEvents(this.state, this.menuRebuild);
    this.restoreMoveTableWords(ptrs, knownBefore);
    // the move's frees that come after the rebuild's allocations in the game's frame
    for (const { slice, ptrs: owner } of this.lateEvents.splice(0))
      applyEvents(this.state, slice, {}, owner);
    this.state.afterLoader = undefined;
    const headers = this.restoreOldMenuWords(ptrs, roundRanges);
    // the menu object's words the build writes (the gradients' primitives and headers, the table of ones, the window pointers): known in every rebuild without a recorded image
    if (!this.pendingMenuImage) {
      this.applyMenuObject(ptrs, knownBefore, unknownBefore, roundRanges);
      this.menuModel.applyPrimStale(ptrs, knownBefore, unknownBefore, roundRanges);
    }
    if (this.menuSizeChanged || this.menuMoved(ptrs)) this.relayoutMenuBlocks(ptrs, knownBefore);
    if (!this.pendingMenuImage) this.applyBuildWords(ptrs, roundRanges, enemyAlive);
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
    this.menuModel.restoreQuietOld(ptrs, knownBefore, roundRanges);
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
        moveRanges: roundRanges,
      });
    // words that follow the fight, not the menu: what a Special's draws overwrite in the packet buffers
    if (!this.pendingMenuImage) this.forgetPacketScratch();
    return ptrs;
  }

  /**
   * The words the Fight menu build writes in the blocks it just allocated, for the enemies still alive (the build is computed from the first prompt's party and the living enemy list: MenuBuild.js, byte-exact on the
   * recorded menus): known, where the block is a rebuilt one that no move's block lies under and no menu handler changes afterwards. A rebuild with the enemy list shrunk has no old block of the same size to take its
   * words from, so these were unknown.
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   * @param {[number, number][]} roundRanges - the blocks the round allocated
   * @param {boolean[] | undefined} enemyAlive - per enemy, alive at the round's end
   */
  applyBuildWords(ptrs, roundRanges, enemyAlive) {
    if (!this.menuParams || !enemyAlive || ptrs.length !== 44 || this.anyDead) return;
    const enemyList = enemyAlive.flatMap((alive, i) => (alive ? [7 + i] : []));
    if (enemyList.length === 0) return;
    const params = { ...this.menuParams, enemyList, enemies: enemyList.length };
    const sizes = menuBlockSizes(params);
    if (!ptrs.every((p, i) => p !== null && (this.state.heap.u32(p - 4) - 1) * 8 === sizes[i]))
      return;
    const writes = menuBuildWrites(/** @type {number[]} */ (ptrs), params);
    ptrs.forEach((p, index) => {
      if (p === null || index === 0 || MENU_VARIABLE.has(index)) return;
      const end = p + (this.state.heap.u32(p - 4) - 1) * 8;
      for (let a = p; a < end; a += 4) {
        if (this.state.known.has(a) || MENU_RUNTIME_BY_BLOCK[index]?.has((a - p) / 4)) continue;
        let value = 0;
        let whole = true;
        for (let i = 0; i < 4; i++) {
          const byte = writes.get(a + i);
          if (!byte || byte[0] !== 0xff) whole = false;
          else value |= byte[1] << (8 * i);
        }
        if (!whole || this.underMoveBlock(a, roundRanges)) continue;
        this.state.heap.over.set(a, value >>> 0);
        this.state.known.set(a, value >>> 0);
        this.state.unknown.delete(a);
        this.state.partial.delete(a);
      }
    });
  }

  /**
   * The round's draw buffer index at the next prompt: this one's plus the round's ticks (a recorded function of the round's shape, or the battle's ticks), unknown for a shape not recorded.
   * @typedef {{ partyAttacked: boolean, bossDied: boolean, actions: PartyAction[], order?: string[], dead: boolean[], died: number[], speeds?: number[], ticks?: number }} DrawRound
   * @param {DrawRound} round
   */
  advanceDrawIndex(round) {
    if (this.index === undefined) return;
    const { partyAttacked, bossDied, ticks } = round;
    const { casts } = this.roundMoves;
    let toggles = this.roundShapeToggles(round);
    // (a round shape the table does not cover: the draw index toggles once per tick and a lag frame repeats it, ASK 35; the battle's ticks are the frames without the lag)
    // (the monsters' round frames are the battle's ticks plus the monster's offset: RoundOffsets.js; unknown for a monster without one)
    // (the table of roundShapeToggles is Crystal Core's round shapes: with the battle's ticks given the fight is another's)
    if (ticks !== undefined) {
      // (a round in which no monster acted, all of them gone: the party's turns alone are the battle's ticks plus 23, the 7 recorded rounds of the Rabbit Bird, the Holly Fairy and the Holly Boys)
      const offset =
        this.roundMoves.tickOffset ??
        (this.roundEnemyMoves.size === 0 ? PARTY_ONLY_ROUND_OFFSET : undefined);
      toggles = offset === undefined || Number.isNaN(offset) ? undefined : (ticks + offset) % 2;
    }
    // (a Special that moves first in a round where another monster acts after it leaves the round with that offset, not its own: a single enemyMove() call cannot know in advance the round will turn out this way, so this is
    // resolved here, once the round's moves are all known)
    const afterFirst = specialFirstRoundOffset(this.roundEnemyMoves);
    if (ticks !== undefined && afterFirst !== undefined) toggles = (ticks + afterFirst) % 2;
    this.index = toggles === undefined ? undefined : ((this.idx0 ?? this.index) + toggles) % 2;
    // (the round's parity came from an assumed offset: the index is a best guess from here on)
    if (
      toggles !== undefined &&
      ticks !== undefined &&
      afterFirst === undefined &&
      this.roundMoves.offsetAssumed
    )
      this.indexAssumed = true;
    // Luc's Flaming Arrow killed Crystal Core this round: its first spawn's draw buffer index is the next prompt's
    if (casts === 1 && bossDied && !partyAttacked && this.roundMoves.castList[0] === 'FlamingArrow')
      this.killPadIdx = this.index;
  }

  /**
   * How many ticks (mod 2) a round of Crystal Core's recorded shapes (an Attack round, a Special round, a kill) moves the draw buffer index by, from the tables the oracles gave; undefined for a shape not recorded.
   * @param {DrawRound} round
   * @returns {number | undefined}
   */
  roundShapeToggles({ partyAttacked, bossDied, actions, order, dead, died, speeds }) {
    const fast = this.party === 'L-fire';
    // (the round lengths are a function of McDohl's and Luc's speeds and of the fillers faster than Luc; the images are the party's)
    const cls = speeds === undefined ? (fast ? 'fast' : 'slow') : speedClass(speeds);
    const fillers = speeds === undefined ? (fast ? 1 : 4) : fastFillers(speeds);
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
    else if (attack === undefined && !special && casts === 1 && bossDied && !partyAttacked && fast)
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
    return toggles;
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
      // (a word the menu build had known to its low 24 bits only is no move's whole word)
      if (partialWord === undefined && this.partialBefore.has(a)) continue;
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
   * Whether the heap knows nothing of a word that lies under a block the round's move allocated: the move's block holds what the move wrote there, so only a move table's word is known, and not
   * under the monster's file loader (a 16384-byte block) in a round with a Unite: the table's words were taken from rounds without one, with the rebuilt menu object at the loader's one alignment,
   * so the words there are the object's own and its pointers at that base. Under the loader the other alignments of the Unites (the Wyvern's and the Rock Busters') leave the unwritten words of the object
   * the loaded file's bytes, constant per monster and not derivable (ASK 134).
   * @param {number} a - the word's address
   * @param {[number, number][]} roundRanges - the blocks the round allocated
   */
  underMoveBlock(a, roundRanges) {
    const under = roundRanges.filter(([lo, hi]) => a >= lo && a < hi);
    if (under.length === 0) return false;
    if (!this.moveTableWords.has(a)) return true;
    return this.roundMoves.unite === true && under.some(([lo, hi]) => hi - lo >= 16384);
  }

  /**
   * The scene window's words that the monsters' action frames leave in the animation's phase at the prompt (SceneMasks.js, from the ASK 145 traces of the fight): not known after a round in which a monster acted.
   * A fight without a trace has no mask: its scene words are the stale ones, as before.
   */
  forgetSceneAnimation() {
    // (the castle Neclord's party is 'none': its recordings are the castle's, the mask is the ASK 142 package's)
    if (!this.enemyActed || this.formationKey === undefined || this.party === 'none') return;
    // (the Bats' words of an earlier round, which a block of this round's move lies over: that move's own words are not in the Bats' table)
    const ranges = this.state.heap.allocRanges;
    for (const a of this.batsLaterWords)
      if (!this.moveTableWords.has(a) && ranges.some(([lo, hi]) => a >= lo && a < hi)) {
        this.state.known.delete(a);
        this.state.unknown.add(a);
        this.batsLaterWords.delete(a);
      }
    const mask = sceneMask(groupKey(this.formationKey));
    if (!mask) return;
    const keys = [...new Set([...this.roundEnemyMoves].map((m) => m.split('.')[0]))];
    const sparkless =
      keys.length === 1 &&
      SPARK_SCENE_SPAN[keys[0]] &&
      [...this.roundEnemyMoves].every((m) => !/\.AttackHit/.test(m))
        ? SPARK_SCENE_SPAN[keys[0]]
        : undefined;
    const rabbit = /^(RABBIT_BIRD|SLOT_MAN)/.test(this.formationKey ?? '');
    const neclord = this.formationKey === 'NECLORD_L' || this.formationKey === 'NECLORD';
    const oldMenu = [...this.menuSnapshot];
    const inOldMenu = (/** @type {number} */ a) =>
      oldMenu.some(([p, { size }]) => a >= p && a < p + size);
    for (let i = 0; i < mask.length * 8; i++)
      if (mask[i >> 3] & (1 << (i & 7))) {
        const a = 0x80190000 + 4 * i;
        // (a round without the hit spark leaves its blocks' words as they were: the mask holds them for the rounds that spawn it)
        if (sparkless && a >= sparkless[0] && a < sparkless[1]) continue;
        // (the Rabbit Bird's and Slot Man's moves leave their words where they are once they end: only the words of this round's own blocks are rewritten by its frames)
        if (rabbit && !ranges.some(([lo, hi]) => a >= lo && a < hi)) continue;
        // (Neclord's tables are exact for the words they give, the scene animation's own words are not in them: ASK 162, 164)
        // (the other monsters' tables too, where the word is not in a block of the old menu: the closing menu's own animation words are the scene's, the move's hit spark over a freed menu keeps its words: ASK 189, the Demon Hound and Kerberos)
        if (
          this.moveTableWords.has(a) &&
          (this.state.known.has(a) || this.state.partial.has(a)) &&
          (neclord || rabbit || this.padKept.has(a) || !inOldMenu(a))
        )
          continue;
        // (the allocator's own headers of the blocks the move allocated and freed this round: exact in the model, the scene's words are not at them, ASK 167)
        if (
          (this.state.allocWrites?.get(a) ?? 0) > this.roundSeq0 &&
          (neclord || rabbit || !inOldMenu(a))
        )
          continue;
        this.state.known.delete(a);
        this.state.partial.delete(a);
        this.state.unknown.add(a);
      }
  }

  /**
   * The castle's fight with the L party has eight persistent scene objects at the top of the arena, whose rotation words the per-frame draw copies from the camera (ASK 181: FUN_800e0248 copies the battle struct's +0x1276/+0x1278/+0x127a into each object's +0x20/+0x22/+0x24).
   * The word at 0x80190de8, object 6's +0x20, is the camera class's rotation x of the round's last frame: 0xfd0e, 0xfd00, 0xfce9 for the classes 0, 1, 2.
   */
  sceneCameraWords() {
    if (this.formationKey !== 'NECLORD' || this.party === 'none') return;
    const rotation = [0xfd0e, 0xfd00, 0xfce9][this.camera ?? -1];
    if (rotation === undefined) return;
    const a = 0x80190de8;
    this.state.heap.over.set(a, rotation);
    this.state.known.set(a, rotation);
    this.state.unknown.delete(a);
    this.state.partial.delete(a);
    this.state.low16?.delete(a);
    this.state.topKnown?.delete(a);
  }

  /**
   * Words that follow the fight, not the menu: the words a Special's draws overwrite in the packet buffers are not known. (The words with the top bits 0x7e3f there are digit glyphs' clut and uv, not stack
   * pointers: ASK 103, no stack pointer in the Hawk Man, Elite Soldier and Rabbit Bird oracles; a rule that forgot them was dropped.)
   */
  forgetPacketScratch() {
    const forget = (/** @type {number} */ a) => {
      this.state.known.delete(a);
      this.state.partial.delete(a);
      this.state.unknown.add(a);
    };
    // (what a Special draws into the packet buffers: the words the oracles show it overwrites, scripts/learnPacketScratch.js)
    const plain = [...this.roundEnemyMoves].filter((m) => !/\.AttackHit(x2)?$/.test(m)).sort();
    // (a move's own words, and the words of the combination when the round had several: Attack missed and a Special, each also drew its own)
    // (`KEY.*`: every round the enemy moved in, hits too: Holly Boy 1's hit blocks and sprite packets)
    const wildcards = [...new Set([...this.roundEnemyMoves].map((m) => `${m.split('.')[0]}.*`))];
    for (const move of [
      ...(plain.length > 1 ? [...plain, plain.join('+')] : plain),
      ...wildcards,
    ]) {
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

  /** @param {number} a @param {(number | null)[]} ptrs */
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
   * @param {{ repeat?: boolean, phase?: 'fast' | 'slow', hit?: Hit, target?: number, round?: number, tick?: number, order?: string[], before?: number, dead?: boolean, rng?: RNG, landed?: boolean, statusRolls?: number[], statusGained?: number, statusMembers?: number[], bulkRolls?: number[], slot?: number, dispatchTick?: number, targetPosition?: number, characters?: number[], poisoned?: boolean[], reels?: number[], particles?: number[] }} [options] - `rng`: the battle's RNG as the move starts (the Special's rolls follow it); `landed`: the Attack hit (a monster whose events differ); `statusRolls`: the six status rolls (0-99, party order) of a move that builds status icons, or `statusGained`: how many members gained the status (the battle's own), or `statusMembers`: which (party indices; their icons are kept for a cure to free); `slot`: the monster's place in its party (0-based); `targetPosition`: the formation position (1-6) of the member a move's swarm flies to; `dispatchTick`: the battle's tick the move was dispatched on (the first allocation's frame comes from it, `ENEMY_START_OFFSET`, when no `tick` is given); `repeat`: the move has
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
    const { tick, landed, dispatchTick } = options;
    this.enemyActed = true;
    {
      const name = `${enemyKey}.${moveName === 'Attack' && landed ? 'AttackHit' : moveName}`;
      // (a second use of the same move in the round is its own name: two Specials draw and free differently from one)
      this.roundEnemyMoves.add(this.roundEnemyMoves.has(name) ? `${name}x2` : name);
    }
    // (a monster's first Special of the fight can have tables of its own, `SpecialStart`: the recorded first Specials of Ain Gide's six runs allocate six 8-byte blocks more than the later ones)
    const first = moveName === 'Special' && !this.specialsPlayed.has(enemyKey);
    if (moveName === 'Special') this.specialsPlayed.add(enemyKey);
    const table = first && ENEMY_MOVE_EVENTS[enemyKey]?.SpecialStart ? 'SpecialStart' : moveName;
    // (a monster without recorded events: its basic Attack's hit effect is the generic one, its other moves are not modelled)
    const events =
      (landed && moveName === 'Attack' ? ENEMY_MOVE_EVENTS[enemyKey]?.AttackHit : undefined) ??
      ENEMY_MOVE_EVENTS[enemyKey]?.[table] ??
      (moveName === 'Attack' && !ENEMY_MOVE_EVENTS[enemyKey] ? ENEMY_ATTACK_HIT : undefined);
    // (Crystal Core's moves come with recorded images of their own: the stream of the next prompt is theirs then)
    if (ENEMY_MOVE_ANCHORS[enemyKey]) this.roundMoves.recorded = true;
    // (a party member's counter blow on the monster is part of the round of the attack it answers: no offset of its own)
    else if (moveName !== 'Countered') {
      // (the round's offset in frames, by the monster's move: two moves of different parity leave the index unknown, unless the group has an offset of its own; RoundOffsets.js)
      const { offset, assumed, decides } = moveRoundOffset({
        enemyKey,
        moveName,
        fastParty: this.fastParty,
        firstRound: this.roundCount === 1,
        formationKey: this.formationKey,
      });
      const was = this.roundMoves.tickOffset;
      // (a monster's Special with an offset of its own decides the round's: the Kobold Mage's group, ASK 140, measured 22 in all 20 rounds with its Special and 23 in the 16 with only Attacks, the Kobolds' own
      // Attacks in the Special's round included)
      if (decides) {
        this.roundMoves.tickOffset = offset;
        this.roundMoves.offsetFromSpecial = true;
        this.roundMoves.offsetAssumed = false;
      } else if (!this.roundMoves.offsetFromSpecial) {
        // (a basic Attack with no recorded offset: the common value, assumed)
        if (assumed) this.roundMoves.offsetAssumed = true;
        this.roundMoves.tickOffset =
          offset === undefined || (was !== undefined && (was - offset) % 2 !== 0)
            ? Number.NaN
            : (was ?? offset);
      }
    }
    if (!events) {
      // (a miss of a monster whose recorded misses allocate nothing leaves the round modelled)
      if (!(moveName === 'Attack' && !landed && ENEMY_MISS_ALLOCATES_NOTHING.has(enemyKey)))
        // (a move nobody modelled drew scene primitives all the same)
        this.roundMoves.unmodelled = true;
      return false;
    }
    // a monster whose moves are plain events with ticks (no image, no engine): the moves of a round are applied together in tick order, since two
    // monsters' moves overlap in time (one's spark is built while another's blocks are freed)
    const tickTable = ENEMY_MOVE_EVENT_TICKS[enemyKey];
    const startTick =
      dispatchTick === undefined
        ? // (a move the battle tells the heap at its cast tick: its first allocation comes `<move>Cast` ticks later, the Double Strikes' hit spark, ASK 211 / 215)
          tick === undefined
          ? tick
          : tick + (ENEMY_START_OFFSET[enemyKey]?.[`${moveName}Cast`] ?? 0)
        : dispatchTick +
          // (a start offset by party and round: the move's name, + Fast, + First, as the tick tables')
          (ENEMY_START_OFFSET[enemyKey]?.[
            `${table}${this.fastParty ? 'Fast' : ''}${this.roundCount === 1 ? 'First' : ''}`
          ] ??
            // (a miss's own offset, by party: the Red Soldier Ant's missed Attack, ASK 211)
            (!landed && moveName === 'Attack'
              ? ENEMY_START_OFFSET[enemyKey]?.[`AttackMiss${this.fastParty ? 'Fast' : ''}`]
              : undefined) ??
            ENEMY_START_OFFSET[enemyKey]?.[table] ??
            ENEMY_START_OFFSET[enemyKey]?.[moveName] ??
            0);
    const deferTicks =
      tickTable && !ENEMY_MOVE_ANCHORS[enemyKey] && startTick !== undefined
        ? ((landed && moveName === 'Attack' ? tickTable.AttackHit : undefined) ??
          // (a move whose timing depends on the party and the first round: the move's name, + Fast, + First)
          tickTable[
            `${table}${this.fastParty ? 'Fast' : ''}${this.roundCount === 1 ? 'First' : ''}`
          ] ??
          tickTable[table] ??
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
      return this.queueTimedEnemyMove(
        enemyKey,
        moveName,
        events,
        deferTicks,
        startTick,
        options,
        table,
      );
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
   * @param {number | undefined} startTick @param {Parameters<VfxHeap['enemyMove']>[2]} options @param {string} [table] - the tables' move name, when it is not the move's (`SpecialStart`)
   * @returns {boolean}
   */
  queueTimedEnemyMove(
    enemyKey,
    moveName,
    events,
    deferTicks,
    startTick,
    options = {},
    table = moveName,
  ) {
    const { landed, statusRolls, statusGained, statusMembers, bulkRolls, slot, targetPosition } =
      options;
    if (enemyKey === 'NECLORD' && moveName === 'ViktorSpecial') this.viktorStart = startTick;
    this.roundMoves.unmodelled = true;
    // (a move with a big block (a loader, rings) lands over the old menu's blocks: their words are not the old menu's)
    if (events.some((e) => e >= 1000)) this.roundMoves.bulk = true;
    let moveEvents = events;
    let groups = deferTicks;
    /** @type {{ member: number | undefined, index: number }[] | undefined} */
    let icons;
    // the status icons the move builds for the members that gain the status (before the frees of the same frame)
    const status = ENEMY_STATUS_ICON[enemyKey];
    if (
      status &&
      status.move === moveName &&
      (statusRolls || statusGained !== undefined || statusMembers)
    ) {
      /** @type {number[]} */
      const rollMembers = [];
      const wanted = statusMembers?.filter((m) => !this.suppressedIcons.has(m));
      this.suppressedIcons.clear();
      const gained =
        wanted?.length ??
        statusGained ??
        /** @type {number[]} */ (statusRolls).filter((roll, i) => {
          if (roll >= status.chance || this.statusHeld.has(i)) return false;
          this.statusHeld.add(i);
          rollMembers.push(i);
          return true;
        }).length;
      const members = wanted ?? (statusRolls ? rollMembers : []);
      // (the icon goes before the first group at or after its tick: Neclord's Bats has none at the icon's own)
      const at = deferTicks.findIndex(([rel]) => rel >= status.at);
      if (gained > 0 && at >= 0) {
        const offset = deferTicks.slice(0, at).reduce((n, [, count]) => n + count, 0);
        const iconEvents = Array.from({ length: gained }, () => status.icon).flat();
        // (the icons' allocations come in the middle of the list: the frees after them that name a later allocation count them)
        const allocsBefore = events.slice(0, offset).filter((e) => e > 0).length;
        moveEvents = [
          ...events.slice(0, offset),
          ...iconEvents,
          ...events
            .slice(offset)
            .map((e) => (e < 0 && -e > allocsBefore ? e - iconEvents.length : e)),
        ];
        groups = [
          ...deferTicks.slice(0, at),
          [status.at, iconEvents.length],
          ...deferTicks.slice(at),
        ];
        icons = Array.from({ length: gained }, (_, k) => ({
          member: members[k],
          index: allocsBefore + k * status.icon.length,
        }));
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
      icons,
      after,
      late,
      enemyKey,
      name: moveName,
      prior: new Map(),
      // (a move whose written words its table gives completely: the words of its blocks the table does not give keep what the memory held, from the allocation on)
      keepAtAlloc:
        enemyKey === 'SLOT_MAN'
          ? { limit: -1 }
          : enemyKey === 'NECLORD' && this.party !== 'none' && moveName === 'ViktorSpecial'
            ? { limit: 64 }
            : // (Grave Master's landed Attack: the projectile trail's sprites never write their padding words, so a block keeps what the memory held, and the second wave reads the first's; the hit spark's blocks between the waves are not derived: ASK 192)
              enemyKey === 'GRAVE_MASTER' &&
                moveName === 'Attack' &&
                landed &&
                this.party !== 'none' &&
                options.characters?.length === 6 &&
                options.target !== undefined &&
                options.target >= 1 &&
                options.target <= 6 &&
                this.camera !== undefined &&
                this.camera >= 0 &&
                this.camera <= 2
              ? {
                  limit: 200,
                  table: true,
                  skip: (() => {
                    const sizes = moveEvents.filter((e) => e > 0);
                    const at = effectTriples(sizes)[0] ?? -1;
                    // (the blocks of the two sets the spark lies over, in both waves: their padding is not derived)
                    return at < 0
                      ? []
                      : [at, at + 1, at + 2, ...Array.from({ length: 6 }, (_, i) => at + 3 + i)];
                  })(),
                }
              : undefined,
      // (the generated tables of a missed Attack are `AttackMiss`; a hand-written `Attack` table serves both)
      words: this.withSwarm(
        enemyKey,
        moveName,
        moveEvents,
        startTick,
        groups,
        options.target,
        options.reels,
        options.particles,
        this.withLightning(
          enemyKey,
          moveName,
          options,
          startTick,
          this.withArmorShadow(
            enemyKey,
            moveEvents,
            this.withMosquito(
              enemyKey,
              moveName,
              landed,
              moveEvents,
              startTick,
              groups,
              this.withHitSpark(
                enemyKey,
                moveName,
                landed,
                moveEvents,
                options,
                startTick,
                groups,
                this.withTrail(
                  enemyKey,
                  moveName,
                  landed,
                  moveEvents,
                  options,
                  startTick,
                  groups,
                  this.wrapperWords(enemyKey, moveName, bulkRolls, startTick, targetPosition) ??
                    // (the castle's Neclord, whose party is 'none': the generated tables are the ASK 142 oracle's, recorded with the L party's heap, and do not hold in the castle's)
                    (enemyKey === 'NECLORD' && this.party === 'none'
                      ? undefined
                      : moveName === 'Attack' && !landed
                        ? (ENEMY_MOVE_WORDS[enemyKey]?.AttackMiss ??
                          ENEMY_MOVE_WORDS[enemyKey]?.Attack)
                        : // (words that only hold in a group of their own: `<move>@<group key>`)
                          ((this.formationKey === undefined
                            ? undefined
                            : ENEMY_MOVE_WORDS[enemyKey]?.[
                                `${moveName}@${groupKey(this.formationKey)}`
                              ]) ??
                          ENEMY_MOVE_WORDS[enemyKey]?.[table] ??
                          ENEMY_MOVE_WORDS[enemyKey]?.[moveName])),
                ),
              ),
            ),
          ),
          moveEvents,
        ),
      ),
      setWords: this.wispSetWords(
        enemyKey,
        moveName,
        landed,
        moveEvents,
        startTick,
        groups,
        options,
      ),
    });
    return true;
  }

  /**
   * The Rabbit Bird's Attack: the three wisps at its home after the hit spark (TrailEffect.js `homeSets`), each set's words known from its own free on.
   * @param {string} enemyKey @param {string} moveName @param {boolean | undefined} landed @param {number[]} events @param {number | undefined} startTick @param {[number, number][] | undefined} groups @param {Parameters<VfxHeap['enemyMove']>[2]} options
   * @returns {{ rel: number, words: (ptrs: (number | null)[], prior?: PriorWords, atRoundEnd?: boolean) => [number, [number, number, number?][]][] }[] | undefined}
   */
  wispSetWords(enemyKey, moveName, landed, events, startTick, groups, options) {
    const camera = this.camera;
    if (
      enemyKey !== 'RABBIT_BIRD' ||
      moveName !== 'Attack' ||
      this.party === 'none' ||
      camera === undefined ||
      camera < 0 ||
      camera > 2 ||
      this.idx0 === undefined ||
      startTick === undefined
    )
      return undefined;
    const sizes = events.filter((e) => e > 0);
    const first = landed ? 3 : 0;
    for (let k = 0; k < 3; k++)
      if (
        sizes[first + 3 * k] !== 52 ||
        sizes[first + 3 * k + 1] !== 40 ||
        sizes[first + 3 * k + 2] !== 40
      )
        return undefined;
    const homes = (this.sparkFormation?.homes ?? []).filter(
      (/** @type {number[] | null} */ h) => h !== null,
    );
    if (homes.length !== 1) return undefined;
    // (the monster's world position: -118, 0, 0 in the recordings, ASK 156; the formation table's -128 is the sprite's)
    const home = [-118, 0, 0];
    const spawns = landed ? [95, 120, 145] : [0, 25, 50];
    const idx0 = this.idx0;
    // (the hit's spark: its words at its free, 21 ticks in, are what the wisps' pads find under them)
    const spark = landed
      ? this.withHitSpark(
          enemyKey,
          moveName,
          landed,
          events,
          options,
          startTick,
          groups,
          undefined,
          true,
        )
      : undefined;
    /** @type {any[]} */
    const sparkSet =
      typeof spark === 'function'
        ? [
            {
              rel: 21,
              words: (/** @type {any} */ ptrs, /** @type {any} */ prior) => spark(ptrs, prior),
            },
          ]
        : [];
    return [
      ...sparkSet,
      ...spawns.map((spawn, set) => ({
        rel: spawn + 20,
        words: (
          /** @type {(number | null)[]} */ ptrs,
          /** @type {any} */ prior,
          /** @type {boolean | undefined} */ atRoundEnd,
        ) => {
          // (a set's words need only the earlier sets': its own free comes before the later sets are built)
          const blocks = Array.from({ length: set + 1 }, (_, k) => ({
            header: /** @type {number} */ (ptrs[first + 3 * k]),
            arrays: /** @type {[number, number]} */ ([
              /** @type {number} */ (ptrs[first + 3 * k + 1]),
              /** @type {number} */ (ptrs[first + 3 * k + 2]),
            ]),
          }));
          if (blocks.some((b) => b.header == null || b.arrays[0] == null || b.arrays[1] == null))
            return [];
          const half = (/** @type {number} */ address) => {
            const base = address - (address % 4);
            const word = prior?.get(base);
            return word === undefined
              ? undefined
              : (word >>> (address % 4 === 2 ? 16 : 0)) & 0xffff;
          };
          const sets = homeSets({
            camera,
            home,
            blocks,
            half,
            // (the hit's tick 0 is the spark, F120, the miss's the first wisp's, F215: the frames of the two differ by an odd number)
            builds: spawns
              .slice(0, set + 1)
              .map((rel) => (idx0 + startTick + rel + (landed ? 1 : 0)) % 2),
            // (the round end's camera return, 7 ticks in at the third set's last draw, when the round ends with the monster's move: a round with a party cast of its own recorded the camera still at its class)
            returnTicks: [0, 0, atRoundEnd ? 7 : 0],
          });
          const take = takeWords;
          const one = sets[set];
          return [
            [first + 3 * set, take(one.header)],
            [first + 3 * set + 1, take(one.arrays[0])],
            [first + 3 * set + 2, take(one.arrays[1])],
          ];
        },
      })),
    ];
  }

  /**
   * The Mosquito's hit sparks (ASK 141, 205: anim 2, two 31 x 31 prims on the shared sheet): the words Thor reads in the sparks' arrays and objects once the last key is drawn. The uv3 words' high halves are the pad the build
   * copied from the array of the spawn frame's draw buffer (the words the memory held at the allocation), the object's rotation word keeps its pad, the second array's pointer and the first array's constant words are the build's.
   * @param {string} enemyKey @param {string} moveName @param {boolean | undefined} landed @param {number[]} events @param {number | undefined} startTick @param {[number, number][] | undefined} groups @param {any} words
   * @returns {any}
   */
  withMosquito(enemyKey, moveName, landed, events, startTick, groups, words) {
    // (the Flying Squirrel's hit spark, ASK 207: the pad of the first prim's uv3 word is the high half of the word the draw buffer's array of the spawn frame held at the allocation, the low half the animation's)
    if (
      enemyKey === 'FLYING_SQUIRREL' &&
      moveName === 'Attack' &&
      landed &&
      this.idx0 !== undefined
    ) {
      const sizes = events.filter((e) => e > 0);
      const sets = effectTriples(sizes);
      const idx0 = this.idx0;
      return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
        const others = typeof words === 'function' ? words(ptrs, prior) : (words ?? []);
        /** @type {[number, [number, number, number?][]][]} */
        const table = [];
        for (const at of sets) {
          const [a0, a1] = [ptrs[at + 1], ptrs[at + 2]];
          if (a0 == null || a1 == null) continue;
          const source =
            ((idx0 + this.spawnTick(events, groups, startTick, at)) & 1) === 0 ? a0 : a1;
          const was = prior?.get(source + 0x24);
          if (was === undefined) continue;
          for (const k of [at + 1, at + 2]) {
            table.push([k, [[0x24, (((was >>> 16) << 16) | 0xdf7f) >>> 0]]]);
            const block = ptrs[k];
            if (block != null) this.padKept.add(block + 0x24);
          }
        }
        return [...others, ...table];
      };
    }
    if (enemyKey !== 'MOSQUITO' || moveName !== 'Attack' || !landed || this.idx0 === undefined)
      return words;
    const sizes = events.filter((e) => e > 0);
    const sets = effectTriples(sizes);
    if (sets.length === 0) return words;
    const idx0 = this.idx0;
    // (the round's last spark is not derived: it lies over the allocator's headers; the first's arrays end on other keys, so only its +0x24 words are, ASK 211)
    const nth = this.pendingMoves.filter((m) => m.enemyKey === 'MOSQUITO').length;
    const used = sets.filter((_, i) => !(nth === 2 && i === sets.length - 1));
    return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
      const others = typeof words === 'function' ? words(ptrs, prior) : (words ?? []);
      /** @type {[number, [number, number, number?][]][]} */
      const table = [];
      /** a word whose high half is a pad: the word `from` held, the low half the build's */
      const padded = (
        /** @type {number} */ offset,
        /** @type {number} */ low,
        /** @type {number | null} */ from,
      ) => {
        const was = from == null ? undefined : prior?.get(from);
        return /** @type {[number, number, number?]} */ (
          was === undefined
            ? [offset, low, WORD_FLAG.LOW16]
            : [offset, (((was >>> 16) << 16) | low) >>> 0]
        );
      };
      for (const at of used) {
        const [object, a0, a1] = [ptrs[at], ptrs[at + 1], ptrs[at + 2]];
        if (object == null || a0 == null || a1 == null) continue;
        const source = ((idx0 + this.spawnTick(events, groups, startTick, at)) & 1) === 0 ? a0 : a1;
        // (the round's first spark: only the words the cast reads, +0x24 of its arrays, ASK 211: its other words end on other keys)
        const firstSpark = nth === 0 && at === sets[0];
        if (!firstSpark) {
          table.push([at, [padded(0x1c, 0, object + 0x1c), [0x2c, a1]]]);
          table.push([
            at + 1,
            [
              [4, 0x2c808080],
              [0x14, 0x0097c01f],
            ],
          ]);
        }
        for (const k of [at + 1, at + 2])
          table.push([
            k,
            firstSpark
              ? [padded(0x24, 0xdf1f, source + 0x24)]
              : [padded(0x24, 0xdf1f, source + 0x24), padded(0x4c, 0xff3f, source + 0x4c)],
          ]);
      }
      return [...others, ...table];
    };
  }

  /**
   * The tick of the group that allocates the n-th allocation of a move.
   * @param {number[]} events @param {[number, number][] | undefined} groups @param {number | undefined} startTick @param {number} index
   * @returns {number}
   */
  spawnTick(events, groups, startTick, index) {
    let seen = 0;
    for (const [rel, count] of groups ?? []) {
      const before = seen;
      seen += count;
      const allocs = events.slice(before, seen).filter((e) => e > 0).length;
      const allocsBefore = events.slice(0, before).filter((e) => e > 0).length;
      if (allocsBefore <= index && index < allocsBefore + allocs) return (startTick ?? 0) + rel;
    }
    return startTick ?? 0;
  }

  /**
   * Grave Master's Attack: the ten objects of the projectile trail (TrailEffect.js), on top of the move's other words.
   * @param {string} enemyKey @param {string} moveName @param {boolean | undefined} landed @param {number[]} events
   * @param {Parameters<VfxHeap['enemyMove']>[2]} options @param {any} words
   * @returns {any}
   */
  withTrail(enemyKey, moveName, landed, events, options, startTick, groups, words) {
    const { target } = options;
    const camera = this.camera;
    if (
      enemyKey !== 'GRAVE_MASTER' ||
      moveName !== 'Attack' ||
      !landed ||
      this.party === 'none' ||
      target === undefined ||
      target < 1 ||
      target > 6 ||
      camera === undefined ||
      camera < 0 ||
      camera > 2
    )
      return words;
    const sizes = events.filter((e) => e > 0);
    // (the second wave: the ten sets after the hit spark's triple; the first wave's words are under it)
    const spark = effectTriples(sizes)[0] ?? -1;
    const first = spark + 3;
    if (spark < 0) return words;
    for (let k = 0; k < TRAIL_OBJECTS; k++)
      if (
        sizes[first + 3 * k] !== 52 ||
        sizes[first + 3 * k + 1] !== 40 ||
        sizes[first + 3 * k + 2] !== 40
      )
        return words;
    // (the draw buffer of the first wave's first spawn: the round's first draw index plus the tick of the group that allocates its first header, one more than the hit spark's count: the recordings' fit)
    const firstParity = ((this.idx0 ?? 0) + this.spawnTick(events, groups, startTick, 0) + 1) & 1;
    const homes = (this.sparkFormation?.homes ?? []).filter(
      (/** @type {number[] | null} */ h) => h !== null,
    );
    const enemyHome = homes.length === 1 ? /** @type {number[]} */ (homes[0]) : undefined;
    return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
      const others = typeof words === 'function' ? words(ptrs, prior) : (words ?? []);
      const blocks = Array.from({ length: TRAIL_OBJECTS }, (_, k) => ({
        header: /** @type {number} */ (ptrs[first + 3 * k]),
        arrays: /** @type {[number, number]} */ ([
          /** @type {number} */ (ptrs[first + 3 * k + 1]),
          /** @type {number} */ (ptrs[first + 3 * k + 2]),
        ]),
      }));
      if (blocks.some((b) => b.header == null || b.arrays[0] == null || b.arrays[1] == null))
        return others;
      const half = (/** @type {number} */ address) => {
        const base = address - (address % 4);
        const word = prior?.get(base);
        return word === undefined ? undefined : (word >>> (address % 4 === 2 ? 16 : 0)) & 0xffff;
      };
      const sets = trailSets({
        camera,
        slot: target,
        blocks,
        half,
        firstParity,
        ...(enemyHome
          ? { enemyHome, resource: (/** @type {number} */ slot) => this.partyPackets(slot) }
          : {}),
      });
      /** @type {[number, [number, number, number?][]][]} */
      const out = [];
      const take = takeWords;
      sets.forEach((set, k) => {
        out.push(
          [first + 3 * k, take(set.header)],
          [first + 3 * k + 1, take(set.arrays[0])],
          [first + 3 * k + 2, take(set.arrays[1])],
        );
      });
      return [...others, ...out];
    };
  }

  /**
   * Neclord's Lightning (the hp 10000 and 7500 recordings): the words that vary with the member and the arena (WrapperEffect.js `lightningWords`), on top of the move's recorded constants.
   * @param {string} enemyKey @param {string} moveName @param {Parameters<VfxHeap['enemyMove']>[2]} options @param {number | undefined} startTick @param {any} words - the move's other words
   * @returns {any}
   */
  withLightning(enemyKey, moveName, options, startTick, words, events = []) {
    if (
      (enemyKey === 'NECLORD_L' || (enemyKey === 'NECLORD' && this.party !== 'none')) &&
      moveName === 'Wind' &&
      (this.roundCount > 1 || enemyKey === 'NECLORD')
    )
      return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
        const table = typeof words === 'function' ? words(ptrs, prior) : (words ?? []);
        // (the Wind's blocks keep the words the move does not write, as the Bats' do: the words the heap knew before the allocation that no table word covers)
        const sizes = events.filter((e) => e > 0);
        const covered = new Set();
        for (const [index, given] of table) for (const g of given) covered.add(index * 4096 + g[0]);
        /** @type {[number, [number, number][]][]} */
        const keep = [];
        ptrs.forEach((ptr, index) => {
          if (ptr == null || !prior) return;
          /** @type {[number, number][]} */
          const given = [];
          for (let off = 0; off < ((sizes[index] + 7) >> 3) * 8; off += 4) {
            const was = prior.get(ptr + off);
            if (was !== undefined && !covered.has(index * 4096 + off)) given.push([off, was]);
          }
          if (given.length) keep.push([index, given]);
        });
        return [...table, ...keep];
      };
    if (
      (enemyKey === 'NECLORD_L' || (enemyKey === 'NECLORD' && this.party !== 'none')) &&
      moveName === 'Bats' &&
      this.roundCount > 1
    )
      return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
        // (the block layout of the 85-block Bats the words were recorded in: a round's Bats with another count is another layout)
        const recorded = ptrs.length === 85 && enemyKey === 'NECLORD_L';
        if (recorded)
          for (const [index, given] of BATS_LATER)
            if (ptrs[index] != null)
              for (const [offset] of given)
                this.batsLaterWords.add(/** @type {number} */ (ptrs[index]) + offset);
        const table = [
          ...(typeof words === 'function' ? words(ptrs, prior) : (words ?? [])),
          ...(recorded ? BATS_LATER : []),
        ];
        {
          // (a word of a block the move does not write keeps what the memory held: the words the heap knew before the Bats' allocation and no table word covers)
          const sizes = events.filter((e) => e > 0);
          const covered = new Set();
          for (const [index, given] of table)
            for (const g of given) covered.add(index * 4096 + g[0]);
          /** @type {[number, [number, number][]][]} */
          const keep = [];
          ptrs.forEach((ptr, index) => {
            // (the castle's Bats: only its control block's unwritten words are known to keep, the other blocks' written words are not in the table)
            if (ptr == null || !prior || (enemyKey === 'NECLORD' && index !== 1)) return;
            /** @type {[number, number][]} */
            const given = [];
            for (let off = 0; off < ((sizes[index] + 7) >> 3) * 8; off += 4) {
              const was = prior.get(ptr + off);
              if (was !== undefined && !covered.has(index * 4096 + off)) given.push([off, was]);
            }
            if (given.length) keep.push([index, given]);
          });
          return [...table, ...keep];
        }
      };
    // (the L party's fights of both Neclords: the castle's with the L party has the chain 0x540 lower, ASK 180)
    const later = enemyKey === 'NECLORD_L' || (enemyKey === 'NECLORD' && this.party !== 'none');
    if ((enemyKey !== 'NECLORD' && enemyKey !== 'NECLORD_L') || moveName !== 'Lightning')
      return words;
    // (the tick of the move's group that builds the 24 groups: the first group of 98 events, the castle's and the other fights' moves start at different ticks of the same effect)
    const buildRel = ENEMY_MOVE_EVENT_TICKS[enemyKey]?.Lightning?.find(
      ([, count]) => count === 98,
    )?.[0];
    const lightning = lightningWords({
      cameraClass: this.camera,
      characters: options.characters,
      partyPackets: (slot) => this.partyPackets(slot),
      // (the group build's draw index: the move's start tick and the round's first index, calibrated on the 9e and 3c recordings)
      build:
        this.idx0 === undefined || startTick === undefined || buildRel === undefined
          ? undefined
          : (this.idx0 + startTick + buildRel) % 2,
    });
    const corner =
      // (class 0 is confirmed in a fight's first round only: the fast party's third round showed the sprite elsewhere, ASK 163, unexplained)
      enemyKey === 'NECLORD_L' && (this.camera !== 0 || this.roundCount <= 1)
        ? LIGHTNING_SPRITE_CORNER[this.camera ?? -1]
        : undefined;
    return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
      // (ASK 182, 183: the keyframe copy lands in the array of index (the round's first draw index + the move's start tick) & 1, array 0 being A0; the loader's buffer under the chain keeps its residue in the bytes nobody writes)
      this.chainInfo = {
        ptrs: [...ptrs],
        base: ptrs[2] ?? null,
        dest: ((this.idx0 ?? 0) + (startTick ?? 0)) & 1,
        prior,
      };
      return this.lightningTable(enemyKey, ptrs, prior, words, lightning, corner, options, later);
    };
  }

  /**
   * The top byte of a prim word of the Lightning chain's A0/A1 arrays under the menu's stamp (ASK 182, 183): the keyframe load writes whole the words w3 and w5 (the tpage's high byte is 0 in w5) and the u/v halves of w7 and w9 (their high halves, the pad, survive:
   * the loader's residue at the word's own address, in the array the copy lands in the partner array's pad, A1 at X <- A0 at X + 0x30; the earlier owner's where the loader's buffer does not reach).
   * @param {number} addr
   * @returns {number | undefined}
   */
  chainPadTop(addr) {
    const info = this.chainInfo;
    if (!info) return undefined;
    const { ptrs, base, dest, prior } = info;
    const image = loaderImage();
    const dv = new DataView(image.buffer, image.byteOffset, image.byteLength);
    /** @param {number} a */
    const residue = (a) => {
      if (base !== null && a >= base && a < base + 16384)
        return dv.getUint32(a - base, true) >>> 16;
      const was = prior?.get(a);
      return was === undefined ? undefined : was >>> 16;
    };
    for (let g = 0; g < 24; g++) {
      const size = 40 * [3, 2, 1, 1][g % 4];
      const a0 = ptrs[3 + 4 * g + 2];
      const a1 = ptrs[3 + 4 * g + 3];
      if (a0 == null || a1 == null) continue;
      for (const [kind, own, other] of /** @type {[number, number, number][]} */ ([
        [0, a0, a1],
        [1, a1, a0],
      ])) {
        if (addr < own || addr >= own + size || addr % 4) continue;
        const word = ((addr - own) % 40) / 4;
        if (word === 5) return 0;
        if (word !== 7 && word !== 9) return undefined;
        const pad = dest === kind ? residue(other + (addr - own)) : residue(addr);
        return pad === undefined ? undefined : pad >>> 8;
      }
    }
    return undefined;
  }

  /**
   * The Lightning's words of a move's blocks.
   * @param {string} enemyKey @param {(number | null)[]} ptrs @param {any} prior @param {any} words @param {any} lightning @param {any} corner @param {any} options @param {boolean} later
   * @returns {any}
   */
  lightningTable(enemyKey, ptrs, prior, words, lightning, corner, options, later) {
    return [
      ...(typeof words === 'function' ? words(ptrs, prior) : (words ?? [])),
      ...lightning(ptrs, prior),
      ...(corner && ptrs[LIGHTNING_SPRITE_AT + 2] != null
        ? [LIGHTNING_SPRITE_AT + 1, LIGHTNING_SPRITE_AT + 2].map(
            (index) =>
              /** @type {[number, [number, number][]]} */ ([
                index,
                [
                  [8, xyWord(corner[0], corner[1])],
                  [16, xyWord(corner[0] + 30, corner[1] + 1)],
                  [24, xyWord(corner[0], corner[1] + 30)],
                  [32, xyWord(corner[0] + 30, corner[1] + 31)],
                ],
              ]),
          )
        : []),
      ...(later ? this.relocate(enemyKey, LIGHTNING_FINAL) : []),
      ...(later && this.roundCount > 1
        ? [
            // (the words the slow party has otherwise are left out for it)
            ...this.relocate(enemyKey, LIGHTNING_LATER).map(
              ([index, given]) =>
                /** @type {[number, [number, number][]]} */ ([
                  index,
                  given.filter(
                    ([offset]) =>
                      this.fastParty || !LIGHTNING_SLOW_DIFFERS.has((ptrs[index] ?? 0) + offset),
                  ),
                ]),
            ),
            ...(this.prevRoundMoves.has(this.moveKey('Bats'))
              ? this.relocate(enemyKey, LIGHTNING_AFTER_BATS).map(
                  ([index, given]) =>
                    /** @type {[number, [number, number][]]} */ ([
                      index,
                      given.filter(
                        ([offset]) =>
                          this.fastParty ||
                          !LIGHTNING_SLOW_DIFFERS.has((ptrs[index] ?? 0) + offset),
                      ),
                    ]),
                )
              : []),
            ...this.laterLightningVictims(ptrs, prior, false, options.poisoned),
            ...this.laterLightningObjects(ptrs, prior),
            ...(this.prevRoundMoves.has(this.moveKey('Wind'))
              ? this.relocate(enemyKey, LIGHTNING_AFTER_WIND)
              : []),
            // (the slow party's array word of the Flaming Arrow's read: 0x8018bf60 in every later round)
            ...(this.fastParty
              ? []
              : /** @type {[number, [number, number][]][]} */ ([[65, [[28, 0x8018bf60]]]])),
            // (the slow party's words the Bats left, the Bats' own: its clut words are assigned otherwise than the fast party's)
            ...(!this.fastParty &&
            enemyKey === 'NECLORD_L' &&
            this.prevRoundMoves.has(this.moveKey('Bats'))
              ? this.keepBats(ptrs, prior)
              : []),
            ...this.relocate(enemyKey, LIGHTNING_LATER_FAST),
            ...(enemyKey === 'NECLORD' ? LIGHTNING_CASTLE : []),
          ]
        : []),
      ...(later && this.fastParty && this.roundCount <= 1
        ? this.laterLightningVictims(ptrs, undefined, true, options.poisoned)
        : []),
      ...(later && this.roundCount <= 1
        ? [...LIGHTNING_FIRST, ...(this.fastParty ? LIGHTNING_FIRST_FAST : [])].map(
            ([index, given]) => {
              const ptr = ptrs[index];
              if (ptr != null) for (const [offset] of given) this.trustedTopWords.add(ptr + offset);
              return [index, given];
            },
          )
        : []),
      ...(enemyKey === 'NECLORD_L' && ptrs[47] != null
        ? [
            /** @type {[number, [number, number, number?][]]} */ ([
              47,
              [
                // (the word follows the victim, ASK 165: -19 for the recorded victims of the settled camera, another one's is not known)
                corner || !this.fastParty ? [44, 0xffffffed] : [44, 0, WORD_FLAG.CLEARED],
                // (the top 24 bits are the earlier owner's word, the low byte the keyframe's)
                !this.fastParty
                  ? [72, 0xd100007f]
                  : prior?.get(ptrs[47] + 72) === undefined
                    ? [72, 0, WORD_FLAG.CLEARED]
                    : [72, (((prior.get(ptrs[47] + 72) ?? 0) & 0xffffff00) | 0x7f) >>> 0],
              ],
            ]),
          ]
        : []),
    ];
  }

  /**
   * The Unwinnable's chain constants for the castle's fight with the L party, whose chain lies 0x540 lower (ASK 180, 181): a word that points into the shifted part of the arena moves with it; the Lightning sprite's clut is 0x7d10 and its tpage 0x0099 there.
   * @param {string} enemyKey @param {[number, [number, number, number?][]][]} table
   * @returns {[number, [number, number, number?][]][]}
   */
  relocate(enemyKey, table) {
    if (enemyKey !== 'NECLORD') return table;
    // (the top-byte-only words are the Unwinnable's pad bytes: the castle's differ)
    return table.map(([index, given]) => [
      index,
      given
        .filter(([, , flag]) => flag !== 6)
        .map(([offset, word, flag]) => {
          const low = word & 0xffffff;
          let moved =
            word >>> 24 === 0x80 && low >= 0x18c000 && low < 0x1911f8 ? (word - 0x540) >>> 0 : word;
          if (moved >>> 16 === 0x7c90) moved = ((0x7d10 << 16) | (moved & 0xffff)) >>> 0;
          if (moved >>> 16 === 0x0095) moved = ((0x0099 << 16) | (moved & 0xffff)) >>> 0;
          return /** @type {[number, number, number?]} */ ([offset, moved, flag]);
        }),
    ]);
  }

  /** @param {string} name the move's key in this fight's move sets: 'NECLORD.' + name in the castle's, 'NECLORD_L.' + name in the Unwinnable's */
  moveKey(name) {
    return `${this.formationKey === 'NECLORD' ? 'NECLORD' : 'NECLORD_L'}.${name}`;
  }

  /**
   * The words of the after-Bats table that the slow party's Bats left: what the memory held before the chain.
   * @param {(number | null)[]} ptrs @param {Map<number, number | undefined> | undefined} prior
   * @returns {[number, [number, number][]][]}
   */
  keepBats(ptrs, prior) {
    /** @type {[number, [number, number][]][]} */
    const table = [];
    for (const [index, given] of LIGHTNING_AFTER_BATS) {
      const ptr = ptrs[index];
      if (ptr == null) continue;
      /** @type {[number, number][]} */
      const kept = [];
      for (const [offset] of given) {
        const was = prior?.get(ptr + offset);
        if (was !== undefined) kept.push([offset, was]);
      }
      if (kept.length) table.push([index, kept]);
    }
    return table;
  }

  /**
   * The words of a later Lightning that the earlier owner leaves or a fixed pointer fills (ASK 174): the 52-byte object's final frame pointer and the pointer to its A0 array
   * (the words Hell's accumulator read), and the Bats' or the Wind's word at +72 of the 80-byte array of group 3.
   * @param {(number | null)[]} ptrs @param {Map<number, number | undefined> | undefined} prior
   * @returns {[number, [number, number][]][]}
   */
  laterLightningObjects(ptrs, prior) {
    /** @type {[number, [number, number][]][]} */
    const table = [[36, [[36, 0x800aced4]]]];
    if (ptrs[37] != null) table.push([36, [[40, ptrs[37]]]]);
    // (the control block: the pointer to the chain's group 15 array the controller stores, and the padding word after it: the earlier Wind's first small block's size once a Wind has run, else the F1 menu frees' address; ASK 177)
    if (ptrs[63] != null) table.push([1, [[60, ptrs[63]]]]);
    table.push([
      1,
      [
        [
          132,
          this.movesSeen.has(this.moveKey('Wind'))
            ? 0x18
            : this.formationKey === 'NECLORD'
              ? 0x8018da70
              : 0x8018dfb0,
        ],
      ],
    ]);
    // (the 4-byte padding after the Lightning's 52-byte objects is never written: the loader's decompressed data stays in it when the loader lies at 0x8018d148, else the earlier move's words, ASK 176)
    const loaderHome = ptrs[2] === (this.formationKey === 'NECLORD' ? 0x8018cc08 : 0x8018d148);
    for (const [index, offset, home] of /** @type {[number, number, number][]} */ ([
      [36, 52, 0x06fde100],
      [28, 52, 0x80606060],
      [20, 52, 0x80008000],
      [12, 52, 0x9f101010],
      [32, 52, 0x80008000],
    ])) {
      const ptr = ptrs[index];
      if (ptr == null) continue;
      const word = loaderHome ? home : prior?.get(ptr + offset);
      if (word !== undefined) table.push([index, [[offset, word]]]);
    }
    const array = ptrs[15];
    if (array != null) {
      if (this.prevRoundMoves.has(this.moveKey('Bats'))) {
        const was = prior?.get(array + 72);
        // (the chain writes the low half, 0xff7f; the high half, the sprite's y, is the Bats')
        if (was !== undefined) table.push([15, [[72, ((was & 0xffff0000) | 0xff7f) >>> 0]]]);
      } else if (this.prevRoundMoves.has(this.moveKey('Wind')))
        table.push([15, [[72, 0x00c4027f]]]);
    }
    {
      // (the words the chain leaves to the earlier owner: after a Bats the Bats' own, after a Wind the Wind's)
      /** @param {number} index @param {number} offset @param {number} wind */
      const leftover = (index, offset, wind) => {
        const ptr = ptrs[index];
        if (ptr == null) return;
        if (this.prevRoundMoves.has(this.moveKey('Bats'))) {
          const was = prior?.get(ptr + offset);
          if (was !== undefined) table.push([index, [[offset, was]]]);
        } else if (this.prevRoundMoves.has(this.moveKey('Wind')))
          table.push([index, [[offset, wind]]]);
      };
      leftover(1, 116, 0x40);
      leftover(8, 52, 0x00804000);
      leftover(4, 52, 0x00ea0295);
    }
    return table;
  }

  /**
   * The victims' sprites of a later round's Lightning in the fast fight, from the camera class's screen offset (ASK 173): the first prim's corners of A0 and A1 and the object's packed
   * screen position; and the pad words that keep the earlier owner's high half.
   * @param {(number | null)[]} ptrs @param {Map<number, number | undefined> | undefined} prior @param {boolean} [second] only the first Lightning's second prim @param {boolean[]} [poisoned] by party index
   * @returns {[number, [number, number][]][]}
   */
  laterLightningVictims(ptrs, prior, second = false, poisoned = undefined) {
    /** @type {[number, [number, number][]][]} */
    const table = [];
    // (the victims' places: a poisoned member's sprite is in its wounded pose; a victim whose pose is not known is left out)
    const victims = LIGHTNING_VICTIMS.map(([x, y], v) => {
      if (!poisoned) return undefined;
      if (!poisoned[v]) return /** @type {[number, number]} */ ([x, y]);
      const shift = LIGHTNING_POISON_SHIFT[v];
      return shift ? /** @type {[number, number]} */ ([x + shift[0], y + shift[1]]) : undefined;
    });
    // (victim 0's 80-byte array's second prim's word, a sign-extended int32: its Y - 43, ASK 177)
    if (!second && victims[0]) table.push([15, [[44, (victims[0][1] - 43) >>> 0]]]);
    // (the second prim of victim 1: the fast party's corners are 2 left of its place, the slow party's 1 and 3)
    const [dx4, dx6] = this.fastParty ? [2, 2] : [1, 3];
    if (second) {
      // (the first Lightning's chain has the second prim of victim 1's 2-prim group at the same words, ASK 173)
      if (this.camera !== undefined && this.camera >= 0 && this.camera <= 2) {
        const place = victims[1] ?? LIGHTNING_VICTIMS[1];
        const [X, Y] = [
          place[0] + (this.camera === 0 ? 25 : 0),
          place[1] + (this.camera === 0 ? 7 : 0),
        ];
        table.push([
          LIGHTNING_GROUPS_AT + 4 * 5 + 3,
          [
            [56, xyWord(X - dx4, Y - 19)],
            [64, xyWord(X - dx6, Y + 27)],
          ],
        ]);
      }
      return table;
    }
    if (this.camera !== undefined && this.camera >= 0 && this.camera <= 2) {
      const [ox, oy] = this.camera === 0 ? [25, 7] : [0, 0];
      victims.forEach((place, v) => {
        if (!place) return;
        const [vx, vy] = place;
        const [X, Y] = [vx + ox, vy + oy];
        const [x0, y0] = [X - 8, Y - 31];
        const group = LIGHTNING_GROUPS_AT + 4 * (4 * v + 3);
        const corners = /** @type {[number, number][]} */ ([
          [8, xyWord(x0, y0)],
          [16, xyWord(x0 + 30, y0 + 1)],
          [24, xyWord(x0, y0 + 30)],
          [32, xyWord(x0 + 30, y0 + 31)],
        ]);
        table.push([
          group + 1,
          [[8, (((Y & 0x1fff) << 19) | ((X & 0xffff) << 3) | 0x20004) >>> 0]],
        ]);
        table.push([group + 2, corners], [group + 3, corners]);
        // (victim 1's 2-prim group, the second prim's corners of its A1, ASK 173: the first round's chain has them at the same words; only this group's were read)
        if (v === 1) {
          const second = LIGHTNING_GROUPS_AT + 4 * 5 + 3;
          table.push([
            second,
            [
              [56, xyWord(X - dx4, Y - 19)],
              [64, xyWord(X - dx6, Y + 27)],
            ],
          ]);
        }
      });
    }
    if (!this.fastParty) {
      // (the slow party's pad words: the array loaded at the keyframe change is copied whole into the other, so both take the A0 word's earlier high half; the object's keeps its own, ASK 176)
      /** @param {number} index @param {number} offset @param {number} low @param {number} [fromIndex] */
      const pad = (index, offset, low, fromIndex = index) => {
        const ptr = ptrs[index];
        const from = ptrs[fromIndex];
        const was = ptr == null || from == null ? undefined : prior?.get(from + offset);
        if (ptr != null && was !== undefined)
          table.push([index, [[offset, ((was & 0xffff0000) | low) >>> 0]]]);
      };
      pad(34, 36, 0xbf7f, 33);
      pad(33, 28, 0xbf60);
      pad(33, 36, 0xbf7f);
      pad(17, 36, 0xbf7f);
      pad(16, 28, 0x0001);
    }
    for (const [index, offset, low, distance] of this.fastParty ? LIGHTNING_PAD_LOW : []) {
      const ptr = ptrs[index];
      const was = ptr == null ? undefined : prior?.get(ptr + offset + distance);
      if (was !== undefined) table.push([index, [[offset, ((was & 0xffff0000) | low) >>> 0]]]);
    }
    return table;
  }

  /**
   * Slot Man's outcome F: the twelve groups of the swarm (SlotManEffects.js), on top of the move's other words.
   * @param {string} enemyKey @param {string} moveName @param {number[]} events @param {number | undefined} startTick @param {[number, number][] | undefined} groups @param {number | undefined} target - the member the effect is on @param {number[] | undefined} reels - the symbols the three reels last showed @param {number[] | undefined} particles - the heal effect's rolls @param {any} words - the move's other words (a table or a function of the blocks)
   * @returns {any}
   */
  withSwarm(enemyKey, moveName, events, startTick, groups, target, reels, particles, words) {
    if (
      enemyKey === 'SLOT_MAN' &&
      moveName === 'Slot E' &&
      this.party !== 'none' &&
      target !== undefined &&
      threeFirst(events.filter((e) => e > 0)) !== undefined &&
      this.camera !== undefined
    ) {
      const camera = this.camera;
      // (the array of the final draw: the draw buffer of the move's last tick, fitted on the 3c and daa arenas)
      const last = ((this.idx0 ?? 0) + (startTick ?? 0)) & 1;
      return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => [
        ...(typeof words === 'function' ? words(ptrs, prior) : (words ?? [])),
        ...threeWords({
          ptrs,
          camera,
          last,
          round: prior?.first ?? new Map(),
          partyPackets: (slot) => this.partyPackets(slot),
          target,
          shown: reels,
          fresh: this.roundCount <= 1,
        }),
      ];
    }
    if (
      enemyKey === 'SLOT_MAN' &&
      moveName === 'Slot C' &&
      this.party !== 'none' &&
      target !== undefined &&
      fourFirst(events.filter((e) => e > 0)) !== undefined &&
      this.camera !== undefined
    ) {
      const camera = this.camera;
      // (the array of the last draw: fitted on the 3c, 9e and daa fast arenas)
      const last = ((this.idx0 ?? 0) + (startTick ?? 0) + 1) & 1;
      return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => [
        ...(typeof words === 'function' ? words(ptrs, prior) : (words ?? [])),
        ...fourWords({
          ptrs,
          camera,
          last,
          round: prior?.first ?? new Map(),
          partyPackets: (slot) => this.partyPackets(slot),
          target,
          shown: reels,
          fresh: this.roundCount <= 1,
        }),
      ];
    }
    if (
      enemyKey === 'SLOT_MAN' &&
      moveName === 'Slot A' &&
      this.party !== 'none' &&
      // (the camera ramp and the array parity are verified on the slow party's class 2 only: ASK 204)
      !this.fastParty &&
      this.camera === 2 &&
      particles !== undefined &&
      particlesFirst(events.filter((e) => e > 0)) !== undefined &&
      this.camera !== undefined
    ) {
      const camera = this.camera;
      const idx0 = this.idx0 ?? 0;
      // (the burst's frame is the one after the particles' allocation; a draw goes into the array of its tick's buffer, fitted on the 3c recording)
      const burst = this.spawnTick(events, groups, startTick, 12) + 1;
      return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => [
        ...(typeof words === 'function' ? words(ptrs, prior) : (words ?? [])),
        ...particleWords({
          ptrs,
          camera,
          rolls: particles,
          shown: reels,
          round: prior?.first ?? new Map(),
          fresh: this.roundCount <= 1,
          arrayAt: (t) => (idx0 + burst + t + 1) & 1,
        }),
      ];
    }
    if (enemyKey !== 'SLOT_MAN' || moveName !== 'Slot F' || this.party === 'none') return words;
    const first = swarmFirst(events.filter((e) => e > 0));
    if (first === undefined) return words;
    // (the array the last tick's draw lands in)
    // [fitted on the two recorded arenas, slow start 41 and fast start 46 at idx0 0: the swarm's spawn ticks have the same parity in both]
    const last = ((this.idx0 ?? 0) + (startTick ?? 0) + 1) & 1;
    return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => [
      ...(typeof words === 'function' ? words(ptrs, prior) : (words ?? [])),
      ...swarmWords({
        first,
        ptrs,
        last,
        prior,
        shown: reels,
        partyPackets: (slot) => this.partyPackets(slot),
      }),
    ];
  }

  /**
   * The Ghost Armor's and Devil Armor's spirit sprites (ArmorShadow.js, ASK 191): the first set's xy, depth, scale and last uv words, from the round's camera class and the monster's home.
   * @param {string} enemyKey @param {number[]} events @param {any} words - the move's other words (a table or a function of the blocks)
   * @returns {any}
   */
  withArmorShadow(enemyKey, events, words) {
    const camera = this.camera;
    if (
      (enemyKey !== 'GHOST_ARMOR' && enemyKey !== 'DEVIL_ARMOR') ||
      this.party === 'none' ||
      camera === undefined ||
      camera < 0 ||
      camera > 2
    )
      return words;
    const sizes = events.filter((e) => e > 0);
    const at = sizes.findIndex(
      (n, k) =>
        n === 52 &&
        sizes[k + 1] === 40 &&
        sizes[k + 2] === 40 &&
        sizes[k + 3] === 24 &&
        sizes[k + 4] === 40 &&
        sizes[k + 5] === 40,
    );
    const homes = (this.sparkFormation?.homes ?? []).filter(
      (/** @type {number[] | null} */ h) => h !== null,
    );
    if (at < 0 || homes.length !== 1) return words;
    const homeX = /** @type {number[]} */ (homes[0])[0];
    return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
      const others = typeof words === 'function' ? words(ptrs, prior) : (words ?? []);
      const uv0 = /** @type {[number, [number, number][]][]} */ (others)
        .find(([index]) => index === at + 5)?.[1]
        .find(([offset]) => offset === 12)?.[1];
      return [
        ...others,
        ...armorShadowWords({
          camera,
          homeX,
          ptrs,
          at,
          prior,
          // (the camera's return goes on after a cast: the depth word is a step further at the prompt)
          rotationSteps: this.flushAtRoundEnd ? 2 : 1,
          uv0,
          padUv: this.fastParty || this.roundCount <= 1,
        }),
      ];
    };
  }

  /**
   * An enemy's landed Attack builds the hit spark on its target (a 52-byte header and two 80-byte arrays: the sprite-animation object of ASK 150, the same as Crystal Core's hit child): the words it leaves at its free,
   * from the camera class of the round, the target's slot and character (HitEffect.js `hitChild`, which reproduces the four recorded Kerberos hits in every word). The links into the ordering table are not given (they
   * point at another prim of the frame, an enemy sprite of unknown place): those words keep the table's.
   * @param {string} enemyKey @param {string} moveName @param {boolean | undefined} landed @param {number[]} events
   * @param {Parameters<VfxHeap['enemyMove']>[2]} options
   * @param {any} words - the move's other words (a table or a function of the blocks)
   * @returns {any}
   */
  withHitSpark(
    enemyKey,
    moveName,
    landed,
    events,
    options,
    startTick,
    groups,
    words,
    force = false,
  ) {
    const { target, characters } = options;
    const camera = this.camera;
    if (
      moveName !== 'Attack' ||
      !landed ||
      enemyKey === 'CRYSTAL_CORE' ||
      this.party === 'none' ||
      target === undefined ||
      target < 1 ||
      target > 6 ||
      characters?.length !== 6 ||
      camera === undefined ||
      camera < 0 ||
      camera > 2
    )
      return words;
    // the triple's place among the move's allocations
    const sizes = events.filter((e) => e > 0);
    const at = effectTriples(sizes)[0] ?? -1;
    if (at < 0) return words;
    // (the draw buffer of the child's spawn: the round's first draw index plus the tick of the group that allocates the header; `events` counts allocations and frees, a group's count the events it holds)
    const spawn = this.spawnTick(events, groups, startTick, at);
    const bufferAtSpawn = ((this.idx0 ?? 0) + spawn + (force ? 1 : 0)) & 1;
    /** @type {(ptrs: (number | null)[], prior?: PriorWords) => [number, [number, number][]][]} */
    const spark = (ptrs, prior) => {
      const [header, a0, a1] = [ptrs[at], ptrs[at + 1], ptrs[at + 2]];
      if (header == null || a0 == null || a1 == null) return [];
      // (the words at the free are the blocks' last words only if no later allocation of the move lies over them: Grave Master's hit builds seven more sets of blocks in the same place)
      const mine = [header, a0, a1].map(
        (p, k) => /** @type {[number, number]} */ ([p, p + (((sizes[at + k] + 7) >> 3) << 3)]),
      );
      for (let k = at + 3; k < sizes.length && !force; k++) {
        const q = ptrs[k];
        if (q == null) continue;
        const end = q + (((sizes[k] + 7) >> 3) << 3);
        if (mine.some(([lo, hi]) => q < hi && end > lo)) return [];
      }
      const half = (/** @type {number} */ address) => {
        const base = address - (address % 4);
        const word = prior?.get(base);
        return word === undefined ? undefined : (word >>> (address % 4 === 2 ? 16 : 0)) & 0xffff;
      };
      // (the ordering table's links: the last actor drawn before it in its bucket: the party's sprite arrays, then the monster's, all at home; a single monster only, whose home the formation gives)
      const homes = (this.sparkFormation?.homes ?? []).filter(
        (/** @type {number[] | null} */ h) => h !== null,
      );
      const enemyHome = homes.length === 1 ? /** @type {number[]} */ (homes[0]) : undefined;
      const child = hitChild({
        camera,
        slot: target,
        bufferAtSpawn,
        spriteSlot: SPARK_SPRITE_SLOTS[enemyKey],
        header,
        arrays: [a0, a1],
        half,
        characters,
        lunge: false,
        ...(enemyHome
          ? { enemyHome, resource: (/** @type {number} */ slot) => this.partyPackets(slot) }
          : {}),
      });
      /** @param {(string | null)[]} hex @param {number[]} varying @param {number[]} [skip] */
      const take = (hex, varying, skip = []) =>
        /** @type {[number, number][]} */ (
          hex.flatMap((w, k) =>
            w === null || varying.includes(k) || skip.includes(k)
              ? []
              : [[4 * k, parseInt(w, 16) >>> 0]],
          )
        );
      return [
        [at, take(child.header.hex, child.header.varying)],
        [at + 1, take(child.arrays[0].hex, child.arrays[0].varying)],
        [at + 2, take(child.arrays[1].hex, child.arrays[1].varying)],
      ];
    };
    // (the spark's words at its own free, before the later blocks of the move lie over them: the caller applies them then)
    if (force)
      return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) =>
        // (the header's +0x10 word keeps a zero half from a write before the round that is not modelled, as Grave Master's: ASK 193)
        spark(ptrs, prior).map(([index, given]) => [
          index,
          given.map(([offset, word]) =>
            index === at && offset === 16 ? [offset, word & 0xffff] : [offset, word],
          ),
        ]);
    return (/** @type {(number | null)[]} */ ptrs, /** @type {any} */ prior) => {
      const others = typeof words === 'function' ? words(ptrs, prior) : (words ?? []);
      // (only the monsters whose hit art is this animation, entry 0 of the table at 0x800aab64: their recorded header holds its entry and last list; ASK 150 saw it in 44 of 81 monsters)
      const recorded = /** @type {[number, [number, number][]][] | undefined} */ (
        ENEMY_MOVE_WORDS[enemyKey]?.AttackHit
      );
      const header =
        typeof recorded === 'function' ? undefined : recorded?.find((e) => e[0] === at)?.[1];
      const wordAt = (/** @type {number} */ o) => header?.find((w) => w[0] === o)?.[1];
      // (Grave Master's hit spark is the standard Attack hit, but its blocks lie under the trail's sets and the menu rebuild: only the pad halves no later writer touches survive, ASK 193)
      if (enemyKey === 'GRAVE_MASTER') {
        const scale = [0x0b00, 0x1000, 0x1500][camera];
        const [head, a0, a1] = [ptrs[at], ptrs[at + 1], ptrs[at + 2]];
        if (head == null || a0 == null || a1 == null) return others;
        // (the fast party's chain differs and is not traced: its scale words stay unknown)
        const hit = [
          ...(this.fastParty
            ? []
            : [
                [at, [[16, scale]]],
                [
                  at + 1,
                  [
                    [0x1c, ((scale << 16) | 0xdf3f) >>> 0],
                    [0x44, 0x0097df20],
                  ],
                ],
                [at + 2, [[0x2c, 0x2c800000]]],
                // (block 3 is the projectile trail's second triple's object, not the hit's: the hit's triple starts at 30, and an `at + 3` index fails the oracles; set 2's object +0x10 at the cast: the scale in the low half, the top half the stale pad the hit's last draw left, its xy3 y: by the camera class and the target slot, ASK 194)
                ...(target >= 1 && target <= 3
                  ? [
                      [
                        3,
                        [
                          [
                            0x10,
                            (((GRAVE_SPARK_Y[camera][target - 1] & 0xffff) << 16) | scale) >>> 0,
                          ],
                        ],
                      ],
                    ]
                  : []),
              ]),
          // (a word of the hit's first array that no writer reaches before the cast keeps the old menu's: the prior; the second array's xy3 word is the set's object word of the pass, whose top half is not derived)
          ...[[at + 1, a0, 0x14]].flatMap(([index, ptr, offset]) => {
            const was = prior?.first?.get(ptr + offset);
            return was === undefined ? [] : [[index, [[offset, was]]]];
          }),
          // (the hit's second array's allocator size word keeps the pass's uv in its low half; the word is claimed whole, high half 0, because the casts read it and the recordings agree: not derived, and a LOW16 flag makes the Hell casts uncertain)
          [at + 2, [[-4, 0xdf20]]],
        ];
        // (the second set's last array pad: the spawn buffer's other array of wave 1 holds the hit's prim word 0x2c808080 there when the buffer parity is even; the menu's rgb lies over the low 24 bits)
        const pad =
          ((this.idx0 ?? 0) + this.spawnTick(events, groups, startTick, 0) + 1) % 2 === 0
            ? [[5, [[0x24, 0x2c800000]]]]
            : [];
        return [...others, ...hit, ...pad];
      }
      if (wordAt(32) !== 0x800aa9a8 || wordAt(36) !== 0x800aa21c) return others;
      // (the generated table's words of the blocks after the triple, when the move's own table gives none: the Demon Hound's and Kerberos's 8-byte block after the spark)
      const beyond =
        typeof recorded === 'function' || !Array.isArray(recorded)
          ? []
          : recorded.filter(
              ([index]) => index > at + 2 && !others.some(([given]) => given === index),
            );
      return [...others, ...beyond, ...spark(ptrs, prior)];
    };
  }

  /**
   * A move whose heap use is a recorded image or runs on the effect engine (Crystal Core's Attack and Special): its events in order with the party Attacks that wait for it, the image's words, the Special's derived blocks.
   * @param {string} enemyKey @param {string} moveName @param {number[]} events @param {Parameters<VfxHeap['enemyMove']>[2]} options
   * @returns {boolean}
   */
  applyRecordedEnemyMove(enemyKey, moveName, events, options = {}) {
    const { target, round = 1, tick, order, dead, rng, landed } = options;
    // the Special's rolls from the RNG as it starts, when nothing else draws between its rolls (a party action that follows in the round
    // does: partyAction / the casts then say so)
    const rolls = moveName === 'Special' && rng ? specialRolls(rng) : undefined;
    this.specialRollWords = undefined;
    this.castDirty.clear();
    const history = new Map(this.state.known);
    // (the words the heap has no information on yet: the dump's arena words are the real ones everywhere else)
    const unknownBefore =
      moveName === 'Attack' || moveName === 'Special' ? new Set(this.state.unknown) : undefined;
    const { ptrs, anchor } = this.scheduleRecordedMove(enemyKey, moveName, events, {
      tick,
      landed,
    });
    const image = this.chooseMoveImage(enemyKey, moveName, ptrs, options);
    const context = { ptrs, history, unknownBefore, rolls };
    const specialDerived = this.applyMoveImage(moveName, image, context);
    this.applyCrystalCoreWords(enemyKey, moveName, image, specialDerived, {
      ...context,
      tick,
      anchor,
    });
    this.noteMoveRound(moveName, image.hitImage, {
      ...context,
      hit: options.hit,
      target,
      tick,
      order,
      dead,
      round,
    });
    const { mine, repeated, next } = image;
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
   * A recorded move's events applied in order, amid the party Attacks that were waiting for it (frame order); on the effect engine the state before it and the schedule are kept for the casts that come mid-move.
   * @param {string} enemyKey @param {string} moveName @param {number[]} events @param {{ tick?: number, landed?: boolean }} when
   * @returns {{ ptrs: (number | null)[], anchor: { offset: number } | undefined }} the blocks' pointers by allocation number, and the move's anchor in the round
   */
  scheduleRecordedMove(enemyKey, moveName, events, { tick, landed }) {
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
    return { ptrs, anchor };
  }

  /**
   * Which recorded image a move uses on this heap (`mine`) and in what form: the image is what the move wrote the first time, so a move that runs again leaves its blocks unknown unless the image was checked on a repeat (`repeatable`) or has a form for it (`phased`, the repeated Special's in-round image of its phase).
   * @param {string} enemyKey @param {string} moveName @param {(number | null)[]} ptrs
   * @param {Parameters<VfxHeap['enemyMove']>[2]} options
   * @returns {{ mine: import('./EnemyMoveImages.js').MoveImage | undefined, phased: import('./EnemyMoveImages.js').BlockSet | undefined, repeated: boolean, modeled: boolean, specialBulk: number, hitImage: import('./EnemyMoveImages.js').MoveImage | undefined, next: import('./EnemyMoveImages.js').BlockSet | undefined }}
   */
  chooseMoveImage(enemyKey, moveName, ptrs, { repeat = false, phase, before }) {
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
    // the Special's bulk index: the round's index plus the ticks to the bulk allocation (48 + 3 per member polled before Crystal Core;
    // without the index, the recorded party's own: 1 for the slow party, 0 for the fast one)
    const specialBulk =
      this.idx0 !== undefined && before !== undefined
        ? (this.idx0 + before + 1) % 2
        : (phase ?? (this.party === 'L-fire' ? 'fast' : 'slow')) === 'slow'
          ? 1
          : 0;
    return { mine, phased, repeated, modeled, specialBulk, hitImage, next };
  }

  /**
   * A move's image applied to the heap's words: the repeated Special's phase image, the arena as a cast in the move's round sees it (`inRound`), or the next prompt's.
   * @param {string} moveName
   * @param {ReturnType<VfxHeap['chooseMoveImage']>} image
   * @param {{ ptrs: (number | null)[], history: Map<number, number>, unknownBefore?: Set<number>, rolls?: ReturnType<typeof specialRolls> }} context
   * @returns {boolean} whether the Special's own blocks came from the model of its code (`specialDerived`)
   */
  applyMoveImage(moveName, { mine, phased, repeated, modeled, specialBulk }, context) {
    const { ptrs, history, unknownBefore, rolls } = context;
    let specialDerived = false;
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
        this.applySpecialModel(ptrs, history, unknownBefore ?? new Set(), specialBulk, rolls);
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
    return specialDerived;
  }

  /**
   * Crystal Core's own words that no image gives: the launch blocks' never-stored bytes are the arena's, not the recorded run's (ASK 30); an Attack without a recorded image (a repeat, or a party the image was not recorded for) has the launch groups' words from the builder's rules over what the heap held there; the fast party's first Special is its bulk-0 image, and at bulk index 1 the two draw buffers' G4 records swap contents.
   * @param {string} enemyKey @param {string} moveName
   * @param {ReturnType<VfxHeap['chooseMoveImage']>} image @param {boolean} specialDerived
   * @param {{ ptrs: (number | null)[], history: Map<number, number>, unknownBefore?: Set<number>, tick?: number, anchor?: { offset: number } }} context
   */
  applyCrystalCoreWords(enemyKey, moveName, image, specialDerived, context) {
    const { mine, phased, specialBulk } = image;
    const { ptrs, history, unknownBefore, tick, anchor } = context;
    const burst = tick !== undefined && anchor ? tick + anchor.offset : undefined;
    const parity =
      burst !== undefined && this.idx0 !== undefined ? (this.idx0 + burst - 1) % 2 : undefined;
    if (enemyKey === 'CRYSTAL_CORE' && moveName === 'Attack' && mine && !phased)
      applyLaunchPads(this.state, ptrs, {
        parity,
        history,
        unknownBefore: unknownBefore ?? new Set(),
      });
    if (enemyKey === 'CRYSTAL_CORE' && moveName === 'Attack' && !mine && !phased)
      applyLaunchWords(this.state, ptrs, { members: this.roster?.length ?? 6, parity });
    if (
      moveName === 'Special' &&
      !phased &&
      !specialDerived &&
      this.party === 'L-fire' &&
      specialBulk === 1
    )
      this.applyBulkSwap(ptrs);
  }

  /**
   * What a recorded move leaves in the round's bookkeeping: a Special rewrites what the earlier casts left; an Attack's hit effect is made from the battle's camera and scan passes (`hit` when the caller has them), then the scan counter restarts.
   * @param {string} moveName @param {import('./EnemyMoveImages.js').MoveImage | undefined} hitImage
   * @param {{ ptrs: (number | null)[], history: Map<number, number>, unknownBefore?: Set<number>, hit?: Hit, target?: number, tick?: number, order?: string[], dead?: boolean, round: number }} context
   */
  noteMoveRound(moveName, hitImage, context) {
    const { ptrs, history, unknownBefore, target, tick, order, dead, round } = context;
    let { hit } = context;
    if (moveName === 'Special') {
      this.roundMoves.special = true;
      // a Special rewrites what the earlier casts left (the kill scenarios' casts after it are exact)
      this.pairTainted.clear();
    }
    if (moveName !== 'Attack') return;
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
    const { derived, derivedHeaders, halfOf, childOf } = this.deriveHitPackets(blocks, keyed, {
      camera,
      target,
      round,
      order,
      index,
      back,
      dead,
      history,
      unknownBefore,
    });
    this.fillDerivedHitBlocks(keyed, { derivedHeaders, halfOf, childOf, rest });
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
   * The Attack's 24 packets (80 bytes), its 12 launch headers and the child's header, from the game's own code (HitEffect.js, SetupPool.js), written into `keyed`; the stale padding of words 7 and 9 is the
   * arena's word at the block of the buffer that was current at the build (the buffer index of the last draw).
   * @param {import('./EnemyMoveImages.js').BlockImage[]} blocks - the move's image blocks
   * @param {import('./EnemyMoveImages.js').BlockImage[]} keyed - the blocks the key fixes: the packets are added
   * @param {{ camera: number, target: number, round: number, order: NonNullable<Hit['order']>, index: number, back: boolean, dead: boolean, history?: Map<number, number>, unknownBefore?: Set<number> }} context
   */
  deriveHitPackets(
    blocks,
    keyed,
    { camera, target, round, order, index, back, dead, history, unknownBefore },
  ) {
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
    return { derived, derivedHeaders, halfOf, childOf };
  }

  /**
   * The launch resources' headers and the child's header and packet words from the code too (the child's ordering-table links stay the table's: they point at other prims of the frame).
   * @param {import('./EnemyMoveImages.js').BlockImage[]} keyed
   * @param {{ derivedHeaders?: { hex: string, varying: number[] }[], halfOf?: (address: number) => number | undefined, childOf?: (half: (address: number) => number | undefined) => ReturnType<typeof hitChild>, rest?: string }} derived - `rest`: the table's words of the round-1 blocks
   */
  fillDerivedHitBlocks(keyed, { derivedHeaders, halfOf, childOf, rest }) {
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
    this.formationKey = enemies.some((e) => !(e.position >= 1))
      ? undefined
      : slots.map((k) => k ?? '-').join(',');
    this.sparkFormation =
      this.formationKey === undefined ? undefined : SPARK_FORMATIONS[this.formationKey];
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

  /** The round command of the round that is starting (what the Battle was given); ignored when the option fixed it @param {import('../Battle/Actions.js').RoundCommandType} command */
  setRoute(command) {
    if (!this.routeFixed) this.route = command;
  }

  /**
   * A party spell or item cured `n` status icons of a member: each icon's blocks (52 header, two 40 arrays) are freed `free` ticks after the clear, the two arrays first (40, 40, 52), the members'
   * in slot order (ASK 112 Healing Wind and Drops of Kindness, ASK 124 the party-wide cures, Antitoxin and Needle: 1 tick after the clear; Water Dragon 3). Exact when the member's icon is known, only
   * one is cured, and the timing is recorded; otherwise the free's frame or order is inference, and every spell is flagged.
   * @param {number} member @param {number} n
   * @param {{ tick: number, exact?: boolean, free?: number }} when - the battle tick of the clear
   */
  statusCured(member, n, { tick, exact = false, free = 1 }) {
    const held = this.statusIcons.filter((i) => i.member === member);
    if (exact && n === 1 && held.length === 0 && this._freeIconInMove(member, tick + free)) {
      return;
    }
    if (!exact || n !== 1 || held.length === 0) {
      for (const spell of SPELL_NAMES) this.tainted.add(spell);
      // (the icons are gone all the same: their blocks stay allocated in the model, which the flag covers)
      return;
    }
    const icon = held[held.length - 1];
    this.statusIcons.splice(this.statusIcons.indexOf(icon), 1);
    this.pendingMoves.push({
      events: [-2, -3, -1],
      groups: [[0, 3]],
      start: tick + free,
      owner: icon.ptrs,
      prior: new Map(),
    });
  }

  /**
   * A cure (or a death) frees an icon that a move of this round built and the heap has not yet applied (the move is still pending: the status landed earlier in the same round): the free joins that
   * move as a group of its own at its tick, before the move's last group, so the icon is never held.
   * @param {number} member @param {number} at - the battle tick of the free
   * @returns {boolean} whether such an icon was found
   */
  _freeIconInMove(member, at) {
    const at_ = this.pendingMoves.findIndex((m) =>
      m.icons?.some((i) => i.member === member && !i.taken),
    );
    if (at_ < 0) return false;
    const move = this.pendingMoves[at_];
    const icon = /** @type {NonNullable<typeof move.icons>} */ (move.icons).find(
      (i) => i.member === member && !i.taken,
    );
    if (!icon || move.groups.length === 0) return false;
    // (copies: the pending moves' arrays are shared with the clones)
    const groups = move.groups.map((g) => /** @type {[number, number]} */ ([...g]));
    const events = [...move.events];
    const last = groups.length - 1;
    const before = groups.slice(0, last).reduce((sum, [, count]) => sum + count, 0);
    const k = icon.index + 1;
    events.splice(before, 0, -(k + 1), -(k + 2), -k);
    groups.splice(last, 0, [at - move.start, 3]);
    this.pendingMoves[at_] = {
      ...move,
      events,
      groups,
      icons: /** @type {NonNullable<typeof move.icons>} */ (move.icons).map((i) =>
        i === icon ? { ...i, taken: true } : i,
      ),
    };
    return true;
  }

  /** The party's blows on monsters (PartyEffects.js), built once per heap */
  get partyEffects() {
    let effects = PARTY_EFFECTS.get(this);
    if (!effects) PARTY_EFFECTS.set(this, (effects = new PartyEffects(this)));
    return effects;
  }

  /**
   * A character Unite's handler starts (S): its recorded heap events (UniteEvents.js) as one block, since nothing else acts or allocates while a Unite runs. The blocks' words are unknown; the
   * ones the Unite leaves allocated (the Unbalanced status icons of its participants) stay until the status ends, which is not modelled. A Unite that frees every block it allocates (`unitePlain`)
   * counts as an evented action, one per participant: the casts after it have no known word wrong (ASK 120); the others still flag every spell (taintRound).
   * @param {{ uniteKey: string, member: number, tick: number, participants?: number, initiator?: string }} unite - `member`: the initiator's index; `tick`: the battle tick the handler starts on; `participants`: how many members the Unite uses up; `initiator`: its character
   * @returns {boolean} whether the Unite has recorded events
   */
  partyUnite({ uniteKey, member, tick, participants = 1, initiator }) {
    this.roundMoves.unite = true;
    const speed = this.party.includes('slow')
      ? 'slow'
      : this.party.includes('mix')
        ? 'mix'
        : 'fast';
    const list = uniteList(uniteKey, { speed, initiator });
    if (!list) return false;
    const { events, ticks } = list;
    if (unitePlain(uniteKey, events))
      for (let i = 0; i < participants; i++) this.noteEvented('Unite');
    this.flushAttacks();
    const split = uniteSplit(events);
    // (only the Wild Arrows' lists are cut: `CUT_AT_DEATH`)
    const cut = ticks || !CUT_AT_DEATH.has(uniteKey) ? undefined : uniteHitSetEnd(events);
    this.queueTimed({
      member,
      events,
      ...(cut !== undefined && { uniteCut: cut }),
      // (a list with the ticks of its events runs in time: the Kobolds' attacks come while the Unite's list does, in a fast or a mixed party)
      groups: ticks ? timeGroups(ticks) : [[0, events.length]],
      ...(ticks && { times: ticks }),
      start: tick,
      enemyKey: PARTY_MOVE.UNITE,
      ...(split && { uniteIcons: { at: split.at, landed: [] } }),
    });
    this.uniteMove = split ? this.pendingMoves[this.pendingMoves.length - 1] : undefined;
    return true;
  }

  /**
   * A monster dies to the Unite that is running (a hit of its own): the death script's block (`enemyDeath`, queued apart) comes while the Unite's list is part way, after the last hit spark's frees and
   * before its end-of-script frees, so the list is cut there when the moves are applied (`withDeathCut`). Only the Wild Arrows' lists are cut (recorded: ASK 130 part 3; the Flash's and the Beat'em Up's kills, ASK 121, come after their whole list); any other list, or one with its events' ticks, is applied as it was.
   * @param {{ at: number }} death - `at`: the tick the death block is allocated on
   */
  uniteDeath({ at }) {
    let i = this.pendingMoves.length - 1;
    while (
      i >= 0 &&
      !(
        this.pendingMoves[i].enemyKey === PARTY_MOVE.UNITE &&
        this.pendingMoves[i].uniteCut !== undefined
      )
    )
      i--;
    if (i < 0) return;
    const move = this.pendingMoves[i];
    // (the pending moves are shared with the copies of this heap: a copy of the move changes)
    this.pendingMoves[i] = { ...move, deathAt: Math.max(move.deathAt ?? 0, at) };
    if (this.uniteMove === move) this.uniteMove = this.pendingMoves[i];
  }

  /**
   * A Unite's pending move cut where a monster's death block comes: the events after the cut run on the tick after it.
   * @param {(typeof this.pendingMoves)[number]} pending
   * @returns {(typeof this.pendingMoves)[number]}
   */
  withDeathCut(pending) {
    if (pending.deathAt === undefined || pending.uniteCut === undefined) return pending;
    const cut = pending.uniteCut;
    const rel = Math.max(0, pending.deathAt + 1 - pending.start);
    const times = pending.events.map((_, i) =>
      Math.max(pending.times?.[i] ?? 0, i >= cut ? rel : 0),
    );
    return { ...pending, times, ...(!pending.uniteIcons && { groups: timeGroups(times) }) };
  }

  /**
   * The Unbalanced status landed on a participant of a Unite (the participant's own script, a roll or the end of its Unite script): its icon's blocks are built on that tick (a 52-byte header and two 40-byte
   * arrays, as every status icon, ASK 121) and kept for the round-end pass that clears the status, or a cure, to free. The Unite's list has the icon where it was built among its other events, so the tick
   * is kept with the Unite's pending move and the list is split there when the move is applied (`finalizeUnite`); a status that no Unite's list has (a rune's) is an icon of its own.
   * @param {{ member: number, tick: number }} icon - `tick`: the battle tick the icon is built on
   */
  uniteIcon({ member, tick }) {
    const unite = this.uniteMove;
    const at = unite ? this.pendingMoves.indexOf(unite) : -1;
    if (
      unite?.uniteIcons &&
      at >= 0 &&
      unite.uniteIcons.landed.length < unite.uniteIcons.at.length
    ) {
      // (the pending moves are shared with the copies of this heap: a copy of the move changes)
      const moved = {
        ...unite,
        uniteIcons: {
          at: unite.uniteIcons.at,
          landed: [...unite.uniteIcons.landed, { member, tick }],
        },
      };
      this.pendingMoves[at] = moved;
      this.uniteMove = moved;
      return;
    }
    this.flushAttacks();
    this.queueTimed({
      member,
      events: [52, 40, 40],
      groups: [[0, 3]],
      start: tick,
      enemyKey: PARTY_MOVE.UNITE,
      icons: [{ member, index: 0 }],
    });
  }

  /**
   * A Unite's pending move, its icons' ticks known: the list is cut where each icon is built, and each part comes on its tick. An icon that never landed (a Turtle Rune wearer's roll) leaves the list as it
   * is and every spell flagged: the list has an icon the battle did not make.
   * @param {(typeof this.pendingMoves)[number]} pending
   * @returns {(typeof this.pendingMoves)[number]} the move to apply (the pending one is shared with the copies of this heap: not changed)
   */
  finalizeUnite(pending) {
    const { at, landed } = /** @type {NonNullable<typeof pending.uniteIcons>} */ (
      pending.uniteIcons
    );
    const move = { ...pending, uniteIcons: undefined };
    if (landed.length !== at.length) {
      for (const spell of SPELL_NAMES) this.tainted.add(spell);
      return move;
    }
    const sorted = landed.map((l, i) => ({ ...l, i })).sort((a, b) => a.tick - b.tick || a.i - b.i);
    /** @type {[number, number][]} */
    const groups = [];
    move.icons = [];
    let from = 0;
    let rel = 0;
    // (each event comes on its own tick when the list has them, and not before the part it is in: the tick its icon landed on)
    /** @param {number} to */
    const part = (to) => {
      for (let i = from; i < to; i++) {
        const at = Math.max(move.times?.[i] ?? 0, rel);
        const last = groups[groups.length - 1];
        if (last && last[0] === at) last[1]++;
        else groups.push([at, 1]);
        rel = at;
      }
    };
    for (const [k, icon] of sorted.entries()) {
      const partRel = rel;
      part(at[k]);
      move.icons.push({
        member: icon.member,
        index: move.events.slice(0, at[k]).filter((e) => e > 0).length,
      });
      from = at[k];
      rel = Math.max(icon.tick - move.start, partRel, rel);
    }
    part(move.events.length);
    move.groups = groups;
    return move;
  }

  /** @param {Parameters<PartyEffects['partyHit']>[0]} hit @returns {boolean} whether the blow had events */
  partyHit(hit) {
    return this.partyEffects.partyHit(hit);
  }

  /** @param {Parameters<PartyEffects['partyMiss']>[0]} miss @returns {boolean} whether the miss had events */
  partyMiss(miss) {
    return this.partyEffects.partyMiss(miss);
  }

  /** @param {Parameters<PartyEffects['partyCountered']>[0]} counter */
  partyCountered(counter) {
    this.partyEffects.partyCountered(counter);
  }

  /** @param {Parameters<PartyEffects['enemyDeath']>[0]} death @returns {boolean} whether the death had events */
  enemyDeath(death) {
    return this.partyEffects.enemyDeath(death);
  }

  /** @param {string} enemyKey @returns {boolean} whether a party hit on this monster is placed in time (PartyEffects.timedTarget) */
  timedTarget(enemyKey) {
    return this.partyEffects.timedTarget(enemyKey);
  }

  /** The MenuModel of this heap (built once; MenuModel.js) */
  get menuModel() {
    let helper = MENU_MODELS.get(this);
    if (!helper) MENU_MODELS.set(this, (helper = new MenuModel(this)));
    return helper;
  }

  /** @param {Parameters<MenuModel['readMenuNames']>} args @returns {ReturnType<MenuModel['readMenuNames']>} */
  readMenuNames(...args) {
    return this.menuModel.readMenuNames(...args);
  }

  /** @param {Parameters<MenuModel['drawMenu']>} args @returns {ReturnType<MenuModel['drawMenu']>} */
  drawMenu(...args) {
    return this.menuModel.drawMenu(...args);
  }

  /** @param {Parameters<MenuModel['streamBackupHeader']>} args @returns {ReturnType<MenuModel['streamBackupHeader']>} */
  streamBackupHeader(...args) {
    return this.menuModel.streamBackupHeader(...args);
  }

  /** @param {Parameters<MenuModel['applyMenuObject']>} args @returns {ReturnType<MenuModel['applyMenuObject']>} */
  applyMenuObject(...args) {
    return this.menuModel.applyMenuObject(...args);
  }

  /** @param {Parameters<MenuModel['menuMoved']>} args @returns {ReturnType<MenuModel['menuMoved']>} */
  menuMoved(...args) {
    return this.menuModel.menuMoved(...args);
  }

  /** @param {Parameters<MenuModel['forgetRouteWords']>} args @returns {ReturnType<MenuModel['forgetRouteWords']>} */
  forgetRouteWords(...args) {
    return this.menuModel.forgetRouteWords(...args);
  }

  /** @param {Parameters<MenuModel['closeMenuStream']>} args @returns {ReturnType<MenuModel['closeMenuStream']>} */
  closeMenuStream(...args) {
    return this.menuModel.closeMenuStream(...args);
  }

  /** @param {Parameters<MenuModel['menuFramesOverlay']>} args @returns {ReturnType<MenuModel['menuFramesOverlay']>} */
  menuFramesOverlay(...args) {
    return this.menuModel.menuFramesOverlay(...args);
  }

  /** @param {Parameters<MenuModel['freezeOldMenu']>} args @returns {ReturnType<MenuModel['freezeOldMenu']>} */
  freezeOldMenu(...args) {
    return this.menuModel.freezeOldMenu(...args);
  }

  /** @param {Parameters<MenuModel['applyStreamOverlay']>} args @returns {ReturnType<MenuModel['applyStreamOverlay']>} */
  applyStreamOverlay(...args) {
    return this.menuModel.applyStreamOverlay(...args);
  }

  /** @param {Parameters<MenuModel['closedMenu']>} args @returns {ReturnType<MenuModel['closedMenu']>} */
  closedMenu(...args) {
    return this.menuModel.closedMenu(...args);
  }

  /** @param {Parameters<MenuModel['menuLines']>} args @returns {ReturnType<MenuModel['menuLines']>} */
  menuLines(...args) {
    return this.menuModel.menuLines(...args);
  }

  /** @param {Parameters<MenuModel['relayoutMenuBlocks']>} args @returns {ReturnType<MenuModel['relayoutMenuBlocks']>} */
  relayoutMenuBlocks(...args) {
    return this.menuModel.relayoutMenuBlocks(...args);
  }

  /** @param {Parameters<MenuModel['restoreOldMenuWords']>} args @returns {ReturnType<MenuModel['restoreOldMenuWords']>} */
  restoreOldMenuWords(...args) {
    return this.menuModel.restoreOldMenuWords(...args);
  }

  /** @param {Parameters<MenuModel['resizeEnemyWindow']>} args @returns {ReturnType<MenuModel['resizeEnemyWindow']>} */
  resizeEnemyWindow(...args) {
    return this.menuModel.resizeEnemyWindow(...args);
  }

  /** @param {Parameters<MenuModel['inMenuStream']>} args @returns {ReturnType<MenuModel['inMenuStream']>} */
  inMenuStream(...args) {
    return this.menuModel.inMenuStream(...args);
  }

  /**
   * Queues a party or monster effect's heap events at their ticks (the pending moves, applied in frame order with the round's others): the round then has an enemy-side move the heap
   * only partly models, and the member (when a party member's) is marked as having struck.
   * @param {{ member?: number, events: number[], groups: [number, number][], start: number, enemyKey: string, words?: (typeof this.pendingMoves)[number]['words'], icons?: (typeof this.pendingMoves)[number]['icons'], times?: number[], uniteIcons?: (typeof this.pendingMoves)[number]['uniteIcons'], uniteCut?: number }} move
   */
  queueTimed({ member, ...move }) {
    if (member !== undefined) this.hitMembers.add(member);
    this.enemyActed = true;
    this.roundMoves.unmodelled = true;
    this.pendingMoves.push({ ...move, prior: new Map() });
  }

  /**
   * A party action that plays nothing (an Antitoxin or Needle on a member without the status; a Unite that fails to Defend because a participant is dead, ASK 125 item 5 and ASK 131: no Special, no loader)
   * leaves the heap as it was: it is an action with its events, none.
   * @param {{ type: 'Item' | 'Unite' }} action
   */
  partyActionNothing(action) {
    this.noteEvented(action.type);
  }

  /**
   * A Command Rune's cast starts (S): its recorded heap events (CommandRuneEvents.js) at their ticks, an action with events (ASK 125: Pahn's Boar Rune, which frees everything it allocates). The Unbalanced
   * status it lands on the user is the battle's (`uniteIcon`, on the roll's tick).
   * @param {{ runeId: number, member: number, tick: number }} cast - `tick`: the battle tick the cast's script starts on
   * @returns {boolean} whether the rune has recorded events
   */
  partyCommandRune({ runeId, member, tick }) {
    const recorded = COMMAND_RUNE_EVENTS[runeId];
    if (!recorded) return false;
    this.flushAttacks();
    this.queueTimed({
      member,
      events: recorded.events,
      groups: recorded.groups,
      start: tick,
      enemyKey: PARTY_MOVE.COMMAND_RUNE,
    });
    this.noteEvented('Rune');
    return true;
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
    // an item whose events are recorded (ItemEvents.js): its sparkles are built when it resolves and freed 64 ticks later, in time with the round's other events
    // (the recorded party's own Mega medicine keeps its recorded footprint below: its events and the spells they change are measured in Crystal Core's rounds; the other cases are the
    // events of ASK 106, placed at the item's tick, with the spells' words still flagged: the interleaving with a round's other events is not recorded)
    // (an item of the recorded party in Crystal Core's fight keeps the recorded footprint, which the fight's spells were measured with; anywhere else the item's own events are placed in time: ASK 110, the Mega
    // medicine on two Kobolds)
    if (
      action.type === 'Item' &&
      action.itemKey !== undefined &&
      action.tick !== undefined &&
      (!action.crystalCore ||
        !PARTY_ACTION_EVENTS[actionTag(action, ACTION_FOOTPRINTS.attack) ?? ''])
    ) {
      const item = itemEvents(action.itemKey, action.targetKey, action.targetKeys);
      if (item) {
        this.flushAttacks();
        this.queueTimed({
          member: action.member,
          events: item.events,
          groups: item.groups,
          start: action.tick,
          enemyKey: PARTY_MOVE.ITEM,
        });
        this.noteEvented('Item');
        return true;
      }
    }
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
   * A party member's counter blow lands on a monster that attacked it (the Soldier Ants leave this way): the blow's hit spark, if the monster has a `Countered` table.
   * @param {string} enemyKey
   * @param {{ tick: number }} options - the battle's tick of the blow's damage
   */
  enemyCountered(enemyKey, { tick }) {
    if (ENEMY_MOVE_EVENTS[enemyKey]?.Countered) this.enemyMove(enemyKey, 'Countered', { tick });
  }

  /**
   * A monster's Attack hit landed a status on its target: the icon is built in the frame of the spark's allocation, after the spark, and stays (ASK 24).
   * @param {string} enemyKey
   * @param {{ dispatchTick: number, member?: number }} options - the battle's tick the Attack was dispatched on; the party member who got the icon
   */
  statusIcon(enemyKey, { dispatchTick, member }) {
    const status = ENEMY_STATUS_ICON[enemyKey];
    const offset = ENEMY_START_OFFSET[enemyKey]?.Attack;
    if (!status || offset === undefined) return;
    this.pendingMoves.push({
      events: status.icon,
      groups: [[0, status.icon.length]],
      start: dispatchTick + offset + status.attackAt,
      icons: [{ member, index: 0 }],
    });
  }

  /** The closing menu's words written into the heap's state (what the blocks hold when the round starts) */
  /**
   * The state a cast reads: the heap's with the closing menu's packets over the stream, except the words a move allocated over after it (they are unknown already).
   * @returns {import('./HeapPrediction.js').HeapState}
   */
  castState() {
    if (this.streamOverlay.size === 0) return this.state;
    // (the real Magic menu builds no windows: it rewrites the prompt's blocks in place and a cast reads the prompt's words, ASK 209)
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
    // (the words that move with the frames after a cast: a table asks whether it is written for the prompt or for a cast)
    this.flushAtRoundEnd = until === Infinity;
    const moves = this.pendingMoves
      .splice(0)
      // (the flush sets seq0 and fills prior on the moves it applies, and a clone taken mid-round shares the pending objects: it works on copies)
      .map((m) => ({ ...m, prior: copyPrior(m.prior) }))
      .map((m) => this.withDeathCut(m))
      .map((m) => (m.uniteIcons ? this.finalizeUnite(m) : m));
    const ptrs = moves.map((m) => /** @type {(number | null)[]} */ ([...(m.owner ?? [])]));
    const groups = moves.flatMap((m, i) => {
      let offset = 0;
      return m.groups.map(([rel, count], g) => {
        const slice = m.events.slice(offset, offset + count);
        offset += count;
        return {
          at: m.start + rel,
          later:
            FREES_AFTER_ALLOCS.has(m.enemyKey) && slice.length > 0 && slice.every((e) => e < 0),
          move: i,
          g,
          slice,
          rel,
          last: g === m.groups.length - 1,
        };
      });
    });
    groups.sort(
      (a, b) => a.at - b.at || Number(a.later) - Number(b.later) || a.move - b.move || a.g - b.g,
    );
    for (const { move, slice, rel, at, last } of groups) {
      if (at > until) break;
      moves[move].seq0 ??= this.state.allocSeq ?? 0;
      // (every round's menu-open packet stream stores a whole zero word at the wisps' A1 +0x1c and A0 +0x24 before the monster moves: ASK 197, the build then copies one array's pad over the other; the two addresses are the recorded layout's, which all six oracles share: a different layout needs them derived, not done)
      if (moves[move].enemyKey === 'RABBIT_BIRD' && moves[move].seq0 === (this.state.allocSeq ?? 0))
        for (const a of [0x801900bc, 0x801900f4]) {
          this.state.heap.over.set(a, 0);
          this.state.known.set(a, 0);
          this.state.unknown.delete(a);
          this.state.partial.delete(a);
        }
      if (moves[move].name === 'ViktorSpecial') this.viktorPtrs = ptrs[move];
      // (the move's last group: the words it left in its blocks, known from here on: a later allocation of the round makes them unknown again)
      const deferrable = until !== Infinity || !ENEMY_MOVE_LATE_CAST_ONLY.has(moves[move].enemyKey);
      if (last && moves[move].late && deferrable) {
        for (const set of moves[move].setWords ?? [])
          if (set.rel === rel)
            this.applyMoveWords(
              set.words(ptrs[move], moves[move].prior, until === Infinity),
              ptrs[move],
              moves[move].prior,
            );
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
      if (moves[move].keepAtAlloc) this.keepAtAlloc(moves[move], ptrs[move], first, slice);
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
              // (the Banshee's first ring header, an 84-byte block: the word past its request is 0 in every later prompt of the recordings; the other three's are the menu's)
              if (
                moves[move].enemyKey === 'BANSHEE' &&
                size === 84 &&
                first + i === 2 &&
                this.actionDirty.size === 0 &&
                this.eventedEver.size === 0
              ) {
                this.state.heap.over.set(pad, 0);
                this.state.known.set(pad, 0);
                this.state.partial.delete(pad);
                this.state.unknown.delete(pad);
                continue;
              }
              this.state.known.delete(pad);
              this.state.partial.delete(pad);
              this.state.unknown.add(pad);
            }
          });
      }
      // (the status icons this group built are kept: a cure frees them)
      for (const icon of moves[move].icons ?? []) {
        if (icon.taken || icon.index + 3 > ptrs[move].length) continue;
        icon.taken = true;
        this.statusIcons.push({
          member: icon.member,
          ptrs: ptrs[move].slice(icon.index, icon.index + 3),
        });
      }
      if (moves[move].after?.rel === rel) moves[move].after.apply(ptrs[move]);
      // (a set of blocks whose words are final at its own free: the sets a cast in the middle of the move finds are the earlier ones')
      for (const set of moves[move].setWords ?? [])
        if (set.rel === rel)
          this.applyMoveWords(
            set.words(ptrs[move], moves[move].prior, until === Infinity),
            ptrs[move],
            moves[move].prior,
          );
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
   * The words of the blocks a group of a move has just allocated that the move's table does not give: nobody writes them, so they keep what the memory held (the prior), known from the allocation on (a move that
   * allocates over them later reads them).
   * @param {{ words?: any, prior?: PriorWords, keepAtAlloc?: { limit: number, table?: boolean, skip?: number[] } }} move
   * @param {(number | null)[]} ptrs the move's blocks so far @param {number} first the index of the group's first block @param {number[]} slice the group's events
   */
  keepAtAlloc(move, ptrs, first, slice) {
    const base = move.words;
    const { prior } = move;
    if (typeof base !== 'function' || !move.keepAtAlloc || !prior) return;
    const table = base(ptrs, prior);
    /** @type {Set<number>} */
    const covered = new Set();
    for (const [index, given] of table)
      for (const g of given) {
        const ptr = ptrs[index];
        if (ptr != null) covered.add(ptr + g[0]);
      }
    const sizes = slice.filter((e) => e > 0);
    // (the words as the move's first block over them found them: a later block's prior is the earlier block's)
    const firstPrior = (prior.first ??= new Map());
    sizes.forEach((size, k) => {
      const p = ptrs[first + k];
      if (p != null)
        for (let a = p; a < p + ((size + 7) >> 3) * 8; a += 4)
          if (!firstPrior.has(a)) firstPrior.set(a, prior.get(a));
    });
    sizes.forEach((size, k) => {
      const index = first + k;
      const ptr = ptrs[index];
      if (ptr == null || index > move.keepAtAlloc.limit || move.keepAtAlloc.skip?.includes(index))
        return;
      for (let a = ptr; a < ptr + ((size + 7) >> 3) * 8; a += 4) {
        const was = prior.get(a);
        if (was === undefined || covered.has(a)) continue;
        this.state.known.set(a, was);
        this.state.unknown.delete(a);
        this.state.partial.delete(a);
        // (the allocator's rounding of the block, past the requested size: nobody writes it, and a menu rebuilt over it carries it where the build writes nothing)
        if (move.keepAtAlloc.table && a >= ptr + size) this.moveTableWords.add(a);
      }
    });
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
   * @param {number} [casters] - how many party members' actions the cast is (a magic Unite: 2)
   * @returns {boolean} whether the spell has recorded events
   */
  /**
   * The next cast's battle tick: the enemy moves' events up to it are applied before the cast's own (a slow party's cast comes mid-move).
   * @param {number} tick
   */
  castAt(tick) {
    this.castFrame = tick + 2;
  }

  castOtherSpell(name, casters = 1) {
    this.flushEnemyMoves(this.castFrame);
    this.flushAttacks();
    if (this.roundMoves.special) this.rollsInterleaved = true;
    const events = SPELL_EVENTS_BY_NAME[name];
    if (!events) return false;
    const otherPtrs = applyEvents(this.state, events, { loader: true });
    this.lateDone();
    this.recordDirty(events, otherPtrs);
    // (a magic Unite is the action of both its casters)
    for (let i = 0; i < casters; i++) this.noteEvented('Rune');
    return true;
  }

  /**
   * The words of Neclord's wrapper-object effects (Viktor's special, Bats) at their end, from the move's rolls: derived from the effect's code
   * (WrapperEffect.js), so they hold for any seed. Viktor's packet arrays also need the draw buffer parity at the build, which follows the
   * round's start index and the build's tick.
   * @param {string} enemyKey @param {string} moveName @param {number[] | undefined} rolls @param {number | undefined} startTick @param {number | undefined} targetPosition
   * @returns {((ptrs: (number | null)[], prior?: PriorWords) => [number, [number, number, number?, number?][]][]) | undefined}
   */
  wrapperWords(enemyKey, moveName, rolls, startTick, targetPosition) {
    // (the Unwinnable Neclord's Wind and Bats: the same effects with other data, ASK 152 follow-up 3)
    if (enemyKey === 'NECLORD_L') {
      if (moveName === 'Wind' && this.idx0 !== undefined && startTick !== undefined)
        // (phi: the draw index at the round's first frame, which is the round's index plus the move's start tick plus 1: the move of 3c starts a tick later; ASK 152 follow-up 3)
        return windWords({ phi: (this.idx0 + startTick + 1) % 2, tickFunction: 0 });
      if (moveName === 'Bats' && rolls?.length === 80)
        return batsWords({
          rolls,
          first: 2,
          context: batsContext(targetPosition),
          targetPosition,
          cameraClass: this.camera,
          profile: 'L',
          // (this move's groups are built one tick earlier than the castle's: the other parity for the same start tick)
          phi:
            this.idx0 === undefined || startTick === undefined
              ? undefined
              : (this.idx0 + startTick + 1) % 2,
        });
      return undefined;
    }
    if (enemyKey !== 'NECLORD') return undefined;
    if (moveName === 'Wind') {
      // (the strips' draw buffer of tick n after the setup is (n + phi) % 2: the setup tick's parity, calibrated on the F1 flow)
      if (this.idx0 === undefined || startTick === undefined) return undefined;
      // (the handler's tick function is 0 after the frees in the L party's fights, as in the Unwinnable Neclord's; the castle's own recordings (party 'none') are before them)
      return windWords({
        phi: (this.idx0 + startTick) % 2,
        ...(this.party === 'none' ? {} : { tickFunction: 0 }),
      });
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
      const rings = viktorRingWords({
        lastBuffer: ringBuffer,
        trustOld: this.party !== 'none' && this.route === ROUND_COMMANDS.FREE_WILL,
      });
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
        later: this.party !== 'none' && this.roundCount > 1,
        phi:
          this.idx0 === undefined || startTick === undefined
            ? undefined
            : (this.idx0 + startTick) % 2,
      });
    return undefined;
  }

  /**
   * The words a move left in its blocks (ASK 45).
   * @param {[number, [number, number, number?, number?][]][] | ((ptrs: (number | null)[], prior?: PriorWords) => [number, [number, number, number?, number?][]][])} table - allocation index -> [byte offset, word, flag?, allocation?] (the flags are WORD_FLAG: PARTIAL, CLEARED, RELATIVE, LINK; MoveWordFlags.js), or the table from the move's blocks and the words they held before
   * @param {(number | null)[]} ptrs - the move's blocks
   * @param {Map<number, number | undefined>} [prior] - each block word's value before the move allocated it
   * @param {boolean} [restore] - the words are Neclord's: the menu rebuild restores them over its blocks
   */
  applyMoveWords(table, ptrs, prior, restore = false, seq0 = 0) {
    for (const [index, words] of typeof table === 'function' ? table(ptrs, prior) : table) {
      const ptr = ptrs[index];
      if (ptr === null || ptr === undefined) continue;
      for (const [
        offset,
        recorded,
        partial,
        into,
      ] of /** @type {[number, number, number?, number?][]} */ (words)) {
        const a = ptr + offset;
        // (a pointer into one of the move's blocks, or a link of the ordering table: it follows the block where it lies now)
        const pointer = partial === WORD_FLAG.RELATIVE || partial === WORD_FLAG.LINK;
        const target = into === undefined ? ptr : ptrs[into];
        if (pointer && (target === null || target === undefined)) continue;
        const word =
          partial === WORD_FLAG.RELATIVE
            ? (recorded + /** @type {number} */ (target)) >>> 0
            : partial === WORD_FLAG.LINK
              ? (recorded + /** @type {number} */ (target & 0xffffff)) >>> 0
              : recorded;
        // (a word the allocator wrote after the move began, a free's or a merge's header, is the allocator's: Neclord's moves, ASK 86)
        if (restore && (this.state.allocWrites?.get(a) ?? 0) > seq0) continue;
        if (partial === WORD_FLAG.CLEARED) {
          // (the move overwrote part of the word and what is left is not known: the earlier claim on it goes)
          this.state.known.delete(a);
          this.state.partial.delete(a);
          this.state.unknown.add(a);
          this.moveTablePartial.delete(a);
          this.restoreTableWords.delete(a);
          this.moveTableWords.delete(a);
          continue;
        }
        if (partial === WORD_FLAG.TOP) {
          // (only the top byte is known: the low 24 bits are the earlier owner's and not known)
          const held = this.state.heap.u32(a);
          this.state.heap.over.set(a, ((word & 0xff000000) | (held & 0xffffff)) >>> 0);
          this.state.known.delete(a);
          this.state.partial.delete(a);
          this.state.low16.delete(a);
          this.state.unknown.add(a);
          this.state.topKnown?.set(a, word >>> 24);
          this.moveTablePartial.delete(a);
          continue;
        }
        this.state.heap.over.set(a, word);
        this.moveTableWords.add(a);
        if (restore) this.restoreTableWords.add(a);
        if (partial === WORD_FLAG.LOW16) {
          // (the low half is the move's, the high half the earlier owner's and not known)
          const held = this.state.heap.u32(a);
          this.state.heap.over.set(a, ((held & 0xffff0000) | (word & 0xffff)) >>> 0);
          this.state.known.delete(a);
          this.state.unknown.add(a);
          this.state.partial.add(a);
          this.state.low16.add(a);
          this.moveTablePartial.delete(a);
          continue;
        }
        this.state.low16.delete(a);
        if (partial === WORD_FLAG.PARTIAL) {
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
    if (this.indexAssumed) this.assumedCasts++;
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
    if (this.indexAssumed) this.assumedCasts++;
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
        if (
          [...p.staleResidualUnknown, ...p.staleScaleUnknown].some(Boolean) ||
          p.accumUnknown ||
          p.windupUnknown
        )
          this.uncertainCasts++;
        const final = { lowY: p.lowY, lowZ: p.lowZ };
        blackShadowRand(rng, p.scale, p.residual, p.scaleAccumInit, final);
        this.castSoulEaterEvents('Soul Eater slot 2', 'BlackShadow', final, p.slotUnknown);
        break;
      }
      case 'Hell': {
        const p = this.predictSoulEater('Hell');
        if (
          [...p.staleResidualUnknown, ...p.staleScaleUnknown].some(Boolean) ||
          p.accumUnknown ||
          p.windupUnknown
        )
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
    // (the round offsets read whether this is the fight's first round, RoundOffsets.js; the formation is the fight's)
    pushKeyInt(out, this.roundCount === 1 ? 1 : 0);
    pushKeyInt(out, this.idx0 ?? -1);
    pushKeyInt(out, this.killPadIdx ?? -1);
    pushKeyInt(out, this.menuDelay);
    for (const a of this.pendingAttacks)
      pushKeyInt(out, a.member * 4096 + (a.tick ?? 0) * 2 + (a.crit ? 1 : 0));
    for (const spell of SPELL_NAMES)
      pushKeyInt(out, (this.tainted.has(spell) ? 1 : 0) + (this.pairTainted.has(spell) ? 2 : 0));
    for (const icon of this.statusIcons) {
      pushKeyInt(out, icon.member ?? -1);
      for (const p of icon.ptrs) pushKeyInt(out, p ?? 0);
    }
    pushKeyInt(out, known.size);
    for (const [addr, word] of [...known].sort((a, b) => a[0] - b[0])) {
      pushKeyInt(out, addr);
      pushKeyInt(out, word);
    }
    pushKeyInt(out, unknown.size);
  }
}
