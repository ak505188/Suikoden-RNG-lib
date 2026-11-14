// Writes lib/Game/Heap/COVERAGE.md: which enemies and which random-encounter groups the vfxHeap simulator covers, and how well.
// usage: node scripts/heapCoverage.js   (then: npx prettier --write lib/Game/Heap/COVERAGE.md)
//
// Levels per enemy (the highest that holds):
//   3  verified: the enemy is in a recorded oracle (test/helpers/oracleManifest.js, oracleSiren, the Crystal Core ratchet) that the tests replay (layout, HP, menu, casts: 0 wrong known words)
//   2  modelled: the heap events of its moves are in ENEMY_MOVE_EVENTS and its block words in ENEMY_MOVE_WORDS, not verified by an oracle of its own
//   1  events only: ENEMY_MOVE_EVENTS has its moves (or the family's), no words
//   0  nothing: a fight with this enemy leaves the model's words unknown (its casts are flagged uncertain by `uncertainCasts`)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ENEMIES } from '../lib/Game/Bestiary/Enemies.js';
import { AREAS } from '../lib/Game/Bestiary/Areas.js';
import { ENEMY_MOVES, ENEMY_AI } from '../lib/Game/Battle/EnemyAI.js';
import { ENEMY_ATTACK_TIMINGS } from '../lib/Game/Battle/EnemyAttackTimings.js';
import { ENEMY_MOVE_EVENTS } from '../lib/Game/Heap/EnemyMoveEvents.js';
import { ENEMY_MOVE_WORDS } from '../lib/Game/Heap/EnemyMoveWords.js';
import { ORACLES } from '../test/helpers/oracleManifest.js';

/** @type {Map<string, Set<string>>} enemy key -> the groups (as 'A|B|C') it appears in */
const groupsOf = new Map();
/** @type {Map<string, { areas: Set<string> }>} */
const groups = new Map();
for (const area of Object.values(AREAS)) {
  for (const formation of /** @type {(string | null)[][]} */ (area.encounters ?? [])) {
    const key = formation.filter((x) => x !== null).join('|');
    const g = groups.get(key) ?? { areas: new Set() };
    g.areas.add(area.name);
    groups.set(key, g);
    for (const enemy of formation) {
      if (enemy === null) continue;
      if (!groupsOf.has(enemy)) groupsOf.set(enemy, new Set());
      /** @type {Set<string>} */ (groupsOf.get(enemy)).add(key);
    }
  }
}

/** Verified by their own tests (oracleSiren, the Crystal Core ratchet), not by the manifest */
const OTHER_ORACLES = ['SIREN_1', 'SIREN_2', 'CRYSTAL_CORE'];

/** @param {string} key */
function level(key) {
  const oracle = OTHER_ORACLES.includes(key) || ORACLES.some((o) => o.enemies.includes(key));
  const events = ENEMY_MOVE_EVENTS[key];
  const words = ENEMY_MOVE_WORDS[key];
  // (an enemy with a verified oracle and no events of its own runs the generic Attack: the Dwarf)
  if (oracle) return 3;
  if (events && words) return 2;
  if (events) return 1;
  return 0;
}

// scripts/castCoverage.js: the recorded casts of each oracle and how many read a word the simulator cannot give (the metric that matters: every move frees what it allocates, the unknown words lie mostly where no spell allocates)
/** @type {Record<string, { casts: number, unknown: number }>} */
const CAST_COVERAGE = (() => {
  try {
    return JSON.parse(
      fs.readFileSync(
        new URL('../test/fixtures/heap/tables/cast_coverage.json', import.meta.url),
        'utf8',
      ),
    );
  } catch {
    return {};
  }
})();
const castStatsOf = (/** @type {string} */ key) => {
  let casts = 0;
  let unknown = 0;
  for (const o of ORACLES)
    if (o.enemies.includes(key)) {
      const e = CAST_COVERAGE[`${o.name}${o.fast ? '/fast' : ''}`];
      casts += e?.casts ?? 0;
      unknown += e?.unknown ?? 0;
    }
  return { casts, unknown };
};

