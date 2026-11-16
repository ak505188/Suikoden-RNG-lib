/**
 * The generic hit spark (a 52-byte header and two 80-byte packet arrays, two packets each) Viktor's special builds on Neclord at +155 ticks and frees 19
 * ticks later: its words at the free, from the same wrapper machine as HitEffect.js's hit child, with the enemy-target inputs (Suikoden-Bizhawk-HUD notes
 * ASK 74, spark_rules.py; the header 13 of 13 words and both arrays 20 of 20 exact in two flows, and 91 of 91 and 280 of 280 over seven recordings).
 * The stale high halves (header words 4 and 7, the packets' words 7 and 9) are the arena's at the spawn, which the caller gives.
 */

import { cameraMatrix, depthOf } from './HitEffect.js';
import { OT_BASE } from './SpriteRecord.js';

/**
 * Entry 1 of table 0x800aab64: the frames' ticks, the sprites' origin and sprites [x, y, b2, b3, width, height] (battle.bin's lists 0x0a, 0x12..0x18)
 * @type {[number, [number, number], number[][]][]}
 */
const FRAMES = [
  [3, [8, 8], [[0, 0, 2, 0x42, 15, 15]]],
  [
    4,
    [16, 24],
    [
      [0, 8, 2, 4, 31, 31],
      [0, 4, 2, 0x60, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 8, 31, 31],
      [0, 2, 2, 0xc4, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 12, 31, 31],
      [0, 1, 2, 0xe8, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 0x4c, 31, 31],
      [0, 0, 2, 0xc8, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 0x8c, 31, 31],
      [0, 0, 2, 0xe6, 15, 15],
    ],
  ],
  [2, [16, 24], [[0, 0, 2, 0xc8, 31, 15]]],
  [2, [16, 24], [[0, 0, 2, 0xe6, 15, 15]]],
];

/** The enemy spark's table slot (the party's is 16) and its clut index */
const TABLE_SLOT = 15;
const CLUT_INDEX = 7;

/** Viktor's own camera while the special runs: look (-128, 0, 0), rot (-768, 0, 384), translation (0, 0, 1024), scale 5120; Neclord's place is the look point */
const SCALE = 5120;
const CAMERA = cameraMatrix([-768, 0, 384], [SCALE, SCALE, SCALE]);
const NECLORD_HOME = [-128, 0, 0];
/** Neclord's hit point, the unique solution of the recorded screen position (-2, -48) (whether it is his sprite data is not settled) */
const HIT_POINT = [-2, -39];

