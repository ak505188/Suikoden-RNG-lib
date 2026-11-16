/**
 * The wrapper-object effect Viktor's special (16 groups) and Neclord's Bats (20 groups) are built from: the Crystal Core Special's engine
 * (an 80-byte object, its 52-byte header and two 40-byte packet arrays, SpecialObjects.js) with its own entry, constants and rolls. The words
 * each group holds when the effect ends, from the code (ve3's setup and tick machine, main.exe's wrapper builder, position roll and animation
 * tick; Suikoden-Bizhawk-HUD notes ASK 71, wrapper_object_rules_ask71.json), checked word for word against 112 Viktor groups (7 recordings)
 * and 20 Bats groups. A word that depends on the camera (the header's screen position, the packets' links and xy) or on the arena before the
 * build (the stale halves) is not given: it stays unknown.
 */

import { sqrt0 } from '../Magic/SpellRNG/shared.js';

/** The five sprite frames' words in a 40-byte packet array: word 3 and word 5, by frame */
const FRAME_WORDS = [
  [0x79902060, 0x0099207f],
  [0x79904060, 0x0099407f],
  [0x79906060, 0x0099607f],
  [0x79906040, 0x0099605f],
  [0x79904040, 0x0099405f],
];

const FRAME_RECORDS = 0x8009e2f4;
const u32 = (/** @type {number} */ v) => v >>> 0;

/**
 * A group's position from its rolls (main.exe 0x80123204): x on a line, y in the disc, z in the circle, radius `radius`.
 * @param {number} rx @param {number} ry @param {number} rz @param {number} radius
 * @returns {[number, number, number]}
 */
function position(rx, ry, rz, radius) {
  const xi = (rx % (2 * (radius - 1))) + 1 - radius;
  const rho = sqrt0(radius * radius - xi * xi);
  const yr = (ry % (2 * rho)) - rho;
  const zeta = sqrt0(radius * radius - xi * xi - yr * yr);
  return [xi, yr, -(rz % (zeta + 1))];
}

/**
 * The frame the header's animation ends on (5 frames of 3 ticks, looping) and which of the two packet arrays holds it.
 * @param {number} age - the ticks the setup ages the object by
 * @param {number} ticks - the object-loop ticks after it (Viktor 86, Bats 237)
 */
function animation(age, ticks) {
  const n = age + ticks;
  return {
    idx: Math.floor(n / 3) % 5,
    cnt: 3 - (n % 3),
    /** the tick (from the first object-loop tick) of the last frame switch */
    lastSwitch: 3 * Math.floor(n / 3) - age - 1,
  };
}

/**
 * @typedef {[number, [number, number][]][]} WordTable - allocation index -> [byte offset, word] (the format of EnemyMoveWords.js)
 */

/**
 * The words the builder writes only in part, or not at all: the 80-byte object's word 18 (bytes 1-3), the 52-byte header's words 4 and 7 (the high
 * halves) and the allocator's padding after it keep what the arena held before the effect allocated them (when that was known).
 * @param {number} object @param {number | null | undefined} header @param {Map<number, number | undefined> | undefined} prior
 * @returns {[WordTable[number][1], WordTable[number][1]]} the object's and the header's extra words
 */
function staleWords(object, header, prior) {
  /** @type {[number, number][]} */
  const objectWords = [];
  /** @type {[number, number][]} */
  const headerWords = [];
  const was = (/** @type {number} */ a) => prior?.get(a);
  const w18 = was(object + 72);
  if (w18 !== undefined) objectWords.push([72, u32((w18 & 0xffffff00) | 0x7f)]);
  if (header !== null && header !== undefined) {
    const w4 = was(header + 16);
    if (w4 !== undefined) headerWords.push([16, u32((w4 & 0xffff0000) | 0x1000)]);
    const w7 = was(header + 28);
    if (w7 !== undefined) headerWords.push([28, u32((w7 & 0xffff0000) | 1)]);
    const pad = was(header + 52);
    if (pad !== undefined) headerWords.push([52, u32(pad)]);
  }
  return [objectWords, headerWords];
}

/**
 * The words of Viktor's 16 groups at the effect's end.
 * @param {{ rolls: number[], first: number, phi?: number }} input
 *   rolls: the effect's 64 rolls, in order; first: the allocation index of the first group's 80-byte object (the groups follow in fours);
 *   phi: the draw buffer index parity at the build (which packet array holds the last frame), when known
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => WordTable}
 */
