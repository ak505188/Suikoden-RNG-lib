// Sets the gap ceilings of the named imported oracles (test/fixtures/heap/tables/oracles.json) to what their rounds measure now: the most unknown words in free memory and in the menu after any of the
// rounds the oracle test plays (importOracle.js starts them loose: free 100, menu 6000). A ceiling that is exceeded later is a regression in what the model knows.
// usage: node scripts/tightenOracleGaps.mjs <oracle name> [<oracle name> ...]   then: npx prettier --write test/fixtures/heap/tables/oracles.json
import fs from 'node:fs';
import { diffArena } from '../lib/Game/Heap/ArenaDiff.js';
import { ORACLES } from '../test/helpers/oracleManifest.js';
import { startOracle } from '../test/helpers/oracleStart.js';
import { defend } from '../test/helpers/heapScenarios.js';

const names = new Set(process.argv.slice(2));
if (names.size === 0) {
  console.error('usage: node scripts/tightenOracleGaps.mjs <oracle name> ...');
  process.exit(1);
}
const FILE = new URL('../test/fixtures/heap/tables/oracles.json', import.meta.url);
/** @type {{ name: string, fast?: boolean, gap: { free: number, menu: number } }[]} */
const registry = JSON.parse(fs.readFileSync(FILE, 'utf8'));
for (const oracle of ORACLES.filter((o) => names.has(o.name))) {
  let free = 0;
  let menu = 0;
  let wrong = 0;
  for (const seed of oracle.seeds ?? ['9e3779b1', '3c6ef362', 'daa66d13']) {
    const { heap, battle, rng, load, round } = startOracle(oracle, seed);
    for (let r = 1; r <= (oracle.rounds ?? 3); r++) {
      round.n = r;
      for (const c of battle.party.combatants.slice(0, 6)) if (c.HP > 0) c.HP = c.stats.HP - 1;
      rng.raw = (parseInt(seed, 16) + r) >>> 0;
      battle.playTurn(Array(6).fill(defend));
      const report = diffArena(heap, load(r + 1));
      free = Math.max(free, report.byKind.free.gap);
      menu = Math.max(menu, report.byKind.menu.gap);
      wrong += report.byKind.free.wrong + report.byKind.menu.wrong + report.layoutDiffers;
    }
  }
  const entry = registry.find((e) => e.name === oracle.name && !!e.fast === !!oracle.fast);
  if (entry) entry.gap = { free, menu };
  console.log(
    `${oracle.name}${oracle.fast ? '/fast' : ''}: free ${free}, menu ${menu}${wrong ? `, ${wrong} WRONG words or layout differences` : ''}`,
  );
}
fs.writeFileSync(FILE, JSON.stringify(registry, null, 2) + '\n');
