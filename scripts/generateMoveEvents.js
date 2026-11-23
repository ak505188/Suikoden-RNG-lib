// Writes lib/Game/Heap/GeneratedMoveEvents.js from the agent's per-enemy extractor output (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask47_<enemy>.json, ASK 47):
// per move type its variants as the simulator's event lists (positive = allocation size, -k = the free of the k-th allocation), tick groups [relative tick, count] and the
// number of trailing events that come after the round's menu rebuild (late frees), plus the first-allocation offsets of the rounds.
// usage: node scripts/generateMoveEvents.js [<Suikoden-Bizhawk-HUD>/enemy_profiles/vfx_effects]   then: npx prettier --write lib/Game/Heap/GeneratedMoveEvents.js
import fs from 'node:fs';
import { HUD } from './hud.js';

const DIR = process.argv[2] ?? `${HUD}/enemy_profiles/vfx_effects`;

/**
 * @typedef {[number, number, string]} AgentEvent [relative tick, +size | -(1-based allocation index), return address]
 * @typedef {{ events: number[], groups: [number, number][], late: number, parties: string[], count: number }} Variant
 */

/** @param {AgentEvent[]} events @returns {{ events: number[], groups: [number, number][] }} */
function pack(events) {
  /** @type {[number, number][]} */
  const groups = [];
  // (a group is one tick's run of allocations or of frees: the game's frame allocates and frees in turns, and a mixed group would hide the order of the two)
  let before = 0;
  for (const [tick, value] of events) {
    const last = groups[groups.length - 1];
    if (last && last[0] === tick && Math.sign(value) === before) last[1]++;
    else groups.push([tick, 1]);
    before = Math.sign(value);
  }
  return { events: events.map((e) => e[1]), groups };
}

// scripts/labelMoveTypes.js: the move the simulator's AI chose per recorded round, which names the variants (the extractor's names are the footprint's guess)
const LABELS = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('./data/moveLabels.json', import.meta.url), 'utf8'));
  } catch {
    return {};
  }
})();

/**
 * The extractor's types regrouped by the label of their rounds: each (type, variant) goes to the type of its label (the extractor's name where its rounds have none or disagree).
 * @param {string} name @param {any} data @returns {{ types: any[], rounds: any[] }}
 */
function relabel(name, data) {
  const labels = LABELS[name];
  if (!labels) return { types: data.move_types, rounds: data.rounds };
  /** @type {any[]} */
  const types = [];
  /** @type {Map<string, number>} */
  const variantIndex = new Map();
  const rounds = data.rounds.flatMap((/** @type {any} */ r) => {
    const t = data.move_types.find((/** @type {any} */ x) => x.id === r.move_type);
    const labelled = labels[`${r.party}/${String(r.file).slice(-8)}/${r.round}`];
    // (a round the simulator has no move for: the castle Neclord's scripted opening, Viktor's special with a Wind in one extractor type, is the hand tables' ViktorSpecial and Wind)
    if (labelled === undefined && UNLABELLED_ROUNDS_DROPPED.has(name)) return [];
    const label = labelled ?? /** @type {string} */ (t.name);
    let target = types.find((x) => x.origin === t.id && x.name === label);
    if (!target) {
      target = { ...t, id: types.length, name: label, samples: 0, variants: [], origin: t.id };
      types.push(target);
    }
    // (a variant whose rounds carry two labels is copied: the same events, each label's own rounds)
    const key = `${target.id}|${r.variant}`;
    let vi = variantIndex.get(key);
    if (vi === undefined) {
      vi = target.variants.length;
      variantIndex.set(key, vi);
      target.variants.push({ ...t.variants[r.variant], count: 0, parties: [] });
    }
    const variant = target.variants[vi];
    variant.count++;
    target.samples++;
    if (!variant.parties.includes(r.party)) variant.parties.push(r.party);
    return [{ ...r, move_type: target.id, variant: vi }];
  });
  return { types, rounds };
}

/**
 * The packages that mix several monster kinds in one group (ASK 49: three Kobolds and a Kobold Mage): the kind to split out and whether the events no slot owns (the Special's own effect objects) are its.
 * The split keeps the events of the kind's slots (the enemies' slots in ascending order are the package's `enemy_keys` in order), renumbers the frees, and drops the types in which the kind did nothing; the other
 * kinds' moves are in their own packages (the Kobold's Attack: kobold_sword).
 */
