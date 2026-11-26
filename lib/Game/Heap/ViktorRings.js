/**
 * The words the rings of Neclord's Viktor special leave (a group of 6 rings of 32 segments, one 10-segment ring), at the end of the effect: the Soul Eater / Siren ring builder
 * (RingUpdate.js) with the screen clamp and offsets, Viktor's camera at the last draws, and the colour function's gradient. Suikoden-Bizhawk-HUD notes ANSWER to ASK 85 (Viktor ring),
 * viktor_ring_words.mjs: every word the rule gives is exact on F1, Pfast, Pslow and RG (4987 words at the frame before the frees in F1; 843 of 843 under the 6000-byte blocks).
 * Allocation indices of Viktor's special: ring k's header, packet array, link records, packet array, link records at 67 + 5k .. 71 + 5k; the 10-segment ring's at 97 .. 101.
 * Input: the draw buffer of the group's last draw (the tick before the ring free minus 73); everything else is the effect's own.
 */

import { cameraMatrix, depthOf, rtps } from './HitEffect.js';
import { mvmva, ringTick } from './RingUpdate.js';
import { OT_BASE } from './SpriteRecord.js';
import { rcos, rsin, s16 } from './Fixed.js';

/** Viktor's camera at the rings' last draws (look (-128, 0, 0), rot (-768, 0, 384), scale 5120, translation (0, 0, 1024), offsets (124, 32)) */
const CAMERA = cameraMatrix([-768, 0, 384], [5120, 5120, 5120]);
const TRANSLATION = [0, 0, 1024];
const OFFSET = [124, 32];
/** The rings' centre: Neclord's place */
const POSITION = [-128, 0, 0];
const RADIUS = 0x78;
const RINGS = 6;
const COLOUR = [0xc4, 0xc4, 0xff];
const LAST_SCALE = 6080;
const PREVIOUS_SCALE = 6079;
const FIRST = 67;
const SMALL_FIRST = 97;

const u32 = (/** @type {number} */ v) => v >>> 0;
const clamp = (/** @type {number} */ q) => Math.max(-1024, Math.min(1023, q));
const trunc12 = (/** @type {number} */ v) => (v < 0 ? v + 0xfff : v) >> 12;

/** The latitude points of the group (fx_ring_group_init) */
const latitude = (() => {
  const R = -RADIUS;
  /** @type {{ inner: number[], outer: number[] }[]} */
  const lat = [];
  lat.push({
    inner: [0, R],
    outer: [
      trunc12(rsin(Math.trunc(0x400 / RINGS)) * R),
      trunc12(rcos(Math.trunc(0x400 / RINGS)) * R),
    ],
  });
  for (let k = 1; k < RINGS; k++)
    lat.push({
      inner: lat[k - 1].outer,
      outer: [
        trunc12(rsin(Math.trunc(((k + 1) << 10) / RINGS)) * R),
        trunc12(rcos(Math.trunc(((k + 1) << 10) / RINGS)) * R),
      ],
    });
  return lat;
})();
const q = COLOUR.map((c) => Math.trunc(Math.max(c, RINGS) / RINGS));
const colour = (/** @type {number[]} */ c) => (c[2] << 16) | (c[1] << 8) | c[0];

/** the 10-segment ring's constants (fx_ring_disc_update) */
const DISC = {
  n: 10,
  inner: [600, -40],
  outer: [5, -40],
  lastRz: 0x7c0,
  prevRz: 0x7c0 - 0x40,
  lastArg: 393,
  prevArg: 387,
  abr: 2,
  rgb0: 0xff,
  rgb1: 0x10,
};

/**
 * @param {{ lastBuffer: number, trustOld?: boolean }} input - the draw buffer of the group's last draw; trustOld: the words the heap held before the rings' blocks are the arena's own (a fight whose old menu's rewrites are modelled), so the top bytes the strip code never writes are the old words' (ASK 185, 186: the colour words' pads)
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => [number, [number, number, number?][]][]}
 */
