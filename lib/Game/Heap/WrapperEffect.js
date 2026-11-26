/**
 * The wrapper-object effect Viktor's special (16 groups) and Neclord's Bats (20 groups) are built from: the Crystal Core Special's engine
 * (an 80-byte object, its 52-byte header and two 40-byte packet arrays, SpecialObjects.js) with its own entry, constants and rolls. The words
 * each group holds when the effect ends, from the code (ve3's setup and tick machine, main.exe's wrapper builder, position roll and animation
 * tick; Suikoden-Bizhawk-HUD notes ASK 71, wrapper_object_rules_ask71.json), checked word for word against 112 Viktor groups (7 recordings)
 * and 20 Bats groups. A word that depends on the camera (the header's screen position, the packets' links and xy) or on the arena before the
 * build (the stale halves) is not given: it stays unknown.
 */

import { sqrt0 } from '../Magic/SpellRNG/shared.js';
import { cameraMatrix, depthOf, rtps } from './HitEffect.js';
import { MEMBER_POSITIONS } from './HitEffectTables.js';
import { OT_BASE } from './SpriteRecord.js';
import { hitSparkWords } from './HitSpark.js';

/** The five sprite frames' words in a 40-byte packet array: word 3 and word 5, and the low halves of words 7 and 9, by frame */
const FRAME_WORDS = [
  [0x79902060, 0x0099207f, 0x3f60, 0x3f7f],
  [0x79904060, 0x0099407f, 0x5f60, 0x5f7f],
  [0x79906060, 0x0099607f, 0x7f60, 0x7f7f],
  [0x79906040, 0x0099605f, 0x7f40, 0x7f5f],
  [0x79904040, 0x0099405f, 0x5f40, 0x5f5f],
];

const FRAME_RECORDS = 0x8009e2f4;
/** Bats' animation data of the castle's Neclord and of the Unwinnable one (ASK 152: word 3 / 5 / 7 low / 9 low of the arrays, the header's resource words) */
const BATS_DATA = {
  frames: FRAME_WORDS,
  records: FRAME_RECORDS,
  header32: 0x8009e408,
  header48: 0x8009e464,
};
const BATS_DATA_L = {
  frames: [
    [0x7990a060, 0x0095a07f, 0xbf60, 0xbf7f],
    [0x7990c060, 0x0095c07f, 0xdf60, 0xdf7f],
    [0x7990e060, 0x0095e07f, 0xff60, 0xff7f],
    [0x7990e040, 0x0095e05f, 0xff40, 0xff5f],
    [0x7990c040, 0x0095c05f, 0xdf40, 0xdf5f],
  ],
  records: 0x8006829c,
  header32: 0x800683b0,
  header48: 0x8006840c,
};

/**
 * The camera's look point at Bats' last draw by the round's camera class (the first rand of the round % 3): the blend reaches the rotation and
 * scale in every class but leaves the look point of class 0 (ASK 73 replays); the screen offset is the origin's projection less the look point's
 */
