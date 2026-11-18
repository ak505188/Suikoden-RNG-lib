import fs from 'node:fs';
import { ORACLES } from './oracleManifest.js';
import { startOracle } from './oracleStart.js';
import { CASTS, defend, rune } from './heapScenarios.js';
import { liveList } from './heapAfterMoves.js';
import { diffArena } from '../../lib/Game/Heap/ArenaDiff.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { STATUS } from '../../lib/Game/Constants.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';

// ASK 124 (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask124): cures and deaths of party members holding a status icon. Party L-fire-slow, the monster's first move gives the icons (seed index 4
// of the Banshee and the Oannes, 0x6a99b44c for the Holly Fairy; nothing was forced), round 1 everyone Defends, the action in round 2 (3 for the deaths), the five casts in the round after.
// The simulator replays it from the oracle's round-1 prompt (the same for every seed) with the recorded seed's rolls and no recorded timing.
const FIXTURES = new URL('../fixtures/heap/', import.meta.url);
const item = (/** @type {string} */ itemKey, /** @type {number} */ target) => ({
  type: ACTION_TYPES.ITEM,
  itemKey,
  target,
});
const BANSHEE = { monster: 'banshee', seed: '78dde6c4', arena: '9e3779b1' };
const OANNES = { monster: 'oannes', seed: '78dde6c4', arena: '3c6ef362' };
const HOLLY = { monster: 'holly_fairy', seed: '6a99b44c', arena: '3c6ef362' };

/**
 * The party's members: 0 McDohl, 1 Viktor, 2 Flik, 3 Luc, 4 Tengaar, 5 Hellion (the Banshee silences 4 and 5 in round 1, the Oannes poisons Flik, the Holly Fairy gives McDohl a Balloon).
 * `round`: the action's; `runes`: member -> rune id; `acts`: member -> action; `bigHp`: the monsters' HP 30000 (the damaging spells); `hp1`: the member whose HP is 1 at the start of round 2
 * @type {Record<string, { monster: string, seed: string, arena: string, round: number, runes?: Record<number, number>, acts: Record<number, any>, bigHp?: boolean, hp1?: number, file?: string }>}
 */
export const CURE_SCENARIOS = {
  control: { ...BANSHEE, round: 2, acts: {} },
  WaterOfKindness: { ...BANSHEE, round: 2, runes: { 0: 3 }, acts: { 0: rune(2) } },
  RainOfKindness: { ...BANSHEE, round: 2, runes: { 0: 3 }, acts: { 0: rune(3) } },
  MotherOcean: { ...BANSHEE, round: 2, runes: { 0: 28 }, acts: { 0: rune(3) } },
  ShiningWindRig: { ...BANSHEE, round: 2, runes: { 2: 29 }, acts: { 2: rune(3) }, bigHp: true },
  oannesControl: { ...OANNES, round: 2, acts: {}, file: 'control' },
  Antitoxin: { ...OANNES, round: 2, acts: { 0: item('ANTITOXIN', 2) } },
  AntitoxinNoStatus: { ...OANNES, round: 2, acts: { 0: item('ANTITOXIN', 1) } },
  hollyControl: { ...HOLLY, round: 2, acts: {}, file: 'control' },
  Needle: { ...HOLLY, round: 2, acts: { 3: item('NEEDLE', 0) } },
  // (the recording's "NoStatus" is Viktor, whom the Holly Fairy's round-2 Attack gave a Balloon before the Needle cured it in the same round)
  NeedleSameRound: { ...HOLLY, round: 2, acts: { 3: item('NEEDLE', 1) }, file: 'NeedleNoStatus' },
  NeedleNoStatus: { ...HOLLY, round: 2, acts: { 3: item('NEEDLE', 2) }, file: 'NeedleNoStatus3' },
  // Tengaar's HP is 1 at the start of round 2 and the Banshee's Special kills him; round 3 has the action, the casts follow in round 4
  DeathOnly: { ...BANSHEE, round: 3, hp1: 4, acts: {} },
  DeathYell: { ...BANSHEE, round: 3, hp1: 4, runes: { 0: 7 }, acts: { 0: rune(1, 4) } },
  DeathScream: { ...BANSHEE, round: 3, hp1: 4, runes: { 0: 7 }, acts: { 0: rune(2) } },
  DeathMotherOcean: { ...BANSHEE, round: 3, hp1: 4, runes: { 0: 28 }, acts: { 0: rune(3) } },
  DeathThor: {
    ...BANSHEE,
    round: 3,
    hp1: 4,
    runes: { 0: 5, 3: 3 },
    acts: { 0: rune(3), 3: rune(3) },
    bigHp: true,
  },
  DeathWaterDragon: {
    ...BANSHEE,
    round: 3,
    hp1: 4,
    runes: { 1: 4, 3: 3 },
    acts: { 1: rune(3), 3: rune(3) },
    bigHp: true,
  },
};