export function viktorRingWords({ lastBuffer, trustOld = false }) {
  return (ptrs, prior) => {
    /** @type {Map<number, [number, [number, number, number?][]]>} */
    const byIndex = new Map();
    const put = (
      /** @type {number} */ index,
      /** @type {number} */ offset,
      /** @type {number} */ word,
      mask = 0xffffffff,
    ) => {
      const base = ptrs[index];
      if (base === null || base === undefined) return;
      const old = prior?.get(base + offset);
      /** @type {[number, number, number?]} */
      let entry;
      if (mask === 0xffffffff) entry = [offset, u32(word)];
      // (a word whose top byte is the arena's: only its low 24 bits are claimed, the model's belief about the old top byte is not trusted here: AM2-type ring blocks lie over many owners)
      else if (mask === 0x00ffffff)
        entry =
          trustOld && old !== undefined
            ? [offset, u32((old & ~mask) | (word & mask))]
            : [offset, u32(word & mask), 1];
      else if (old !== undefined) entry = [offset, u32((old & ~mask) | (word & mask))];
      else return;
      const list = byIndex.get(index) ?? [index, []];
      list[1].push(entry);
      byIndex.set(index, list);
    };
    const addr = (/** @type {number} */ index) => ptrs[index] ?? undefined;
    const heads = [new Map(), new Map()];
    for (let k = 0; k < RINGS; k++) {
      const [h, p0, l0, p1, l1] = [0, 1, 2, 3, 4].map((j) => FIRST + 5 * k + j);
      const header = [
        [0, 1],
        [4, 32],
        [12, addr(p0)],
        [16, addr(p1)],
        [20, addr(l0)],
        [24, addr(l1)],
        ...POSITION.map((v, i) => [0x1c + 4 * i, v]),
        [0x28, latitude[k].inner[0]],
        [0x2c, latitude[k].inner[1]],
        [0x30, latitude[k].outer[0]],
        [0x34, latitude[k].outer[1]],
        [0x38, 1],
        [0x3c, 0],
        [0x40, (OFFSET[0] << 16) | 0],
        [0x48, LAST_SCALE],
        [0x4c, LAST_SCALE],
        [0x50, LAST_SCALE],
      ];
      for (const [o, w] of header) if (w !== undefined) put(h, o, w);
      put(h, 0x44, OFFSET[1], 0x0000ffff);
      const rgb0 = q.map((x) => k * x);
      const rgb2 = q.map((x) => (k + 1) * x - 1);
      for (const [b, scale] of /** @type {[number, number][]} */ ([
        [lastBuffer, LAST_SCALE],
        [1 - lastBuffer, PREVIOUS_SCALE],
      ])) {
        const segs = ringTick(
          {
            n: 32,
            pos: POSITION,
            inner: latitude[k].inner,
            outer: latitude[k].outer,
            rot: [0, 0, 0],
            scale,
          },
          { matrix: CAMERA, translation: TRANSLATION },
        );
        const [pi, li] = b ? [p1, l1] : [p0, l0];
        const [pa, la] = [addr(pi), addr(li)];
        if (pa === undefined || la === undefined) continue;
        segs.forEach(({ xy, d }, s) => {
          const [pk, lk] = [36 * s, 12 * s];
          xy.forEach(([x, y], j) =>
            put(
              pi,
              pk + 8 + 8 * j,
              ((clamp(y) + OFFSET[1]) << 16) | ((clamp(x) + OFFSET[0]) & 0xffff),
            ),
          );
          const slot = OT_BASE + 0x800 * b + 4 * d;
          const prev = heads[b].get(slot);
          put(pi, pk, 0x08000000 | ((prev !== undefined ? prev : slot) & 0xffffff));
          put(li, lk, 0x02000000 | ((pa + pk) & 0xffffff));
          put(li, lk + 4, 0xe1000000 | (1 << 5));
          put(li, lk + 8, 0);
          heads[b].set(slot, la + lk);
          put(pi, pk + 4, (0x3b << 24) | colour(rgb0));
          put(pi, pk + 12, colour(rgb0), 0x00ffffff);
          put(pi, pk + 20, colour(rgb2), 0x00ffffff);
          put(pi, pk + 28, colour(rgb2), 0x00ffffff);
        });
      }
    }
    // the 10-segment ring
    {
      const [h, p0, l0, p1, l1] = [0, 1, 2, 3, 4].map((j) => SMALL_FIRST + j);
      const step = Math.trunc(0x1000 / DISC.n);
      for (const [o, w] of /** @type {[number, number | undefined][]} */ ([
        [0, 0],
        [4, DISC.n],
        [12, addr(p0)],
        [16, addr(p1)],
        [20, addr(l0)],
        [24, addr(l1)],
        ...POSITION.map((v, i) => /** @type {[number, number]} */ ([0x1c + 4 * i, v])),
        [0x28, DISC.inner[0]],
        [0x2c, DISC.inner[1]],
        [0x30, DISC.outer[0]],
        [0x34, DISC.outer[1]],
        [0x38, 1],
        [0x3c, 0],
        [0x48, 0x1000],
        [0x4c, 0x1000],
        [0x50, 0x1000],
      ]))
        if (w !== undefined) put(h, o, w);
      // (the ring's rz at its last tick is a halfword: the block's earlier owner keeps the top half, 0x8018 in the ASK 142 hp 7500 recordings, 0 in the castle's)
      put(h, 0x40, DISC.lastRz, 0x0000ffff);
      const hd = [new Map(), new Map()];
      for (const [b, rz0, arg] of /** @type {[number, number, number][]} */ ([
        [lastBuffer, DISC.lastRz, DISC.lastArg],
        [1 - lastBuffer, DISC.prevRz, DISC.prevArg],
      ])) {
        let rz = rz0;
        const [pi, li] = b ? [p1, l1] : [p0, l0];
        const [pa, la] = [addr(pi), addr(li)];
        if (pa === undefined || la === undefined) continue;
        for (let k = 0; k < DISC.n; k++) {
          const M = (/** @type {number} */ z) => cameraMatrix([0, 0, z], [0x1000, 0x1000, 0x1000]);
          const inner = [DISC.inner[0], 0, DISC.inner[1]];
          const outer = [DISC.outer[0], 0, DISC.outer[1]];
          const a0 = mvmva(M(rz), POSITION, inner);
          const o0 = mvmva(M(rz), POSITION, outer);
          const rz1 = s16(rz - (step - arg));
          const a1 = mvmva(M(rz1), POSITION, inner);
          const o1 = mvmva(M(rz1), POSITION, outer);
          rz = s16(rz1 - arg);
          const [pk, lk] = [36 * k, 12 * k];
          [a0, a1, o0, o1].forEach((v, j) => {
            const [x, y] = rtps(CAMERA, TRANSLATION, v).map(clamp);
            put(pi, pk + 8 + 8 * j, ((y + OFFSET[1]) << 16) | ((x + OFFSET[0]) & 0xffff));
          });
          const d = Math.max(1, Math.min(0x17a, depthOf(CAMERA, TRANSLATION, o1) >> 2));
          const slot = OT_BASE + 0x800 * b + 4 * d;
          const prev = hd[b].get(slot);
          put(pi, pk, 0x08000000 | ((prev !== undefined ? prev : slot) & 0xffffff));
          put(li, lk, 0x02000000 | ((pa + pk) & 0xffffff));
          put(li, lk + 4, 0xe1000000 | ((DISC.abr & 3) << 5));
          put(li, lk + 8, 0);
          hd[b].set(slot, la + lk);
          const c = (/** @type {number} */ v) => (v << 16) | (v << 8) | v;
          put(pi, pk + 4, (0x3b << 24) | c(DISC.rgb0));
          put(pi, pk + 12, c(DISC.rgb0), 0x00ffffff);
          put(pi, pk + 20, c(DISC.rgb1), 0x00ffffff);
          put(pi, pk + 28, c(DISC.rgb1), 0x00ffffff);
        }
      }
    }
    return [...byIndex.values()];
  };
}