const BATS_LOOK = [
  [-32, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
];

/** Neclord's place (enemy_data +0x68..0x70 >> 12): the swarm starts there */
const NECLORD_POSITION = [-128, 0, 0];

/**
 * The swarm's context point when Bats' effect ends (ASK 73, from the swarm controller's code): the swarm flies from the caster to the target
 * (state 1, 63 ticks) and back (state 3), the point at each tick a 64th of the way between them, rounded toward zero; the last draw is the
 * last tick of the way back, with z at the bottom of its arc, -9.
 * @param {number | undefined} targetPosition - the target's formation position (1-6); undefined when it is not known
 * @returns {[number, number, number] | undefined}
 */
export function batsContext(targetPosition) {
  // (Neclord's target scan takes the front row only, positions 1-3, ASK 73)
  const member =
    targetPosition === undefined || targetPosition > 3
      ? undefined
      : MEMBER_POSITIONS[targetPosition];
  if (!member) return undefined;
  // (the member's record is ((x + 0x80) << 12, y << 12, z << 12))
  const [bx, by] = [member[0] + 0x80, member[1]];
  return [
    Math.trunc((bx + 63 * NECLORD_POSITION[0]) / 64) + 0,
    Math.trunc((by + 63 * NECLORD_POSITION[1]) / 64) + 0,
    -9,
  ];
}

/** Bats' camera at the effect's last draw: look (0, 0, 0), rotation (-768, 0, 416), translation (0, 0, 1024), scale 3840 (ASK 72) */
const BATS_CAMERA = cameraMatrix([-768, 0, 416], [3840, 3840, 3840]);
const BATS_CAMERA_TRANSLATION = [0, 0, 1024];
/** The sprite quad's corners (base 0x12, 0x11, size 0x1f) and the matrix the packet draw (FUN_800e2734) projects them with: RotMatrix(0, 0x400, 0) scaled by 3840, translation (0, 0, 0x400) */
const SPRITE_CORNERS = [
  [-18, -17],
  [14, -17],
  [-18, 15],
  [14, 15],
];
const SPRITE_MATRIX = cameraMatrix([0, 0x400, 0], [3840, 3840, 3840]);
const SPRITE_TRANSLATION = [0, 0, 0x400];
const u32 = (/** @type {number} */ v) => v >>> 0;
/** A table word [offset, word, flag]: flag 2 marks a word the effect overwrote in part whose rest is not known (nothing known remains of it) */
const norm = (/** @type {[number, number, number?]} */ [o, w, f]) =>
  /** @type {[number, number, number?]} */ (f ? [o, 0, f] : [o, u32(w)]);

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
 * @typedef {[number, [number, number, number?][]][]} WordTable - allocation index -> [byte offset, word] (the format of EnemyMoveWords.js)
 */

/**
 * The words the builder writes only in part, or not at all: the 80-byte object's word 18 (bytes 1-3), the 52-byte header's words 4 and 7 (the high
 * halves) and the allocator's padding after it keep what the arena held before the effect allocated them (when that was known).
 * @param {number} object @param {number | null | undefined} header @param {Map<number, number | undefined> | undefined} prior
 * @param {boolean} [viktor] - Viktor's objects are never drawn: the header's screen position stays the arena's
 * @returns {[WordTable[number][1], WordTable[number][1]]} the object's and the header's extra words
 */
function staleWords(object, header, prior, viktor = false) {
  /** @type {[number, number, number?][]} */
  const objectWords = [];
  /** @type {[number, number, number?][]} */
  const headerWords = [];
  const was = (/** @type {number} */ a) => prior?.get(a);
  const w18 = was(object + 72);
  if (w18 !== undefined) objectWords.push([72, u32((w18 & 0xffffff00) | 0x7f)]);
  else objectWords.push([72, 0, 2]);
  if (header !== null && header !== undefined) {
    const w4 = was(header + 16);
    if (w4 !== undefined) headerWords.push([16, u32((w4 & 0xffff0000) | 0x1000)]);
    else headerWords.push([16, 0, 2]);
    const w7 = was(header + 28);
    if (w7 !== undefined) headerWords.push([28, u32((w7 & 0xffff0000) | 1)]);
    else headerWords.push([28, 0, 2]);
    const pad = was(header + 52);
    if (pad !== undefined) headerWords.push([52, u32(pad)]);
    // (the header's screen position, bits 3-15 and 19-31: nothing draws these objects, so it is what the arena held; the flags 0x20003 are the builder's)
    const w2 = was(header + 8);
    if (w2 !== undefined && viktor) headerWords.push([8, u32((w2 & 0xfff8fff8) | 0x20003)]);
  }
  return [objectWords, headerWords];
}

/**
 * The words of Viktor's 16 groups at the effect's end.
 * @param {{ rolls: number[], first: number, phi?: number, sparkBuffer?: number }} input
 *   sparkBuffer: the draw buffer index at the spawn of the hit spark (the effect's last three allocations), when known;
 *   rolls: the effect's 64 rolls, in order; first: the allocation index of the first group's 80-byte object (the groups follow in fours);
 *   phi: the draw buffer index parity at the build (which packet array holds the last frame), when known
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => WordTable}
 */
export function viktorWords({ rolls, first, phi, sparkBuffer }) {
  return (ptrs, prior) => {
    /** @type {WordTable} */
    const table = [];
    // the builder's 116-byte control block (ASK 180: the builder at ve3's 0x80015224 in v1.0): pointers to the actors of sprites 3, 7 and 16 (the 80-byte blocks) at +12, +28 and +64
    {
      /** @type {[number, number][]} */
      const given = [];
      [
        [12, 2],
        [28, 6],
        [64, 15],
      ].forEach(([offset, j]) => {
        const actor = ptrs[first + 4 * j];
        if (actor !== null && actor !== undefined) given.push([offset, u32(actor)]);
      });
      if (given.length && ptrs[first - 1] !== null && ptrs[first - 1] !== undefined)
        table.push([first - 1, given]);
    }
    for (let j = 0; j < 16; j++) {
      const [r0, r1, r2, r3] = rolls.slice(4 * j, 4 * j + 4);
      const [x, y, z] = position(r1, r2, r3, 140);
      const age = r0 % 48;
      const { idx, cnt, lastSwitch } = animation(age, 86);
      const [object, header, array0, array1] = [0, 1, 2, 3].map((k) => ptrs[first + 4 * j + k]);
      if (object === null || object === undefined) continue;
      const [staleObject, staleHeader] = staleWords(object, header, prior, true);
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
          .map(norm)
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
            .map(norm)
            .concat(staleHeader),
        ]);
      }
      if (phi !== undefined) {
        // the array of the last frame switch holds frame idx, the other the one before it
        const last = (phi + lastSwitch) % 2;
        // the build array (array 1 for phi 0, array 0 for phi 1) keeps its pre-effect words where the builder writes none (the link, the xy
        // words, the high halves of words 7 and 9), and the other array gets a copy of them: nothing draws these objects
        const build = phi === 0 ? array1 : array0;
        const was = (/** @type {number} */ w) =>
          build === null || build === undefined ? undefined : prior?.get(build + 4 * w);
        [array0, array1].forEach((array, a) => {
          if (array === null || array === undefined) return;
          const frame = a === last ? idx : (idx + 4) % 5;
          /** @type {[number, number, number?][]} */
          const words = [
            [4, 0x2c808080],
            [12, FRAME_WORDS[frame][0]],
            [20, FRAME_WORDS[frame][1]],
          ];
          const link = was(0);
          if (link !== undefined) words.push([0, 0x09000000 | (link & 0xffffff)]);
          for (const w of [2, 4, 6, 8]) {
            const word = was(w);
            if (word !== undefined) words.push([4 * w, word]);
          }
          [7, 9].forEach((w, k) => {
            const word = was(w);
            if (word !== undefined)
              words.push([4 * w, (word & 0xffff0000) | FRAME_WORDS[frame][2 + k]]);
            else words.push([4 * w, 0, 2]);
          });
          table.push([first + 4 * j + 2 + a, words.map(norm)]);
        });
      }
    }
    // the hit spark on Neclord, built at +155 ticks: the move's last three allocations (a 52-byte header and two 80-byte arrays)
    const n = ptrs.length;
    const [sparkHeader, sparkArray0, sparkArray1] = [n - 3, n - 2, n - 1].map((k) => ptrs[k]);
    if (
      sparkBuffer !== undefined &&
      n > first + 64 &&
      sparkHeader !== null &&
      sparkHeader !== undefined &&
      sparkArray0 !== null &&
      sparkArray0 !== undefined &&
      sparkArray1 !== null &&
      sparkArray1 !== undefined
    )
      table.push(
        ...hitSparkWords({
          buffer: sparkBuffer,
          header: sparkHeader,
          arrays: [sparkArray0, sparkArray1],
          blocks: [n - 3, n - 2, n - 1],
          prior,
        }),
      );
    return table;
  };
}

