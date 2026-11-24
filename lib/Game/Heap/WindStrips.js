/**
 * The words Neclord's Wind leaves in its blocks (6 strips of a 136-byte control block and two 864-byte draw buffers of 24 gouraud quads, a 40-byte context, a 24-byte pointer array and
 * the 20-byte handler block), from the code (ve3's setup 0x80016a58 and tick 0x80016c40, main.exe's strip builder 0x80125b08 and draw 0x801253b4): Suikoden-Bizhawk-HUD notes
 * ANSWER to ASK 85, wind_words.mjs. 2798 words exact (0 wrong) in the frame before the frees on three runs (round camera classes 2, 0, 1, three seeds).
 * Inputs: the draw buffer parity, the camera at the last draws (the Wind's own camera load ends before them, the same in every class), Neclord's place, and the words the arena
 * held before the setup (the stale bytes). No rolls.
 */

import { cameraMatrix, depthOf, rtps } from './HitEffect.js';
import { OT_BASE } from './SpriteRecord.js';

/** The camera at the last draws: look (0, 0, 0), rot (-704, 0, 384), translation (0, 0, 1024), scale 3072, screen offsets (0, 0) */
const CAMERA = cameraMatrix([-704, 0, 384], [3072, 3072, 3072]);
const TRANSLATION = [0, 0, 1024];
const OFFSET = [0, 0];
/** The cross-sections are drawn rotated by 0x800 about z */
const mul = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) =>
  [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => (a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j]) >> 12),
  );
const VIEW = mul(CAMERA, cameraMatrix([0, 0, 0x800], [0x1000, 0x1000, 0x1000]));
const f = (/** @type {number} */ t) => ((t * t) >> 12) - 0x1000;
const trunc12 = (/** @type {number} */ v) => (v < 0 ? v + 0xfff : v) >> 12;
const SEGMENTS = 24;
const STEP = Math.trunc(0x2000 / SEGMENTS);
const A = 0x12c000;
const C = 0x8c000;
const u32 = (/** @type {number} */ v) => v >>> 0;

/** The setup's strip context: (Neclord.x + 82, Neclord.y, Neclord.z - 25) */
const NECLORD_PLACE = [-128, 0, 0];
/** The last tick the Wind writes (the free is at tick 82) */
const LAST_TICK = 81;

/**
 * @typedef {[number, number, number?][]} Words - [byte offset, word, mask]: a mask (0x00ffffff keeps the old top byte, 0x0000ffff the old high half) says the other bytes are the arena's
 * @typedef {[number, Words][]} WindTable - allocation index -> words
 */

/**
 * @param {{ phi: number, tickFunction?: number }} input - phi: the draw buffer of tick n after the setup is (n + phi) % 2; tickFunction: the handler block's tick function (the castle's 0x80016c40, the Unwinnable Neclord's overlay 0x80014270)
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number][]][]}
 */
