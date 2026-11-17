// Generates lib/Game/Heap/SparkFormations.js from the RE agent's formations_v10.json (Suikoden-Bizhawk-HUD, ASK 101: scripts/python/ExtractFormations.py, static over the v1.0 disc,
// checked live on 36 formations) and formation_slots_live_v10.json (the measured start offset k of the loader's template slots): for every formation of lib/Game/Bestiary/Areas.js that
// matches a group of the extracted encounter blocks, the actor home of each slot and the effect template's sprite slot and clut, and the hit point of each monster.
// Run from the repo root: node scripts/generateSparkFormations.js && node_modules/.bin/prettier --write lib/Game/Heap/SparkFormations.js
import fs from 'node:fs';
import { AREAS } from '../lib/Game/Bestiary/Areas.js';
import { ENEMIES } from '../lib/Game/Bestiary/Enemies.js';

const DIR = '../Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/';
const F = JSON.parse(fs.readFileSync(DIR + 'formations_v10.json', 'utf8'));
const LIVE = JSON.parse(fs.readFileSync(DIR + 'formation_slots_live_v10.json', 'utf8'));
/** the measured start offset k by block id ("region_area", or "WMregion") */
const K = new Map(
  LIVE.map((/** @type {any} */ e) => {
    const [, r, a] = /** @type {string[]} */ (e.name.match(/^S_(\d+)_(\w+)$/));
    return [a === 'wm' ? `WM${r}` : `${r}_${a}`, e.k];
  }),
);
/** the one formation whose effect clut breaks the rule (the effect clut 9 where it gives 8, ASK 101) */
const CLUT_EXCEPTION = new Set(['3_3']);
const blocks = [
  ...F.areas.map((/** @type {any} */ a) => ({ ...a, id: `${a.region}_${a.area}` })),
  ...F.worldMapBlocks.map((/** @type {any} */ a) => ({ ...a, id: `WM${a.region}` })),
];
/** @param {any} m the extractor's monster */
const monsterSig = (m) => `${m.level}/${m.hp}/${m.flags26}`;
/** @param {string} key */
const enemySig = (key) => {
  const e = /** @type {any} */ (ENEMIES)[key];
  return e ? `${e.LVL}/${e.stats.HP}/${e.speciesFlags}` : '?';
};

/** @type {Record<string, { homes: (number[] | null)[], slot: number | null, clut: number | null }>} */
const formations = {};
/** @type {Map<string, Set<string>>} */
const hitPoints = new Map();
let seen = 0;
for (const area of /** @type {import('../lib/Game/Bestiary/Areas.js').Area[]} */ (
  Object.values(AREAS)
))
  for (const formation of [...area.encounters, ...(area.scripted ?? [])]) {
    seen++;
    const slots = [...formation];
    while (slots.length > 0 && slots[slots.length - 1] === null) slots.pop();
    const name = slots.map((k) => k ?? '-').join(',');
    /** @type {{ homes: (number[] | null)[], slot: number | null, clut: number | null, hits: [string, number[]][] }[]} */
    const found = [];
    for (const b of blocks)
      for (const g of b.groups) {
        const fits = Array.from({ length: 6 }, (_, i) => {
          const key = slots[i] ?? null;
          const id = g.ids[i] ?? 0;
          if ((key === null) !== (id === 0)) return false;
          return key === null || monsterSig(b.monsters[id] ?? {}) === enemySig(key);
        }).every(Boolean);
        if (!fits) continue;
        const homes = g.homes.map((/** @type {any} */ h) =>
          h ? [h.xyz[0], h.xyz[1], h.xyz[2]] : null,
        );
        // (the loader's templates: distinct ones in position order, each W columns wide, from slot 13 + k, clut 6 upwards; the effect's after the last)
        const k = K.get(b.id);
        const seenTemplates = [];
        for (const id of g.ids)
          if (id && !seenTemplates.some((t) => t.address === b.monsters[id].template.address))
            seenTemplates.push(b.monsters[id].template);
        const width = seenTemplates.reduce((n, t) => n + t.W, 0);
        found.push({
          homes,
          slot: k === undefined ? null : 13 + k + width,
          clut: k === undefined || CLUT_EXCEPTION.has(b.id) ? null : 6 + seenTemplates.length,
          hits: slots.flatMap((key, i) =>
            key === null ? [] : [[key, b.monsters[g.ids[i]].hit?.hitPoint ?? []]],
          ),
        });
      }
    if (found.length === 0) continue;
    const same = (/** @type {any} */ f) =>
      JSON.stringify(f.homes) === JSON.stringify(found[0].homes);
    // (blocks that disagree on the homes leave the formation out; on the slot or the clut, that value out)
    if (!found.every(same)) continue;
    formations[name] = {
      homes: found[0].homes,
      slot: found.every((f) => f.slot === found[0].slot) ? found[0].slot : null,
      clut: found.every((f) => f.clut === found[0].clut) ? found[0].clut : null,
    };
    for (const f of found)
      for (const [key, hit] of f.hits)
        if (hit.length === 2)
          (hitPoints.get(key) ?? hitPoints.set(key, new Set()).get(key))?.add(hit.join(','));
  }
const hits = [...hitPoints]
  .filter(([, v]) => v.size === 1)
  .map(([k, v]) => `  ${k}: [${[...v][0]}],`)
  .sort();
const rows = Object.entries(formations)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(
    ([name, f]) =>
      `  '${name}': { homes: ${JSON.stringify(f.homes)}, slot: ${f.slot}, clut: ${f.clut} },`,
  );
fs.writeFileSync(
  new URL('../lib/Game/Heap/SparkFormations.js', import.meta.url),
  `/**
 * The party hit spark's per-fight inputs for the formations of lib/Game/Bestiary/Areas.js (Suikoden-Bizhawk-HUD ASK 100 / 101, static over the v1.0 disc, 36 formations checked live):
 * the actor home [x, y, z] of each formation slot (null: empty; x already minus 0x80, z minus 10 for the hovering species' record flag), and the sprite slot and clut the loader gives the
 * effect's template (the last monster template's slot + its width, the last clut + 1; null when the area's start offset k was not measured, or its clut exception). Generated by
 * scripts/generateSparkFormations.js; do not edit.
 * @type {Record<string, { homes: (number[] | null)[], slot: number | null, clut: number | null }>}
 */
export const SPARK_FORMATIONS = {
${rows.join('\n')}
};

/**
 * The hit point of the party's spark on each monster (its sprite list at the damage tick: the list's bytes 6, 7 minus 4, 5), for the monsters whose every extracted record agrees.
 * @type {Record<string, [number, number]>}
 */
export const SPARK_MONSTER_HIT_POINTS = {
${hits.join('\n')}
};
`,
);
console.log(
  `${Object.keys(formations).length} of ${seen} formations, ${hits.length} hit points (of ${hitPoints.size})`,
);