/**
 * The words of Bats' 20 groups at the effect's end: positions that never move, the scale the state machine's accumulators leave, and the
 * animation. The packet arrays are given only where both draw buffers hold the same frame (the run's draw parity is then no matter).
 * @param {{ rolls: number[], first: number, context?: [number, number, number], phi?: number, targetPosition?: number, cameraClass?: number, profile?: 'castle' | 'L', later?: boolean }} input
 *   rolls: the move's 80 rolls (60 position rolls, 3 a group, then 20 ages); first: the allocation index of the first group's 80-byte object;
 *   cameraClass: the round's camera class (0-2), which decides the look point and so the screen offset of the projection;
 *   context: the swarm's local offset (the control block's words 0x14-0x16 when the effect ends: its tween's last point), which the objects are drawn
 *   around: with it the header's screen position, the packets' corner points and links are given too (the camera at the last draw is the
 *   effect's own, the game's GTE code and v1.0 sine table are the heap's HitEffect.js); phi: the draw index parity as for Viktor's (0: the build
 *   array is array 1), when the round's draw index is known
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => WordTable}
 */
export function batsWords({
  rolls,
  first,
  context,
  phi,
  targetPosition,
  cameraClass,
  profile = 'castle',
  later = false,
}) {
  // (the Unwinnable Neclord's fight, key NECLORD_L: the same effect with other animation data, ASK 152)
  const data = profile === 'L' ? BATS_DATA_L : BATS_DATA;
  // the screen offset of the camera's look point (the camera class is needed for it)
  const look = cameraClass === undefined ? undefined : BATS_LOOK[cameraClass];
  const offset = look
    ? [0, 1].map(
        (k) =>
          rtps(BATS_CAMERA, BATS_CAMERA_TRANSLATION, [0, 0, 0])[k] -
          rtps(BATS_CAMERA, BATS_CAMERA_TRANSLATION, look)[k],
      )
    : undefined;
  const member = targetPosition === undefined ? undefined : MEMBER_POSITIONS[targetPosition];
  /** the target's place (its record: x + 0x80, y, z) */
  const targetPlace = member ? [member[0] + 0x80, member[1], member[2]] : undefined;
  return (ptrs, prior) => {
    /** @type {WordTable} */
    const table = [];
    /** the last packet of each ordering-table bucket, per draw buffer (the next one in the bucket links to it) */
    const lastInBucket = [new Map(), new Map()];
    // the move's control blocks: the 20-byte one (its handler cleared when the effect is freed) and the 164-byte one, which holds the
    // 20 objects' addresses, the swarm's context point (words 20-22) and the running flag, 0 at the end
    const [small, control] = [ptrs[first - 2], ptrs[first - 1]];
    if (small !== null && small !== undefined)
      table.push([
        first - 2,
        [
          [0, 0],
          [4, 0x14],
          ...(control === null || control === undefined ? [] : [[12, control]]),
          [16, 0],
        ]
          .map(norm)
          // (the allocator's padding word keeps what it held)
          .concat(
            prior?.get(small + 20) === undefined ? [] : [[20, u32(prior.get(small + 20) ?? 0)]],
          ),
      ]);
    if (control !== null && control !== undefined) {
      /** @type {[number, number, number?][]} */
      const words = [[136, 0]];
      for (let j = 0; j < 20; j++) {
        const object = ptrs[first + 4 * j];
        if (object !== null && object !== undefined) words.push([4 * j, u32(object)]);
      }
      if (context) context.forEach((c, k) => words.push([80 + 4 * k, u32(c)]));
      // the swarm's tween (the caster's place, the target's, the state and counters) and the accumulators at the end: the scales' (the 20
      // objects' scale words, shifted up) and the velocities' (the last step before the effect stops)
      if (targetPlace) {
        NECLORD_POSITION.forEach((c, k) => words.push([96 + 4 * k, u32(c)]));
        targetPlace.forEach((c, k) => words.push([112 + 4 * k, u32(c)]));
      }
      [0x1f8001, 0x1f8001, 0x8fc000, 0x7c000, 0x7c000, 0x3e000].forEach((w, k) =>
        words.push([140 + 4 * k, w]),
      );
      // (the Unwinnable Neclord's: the word the Bats never write, the script's tick counter at its stop and its last state, ASK 171)
      // (the word +108 is zeroed in the prompt phase after a round: the Bats of a fight's first round with the Viktor special (the castle's) have its earlier owner's)
      if (profile === 'L' || later) words.push([108, 0]);
      if (profile === 'L' || later) words.push([128, 0], [132, 6]);
      table.push([first - 1, words]);
    }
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
          .map(norm)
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
            [32, data.header32],
            [36, data.records + 0x10 * idx],
            ...(array0 === null || array0 === undefined ? [] : [[40, array0]]),
            ...(array1 === null || array1 === undefined ? [] : [[44, array1]]),
            [48, data.header48],
          ]
            .map(norm)
            .concat(staleHeader),
        ]);
      }
      if (context && offset) {
        // the object's point in the swarm: its scale applied to its place, around the context point; the camera of the last draw
        const P = [
          ((x * 0x1f8) >> 12) + context[0],
          ((y * 0x1f8) >> 12) + context[1],
          ((z * 0x8fc) >> 12) + context[2],
        ];
        const [sx, sy] = rtps(BATS_CAMERA, BATS_CAMERA_TRANSLATION, P);
        const [X, Y] = [sx + offset[0], sy + offset[1]];
        if (header !== null && header !== undefined)
          table.push([
            first + 4 * j + 1,
            [
              [
                8,
                u32(3 | ((cnt === 3 ? 1 : 0) << 16) | ((X & 0x1fff) << 3) | ((Y & 0x1fff) << 19)),
              ],
            ],
          ]);
        // the ordering-table bucket by the point's camera depth; the packets are linked in group order within it
        const bucket = Math.max(
          5,
          Math.min(0x17b, depthOf(BATS_CAMERA, BATS_CAMERA_TRANSLATION, P) >> 2),
        );
        [array0, array1].forEach((array, a) => {
          if (array === null || array === undefined) return;
          const before = lastInBucket[a].get(bucket);
          const link =
            before !== undefined
              ? before & 0xffffff
              : (OT_BASE & 0xffffff) + 0x800 * a + 4 * bucket;
          lastInBucket[a].set(bucket, array);
          /** @type {[number, number, number?][]} */
          const words = [[0, 0x09000000 | link]];
          SPRITE_CORNERS.forEach(([cx, cy], k) => {
            const [dx, dy] = rtps(SPRITE_MATRIX, SPRITE_TRANSLATION, [cx, cy, 0]);
            words.push([8 + 8 * k, u32(((Y + dy) << 16) | ((X + dx) & 0xffff))]);
          });
          table.push([first + 4 * j + 2 + a, words.map(norm)]);
        });
      }
      // the draw copy: the two arrays hold the same frame unless the last switch was on the final tick, when the array of that tick holds
      // frame idx and the other the one before it; the build array (the draw index of the setup tick) keeps its pre-effect high halves of
      // words 7 and 9 for both arrays
      const build = phi === undefined ? undefined : phi === 0 ? array1 : array0;
      const was = (/** @type {number} */ w) =>
        build === null || build === undefined ? undefined : prior?.get(build + 4 * w);
      [array0, array1].forEach((array, a) => {
        if (array === null || array === undefined) return;
        const same = lastSwitch !== 237 - 1;
        const frame =
          same || (phi !== undefined && a === (phi + lastSwitch) % 2) ? idx : (idx + 4) % 5;
        /** @type {[number, number, number?][]} */
        const words = [[4, 0x2c808080]];
        // (a group whose arrays differ needs the parity to say which holds which)
        if (same || phi !== undefined) {
          words.push([12, data.frames[frame][0]], [20, data.frames[frame][1]]);
          [7, 9].forEach((w, k) => {
            const word = was(w);
            if (word !== undefined)
              words.push([4 * w, (word & 0xffff0000) | data.frames[frame][2 + k]]);
            else words.push([4 * w, 0, 2]);
          });
        }
        table.push([first + 4 * j + 2 + a, words.map(norm)]);
      });
    }
    return table;
  };
}

