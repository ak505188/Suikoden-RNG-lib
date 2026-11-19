// Generates lib/Game/Heap/UniteEvents.js from the RE agent's unite_event_lists_v1.json (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects, ASK 107: each of the 32 character Unites cast with 3 parties x
// 3 seeds, its own heap events by diff against an all-Defend round): per Unite the ordered heap events in the HeapSpellEvents format (a positive number is an allocation, -k the free of the k-th
// allocation). Runs that did not finish ("round too long") are left out; where the runs disagree the most common list is taken and the Unite is listed in UNITE_EVENT_VARIANTS.
// Run from the repo root: node scripts/generateUniteEvents.js && node_modules/.bin/prettier --write lib/Game/Heap/UniteEvents.js
import fs from 'node:fs';
import { UNITES } from '../lib/Game/Unites.js';

const SOURCE = '../Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/unite_event_lists_v1.json';
/** The RE agent's per-Unite own-events files (ASK 136, 137) */
const AGENT = '../Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/ask135';
/** The caller of a dying monster's 4-byte death block (0x800f1270): the battle's, not a Unite's */
const DEATH_BLOCK = 0x800f1270;

/**
 * A timed list from an agent file's events (`t` the frame from the first, `op`, `size`, `alloc_id`, `caller`): allocations as their size, frees as minus the number of their allocation, the blocks of
 * `skipCaller` and their frees left out (the allocations are renumbered).
 * @param {{ t: number, op: string, size: number, alloc_id: number, caller: string }[]} rows @param {string[]} runs @param {number} [skipCaller]
 * @returns {{ runs: string[], events: number[], ticks: number[] }}
 */
function timedList(rows, runs, skipCaller) {
  const skipped = new Set(
    rows
      .filter((e) => e.op === 'alloc' && parseInt(e.caller, 16) === skipCaller)
      .map((e) => e.alloc_id),
  );
  const kept = rows.filter((e) => !skipped.has(e.alloc_id));
  /** @type {Map<number, number>} */
  const number = new Map();
  for (const e of kept) if (e.op === 'alloc') number.set(e.alloc_id, number.size + 1);
  return {
    runs,
    events: kept.map((e) => (e.op === 'alloc' ? e.size : -(number.get(e.alloc_id) ?? 0))),
    ticks: kept.map((e) => e.t),
  };
}
const runs = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
const keys = Object.entries(UNITES)
  .sort(([, a], [, b]) => a.slot - b.slot)
  .map(([key]) => key);

/** @param {{ kind: string, size: number, ptr: number }[]} own */
function normalise(own) {
  /** @type {Map<number, number>} */
  const live = new Map();
  let n = 0;
  return own.map((e) => {
    if (e.kind === 'a') {
      live.set(e.ptr, ++n);
      return e.size;
    }
    return -(live.get(e.ptr) ?? 0);
  });
}

/**
 * A Unite's own events from a per-frame trace of its round (ASK 125, Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask125): from the 16384-byte loader's allocation on, without the blocks of the round-end setup
 * that the last frame allocates (the next round's, the same in every party) and the frees of blocks allocated before.
 * @param {string} file @returns {{ kind: string, size: number, ptr: number, f: number }[]}
 */
