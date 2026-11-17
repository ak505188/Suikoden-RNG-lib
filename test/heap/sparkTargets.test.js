import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import { loadHeapDump } from '../helpers/heapAfterMoves.js';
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
            clutRow: 7,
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

describe("the heap's party hit spark on a monster of the fight's formation (ASK 101: homes and slots from the extractor)", () => {
  const VIKTOR = 35;
  /** the heap of a fight, and the words the first Viktor hit's spark would give for the recorded allocations */
  const sparkWords = (
    /** @type {{ key: string, position: number }[]} */ enemies,
    /** @type {string} */ enemyKey,
    /** @type {number} */ position,
    crit = false,
  ) => {
    const heap = new VfxHeap(loadHeapDump('crystal_core_L-fire-slow_r1_prompt'), {
      route: 'Free Will',
      party: 'L-fire-slow',
      index: 0,
    });
    heap.setFormation(enemies);
    heap.partyHit({
      member: 1,
      enemyKey,
      character: 'VIKTOR',
      rosterId: VIKTOR,
      position,
      crit,
      start: 0,
      tick: 46,
    });
    const words = /** @type {any} */ (heap.pendingMoves[0].words);
    return /** @type {[number, [number, number][]][] | undefined} */ (
      words?.([0x80190000, 0x801a0000, 0x801a1000], new Map())
    );
  };
  for (const [
    name,
    key,
    enemies,
    position,
  ] of /** @type {[string, string, { key: string, position: number }[], number][]} */ ([
    ['Kobold', 'KOBOLD_SWORD', [{ key: 'KOBOLD_SWORD', position: 1 }], 1],
    ['Banshee', 'BANSHEE', [{ key: 'BANSHEE', position: 2 }], 2],
    ['Clay Doll', 'CLAY_DOLL', [{ key: 'CLAY_DOLL', position: 2 }], 2],
  ]))
    it(`${name}: the header's position and the arrays' quads are the recorded ones, from the formation`, () => {
      const words = sparkWords(enemies, key, position);
      assert.ok(words, 'words are given');
      const r = recorded[name];
      const header = Object.fromEntries(/** @type {[number, number][]} */ (words[0][1]));
      assert.equal(header[8], hex(r.header52[2]), 'header w2');
      const a0 = Object.fromEntries(/** @type {[number, number][]} */ (words[1][1]));
      for (const [i, w] of /** @type {string[]} */ (r.array0_80).entries())
        if (![0, 7, 9, 17, 19].includes(i) && a0[4 * i] !== undefined)
          assert.equal(a0[4 * i], hex(w), `array 0 word ${i}`);
      // (the sprite slot's words are given: the fight's slot is known)
      assert.ok(a0[20] !== undefined);
    });

  // (the decoded header positions and depth words of ASK 98 batch 2 / ASK 99, poscmp_decoded.txt: the spark's target position is the formation's home, the hit point the extractor's)
  for (const [
    key,
    enemies,
    position,
    X,
    Y,
    depth,
  ] of /** @type {[string, { key: string, position: number }[], number, number, number, number][]} */ ([
    ['KOBOLD_SWORD', [{ key: 'KOBOLD_SWORD', position: 1 }], 1, -50, -77, 281],
    ['BANSHEE', [{ key: 'BANSHEE', position: 2 }], 2, -60, -90, 293],
    ['CLAY_DOLL', [{ key: 'CLAY_DOLL', position: 2 }], 2, -31, -73, 293],
    ['DAGON', [{ key: 'DAGON', position: 2 }], 2, -60, -61, 293],
    ['DEVIL_ARMOR', [{ key: 'DEVIL_ARMOR', position: 1 }], 1, -55, -101, 292],
    ['ELITE_SOLDIER_1', [{ key: 'ELITE_SOLDIER_1', position: 1 }], 1, -111, -82, 288],
    ['NINJA', [{ key: 'NINJA', position: 1 }], 1, -111, -83, 288],
    ['RABBIT_BIRD', [{ key: 'RABBIT_BIRD', position: 1 }], 1, -49, -65, 293],
    // (the hovering Holly Fairy: her z settles to -4.0015 at the hit, ASK 102)
    ['HOLLY_FAIRY', [{ key: 'HOLLY_FAIRY', position: 1 }], 1, -43, -84, 292],
  ]))
    it(`${key}: the header's screen position and depth are the recorded ones`, () => {
      const words = sparkWords(enemies, key, position);
      assert.ok(words, 'words are given');
      const header = Object.fromEntries(/** @type {[number, number][]} */ (words[0][1]));
      assert.equal(header[8], (((Y & 0x1fff) << 19) | ((X & 0x1fff) << 3) | 0x20000) >>> 0);
      // (the recording is the frame before the free, which takes one off the depth word)
      assert.equal(header[12] & 0xffff, depth - 1);
    });

  it('Wyvern (hovering through the hit), a critical hit, an unrecorded monster and an unknown formation give no words', () => {
    assert.equal(sparkWords([{ key: 'WYVERN', position: 2 }], 'WYVERN', 2), undefined);
    assert.equal(sparkWords([{ key: 'BANSHEE', position: 2 }], 'BANSHEE', 2, true), undefined);
    assert.equal(sparkWords([{ key: 'BANSHEE', position: 1 }], 'BANSHEE', 1), undefined);
    assert.equal(sparkWords([{ key: 'BANSHEE', position: 0 }], 'BANSHEE', 0), undefined);
  });
});