/** Viktor's special's camera, which the plain miss's last draw sees once its load is done (ASK 84 part A: look (-128, 0, 0), rot (-768, 0, 384), scale 5120, translation (0, 0, 1024)) */
const MISS_SCALE = 5120;
const MISS_CAMERA = cameraMatrix([-768, 0, 384], [MISS_SCALE, MISS_SCALE, MISS_SCALE]);
const MISS_TRANSLATION = [0, 0, 1024];
const MISS_LOOK = [-128, 0, 0];
/**
 * @typedef {Object} MissCameraView
 * @property {number[][]} matrix @property {number[]} translation @property {number[]} offset @property {number} scale
 */
/** @type {MissCameraView} Viktor's camera once its load is done */
const MISS_VIEW = {
  matrix: MISS_CAMERA,
  translation: MISS_TRANSLATION,
  offset: [
    rtps(MISS_CAMERA, MISS_TRANSLATION, [0, 0, 0])[0] -
      rtps(MISS_CAMERA, MISS_TRANSLATION, MISS_LOOK)[0],
    rtps(MISS_CAMERA, MISS_TRANSLATION, [0, 0, 0])[1] -
      rtps(MISS_CAMERA, MISS_TRANSLATION, MISS_LOOK)[1],
  ],
  scale: MISS_SCALE,
};
/** The group's sprite quad is drawn with the camera's scale and its own turn: the last draw's angle (0x3c0) in the array drawn on the last tick (the array of the setup's draw index phi: 118 ticks later), the one before's (0x380) in the other */
const MISS_ANGLES = { last: 0x3c0, before: 0x380 };
/** The animation ticks after the setup (8 + 64 + 32 + 15), and the swarm's end scale (1, 1, 0x800): the groups collapse onto the context point */
const MISS_TICKS = 119;

