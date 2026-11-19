// Finds the move-table words that the recorded oracles contradict: the words of ENEMY_MOVE_WORDS (generated from the agent's per-allocation tables, `const` over only a few samples) that the simulator claims
// known and the recording of the next prompt has another value for, in the oracle packages of the named oracles (both parties, every seed, every round the oracle test plays). They are written to
// scripts/data/moveWordDrops.json ("ENEMY.move": [[allocation index, byte offset], ...]), which scripts/generateMoveWords.js leaves out of the tables: a word that differs between the recorded rounds is not constant.
// usage: node scripts/calibrateMoveWords.mjs <oracle name> [<oracle name> ...]   then: node scripts/generateMoveWords.js && npx prettier --write lib/Game/Heap/EnemyMoveWords.js
import fs from 'node:fs';
import VfxHeap from '../lib/Game/Heap/VfxHeap.js';
import { ENEMY_MOVE_WORDS } from '../lib/Game/Heap/EnemyMoveWords.js';
import { diffArena } from '../lib/Game/Heap/ArenaDiff.js';
import { ORACLES } from '../test/helpers/oracleManifest.js';
import { startOracle } from '../test/helpers/oracleStart.js';
import { defend } from '../test/helpers/heapScenarios.js';

const names = new Set(process.argv.slice(2));
if (names.size === 0) {
  console.error('usage: node scripts/calibrateMoveWords.mjs <oracle name> ...');
  process.exit(1);
}
const FILE = new URL('./data/moveWordDrops.json', import.meta.url);
/** @type {Record<string, [number, number][]>} */
const drops = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};

/** @type {Map<unknown, string>} the table of each move by identity */
const tableName = new Map();
for (const [enemy, moves] of Object.entries(ENEMY_MOVE_WORDS))
  for (const [move, table] of Object.entries(moves)) tableName.set(table, `${enemy}.${move}`);

/** @type {Map<number, [string, number, number]>} the table entry behind each address the round's tables gave a word */
let origins = new Map();
const applyMoveWords = VfxHeap.prototype.applyMoveWords;
VfxHeap.prototype.applyMoveWords = function (table, ptrs, ...rest) {
  const name = tableName.get(table);
  if (name && Array.isArray(table))
    for (const [index, words] of table) {
      const ptr = ptrs[index];
      if (ptr === null || ptr === undefined) continue;
      for (const [offset] of words) origins.set(ptr + offset, [name, index, offset]);
    }
  return applyMoveWords.call(this, table, ptrs, ...rest);
};
const roundStart = VfxHeap.prototype.roundStart;
VfxHeap.prototype.roundStart = function () {
  origins = new Map();
  return roundStart.call(this);
};

let added = 0;
for (const oracle of ORACLES.filter((o) => names.has(o.name))) {
  for (const seed of oracle.seeds ?? ['9e3779b1', '3c6ef362', 'daa66d13']) {
    const { heap, battle, rng, load, round } = startOracle(oracle, seed);
    for (let r = 1; r <= (oracle.rounds ?? 3); r++) {
      round.n = r;
      for (const c of battle.party.combatants.slice(0, 6)) if (c.HP > 0) c.HP = c.stats.HP - 1;
      rng.raw = (parseInt(seed, 16) + r) >>> 0;
      battle.playTurn(Array(6).fill(defend));
      const report = diffArena(heap, load(r + 1));
      for (const a of report.wrongWords) {
        const origin = origins.get(a);
        if (!origin || !heap.moveTableWords.has(a)) continue;
        const [name, index, offset] = origin;
        const list = (drops[name] ??= []);
        if (!list.some(([i, o]) => i === index && o === offset)) {
          list.push([index, offset]);
          added++;
        }
      }
    }
  }
}
for (const list of Object.values(drops)) list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
fs.writeFileSync(FILE, JSON.stringify(drops, null, 1) + '\n');
console.log(
  `${added} words added; ${Object.entries(drops)
    .map(([k, v]) => `${k}: ${v.length}`)
    .join(', ')}`,
);
