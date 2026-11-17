/**
 * The generic hit spark (a 52-byte header and two 80-byte packet arrays, two packets each) Viktor's special builds on Neclord at +155 ticks and frees 19
 * ticks later: its words at the free, from the same wrapper machine as HitEffect.js's hit child, with the enemy-target inputs (Suikoden-Bizhawk-HUD notes
 * ASK 74, spark_rules.py; the header 13 of 13 words and both arrays 20 of 20 exact in two flows, and 91 of 91 and 280 of 280 over seven recordings).
 * The stale high halves (header words 4 and 7, the packets' words 7 and 9) are the arena's at the spawn, which the caller gives.
 */

import { cameraMatrix, depthOf, rtps } from './HitEffect.js';
import { CAMERA_PRESETS } from './HitEffectTables.js';
import { OT_BASE } from './SpriteRecord.js';

/**
 * Entry 1 (Viktor's) and entry 0x12 (McDohl's) of table 0x800aab64: the frames' ticks, the sprites' origin and sprites [x, y, b2, b3, width, height] (battle.bin's lists 0x0a, 0x12..0x18)
 * @type {[number, [number, number], number[][]][]}
 */
const HERO_FRAMES = [
  [3, [8, 8], [[0, 0, 2, 0x42, 15, 15]]],
  [
    4,
    [16, 24],
    [
      [0, 8, 2, 4, 31, 31],
      [0, 4, 2, 0x60, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 8, 31, 31],
      [0, 2, 2, 0xc4, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 12, 31, 31],
      [0, 1, 2, 0xe8, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 0x4c, 31, 31],
      [0, 0, 2, 0xc8, 31, 15],
    ],
  ],
  [
    2,
    [16, 24],
    [
      [0, 8, 2, 0x8c, 31, 31],
      [0, 0, 2, 0xe6, 15, 15],
    ],
  ],
  [2, [16, 24], [[0, 0, 2, 0xc8, 31, 15]]],
  [2, [16, 24], [[0, 0, 2, 0xe6, 15, 15]]],
];

/**
 * Cleo's entry (0x13 of the table at 0x800aab64, battle.bin): 6 frames, 16 x 16 origins
 * @type {[number, [number, number], number[][]][]}
 */
const CLEO_FRAMES = [
  [3, [8, 8], [[0, 0, 2, 66, 15, 15]]],
  [
    5,
    [16, 16],
    [
      [0, 0, 2, 68, 31, 31],
      [0, 0, 2, 204, 31, 15],
    ],
  ],
  [
    3,
    [16, 16],
    [
      [0, 0, 2, 72, 31, 31],
      [0, 0, 2, 236, 31, 15],
    ],
  ],
  [
    3,
    [16, 16],
    [
      [0, 0, 2, 136, 31, 31],
      [0, 0, 2, 232, 31, 15],
    ],
  ],
  [
    2,
    [16, 16],
    [
      [0, 0, 2, 132, 31, 31],
      [0, 0, 2, 200, 31, 15],
    ],
  ],
  [
    2,
    [16, 16],
    [
      [0, 0, 2, 128, 31, 31],
      [0, 0, 2, 230, 15, 15],
    ],
  ],
];

/**
 * Luc's entry (0x11, lists 82..89, battle.bin)
 * @type {[number, [number, number], number[][]][]}
 */
const LUC_FRAMES = [
  [3, [8, 8], [[0, 0, 2, 66, 15, 15]]],
  [4, [24, 24], [[8, 8, 2, 68, 31, 31]]],
  [
    2,
    [24, 24],
    [
      [24, 8, 2, 66, 15, 15],
      [8, 8, 2, 72, 31, 31],
    ],
  ],
  [
    4,
    [24, 24],
    [
      [8, 8, 2, 136, 31, 31],
      [16, 0, 2, 4, 31, 31],
    ],
  ],
  [
    2,
    [24, 24],
    [
      [8, 8, 2, 132, 31, 31],
      [16, 0, 2, 8, 31, 31],
    ],
  ],
  [
    2,
    [24, 24],
    [
      [8, 8, 2, 128, 31, 31],
      [16, 0, 2, 12, 31, 31],
    ],
  ],
  [2, [24, 24], [[16, 0, 2, 76, 31, 31]]],
  [2, [24, 24], [[16, 0, 2, 140, 31, 31]]],
];