/** @type {Record<string, { kind: string, unowned: boolean, name?: string }>} */
const SPLIT = {
  kobold_mage: { kind: 'KOBOLD_MAGE', unowned: true },
  // (the Whip Master's only move in 36 rounds, the lib's AI chooses its Command every round: the three Hell Hounds' attacks, whose effect blocks no slot owns)
  whip_master: { kind: 'WHIP_MASTER', unowned: true, name: 'Command' },
  // (the Beast Commander's Command, the only move of the 36 rounds: the three Killer Rabbits strike at once and their effect blocks no slot owns)
  killer_rabbit: { kind: 'BEAST_COMMANDER', unowned: true, name: 'Command' },
  // (the Whip Wolf's Command with three Hell Hounds, ASK 141: the Whip Master's, three hit sparks at once freed 21 later; the hounds' own attacks are not seen as moves)
  whip_wolf: { kind: 'WHIP_WOLF', unowned: true, name: 'Command' },
  // (Ekidonna's Special, the extractor's BreathWind of 57 / 60 allocations, labelled to her slot 10 throughout: the 51 of her own; the Imperial Guards' attacks are the generic spark)
  ekidonna: { kind: 'EKIDONNA', unowned: false, name: 'Special' },
  // (the Holly Spirit's own slot: the two Holly Boys are removed in round 1 and nothing else acts after; holly_spirit is the same recording under another name)
  holly_boy_2: { kind: 'HOLLY_SPIRIT', unowned: false },
};

/**
 * The extractor's types reduced to one kind's own events.
 * @param {any[]} types @param {any[]} rounds @param {string[]} keys @param {{ kind: string, unowned: boolean, name?: string }} split
 */
function splitKind(types, rounds, keys, split) {
  const slotSets = rounds.map((/** @type {{ slots: number[] }} */ r) =>
    [...r.slots].sort((a, b) => a - b),
  );
  const slots = slotSets[0].filter((_, i) => keys[i] === split.kind);
  /** @param {[number, number, string][]} events @param {(number | null)[]} owner */
  const mine = (events, owner) => {
    /** @type {Map<number, number>} */
    const renumber = new Map();
    /** @type {[number, number, string][]} */
    const out = [];
    let n = 0;
    let global = 0;
    events.forEach(([tick, value, ra], i) => {
      const slot = owner[i];
      const own = slot === null ? split.unowned : slots.includes(slot);
      if (value > 0) {
        global++;
        if (!own) return;
        renumber.set(global, renumber.size + 1);
        out.push([tick, value, ra]);
        n++;
      } else if (own && renumber.has(-value)) {
        out.push([tick, -(renumber.get(-value) ?? 0), ra]);
      }
    });
    return n > 0 ? out : [];
  };
  return types
    .map((/** @type {any} */ t) => {
      const variants = t.variants
        .map((/** @type {any} */ v) => ({
          ...v,
          events: mine(v.events, v.event_slots),
          late_frees: [],
        }))
        .filter((/** @type {{ events: unknown[] }} */ v) => v.events.length > 0);
      return { ...t, name: split.name ?? t.name, variants, signature: [] };
    })
    .filter((/** @type {{ variants: unknown[] }} */ t) => t.variants.length > 0);
}

// the packages whose only move the simulator names otherwise than the extractor's footprint guess (the Sunshine King's one move in 36 rounds is an area spell the extractor calls Attack; the Ghost Armor's is the Devil Armor's multi-hit, the extractor's AttackHit)
/** @type {Record<string, string>} */
const RENAME = { sunshine_king: 'Sunshine', ghost_armor: 'Ghost Spirits' };

// the packages whose enemy the extractor names by its own table, where the simulator has two (the Warrior's Village Neclord, Lv55 hp 10000, is NECLORD_L; the castle's hp 7500 one is NECLORD)
/** @type {Record<string, string>} */
const ENEMY_KEY = { neclord_hp10000: 'NECLORD_L' };

// the packages whose rounds the labels do not cover are left out of the tables rather than kept under the extractor's name (the castle Neclord's opening round)
const UNLABELLED_ROUNDS_DROPPED = new Set(['neclord_hp7500']);