/** @param {string} tag @param {number} r */
function recordedStem(tag, r) {
  const sc = CURE_SCENARIOS[tag];
  const name = sc.monster.replace('_', '');
  return `oracle_ask124/${name}-${sc.file ?? tag}_L-fire-slow_${sc.seed}_r${r}_prompt`;
}

/** @param {string} text @returns {Record<string, Record<string, { calls: number, words: number[] } | { calls: number, posX: number[], scale: number[] }>>} */
function parseLive(text) {
  /** @type {Record<string, Record<string, string[]>>} */
  const rows = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^(?:\[.*?\]\s*)?(\w+) seed (\w+) \| (.*)$/);
    if (m) ((rows[m[1]] ??= {})[m[2]] ??= []).push(m[3]);
  }
  const hex = (/** @type {string} */ s) => s.split(',').map((x) => parseInt(x, 16) >>> 0);
  /** @type {any} */
  const out = {};
  for (const [spell, bySeed] of Object.entries(rows))
    for (const [seed, lines] of Object.entries(bySeed)) {
      const calls = Number(lines[0].match(/rand calls real (\d+)/)?.[1]);
      const stale = lines.find((l) => l.startsWith('live stale'));
      (out[spell] ??= {})[seed] = stale
        ? {
            calls,
            posX: hex(/** @type {RegExpMatchArray} */ (stale.match(/posX low12 ([0-9a-f,]+)/))[1]),
            scale: hex(
              /** @type {RegExpMatchArray} */ (stale.match(/live stale scale ([0-9a-f,]+)/))[1],
            ),
          }
        : {
            calls,
            words: hex(/** @type {RegExpMatchArray} */ (lines[0].match(/live ([0-9a-f,]+) \|/))[1]),
          };
    }
  return out;
}

/** @param {string} tag @returns {string[]} the five spells the recording cast after the action */
export function recordedSpells(tag) {
  return Object.keys(liveCasts(tag));
}

/** @param {string} tag */
function liveCasts(tag) {
  const sc = CURE_SCENARIOS[tag];
  const name = sc.monster.replace('_', '');
  const file = new URL(
    `heap_after_move_words_${name}-${sc.file ?? tag}_L-fire-slow_cast_r${sc.round + 1}.txt`,
    FIXTURES,
  );
  return parseLive(fs.readFileSync(file, 'utf8'));
}

/** @param {any} battle @param {number} i @param {number} id */
const setRune = (battle, i, id) =>
  battle.party.combatants[i].setRune(Object.values(RUNES).find((x) => x.id === id));

/**
 * Plays the scenario to the cast round and casts `spell`.
 * @param {string} tag @param {string} spell
 * @returns {{ heap: import('../../lib/Game/Heap/VfxHeap.js').default, calls: number, pred: any, ticks: number, wrong: number, flagged: number, want: any, cures: { member: number, n: number, tick: number }[], statuses: string[], arena: ReturnType<typeof cureArenaDiff> }}
 */
