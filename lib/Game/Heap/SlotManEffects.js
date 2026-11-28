/**
 * Slot Man's outcome F (ASK 196 / 198 / 199, the 3c arenas of the slot_man oracle). The move's blocks in allocation order: a 44-byte counter block, the three slot-machine reels ([52 object, 40 A0, 40 A1] each), an
 * 80-byte control block, the move's own 16384-byte loader, then the swarm's twelve groups of [80 wrapper, 52 object, 40 A0, 40 A1].
 * Groups 1-6 are the flying objects (animation 1), 7-12 the hit groups (animation 2); group g belongs to the party member (g - 1) % 6 + 1, whose home is its formation position + (128, 0). The objects' screen
 * position is the projection under the swarm's final camera (look (112, 0, 0), rotation (-768, 0, 352), translation (0, 0, 1024), scale 5888), relative to the look point; the hit groups add the member's
 * kick (an input of the recordings, not derived). The pad halves of the groups' words are the loader image's word at the address (the loader was the last writer there). The arrays' link words are the ordering
 * table's: the head of the group's bucket (a party member's sprite in the same bucket, drawn first, else the table's slot). The reels' final screen positions are the recordings' (the glide to them is not derived).
 * Not given: the reels' depth words and the flying groups' array of the tick before the last, whose camera is already returning (its scale and rotation do not fit one step).
 */
import { cameraMatrix, depthOf, rtps } from './HitEffect.js';
import { MEMBER_POSITIONS } from './HitEffectTables.js';
import { WORD_FLAG } from './MoveWordFlags.js';
import { loaderImage } from './LoaderImage.js';

/** The kick of each member's hit (word 10 of the hit groups' wrappers) */
const KICK = [-3, -6, -8, -3, 0, -5];
const SCALE = 5888;
const MATRIX = cameraMatrix([-768, 0, 352], [SCALE, SCALE, SCALE]);
const TRANSLATION = [0, 0, 1024];
const [X0, Y0] = rtps(MATRIX, TRANSLATION, [0, 0, 0]);
const [XL, YL] = rtps(MATRIX, TRANSLATION, [112, 0, 0]);
/** The three reels' final header positions (step (+24, -6)) */
const REELS = [
  [-306, -96],
  [-282, -102],
  [-258, -108],
];
/** The screen position of a flying object one tick before the last draw (z -14 instead of -3) @param {number} hx @param {number} hy */
const EARLIER = (hx, hy) => {
  const [px, py] = rtps(MATRIX, TRANSLATION, [hx, hy, -14]);
  return [px + X0 - XL, py + Y0 - YL];
};
/** The ordering table's slots: base of buffer 0, the buffers 0x800 apart */
const OT_SLOTS = 0x801ba438;

/**
 * The index of the first group's wrapper among the move's allocations (after the loader), when the move has the front and the twelve groups.
 * @param {number[]} sizes - the move's allocation sizes
 * @returns {number | undefined}
 */
export function swarmFirst(sizes) {
  const loader = sizes.indexOf(16384);
  if (loader !== 11 || sizes[0] !== 44 || sizes[10] !== 80) return undefined;
  for (let r = 0; r < 3; r++)
    if (sizes[1 + 3 * r] !== 52 || sizes[2 + 3 * r] !== 40 || sizes[3 + 3 * r] !== 40)
      return undefined;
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
 * The front's and the twelve groups' words by block.
 * @param {{ first: number, ptrs: (number | null)[], last: number, partyPackets?: (slot: number) => [number, number], prior?: Map<number, number | undefined> }} input - prior: the words before the move's allocations (the reels' pads); first: the index of the first group's wrapper; ptrs: the move's blocks; last: the array (0 or 1) that holds the last tick's draw; partyPackets: the two sprite arrays of a party member (the heads of the buckets)
 * @returns {[number, [number, number, number?][]][]}
 */
