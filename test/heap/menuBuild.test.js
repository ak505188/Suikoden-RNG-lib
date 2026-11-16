import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VfxHeap, readHeapDump } from '../../heap.js';
import { menuBuildWrites, menuParamsFromArena } from '../../lib/Game/Heap/MenuBuild.js';

// The Fight menu build (MenuBuild.js: the bits it writes in the 44 blocks, for any party and enemy count) against the recorded menus: every bit it writes equals the arena's, except the
// bytes the menu handlers change after the build (the window counters, the text of windows 0-2, the cursor) and, at the preconfirm dumps, the opened windows 5 and 6.
const DIR = new URL('../fixtures/heap/', import.meta.url);
const stem = (/** @type {string} */ name) => new URL(name, DIR).pathname;

/** @type {[string, number, number][]} fixture, party size, enemies */
const CASES = [
  ['crystal_core_L-fire_r1_prompt', 6, 1],
  ['crystal_core_L-fire-slow_r1_prompt', 6, 1],
  ['magicians_island_g1_preconfirm', 5, 4],
  ['magicians_island_g2_preconfirm', 5, 6],
  ['magicians_island_g3_preconfirm', 5, 5],
  ['magicians_island_g4_preconfirm', 5, 2],
];

for (const [name, party, enemies] of CASES)
  test(`${name}: the build's bits match the arena (${party} members, ${enemies} enemies)`, async () => {
    const dump = await readHeapDump(stem(name));
    const heap = new VfxHeap(dump, { party: 'none', index: 0 });
    const mb = heap.menuBlocks;
    assert.equal(mb.length, 44);
    // (the destroy order -> the allocation order)
    const P = Array(44).fill(0);
    P[0] = mb[41];
    for (let k = 0; k < 8; k++) {
      P[1 + 5 * k] = mb[5 * k + 4];
      P[2 + 5 * k] = mb[5 * k];
      P[3 + 5 * k] = mb[5 * k + 1];
      P[4 + 5 * k] = mb[5 * k + 2];
      P[5 + 5 * k] = mb[5 * k + 3];
    }
    P[41] = mb[40];
    P[42] = mb[42];
    P[43] = mb[43];
    const params = menuParamsFromArena(dump.arena, dump.menuState);
    assert.equal(params.partyList.length, party);
    assert.equal(params.enemies, enemies);
    const writes = menuBuildWrites(P, params);
    const size = (/** @type {number} */ i) => (heap.state.heap.u32(P[i] - 4) - 1) * 8;
    const blockOf = (/** @type {number} */ a) => P.findIndex((p, i) => a >= p && a < p + size(i));
    let unexplained = 0;
    let checked = 0;
    for (const [a, [mask, value]] of writes) {
      checked++;
      if (((dump.arena[a - 0x80182000] ^ value) & mask) === 0) continue;
      const i = blockOf(a);
      const off = a - P[i];
      const runtime =
        (i === 0 && off === 4) ||
        ([1, 6, 11].includes(i) && [2, 3, 0x13, 0x20, 0x21].includes(off)) ||
        [2, 7, 12, 3, 8, 13].includes(i) ||
        (i === 41 && [1, 5, 0x1a].includes(off)) ||
        // (the opened windows 5 and 6 at the preconfirm dump)
        ([31, 32].includes(i) && name.endsWith('preconfirm'));
      if (!runtime) unexplained++;
    }
    assert.ok(checked > 8900, `${checked} bytes`);
    assert.equal(unexplained, 0);
  });
