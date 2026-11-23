// The provenance of the menu gap (README 7d.1m): for every word of the menu's blocks that the simulator holds unknown and the recording's next prompt has another value for, which of these it is: the previous
// menu block's word at the same offset, unchanged at its address (under a block the round allocated or not), zero, or changed (under a round block or not). Over every oracle's first seed, rounds 1-3.
// usage: [ONLY=<oracle name>] [OUT=<json file>] node scripts/menuGapProvenance.mjs
// @ts-nocheck
import fs from 'node:fs';
import VfxHeap from '../lib/Game/Heap/VfxHeap.js';
import { ORACLES } from '../test/helpers/oracleManifest.js';
import { diffArena } from '../lib/Game/Heap/ArenaDiff.js';
import { startOracle } from '../test/helpers/oracleStart.js';
import { defend } from '../test/helpers/heapScenarios.js';
let ranges = [];
const fo = VfxHeap.prototype.freezeOldMenu;
VfxHeap.prototype.freezeOldMenu = function (r) {
  ranges = [...(r ?? [])];
  return fo.call(this, r);
};
const ROLE = (i) => {
  if (i === 0) return 'object';
  if (i >= 41) return i === 41 ? 'cursor36' : 'stream6000';
  const k = Math.floor((i - 1) / 5),
    j = (i - 1) % 5;
  return `w${k}.${['struct88', 'text', 'attr', 'primA', 'primB'][j]}`;
};
const ROLEG = (i) => {
  if (i === 0) return 'object';
  if (i >= 41) return i === 41 ? 'cursor' : 'stream';
  return ['struct88', 'text', 'attr', 'primA', 'primB'][(i - 1) % 5];
};
const cat = {};
const add = (role, c, n = 1) => {
  const k = role + '|' + c;
  cat[k] = (cat[k] ?? 0) + n;
};
const cover = {};
const perOracle = {};
let total = 0;
const only = process.env.ONLY;
for (const oracle of ORACLES) {
  if (only && oracle.name !== only) continue;
  const seed = (oracle.seeds ?? ['9e3779b1'])[0];
  try {
    const { heap, battle, rng, load, round } = startOracle(oracle, seed);
    for (let r = 1; r <= (oracle.rounds ?? 3); r++) {
      ranges = [];
      round.n = r;
      for (const c of battle.party.combatants.slice(0, 6)) if (c.HP > 0) c.HP = c.stats.HP - 1;
      rng.raw = (parseInt(seed, 16) + r) >>> 0;
      battle.playTurn(Array(6).fill(defend));
      const prev = load(r),
        real = load(r + 1);
      const rep = diffArena(heap, real);
      const dv = new DataView(real.arena.buffer, real.arena.byteOffset),
        pv = new DataView(prev.arena.buffer, prev.arena.byteOffset);
      const prevBlocks = (prev.sidecar.fightMenuFrees ?? []).map((x) =>
        Number(typeof x === 'object' ? (x.address ?? x.addr ?? x[0]) : x),
      );
      const cur = heap.menuBlocks.map((p) => p - 8);
      const byAddr = new Map((rep.blocks ?? []).map((b) => [b.addr, b]));
      cur.forEach((addr, i) => {
        const b = byAddr.get(addr);
        if (!b || !b.counts.gap) return;
        const role =
          b.bytes >= 1000
            ? b.bytes > 12000
              ? 'object 12784'
              : 'stream 6008'
            : b.bytes === 368
              ? 'prim 368'
              : b.bytes === 88 || b.bytes === 96
                ? 'struct/text ' + b.bytes
                : 'text/attr ' + b.bytes;
        const pAddr = prevBlocks[i];
        for (let off = 8; off < b.bytes; off += 4) {
          const a = addr + off;
          const th = dv.getUint32(a - 0x80182000, true);
          const k = heap.state.known.get(a);
          const mine = k ?? heap.state.heap.u32(a);
          if (
            heap.state.known.has(a) ||
            !heap.state.unknown.has(a) ||
            heap.state.partial?.has(a) ||
            mine === th
          )
            continue;
          total++;
          const rg = ranges.find(([lo, hi]) => a >= lo && a < hi);
          let c;
          const pw =
            pAddr !== undefined && pAddr >= 0x80182000
              ? pv.getUint32(pAddr + off - 0x80182000, true)
              : undefined;
          if (pw !== undefined && pw === th)
            c = 'same as previous block word' + (rg ? ' (under a round block)' : '');
          else if (pv.getUint32(a - 0x80182000, true) === th)
            c = 'unchanged at address' + (rg ? ' (under a round block)' : '');
          else if (th === 0) c = 'zero';
          else c = rg ? 'changed, under a round block' : 'changed, no round block';
          add(role, c);
          if (c.startsWith('changed, under')) {
            const sz = rg[1] - rg[0];
            cover[sz] = (cover[sz] ?? 0) + 1;
          }
          perOracle[oracle.name] = perOracle[oracle.name] ?? {};
          perOracle[oracle.name][c] = (perOracle[oracle.name][c] ?? 0) + 1;
        }
      });
    }
  } catch (e) {
    console.error(oracle.name, e.message.slice(0, 100));
  }
}
const cats = [...new Set(Object.keys(cat).map((k) => k.split('|')[1]))];
const roles = [...new Set(Object.keys(cat).map((k) => k.split('|')[0]))];
console.log('total gap words (menu blocks, first seed, rounds):', total);
const sumc = Object.fromEntries(
  cats.map((c) => [c, roles.reduce((s, r) => s + (cat[r + '|' + c] ?? 0), 0)]),
);
for (const c of Object.keys(sumc).sort((a, b) => sumc[b] - sumc[a]))
  console.log(
    String(sumc[c]).padStart(8),
    ((100 * sumc[c]) / total).toFixed(1).padStart(5) + '%',
    c,
  );
console.log('\nby role x category (order below):');
for (const r of roles)
  console.log(r.padEnd(16), cats.map((c) => String(cat[r + '|' + c] ?? 0).padStart(7)).join(' '));
console.log('categories order:', cats.join(' / '));
console.log(
  '\ncovering round-block sizes for changed words:',
  Object.entries(cover)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k, v]) => `${k}B:${v}`)
    .join(' '),
);
fs.writeFileSync(
  process.env.OUT ?? 'menuGapProvenance.json',
  JSON.stringify({ cat, cover, perOracle }),
);
