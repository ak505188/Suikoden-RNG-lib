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
import { CAMERA_PRESETS, MEMBER_POSITIONS } from './HitEffectTables.js';
import { WORD_FLAG } from './MoveWordFlags.js';
import { loaderImage } from './LoaderImage.js';
import { cameraAfterOp, presetWords } from './CameraLoad.js';
import { sqrt0 } from '../Magic/SpellRNG/shared.js';

/**
 * The counters of the reels' 44-byte block (words 3-5): the symbol each reel last showed, 10 + the spin's last three draws (the last tick's reel is the first reel).
 * @param {number[] | undefined} reels - the symbols (0..5) of the three reels in the order the AI's spin stores them
 * @returns {[number, number][]}
 */
const counterWords = (reels) =>
  reels === undefined || reels.some((v) => v < 0)
    ? []
    : [
        [12, 10 + reels[2]],
        [16, 10 + reels[1]],
        [20, 10 + reels[0]],
      ];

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
 * @param {{ first: number, ptrs: (number | null)[], last: number, partyPackets?: (slot: number) => [number, number], prior?: Map<number, number | undefined>, shown?: number[] }} input - shown: the symbols the reels last showed; prior: the words before the move's allocations (the reels' pads); first: the index of the first group's wrapper; ptrs: the move's blocks; last: the array (0 or 1) that holds the last tick's draw; partyPackets: the two sprite arrays of a party member (the heads of the buckets)
 * @returns {[number, [number, number, number?][]][]}
 */
