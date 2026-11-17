/**
 * Cleo's weapon effect (ASK 87 / 95): the six blocks her Attack builds 25 ticks after its start (a 52-byte header, two 40-byte packet arrays holding one quad each, a
 * 24-byte holder and two 40-byte echo arrays), a sprite that flies from her to Neclord in 15 ticks (a hit frees it at once; a miss goes on 30 ticks along the same line
 * and frees it at +72). The words they hold at the free, from the effect's own motion step (FUN_800e3754: velocity = trunc((end - start) << 12 / 15), the sprite offset easing
 * to its target) projected through the round's class camera: the header (13 of 13 words), both arrays' corners and constants, the holder, and the echo arrays' constants.
 *
 * Not given (the narrow version): the packets' links to a previous packet of their ordering-table bucket (they depend on what else was drawn in it), the echo arrays' xy words
 * and links (the echo's offset table is known only for the class-1 camera, Cleo hitting Neclord), and every word when the camera is the class-0 one (it looks away from the
 * origin), the camera is not a class camera at the spawn (a critical hit's), or the attacker is not Cleo in the sixth slot (the one recorded).
 * Recorded: CCw (a hit, class 1) and MY6 (a miss, class 2): every given word is the recorded one.
 */

import { cameraMatrix, depthOf, rtps } from './HitEffect.js';
import { CAMERA_PRESETS, MEMBER_POSITIONS } from './HitEffectTables.js';

/** Cleo's weapon sprite: the offset target (op 25's owner-sprite byte differences), the quad (origin (13, 7), 31 x 15) and the resource words of her record */
const OFFSET_TARGET = [-3, -44];
const QUAD = [
  [-13, -7],
  [19, -7],
  [-13, 9],
  [19, 9],
];
const SPRITE_CODE = 0x2c808080;
const SPRITE_UV = [0x79501060, 0x0097107f, 0x1f60, 0x1f7f];
/** the header's resource words (the sprite lists and the table) of her entry 0x11 */
const HEADER_RESOURCE = [0x801b35dc, 0x801b34c0];
const HEADER_TABLE = 0x801b366c;
/** the leg lengths: the first 15 ticks to Neclord, a miss 30 more along the same velocity */
const LEG1 = 15;
const LEG2 = 30;
/** the slot whose place the recordings have Cleo at (50, -25, 0) */
export const RECORDED_SLOT = 6;