const NECLORD_HOME = [-128, 0, 0];

/**
 * The sparks Neclord's hits spawn, by who hits and how () (Suikoden-Bizhawk-HUD ASK 74 / 81, spark_rules.py / spark_party.py): the animation entry (its address, the
 * last frame's list), the sprite table's clut, the camera at the spawn and Neclord's hit point (whether it is his sprite data is not settled).
 * Viktor's special runs on its own camera, look (-128, 0, 0) at Neclord's home, rot (-768, 0, 384), scale 5120, screen position (-2, -48); a party member's CRITICAL hit zooms in, on the fight's camera: look (-128, 0, -20), rot (-864, 0, 512), scale 10000, screen position (-2, -55). All translate (0, 0, 1024); the table slot is 15.
 * @typedef {{ frames: typeof HERO_FRAMES, entry: number, entryAddress: number, lastList: number, clut: number, classCamera?: boolean, rot: number[], scale: number, look: number[], hitPoint: number[] }} SparkKind
 * @type {Record<'VIKTOR' | 'GENERIC' | 'LUC_NORMAL' | 'CLEO_NORMAL' | 'LUC' | 'HERO' | 'CLEO', SparkKind>}
 */
export const SPARK_KINDS = {
  GENERIC: {
    frames: HERO_FRAMES,
    entry: 1,
    entryAddress: 0x800aa9bc,
    lastList: 0x800aa2b4,
    clut: 7,
    classCamera: true,
    rot: [0, 0, 0],
    scale: 0,
    look: [0, 0, 0],
    hitPoint: [-2, -39],
  },
  // the normal sparks of Luc (entry 0) and Cleo (entry 2): the frames of their crit entries, the class camera and clut 7 (ASK 83)
  LUC_NORMAL: {
    frames: LUC_FRAMES,
    entry: 0,
    entryAddress: 0x800aa9a8,
    lastList: 0x800aa21c,
    clut: 7,
    classCamera: true,
    rot: [0, 0, 0],
    scale: 0,
    look: [0, 0, 0],
    hitPoint: [-2, -39],
  },
  CLEO_NORMAL: {
    frames: CLEO_FRAMES,
    entry: 2,
    entryAddress: 0x800aa9d0,
    lastList: 0x800aa4c4,
    clut: 7,
    classCamera: true,
    rot: [0, 0, 0],
    scale: 0,
    look: [0, 0, 0],
    hitPoint: [-2, -39],
  },
  LUC: {
    frames: LUC_FRAMES,
    entry: 0x11,
    entryAddress: 0x800aaa9c,
    lastList: 0x800aa75c,
    clut: 9,
    rot: [-864, 0, 512],
    scale: 10000,
    look: [-128, 0, -20],
    hitPoint: [-2, -39],
  },
  VIKTOR: {
    frames: HERO_FRAMES,
    entry: 1,
    entryAddress: 0x800aa9bc,
    lastList: 0x800aa2b4,
    clut: 7,
    rot: [-768, 0, 384],
    scale: 5120,
    look: NECLORD_HOME,
    hitPoint: [-2, -39],
  },
  HERO: {
    frames: HERO_FRAMES,
    entry: 0x12,
    entryAddress: 0x800aaab0,
    lastList: 0x800aa7f4,
    clut: 9,
    rot: [-864, 0, 512],
    scale: 10000,
    look: [-128, 0, -20],
    hitPoint: [-2, -39],
  },
  CLEO: {
    frames: CLEO_FRAMES,
    entry: 0x13,
    entryAddress: 0x800aaac4,
    lastList: 0x800aa4c4,
    clut: 7,
    rot: [-864, 0, 512],
    scale: 10000,
    look: [-128, 0, -20],
    hitPoint: [-2, -39],
  },
};