function traceOwn(file) {
  const rows = fs
    .readFileSync(
      new URL(
        `../../Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/ask125/${file}`,
        import.meta.url,
      ),
      'utf8',
    )
    .split('\n')
    .flatMap((line) => {
      const m = line.match(/^F(\d+) (a|f) (.*)$/);
      if (!m) return [];
      const v = m[3].split(' ');
      return [
        {
          f: Number(m[1]),
          kind: m[2],
          size: m[2] === 'a' ? Number(v[0]) : 0,
          ptr: parseInt(m[2] === 'a' ? v[1] : v[0], 16),
          caller: parseInt(m[2] === 'a' ? v[2] : v[1], 16),
        },
      ];
    });
  // (a Unite without the 16384-byte loader, the Beat'em Up's, starts at its first allocation)
  const loader =
    rows.find((r) => r.kind === 'a' && r.size === 16384)?.f ??
    rows.find((r) => r.kind === 'a' && r.f > 1)?.f ??
    Infinity;
  const lastAllocFrame = Math.max(...rows.filter((r) => r.kind === 'a').map((r) => r.f));
  // (a Kobold's attack that lands while the Unite runs, in a fast or mixed party, allocates the hit set 52 / 40 / 40 and the reaction set 24 / 40 / 40 (0x800e7678, 0x800e76ac, 0x800e76f4) on its hit frame: the
  // battle's own enemy move builds them, they are not the Unite's)
  const kobold = new Set();
  const byFrame = new Map();
  for (const r of rows) if (r.kind === 'a') byFrame.set(r.f, [...(byFrame.get(r.f) ?? []), r]);
  for (const frame of byFrame.values()) {
    const at = frame.findIndex((r) => r.caller === 0x800e7678);
    if (at >= 3) for (const r of frame.slice(at - 3, at + 3)) kobold.add(r);
  }
  const skip = new Set();
  const live = new Set();
  /** @type {{ kind: string, size: number, ptr: number, f: number }[]} */
  const own = [];
  for (const r of rows) {
    if (r.f < loader || (r.kind === 'a' && r.f === lastAllocFrame)) continue;
    if (r.kind === 'a' && kobold.has(r)) {
      skip.add(r.ptr);
      continue;
    }
    if (r.kind === 'f' && skip.delete(r.ptr)) continue;
    if (r.kind === 'a') live.add(r.ptr);
    else if (!live.delete(r.ptr)) continue;
    own.push({ kind: r.kind, size: r.size, ptr: r.ptr, f: r.f });
  }
  // (what is left allocated is a status icon: the Beat'em Up's, Pahn's)
  if (live.size > 3) throw new Error(`${file}: ${live.size} blocks never freed`);
  return own;
}

