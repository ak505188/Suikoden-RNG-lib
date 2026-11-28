/**
 * Slot Man's outcome F (ASK 196, the 3c arenas of the slot_man oracle): the swarm's twelve groups of [80 wrapper, 52 object, 40 array A0, 40 array A1], allocated one after the other after the move's 16384-byte loader.
 * Groups 1-6 are the flying objects (animation 1), 7-12 the hit groups (animation 2); group g belongs to the party member (g - 1) % 6 + 1, whose home is its formation position + (128, 0). The objects' screen
 * position is the projection under the swarm's final camera (look (112, 0, 0), rotation (-768, 0, 352), translation (0, 0, 1024), scale 5888), relative to the look point; the hit groups add the member's
 * kick (an input of the recordings, not derived). Not given (stale pads, no rule): the wrappers' word 18, the objects' words 4 and 7 and the hit groups' word 0.
 */
import { cameraMatrix, rtps } from './HitEffect.js';
import { MEMBER_POSITIONS } from './HitEffectTables.js';
import { WORD_FLAG } from './MoveWordFlags.js';

/** The kick of each member's hit (word 10 of the hit groups' wrappers) */
const KICK = [-3, -6, -8, -3, 0, -5];
const SCALE = 5888;
const MATRIX = cameraMatrix([-768, 0, 352], [SCALE, SCALE, SCALE]);
const TRANSLATION = [0, 0, 1024];
const [X0, Y0] = rtps(MATRIX, TRANSLATION, [0, 0, 0]);
const [XL, YL] = rtps(MATRIX, TRANSLATION, [112, 0, 0]);

/**
 * The index of the first group's wrapper among the move's allocations (after the loader), when the move has the twelve groups.
 * @param {number[]} sizes - the move's allocation sizes
 * @returns {number | undefined}
 */
export function swarmFirst(sizes) {
  const loader = sizes.indexOf(16384);
  if (loader < 0) return undefined;
  const first = loader + 1;
  for (let g = 0; g < 12; g++)
    if (
      sizes[first + 4 * g] !== 80 ||
      sizes[first + 4 * g + 1] !== 52 ||
      sizes[first + 4 * g + 2] !== 40 ||
      sizes[first + 4 * g + 3] !== 40
    )
      return undefined;
  return first;
}

/**
 * The twelve groups' words by block.
 * @param {{ first: number, ptrs: (number | null)[], prior?: Map<number, number | undefined>, last: number }} input - last: the array (0 or 1) that holds the last tick's draw; first: the index of the first group's wrapper; ptrs: the move's blocks; prior: the words before the move's allocations (the pad halves)
 * @returns {[number, [number, number, number?][]][]}
 */
export function swarmWords({ first, ptrs, prior, last }) {
  /** @type {[number, [number, number, number?][]][]} */
  const table = [];
  for (let g = 1; g <= 12; g++) {
    const base = first + 4 * (g - 1);
    const [wrapper, object, a0, a1] = [ptrs[base], ptrs[base + 1], ptrs[base + 2], ptrs[base + 3]];
    if (wrapper == null || object == null || a0 == null || a1 == null) continue;
    const k = (g - 1) % 6;
    const fly = g <= 6;
    const [mx, my] = MEMBER_POSITIONS[k + 1];
    const hx = mx + 128;
    const [px, py] = rtps(MATRIX, TRANSLATION, [hx, my, fly ? -3 : 0]);
    const X = px + X0 - XL + (fly ? 0 : KICK[k]);
    const Y = py + Y0 - YL;
    /** @type {(number | undefined)[]} */
    const w = Array(20).fill(undefined);
    if (fly) {
      w[0] = (hx + 108) << 12;
      w[1] = my << 12;
      w[2] = 0x00030fd4;
      w[3] = w[0];
      w[4] = w[1];
      w[5] = 0xb400;
      for (let i = 7; i < 12; i++) w[i] = 0;
      w[12] = 1;
    } else {
      w[0] = hx << 12;
      w[1] = my << 12;
      for (let i = 2; i < 6; i++) w[i] = 0;
      w[7] = 1;
      w[8] = 1;
      w[9] = 0;
      w[10] = KICK[k];
      w[11] = 0;
      w[12] = 1;
    }
    w[6] = object;
    w[13] = w[14] = w[15] = 0x1000;
    w[16] = 0;
    w[17] = 0x7f7f0000;
    w[19] = 0x10;
    table.push([
      base,
      w.flatMap((v, i) =>
        v === undefined ? [] : [/** @type {[number, number]} */ ([4 * i, v >>> 0])],
      ),
    ]);
    const screen = ((Y & 0x1fff) << 19) | ((X & 0x1fff) << 3) | (fly ? 0x10003 : 0x6);
    /** @type {[number, number][]} */
    const o = [
      [4, 1],
      [8, screen >>> 0],
      [12, 0x10000001],
      [20, fly ? 0x801 : 0x1000],
      [24, 0],
      [32, fly ? 0x800ad978 : 0x800ad980],
      [36, fly ? 0x800ad7d0 : 0x800ad860],
      [40, a0],
      [44, a1],
      [48, 0x800ada40],
    ];
    if (fly) o.unshift([0, 0x01000101]);
    table.push([base + 1, o]);
    // (the arrays' last draw: the hit groups' quad is the same in both arrays, 92 x 92 pixels around the object's position; the flying groups' second array holds the last tick's rotated quad, the first the earlier tick's, which is not derived)
    const quad = (/** @type {number[][]} */ c) =>
      c.map(
        (v, i) =>
          /** @type {[number, number]} */ ([
            8 + 8 * i,
            ((((Y + v[1]) & 0xffff) << 16) | ((X + v[0]) & 0xffff)) >>> 0,
          ]),
      );
    const corners = fly
      ? [
          [12, -30],
          [30, 12],
          [-31, -13],
          [-13, 30],
        ]
      : [
          [-46, -47],
          [46, -46],
          [-47, 45],
          [45, 46],
        ];
    /** @param {number} block @param {number} at @param {number} low */
    const pad = (block, at, low) => {
      const was = /** @type {number | undefined} */ (prior?.get(at));
      return /** @type {[number, number, number?]} */ (
        was === undefined
          ? [at - block, low, WORD_FLAG.LOW16]
          : [at - block, (((was >>> 16) << 16) | low) >>> 0]
      );
    };
    for (const [index, block] of /** @type {[number, number][]} */ ([
      [base + 2, a0],
      [base + 3, a1],
    ])) {
      /** @type {[number, number, number?][]} */
      const array = [
        [4, fly ? 0x2c7f7f7f : 0x2e7f7f7f],
        [0xc, fly ? 0x717ac040 : 0x71fb4080],
        [0x14, fly ? 0x003dc07f : 0x003c40bf],
        pad(block, block + 28, fly ? 0xff40 : 0x7f80),
        pad(block, block + 36, fly ? 0xff7f : 0x7fbf),
      ];
      if (!fly || index === base + 2 + last) array.push(...quad(corners));
      table.push([index, array]);
    }
  }
  return table;
}