/**
 * A monster the party hits (ASK 99): its actor position at the damage tick, the spark's hit point (a per-monster constant, source not found), the sprite table slot of the spark's sprite (15 in Neclord's fight; 16 for Kobold and 17 for Banshee, Clay Doll and Wyvern in theirs: the fights' sprite resources, source not found) and the fight's camera: a single-monster
 * fight looks at the origin (rot (-864, 0, 800), scale 5376), a group fight at the target's x and y with z -20 (rot (-864, 0, 512), scale 10000).
 * @typedef {{ home: number[], hitPoint: number[], tableSlot: number | null, clutRow: number | null, camera: { look: number[], rot: number[], scale: number } }} SparkTarget
 */

/** the single-monster fight's camera (ASK 99: the round camera block at the spawn tick) */
export const SINGLE_FIGHT_CAMERA = { look: [0, 0, 0], rot: [-864, 0, 800], scale: 5376 };

/**
 * The hit points of the monsters recorded in a single-monster fight (ASK 98 batch 2 / ASK 99: integers that reproduce the recorded header X, Y at every position of the monster, 11 of 11 exact).
 * The sprite resource or frame at the damage tick is the likely source; no monster-record field maps to it. Group-fight monsters (Hawk Man, Strong Arm) are not fitted: their positions
 * have fractions the recorded words did not keep.
 * @type {Record<string, [number, number]>}
 */
export const SPARK_HIT_POINTS = {
  BANSHEE: [-8, -43],
  CLAY_DOLL: [15, -30],
  DAGON: [-8, -21],
  DEVIL_ARMOR: [-4, -43],
  ELITE_SOLDIER_1: [-4, -40],
  KOBOLD_SWORD: [-11, -40],
  KOBOLD_BOW: [-5, -32],
  NINJA: [-4, -41],
  RABBIT_BIRD: [1, -24],
  SIREN_2: [-3, -36],
  WYVERN: [25, -27],
};

const TABLE_SLOT = 15;