/**
 * The words of a pre-strip party Attack's plain miss on Neclord at its end (ASK 84 part A, 694 of 698 words of one recording exact, 0 wrong): the 20-byte block, the
 * 80-byte control block, and 12 groups of (object, header, packet array, packet array). The camera words (the header's screen position, the packets' xy and links)
 * are given only with `camera` (Viktor's special camera is the one the last draw sees once its load is done); a packet that is first in its ordering-table bucket
 * keeps its link unknown (the special's own primitives can sit there).
 * @param {{ rolls: number[], phi?: number, camera?: boolean | { last: MissCameraView, before: MissCameraView }, foreign?: (array: number, slot: number) => number | null | undefined }} input
 *   rolls: the 48 rolls of the setup (age, x, y, z per group); phi: the draw buffer index parity at the setup tick (which packet array holds the last frame);
 *   foreign: the head of an ordering-table bucket at that array's last draw when another effect drew into it first (its address), null when nothing did (the bucket's slot), undefined
 *   when not known (a packet that is first in its bucket then keeps its link unknown);
 *   camera: true for Viktor's settled camera, or the camera views of the last draw and of the draw before it (CameraLoad.js cameraView of the words at those ticks: a load that is still
 *   running changes the camera between the two draws, and the array drawn before keeps the earlier projection)
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => WordTable}
 */