export function playCure(tag, spell) {
  const sc = CURE_SCENARIOS[tag];
  const oracle = { ...ORACLES.find((o) => o.name === sc.monster && !o.fast), timed: false };
  const { heap, battle, rng } = startOracle(/** @type {any} */ (oracle), sc.arena);
  let calls = -1;
  /** @type {any} */
  let pred = null;
  let on = false;
  for (const method of /** @type {const} */ (['castSpell', 'castFlamingArrow'])) {
    const original = /** @type {(...a: any[]) => any} */ (heap[method]).bind(heap);
    /** @type {any} */ (heap)[method] = (/** @type {any[]} */ ...args) => {
      const r = args[args.length - 1];
      const begin = r.count;
      const result = original(...args);
      if (on) calls = r.count - begin;
      return result;
    };
  }
  for (const method of /** @type {const} */ (['predictParticles', 'predictSoulEater'])) {
    const original = /** @type {(...a: any[]) => any} */ (heap[method]).bind(heap);
    /** @type {any} */ (heap)[method] = (/** @type {any[]} */ ...args) => {
      const result = original(...args);
      if (on) pred = result;
      return result;
    };
  }
  /** @type {{ member: number, n: number, tick: number }[]} */
  const cures = [];
  const statusCured = heap.statusCured.bind(heap);
  heap.statusCured = (member, n, when) => {
    cures.push({ member, n, tick: when.tick });
    statusCured(member, n, when);
  };
  /** @type {string[]} */
  const statuses = [];
  let ticks = 0;
  /** @type {ReturnType<typeof cureArenaDiff> | undefined} */
  let arena;
  const casting = sc.round + 1;
  for (let k = 1; k <= casting; k++) {
    const acting = k === sc.round;
    const casters = new Set([
      3,
      ...Object.keys(CASTS[spell].acts).map(Number),
      ...Object.keys(CASTS[spell].runes).map(Number),
    ]);
    battle.party.combatants.slice(0, 6).forEach((c, i) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
      if (sc.hp1 !== undefined && k === 2 && i === sc.hp1) c.HP = 1;
      if ((k === casting && casters.has(i)) || (acting && sc.runes?.[i]))
        c.status[STATUS.SILENCE] = false;
    });
    const actions = /** @type {any[]} */ (Array(6).fill(defend));
    if (acting) {
      if (sc.bigHp) for (const e of battle.enemies.combatants) e.HP = 30000;
      for (const [i, id] of Object.entries(sc.runes ?? {})) {
        setRune(battle, Number(i), id);
        battle.party.combatants[Number(i)].MP = [9, 9, 9, 9];
      }
      for (const [i, a] of Object.entries(sc.acts)) {
        if (a.itemKey) battle.party.combatants[Number(i)].inventory.add(a.itemKey, 5);
        actions[Number(i)] = a;
      }
    }
    if (k === casting) {
      if (spell !== 'Thor') setRune(battle, 3, 2);
      for (const [i, id] of Object.entries(CASTS[spell].runes)) setRune(battle, Number(i), id);
      for (const [i, a] of Object.entries(CASTS[spell].acts)) actions[Number(i)] = a;
      on = true;
    }
    statuses.push(
      battle.party.combatants
        .map(
          (c) =>
            Object.entries(c.status)
              .filter(([, v]) => v)
              .map(([n]) => n)
              .join('+') || '-',
        )
        .join(' '),
    );
    rng.raw = (parseInt(sc.seed, 16) + k) >>> 0;
    battle.playTurn(actions);
    if (acting) {
      ticks = battle.turn.tick + 23;
      // (the arena at the prompt after the action's round, before the casts)
      arena = cureArenaDiff(tag, heap);
    }
  }
  const want = /** @type {any} */ (liveCasts(tag)[spell]?.[sc.seed]);
  let wrong = 0;
  let flagged = 0;
  if (pred && want) {
    const liveWords = liveList(want);
    const words = pred.staleResidual ? [...pred.staleResidual, ...pred.staleScale] : pred.residual;
    const flags = pred.staleResidual
      ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
      : pred.unknown;
    words.forEach((/** @type {number} */ w, /** @type {number} */ i) => {
      if (flags[i]) flagged++;
      else if (w !== liveWords[i]) wrong++;
    });
  }
  return {
    heap,
    calls,
    pred,
    ticks,
    wrong,
    flagged,
    want,
    cures,
    statuses,
    arena: /** @type {ReturnType<typeof cureArenaDiff>} */ (arena),
  };
}

/**
 * The simulator's arena at the cast round's prompt against the recorded one.
 * @param {string} tag @param {ReturnType<typeof playCure>['heap']} heap
 */
export function cureArenaDiff(tag, heap) {
  const sc = CURE_SCENARIOS[tag];
  const stem = recordedStem(tag, sc.round + 1);
  const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8'));
  const report = diffArena(heap, {
    arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
    sidecar,
  });
  return { report, ticks: /** @type {number} */ (sidecar.actionRoundTiming.ticks) };
}
