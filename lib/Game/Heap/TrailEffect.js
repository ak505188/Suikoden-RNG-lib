/**
 * Grave Master's Attack projectile trail (ASK 152 class 1, ASK 154 item 2, Suikoden-Bizhawk-HUD notes/2026-11-09_vfx_simulator_status.md): ten
 * single-prim sprite-animation objects (the spark's engine, ASK 150), spawned every 3 ticks and living 20, each a 52-byte object and two
 * 40-byte packet arrays. The object k stands where the line from the monster (-128, 0, 0) to 32 units before the victim is at tick 3k:
 * P = S + t * v per axis with v = trunc((E - S) / 30) rounded before the multiplication (inferred from the recorded raw integers, exact in all of them).
 */
import { CAMERA_PRESETS, MEMBER_POSITIONS } from './HitEffectTables.js';
import { cameraMatrix, depthOf, projector } from './HitEffect.js';
import { OT_BASE as SPRITE_OT_BASE } from './SpriteRecord.js';
import { cdiv, sra } from './Fixed.js';

const OT_BASE = SPRITE_OT_BASE & 0xffffff;

/** The trail's objects */
export const TRAIL_OBJECTS = 10;
/** Ticks between two spawns, and the objects' life (draws at ticks 0..19) */
const SPAWN_EVERY = 3;
const LIFE = 20;

/** @param {number} x */
const hex = (x) => (x >>> 0).toString(16).padStart(8, '0');

/**
 * The words of the trail's objects after the move, per object: the header (52 B) and the two arrays' words as 8-digit hex, null where
 * the words are not known (links of a crowded bucket, halves that nothing wrote and the prior does not give).
 * @param {{ camera: number, slot: number, blocks: { header: number, arrays: [number, number] }[], half: (address: number) => number | undefined, resource?: (slot: number) => [number, number], enemyHome?: number[], members?: number }} input
 *   slot: the victim's party slot (1..6); half(address): the 16 bits at the address (4-aligned or +2) before the move wrote there (an earlier set's words are applied here)
 * @returns {{ header: (string | null)[], arrays: (string | null)[][] }[]}
 */