/** @type {Record<string, number[]>} */
const events = {};
/** @type {Record<string, { lists: number, runs: string[][] }>} */
const variants = {};
/** every list of a Unite recorded with more than one, most common first, with the runs that gave it @type {Record<string, { runs: string[], events: number[], ticks?: number[], initiator?: string }[]>} */
const alternatives = {};
for (const [i, key] of keys.entries()) {
  /** @type {Map<string, string[]>} */
  const lists = new Map();
  for (const [name, run] of Object.entries(runs)) {
    if (name.slice(1, 3) !== String(i).padStart(2, '0') || /round too long|error/i.test(run.header))
      continue;
    const list = JSON.stringify(normalise(run.own));
    lists.set(list, [...(lists.get(list) ?? []), name]);
  }
  const ranked = [...lists].sort((a, b) => b[1].length - a[1].length);
  events[key] = JSON.parse(ranked[0][0]);
  if (ranked.length > 1) {
    variants[key] = { lists: ranked.length, runs: ranked.map(([, r]) => r) };
    alternatives[key] = ranked.map(([list, r]) => ({ runs: r, events: JSON.parse(list) }));
  }
  // the Unites ASK 125 recorded in a fast and a mixed party (the Beauty Unites: ASK 107's lists for those were cut short, 164 allocations against the 216 / 207 of these traces; the Beat'em Up's: its
  // fast and mixed lists differ from the slow party's by two triples): the list per party speed, the Kobolds' own events taken out
  const ask125 = /** @type {Record<string, [string, string]>} */ ({
    BEAUTY_VALERIA: ['U09BeautyCleo', 'u09'],
    BEAUTY_SONYA: ['U25BeautySonya', 'u25'],
    BEAT_EM_UP: ['U27BeatEmUp', 'u27'],
  })[key];
  if (ask125) {
    const [tag, short] = ask125;
    const slow = alternatives[key]?.find((l) => l.runs.every((r) => r.includes('_slow_'))) ?? {
      runs: [`${short}_slow_ask121`],
      events: events[key],
    };
    alternatives[key] = [
      slow,
      ...['mix', 'fast'].map((cls) => {
        const own = traceOwn(`trace_kobold2_${tag}_${cls}_r1.txt`);
        // (each event's frame from the first: the Kobolds' attacks come while the Unite's list runs)
        return {
          runs: [`${short}_${cls}_ask125`],
          events: normalise(own),
          ticks: own.map((e) => e.f - own[0].f),
        };
      }),
    ];
    variants[key] = { lists: 3, runs: alternatives[key].map((l) => l.runs) };
    events[key] = slow.events;
  }
  // the Martial Arts' own events with their frames from the first (ASK 136, from the traces of ASK 135: the 88-byte context block, the 40-byte sets of its start and 34 effect sets of 52 / 80 / 80; the Kobolds'
  // hit sets taken out; the same list, frame for frame, in the slow, mixed and fast parties). ASK 107's list for it (152 allocations, no frames) is a different, shorter one: its effect sets lay at other addresses.
  if (key === 'MARTIAL_ARTS') {
    const list = timedList(
      JSON.parse(fs.readFileSync(`${AGENT}/martial_arts_own.json`, 'utf8')).events,
      ['u29_slow_ask136', 'u29_mix_ask136', 'u29_fast_ask136'],
    );
    alternatives[key] = [list];
    variants[key] = { lists: 1, runs: [list.runs] };
    events[key] = list.events;
  }
  // the Dragon Knight's own events with their frames (ASK 137): one list per initiator, which differ only by the spark and the frees around it (Milia first: the spark's blocks are allocated before the second batch of
  // frees; Futch first: after the first two), the same in the slow, mixed and fast parties. The 4-byte block at 0x800f1270 is the death block of the Kobold the Unite kills at its native HP: the battle's own
  // enemyDeath makes it, so it is not in the list.
  if (key === 'DRAGON_KNIGHT') {
    const file = JSON.parse(fs.readFileSync(`${AGENT}/dragon_knight_own.json`, 'utf8')).lists;
    const lists = [
      {
        ...timedList(file.milia_first.events, ['u12_milia_first_ask137'], DEATH_BLOCK),
        initiator: 'MILIA',
      },
      {
        ...timedList(file.futch_first.events, ['u12_futch_first_ask137'], DEATH_BLOCK),
        initiator: 'FUTCH',
      },
    ];
    alternatives[key] = lists;
    variants[key] = { lists: 2, runs: lists.map((l) => l.runs) };
    events[key] = lists[0].events;
  }
  // (every allocation is freed: the Unite leaves the free memory as it found it)
  const allocs = events[key].filter((e) => e > 0).length;
  const frees = events[key].filter((e) => e < 0).length;
  if (allocs !== frees) console.warn(`${key}: ${allocs} allocations, ${frees} frees`);
}
const rows = Object.entries(events).map(([key, e]) => `  ${key}: ${JSON.stringify(e)},`);
fs.writeFileSync(
  new URL('../lib/Game/Heap/UniteEvents.js', import.meta.url),
  `/**
 * The ordered heap events of each character Unite (the HeapSpellEvents format: a positive number is an allocation, -k the free of the k-th allocation), from Suikoden-Bizhawk-HUD's
 * recordings (ASK 107: 3 parties x 3 seeds per Unite, the Unite's own events by diff against an all-Defend round). Generated by scripts/generateUniteEvents.js, do not edit. The words of the blocks are not
 * recorded: unknown. A Unite is exclusive (nothing else acts or allocates while it runs), so the list is applied as one block at its start.
 * @type {Record<string, number[]>}
 */
export const UNITE_EVENTS = {
${rows.join('\n')}
};

/**
 * The Unites whose recorded runs gave more than one list (the most common one is UNITE_EVENTS'): the Dragon Knight's follows its initiator, the Beauty Unites' the slow party's lag frame,
 * the others' differ in the order of a spark's 52 / 40 / 40 blocks against a free.
 * @type {Record<string, { lists: number, runs: string[][] }>}
 */
export const UNITE_EVENT_VARIANTS = ${JSON.stringify(variants)};

/**
 * Every list of those Unites, the most common first (UNITE_EVENTS' is the first), with the runs that gave it: the Beauty Unites' lists follow the party's speed (the slow party's is the longer one, 402
 * events, which two Kobolds in a slow party recorded too: ASK 121), the Dragon Knight's its initiator (Milia's impact fires the damage on S + 90, Futch's on S + 96: the spark comes before the effect's
 * frees or after them; both with the frames of their events, ASK 137, with an 'initiator' of MILIA or FUTCH); the Martial Arts' is a single timed one (ASK 136: its effect sets lie where the game has them while the Unite runs).
 * @type {Record<string, { runs: string[], events: number[], ticks?: number[], initiator?: string }[]>}
 */
export const UNITE_EVENT_LISTS = ${JSON.stringify(alternatives)};
`,
);
console.log(
  `${Object.keys(events).length} Unites, ${Object.keys(variants).length} with more than one list`,
);