export function swarmWords({ first, ptrs, last, partyPackets, prior, shown }) {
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
        ...(shown === undefined
          ? [
              /** @type {[number, number]} */ ([12, 0xf]),
              /** @type {[number, number]} */ ([16, 0xb]),
              /** @type {[number, number]} */ ([20, 0xa]),
            ]
          : counterWords(shown)),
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

/**
 * The index of the first group's wrapper when the move is the three-group one (the lib's 'Slot E', ASK 200 / 201: the 44-byte counters, three reels, the 40-byte control block, the move's own loader, three groups of
 * [80, 52, 40, 40], an 8-byte block).
 * @param {number[]} sizes
 * @returns {number | undefined}
 */
export function threeFirst(sizes) {
  if (
    sizes.length !== 25 ||
    sizes[0] !== 44 ||
    sizes[10] !== 40 ||
    sizes[11] !== 16384 ||
    sizes[24] !== 8
  )
    return undefined;
  for (let r = 0; r < 3; r++)
    if (sizes[1 + 3 * r] !== 52 || sizes[2 + 3 * r] !== 40 || sizes[3 + 3 * r] !== 40)
      return undefined;
  for (let g = 0; g < 3; g++)
    if (
      sizes[12 + 4 * g] !== 80 ||
      sizes[13 + 4 * g] !== 52 ||
      sizes[14 + 4 * g] !== 40 ||
      sizes[15 + 4 * g] !== 40
    )
      return undefined;
  return 12;
}

/** The class camera of a fight: the matrix, the translation, the screen projection of a world point */
const CLASS_VIEWS = [0, 1, 2].map((camera) => {
  const w = CAMERA_PRESETS[camera].map((x) => x >> 12);
  const matrix = cameraMatrix(w.slice(3, 6), w.slice(9, 12));
  const translation = w.slice(6, 9);
  const [x0, y0] = rtps(matrix, translation, [0, 0, 0]);
  const [xl, yl] = rtps(matrix, translation, w.slice(0, 3));
  return {
    scale: w[9],
    project: (/** @type {number[]} */ v) => {
      const [x, y] = rtps(matrix, translation, v);
      return [x + x0 - xl, y + y0 - yl];
    },
    otz: (/** @type {number[]} */ v) => depthOf(matrix, translation, v) >> 2,
  };
});
/** The reels' final headers by camera class (literals of the recordings) */
const THREE_REELS = {
  0: [
    [-59, -54],
    [-35, -60],
    [-11, -66],
  ],
  2: [
    [-75, -64],
    [-51, -70],
    [-27, -76],
  ],
};
/** The first flying object's array of the tick before the last draw, by class: the four corner words and the bucket's head (literals; the member's sprite when 0) */
const THREE_PREVIOUS = {
  0: { corners: [0x001b0012, 0x001c0028, 0x00310011, 0x00320027], bucket: 0 },
  2: { corners: [0xffffffdd, 0x00000007, 0x0029ffdc, 0x002a0006], bucket: 216 },
};

/**
 * The three-group move's words by block (ASK 201), the pad halves the round-start prompt's.
 * @param {{ ptrs: (number | null)[], camera: number, last: number, round: Map<number, number | undefined>, partyPackets?: (slot: number) => [number, number], target: number, fresh: boolean, shown?: number[] }} input - shown: the symbols the reels last showed; fresh: the fight's first round (the dump is from before the menu-open stream's stores: no pad known); target: the member the effect is on (the recordings' constants are member 1's); last: the array that holds the final draw (0 or 1); round: the words at the start of the round
 * @returns {[number, [number, number, number?][]][]}
 */
export function threeWords({ ptrs, camera, last, round, partyPackets, target, fresh, shown }) {
  if ((camera !== 0 && camera !== 2) || target < 1 || target > 6) return [];
  const [tx, ty] = MEMBER_POSITIONS[target];
  const hx = tx + 128;
  const hy = ty;
  const kick = KICK[target - 1];
  /** @type {[number, [number, number, number?][]][]} */
  const table = [];
  const view = CLASS_VIEWS[camera];
  // (the pad halves: the round start's word; where the groups lie over the move's own loader the recordings do not settle whether the image's or the round start's word is the pad: unknown)
  const loader = ptrs[11];
  const wordAt = (/** @type {number} */ a) =>
    fresh || (loader != null && a >= loader && a < loader + 16384) ? undefined : round.get(a);
  /** a word of which the writer gives the low part and the round start the high half @param {number} offset @param {number} from @param {number} low @returns {[number, number, number?]} */
  const padded = (offset, from, low) => {
    const was = wordAt(from);
    return was === undefined
      ? [offset, low, WORD_FLAG.LOW16]
      : [offset, (((was >>> 16) << 16) | low) >>> 0];
  };
  const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
    (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;
  // reels
  const reels = [0, 1, 2].map((r) => [ptrs[1 + 3 * r], ptrs[2 + 3 * r], ptrs[3 + 3 * r]]);
  const counters = ptrs[0];
  if (counters != null)
    table.push([
      0,
      [
        ...reels.flatMap(([o], r) =>
          o == null ? [] : [/** @type {[number, number]} */ ([4 * r, o])],
        ),
        ...counterWords(shown),
        // (the counters' sixth word and the control pointer)
        [24, 0],
        ...(ptrs[10] == null ? [] : [/** @type {[number, number]} */ ([28, ptrs[10]])]),
        [32, 0],
        [36, 0],
      ],
    ]);
  reels.forEach(([o, a0, a1], r) => {
    if (o == null || a0 == null || a1 == null) return;
    const [hx, hy] = THREE_REELS[camera][r];
    table.push([
      1 + 3 * r,
      [
        [0, 0x0100010d],
        [4, 1],
        [8, (((hy & 0x1fff) << 19) | ((hx & 0x1fff) << 3) | 2) >>> 0],
        [12, [0x10000cdc, 0x100000a0, 0x10000048][r]],
        [20, 0x1000],
        [24, 0],
        [32, 0x80075128],
        [36, 0x80075018],
        [40, a0],
        [44, a1],
        [48, 0x8007519c],
      ],
    ]);
    // (the object's pad words and rounding word keep the round start's)
    /** @type {[number, number, number?][]} */
    const keep = [padded(16, o + 16, 0x1000)];
    for (const off of [28, 52])
      if (!fresh && wordAt(o + off) !== undefined)
        keep.push([off, /** @type {number} */ (wordAt(o + off))]);
    table.push([1 + 3 * r, keep]);
    const x0 = hx - 10;
    const y0 = hy - 27;
    /** @type {[number, number][]} */
    const array = [
      [4, 0x2c808080],
      [8, xy(x0, y0)],
      [12, 0x79d06000],
      [16, xy(x0 + 23, y0)],
      [20, 0x00986017],
      [24, xy(x0, y0 + 31)],
      [32, xy(x0 + 23, y0 + 31)],
    ];
    const source = last === 0 ? a0 : a1;
    // (the reels share the lowest bucket: the first's link is the table's slot, the others' the previous reel's array)
    /** @param {number} buffer @returns {[number, number][]} */
    const tagOf = (buffer) => {
      if (r === 0)
        return [[0, (0x09000000 | ((0x801ba438 + 0x800 * buffer + 4 * 5) & 0xffffff)) >>> 0]];
      const previous = reels[r - 1][1 + buffer];
      return previous == null ? [] : [[0, (0x09000000 | (previous & 0xffffff)) >>> 0]];
    };
    const [t0, t1] = [tagOf(0), tagOf(1)];
    table.push(
      [
        2 + 3 * r,
        [...array, ...t0, padded(28, source + 28, 0x7f00), padded(36, source + 36, 0x7f17)],
      ],
      [
        3 + 3 * r,
        [...array, ...t1, padded(28, source + 28, 0x7f00), padded(36, source + 36, 0x7f17)],
      ],
    );
  });
  // the control block and the 8-byte block
  const [control, tiny] = [ptrs[10], ptrs[24]];
  const wrappers = [12, 16, 20].map((i) => ptrs[i]);
  if (control != null)
    table.push([
      10,
      [
        ...[0, 2, 1].flatMap((g, i) =>
          wrappers[g] == null ? [] : [/** @type {[number, number]} */ ([4 * i, wrappers[g]])],
        ),
        [12, 0xffffff94],
        [16, 0],
        [20, 0xffffffd8],
        ...(fresh || wordAt(control + 24) === undefined
          ? []
          : [/** @type {[number, number]} */ ([24, /** @type {number} */ (wordAt(control + 24))])]),
        [28, 0x96],
        [32, 1],
        [36, 0],
      ],
    ]);
  if (tiny != null)
    table.push([
      24,
      [
        [0, 1],
        [4, 2],
      ],
    ]);

  // the three groups: the flying object, the context glyph, the hit group on member 1
  const slot = (/** @type {number} */ buffer, /** @type {number} */ bucket) =>
    (0x09000000 | ((0x801ba438 + 0x800 * buffer + 4 * bucket) & 0xffffff)) >>> 0;
  const member1 = (/** @type {number} */ buffer) =>
    partyPackets ? (0x09000000 | (partyPackets(target)[buffer] & 0xffffff)) >>> 0 : undefined;
  const memberBucket = view.otz([hx, hy, 0]);
  const S = view.scale;
  // (the flying object one unit before the member's home x, the glyph at Slot Man's, the hit group at the member's home with its kick)
  const worlds = [
    [hx - 1, hy, -12],
    [-108, 0, -40],
    [hx, hy, 0],
  ];
  const headers = [view.project(worlds[0]), view.project(worlds[1]), view.project(worlds[2])];
  headers[2] = [headers[2][0] + kick, headers[2][1]];
  // (the constants of the recordings are those of member 1)
  const first = target === 1;
  // (the flying object's and the hit group's positions are fitted on member 1 only)
  const placed = (/** @type {number} */ g) => g === 1 || first;
  /** the rotated square's corner words: the header plus the matrix of rot z 1 and scale s applied to the vertices @param {number[]} head @param {number} s @param {number[][]} vertices */
  const corners = (head, s, vertices) => {
    const M = cameraMatrix([0, 0, 1], [s, s, s]);
    return vertices.map((v) => {
      const [x, y] = rtps(M, [0, 0, 1024], [v[0], v[1], 0]);
      return xy(head[0] + x, head[1] + y);
    });
  };
  const half = (/** @type {number} */ h) => [
    [-h, -h],
    [h, -h],
    [-h, h],
    [h, h],
  ];
  for (let g = 0; g < 3; g++) {
    const base = 12 + 4 * g;
    const [wrapper, object, a0, a1] = [ptrs[base], ptrs[base + 1], ptrs[base + 2], ptrs[base + 3]];
    if (wrapper == null || object == null || a0 == null || a1 == null) continue;
    /** @type {(number | undefined)[]} */
    const w = Array(20).fill(0);
    w[18] = undefined;
    if (g === 0) {
      w[0] = w[3] = (hx + 108) << 12;
      w[1] = w[4] = hy << 12;
      if (first) [w[2], w[5]] = [0x233d4, 0x28000];
      else [w[2], w[5]] = [undefined, undefined];
      w[7] = 0;
      w[8] = 1;
      w[9] = 0x40;
      w[10] = 0;
      w[11] = 0;
    } else if (g === 1) {
      for (let i = 0; i < 6; i++) w[i] = 0;
      for (let i = 7; i < 12; i++) w[i] = 0;
      w[8] = 1;
    } else {
      w[0] = hx << 12;
      w[1] = hy << 12;
      w[8] = 1;
      w[10] = kick;
    }
    w[6] = object;
    w[12] = 1;
    w[13] = w[14] = w[15] = 0x1000;
    w[17] = 0x7f7f0000;
    w[19] = 0x10;
    table.push([
      base,
      [
        ...w.flatMap((v, i) =>
          v === undefined ? [] : [/** @type {[number, number]} */ ([4 * i, v >>> 0])],
        ),
        // (word 18: its low byte 0x7f, the rest the round start's; a recorded stale word is cleared when the round start is not known)
        wordAt(wrapper + 72) === undefined
          ? /** @type {[number, number, number?]} */ ([72, 0, WORD_FLAG.CLEARED])
          : /** @type {[number, number, number?]} */ ([
              72,
              /** @type {number} */ ((wordAt(wrapper + 72) & ~0xff) | 0x7f) >>> 0,
            ]),
      ],
    ]);
    const [X, Y] = headers[g];
    const flags = g === 2 ? 0x20004 : 7;
    table.push([
      base + 1,
      [
        [0, [0x01030c0b, 0x01000101, 0x0a030406][g]],
        [4, 1],
        ...(placed(g)
          ? [
              /** @type {[number, number]} */ ([
                8,
                (((Y & 0x1fff) << 19) | ((X & 0x1fff) << 3) | flags) >>> 0,
              ]),
            ]
          : []),
        [12, 0x10000001],
        padded(16, object + 16, 0x1000),
        [20, g === 1 ? 1 : 0x1000],
        [24, 0],
        padded(28, object + 28, 1),
        [32, [0x800ae028, 0x800adfa4, 0x800adfd0][g]],
        [36, [0x800adcd8, 0x800ada68, 0x800adb48][g]],
        [40, a0],
        [44, a1],
        [48, 0x800ae158],
      ],
    ]);
    // (the object's rounding word, past its 52 bytes: nobody writes it)
    if (!fresh && wordAt(object + 52) !== undefined)
      table.push([base + 1, [[52, /** @type {number} */ (wordAt(object + 52))]]]);
    // the arrays: literal words, both arrays' pads from the first array's round-start word
    const uv0 = [
      [0x6dfb40e0, 0x6dfb40e0],
      [0x66bb4080, 0x66bb4080],
      [0x89d04080, 0x68bb4080],
    ][g];
    const uv1 = [
      [0x003e40ff, 0x003e40ff],
      [0x003a40bf, 0x003a40bf],
      [0x009c40bf, 0x003c40bf],
    ][g];
    const low2 = [0x5fe0, 0x7f80, 0x7f80][g];
    const low3 = [0x5fff, 0x7fbf, 0x7fbf][g];
    // the corners by group; the context glyph's two arrays hold the last two draws of its pulsing scale
    /** @type {number[][]} */
    const quads = [[], []];
    if (g === 0) {
      const prev = THREE_PREVIOUS[camera].corners;
      const final = corners(
        headers[0],
        S,
        half(16).map(([x, y]) => [x + (x > 0 ? 0 : 0), y]),
      );
      // (the vertices run from -16 to +16 inclusive of the +1: the square is 32 wide)
      quads[last] = final;
      // (the other array's header is the tick before's: the recordings' literals, for member 1)
      quads[1 - last] = first ? prev : [];
    } else if (g === 1) {
      // (the array of the final draw holds the smaller pulse)
      quads[last] = corners(headers[1], (S * 0x101) >> 12, half(32));
      quads[1 - last] = corners(headers[1], (S * 0x201) >> 12, half(32));
    } else {
      const square = corners(headers[2], S, [
        [-32, -36],
        [32, -36],
        [-32, 28],
        [32, 28],
      ]);
      quads[0] = square;
      quads[1] = square;
    }
    // the ordering-table links
    /** @param {number} buffer @param {number} bucket @param {boolean} sprite */
    const tag = (buffer, bucket, sprite) =>
      (sprite ? member1(buffer) : undefined) ?? slot(buffer, bucket);
    const tags = [
      [0, 1].map((b) => {
        if (b === last)
          return memberBucket === view.otz(worlds[0]) + 1
            ? tag(b, 0, true)
            : slot(b, view.otz(worlds[0]) + 1);
        if (!first) return undefined;
        const prev = THREE_PREVIOUS[camera].bucket;
        return prev === 0 ? tag(b, 0, true) : slot(b, prev);
      }),
      [0, 1].map((b) => slot(b, view.otz([-108, 0, -40]))),
      [0, 1].map((b) => tag(b, 0, true)),
    ][g];
    [a0, a1].forEach((block, b) => {
      /** @type {[number, number, number?][]} */
      const array = [
        [4, 0x2e7f7f7f],
        [0xc, uv0[b === last ? 1 : 0]],
        [0x14, uv1[b === last ? 1 : 0]],
        padded(28, a0 + 28, low2),
        padded(36, a0 + 36, low3),
        ...(placed(g) ? quads[b] : []).map(
          (word, i) => /** @type {[number, number]} */ ([8 + 8 * i, word]),
        ),
      ];
      if (tags[b] !== undefined) array.unshift([0, /** @type {number} */ (tags[b])]);
      table.push([base + 2 + b, array]);
    });
  }
  return table;
}

/** The sheet 0x800ad320's frames the move C ends on: [h4, h5, prims [e0, e1, tex, b3, w, h, clut, flag][]] (battle.bin) */
/** @type {Record<number, [number, number, number[][]]>} */
const C_FRAMES = {
  27: [
    12,
    248,
    [
      [0, 120, 5, 6, 23, 127, 9, 128],
      [0, 0, 5, 16, 23, 119, 9, 128],
    ],
  ],
  29: [
    12,
    248,
    [
      [0, 96, 5, 3, 23, 127, 9, 128],
      [0, 224, 5, 221, 23, 23, 9, 128],
      [0, 0, 5, 70, 23, 95, 9, 128],
    ],
  ],
  30: [
    12,
    248,
    [
      [0, 96, 5, 6, 23, 127, 9, 128],
      [0, 224, 5, 218, 23, 23, 9, 128],
      [0, 0, 5, 64, 23, 95, 9, 128],
    ],
  ],
  2: [32, 32, [[0, 0, 0, 128, 63, 63, 56, 128]]],
  20: [8, 32, [[0, 0, 7, 76, 31, 31, 16, 0]]],
};
/** Per group of the move C: the object's first word, prim count, header flags, anim / frame pointers, o5 of the last draw and the one before, the frames of the two, the clut / tpage halves of the two */
const C_GROUPS = [
  {
    o0: 0x02020309,
    n: 2,
    flags: 7,
    anim: 0x800ad270,
    frame: 0x800acf6c,
    o5: [0x1000, 0x1000],
    fr: [27, 27],
    clut: [
      [0x613b, 0x3a],
      [0x613b, 0x3a],
    ],
  },
  {
    o0: 0x0602060a,
    n: 3,
    flags: 0x10007,
    anim: 0x800ad27c,
    frame: 0x800acfc4,
    o5: [0x1000, 0x1000],
    fr: [30, 29],
    clut: [
      [0x613b, 0x3a],
      [0x613b, 0x3a],
    ],
  },
  {
    o0: 0x01000102,
    n: 1,
    flags: 7,
    anim: 0x800ad220,
    frame: 0x800acda4,
    o5: [0x101, 0x201],
    fr: [2, 2],
    clut: [
      [0x673a, 0x3a],
      [0x673a, 0x3a],
    ],
  },
  {
    o0: 0x02040506,
    n: 1,
    flags: 0x20004,
    anim: 0x800ad250,
    frame: 0x800acec4,
    o5: [0x1000, 0x1000],
    fr: [20, 20],
    clut: [
      [0x7c90, 0x9c],
      [0x623a, 0x3c],
    ],
  },
];
/** The Slot Man sheet's symbol cells (u, v) by symbol anim 0x0a..0x0f */
const SYMBOL_UV = {
  10: [0, 64],
  11: [48, 64],
  12: [96, 64],
  13: [0, 96],
  14: [72, 64],
  15: [24, 64],
};

/**
 * The index of the first group's wrapper when the move is the four-group one (the lib's 'Slot C': the counters, three reels, the control block, the loader, four groups with 80 / 120-byte arrays for the
 * first two, an 8-byte block).
 * @param {number[]} sizes
 * @returns {number | undefined}
 */
export function fourFirst(sizes) {
  const want = [44, 52, 40, 40, 52, 40, 40, 52, 40, 40, 40, 16384];
  const groups = [80, 52, 80, 80, 80, 52, 120, 120, 80, 52, 40, 40, 80, 52, 40, 40, 8];
  if (sizes.length !== want.length + groups.length) return undefined;
  return [...want, ...groups].every((n, i) => sizes[i] === n) ? 12 : undefined;
}

/**
 * The four-group move's words by block (ASK 203): the effect is on member 1 in the recordings and the geometry is theirs, so other targets and the first group's camera ramp (class 0 only) give only what does not depend on them.
 * @param {{ ptrs: (number | null)[], camera: number, last: number, round: Map<number, number | undefined>, partyPackets?: (slot: number) => [number, number], target: number, fresh: boolean, shown?: number[] }} input - shown: the symbols the reels last showed; last: the array that holds the last draw (0 or 1)
 * @returns {[number, [number, number, number?][]][]}
 */
export function fourWords({ ptrs, camera, last, round, partyPackets, target, fresh, shown }) {
  if (target < 1 || target > 6) return [];
  /** @type {[number, [number, number, number?][]][]} */
  const table = [];
  const [tx, ty] = MEMBER_POSITIONS[target];
  const hx = tx + 128;
  const hy = ty;
  const placed = target === 1;
  const geo1 = placed && camera === 0;
  const loader = ptrs[11];
  const wordAt = (/** @type {number} */ a) =>
    fresh || (loader != null && a >= loader && a < loader + 16384) ? undefined : round.get(a);
  /** a word of which the writer gives the low part and the round start the high half @returns {[number, number, number?]} */
  const padded = (
    /** @type {number} */ offset,
    /** @type {number} */ from,
    /** @type {number} */ low,
  ) => {
    const was = wordAt(from);
    return was === undefined
      ? [offset, low, WORD_FLAG.LOW16]
      : [offset, (((was >>> 16) << 16) | low) >>> 0];
  };
  const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
    (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;
  const project = (/** @type {number[]} */ v) => {
    const [x, y] = rtps(MATRIX, TRANSLATION, v);
    return [x + X0 - XL, y + Y0 - YL];
  };
  // the reels (the result is C's, 1: the symbol 0x0b)
  const sym = 11;
  const [su, sv] = SYMBOL_UV[sym];
  const reels = [0, 1, 2].map((r) => [ptrs[1 + 3 * r], ptrs[2 + 3 * r], ptrs[3 + 3 * r]]);
  const counters = ptrs[0];
  const control = ptrs[10];
  const groups = [0, 1, 2, 3].map((g) =>
    [12 + 4 * g, 13 + 4 * g, 14 + 4 * g, 15 + 4 * g].map((i) => ptrs[i]),
  );
  if (counters != null)
    table.push([
      0,
      [
        ...reels.flatMap(([o], r) =>
          o == null ? [] : [/** @type {[number, number]} */ ([4 * r, o])],
        ),
        [24, 0],
        ...counterWords(shown),
        ...(control == null ? [] : [/** @type {[number, number]} */ ([28, control])]),
        [32, 0],
        [36, 0],
        [40, 1],
      ],
    ]);
  reels.forEach(([o, a0, a1], r) => {
    if (o == null || a0 == null || a1 == null) return;
    const [rx, ry] = REELS[r];
    table.push([
      1 + 3 * r,
      [
        [0, 0x0100010b],
        [4, 1],
        [8, (((ry & 0x1fff) << 19) | ((rx & 0x1fff) << 3) | 2) >>> 0],
        [12, [0x10000cdc, 0x100000a0, 0x10000048][r]],
        padded(16, o + 16, 0x1000),
        [20, 0x1000],
        [24, 0],
        ...(wordAt(o + 28) === undefined
          ? []
          : [/** @type {[number, number]} */ ([28, /** @type {number} */ (wordAt(o + 28))])]),
        [32, 0x80075138 - 8 * (0xf - sym)],
        [36, 0x80075038 - 0x10 * (0xf - sym)],
        [40, a0],
        [44, a1],
        [48, 0x8007519c],
      ],
    ]);
    // (the object's rounding word, past its 52 bytes: nobody writes it)
    if (!fresh && wordAt(o + 52) !== undefined)
      table.push([1 + 3 * r, [[52, /** @type {number} */ (wordAt(o + 52))]]]);
    const x0 = rx - 10;
    const y0 = ry - 27;
    const source = last === 0 ? a0 : a1;
    [a0, a1].forEach((base, b) => {
      const previous = r === 0 ? undefined : reels[r - 1][1 + b];
      const tag =
        r === 0
          ? (0x09000000 | ((0x801ba438 + 0x800 * b + 4 * 5) & 0xffffff)) >>> 0
          : previous == null
            ? undefined
            : (0x09000000 | (previous & 0xffffff)) >>> 0;
      /** @type {[number, number, number?][]} */
      const array = [
        [4, 0x2c808080],
        [8, xy(x0, ry - 27)],
        [12, (0x79d00000 | (sv << 8) | su) >>> 0],
        [16, xy(x0 + 23, y0)],
        [20, (0x00980000 | (sv << 8) | (su + 23)) >>> 0],
        [24, xy(x0, y0 + 31)],
        [32, xy(x0 + 23, y0 + 31)],
        padded(28, source + 28, (((sv + 31) & 255) << 8) | su),
        padded(36, source + 36, (((sv + 31) & 255) << 8) | (su + 23)),
      ];
      if (tag !== undefined) array.unshift([0, tag]);
      table.push([2 + 3 * r + b, array]);
    });
  });
  if (control != null)
    table.push([
      10,
      [
        ...[0, 1, 3, 2].flatMap((g, i) =>
          groups[g][0] == null ? [] : [/** @type {[number, number]} */ ([4 * i, groups[g][0]])],
        ),
        // (the recording's literals are those of member 1's)
        ...(placed
          ? [
              /** @type {[number, number]} */ ([16, hx]),
              /** @type {[number, number]} */ ([20, hy]),
              /** @type {[number, number]} */ ([24, 0]),
              /** @type {[number, number]} */ ([28, 4]),
              /** @type {[number, number]} */ ([32, 0x60]),
              /** @type {[number, number]} */ ([36, 1]),
            ]
          : []),
      ],
    ]);
  if (ptrs[28] != null)
    table.push([
      28,
      [
        [0, 3],
        [4, 5],
      ],
    ]);

  // the groups: the streak flying to the target, the same streak at the target, the pulsing glyph, the hit spark
  const kick = placed ? [-3, -19] : [0, 0];
  const home = project([hx, hy, 0]);
  const headers = [
    undefined,
    placed ? home : undefined,
    placed ? home : undefined,
    placed ? [home[0] + kick[0], home[1] + kick[1]] : undefined,
  ];
  // the first group follows the target under the camera ramping from the class preset to the swarm camera (N 60), z = floor((-300 + 18.75 (k + 1)))
  /** @type {{ S: number, hdr: number[], bucket: number }[]} */
  const ramp = [];
  if (geo1) {
    const start = presetWords(camera);
    const target3 = { look: [112, 0, 0], rotation: [-768, 0, 352], scale: [5888, 5888, 5888] };
    for (const k of [14, 15]) {
      const c = cameraAfterOp(start, target3, 60, k);
      const w = (/** @type {'look' | 'rotation' | 'translation' | 'scale'} */ g) =>
        c[g].map((x) => x >> 12);
      const S = w('scale')[0];
      const m = cameraMatrix(w('rotation'), [S, S, S]);
      const t = w('translation');
      const [ox, oy] = rtps(m, t, [0, 0, 0]);
      const [lx, ly] = rtps(m, t, w('look'));
      const z = Math.floor(-300 + (k + 1) * 18.75);
      const [px, py] = rtps(m, t, [hx, hy, z]);
      ramp[k] = { S, hdr: [px + ox - lx, py + oy - ly], bucket: depthOf(m, t, [hx, hy, z]) >> 2 };
    }
  }
  const member = (/** @type {number} */ buffer) =>
    partyPackets ? (0x09000000 | (partyPackets(target)[buffer] & 0xffffff)) >>> 0 : undefined;
  C_GROUPS.forEach((c, g) => {
    const [wrapper, object, a0, a1] = groups[g];
    if (wrapper == null || object == null || a0 == null || a1 == null) return;
    /** @type {number[]} */
    const w = Array(20).fill(0);
    if (g === 0) w[5] = 0x12c00;
    if (g === 3 && placed) [w[0], w[1], w[10], w[11]] = [hx << 12, hy << 12, kick[0], kick[1]];
    w[6] = object;
    w[8] = 1;
    w[12] = 1;
    w[13] = w[14] = w[15] = 0x1000;
    w[17] = 0x7f7f0000;
    w[19] = 0x10;
    if (g === 1) w[9] = 0xffffffff;
    const unknownWord = [18, 0, WORD_FLAG.CLEARED];
    table.push([
      12 + 4 * g,
      [
        ...w.flatMap((v, i) =>
          i === 18 || (g === 3 && !placed && (i === 0 || i === 1 || i === 10 || i === 11))
            ? []
            : [/** @type {[number, number]} */ ([4 * i, v >>> 0])],
        ),
        wordAt(wrapper + 72) === undefined
          ? /** @type {[number, number, number?]} */ ([72, ...unknownWord.slice(1)])
          : /** @type {[number, number, number?]} */ ([
              72,
              /** @type {number} */ ((wordAt(wrapper + 72) & ~0xff) | 0x7f) >>> 0,
            ]),
      ],
    ]);
    if (!fresh && wordAt(object + 52) !== undefined)
      table.push([13 + 4 * g, [[52, /** @type {number} */ (wordAt(object + 52))]]]);
    const finalHeader = g === 0 ? ramp[15]?.hdr : headers[g];
    table.push([
      13 + 4 * g,
      [
        [0, c.o0],
        [4, c.n],
        ...(finalHeader === undefined
          ? []
          : [
              /** @type {[number, number]} */ ([
                8,
                (((finalHeader[1] & 0x1fff) << 19) | ((finalHeader[0] & 0x1fff) << 3) | c.flags) >>>
                  0,
              ]),
            ]),
        [12, 0x10000001],
        padded(16, object + 16, 0x1000),
        [20, [0x1000, 0x1000, 1, 0x1000][g]],
        [24, 0],
        padded(28, object + 28, 1),
        [32, c.anim],
        [36, c.frame],
        [40, a0],
        [44, a1],
        [48, 0x800ad320],
      ],
    ]);
    const source = last === 0 ? a0 : a1;
    [a0, a1].forEach((base, ai) => {
      // (the array of the last draw plays the first role)
      const rl = ai === last ? 0 : 1;
      const [h4, h5, prims] = C_FRAMES[c.fr[rl]];
      const [clut, tpage] = c.clut[rl];
      const head = g === 0 ? (rl === 0 ? ramp[15] : ramp[14]) : undefined;
      const hdr = g === 0 ? head?.hdr : headers[g];
      const S = g === 0 ? head?.S : SCALE;
      /** @type {[number, number, number?][]} */
      const out = [];
      prims.forEach(([e0, e1, tex, b3, w1, h1, , flag], k) => {
        const off = 0x28 * k;
        const u = ((b3 & 15) * 8 + (flag & 0x80 ? 0x80 : 0)) & 255;
        const v = (((b3 >> 4) * 8 - 128 * Math.floor(((30 + tex) % 20) / 5)) & 255) >>> 0;
        const lastPrim = k === prims.length - 1;
        // the ordering-table link of the last prim: the bucket's head
        /** @type {number | undefined} */
        let tag;
        if (!lastPrim) tag = (0x09000000 | ((base + 0x28 * (k + 1)) & 0xffffff)) >>> 0;
        else if (g === 3) tag = member(ai);
        else if (g === 2 || g === 1) tag = (0x09000000 | (groups[g + 1][2 + ai] & 0xffffff)) >>> 0;
        else if (rl === 0) tag = member(ai);
        else if (ramp[14])
          tag = (0x09000000 | ((0x801ba438 + 0x800 * ai + 4 * ramp[14].bucket) & 0xffffff)) >>> 0;
        if (tag !== undefined) out.push([off, tag]);
        out.push([off + 4, 0x2e7f7f7f]);
        out.push([off + 0xc, ((clut << 16) | (v << 8) | u) >>> 0]);
        out.push([off + 0x14, ((tpage << 16) | (v << 8) | ((u + w1) & 255)) >>> 0]);
        out.push(padded(off + 0x1c, source + off + 0x1c, (((v + h1) & 255) << 8) | u));
        out.push(
          padded(off + 0x24, source + off + 0x24, (((v + h1) & 255) << 8) | ((u + w1) & 255)),
        );
        if (hdr !== undefined && S !== undefined) {
          const s = (S * c.o5[rl]) >> 12;
          const M = cameraMatrix([0, 0, 1], [s, s, s]);
          const vs = [
            [e0 - h4, e1 - h5],
            [w1 + e0 - h4 + 1, e1 - h5],
            [e0 - h4, h1 + e1 - h5 + 1],
            [w1 + e0 - h4 + 1, h1 + e1 - h5 + 1],
          ];
          vs.forEach(([x, y], i) => {
            const [px, py] = rtps(M, [0, 0, 0x400], [x, y, 0]);
            out.push([off + [8, 0x10, 0x18, 0x20][i], xy(hdr[0] + px, hdr[1] + py)]);
          });
        }
      });
      table.push([14 + 4 * g + ai, out]);
    });
  });
  return table;
}

/**
 * The index of the first particle's wrapper when the move is A (the lib's 'Slot A': the counters, three reels, the 168-byte control block, the loader, thirty particles of [80, 52, 40, 40], the particle system's blocks).
 * @param {number[]} sizes
 * @returns {number | undefined}
 */
export function particlesFirst(sizes) {
  if (sizes.length !== 137 || sizes[0] !== 44 || sizes[10] !== 168 || sizes[11] !== 16384)
    return undefined;
  for (let r = 0; r < 3; r++)
    if (sizes[1 + 3 * r] !== 52 || sizes[2 + 3 * r] !== 40 || sizes[3 + 3 * r] !== 40)
      return undefined;
  for (let p = 0; p < 30; p++)
    if (
      sizes[12 + 4 * p] !== 80 ||
      sizes[13 + 4 * p] !== 52 ||
      sizes[14 + 4 * p] !== 40 ||
      sizes[15 + 4 * p] !== 40
    )
      return undefined;
  return 12;
}

/** The key cells of the particle animation (sheet 0x800ad688 frames 11-15): u, v by key */
const PARTICLE_UV = [
  [0x50, 0xb0],
  [0x40, 0xb0],
  [0x30, 0xb0],
  [0x30, 0xa0],
  [0x40, 0xa0],
];
const PARTICLE_REELS = [
  [16, -23],
  [40, -29],
  [64, -35],
];

/**
 * The particle effect's state frame by frame (ASK 204, fitted on the recordings): each of the 30 particles takes three consecutive rolls (x, y, life) at the burst frame and at every respawn.
 * @param {number[]} rolls - the rand() values in the order they are drawn
 * @returns {{ frames: { x: number, y: number, z: number, W7: number, W9: number, W13: number, tick: number, key: number, drawn: boolean }[][], draws: { t: number, i: number, x: number, y: number, z: number, kg: number, key: number, tick: number }[] }}
 */
function simulateParticles(rolls) {
  const trunc32 = (/** @type {number} */ a, /** @type {number} */ b) => Math.trunc((a * b) / 32);
  const kg = (/** @type {number} */ t) => Math.max(0, Math.min(t + 1, 32, 159 - t));
  let k = 0;
  const roll = () => {
    const [d0, d1, d2] = [rolls[k], rolls[k + 1], rolls[k + 2]];
    k += 3;
    const x = (d0 % 98) - 49;
    const r = sqrt0(2500 - x * x);
    const y = r > 0 ? (d1 % (2 * r)) - r : 0;
    const L = Math.floor((d2 * 100) / 32767) % 60;
    return { x, y, L };
  };
  const W5 = -13653;
  const st = Array.from({ length: 30 }, () => ({
    x: 0,
    y: 0,
    L: 0,
    W9: 0,
    W7: 0,
    z: 0,
    W13: 0x1000,
    tick: 5,
    key: 0,
    due: 0,
    n: 0,
    drawn: false,
  }));
  /** @type {any[][]} */
  const frames = [];
  /** @type {any[]} */
  const draws = [];
  // (the arena of the prompt is one frame past the log's last: t = 160)
  for (let t = 0; t <= 160; t++) {
    st.forEach((s, i) => {
      s.drawn = false;
      const advance = () => {
        s.W13 = 0x80 * kg(t);
        s.tick -= 1;
        if (s.tick === 0) {
          s.tick = 5;
          s.key = (s.key + 1) % 5;
        }
        s.drawn = true;
      };
      if (t === s.due && (t === 0 || t <= 127)) {
        let { x, y, L } = roll();
        if (t > 0) {
          const kk = t - 1;
          if (kk > 0 && kk < 32) {
            x = trunc32(x, kk);
            y = trunc32(y, kk);
          }
        }
        if (t > 0) s.n += 1;
        Object.assign(s, { x, y, L, W9: Math.max(L - 1, 0), due: t + L + 1 });
        const c = (((s.n - t) % 3) + 3) % 3;
        const zs = Math.floor((t - s.n + 4096 * c) / 3);
        if (L === 0) {
          s.W7 = 0;
          s.z = zs;
        } else {
          s.W7 = 1;
          s.z = zs + W5;
          advance();
        }
      } else if (t === s.due - 1 && s.W7 === 1) {
        s.W7 = 0;
      } else if (s.W7 === 1) {
        s.W9 = Math.max(s.W9 - 1, 0);
        s.z += W5;
        advance();
      }
      if (s.drawn)
        draws.push({
          t,
          i,
          x: s.x * 4096,
          y: s.y * 4096,
          z: s.z,
          kg: kg(t),
          key: s.key,
          tick: s.tick,
        });
    });
    frames.push(st.map((s) => ({ ...s })));
  }
  return { frames, draws };
}

/**
 * Move A's words by block (ASK 204): the particles of Slot Man's heal, from the effect's rolls.
 * @param {{ ptrs: (number | null)[], camera: number, rolls: number[], shown?: number[], round: Map<number, number | undefined>, fresh: boolean, arrayAt: (t: number) => number, partyHeads?: (bucketOf: (v: number[]) => number) => ((buffer: number, bucket: number) => number | undefined) }} input - arrayAt: the array (0 or 1) a draw at tick t goes into
 * @returns {[number, [number, number, number?][]][]}
 */
export function particleWords({ ptrs, camera, rolls, shown, round, fresh, arrayAt }) {
  /** @type {[number, [number, number, number?][]][]} */
  const table = [];
  const loader = ptrs[11];
  /** the pad source word: the move's own loader's image inside it, else the round start's @param {number} a */
  // (inside the loader the arena holds the image's word only until the allocator's own writes: the recordings show free-list words in the pads of four particles: unknown)
  const wordAt = (a) =>
    loader != null && a >= loader && a < loader + 16384
      ? undefined
      : fresh
        ? undefined
        : round.get(a);
  /** a word of which the writer gives the low part: the high half from the source @returns {[number, number, number?]} */
  const padded = (
    /** @type {number} */ offset,
    /** @type {number} */ from,
    /** @type {number} */ low,
  ) => {
    const was = wordAt(from);
    return was === undefined
      ? [offset, low, WORD_FLAG.LOW16]
      : [offset, (((was >>> 16) << 16) | low) >>> 0];
  };
  const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
    (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;
  const { frames, draws } = simulateParticles(rolls);
  const final = frames[frames.length - 1];
  // the camera of each tick: the class preset ramping to look (-160, 0, 0), scale 5120 over 60 ticks
  const start = presetWords(camera);
  const target = { look: [-160, 0, 0], rotation: [-768, 0, 352], scale: [5120, 5120, 5120] };
  /** @type {Record<number, any>} */
  const views = {};
  const view = (/** @type {number} */ t) => {
    if (views[t]) return views[t];
    const c = cameraAfterOp(start, target, 60, t);
    const w = (/** @type {'look' | 'rotation' | 'translation' | 'scale'} */ g) =>
      c[g].map((x) => x >> 12);
    const S = w('scale')[0];
    const m = cameraMatrix(w('rotation'), [S, S, S]);
    const T = w('translation');
    const [x0, y0] = rtps(m, T, [0, 0, 0]);
    const [xl, yl] = rtps(m, T, w('look'));
    return (views[t] = { S, m, T, off: [x0 - xl, y0 - yl] });
  };
  const groups = Array.from({ length: 30 }, (_, i) =>
    [12 + 4 * i, 13 + 4 * i, 14 + 4 * i, 15 + 4 * i].map((j) => ptrs[j]),
  );
  // the draws: each into its array, the header of the last draw, the links by the head of the bucket in the frame's order
  /** @type {Map<number, { t: number, hdr: number[], tick: number }>} */
  const lastDraw = new Map();
  /** @type {Map<string, number[]>} */
  const arrays = new Map();
  /** @type {Map<string, number>} */
  let heads = new Map();
  let currentT = -1;
  /** @type {number[]} */
  const lastArray = [];
  for (const d of draws) {
    if (d.t !== currentT) {
      heads = new Map();
      currentT = d.t;
    }
    const v = view(d.t);
    const sc = (/** @type {number} */ r) => Math.floor(Math.floor((r * d.kg) / 32) / 4096);
    const pos = [sc(d.x) - 108, sc(d.y), Math.floor(d.z / 4096)];
    const [px, py] = rtps(v.m, v.T, pos);
    const hx = px + v.off[0];
    const hy = py + v.off[1];
    const bucket = depthOf(v.m, v.T, pos) >> 2;
    const a = arrayAt(d.t);
    const base = groups[d.i][2 + a];
    if (base == null) continue;
    const s = (v.S * 0x2000) >> 12;
    const M = cameraMatrix([0, 0, 1], [s, s, s]);
    const corners = [
      [-8, -8],
      [8, -8],
      [-8, 8],
      [8, 8],
    ].map(([x, y]) => {
      const [qx, qy] = rtps(M, [0, 0, 0x400], [x, y, 0]);
      return [hx + qx, hy + qy];
    });
    const key = `${a}:${bucket}`;
    const head = heads.get(key) ?? 0x801ba438 + 0x800 * a + 4 * bucket;
    heads.set(key, base);
    const [u, w] = PARTICLE_UV[d.key];
    arrays.set(`${d.i}:${a}`, [
      (0x09000000 | (head & 0xffffff)) >>> 0,
      0x2e7f7f7f,
      xy(corners[0][0], corners[0][1]),
      ((0x66ba << 16) | (w << 8) | u) >>> 0,
      xy(corners[1][0], corners[1][1]),
      ((0x3c << 16) | (w << 8) | ((u + 15) & 255)) >>> 0,
      xy(corners[2][0], corners[2][1]),
      (((w + 15) & 255) << 8) | u,
      xy(corners[3][0], corners[3][1]),
      (((w + 15) & 255) << 8) | ((u + 15) & 255),
    ]);
    lastDraw.set(d.i, { t: d.t, hdr: [hx, hy], tick: d.tick });
    lastArray[d.i] = a;
  }
  // the particles' blocks
  groups.forEach(([wrapper, object, a0, a1], i) => {
    if (wrapper == null || object == null || a0 == null || a1 == null || !lastDraw.has(i)) return;
    const s = final[i];
    const { hdr, tick } = /** @type {{ hdr: number[], tick: number }} */ (lastDraw.get(i));
    /** @type {(number | undefined)[]} */
    const W = [
      s.x * 4096,
      s.y * 4096,
      s.z,
      0,
      0,
      -13653,
      object,
      s.W7,
      1,
      s.W9,
      0,
      0,
      1,
      s.W13,
      s.W13,
      0x1000,
      0,
      0x7f7f0000,
      undefined,
      0x10,
    ];
    const stale18 = wordAt(wrapper + 72);
    table.push([
      12 + 4 * i,
      [
        ...W.flatMap((v, j) =>
          v === undefined ? [] : [/** @type {[number, number]} */ ([4 * j, v >>> 0])],
        ),
        stale18 === undefined
          ? /** @type {[number, number, number?]} */ ([72, 0, WORD_FLAG.CLEARED])
          : /** @type {[number, number, number?]} */ ([72, ((stale18 & ~0xff) | 0x7f) >>> 0]),
      ],
    ]);
    table.push([
      13 + 4 * i,
      [
        [0, ((s.tick << 24) | (s.key << 16) | 0x0504) >>> 0],
        [4, 1],
        [
          8,
          (((hdr[1] & 0x1fff) << 19) |
            ((hdr[0] & 0x1fff) << 3) |
            7 |
            (tick === 5 ? 0x10000 : 0)) >>>
            0,
        ],
        [12, 0x10000001],
        padded(16, object + 16, 0x1000),
        [20, 0x2000],
        [24, 0],
        padded(28, object + 28, 1),
        [32, 0x800ad5e0],
        [36, 0x800ad3e8 + 0x10 * s.key],
        [40, a0],
        [44, a1],
        [48, 0x800ad688],
      ],
    ]);
    // (the object's rounding word, past its 52 bytes: nobody writes it)
    if (wordAt(object + 52) !== undefined)
      table.push([13 + 4 * i, [[52, /** @type {number} */ (wordAt(object + 52))]]]);
    const source = [a0, a1][lastArray[i]];
    [a0, a1].forEach((base, a) => {
      const words = arrays.get(`${i}:${a}`);
      if (!words) return;
      /** @type {[number, number, number?][]} */
      const out = words.map((w, j) => /** @type {[number, number, number?]} */ ([4 * j, w]));
      out[7] = padded(28, source + 28, words[7]);
      out[9] = padded(36, source + 36, words[9]);
      table.push([14 + 4 * i + a, out]);
    });
  });
  // the reels and the control blocks
  const reels = [0, 1, 2].map((r) => [ptrs[1 + 3 * r], ptrs[2 + 3 * r], ptrs[3 + 3 * r]]);
  const control = ptrs[10];
  if (ptrs[0] != null)
    table.push([
      0,
      [
        ...reels.flatMap(([o], r) =>
          o == null ? [] : [/** @type {[number, number]} */ ([4 * r, o])],
        ),
        ...counterWords(shown),
        [24, 0],
        ...(control == null ? [] : [/** @type {[number, number]} */ ([28, control])]),
        [32, 0],
        [36, 0],
        [40, 2],
      ],
    ]);
  if (control != null)
    table.push([
      10,
      [
        [0, 1],
        [4, 1],
        [8, 0x01000000],
        ...(ptrs[132] == null ? [] : [/** @type {[number, number]} */ ([12, ptrs[132]])]),
        ...groups.flatMap(([w], i) =>
          w == null ? [] : [/** @type {[number, number]} */ ([16 + 4 * i, w])],
        ),
        [0x88, 0xffffff94],
        [0x8c, 0],
        [0x90, 0],
        [0x94, 0xffffffd8],
        [0x98, 3],
        [0x9c, 0x20],
        [0xa0, 0],
        [0xa4, 0],
      ],
    ]);
  const [su, sv] = [96, 64];
  reels.forEach(([o, a0, a1], r) => {
    if (o == null || a0 == null || a1 == null) return;
    const [rx, ry] = PARTICLE_REELS[r];
    table.push([
      1 + 3 * r,
      [
        [0, 0x0100010c],
        [4, 1],
        [8, (((ry & 0x1fff) << 19) | ((rx & 0x1fff) << 3) | 2) >>> 0],
        [12, [0x10000cdc, 0x100000a0, 0x10000048][r]],
        padded(16, o + 16, 0x1000),
        [20, 0x1000],
        [24, 0],
        ...(wordAt(o + 28) === undefined
          ? []
          : [/** @type {[number, number]} */ ([28, /** @type {number} */ (wordAt(o + 28))])]),
        [32, 0x80075120],
        [36, 0x80075008],
        [40, a0],
        [44, a1],
        [48, 0x8007519c],
      ],
    ]);
    if (wordAt(o + 52) !== undefined)
      table.push([1 + 3 * r, [[52, /** @type {number} */ (wordAt(o + 52))]]]);
    const x0 = rx - 10;
    const y0 = ry - 27;
    const source = [a0, a1][arrayAt(frames.length - 1)];
    [a0, a1].forEach((base, b) => {
      const previous = r === 0 ? undefined : reels[r - 1][1 + b];
      /** @type {[number, number, number?][]} */
      const array = [
        [4, 0x2c808080],
        [8, xy(x0, y0)],
        [12, (0x79d00000 | (sv << 8) | su) >>> 0],
        [16, xy(x0 + 23, y0)],
        [20, (0x00980000 | (sv << 8) | (su + 23)) >>> 0],
        [24, xy(x0, y0 + 31)],
        [32, xy(x0 + 23, y0 + 31)],
        padded(28, source + 28, (((sv + 31) & 255) << 8) | su),
        padded(36, source + 36, (((sv + 31) & 255) << 8) | (su + 23)),
      ];
      const tag =
        r === 0
          ? (0x09000000 | ((0x801ba438 + 0x800 * b + 4 * 5) & 0xffffff)) >>> 0
          : previous == null
            ? undefined
            : (0x09000000 | (previous & 0xffffff)) >>> 0;
      if (tag !== undefined) array.unshift([0, tag]);
      table.push([2 + 3 * r + b, array]);
    });
  });
  return table;
}