export function trailSets({ camera, slot, blocks, half, resource, enemyHome, members = 6 }) {
  const w = CAMERA_PRESETS[camera].map((x) => x >> 12);
  const scale = cdiv(w[9] << 10, w[8]);
  const m = cameraMatrix(w.slice(3, 6), w.slice(9, 12));
  const look = w.slice(6, 9);
  const project = projector(camera);
  const [mx, my] = MEMBER_POSITIONS[slot];
  // the line: S = (-128, 0, 0), E = (the victim's x - 32, its y, 0), all << 12
  const start = [-128 * 4096, 0, 0];
  const end = [(mx + 0x80 - 32) * 4096, my * 4096, 0];
  // (the y step rounds away from zero, the x step toward it: the recordings' xy words, ASK 154 measured the raw x steps only)
  const v = [
    cdiv(end[0] - start[0], 30),
    Math.sign(end[1] - start[1]) * Math.ceil(Math.abs(end[1] - start[1]) / 30),
    0,
  ];
  const bucketOf = (/** @type {number[]} */ world) =>
    Math.max(5, Math.min(0x17b, depthOf(m, look, world) >> 2));
  const homes = Array.from({ length: TRAIL_OBJECTS }, (_, k) => {
    const t = SPAWN_EVERY * k;
    const world = [0, 1, 2].map((i) => (start[i] + t * v[i]) >> 12);
    const [X, Y] = project(world);
    const depth = depthOf(m, look, world) >> 2;
    return { world, X, Y, depth, bucket: Math.max(5, Math.min(0x17b, depth - 1)) };
  });
  // the actors drawn before a trail object in its bucket: the party's sprite arrays, then the monster's (all at home)
  const actorBuckets = [];
  if (resource && enemyHome && members === 6) {
    for (let s = 1; s <= members; s++) {
      const [px, py, pz] = MEMBER_POSITIONS[s];
      actorBuckets.push({ s, bucket: bucketOf([px + 0x80, py, pz]) });
    }
    actorBuckets.push({ s: members + 1, bucket: bucketOf(enemyHome) });
  }
  // (what an earlier set left in a chunk that a later one reuses is that set's word, known or not)
  /** @type {Map<number, string | null>} */
  const written = new Map();
  const halfOf = (/** @type {number} */ address) => {
    const base = address - (address % 4);
    if (written.has(base)) {
      const word = written.get(base);
      return word == null
        ? undefined
        : (parseInt(word, 16) >>> (address % 4 === 2 ? 16 : 0)) & 0xffff;
    }
    return half(address);
  };
  return homes.map((home, k) => {
    const { header, arrays } = blocks[k];
    const { X, Y, depth } = home;
    const at = (/** @type {number} */ b, /** @type {number} */ i) => arrays[b] + 4 * i;
    // the draw buffer of the spawn tick alternates with the set: the array of the build is A(k & 1), whose padding both arrays carry
    const build = k & 1;
    const pad = (/** @type {number} */ i) => {
      const stale = halfOf(at(build, i) + 2);
      return k === TRAIL_OBJECTS - 1 || stale === undefined ? null : stale;
    };
    const rect = (/** @type {number} */ dx, /** @type {number} */ dy) => [
      sra(dx * scale),
      sra(dy * scale),
    ];
    const [ox, oy] = rect(-15, -12);
    const [dw] = rect(31, 0);
    const [, dh] = rect(0, 23);
    const x0 = X + ox;
    const y0 = Y + oy;
    const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
      (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;
    // the arrays' links: the bucket's head at the array's last draw, the table's empty marker when nothing is in it
    const link = (/** @type {number} */ b) => {
      if (!resource || !enemyHome || members !== 6) return null;
      // the last draw into buffer b: tick 19 or 18 of the object's life, the global tick parity = the buffer
      const last = ((k + 19) & 1) === b ? 19 : 18;
      const tick = SPAWN_EVERY * k + last;
      const bucket = home.bucket;
      const crowded = homes.some(
        (other, j) =>
          j !== k &&
          other.bucket === bucket &&
          SPAWN_EVERY * j <= tick &&
          tick < SPAWN_EVERY * j + LIFE,
      );
      if (crowded) return null;
      /** @type {number | undefined} */
      let head;
      for (const a of actorBuckets)
        if (a.bucket === bucket) head = /** @type {any} */ (resource)(a.s)[b];
      return hex(0x09000000 | ((head ?? OT_BASE + 0x800 * b + 4 * bucket) & 0xffffff));
    };
    const oneArray = (/** @type {number} */ b) => {
      const p7 = pad(7);
      const p9 = pad(9);
      return [
        link(b),
        hex(0x2c808080),
        hex(xy(x0, y0)),
        hex(0x7a10c820),
        hex(xy(x0 + dw, y0)),
        hex(0x0096c83f),
        hex(xy(x0, y0 + dh)),
        p7 === null ? null : hex(((p7 << 16) | 0xdf20) >>> 0),
        hex(xy(x0 + dw, y0 + dh)),
        p9 === null ? null : hex(((p9 << 16) | 0xdf3f) >>> 0),
      ];
    };
    const stale4 = halfOf(header + 0x12);
    const stale7 = halfOf(header + 0x1e);
    const stale7lo = halfOf(header + 0x1c);
    const out = {
      header: [
        hex(0x0404050d),
        hex(1),
        hex((((Y & 0x1fff) << 19) | ((X & 0x1fff) << 3) | 0x20000) >>> 0),
        hex((scale << 16) | ((depth - 2) & 0xffff)),
        stale4 === undefined ? null : hex(((stale4 << 16) | scale) >>> 0),
        hex(0x1000),
        hex(0),
        stale7 === undefined || stale7lo === undefined
          ? null
          : hex(((stale7 << 16) | stale7lo) >>> 0),
        hex(0x800aaa6c),
        hex(0x800aa5cc),
        hex(arrays[0]),
        hex(arrays[1]),
        hex(0x800aab64),
      ],
      arrays: [oneArray(0), oneArray(1)],
    };
    // (the object 0 sits where the menu leaves other words; the object 5 lies on a rounding edge: its xy words are one off in the recordings)
    if (k === 0 || k === 5) {
      out.header.fill(null);
      out.arrays.forEach((a) => a.fill(null));
    }
    out.header.forEach((word, i) => written.set(header + 4 * i, word));
    out.arrays.forEach((words, b) =>
      words.forEach((word, i) => written.set(arrays[b] + 4 * i, word)),
    );
    return out;
  });
}