export function viktorWords({ rolls, first, phi }) {
  return (ptrs, prior) => {
    /** @type {WordTable} */
    const table = [];
    for (let j = 0; j < 16; j++) {
      const [r0, r1, r2, r3] = rolls.slice(4 * j, 4 * j + 4);
      const [x, y, z] = position(r1, r2, r3, 140);
      const age = r0 % 48;
      const { idx, cnt, lastSwitch } = animation(age, 86);
      const [object, header, array0, array1] = [0, 1, 2, 3].map((k) => ptrs[first + 4 * j + k]);
      if (object === null || object === undefined) continue;
      const [staleObject, staleHeader] = staleWords(object, header, prior);
      table.push([
        first + 4 * j,
        [
          [0, u32(x << 12)],
          [4, u32(y << 12)],
          [8, u32(z << 12)],
          [12, 0],
          [16, 0],
          [20, 0],
          ...(header === null || header === undefined ? [] : [[24, header]]),
          [28, 0],
          [32, 1],
          [36, 0],
          [40, 0],
          [44, 0],
          [48, 1],
          [52, 0x17c0],
          [56, 0x17c0],
          [60, 0x17c0],
          [64, 0],
          [68, 0x7f7f1580],
          [76, 0x10],
        ]
          .map(([o, w]) => /** @type {[number, number]} */ ([o, u32(w)]))
          .concat(staleObject),
      ]);
      if (header !== null && header !== undefined) {
        table.push([
          first + 4 * j + 1,
          [
            [0, 0x11 | (5 << 8) | (idx << 16) | (cnt << 24)],
            [4, 1],
            [12, 0x10000001],
            [20, 0x1000],
            [24, 0],
            [32, 0x8009e408],
            [36, FRAME_RECORDS + 0x10 * idx],
            ...(array0 === null || array0 === undefined ? [] : [[40, array0]]),
            ...(array1 === null || array1 === undefined ? [] : [[44, array1]]),
            [48, 0x8009e464],
          ]
            .map(([o, w]) => /** @type {[number, number]} */ ([o, u32(w)]))
            .concat(staleHeader),
        ]);
      }
      if (phi !== undefined) {
        // the array of the last frame switch holds frame idx, the other the one before it
        const last = (phi + lastSwitch) % 2;
        [array0, array1].forEach((array, a) => {
          if (array === null || array === undefined) return;
          const frame = a === last ? idx : (idx + 4) % 5;
          table.push([
            first + 4 * j + 2 + a,
            [
              [4, 0x2c808080],
              [12, FRAME_WORDS[frame][0]],
              [20, FRAME_WORDS[frame][1]],
            ].map(([o, w]) => /** @type {[number, number]} */ ([o, u32(w)])),
          ]);
        });
      }
    }
    return table;
  };
}

/**
 * The words of Bats' 20 groups at the effect's end: positions that never move, the scale the state machine's accumulators leave, and the
 * animation. The packet arrays are given only where both draw buffers hold the same frame (the run's draw parity is then no matter).
 * @param {{ rolls: number[], first: number }} input
 *   rolls: the move's 80 rolls (60 position rolls, 3 a group, then 20 ages); first: the allocation index of the first group's 80-byte object
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => WordTable}
 */
export function batsWords({ rolls, first }) {
  return (ptrs, prior) => {
    /** @type {WordTable} */
    const table = [];
    for (let j = 0; j < 20; j++) {
      const [x, y, z] = position(rolls[3 * j], rolls[3 * j + 1], rolls[3 * j + 2], 120);
      const age = rolls[60 + j] % 60;
      const { idx, cnt, lastSwitch } = animation(age, 237);
      const [object, header, array0, array1] = [0, 1, 2, 3].map((k) => ptrs[first + 4 * j + k]);
      if (object === null || object === undefined) continue;
      const [staleObject, staleHeader] = staleWords(object, header, prior);
      table.push([
        first + 4 * j,
        [
          [0, u32(x << 12)],
          [4, u32(y << 12)],
          [8, u32(z << 12)],
          [12, 0],
          [16, 0],
          [20, 0],
          ...(header === null || header === undefined ? [] : [[24, header]]),
          [28, 0],
          [32, 1],
          [36, 0],
          [40, 0],
          [44, 0],
          [48, 1],
          [52, 0x1f8],
          [56, 0x1f8],
          [60, 0x8fc],
          [64, 0],
          [68, 0x7f7f0000],
          [76, 0x20],
        ]
          .map(([o, w]) => /** @type {[number, number]} */ ([o, u32(w)]))
          .concat(staleObject),
      ]);
      if (header !== null && header !== undefined) {
        table.push([
          first + 4 * j + 1,
          [
            [0, 0x11 | (5 << 8) | (idx << 16) | (cnt << 24)],
            [4, 1],
            [12, 0x10000001],
            [20, 0x1000],
            [24, 0x04000000],
            [32, 0x8009e408],
            [36, FRAME_RECORDS + 0x10 * idx],
            ...(array0 === null || array0 === undefined ? [] : [[40, array0]]),
            ...(array1 === null || array1 === undefined ? [] : [[44, array1]]),
            [48, 0x8009e464],
          ]
            .map(([o, w]) => /** @type {[number, number]} */ ([o, u32(w)]))
            .concat(staleHeader),
        ]);
      }
      // the draw copy: the two arrays differ only when the last switch was on the final tick
      if (lastSwitch !== 237 - 1) {
        [array0, array1].forEach((array, a) => {
          if (array === null || array === undefined) return;
          table.push([
            first + 4 * j + 2 + a,
            [
              [4, 0x2c808080],
              [12, FRAME_WORDS[idx][0]],
              [20, FRAME_WORDS[idx][1]],
            ].map(([o, w]) => /** @type {[number, number]} */ ([o, u32(w)])),
          ]);
        });
      }
    }
    return table;
  };
}