export function missWords({ rolls, phi, camera = false, foreign }) {
  /** @type {{ last: MissCameraView, before: MissCameraView } | undefined} */
  const views =
    camera === true
      ? {
          last: MISS_VIEW,
          before: MISS_VIEW,
        }
      : camera || undefined;
  return (ptrs, prior) => {
    /** @type {WordTable} */
    const table = [];
    const lastInBucket = [new Map(), new Map()];
    const was = (/** @type {number} */ a) => prior?.get(a);
    const [small, control] = [ptrs[0], ptrs[1]];
    if (control !== null && control !== undefined) {
      /** @type {[number, number, number?][]} */
      const words = [];
      for (let j = 0; j < 12; j++) {
        const object = ptrs[2 + 4 * j];
        if (object !== null && object !== undefined) words.push([4 * j, u32(object)]);
      }
      MISS_LOOK.forEach((c, k) => words.push([48 + 4 * k, u32(c)]));
      words.push([64, 0], [68, 5], [72, 0], [76, 0x01000000]);
      const stale = was(control + 60);
      if (stale !== undefined) words.push([60, u32(stale)]);
      table.push([1, words]);
    }
    if (small !== null && small !== undefined) {
      /** @type {[number, number, number?][]} */
      const words = [
        [0, 0],
        [4, 1],
        [16, 0],
      ];
      if (control !== null && control !== undefined) words.push([12, u32(control)]);
      for (const [o, from] of [
        [8, 8],
        [20, 20],
      ])
        if (was(small + from) !== undefined)
          words.push([o, u32(/** @type {number} */ (was(small + from)))]);
      table.push([0, words]);
    }
    for (let j = 0; j < 12; j++) {
      const age = rolls[4 * j] % 12;
      const [x, y, z] = position(rolls[4 * j + 1], rolls[4 * j + 2], rolls[4 * j + 3], 100);
      const { idx, cnt, lastSwitch } = animation(age, MISS_TICKS);
      const [object, header, array0, array1] = [0, 1, 2, 3].map((k) => ptrs[2 + 4 * j + k]);
      if (object === null || object === undefined) continue;
      const [staleObject, staleHeader] = staleWords(object, header, prior);
      table.push([
        2 + 4 * j,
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
          [52, 1],
          [56, 1],
          [60, 0x800],
          [64, 0],
          [68, 0x7f7f0000],
          [76, 0x20],
        ]
          .map(norm)
          .concat(staleObject),
      ]);
      if (header !== null && header !== undefined)
        table.push([
          3 + 4 * j,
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
            .map(norm)
            .concat(staleHeader),
        ]);
      const last = lastSwitch === MISS_TICKS - 1;
      if (views) {
        // the group's point: its place collapsed by the end scale (1, 1, 0x800) around the context point
        const P = [
          ((x * 1) >> 12) + MISS_LOOK[0],
          ((y * 1) >> 12) + MISS_LOOK[1],
          ((z * 0x800) >> 12) + MISS_LOOK[2],
        ];
        /** @param {MissCameraView} view */
        const screen = (view) => {
          const [sx, sy] = rtps(view.matrix, view.translation, P);
          return [sx + view.offset[0], sy + view.offset[1]];
        };
        // (the header is rewritten by every draw: the last one's position)
        const [headerX, headerY] = screen(views.last);
        if (header !== null && header !== undefined)
          table.push([
            3 + 4 * j,
            [
              [
                8,
                u32(
                  3 |
                    ((last ? 1 : 0) << 16) |
                    ((headerX & 0x1fff) << 3) |
                    ((headerY & 0x1fff) << 19),
                ),
              ],
            ],
          ]);
        [array0, array1].forEach((array, a) => {
          if (array === null || array === undefined) return;
          // (the array drawn on the last tick holds the last draw's projection, the other the one before it; which is which needs the draw index parity)
          const view = phi === undefined ? views.last : a === phi ? views.last : views.before;
          const [X, Y] = screen(view);
          const bucket = Math.max(
            5,
            Math.min(0x17b, depthOf(view.matrix, view.translation, P) >> 2),
          );
          const before = lastInBucket[a].get(bucket);
          lastInBucket[a].set(bucket, array);
          /** @type {[number, number, number?][]} */
          const words = [];
          if (before !== undefined) words.push([0, 0x09000000 | (before & 0xffffff)]);
          else if (foreign) {
            // (the first packet in its bucket links to what the bucket held: another effect's record, or the ordering-table slot)
            const slot = OT_BASE + 0x800 * a + 4 * bucket;
            const head = foreign(a, slot);
            if (head === null) words.push([0, 0x09000000 | (slot & 0xffffff)]);
            else if (head !== undefined) words.push([0, 0x09000000 | (head & 0xffffff)]);
          }
          if (phi !== undefined) {
            const angle = a === phi ? MISS_ANGLES.last : MISS_ANGLES.before;
            const sprite = cameraMatrix([0, angle, 0], [view.scale, view.scale, view.scale]);
            SPRITE_CORNERS.forEach(([cx, cy], k) => {
              const [dx, dy] = rtps(sprite, SPRITE_TRANSLATION, [cx, cy, 0]);
              words.push([8 + 8 * k, u32((((Y + dy) & 0xffff) << 16) | ((X + dx) & 0xffff))]);
            });
          }
          table.push([2 + 4 * j + 2 + a, words.map(norm)]);
        });
      }
      const build = phi === undefined ? undefined : phi === 0 ? array1 : array0;
      const buildWord = (/** @type {number} */ w) =>
        build === null || build === undefined ? undefined : prior?.get(build + 4 * w);
      [array0, array1].forEach((array, a) => {
        if (array === null || array === undefined) return;
        const frame =
          !last || (phi !== undefined && a === (phi + lastSwitch) % 2) ? idx : (idx + 4) % 5;
        /** @type {[number, number, number?][]} */
        const words = [[4, 0x2c808080]];
        if (!last || phi !== undefined) {
          words.push([12, FRAME_WORDS[frame][0]], [20, FRAME_WORDS[frame][1]]);
          [7, 9].forEach((w, k) => {
            const word = buildWord(w);
            if (word !== undefined)
              words.push([4 * w, (word & 0xffff0000) | FRAME_WORDS[frame][2 + k]]);
            else words.push([4 * w, 0, 2]);
          });
        }
        table.push([2 + 4 * j + 2 + a, words.map(norm)]);
      });
    }
    return table;
  };
}