/** @param {number} v arithmetic shift of the game's division by 4096 (rounds toward zero) */
const sra = (v) => (v < 0 ? v + 0xfff : v) >> 12;
/** @param {number} x @param {number} y */
const xy = (x, y) => (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;

/**
 * @typedef {[number, [number, number][]][]} WordTable - allocation index -> [byte offset, word]
 */

/**
 * The words of the spark's three blocks at the end.
 * @param {{ buffer: number, header: number, arrays: [number, number], blocks: [number, number, number], prior?: Map<number, number | undefined> }} input
 *   buffer: the draw buffer index at the spawn tick; header / arrays: the blocks' addresses; blocks: their allocation indices (header, array 0, array 1);
 *   prior: each block word's value from before the allocation (the stale halves)
 * @returns {WordTable}
 */
export function hitSparkWords({ buffer, header, arrays, blocks, prior }) {
  // Neclord's screen position: the camera looks at his home, so the point is the origin; the hit point offsets it
  const X = sra(HIT_POINT[0] * SCALE);
  const Y = sra(HIT_POINT[1] * SCALE);
  const depth = depthOf(CAMERA, [0, 0, 1024], NECLORD_HOME) >> 2;
  const bucket = Math.max(5, Math.min(0x17b, depth - 1));
  /** @param {number} address the 16-bit half at an address, from the words before the spark (undefined: not known) */
  const half = (address) => {
    const word = prior?.get(address - (address % 4));
    return word === undefined ? undefined : (word >>> (address % 4 === 2 ? 16 : 0)) & 0xffff;
  };

  const uv = (/** @type {number[]} */ sprite) => {
    const [, , b2, b3, width, height] = sprite;
    const index = (TABLE_SLOT + b2) & 0xff;
    const k = Math.floor((index % 20) / 5);
    const slotX = (Math.floor(index / 20) * 5 + (index % 5)) * 64 + 0x140;
    const tpage = (1 << 7) | ((k >> 1) << 4) | ((slotX >> 6) & 0xf);
    const clut = (((CLUT_INDEX & 0xff) + 0x1e0) << 6) | (0x100 >> 4);
    return { tpage, clut, u: (b3 & 15) * 8, v: (k & 1) * 128 + (b3 >> 4) * 8, width, height };
  };

  // the two draw buffers' two packets: words, and where each packet's stale halves (words 7 and 9) come from
  const packets = [0, 1].map((b) =>
    [0, 1].map((p) => ({
      w: [0, 0x2c808080, 0, 0, 0, 0, 0, 0, 0, 0],
      pad: [
        [b, p, 7],
        [b, p, 9],
      ],
    })),
  );
  const setFrame = (/** @type {number} */ b, /** @type {number} */ f) => {
    FRAMES[f][2].forEach((sprite, i) => {
      const { tpage, clut, u, v, width, height } = uv(sprite);
      const w = packets[b][i].w;
      w[3] = ((clut << 16) | (v << 8) | u) >>> 0;
      w[5] = ((tpage << 16) | (v << 8) | (u + width)) >>> 0;
      w[7] = ((v + height) << 8) | u;
      w[9] = (((v + height) << 8) | (u + width)) >>> 0;
    });
  };
  const copy = (/** @type {number} */ to, /** @type {number} */ from, /** @type {number} */ f) => {
    FRAMES[f][2].forEach((_, i) => {
      packets[to][i] = { w: [...packets[from][i].w], pad: packets[from][i].pad.map((x) => [...x]) };
    });
  };
  const bufferAt = (/** @type {number} */ t) => buffer ^ (t & 1);
  let frame = 0;
  let counter = FRAMES[0][0];
  let field = 0;
  let animating = true;
  const links = [
    [0, 0],
    [0, 0],
  ];
  setFrame(bufferAt(0), 0);
  copy(1 - bufferAt(0), bufferAt(0), 0);
  for (let t = 0; t <= 20; t++) {
    const b = bufferAt(t);
    if (animating) {
      counter--;
      if (counter === 0) {
        if (frame + 1 < FRAMES.length) frame++;
        else animating = false;
        counter = FRAMES[frame][0];
        field = 2;
        setFrame(b, frame);
      }
    }
    if (t === 20) break;
    if (field === 2) field = 1;
    else if (field === 1) {
      field = 0;
      copy(b, 1 - b, frame);
    }
    const [, origin, sprites] = FRAMES[frame];
    for (let i = sprites.length - 1; i >= 0; i--) {
      const [sx, sy, , , width, height] = sprites[i];
      const x0 = X + sra((sx - origin[0]) * SCALE);
      const y0 = Y + sra((sy - origin[1]) * SCALE);
      const dw = sra(width * SCALE);
      const dh = sra(height * SCALE);
      const p = packets[b][i];
      links[b][i] =
        sprites.length === 2 && i === 0 ? arrays[b] + 0x28 : OT_BASE + 0x800 * b + 4 * bucket;
      p.w[2] = xy(x0, y0);
      p.w[4] = xy(x0 + dw, y0);
      p.w[6] = xy(x0, y0 + dh);
      p.w[8] = xy(x0 + dw, y0 + dh);
    }
  }

  /** @type {WordTable} */
  const table = [];
  // the header
  const s4 = half(header + 0x12);
  const s7 = half(header + 0x1e);
  /** @type {[number, number | undefined][]} */
  const headerWords = [
    [0, (2 << 24) | (7 << 16) | (8 << 8) | 1],
    [4, 2],
    [8, ((Y & 0x1fff) << 19) | ((X & 0x1fff) << 3) | 0x20000],
    [12, (SCALE << 16) | ((depth - 2) & 0xffff)],
    [16, s4 === undefined ? undefined : (s4 << 16) | SCALE],
    [20, 0x1000],
    [24, 0],
    [28, s7 === undefined ? undefined : s7 << 16],
    [32, 0x800aa9bc],
    [36, 0x800aa2b4],
    [40, arrays[0]],
    [44, arrays[1]],
    [48, 0x800aab64],
  ];
  table.push([
    blocks[0],
    headerWords.flatMap(([o, w]) =>
      w === undefined ? [] : [/** @type {[number, number]} */ ([o, w >>> 0])],
    ),
  ]);
  // the arrays
  for (let b = 0; b < 2; b++) {
    /** @type {[number, number][]} */
    const words = [];
    for (let p = 0; p < 2; p++) {
      const packet = packets[b][p];
      packet.w.forEach((value, i) => {
        const offset = 0x28 * p + 4 * i;
        if (i === 0) words.push([offset, (0x09000000 | (links[b][p] & 0xffffff)) >>> 0]);
        else if (i === 7 || i === 9) {
          const [bb, pp] = packet.pad[i === 7 ? 0 : 1];
          const stale = half(arrays[bb] + 0x28 * pp + 4 * i + 2);
          if (stale !== undefined) words.push([offset, ((stale << 16) | value) >>> 0]);
        } else words.push([offset, value >>> 0]);
      });
    }
    table.push([blocks[1 + b], words]);
  }
  return table;
}