export function windWords({ phi, tickFunction = 0x80016c40 }) {
  const ctxy = NECLORD_PLACE[1];
  const ctxz = NECLORD_PLACE[2] - 25;
  // the state machine, tick by tick: where each strip's draw is at each tick
  const strips = Array.from({ length: 6 }, () => ({ pos: 0, act: 0 }));
  let B = 0x122000;
  let ctxx = NECLORD_PLACE[0] + 82;
  let vel = 0;
  let moved = 0;
  let counter = 0;
  let state = 0;
  let flag = 1;
  let moving = 0;
  /** @type {({ tick: number, pos: number, B: number, ctxx: number } | null)[][]} the last draw of each strip in each buffer */
  const last = Array.from({ length: 6 }, () => [null, null]);
  /** @type {Map<number, { s: number, b: number, bucket: number }[]>} the draws of a tick */
  const byTick = new Map();
  for (let tick = 1; tick <= LAST_TICK; tick++) {
    if (state === 0) {
      if (flag) {
        strips.forEach((s) => (s.act = 1));
        flag = 0;
      }
      B -= 0x5a00;
      ctxx -= 2;
      counter++;
      if (counter >= 16) {
        counter = 0;
        flag = 1;
        state = 1;
      }
    } else if (state === 1) {
      if (flag) {
        vel = 0;
        flag = 0;
      }
      if (counter === 12) moving = 1;
      if (counter >= 12 && counter <= 24) B += -34133;
      counter++;
      if (counter >= 64) {
        strips.forEach((s) => (s.act = 0));
        state = 2;
      }
    }
    /** @type {{ s: number, pos: number }[]} */
    const here = [];
    if (strips[0].act) {
      if (moving) {
        strips[0].pos += vel;
        vel += 0x4000;
        moved++;
        if (moved >= 24) strips[0].act = 0;
      }
      if (strips[0].act) here.push({ s: 0, pos: strips[0].pos });
    }
    for (let s = 5; s >= 1; s--) {
      strips[s].pos = strips[s - 1].pos;
      strips[s].act = strips[s - 1].act;
    }
    for (let s = 1; s < 6; s++) if (strips[s].act) here.push({ s, pos: strips[s].pos });
    for (const h of here) last[h.s][(tick + phi) & 1] = { tick, pos: h.pos, B, ctxx };
  }
  for (let s = 0; s < 6; s++)
    for (let b = 0; b < 2; b++) {
      const L = last[s][b];
      if (!L) continue;
      const depth = depthOf(CAMERA, TRANSLATION, [(L.pos >> 12) + L.ctxx, ctxy, ctxz]);
      const list = byTick.get(L.tick) ?? [];
      list.push({ s, b, bucket: depth >> 2 });
      byTick.set(L.tick, list);
    }
  const finalCtxx = ctxx;
  const final = strips.map((s) => ({ pos: s.pos, act: s.act }));

  return (ptrs, prior) => {
    /** @type {Map<number, [number, number]>} address -> [word, 1 when only the low 24 bits are known, 2 when the word is no longer known] */
    const out = new Map();
    /** @type {[number, [number, number][]][]} */
    const table = [];
    /** @type {Map<number, number>} address -> allocation index */
    const blockOf = new Map();
    const strip = (/** @type {number} */ s) => ({
      ctrl: ptrs[3 + 3 * s],
      b0: ptrs[4 + 3 * s],
      b1: ptrs[5 + 3 * s],
    });
    const put = (
      /** @type {number | null | undefined} */ block,
      /** @type {number | null | undefined} */ base,
      /** @type {number} */ offset,
      /** @type {number} */ word,
      mask = 0xffffffff,
    ) => {
      if (base === null || base === undefined) return;
      const a = base + offset;
      const old = prior?.get(a);
      /** @type {number | undefined} */
      let value;
      if (mask === 0xffffffff) value = u32(word);
      else if (mask === 0) return;
      else if (old !== undefined) value = u32((old & ~mask) | (word & mask));
      else if (mask === 0x00ffffff) value = u32(word & mask);
      else {
        // (the Wind wrote part of this word and the rest is not known: what the word held before is no longer known either)
        out.set(a, [0, 2]);
        blockOf.set(a, block);
        return;
      }
      // (a word whose top byte is the arena's and unknown: kept as a partial word, the low 24 bits known)
      const partial = mask === 0x00ffffff && old === undefined;
      out.set(a, [value, partial ? 1 : 0]);
      blockOf.set(a, block);
    };
    for (let s = 0; s < 6; s++) {
      const { ctrl, b0, b1 } = strip(s);
      const g = Math.trunc(((6 - s) * 64) / 6);
      const bl = Math.trunc(((6 - s) * 128) / 6);
      for (let b = 0; b < 2; b++) {
        const buf = b ? b1 : b0;
        const bufIndex = 4 + 3 * s + b;
        if (buf === null || buf === undefined) continue;
        for (let k = 0; k < SEGMENTS; k++) {
          const p = 36 * k;
          put(bufIndex, buf, p + 4, (0x3b << 24) | (bl << 16) | (g << 8));
          put(bufIndex, buf, p + 12, (bl << 16) | (g << 8), 0x00ffffff);
          put(bufIndex, buf, p + 20, 0, 0x00ffffff);
          put(bufIndex, buf, p + 28, 0, 0x00ffffff);
          if (k > 0) put(bufIndex, buf, p, 0x08000000 | ((buf + p - 36) & 0xffffff));
        }
        if (ctrl !== null && ctrl !== undefined) {
          put(3 + 3 * s, ctrl, 8 + 12 * b, 0x02000000 | ((buf + 36 * 23) & 0xffffff));
          put(3 + 3 * s, ctrl, 12 + 12 * b, 0xe1000020);
          put(3 + 3 * s, ctrl, 16 + 12 * b, 0);
        }
        const L = last[s][b];
        if (!L) continue;
        const [cx, cy] = rtps(CAMERA, TRANSLATION, [(L.pos >> 12) + L.ctxx, ctxy, ctxz]);
        const X = cx + OFFSET[0];
        const Y = cy + OFFSET[1];
        const Bp = L.B >> 12;
        const Ap = A >> 12;
        const Cp = C >> 12;
        const vertex = (/** @type {number} */ x, /** @type {number} */ y) => {
          const [sx, sy] = rtps(VIEW, TRANSLATION, [x, y, 0]);
          return [sx + X, sy + Y];
        };
        const pts = [[vertex(Ap, Cp), vertex(Ap, Cp)]];
        for (let k = 1; k <= SEGMENTS; k++) {
          const t = 0x1000 - k * STEP;
          const ff = f(t);
          pts.push([
            vertex(trunc12(Ap * ff) + Ap, trunc12(Cp * t)),
            vertex(trunc12(Bp * ff) + Ap, trunc12(Cp * t)),
          ]);
        }
        const xy = (/** @type {number[]} */ q) => ((q[1] & 0xffff) << 16) | (q[0] & 0xffff);
        for (let k = 0; k < SEGMENTS; k++) {
          const p = 36 * k;
          put(bufIndex, buf, p + 8, xy(pts[k][0]));
          put(bufIndex, buf, p + 16, xy(pts[k + 1][0]));
          put(bufIndex, buf, p + 24, xy(pts[k][1]));
          put(bufIndex, buf, p + 32, xy(pts[k + 1][1]));
        }
        // prim 0's link: the head of its bucket at that draw (a lower strip drawn in the same tick, same buffer and bucket: its DR_MODE), else the ordering-table slot
        const draws = byTick.get(L.tick) ?? [];
        const mine = draws.find((q) => q.s === s && q.b === b);
        if (mine) {
          const prev = draws
            .filter((q) => q.b === b && q.bucket === mine.bucket && q.s < s)
            .sort((x, y) => y.s - x.s)[0];
          const prevCtrl = prev ? strip(prev.s).ctrl : undefined;
          // (the head: the lower strip's DR_MODE record, else the ordering-table slot)
          if (!prev || (prevCtrl !== null && prevCtrl !== undefined))
            put(
              bufIndex,
              buf,
              0,
              0x08000000 |
                (prev
                  ? /** @type {number} */ (prevCtrl + 8 + 12 * b) & 0xffffff
                  : (OT_BASE + 0x800 * b + 4 * mine.bucket) & 0xffffff),
            );
        }
      }
      if (ctrl === null || ctrl === undefined) continue;
      const fin = final[s];
      const c = 3 + 3 * s;
      put(c, ctrl, 0, b0 ?? 0);
      put(c, ctrl, 4, b1 ?? 0);
      for (const o of [0x20, 0x24, 0x28, 0x2c, 0x30, 0x34])
        put(c, ctrl, o, o === 0x20 ? fin.pos : o === 0x2c && s === 0 ? vel : 0);
      put(c, ctrl, 0x44, A);
      put(c, ctrl, 0x48, B);
      put(c, ctrl, 0x4c, C);
      for (const o of [0x50, 0x54, 0x58]) put(c, ctrl, o, 0x1000);
      put(c, ctrl, 0x5c, 0);
      put(c, ctrl, 0x60, 0, 0x0000ffff);
      put(c, ctrl, 0x64, OFFSET[0]);
      put(c, ctrl, 0x68, OFFSET[1]);
      put(c, ctrl, 0x6c, SEGMENTS);
      put(c, ctrl, 0x70, fin.act);
      put(c, ctrl, 0x74, 0);
      put(c, ctrl, 0x78, 0x0800, 0x0000ffff);
      for (const o of [0x7c, 0x80, 0x84]) put(c, ctrl, o, 0x1000);
    }
    const [small, ctx, arr] = [ptrs[0], ptrs[1], ptrs[2]];
    put(1, ctx, 0, arr ?? 0);
    put(1, ctx, 4, finalCtxx);
    put(1, ctx, 8, ctxy);
    put(1, ctx, 12, ctxz);
    put(1, ctx, 20, counter);
    put(1, ctx, 24, 3);
    put(1, ctx, 28, 0);
    put(1, ctx, 32, 1);
    put(1, ctx, 36, moved);
    for (let s = 0; s < 6; s++) put(2, arr, 4 * s, strip(s).ctrl ?? 0);
    put(0, small, 0, 0);
    put(0, small, 4, 0x14);
    put(0, small, 12, ctx ?? 0);
    put(0, small, 16, tickFunction);
    // the table by allocation index; a partial word (the top byte the arena's, unknown) carries its flag as a third element
    /** @type {Map<number, [number, number, number?][]>} */
    const byIndex = new Map();
    for (const [a, [word, partial]] of out) {
      const index = blockOf.get(a);
      const block = ptrs[index];
      if (block === null || block === undefined) continue;
      const list = byIndex.get(index) ?? [];
      list.push(partial ? [a - block, word, partial] : [a - block, word]);
      byIndex.set(index, list);
    }
    for (const [index, words] of byIndex) table.push([index, /** @type {any} */ (words)]);
    return table;
  };
}
