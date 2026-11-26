/**
 * The Lightning's constant words (Neclord's chain, the sprite, the later rounds' tables): data only, keyed by the move's allocation index and byte offset.
 */
import { WORD_FLAG } from './MoveWordFlags.js';

/**
 * The Lightning's own sprite (ASK 163: one 1-prim object, its two 40-byte arrays the 50th and 51st allocations of the move: allocated at round frame 77, drawn every frame from 170 to its free at 208 under the settled Lightning camera, rotated by 1 so its quad is
 * (x0, y0), (x0 + 30, y0 + 1), (x0, y0 + 30), (x0 + 30, y0 + 31)): the first corner by camera class, the same in both arrays (classes 1 and 2 share the look)
 */
export const LIGHTNING_SPRITE_AT = 48;
/** @type {Record<number, [number, number]>} x0, y0 */
export const LIGHTNING_SPRITE_CORNER = { 0: [130, -32], 1: [105, -39], 2: [105, -39] };

/**
 * The words the Lightning's blocks hold from round frame 169 to the menu build (ASK 164): the tables above are the state at frame 100, the sprites keep drawing to 207. One constant per word, the same for every slot, seed, round and camera class; by the move's allocation index and
 * byte offset. @type {[number, [number, number][]][]}
 */
/** @type {[number, [number, number, number?][]][]} */
export const LIGHTNING_FINAL = [
  [58, [[12, 0x6e3a8028]]],
  [46, [[12, 0x66fa4080]]],
  [41, [[12, 0x6e3a8028]]],
  [37, [[12, 0x6e3a8000]]],
  [51, [[68, 0x7f7f0000]]],
  [42, [[44, 0x2e7f7f7f]]],
  [
    38,
    [
      [44, 0x2e7f7f7f],
      [84, 0x2e7f7f7f],
    ],
  ],
  [44, [[0, 0x01000101]]],
  [56, [[32, 0x800ad268]]],
  [40, [[36, 0x800acf24]]],
  // (the pad bytes of the chain's words that the Bats' sprite arrays keep the top bytes of, ASK 170: the same in every Lightning of the fight, in both parties and every seed; the build's gradient writes the low 24 bits over some)
  [61, [[36, 0x80000000, WORD_FLAG.TOP]]],
  [31, [[68, 0x7f000000, WORD_FLAG.TOP]]],
  [30, [[28, 0x80000000, WORD_FLAG.TOP]]],
  [
    21,
    [
      [28, 0, WORD_FLAG.TOP],
      [76, 0, WORD_FLAG.TOP],
    ],
  ],
];

/** The words of the fight's first Lightning (after it the menu's build leaves its own gradients over them, ASK 170): the chain's words under the Bats' sprite arrays */
/** The fast party's words of the first Lightning, which the slow party's differ from (ASK 171) @type {[number, [number, number, number?][]][]} */
export const LIGHTNING_FIRST_FAST = [[21, [[116, 0x0011af7f]]]];

/** @type {[number, [number, number, number?][]][]} */
export const LIGHTNING_FIRST = [
  // (the words the Bats' header builder leaves the previous owner's upper half of, and the menu build's stamps in the gaps between the chain's blocks: ASK 171)
  [37, [[108, 0, WORD_FLAG.TOP]]],
  [23, [[84, 0, WORD_FLAG.TOP]]],
  [7, [[80, 0x80000000]]],
  [5, [[124, 0, WORD_FLAG.TOP]]],
  [20, [[12, 0x10000000]]],
  [6, [[28, 0x00202020]]],
  [8, [[60, 0, WORD_FLAG.TOP]]],
  [
    7,
    [
      [4, 0, WORD_FLAG.TOP],
      [44, 0, WORD_FLAG.TOP],
      [52, 0, WORD_FLAG.TOP],
    ],
  ],
  [
    5,
    [
      [28, 0x0000ff00],
      [36, 0x0000ff27],
    ],
  ],
];

/**
 * The chain words of a later Lightning that are the same in every recorded later round of the fast party (menu at 0x8018cb40, ASK 172): [chain block, [byte offset, word]]; the words that follow the victim are not here.
 * @type {[number, [number, number][]][]}
 */
