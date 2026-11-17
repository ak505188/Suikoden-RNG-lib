import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  hitSparkWords,
  SINGLE_FIGHT_CAMERA,
  SPARK_HIT_POINTS,
} from '../../lib/Game/Heap/HitSpark.js';

// Viktor's hit spark on a monster other than Neclord (ASK 98 / 99): the header and both packet arrays, from the target's position, its hit point and the single-monster fight's camera.
// The recording is the arena 18 ticks after the spawn, the frame before the free: the header's depth word is one higher than at the free (the free takes one off).
const recorded = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/ask98/spark_words_ask98.json', import.meta.url),
    'utf8',
  ),
);
/** @type {[string, string, number[], number][]} */
const CASES = [
  ['Kobold', 'KOBOLD_SWORD', [-88, 0, 0], 16],
  ['Banshee', 'BANSHEE', [-128, 0, 0], 17],
  ['Clay Doll', 'CLAY_DOLL', [-128, 0, 0], 17],
  ['Wyvern', 'WYVERN', [-128, 0, 2], 17],
];
const hex = (/** @type {string} */ s) => parseInt(s, 16) >>> 0;

describe('the hit spark on a single-monster fight target', () => {
  for (const [name, key, home, tableSlot] of CASES)
    for (const buffer of [0, 1])
      it(`${name} (buffer ${buffer}): every given word is the recorded one`, () => {
        const r = recorded[name];
        const header = 0x80190000;
        const arrays = /** @type {[number, number]} */ ([0x801a0000, 0x801a1000]);
        const table = hitSparkWords({
          target: {
            home,
            tableSlot,
            hitPoint: SPARK_HIT_POINTS[key],
            camera: SINGLE_FIGHT_CAMERA,
          },
          buffer,
          header,
          arrays,
          blocks: [0, 1, 2],
        });
        const real = [r.header52, r.array0_80, r.array1_80].map((/** @type {string[]} */ w) =>
          w.map(hex),
        );
        let n = 0;
        for (const [block, words] of table)
          for (const [offset, word] of words) {
            const w = real[block][offset / 4];
            // (the pointers to the arrays are this test's, and the depth word's low half is one lower at the free; the arrays' links lie in the recorded buckets)
            if (block === 0 && (offset === 12 || offset >= 40)) {
              if (offset === 12) assert.equal(word >>> 16, w >>> 16);
              if (offset === 12) assert.equal((word & 0xffff) + 1, w & 0xffff, 'depth');
              continue;
            }
            assert.equal(word, w, `${name}: block ${block} +${offset}`);
            n++;
          }
        assert.ok(n >= 30, `${n} words compared`);
      });
});