/**
 * Neclord's Lightning at its free (ASK 152 class 3, parts 1, 2, 5; the hp 10000 recording): six members x four groups (a wrapper object, a header and two packet arrays each, in kinds 1-4: 120-byte arrays of 3 prims, 80-byte of 2, and two kinds of 40-byte of 1),
 * all at the member's home. No rolls. Only the words that vary with the member or the arena are given (the rest are the constants of the generated tables): the objects' home x, y, the headers' screen position
 * (the camera of Bats, the round's look point; kind 4 adds the member's hit kick) and array addresses, the arrays' links and corners (the header plus per-kind offsets) and the stale halves.
 * @param {{ cameraClass: number | undefined, characters: number[] | undefined, partyPackets: (slot: number) => [number, number], build?: number, first?: number }} input
 *   build: the array (0 or 1) of the group build's draw index, (idx0 + the move's start tick + 1) % 2: it holds the last tick's frame, the other the tick before (ASK 152), and its words' high halves of 7 and 9 are the pads of both
 *   characters: the roster id of each party slot (the kick is a per-character constant); partyPackets(slot): the two packet arrays of a party member's sprite (the links); first: the allocation index of the first group's object
 * @returns {(ptrs: (number | null)[], prior?: Map<number, number | undefined>) => WordTable}
 */
export function lightningWords({ cameraClass, characters, partyPackets, build, first = 3 }) {
  // (the classes 0 and 2 are recorded: look (-32, 0, 0) and the offset (7, 25) in class 0, look 0 and offset 0 in class 2; class 1 is inferred only)
  const look = cameraClass === undefined ? undefined : BATS_LOOK[cameraClass];
  if (!look) return () => [];
  const offset = [0, 1].map(
    (k) =>
      rtps(BATS_CAMERA, BATS_CAMERA_TRANSLATION, [0, 0, 0])[k] -
      rtps(BATS_CAMERA, BATS_CAMERA_TRANSLATION, look)[k],
  );
  return (ptrs, prior) => {
    /** @type {WordTable} */
    const table = [];
    // the 132-byte control block: the 24 wrapper objects' addresses (by kind, then member), the two flash blocks' addresses and its counters (ASK 152 part 2)
    const control = ptrs[first - 2];
    if (control != null) {
      /** @type {[number, number][]} */
      const words = [];
      // (the control block lists the kinds 1, 2, 4, 3: the recorded block)
      [1, 2, 4, 3].forEach((kind, row) => {
        for (let m = 0; m < 6; m++) {
          const object = ptrs[first + 4 * (4 * m + kind - 1)];
          if (object != null) words.push([4 * (row * 6 + m), u32(object)]);
        }
      });
      [ptrs[first + 96], ptrs[first + 97]].forEach((q, k) => {
        if (q != null) words.push([4 * (24 + k), u32(q)]);
      });
      words.push([4 * 27, 0], [4 * 32, 1]);
      table.push([first - 2, words]);
    }
    const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
      u32(((y & 0xffff) << 16) | (x & 0xffff));
    for (let m = 0; m < 6; m++) {
      const [px, py, pz] = MEMBER_POSITIONS[m + 1];
      const home = [px + 0x80, py, pz];
      const kick = characters === undefined ? undefined : LIGHTNING_KICK[characters[m]];
      /** the screen position of the home at world z, with the camera's offset */
      const screen = (/** @type {number} */ z) => {
        const [sx, sy] = rtps(BATS_CAMERA, BATS_CAMERA_TRANSLATION, [home[0], home[1], z]);
        return [sx + offset[0], sy + offset[1]];
      };
      const [X, Y] = screen(home[2]);
      // (the falling bolt's header at the tick before the last: z = -19)
      const [X0, Y0] = screen(-19);
      const bucket = Math.max(
        5,
        Math.min(
          0x17b,
          depthOf(BATS_CAMERA, BATS_CAMERA_TRANSLATION, [home[0], home[1], -19]) >> 2,
        ),
      );
      const sprites = partyPackets(m + 1);
      const arrays = [1, 2, 3, 4].map((kind) => {
        const base = first + 4 * (4 * m + kind - 1);
        return [ptrs[base + 2], ptrs[base + 3]];
      });
      for (let kind = 1; kind <= 4; kind++) {
        const base = first + 4 * (4 * m + kind - 1);
        const [object, header, a0, a1] = [0, 1, 2, 3].map((k) => ptrs[base + k]);
        if (object == null || header == null || a0 == null || a1 == null) continue;
        if (kind === 4 && !kick) continue;
        const [hx, hy] =
          kind === 4
            ? [X + /** @type {number[]} */ (kick)[0], Y + /** @type {number[]} */ (kick)[1]]
            : [X, Y];
        const [staleObject, staleHeader] = staleWords(object, header, prior);
        table.push([
          base,
          [
            [0, u32(home[0] << 12)],
            [4, u32(home[1] << 12)],
            [24, header],
            ...(kind === 4
              ? [
                  [40, u32(/** @type {number[]} */ (kick)[0])],
                  [44, u32(/** @type {number[]} */ (kick)[1])],
                ]
              : []),
          ]
            .map((w) => norm(/** @type {[number, number]} */ (w)))
            .concat(staleObject),
        ]);
        table.push([
          base + 1,
          [
            [8, u32(((hy & 0x1fff) << 19) | ((hx & 0x1fff) << 3) | (kind === 4 ? 0x20004 : 7))],
            [40, a0],
            [44, a1],
          ]
            .map((w) => norm(/** @type {[number, number]} */ (w)))
            .concat(staleHeader.filter(([o]) => o === 16 || o === 28)),
        ]);
        // the arrays: per prim a link (the next prim's address; the last one's: the bucket's head), the four corners and the pads
        if (build === undefined) return;
        [a0, a1].forEach((array, a) => {
          // (the array of the build's draw index holds the last tick; the other the tick before)
          const role = a === build ? 1 : 0;
          const prims = LIGHTNING_ARRAYS[kind][role];
          const [bx, by] = kind === 1 && role === 0 ? [X0, Y0] : [hx, hy];
          /** @type {[number, number, number?][]} */
          const words = [];
          prims.forEach((corners, p) => {
            const at = 40 * p;
            const last = p === prims.length - 1;
            const head =
              kind === 1 && role === 0
                ? 0x09000000 | ((OT_BASE & 0xffffff) + 0x800 * a + 4 * bucket)
                : kind === 3
                  ? 0x09000000 | ((arrays[3][a] ?? 0) & 0xffffff)
                  : 0x09000000 | (sprites[a] & 0xffffff);
            words.push([at, last ? head : 0x09000000 | ((array + 40 * (p + 1)) & 0xffffff)]);
            corners.forEach(([dx, dy], k) => words.push([at + 8 + 8 * k, xy(bx + dx, by + dy)]));
            // (the pads: the high halves of words 7 and 9 are the build array's before the effect, in both arrays)
            [7, 9].forEach((w, j) => {
              const was = prior?.get((build === 0 ? a0 : a1) + at + 4 * w);
              words.push(
                was === undefined
                  ? [at + 4 * w, 0, 2]
                  : [at + 4 * w, u32((was & 0xffff0000) | LIGHTNING_LOWS[kind][p][j])],
              );
            });
          });
          table.push([base + 2 + a, words.map(norm)]);
        });
      }
    }
    return table;
  };
}