/** @param {number} v arithmetic shift of the game's division by 4096 (rounds toward zero) */
const sra = (v) => (v < 0 ? v + 0xfff : v) >> 12;
/** @param {number} x @param {number} y */
const xy = (x, y) => (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;

/**
 * @typedef {[number, [number, number][]][]} WordTable - allocation index -> [byte offset, word]
 */

/**
 * The words of the spark's three blocks at the end.
 * @param {{ kind?: keyof typeof SPARK_KINDS, cameraClass?: number, target?: SparkTarget, buffer: number, header: number, arrays: [number, number], blocks: [number, number, number], prior?: Map<number, number | undefined> }} input
 *   target: a monster other than Neclord (ASK 98 / 99): its position, hit point and the fight's camera replace Neclord's home, the kind's hit point and the camera class
 *   buffer: the draw buffer index at the spawn tick; header / arrays: the blocks' addresses; blocks: their allocation indices (header, array 0, array 1);
 *   prior: each block word's value from before the allocation (the stale halves)
 * @returns {WordTable}
 */
export function hitSparkWords({
  kind = 'VIKTOR',
  cameraClass,
  target,
  buffer,
  header,
  arrays,
  blocks,
  prior,
}) {
  const {
    frames: FRAMES,
    hitPoint,
    entry,
    entryAddress,
    lastList,
    clut: CLUT_INDEX,
  } = SPARK_KINDS[kind];
  // the camera: the kind's own, or the class preset the round settled to (the attackers without hit art of their own: ASK 82)
  const own = SPARK_KINDS[kind];
  const preset =
    own.classCamera && !target
      ? CAMERA_PRESETS[/** @type {number} */ (cameraClass)].map((x) => x >> 12)
      : undefined;
  const look = target ? target.camera.look : preset ? preset.slice(0, 3) : own.look;
  const rot = target ? target.camera.rot : preset ? preset.slice(3, 6) : own.rot;
  const translation = target ? [0, 0, 1024] : preset ? preset.slice(6, 9) : [0, 0, 1024];
  const SCALE = target ? target.camera.scale : preset ? preset[9] : own.scale;
  const home = target ? target.home : NECLORD_HOME;
  const hit = target ? target.hitPoint : hitPoint;
  const camera = cameraMatrix(rot, [SCALE, SCALE, SCALE]);
  // Neclord's screen position: his home's projection relative to the camera's look point (nothing when it looks at him), the hit point offsetting it
  const [x0, y0] = rtps(camera, translation, [0, 0, 0]);
  const [xl, yl] = rtps(camera, translation, look);
  const [xh, yh] = rtps(camera, translation, home);
  const X = xh + x0 - xl + sra(hit[0] * SCALE);
  const Y = yh + y0 - yl + sra(hit[1] * SCALE);
  const depth = depthOf(camera, translation, home) >> 2;
  const bucket = Math.max(5, Math.min(0x17b, depth - 1));
  /** @param {number} address the 16-bit half at an address, from the words before the spark (undefined: not known) */
  const half = (address) => {
    const word = prior?.get(address - (address % 4));
    return word === undefined ? undefined : (word >>> (address % 4 === 2 ? 16 : 0)) & 0xffff;
  };

  // (the sprite table slot and the clut row of the spark's sprites: Neclord's fight's, or the target's fight's; null: not known, the words that hold them are not given)
  const spriteSlot = target ? target.tableSlot : TABLE_SLOT;
  const clutRow = target ? target.clutRow : CLUT_INDEX;
  const uv = (/** @type {number[]} */ sprite) => {
    const [, , b2, b3, width, height] = sprite;
    const index = ((spriteSlot ?? 0) + b2) & 0xff;
    const k = Math.floor((index % 20) / 5);
    const slotX = (Math.floor(index / 20) * 5 + (index % 5)) * 64 + 0x140;
    const tpage =
      spriteSlot === null ? undefined : (1 << 7) | ((k >> 1) << 4) | ((slotX >> 6) & 0xf);
    const clut = clutRow === null ? undefined : (((clutRow & 0xff) + 0x1e0) << 6) | (0x100 >> 4);
    return { tpage, clut, u: (b3 & 15) * 8, v: (k & 1) * 128 + (b3 >> 4) * 8, width, height };
  };

  // the two draw buffers' two packets: words, and where each packet's stale halves (words 7 and 9) come from
  const packets = [0, 1].map((b) =>
    [0, 1].map((p) => ({
      w: [0, 0x2c808080, 0, 0, 0, 0, 0, 0, 0, 0],
      pad: [
        [b, p, 7],
        [b, p, 9],
      ],
    })),
  );
  const setFrame = (/** @type {number} */ b, /** @type {number} */ f) => {
    FRAMES[f][2].forEach((sprite, i) => {
      const { tpage, clut, u, v, width, height } = uv(sprite);
      const w = packets[b][i].w;
      w[3] = clut === undefined ? undefined : ((clut << 16) | (v << 8) | u) >>> 0;
      w[5] = tpage === undefined ? undefined : ((tpage << 16) | (v << 8) | (u + width)) >>> 0;
      w[7] = ((v + height) << 8) | u;
      w[9] = (((v + height) << 8) | (u + width)) >>> 0;
    });
  };
  const copy = (/** @type {number} */ to, /** @type {number} */ from, /** @type {number} */ f) => {
    FRAMES[f][2].forEach((_, i) => {
      packets[to][i] = { w: [...packets[from][i].w], pad: packets[from][i].pad.map((x) => [...x]) };
    });
  };
  const bufferAt = (/** @type {number} */ t) => buffer ^ (t & 1);
  let frame = 0;
  let counter = FRAMES[0][0];
  let field = 0;
  let animating = true;
  const links = [
    [0, 0],
    [0, 0],
  ];
  setFrame(bufferAt(0), 0);
  copy(1 - bufferAt(0), bufferAt(0), 0);
  for (let t = 0; t <= 20; t++) {
    const b = bufferAt(t);
    if (animating) {
      counter--;
      if (counter === 0) {
        if (frame + 1 < FRAMES.length) frame++;
        else animating = false;
        counter = FRAMES[frame][0];
        field = 2;
        setFrame(b, frame);
      }
    }
    if (t === 20) break;
    if (field === 2) field = 1;
    else if (field === 1) {
      field = 0;
      copy(b, 1 - b, frame);
    }
    const [, origin, sprites] = FRAMES[frame];
    for (let i = sprites.length - 1; i >= 0; i--) {
      const [sx, sy, , , width, height] = sprites[i];
      const x0 = X + sra((sx - origin[0]) * SCALE);
      const y0 = Y + sra((sy - origin[1]) * SCALE);
      const dw = sra(width * SCALE);
      const dh = sra(height * SCALE);
      const p = packets[b][i];
      links[b][i] =
        sprites.length === 2 && i === 0 ? arrays[b] + 0x28 : OT_BASE + 0x800 * b + 4 * bucket;
      p.w[2] = xy(x0, y0);
      p.w[4] = xy(x0 + dw, y0);
      p.w[6] = xy(x0, y0 + dh);
      p.w[8] = xy(x0 + dw, y0 + dh);
    }
  }

  /** @type {WordTable} */
  const table = [];
  // the header
  const s4 = half(header + 0x12);
  const s7 = half(header + 0x1e);
  /** @type {[number, number | undefined][]} */
  const headerWords = [
    [
      0,
      ((FRAMES[FRAMES.length - 1][0] << 24) |
        ((FRAMES.length - 1) << 16) |
        (FRAMES.length << 8) |
        entry) >>>
        0,
    ],
    [4, 2],
    [8, ((Y & 0x1fff) << 19) | ((X & 0x1fff) << 3) | 0x20000],
    [12, (SCALE << 16) | ((depth - 2) & 0xffff)],
    [16, s4 === undefined ? undefined : (s4 << 16) | SCALE],
    [20, 0x1000],
    [24, 0],
    [28, s7 === undefined ? undefined : s7 << 16],
    [32, entryAddress],
    [36, lastList],
    [40, arrays[0]],
    [44, arrays[1]],
    [48, 0x800aab64],
  ];
  table.push([
    blocks[0],
    headerWords.flatMap(([o, w]) =>
      w === undefined ? [] : [/** @type {[number, number]} */ ([o, w >>> 0])],
    ),
  ]);
  // the arrays
  for (let b = 0; b < 2; b++) {
    /** @type {[number, number][]} */
    const words = [];
    for (let p = 0; p < 2; p++) {
      const packet = packets[b][p];
      packet.w.forEach((value, i) => {
        const offset = 0x28 * p + 4 * i;
        if (i === 0) words.push([offset, (0x09000000 | (links[b][p] & 0xffffff)) >>> 0]);
        else if (i === 7 || i === 9) {
          const [bb, pp] = packet.pad[i === 7 ? 0 : 1];
          const stale = half(arrays[bb] + 0x28 * pp + 4 * i + 2);
          if (stale !== undefined) words.push([offset, ((stale << 16) | value) >>> 0]);
        } else if (value !== undefined) words.push([offset, value >>> 0]);
      });
    }
    table.push([blocks[1 + b], words]);
  }
  return table;
}

/** @typedef {keyof typeof SPARK_KINDS} SparkKindName */

/** The kind of spark by animation entry: normal hits use entries 0 / 1 / 2, critical hits 17 / 18 / 19 (the others are not decoded) */
const KIND_BY_ENTRY = {
  normal: /** @type {Record<number, keyof typeof SPARK_KINDS>} */ ({
    0: 'LUC_NORMAL',
    1: 'GENERIC',
    2: 'CLEO_NORMAL',
  }),
  crit: /** @type {Record<number, keyof typeof SPARK_KINDS>} */ ({
    17: 'LUC',
    18: 'HERO',
    19: 'CLEO',
  }),
};

/**
 * @param {number} entry - the animation entry of the character's spark (SparkEntries.js)
 * @param {boolean} crit
 * @returns {keyof typeof SPARK_KINDS | undefined} undefined for an entry whose frames are not decoded
 */
export function sparkKindForEntry(entry, crit) {
  return (crit ? KIND_BY_ENTRY.crit : KIND_BY_ENTRY.normal)[entry];
}

/**
 * How long a spark lives: the sum of its frames' ticks (19 for the generic entries, Luc's 21, Cleo's 18).
 * @param {keyof typeof SPARK_KINDS} kind
 */
export function sparkLifetime(kind) {
  return SPARK_KINDS[kind].frames.reduce((n, [ticks]) => n + ticks, 0);
}