export function swarmWords({ first, ptrs, last, partyPackets, prior }) {
  /** @type {[number, [number, number, number?][]][]} */
  const table = [];
  const loader = ptrs[first - 1];
  const image = loaderImage();
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  /** the loader image's word at an address, where the loader reaches @param {number} a */
  const imageAt = (a) =>
    loader != null && a >= loader && a < loader + 16384
      ? view.getUint32(a - loader, true)
      : undefined;
  /**
   * A word of which the writer gives the low part: the high half is the loader image's at the address `from`, else only the low half is known.
   * @param {number} offset @param {number} from @param {number} low @returns {[number, number, number?]}
   */
  const padded = (offset, from, low) => {
    const word = imageAt(from);
    return word === undefined
      ? [offset, low, WORD_FLAG.LOW16]
      : [offset, (((word >>> 16) << 16) | low) >>> 0];
  };

  // the reels and the control blocks (the counters at the front, the 80-byte block before the loader)
  const [counters, control] = [ptrs[0], ptrs[10]];
  const reels = [0, 1, 2].map((r) => [ptrs[1 + 3 * r], ptrs[2 + 3 * r], ptrs[3 + 3 * r]]);
  if (counters != null)
    table.push([
      0,
      [
        ...reels.flatMap(([o], r) =>
          o == null ? [] : [/** @type {[number, number]} */ ([4 * r, o])],
        ),
        [12, 0xf],
        [16, 0xb],
        [20, 0xa],
        [24, 0],
        ...(control == null ? [] : [/** @type {[number, number]} */ ([28, control])]),
        [32, 0],
        [36, 0],
        [40, 5],
      ],
    ]);
  reels.forEach(([o, a0, a1], r) => {
    if (o == null || a0 == null || a1 == null) return;
    const [hx, hy] = REELS[r];
    table.push([
      1 + 3 * r,
      [
        [0, 0x0100010f],
        [4, 1],
        [8, (((hy & 0x1fff) << 19) | ((hx & 0x1fff) << 3) | 2) >>> 0],
        [20, 0x1000],
        [24, 0],
        [32, 0x80075138],
        [36, 0x80075038],
        [40, a0],
        [44, a1],
        [48, 0x8007519c],
      ],
    ]);
    const x0 = hx - 10;
    const y0 = hy - 27;
    const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
      (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;
    /** @type {[number, number][]} */
    const array = [
      [4, 0x2c808080],
      [8, xy(x0, y0)],
      [12, 0x79d04018],
      [16, xy(x0 + 23, y0)],
      [20, 0x0098402f],
      [24, xy(x0, y0 + 31)],
      [32, xy(x0 + 23, y0 + 31)],
    ];
    // (the arrays' uv words: the symbol's (24, 64) cell, 23 x 31; both arrays carry the pad of the array the build copied from (the last tick's), what the memory held there; the object's rounding word is what it held too)
    const source = last === 0 ? a0 : a1;
    /** @param {number} block @param {number} offset @param {number} low @returns {[number, number, number?]} */
    const held = (block, offset, low) => {
      const was = prior?.get(source + offset);
      return was === undefined
        ? [offset, low, WORD_FLAG.LOW16]
        : [offset, (((was >>> 16) << 16) | low) >>> 0];
    };
    table.push(
      [2 + 3 * r, [...array, held(a0, 28, 0x5f18), held(a0, 36, 0x5f2f)]],
      [3 + 3 * r, [...array, held(a1, 28, 0x5f18), held(a1, 36, 0x5f2f)]],
    );
    const rounding = prior?.get(o + 52);
    if (rounding !== undefined) table.push([1 + 3 * r, [[52, rounding]]]);
  });
  if (control != null)
    table.push([
      10,
      [
        ...Array.from({ length: 12 }, (_, g) => {
          const w = ptrs[first + 4 * g];
          return w == null ? [] : [/** @type {[number, number]} */ ([4 * g, w])];
        }).flat(),
        [48, 0xffffff94],
        [52, 0],
        [56, 0xffffffd8],
        [64, 0x30],
        [68, 4],
        [60, 0x05101010],
        [72, 0],
        [76, 0],
      ],
    ]);

  /** the ordering-table bucket of a world point under the final camera @param {number[]} world */
  const bucketOf = (world) =>
    Math.max(5, Math.min(0x17b, depthOf(MATRIX, TRANSLATION, world) >> 2));
  // the buckets of the party members' sprites, drawn first (at home, z 0)
  const home = (/** @type {number} */ k) => {
    const [mx, my] = MEMBER_POSITIONS[k + 1];
    return [mx + 128, my];
  };
  const sprites = Array.from({ length: 6 }, (_, k) => bucketOf([...home(k), 0]));
  /** the link word of an array drawn into a buffer at a bucket @param {number} buffer @param {number} bucket */
  const link = (buffer, bucket) => {
    const member = sprites.indexOf(bucket);
    const head =
      member >= 0 && partyPackets
        ? partyPackets(member + 1)[buffer]
        : OT_SLOTS + 0x800 * buffer + 4 * bucket;
    return (0x09000000 | (head & 0xffffff)) >>> 0;
  };

  for (let g = 1; g <= 12; g++) {
    const base = first + 4 * (g - 1);
    const [wrapper, object, a0, a1] = [ptrs[base], ptrs[base + 1], ptrs[base + 2], ptrs[base + 3]];
    if (wrapper == null || object == null || a0 == null || a1 == null) continue;
    const k = (g - 1) % 6;
    const fly = g <= 6;
    const [hx, hy] = home(k);
    const [px, py] = rtps(MATRIX, TRANSLATION, [hx, hy, fly ? -3 : 0]);
    const X = px + X0 - XL + (fly ? 0 : KICK[k]);
    const Y = py + Y0 - YL;
    /** @type {(number | undefined)[]} */
    const w = Array(20).fill(undefined);
    if (fly) {
      w[0] = (hx + 108) << 12;
      w[1] = hy << 12;
      w[2] = 0x00030fd4;
      w[3] = w[0];
      w[4] = w[1];
      w[5] = 0xb400;
      for (let i = 7; i < 12; i++) w[i] = 0;
      w[12] = 1;
    } else {
      w[0] = hx << 12;
      w[1] = hy << 12;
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
    // (word 18: its low byte 0x7f, the rest the image's)
    const stale18 = imageAt(wrapper + 72);
    table.push([
      base,
      [
        ...w.flatMap((v, i) =>
          v === undefined ? [] : [/** @type {[number, number]} */ ([4 * i, v >>> 0])],
        ),
        ...(stale18 === undefined
          ? []
          : [/** @type {[number, number]} */ ([72, ((stale18 & ~0xff) | 0x7f) >>> 0])]),
      ],
    ]);
    const screen = ((Y & 0x1fff) << 19) | ((X & 0x1fff) << 3) | (fly ? 0x10003 : 0x6);
    /** @type {[number, number, number?][]} */
    const o = [
      [0, fly ? 0x01000101 : 0x05030402],
      [4, 1],
      [8, screen >>> 0],
      [12, 0x10000001],
      padded(16, object + 16, 0x1000),
      [20, fly ? 0x801 : 0x1000],
      [24, 0],
      padded(28, object + 28, fly ? 0x3301 : 0x0001),
      [32, fly ? 0x800ad978 : 0x800ad980],
      [36, fly ? 0x800ad7d0 : 0x800ad860],
      [40, a0],
      [44, a1],
      [48, 0x800ada40],
    ];
    table.push([base + 1, o]);
    // (the arrays' last draw: the hit groups' quad is the same in both arrays, 92 x 92 pixels around the object's position; the flying groups' array of the last tick holds the rotated quad, the other the earlier tick's, which is not derived)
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
    const source = last === 0 ? a0 : a1;
    for (const [index, block, buffer] of /** @type {[number, number, number][]} */ ([
      [base + 2, a0, 0],
      [base + 3, a1, 1],
    ])) {
      // (the bucket of the array's tick: the flying groups' array of the last draw sits at z -3, the one before it at -14, the hit groups at the member's home)
      const bucket = fly ? bucketOf([hx, hy, block === source ? -3 : -14]) : sprites[k];
      /** @type {[number, number, number?][]} */
      const array = [
        [0, link(buffer, bucket)],
        [4, fly ? 0x2c7f7f7f : 0x2e7f7f7f],
        [0xc, fly ? 0x717ac040 : 0x71fb4080],
        [0x14, fly ? 0x003dc07f : 0x003c40bf],
        // (both arrays carry the pad of the array the build copied from: the one of the last tick's draw)
        padded(28, source + 28, fly ? 0xff40 : 0x7f80),
        padded(36, source + 36, fly ? 0xff7f : 0x7fbf),
      ];
      // (the flying groups' array of the tick before: the object one step earlier, z -14 under the same camera, its square rotated 0x40 less (the corners as the game rounds them))
      const earlier = fly && block !== source;
      const [cx, cy] = earlier ? EARLIER(hx, hy) : [X, Y];
      if (!fly || earlier || block === source)
        array.push(
          ...(earlier
            ? [
                [9, -32],
                [31, 9],
                [-32, -10],
                [-10, 31],
              ]
            : corners
          ).map(
            ([dx, dy], i) =>
              /** @type {[number, number]} */ ([
                8 + 8 * i,
                ((((cy + dy) & 0xffff) << 16) | ((cx + dx) & 0xffff)) >>> 0,
              ]),
          ),
        );
      table.push([index, array]);
    }
  }
  return table;
}