export const rows = Object.keys(ENEMIES).map((key) => {
  const moves = Object.keys(ENEMY_MOVES).filter((m) => m === key || m.startsWith(`${key}_`));
  return {
    key,
    name: ENEMIES[/** @type {keyof typeof ENEMIES} */ (key)]?.name ?? key,
    groups: groupsOf.get(key)?.size ?? 0,
    ai: ENEMY_AI[/** @type {keyof typeof ENEMY_AI} */ (key)] ? 'custom' : 'default',
    moves,
    timing:
      ENEMY_ATTACK_TIMINGS[/** @type {keyof typeof ENEMY_ATTACK_TIMINGS} */ (key)] !== undefined,
    events: Object.keys(ENEMY_MOVE_EVENTS[key] ?? {}),
    words: Object.keys(ENEMY_MOVE_WORDS[key] ?? {}),
    oracle: ORACLES.filter((o) => o.enemies.includes(key)).map((o) => (o.fast ? 'fast' : 'slow')),
    casts:
      ORACLES.some((o) => o.enemies.includes(key) && (o.casts?.length ?? 0) > 0) ||
      OTHER_ORACLES.includes(key),
    castStats: castStatsOf(key),
    level: level(key),
  };
});

const covered = (/** @type {string} */ key) =>
  key.split('|').every((k) => (rows.find((r) => r.key === k)?.level ?? 0) >= 1);
const fully = (/** @type {string} */ key) =>
  key.split('|').every((k) => (rows.find((r) => r.key === k)?.level ?? 0) >= 3);
const total = groups.size;
const nCovered = [...groups.keys()].filter(covered).length;
const nFully = [...groups.keys()].filter(fully).length;

// the enemies whose recording would complete the most groups (a group needs all its enemies)
/** @param {number} min */
const unlocks = (min) =>
  rows
    .filter((r) => r.level < min && r.groups > 0)
    .map((r) => {
      const completes = [...groups.keys()].filter((g) => {
        const members = g.split('|');
        return (
          members.includes(r.key) &&
          members.every((k) => k === r.key || (rows.find((x) => x.key === k)?.level ?? 0) >= min)
        );
      }).length;
      return { ...r, completes };
    })
    .sort((a, b) => b.completes - a.completes || b.groups - a.groups);

const lines = [
  '# vfxHeap coverage',
  '',
  'Generated by `scripts/heapCoverage.js`; do not edit. Levels: 3 verified by an oracle, 2 events + words, 1 events only, 0 nothing (see the script).',
  '',
  `- enemies: ${rows.length} (${rows.filter((r) => r.groups > 0).length} appear in random encounters), by level: ${[3, 2, 1, 0].map((l) => `L${l} ${rows.filter((r) => r.level === l).length}`).join(', ')}`,
  `- random-encounter groups: ${total}; every enemy at level >= 1: ${nCovered}; every enemy verified (level 3): ${nFully}`,
  `- of the verified enemies, ${rows.filter((r) => r.level === 3 && r.casts).length} also have the five spells' casts verified (the others: rounds only, layout / HP / menu / free memory)`,
  `- recorded spell casts: ${Object.values(CAST_COVERAGE).reduce((n, e) => n + e.casts, 0)}, of which ${Object.values(CAST_COVERAGE).reduce((n, e) => n + e.unknown, 0)} read a word the simulator cannot give (scripts/castCoverage.js); this counts honest gaps only, not wrongness — \`node --test test/heap/oracleGenerality.test.js\` is the check for a known word actually being wrong, and as of 2026-11-14 it fails on ~329 casts (mostly Explosion) that this metric alone would not have caught (COVERAGE_PLAN.md)`,
  `- custom AI (scripted moves): ${rows.filter((r) => r.ai === 'custom').length} enemies; default AI (Attack only): ${rows.filter((r) => r.ai === 'default').length}`,
  '',
  '## Next recordings (the enemy whose oracle completes the most groups first)',
  '',
  '| enemy | level | groups | completes | AI | moves |',
  '|---|---|---|---|---|---|',
  ...unlocks(3)
    .slice(0, 30)
    .map(
      (r) =>
        `| ${r.name} (${r.key}) | ${r.level} | ${r.groups} | ${r.completes} | ${r.ai} | ${r.moves.join(', ') || 'Attack'} |`,
    ),
  '',
  '## Every enemy',
  '',
  '| enemy | LVL | level | groups | AI | scripted moves | events | words | oracle | casts verified | casts reading unknown words |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  ...rows
    .sort((a, b) => b.level - a.level || b.groups - a.groups)
    .map(
      (r) =>
        `| ${r.name} (${r.key}) | ${ENEMIES[/** @type {keyof typeof ENEMIES} */ (r.key)]?.LVL} | ${r.level} | ${r.groups} | ${r.ai} | ${r.moves.join(', ')} | ${r.events.join(', ')} | ${r.words.join(', ')} | ${r.oracle.join(', ')} | ${r.casts ? 'yes' : 'no'} | ${r.castStats.casts ? `${r.castStats.unknown} of ${r.castStats.casts}` : ''} |`,
    ),
  '',
];
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(new URL('../lib/Game/Heap/COVERAGE.md', import.meta.url), lines.join('\n'));
  console.log(lines.slice(0, 8).join('\n'));
}