export const LIGHTNING_LATER = [
  [7, [[60, 0x00001000]]],
  [8, [[12, 0x10000001]]],
  [
    9,
    [
      [44, 0x2e7f7f7f],
      [52, 0x6e3ab0d0],
    ],
  ],
  [10, [[12, 0x6e3a8028]]],
  [11, [[52, 0x00001000]]],
  [12, [[12, 0x10000001]]],
  [13, [[20, 0x003a40bf]]],
  [
    14,
    [
      [4, 0x2e7f7f7f],
      [12, 0x66fa4080],
    ],
  ],
  [
    15,
    [
      [24, 0x80190ce0],
      [44, 0xffffffed],
    ],
  ],
  [
    16,
    [
      [32, 0x800ad250],
      [40, 0x80190cb0],
      [44, 0x80190c80],
      [52, 0x00000000],
    ],
  ],
  [18, [[0, 0x09191ad0]]],
  [
    19,
    [
      [32, 0x00000001],
      [68, 0x7f7f0000],
    ],
  ],
  [
    20,
    [
      [0, 0x02000207],
      [20, 0x00001000],
      [48, 0x800ad320],
    ],
  ],
  [
    21,
    [
      [76, 0x0000ff27],
      [84, 0x2e7f7f7f],
      [92, 0x6e3a8050],
    ],
  ],
  [
    22,
    [
      [4, 0x2e7f7f7f],
      [44, 0x2e7f7f7f],
      [52, 0x6e3a8000],
      [100, 0x003b807f],
    ],
  ],
  [
    23,
    [
      [36, 0xffffffff],
      [48, 0x00000001],
      [76, 0x00000010],
    ],
  ],
  [24, [[0, 0x04010208]]],
  [25, [[60, 0x003ab0ff]]],
  [
    26,
    [
      [4, 0x2e7f7f7f],
      [12, 0x6e3a8028],
      [60, 0x003ab0ff],
    ],
  ],
  [28, [[32, 0x800ad218]]],
  [
    31,
    [
      [32, 0x00000001],
      [40, 0x00000002],
      [60, 0x00001000],
      [68, 0x7f7f0000],
    ],
  ],
  [
    32,
    [
      [12, 0x10000001],
      [40, 0x801907e0],
      [48, 0x800ad320],
      [52, 0x00000000],
    ],
  ],
  [33, [[4, 0x2e7f7f7f]]],
  [35, [[56, 0x00001000]]],
  [65, [[28, 0x0000bf60]]],
];
/**
 * The words a later Lightning has when the round before was a Bats round (they differ after a Wind, ASK 172).
 * @type {[number, [number, number][]][]}
 */
export const LIGHTNING_AFTER_BATS = [
  [12, [[52, 0x00000000]]],
  [16, [[16, 0x80181000]]],
  [
    17,
    [
      [12, 0x623aa060],
      [20, 0x003ca07f],
    ],
  ],
  [
    18,
    [
      [12, 0x7c90a060],
      [28, 0x0095bf60],
    ],
  ],
  [20, [[52, 0x00000000]]],
  [28, [[52, 0x00000000]]],
  [
    33,
    [
      [12, 0x623aa060],
      [20, 0x003ca07f],
    ],
  ],
  [
    34,
    [
      [12, 0x7c90a060],
      [20, 0x009ca07f],
    ],
  ],
  [36, [[52, 0x00000000]]],
  [61, [[36, 0x00007fbf]]],
];

/**
 * The party slots' sprite positions in the later Lightning's chain (ASK 173), before the camera class's screen offset: victim v's sprite is the kind-3 group 4v + 3 of the chain
 * (blocks 3 + 4 * group: the 80-byte array, the 52-byte object, A0, A1); victim 2's differs from the first round's by (+5, +9)
 * @type {[number, number][]}
 */
