// Writes test/fixtures/heap/tables/drawIndices.json: the draw index at the first frame of every recorded round (`F1 idx N` under each ROUND line of the agent's rounds files) of every oracle the
// registry lists, which test/heap/drawIndex.test.js checks the simulator's index against. An entry whose rounds file is not found keeps what the file had.
// usage: node scripts/exportDrawIndices.js        (run again after importing a package: scripts/importPackage.sh does)
import fs from 'node:fs';
import { HUD } from './hud.js';
import { ORACLES } from '../test/helpers/oracleManifest.js';
import { PARTY_TAGS } from '../test/helpers/oracleStart.js';

const OUT = new URL('../test/fixtures/heap/tables/drawIndices.json', import.meta.url);
/** @type {Record<string, number[]>} */
const table = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const dirs = [
  `${HUD}/enemy_profiles/vfx_effects/oracle_gen`,
  ...fs
    .readdirSync(`${HUD}/enemy_profiles/vfx_effects`)
    .filter((d) => /^ask\d+$/.test(d))
    .map((d) => `${HUD}/enemy_profiles/vfx_effects/${d}/oracle_gen`),
];
let written = 0;
for (const oracle of ORACLES) {
  const tag = PARTY_TAGS[oracle.party ?? 'L'][oracle.fast ? 'fast' : 'slow'];
  for (const seed of oracle.seeds ?? ['9e3779b1', '3c6ef362', 'daa66d13']) {
    const file = dirs
      .map((d) => `${d}/${oracle.name}_${tag}_${seed}_rounds.txt`)
      .find((f) => fs.existsSync(f));
    if (!file) continue;
    /** @type {number[]} */
    const idx = [];
    let roundLines = 0;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (line.startsWith('ROUND ')) roundLines++;
      const m = /^ {2}F1 idx (\d+)/.exec(line);
      if (m) idx.push(Number(m[1]));
    }
    // (every round must have its own F1 line, or the index list would shift against the rounds)
    if (idx.length !== roundLines)
      throw new Error(`${file}: ${roundLines} ROUND lines but ${idx.length} F1 idx lines`);
    table[`${oracle.name}|${tag}|${seed}`] = idx;
    written++;
  }
}
const sorted = Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : 1)));
fs.writeFileSync(OUT, JSON.stringify(sorted) + '\n');
console.log(`${written} runs, ${Object.keys(sorted).length} in the table`);