/** @type {Record<string, { enemyKeys: string[], rounds: { party: string, round: number, start_offset: number | null, first_idx: number, ticks: number, frames: number, move_type: number, variant: number }[], types: { id: number, name: string, slot: number | null, samples: number, signature: number[], variants: Variant[] }[] }>} */
const out = {};
// packages whose oracle does not replay yet (their tables would feed the derived ones): the Holly Boys' flee (ASK 140: the effect differs by whether other Holly Boys remain; the lib's AI makes two flee in round 1 where the recording has hit sets, and the fights end early), the others are open (COVERAGE_PLAN.md)
// (and the N party's packages of ASK 52: oracles only, their moves are the L party's tables')
// (and the Veteran Soldiers' bow, whose three overlapping shots the extractor's types hold together: its shot is hand-written in EnemyMoveEvents.js, its words are built per shot by generateMoveWords.js; the Slasher Rabbits likewise, six actions in every type: Leap and Attack are hand-written, their words unknown)
const EXCLUDE = new Set([
  'holly_boy_1',
  'holly_spirit',
  'banshee_n',
  'devil_armor_n',
  'veteran_soldier_bow',
  'slasher_rabbit',
]);
/** @type {string[]} */
const skipped = [];
for (const file of fs.readdirSync(DIR).filter((f) => /^ask47_.*\.json$/.test(f))) {
  const name = file.slice(6, -5);
  if (EXCLUDE.has(name)) continue;
  const raw = JSON.parse(fs.readFileSync(`${DIR}/${file}`, 'utf8'));
  const data = { ...raw, ...relabel(name, raw) };
  data.move_types = data.types.map((/** @type {any} */ t) => ({
    ...t,
    name: RENAME[name] ?? t.name,
  }));
  if (SPLIT[name]) {
    data.move_types = splitKind(data.move_types, data.rounds, data.enemy_keys, SPLIT[name]);
    data.enemy_keys = [SPLIT[name].kind];
  }
  if (ENEMY_KEY[name]) data.enemy_keys = data.enemy_keys.map(() => ENEMY_KEY[name]);
  // (a package of several kinds that SPLIT does not split is of no use: deriveMoveTables and generateMoveWords skip it, a group of different kinds needs the extractor's slot split, and it is a third of the file)
  if (new Set(data.enemy_keys).size !== 1) {
    skipped.push(name);
    continue;
  }
  out[name] = {
    enemyKeys: data.enemy_keys,
    rounds: data.rounds.map((/** @type {Record<string, number | string | null>} */ r) => ({
      party: r.party,
      round: r.round,
      start_offset: r.start_offset,
      first_idx: r.first_idx,
      ticks: r.ticks,
      frames: r.frames,
      move_type: r.move_type,
      variant: r.variant,
    })),
    // (the extractor pads the Holly Boys' flee effect, which ends the fight, with 150 empty events after its 38 real ones: the padding is cut; a variant that still has an empty event in it is left out)
    types: data.move_types
      .map((/** @type {any} */ t) => ({
        ...t,
        variants: t.variants
          .map((/** @type {{ events: AgentEvent[] }} */ v) => {
            let end = v.events.length;
            while (end > 0 && v.events[end - 1][1] === 0) end--;
            return { ...v, events: v.events.slice(0, end) };
          })
          .filter((/** @type {{ events: AgentEvent[] }} */ v) => v.events.every((e) => e[1] !== 0)),
      }))
      .filter((/** @type {{ variants: unknown[] }} */ t) => t.variants.length > 0)
      .map(
        (
          /** @type {{ id: number, name: string, slot: number | null, samples: number, signature: [number, string][], variants: { events: AgentEvent[], late_frees?: AgentEvent[], parties: string[], count: number }[] }} */ t,
        ) => ({
          id: t.id,
          name: t.name,
          slot: t.slot,
          samples: t.samples,
          signature: t.signature.map((s) => s[0]),
          variants: t.variants.map((v) => {
            const late = v.late_frees ?? [];
            return {
              ...pack([...v.events, ...late]),
              late: late.length,
              parties: v.parties,
              count: v.count,
            };
          }),
        }),
      ),
  };
}
fs.writeFileSync(
  new URL('../lib/Game/Heap/GeneratedMoveEvents.js', import.meta.url),
  `/**
 * The heap events of the enemy moves recorded so far, in the simulator's format, straight from the extractor (ASK 47; generated by scripts/generateMoveEvents.js: do not edit).
 * enemy file name -> { rounds: the recorded rounds' timing, types: the move types (signature = the allocation sizes) with their variants (events, tick groups, trailing late frees) }
 * @type {Record<string, { enemyKeys: string[], rounds: { party: string, round: number, start_offset: number | null, first_idx: number, ticks: number, frames: number, move_type: number, variant: number }[], types: { id: number, name: string, slot: number | null, samples: number, signature: number[], variants: { events: number[], groups: [number, number][], late: number, parties: string[], count: number }[] }[] }>}
 */
export const GENERATED_MOVE_EVENTS = ${JSON.stringify(out)};
`,
);
console.log(
  `${Object.keys(out).length} packages written; skipped (several kinds, no SPLIT): ${skipped.join(', ') || 'none'}`,
);