export const LIGHTNING_VICTIMS = [
  [65, 24],
  [91, -1],
  [113, -8],
  [116, 52],
  [133, 29],
];
/** A poisoned member's sprite is in its wounded pose: its hit point shifts by this, by party index (ASK 176: slot 1 (-3, +5), slot 3 (+5, +9); the others' are not known) @type {Record<number, [number, number]>} */
export const LIGHTNING_POISON_SHIFT = { 0: [-3, 5], 2: [5, 9] };
/** The Lightning chain's first block of the groups of 4 blocks (the loader and the first blocks before it are not the groups') */
export const LIGHTNING_GROUPS_AT = 3;
/** The words of a later Lightning whose low half is the sprite code's and high half the earlier owner's, that of the word at the distance given (the array words take the high half of the word 48 bytes below, the previous array's: the Bats' final words; the object's keeps its own): [block, byte offset, low half, distance] (ASK 173) @type {[number, number, number, number][]} */
export const LIGHTNING_PAD_LOW = [
  [34, 36, 0xbf7f, -0x30],
  [33, 28, 0xbf60, -0x30],
  [33, 36, 0xbf7f, -0x30],
  [17, 36, 0xbf7f, -0x30],
  [16, 28, 0x0001, 0],
];

/** The chain words of a later Lightning that the slow party has otherwise than the fast party (ASK 174's comparison of the slow 9e round 6 with the fast 9e round 5, and the word 0x80190844 of the slow 3c round 3): the shared constants leave them out for the slow party */
export const LIGHTNING_SLOW_DIFFERS = new Set([
  0x8018fe5c, 0x8018ff5c, 0x801907bc, 0x801907c4, 0x801907d4, 0x801907ec, 0x801907f4, 0x801907fc,
  0x80190804, 0x801909d8, 0x801909e0, 0x80190c88, 0x80190c8c, 0x80190c90, 0x80190c98, 0x80190c9c,
  0x80190ca0, 0x80190cb8, 0x80190cbc, 0x80190cc4, 0x80190cc8, 0x80190cd0, 0x80190cd4, 0x80190cfc,
  0x80190d4c, 0x80190d68, 0x80190844,
]);

/**
 * The fast party's chain words of a later Lightning that the casts' slots read at the chain's last blocks (ASK 175): the same in daa r3, 9e r5 and daa r5.
 * @type {[number, [number, number][]][]}
 */
export const LIGHTNING_LATER_FAST = [
  [8, [[32, 0x800ad268]]],
  [4, [[32, 0x800ad260]]],
  [7, [[68, 0x7f7f0000]]],
  [
    6,
    [
      [20, 0x003b8027],
      [84, 0x2e7f7f7f],
      [92, 0x6e3a8050],
    ],
  ],
  [
    5,
    [
      [4, 0x2e7f7f7f],
      [12, 0x6e3a8000],
      [60, 0x003b8027],
    ],
  ],
  [
    0,
    [
      [0, 0],
      [8, 0x8018cc30],
      [16, 0],
    ],
  ],
];

/**
 * The words a later Lightning has when the round before was a Wind, in both parties (ASK 172, 174: the fast daa66d13's round 5 and the slow 9e's round 4 agree).
 * @type {[number, [number, number][]][]}
 */
export const LIGHTNING_AFTER_WIND = [
  // (the Wind's draw words in the chain's gaps, 0x8019074c and three more, are the Wind's own and differ between rounds: left out)
  [16, [[16, 0x80001000]]],
  [
    17,
    [
      [12, 0x7c90a060],
      [20, 0x009ca07f],
    ],
  ],
  [
    18,
    [
      [12, 0x623aa060],
      [28, 0x0000bf60],
    ],
  ],
  [
    33,
    [
      [12, 0x7c90a060],
      [20, 0x009ca07f],
    ],
  ],
  [
    34,
    [
      [12, 0x623aa060],
      [20, 0x003ca07f],
    ],
  ],
  [61, [[36, 0x008f7fbf]]],
];

/**
 * The castle's (L party) chain words of a later Lightning that the Unwinnable's tables do not give (ASK 184): the 52-byte object of the first victim's group (block 16) is zeroed at +24 by the object init, the A1 array of the second group (block 14) has the keyframe's first prim word (clut 0x66fa, u 0x80, v 0x40) at +12.
 * @type {[number, [number, number][]][]}
 */
export const LIGHTNING_CASTLE = [
  [16, [[24, 0]]],
  [14, [[12, 0x66fa4080]]],
];