/** The hit kick (a screen offset of the header) of the groups of kind 4, by the character in the slot: the recorded party (ASK 152) */
const LIGHTNING_KICK = /** @type {Record<number, [number, number]>} */ ({
  8: [-3, -19],
  35: [2, -25],
  17: [-8, -19],
  26: [-3, -20],
  33: [0, -21],
  59: [-5, -19],
});

/**
 * The corners of each prim of the Lightning's arrays, as offsets from the header's screen position, by kind and array (ASK 152; the same for all six members). Kind 1's array 0 is drawn one tick earlier: its offsets are from the header at z = -19.
 * @type {Record<number, [number, number][][][]>}
 */
const LIGHTNING_ARRAYS = {
  1: [
    [
      [
        [-19, -162],
        [19, -162],
        [-19, -42],
        [18, -42],
      ],
      [
        [-19, -162],
        [19, -162],
        [-19, -42],
        [18, -42],
      ],
      [
        [-19, -42],
        [26, -42],
        [-19, 3],
        [26, 3],
      ],
    ],
    [
      [
        [-19, -162],
        [19, -162],
        [-19, -42],
        [18, -42],
      ],
      [
        [-19, -162],
        [19, -162],
        [-19, -42],
        [18, -42],
      ],
      [
        [-19, -42],
        [26, -42],
        [-19, 3],
        [26, 3],
      ],
    ],
  ],
  2: [
    [
      [
        [-1, -160],
        [0, -166],
        [-1, -42],
        [0, -43],
      ],
      [
        [-1, -42],
        [1, -44],
        [-1, 2],
        [1, 3],
      ],
    ],
    [
      [
        [0, -160],
        [0, -166],
        [0, -42],
        [0, -43],
      ],
      [
        [0, -42],
        [0, -44],
        [0, 2],
        [0, 3],
      ],
    ],
  ],
  3: [
    [
      [
        [-4, -4],
        [3, -4],
        [-4, 3],
        [3, 3],
      ],
    ],
    [
      [
        [-2, -2],
        [1, -2],
        [-2, 1],
        [1, 1],
      ],
    ],
  ],
  4: [
    [
      [
        [-8, -31],
        [22, -30],
        [-8, -1],
        [22, 0],
      ],
    ],
    [
      [
        [-8, -31],
        [22, -30],
        [-8, -1],
        [22, 0],
      ],
    ],
  ],
};

/** The low halves of words 7 and 9 of each prim of the Lightning's arrays, by kind (the same in both arrays) */
const LIGHTNING_LOWS = /** @type {Record<number, [number, number][]>} */ ({
  1: [
    [0xff00, 0xff27],
    [0xff00, 0xff27],
    [0xaf50, 0xaf7f],
  ],
  2: [
    [0xff28, 0xff4f],
    [0xdfd0, 0xdfff],
  ],
  3: [[0x7f80, 0x7fbf]],
  4: [[0xbf60, 0xbf7f]],
});