/** Ring10 draws on the 31 logic ticks that follow its first tick, which is 155 ticks after the special's first allocation (ASK 94) */
export const RING10_START = 155;
export const RING10_TICKS = 31;
/** The group rings are active from 187 to 377 ticks after the special's start (drawn after ring10) */
export const GROUP_RINGS_START = 187;
export const GROUP_RINGS_END = 377;

/**
 * Ring10's ordering-table buckets at j ticks after its first (ASK 94, viktor_ring10_law.mjs, checked on AM2, BM1, BM2 and F1): rz = 0x40 j, arc = (0xc8000 + 0x6400 j) >> 12; each segment inserts its
 * packet and then its link record into the bucket of its fourth vertex's depth, so a bucket's head is the record of the last segment in it.
 * @param {number} j - 1..31
 * @returns {Map<number, number>} bucket -> the index of the segment whose link record heads it
 */
export function ring10Heads(j) {
  const arc = (0xc8000 + 0x6400 * j) >> 12;
  const step = Math.trunc(0x1000 / DISC.n);
  const outer = [DISC.outer[0], 0, DISC.outer[1]];
  let rz = 0x40 * j;
  /** @type {Map<number, number>} */
  const heads = new Map();
  for (let k = 0; k < DISC.n; k++) {
    const M = (/** @type {number} */ z) => cameraMatrix([0, 0, z], [0x1000, 0x1000, 0x1000]);
    const rz1 = s16(rz - (step - arc));
    const o1 = mvmva(M(rz1), POSITION, outer);
    rz = s16(rz1 - arc);
    heads.set(Math.max(1, Math.min(0x17a, depthOf(CAMERA, TRANSLATION, o1) >> 2)), k);
  }
  return heads;
}
