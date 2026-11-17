/**
 * The game's small fixed-point and packing helpers, shared by the effect models (they were defined in each file, with the same meaning).
 */

import { GTE_COS, GTE_SIN } from './HitEffectTables.js';

/** @param {number} v the signed 16-bit value of the low half */
export const s16 = (v) => (v << 16) >> 16;

/** C signed division (truncates toward zero) @param {number} a @param {number} b */
export const cdiv = (a, b) => Math.trunc(a / b);

/** The game's arithmetic division by 4096 (rounds toward zero, not down) @param {number} v */
export const sra = (v) => (v < 0 ? v + 0xfff : v) >> 12;

/** Two 16-bit halves packed into one unsigned word: x in the low half, y in the high one @param {number} x @param {number} y */
export const xyWord = (x, y) => (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;

/** The GTE's sine and cosine of a 12-bit angle (4096 = a full turn) @param {number} a */
export const rsin = (a) => (a < 0 ? -GTE_SIN[-a & 0xfff] : GTE_SIN[a & 0xfff]);
/** @param {number} a */
export const rcos = (a) => GTE_COS[Math.abs(a) & 0xfff];