/** @param {number} a @param {number} b */
const cdiv = (a, b) => Math.trunc(a / b);
/** @param {number} x @param {number} y @returns {number} */
const xy = (x, y) => (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;

/**
 * The weapon's header position and quad corners at each tick of its flight.
 * @param {{ rot: number[], scale: number, slot: number, miss: boolean }} input
 * @returns {{ X: number, Y: number, depth: number, corners: [number, number][] }[]}
 */
export function weaponTicks({ rot, scale, slot, miss }) {
  const camera = cameraMatrix(rot, [scale, scale, scale]);
  const translation = [0, 0, 1024];
  const [px, py, pz] = MEMBER_POSITIONS[/** @type {1} */ (slot)];
  // (her record's place (x + 0x80, y, z) and the op's (-20, 0, -20), in 12-bit fixed point)
  const start = [px + 0x80 - 20, py, pz - 20].map((v) => v << 12);
  const end = [-128, 0, 0].map((v) => v << 12);
  const velocity = end.map((e, i) => cdiv(e - start[i], LEG1));
  const far = end.map((e, i) => e + velocity[i] * LEG2);
  let pos = [...start];
  let off = [0, 0];
  let counter = LEG1;
  let leg = 1;
  const total = miss ? LEG1 + LEG2 : LEG1;
  /** @type {{ X: number, Y: number, depth: number, corners: [number, number][] }[]} */
  const ticks = [];
  for (let t = 0; t <= total; t++) {
    if (t > 0) {
      const last = counter === 1;
      pos = pos.map((p, i) => p + velocity[i]);
      off = off.map((o, i) => o + cdiv(OFFSET_TARGET[i] - o, counter));
      counter--;
      if (last) {
        if (leg === 1 && miss) {
          pos = [...end];
          leg = 2;
          counter = LEG2;
        } else pos = miss ? [...far] : [...end];
        off = [...OFFSET_TARGET];
      }
    }
    const point = pos.map((v) => v >> 12);
    const [x, y] = rtps(camera, translation, point);
    // (the sprite offset bytes are scaled by the camera)
    const [X, Y] = [x + cdiv(off[0] * scale, 4096), y + cdiv(off[1] * scale, 4096)];
    const corners = QUAD.map(([cx, cy]) => {
      const [dx, dy] = rtps(camera, [0, 0, 0x400], [cx, cy, 0]);
      return /** @type {[number, number]} */ ([X + dx, Y + dy]);
    });
    ticks.push({ X, Y, depth: depthOf(camera, translation, point) >> 2, corners });
  }
  return ticks;
}

/**
 * The words of the six blocks at the free.
 * @param {{ cameraClass: number | undefined, slot: number, miss: boolean, buffer: number | undefined, ptrs: (number | null)[], first: number, prior?: Map<number, number | undefined> }} input
 *   buffer: the packet array drawn at the spawn tick (the arrays alternate; undefined when not known: the arrays' corner words are then not given); ptrs / first: the move's block addresses and the weapon's first block;
 *   prior: each block word's value from before the allocation (the stale halves)
 * @returns {[number, [number, number][]][]}
 */
export function weaponWords({ cameraClass, slot, miss, buffer, ptrs, first, prior }) {
  // (the class-1 and class-2 cameras look at the origin: the recorded ones)
  if (cameraClass !== 1 && cameraClass !== 2) return [];
  if (slot !== RECORDED_SLOT) return [];
  const [header, a0, a1, holder, e0, e1] = ptrs.slice(first, first + 6);
  if ([header, a0, a1, holder, e0, e1].some((p) => p == null)) return [];
  const preset = CAMERA_PRESETS[cameraClass].map((v) => v >> 12);
  const rot = preset.slice(3, 6);
  const scale = preset[9];
  const ticks = weaponTicks({ rot, scale, slot, miss });
  const last = ticks.length - 1;
  /** @param {number} address the 16-bit half at an address, from the words before the effect (undefined: not known) */
  const half = (address) => {
    const word = prior?.get(address - (address % 4));
    return word === undefined ? undefined : (word >>> (address % 4 === 2 ? 16 : 0)) & 0xffff;
  };
  const { X, Y, depth } = ticks[last];
  const s4 = half(/** @type {number} */ (header) + 0x12);
  const s7 = half(/** @type {number} */ (header) + 0x1e);
  /** @type {[number, number | undefined][]} */
  const headerWords = [
    [0, 0x01000111],
    [4, 1],
    [8, xy(X << 3, Y << 3)],
    // (the free takes one off the depth word)
    [12, ((scale << 16) | ((depth - 2) & 0xffff)) >>> 0],
    [16, s4 === undefined ? undefined : ((s4 << 16) | scale) >>> 0],
    [20, 0x1000],
    [24, xy(rot[0], rot[1])],
    [28, s7 === undefined ? undefined : ((s7 << 16) | (rot[2] & 0xffff)) >>> 0],
    [32, HEADER_RESOURCE[0]],
    [36, HEADER_RESOURCE[1]],
    [40, /** @type {number} */ (a0)],
    [44, /** @type {number} */ (a1)],
    [48, HEADER_TABLE],
  ];
  /** @type {[number, [number, number][]][]} */
  const table = [
    [
      first,
      headerWords.flatMap(([o, w]) =>
        w === undefined ? [] : [/** @type {[number, number]} */ ([o, w >>> 0])],
      ),
    ],
  ];
  // the arrays: the one drawn last (the tick's parity of the spawn's array) holds the last tick's quad, the other the one before
  const lastArray = buffer === undefined ? undefined : (buffer ^ (last & 1)) & 1;
  [a0, a1].forEach((address, k) => {
    const a = /** @type {number} */ (address);
    /** @type {[number, number][]} */
    const words = [[4, SPRITE_CODE]];
    if (lastArray !== undefined) {
      const { corners } = ticks[k === lastArray ? last : last - 1];
      corners.forEach(([x, y], i) => words.push([8 + 8 * i, xy(x, y)]));
    }
    words.push([12, SPRITE_UV[0]], [20, SPRITE_UV[1]]);
    for (const [offset, low] of [
      [28, SPRITE_UV[2]],
      [36, SPRITE_UV[3]],
    ]) {
      const stale = half(a + offset + 2);
      if (stale !== undefined) words.push([offset, ((stale << 16) | low) >>> 0]);
    }
    table.push([first + 1 + k, words]);
  });
  // the holder: the camera's rotation, its address words and the echo arrays' addresses
  table.push([
    first + 3,
    [
      [0, xy(0x0505, rot[0])],
      [4, xy(0, rot[2])],
      [8, 0x11],
      [12, 0],
      [16, /** @type {number} */ (e0)],
      [20, /** @type {number} */ (e1)],
    ],
  ]);
  // the echo arrays: the sprite's constants (their xy words and links are not given); the stale halves from the words before
  [e0, e1].forEach((address, k) => {
    const a = /** @type {number} */ (address);
    /** @type {[number, number][]} */
    const words = [
      [4, 0x2e010101],
      [12, SPRITE_UV[0]],
      [20, 0x0097107e],
    ];
    for (const [offset, low] of [
      [28, 0x1e60],
      [36, 0x1e7e],
    ]) {
      const stale = half(a + offset + 2);
      if (stale !== undefined) words.push([offset, ((stale << 16) | low) >>> 0]);
    }
    table.push([first + 4 + k, words]);
  });
  return table;
}
