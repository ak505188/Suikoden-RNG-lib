import { deriveMoveTables } from './GeneratedMoves.js';

/**
 * Death Machine's Attack, miss shape (ASK 54/55/57): two waves of a 104-byte block plus eight (52, 40, 40) groups (25 allocs each,
 * indices 1-25 and 26-50), each wave freed in full - per group the two 40s then the 52, the 104 last - before the next wave's allocs.
 * @returns {number[]}
 */
function deathMachineAttack() {
  const wave = (base) => {
    const allocs = Array.from({ length: 8 }, () => [52, 40, 40]).flat();
    const frees = Array.from({ length: 8 }, (_, k) => {
      const first = base + 2 + 3 * k;
      return [-(first + 1), -(first + 2), -first];
    }).flat();
    return [104, ...allocs, ...frees, -(base + 1)];
  };
  return [...wave(0), ...wave(25)];
}

/**
 * The heap events of an enemy move, by enemy and move name (the HeapSpellEvents format: a positive number is an allocation, -k the
 * free of the k-th allocation). From Suikoden-Bizhawk-HUD enemy_profiles/enemies/<slug>/heap_footprints (scripts/
 * CrystalCoreMoveFootprints.lua): the move's own allocations, without the Fight menu rebuilt at the round's end (VfxHeap.roundEnd does
 * that). Identical across the recorded seeds. Only the layout is recorded, not what the move writes into its blocks.
 * @type {Record<string, Record<string, number[]>>}
 */
export const ENEMY_MOVE_EVENTS = {
  // (the Flying Squirrel's recorded round holds both squirrels' sparks, six allocations: one hit is the generic spark, ASK 51)
  FLYING_SQUIRREL: { AttackHit: [52, 80, 80, -2, -3, -1] },
  OANNES: { AttackHit: [52, 80, 80, -2, -3, -1] },
  ELITE_SOLDIER_2: { AttackHit: [52, 80, 80, -2, -3, -1] },
  IMPERIAL_GUARDS_SABRE: { AttackHit: [52, 80, 80, -2, -3, -1] },
  VETERAN_SOLDIER_SABRE: { AttackHit: [52, 80, 80, -2, -3, -1] },
  // Death Machine (sword and spear, ASK 54/55/57: the real footprint is two identical waves, not the generic spark): a 104-byte
  // block then eight (52, 40, 40) groups, all freed before the next wave starts (free order: the two 40s then the 52, per group,
  // the 104 last); the miss shape is the two waves with nothing else (confirmed 50 allocs, 11 of 11 miss rounds, same for sword
  // and spear - they differ only in the 104-byte block's caller and the waves' timing, not the layout). The hit shape adds a
  // 52/80/80 spark (the generic spark, [52, 80, 80, -2, -3, -1] freed before wave 2) between the waves (ASK 57: 25 of 25 hit
  // rounds, 106 events). Only `Attack` (the miss) needs a hand override: `AttackHit`'s auto-generated table already matches ASK
  // 57's reconstruction exactly (confirmed: 120 hit rounds across the five-spell generality oracle, all exact).
  DEATH_MACHINE_SWORD: { Attack: deathMachineAttack() },
  DEATH_MACHINE_SPEAR: { Attack: deathMachineAttack() },
  // Clay Doll Lv44 (the generality oracle, ASK 20: 14 Attack rounds, 14 of 14 as listed): its own script's 52 / 40 / 40 resource and its 24 / 40 / 40
  // shadow, built together; a miss frees the six 42 ticks later, a hit builds the spark (52 / 80 / 80) 12 ticks after, freeing the six in that frame
  // and the spark 18 ticks later. Frees in the order packet 0, packet 1, header of each resource.
  // Red Elemental (group 9: 108 of 108 actions are this Attack; table entry 6 + T0 entry 0): the same blocks as Clay Doll's, the spark freed 21 ticks after
  RED_ELEMENTAL: {
    Attack: [52, 40, 40, 24, 40, 40, -2, -3, -1, -5, -6, -4],
    AttackHit: [52, 40, 40, 24, 40, 40, 52, 80, 80, -2, -3, -1, -5, -6, -4, -8, -9, -7],
  },
  // Siren Lv53 (the generality oracle, ASK 23): its Attack builds five (52 / 40 / 40 resource + 24 / 40 / 40 shadow) pairs, frees four pairs 11 ticks and one 21
  // ticks later, and on a hit builds the spark (52 / 80 / 80) at +23, freed at +44; its Special (the script the AI starts) allocates 20 bytes, then 22 ticks
  // later the bulk of 84 blocks (four 84 / 864 / 288 / 864 / 288 ring systems and sixteen 80 / 52 / 40 / 40 wrapper objects), freeing the bulk at +199 and
  // the 20 bytes with it. The lists are the recorded ones (the clean rounds; 14 of 14 hit, 3 of 5 no-hit and 25 of 41 Special rounds have none of the
  // other Siren's blocks in between).
  SIREN_1: {
    Attack: [
      52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40,
      40, 52, 40, 40, 24, 40, 40, -26, -27, -25, -29, -30, -28, -20, -21, -19, -23, -24, -22, -14,
      -15, -13, -17, -18, -16, -8, -9, -7, -11, -12, -10, -2, -3, -1, -5, -6, -4,
    ],
    AttackHit: [
      52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40,
      40, 52, 40, 40, 24, 40, 40, -26, -27, -25, -29, -30, -28, -20, -21, -19, -23, -24, -22, -14,
      -15, -13, -17, -18, -16, -8, -9, -7, -11, -12, -10, -2, -3, -1, -5, -6, -4, 52, 80, 80, -32,
      -33, -31,
    ],
    Special: [
      20, 84, 864, 288, 864, 288, 84, 864, 288, 864, 288, 84, 864, 288, 864, 288, 84, 864, 288, 864,
      288, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
      40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80,
      52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, -3, -5, -4, -6,
      -2, -8, -10, -9, -11, -7, -13, -15, -14, -16, -12, -18, -20, -19, -21, -17, -24, -25, -23,
      -22, -28, -29, -27, -26, -32, -33, -31, -30, -36, -37, -35, -34, -40, -41, -39, -38, -44, -45,
      -43, -42, -48, -49, -47, -46, -52, -53, -51, -50, -56, -57, -55, -54, -60, -61, -59, -58, -64,
      -65, -63, -62, -68, -69, -67, -66, -72, -73, -71, -70, -76, -77, -75, -74, -80, -81, -79, -78,
      -84, -85, -83, -82, -1,
    ],
  },
  CLAY_DOLL: {
    Attack: [52, 40, 40, 24, 40, 40, -2, -3, -1, -5, -6, -4],
    AttackHit: [52, 40, 40, 24, 40, 40, 52, 80, 80, -2, -3, -1, -5, -6, -4, -8, -9, -7],
    // the Special (ASK 36 part 1, the oracle's 4 clean rounds): an 8, an 88 and the 16384 loader (freed at +13), twelve wrapper objects (80, 52, 40, 40) at +14, freed at +208 in fours (the packets, then the
    // header, then the object), the 88 and the 8 at +210
    Special: [
      8,
      88,
      16384,
      -3,
      ...Array.from({ length: 12 }, () => [80, 52, 40, 40]).flat(),
      ...Array.from({ length: 12 }, (_, k) => {
        const first = 6 + 4 * k;
        return [-first, -(first + 1), -(first - 1), -(first - 2)];
      }).flat(),
      -2,
      -1,
    ],
  },
  CRYSTAL_CORE: {
    Attack: [
      52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40,
      40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 80, 80, -38, -39, -37, -2, -3, -1, -5,
      -6, -4, -8, -9, -7, -11, -12, -10, -14, -15, -13, -17, -18, -16, -20, -21, -19, -23, -24, -22,
      -26, -27, -25, -29, -30, -28, -32, -33, -31, -35, -36, -34,
    ],
    Special: [
      8, 148, 16384, -3, 84, 864, 288, 864, 288, 84, 864, 288, 864, 288, 84, 360, 120, 360, 120, 40,
      80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
      40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 40, 80, 52, 40, 40, 80,
      52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40,
      80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
      40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80,
      52, 40, 40, 80, 52, 40, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
      40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
      40, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40,
      80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 40, 80, 52,
      40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80,
      52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 40, 80, 52, 40, 40, 80, 52, 40,
      40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
      40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40,
      80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
      40, 80, 52, 40, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80,
      52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40,
      40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
      40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80,
      52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40,
      80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 96, 8, 8, 8, 8, 8, 8, -470, -471, -472, -473,
      -474, -475, 8, 8, 8, 8, 8, 8, -476, -477, -478, -479, -480, -481, 8, 8, 8, 8, 8, 8, -482,
      -483, -484, -485, -486, -487, -431, -432, -430, -429, -435, -436, -434, -433, -439, -440,
      -438, -437, -443, -444, -442, -441, -447, -448, -446, -445, -451, -452, -450, -449, -455,
      -456, -454, -453, -459, -460, -458, -457, -463, -464, -462, -461, -467, -468, -466, -465, -22,
      -23, -21, -20, -26, -27, -25, -24, -30, -31, -29, -28, -34, -35, -33, -32, -38, -39, -37, -36,
      -42, -43, -41, -40, -46, -47, -45, -44, -50, -51, -49, -48, -54, -55, -53, -52, -58, -59, -57,
      -56, -19, -63, -64, -62, -61, -67, -68, -66, -65, -71, -72, -70, -69, -75, -76, -74, -73, -79,
      -80, -78, -77, -83, -84, -82, -81, -87, -88, -86, -85, -91, -92, -90, -89, -95, -96, -94, -93,
      -99, -100, -98, -97, -60, -104, -105, -103, -102, -108, -109, -107, -106, -112, -113, -111,
      -110, -116, -117, -115, -114, -120, -121, -119, -118, -124, -125, -123, -122, -128, -129,
      -127, -126, -132, -133, -131, -130, -136, -137, -135, -134, -140, -141, -139, -138, -101,
      -145, -146, -144, -143, -149, -150, -148, -147, -153, -154, -152, -151, -157, -158, -156,
      -155, -161, -162, -160, -159, -165, -166, -164, -163, -169, -170, -168, -167, -173, -174,
      -172, -171, -177, -178, -176, -175, -181, -182, -180, -179, -142, -186, -187, -185, -184,
      -190, -191, -189, -188, -194, -195, -193, -192, -198, -199, -197, -196, -202, -203, -201,
      -200, -206, -207, -205, -204, -210, -211, -209, -208, -214, -215, -213, -212, -218, -219,
      -217, -216, -222, -223, -221, -220, -183, -227, -228, -226, -225, -231, -232, -230, -229,
      -235, -236, -234, -233, -239, -240, -238, -237, -243, -244, -242, -241, -247, -248, -246,
      -245, -251, -252, -250, -249, -255, -256, -254, -253, -259, -260, -258, -257, -263, -264,
      -262, -261, -224, -268, -269, -267, -266, -272, -273, -271, -270, -276, -277, -275, -274,
      -280, -281, -279, -278, -284, -285, -283, -282, -288, -289, -287, -286, -292, -293, -291,
      -290, -296, -297, -295, -294, -300, -301, -299, -298, -304, -305, -303, -302, -265, -309,
      -310, -308, -307, -313, -314, -312, -311, -317, -318, -316, -315, -321, -322, -320, -319,
      -325, -326, -324, -323, -329, -330, -328, -327, -333, -334, -332, -331, -337, -338, -336,
      -335, -341, -342, -340, -339, -345, -346, -344, -343, -306, -350, -351, -349, -348, -354,
      -355, -353, -352, -358, -359, -357, -356, -362, -363, -361, -360, -366, -367, -365, -364,
      -370, -371, -369, -368, -374, -375, -373, -372, -378, -379, -377, -376, -382, -383, -381,
      -380, -386, -387, -385, -384, -347, -391, -392, -390, -389, -395, -396, -394, -393, -399,
      -400, -398, -397, -403, -404, -402, -401, -407, -408, -406, -405, -411, -412, -410, -409,
      -415, -416, -414, -413, -419, -420, -418, -417, -423, -424, -422, -421, -427, -428, -426,
      -425, -388, -5, -7, -6, -8, -4, -10, -12, -11, -13, -9, -15, -17, -16, -18, -14, -469, -2, -1,
    ],
  },
};
// (the two Sirens of a group are one monster)
ENEMY_MOVE_EVENTS.SIREN_2 = ENEMY_MOVE_EVENTS.SIREN_1;
// Banshee Lv41 (ASK 33 part 3: its only move, the ring Special every round): a 20-byte container at the start, 22 ticks later a 48 and four ring systems (84 / 1152 / 384 /
// 1152 / 384, 32 segments), freed at +221 (the 48 first, then the rings in pairs) and the container at +223; a status icon (52 / 40 / 40) for each member that gains the status.
ENEMY_MOVE_EVENTS.BANSHEE = {
  Special: [
    20, 48, 84, 1152, 384, 1152, 384, 84, 1152, 384, 1152, 384, 84, 1152, 384, 1152, 384, 84, 1152,
    384, 1152, 384, -2, -4, -6, -5, -7, -3, -9, -11, -10, -12, -8, -14, -16, -15, -17, -13, -19,
    -21, -20, -22, -18, -1,
  ],
};
// Wyvern Lv53 (ASK 33 part 3: its only move, the breath; the script's roll at +71 picks Fire or Wind and the battle names the heap move then): Wind (264 frames) builds an 8, a 40, a 24 and six
// objects of 136 + two 360 (non-builder blocks), freed 66 ticks later (the objects first, then the 24, 40 and 8 last); Fire (about 307 frames) builds an 8, a 152 and the 16384 loader (freed at +13), thirty
// wrapper objects (80, 52, 40, 40) at +14 like the Crystal Core Special's, two waves of six 8-byte hit objects at +40 and +76 (freed 32 ticks later), and frees the objects at +111 and the first blocks at +113.
// Frames from the first allocation, the recorded clean rounds (lag 0).
const WYVERN_FIRE = [
  8,
  152,
  16384,
  -3,
  ...Array.from({ length: 30 }, () => [80, 52, 40, 40]).flat(),
  ...Array(6).fill(8),
  ...[-124, -125, -126, -127, -128, -129],
  ...Array(6).fill(8),
  ...[-130, -131, -132, -133, -134, -135],
  ...Array.from({ length: 30 }, (_, k) => {
    const first = 6 + 4 * k;
    return [-first, -(first + 1), -(first - 1), -(first - 2)];
  }).flat(),
  -2,
  -1,
];
ENEMY_MOVE_EVENTS.WYVERN = {
  BreathWind: [
    8, 40, 24, 136, 360, 360, 136, 360, 360, 136, 360, 360, 136, 360, 360, 136, 360, 360, 136, 360,
    360, -5, -6, -4, -8, -9, -7, -11, -12, -10, -14, -15, -13, -17, -18, -16, -20, -21, -19, -3, -2,
    -1,
  ],
  BreathFire: WYVERN_FIRE,
};
// Devil Armor Lv27 (ASK 36 part 4: the Multi-hit on three members, the same 56 events in all 36 recorded rounds): a 32, three 52 / 40 / 40 resources with a 24 / 40 / 40 shadow, an 8 and a 36, two 80 / 52 / 80 / 80 / 52 / 80 / 80 hit
// objects, three 52 / 80 / 80 sparks' worth of frees. Its first alloc to the bulk takes 2 ticks (22 in a fight's first round; the fast party 29, first round 16) and the rest is fixed.
/**
 * The last group of a move that the game does after the round's menu rebuild, in the same frame (Devil Armor's last six frees, which the rebuilt menu is carved around): { monster: { move: events } }.
 * @type {Record<string, Record<string, number>>}
 */
// Grave Master's AttackHit (ASK 58): the game frees its last three blocks after a same-round cast's loader buffer is already carved
// (the generated table's own samples never overlap a cast, so its derived late count is 0; the real last group is [186, 3]).
export const ENEMY_MOVE_LATE = { DEVIL_ARMOR: { 'Multi-hit': 6 }, GRAVE_MASTER: { AttackHit: 3 } };
ENEMY_MOVE_EVENTS.DEVIL_ARMOR = {
  'Multi-hit': [
    32, 52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40, 40, 52, 40, 40, 24, 40, 40, 8, 36, 80, 52, 80,
    80, 52, 80, 80, -24, -25, -23, -27, -28, -26, -1, 52, 80, 80, -22, -21, -20, -30, -31, -29, -15,
    -16, -14, -18, -19, -17, -9, -10, -8, -12, -13, -11, -3, -4, -2, -6, -7, -5,
  ],
};
// Viperman Lv30 and Delf Lv25 (ASK 36 part 4, ASK 38): a mixed group whose two monsters' Attacks run concurrently (Delf's first allocation 14 frames before Viperman's). Viperman's list is the same every round: a 116 and five
// 52 / 40 / 40 resources, freed 193 frames later (the 116 last), then a 52 / 80 / 80 spark freed 21 later. Delf's: ten 52 / 40 / 40 resources 3 frames apart, each freed 20 frames after its allocation, then the spark
// (52 / 80 / 80) at +55 after a hit and at +88 / +92 / +103 after a miss with counter variants, freed 21 (hit) or 19 frames later.
ENEMY_MOVE_EVENTS.VIPERMAN = {
  Attack: [
    116, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, -3, -4, -2, -6, -7, -5, -9,
    -10, -8, -12, -13, -11, -15, -16, -14, -1, 52, 80, 80, -18, -19, -17,
  ],
};
/**
 * Delf's Attack: [events, tick groups] for a spark at `spark` frames after his first allocation, freed `free` frames later.
 * @param {number} spark @param {number} free
 * @returns {[number[], [number, number][]]}
 */
function delfAttack(spark, free) {
  /** @type {[number, number, number[]][]} tick, order, events */
  const steps = [];
  for (let t = 0; t < 10; t++) {
    steps.push([3 * t, 0, [52, 40, 40]]);
    steps.push([3 * t + 20, 1, [-(3 * t + 2), -(3 * t + 3), -(3 * t + 1)]]);
  }
  steps.push([spark, 0, [52, 80, 80]]);
  steps.push([spark + free, 1, [-32, -33, -31]]);
  steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  /** @type {[number, number][]} */
  const groups = [];
  for (const [tick, , events] of steps) {
    const last = groups[groups.length - 1];
    if (last && last[0] === tick) last[1] += events.length;
    else groups.push([tick, events.length]);
  }
  return [steps.flatMap((x) => x[2]), groups];
}
const DELF_VARIANTS = {
  AttackHit: delfAttack(55, 21),
  Attack: delfAttack(88, 19),
  AttackC: delfAttack(92, 19),
  AttackD: delfAttack(103, 19),
};
ENEMY_MOVE_EVENTS.DELF = Object.fromEntries(
  Object.entries(DELF_VARIANTS).map(([k, v]) => [k, v[0]]),
);
// (the Kobolds' basic Attack is the Clay Doll's: the same launch, shadow and spark, ASK 33 part 3, 36 of 36 enemy turns)
ENEMY_MOVE_EVENTS.KOBOLD_SWORD = ENEMY_MOVE_EVENTS.CLAY_DOLL;
ENEMY_MOVE_EVENTS.KOBOLD_BOW = ENEMY_MOVE_EVENTS.CLAY_DOLL;

/**
 * The heap events of an ordinary enemy's basic Attack hit (any monster whose slot-1 attack hits): the spark child's header and its two
 * 80-byte packet buffers, freed 21 ticks later packet 0, packet 1, header (Suikoden-Bizhawk-HUD notes/2026-11-10_vfx_generic_effects.md
 * section 1, observed 21 of 21 hits in 4 Magician's Island groups, static). A miss, a Flee or any other move allocates nothing in
 * this list. The words written into the blocks are not modelled (they stay unknown).
 * Caveat (notes/2026-11-09_vfx_followup_recordings.md, 12d recordings): in Attack rounds against the S-hit party (Rock Buster, Clay Doll,
 * 17 of 17) a second resource (52, 40, 40 and a 24-byte shadow with 40, 40) is allocated as well. It is absent in the Magician's Island
 * Defend rounds, and whether it belongs to the hit or to the target is not settled, so it is not in this list.
 * @type {number[]}
 */
export const ENEMY_ATTACK_HIT = [52, 80, 80, -2, -3, -1];

/**
 * Per-event tick offsets for the enemy moves in ENEMY_MOVE_EVENTS, from the agent's frame tables
 * (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask11_cc_move_frames_v10.json). Each move's schedule is an array of [relTick, count]
 * pairs: the next `count` events in ENEMY_MOVE_EVENTS happen at `relTick` ticks from A (the move's first allocation). The sum of counts
 * equals the event array's length; the ticks are non-decreasing; and each group is homogeneous (all allocs or all frees).
 *
 * Anchors: Attack A = hitRoll + 8 frames (H from the AI scan, 15 of 15 runs); Special A = lastPoll + 3 (15 of 15 runs). In the
 * simulator's tick: Attack A = dispatch tick + 10 (the hit roll is 2 frames after the poll); Special A = sim tick + 3.
 * First and repeated Specials have identical tick schedules (the frame-level lag differs but not the ticks).
 * @type {Record<string, Record<string, [number, number][]>>}
 */
export const ENEMY_MOVE_EVENT_TICKS = {
  FLYING_SQUIRREL: {
    AttackHit: [
      [0, 3],
      [21, 3],
    ],
  },
  OANNES: {
    AttackHit: [
      [0, 3],
      [21, 3],
    ],
  },
  ELITE_SOLDIER_2: {
    AttackHit: [
      [0, 3],
      [21, 3],
    ],
  },
  IMPERIAL_GUARDS_SABRE: {
    AttackHit: [
      [0, 3],
      [21, 3],
    ],
  },
  VETERAN_SOLDIER_SABRE: {
    AttackHit: [
      [0, 3],
      [21, 3],
    ],
  },
  // The generality oracles' monsters: [relTick, count] from the frame of the move's first allocation (ASK 20 / 22 / 23 tables, 14 + 108 + 34 recorded rounds).
  CLAY_DOLL: {
    Special: [
      [0, 1],
      [2, 2],
      [13, 1],
      [14, 48],
      [208, 49],
      [210, 1],
    ],
    Attack: [
      [0, 6],
      [42, 6],
    ],
    AttackHit: [
      [0, 6],
      [12, 3], // the spark
      [12, 6], // and the six frees, in the same frame
      [30, 3], // the spark freed
    ],
  },
  RED_ELEMENTAL: {
    Attack: [
      [0, 6],
      [42, 6],
    ],
    AttackHit: [
      [0, 6],
      [12, 3],
      [12, 6],
      [21, 3],
    ],
  },
  SIREN_1: {
    Attack: [
      [0, 30], // five (resource + shadow)
      [11, 24], // four of them freed
      [21, 6], // the fifth
    ],
    AttackHit: [
      [0, 30],
      [11, 24],
      [21, 6],
      [23, 3], // the spark
      [44, 3],
    ],
    Special: [
      [0, 1], // 20 bytes
      [22, 84], // the bulk: four ring systems and sixteen wrapper objects
      [221, 84],
      [224, 1],
    ],
  },
  CRYSTAL_CORE: {
    Attack: [
      [0, 36], // 12 launch groups (52 + 40 + 40 each)
      [34, 3], // hit child (52, 80, 80)
      [55, 3], // child freed
      [98, 36], // 12 launch groups freed
    ],
    Special: [
      [0, 1], // container (8)
      [2, 2], // struct (148) + loader (16384)
      [13, 1], // loader freed
      [14, 466], // bulk: particle systems, sprites, ring arrays
      [100, 6], // hit objects wave 1 (8 x 6)
      [132, 6], // wave 1 freed
      [136, 6], // hit objects wave 2 (8 x 6)
      [168, 6], // wave 2 freed
      [172, 6], // hit objects wave 3 (8 x 6)
      [204, 6], // wave 3 freed
      [254, 467], // bulk + rings + ring blocks freed
      [257, 1], // container freed
    ],
  },
};
ENEMY_MOVE_EVENT_TICKS.SIREN_2 = ENEMY_MOVE_EVENT_TICKS.SIREN_1;
ENEMY_MOVE_EVENT_TICKS.BANSHEE = {
  Special: [
    [0, 1],
    [22, 21],
    [221, 21],
    [223, 1],
  ],
};
ENEMY_MOVE_EVENT_TICKS.WYVERN = {
  BreathWind: [
    [0, 1],
    [2, 20],
    [68, 20],
    [70, 1],
  ],
  BreathFire: [
    [0, 1],
    [2, 2],
    [13, 1],
    [14, 120],
    [40, 6],
    [72, 6],
    [76, 6],
    [108, 6],
    [111, 121],
    [113, 1],
  ],
};
/**
 * @param {number} gap - the ticks from the first allocation to the bulk
 * @returns {[number, number][]}
 */
const devilArmorTicks = (gap) => [
  [0, 1],
  [gap, 18],
  [gap + 20, 1],
  [gap + 22, 2],
  [gap + 42, 3],
  [gap + 43, 3],
  [gap + 63, 3],
  [gap + 64, 3],
  [gap + 88, 1],
  [gap + 89, 5],
  [gap + 91, 1],
  [gap + 110, 3],
  [gap + 120, 6],
  [gap + 132, 6],
  [gap + 136, 6],
];
ENEMY_MOVE_EVENT_TICKS.DEVIL_ARMOR = {
  'Multi-hit': devilArmorTicks(2),
  'Multi-hitFirst': devilArmorTicks(22),
  'Multi-hitFast': devilArmorTicks(29),
  'Multi-hitFastFirst': devilArmorTicks(16),
};
ENEMY_MOVE_EVENT_TICKS.VIPERMAN = {
  Attack: [
    [0, 16],
    [193, 16],
    [196, 3],
    [217, 3],
  ],
};
ENEMY_MOVE_EVENT_TICKS.DELF = Object.fromEntries(
  Object.entries(DELF_VARIANTS).map(([k, v]) => [k, v[1]]),
);
ENEMY_MOVE_EVENT_TICKS.KOBOLD_SWORD = ENEMY_MOVE_EVENT_TICKS.CLAY_DOLL;
ENEMY_MOVE_EVENT_TICKS.KOBOLD_BOW = ENEMY_MOVE_EVENT_TICKS.CLAY_DOLL;
// (the Rock Buster's hit is the Clay Doll's too, ASK 139: the same 18 events, and the frame the second set is allocated on is a frame of allocations then frees: 3 allocations, then the 6 frees of the first set, so
// that another Rock Buster's first allocations on that frame come between them, see FREES_AFTER_ALLOCS; the generated table has the nine in one group)
// (the Attack that misses is the Clay Doll's too: the same 12 events at [[0, 6], [42, 6]]; both are written out so that the generated Attack, whose name is a prefix of AttackHit, does not replace the split table)
ENEMY_MOVE_EVENTS.ROCK_BUSTER = {
  Attack: ENEMY_MOVE_EVENTS.CLAY_DOLL.Attack,
  AttackHit: ENEMY_MOVE_EVENTS.CLAY_DOLL.AttackHit,
};
// (a Holly Boy's flee, ASK 140: a 12-byte block (0x800e0c64) allocated when it starts to leave and freed 285 ticks later when it is gone; two Boys leaving in one round start 32 ticks apart. The extractor labels these
// rounds Attack / AttackHit with no actor: the Boys' hit variants (a hit set at +217, a 4-byte block at +284 freed 92 later) are not modelled)
ENEMY_MOVE_EVENTS.HOLLY_BOY_2 = { Flee: [12, -1] };
ENEMY_MOVE_EVENT_TICKS.HOLLY_BOY_2 = {
  Flee: [
    [0, 1],
    [285, 1],
  ],
};
ENEMY_MOVE_EVENT_TICKS.ROCK_BUSTER = {
  Attack: ENEMY_MOVE_EVENT_TICKS.CLAY_DOLL.Attack,
  AttackHit: ENEMY_MOVE_EVENT_TICKS.CLAY_DOLL.AttackHit,
};
// (the Veteran Soldier's arrow, ASK 140: the Clay Doll's 18 events at other ticks. A shot's 6-block set is built at its start; a miss frees it 47 later, a hit builds the 3-block spark at +17 and frees the set there,
// the spark 18 after. The three bowmen's shots start 12 ticks apart and overlap; the extractor's round types are the three shots together, so the package is left out of the generated tables)
ENEMY_MOVE_EVENTS.VETERAN_SOLDIER_BOW = {
  Attack: ENEMY_MOVE_EVENTS.CLAY_DOLL.Attack,
  AttackHit: ENEMY_MOVE_EVENTS.CLAY_DOLL.AttackHit,
};
// (the Strong Arm's Attack, ASK 140: the bow's shot, a launch set and a hit spark 17 later)
ENEMY_MOVE_EVENTS.STRONG_ARM = ENEMY_MOVE_EVENTS.VETERAN_SOLDIER_BOW;
// (the Black Elemental's shot, ASK 141, 85 hits and 23 misses in the 36 rounds of its group: the Clay Doll's 18 events at other ticks; the launch set is freed at +12 by a hit, which builds the spark and frees it 21 later, and at +42 by a miss)
ENEMY_MOVE_EVENTS.BLACK_ELEMENTAL = {
  Attack: ENEMY_MOVE_EVENTS.CLAY_DOLL.Attack,
  AttackHit: ENEMY_MOVE_EVENTS.CLAY_DOLL.AttackHit,
};
ENEMY_MOVE_EVENT_TICKS.BLACK_ELEMENTAL = {
  Attack: [
    [0, 6],
    [42, 6],
  ],
  AttackHit: [
    [0, 6],
    [12, 3],
    [12, 6],
    [33, 3],
  ],
};
// (the Mosquito's Attack, ASK 141, 36 rounds of its group: two hit sparks 11 ticks apart, each freed 18 after its allocation; it never missed in them. A Poison roll of 20 on its target builds the icon, ENEMY_STATUS_ICON)
ENEMY_MOVE_EVENTS.MOSQUITO = { AttackHit: [52, 80, 80, 52, 80, 80, -2, -3, -1, -5, -6, -4] };
ENEMY_MOVE_EVENT_TICKS.MOSQUITO = {
  AttackHit: [
    [0, 3],
    [11, 3],
    [18, 3],
    [29, 3],
  ],
};
// (the Slasher Rabbit, ASK 141, six rabbits in 36 rounds, 216 actions: a Leap builds the launch set (52 / 40 / 40 / 24 / 40 / 40) on the tick it is told on (the cast), the hit spark 65 later, frees the spark 21 after that and the
// launch set at +93; the Attack's hit builds the spark on its damage tick, a 16-byte block 18 after it, frees the spark at +21 and the block 34 after its allocation)
ENEMY_MOVE_EVENTS.SLASHER_RABBIT = {
  Leap: [52, 40, 40, 24, 40, 40, 52, 80, 80, -8, -9, -7, -2, -3, -1, -5, -6, -4],
  AttackHit: [52, 80, 80, 16, -2, -3, -1, -4],
};
ENEMY_MOVE_EVENT_TICKS.SLASHER_RABBIT = {
  Leap: [
    [0, 6],
    [65, 3],
    [86, 3],
    [93, 6],
  ],
  AttackHit: [
    [0, 3],
    [18, 1],
    [21, 3],
    [52, 1],
  ],
};
// (the Robot Soldiers' Attack, ASK 141, the rounds in which one robot acted alone: a 104 and eight 52 / 40 / 40 triples, freed 39 later, then a second chain of the same freed after 156; a hit builds its spark in
// between, at 73, freed at +91. The Spear's and the Swords' footprints are the same in the recording's three-robot rounds)
ENEMY_MOVE_EVENTS.ROBOT_SOLDIER_SPEAR = {
  AttackHit: [
    104, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40,
    40, -3, -4, -2, -6, -7, -5, -9, -10, -8, -12, -13, -11, -15, -16, -14, -18, -19, -17, -21, -22,
    -20, -24, -25, -23, -1, 52, 80, 80, -27, -28, -26, 104, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52,
    40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, -31, -32, -30, -34, -35, -33, -37, -38,
    -36, -40, -41, -39, -43, -44, -42, -46, -47, -45, -49, -50, -48, -52, -53, -51, -29,
  ],
  // (the Death Machine's Attack: the same 100 allocations and frees)
  Attack: deathMachineAttack(),
};
ENEMY_MOVE_EVENTS.ROBOT_SOLDIER_SWORD = ENEMY_MOVE_EVENTS.ROBOT_SOLDIER_SPEAR;
ENEMY_MOVE_EVENT_TICKS.ROBOT_SOLDIER_SPEAR = {
  AttackHit: [
    [0, 25],
    [39, 25],
    [73, 3],
    [91, 3],
    [117, 25],
    [156, 25],
  ],
  Attack: [
    [0, 25],
    [39, 25],
    [117, 25],
    [156, 25],
  ],
};
// (a Sword's second chain comes at +102, 15 before the Spear's, and its hit's spark at +76 is freed 21 later: the three-robot rounds' tick groups, where the Swords' second chains are at 102 and 114 and the Spear's at 141)
ENEMY_MOVE_EVENT_TICKS.ROBOT_SOLDIER_SWORD = {
  AttackHit: [
    [0, 25],
    [39, 25],
    [76, 3],
    [97, 3],
    [102, 25],
    [141, 25],
  ],
  Attack: [
    [0, 25],
    [39, 25],
    [102, 25],
    [141, 25],
  ],
};
// (the Bandit (yellow)'s Attack, ASK 141: the Bandit (red)'s, a hit spark freed 21 later)
ENEMY_MOVE_EVENTS.BANDIT_YELLOW = { AttackHit: [...ENEMY_ATTACK_HIT] };
ENEMY_MOVE_EVENT_TICKS.BANDIT_YELLOW = {
  AttackHit: [
    [0, 3],
    [21, 3],
  ],
};
ENEMY_MOVE_EVENT_TICKS.VETERAN_SOLDIER_BOW = {
  Attack: [
    [0, 6],
    [47, 6],
  ],
  AttackHit: [
    [0, 6],
    [17, 3],
    [17, 6],
    [35, 3],
  ],
};
ENEMY_MOVE_EVENT_TICKS.STRONG_ARM = ENEMY_MOVE_EVENT_TICKS.VETERAN_SOLDIER_BOW;

/**
 * The anchor of each enemy move: how to compute A (the first allocation frame) from a simulator tick.
 * `hitRoll`: A = sim dispatch tick + offset (the hit roll is 2 ticks after the poll, A is 8 after that).
 * `poll`: A = sim tick + offset (the sim tick for the Special is the poll).
 * @type {Record<string, Record<string, { anchor: 'hitRoll' | 'poll', offset: number }>>}
 */
export const ENEMY_MOVE_ANCHORS = {
  CRYSTAL_CORE: {
    Attack: { anchor: 'hitRoll', offset: 10 },
    Special: { anchor: 'poll', offset: 3 },
  },
};

/**
 * Monsters whose move rolls a status on each party member after its damage, building an animated icon (a 52 / 40 / 40 resource, never freed while the status
 * lasts) for each member that gains it (ASK 24: the Siren Special's second frame of six rolls at +221, before the bulk's frees; a member that already has the status
 * gains nothing, its roll is consumed anyway).
 * An Attack hit rolls the same status once, at its spark's frame (`attackAt` from the Attack's first allocation, after the spark's three blocks; observed once in 26 hits).
 * @type {Record<string, { move: string, chance: number, at: number, icon: number[], attackAt: number }>}
 */
export const ENEMY_STATUS_ICON = {
  SIREN_1: { move: 'Special', chance: 10, at: 221, icon: [52, 40, 40], attackAt: 23 },
  SIREN_2: { move: 'Special', chance: 10, at: 221, icon: [52, 40, 40], attackAt: 23 },
  BANSHEE: { move: 'Special', chance: 10, at: 221, icon: [52, 40, 40], attackAt: 23 },
  // (the Dagon's Special: the spark's three blocks, then the icon's, in the move's first frame, before the frees at +21: ASK 47, 1 of 5 Specials poisoned)
  // (the Ninja's and the Ninja Master's Special: a Silence roll at the hit, its icon built at +43, before the spark at +45)
  NINJA: { move: 'Special', chance: 30, at: 45, icon: [52, 40, 40], attackAt: 0 },
  NINJA_MASTER: { move: 'Special', chance: 30, at: 45, icon: [52, 40, 40], attackAt: 0 },
  // (the Holly Fairy's hit rolls Balloon on its target: a landed stage builds an icon in the spark's frame, 5 of 21 hits; ASK 47)
  HOLLY_FAIRY: { move: 'Attack', chance: 30, at: 0, icon: [52, 40, 40], attackAt: 0 },
  // (the Holly Spirit's hit rolls Balloon too, the Holly family's reaction: the icon in the spark's frame, 5 of 17 hits in the Holly Spirit group's 30 rounds, ASK 140)
  HOLLY_SPIRIT: { move: 'Attack', chance: 30, at: 0, icon: [52, 40, 40], attackAt: 0 },
  // (the Oannes' Special rolls Poison at its hit: the icon in the spark's frame, ASK 50)
  OANNES: { move: 'Special', chance: 30, at: 21, icon: [52, 40, 40], attackAt: 0 },
  DAGON: { move: 'Special', chance: 30, at: 21, icon: [52, 40, 40], attackAt: 0 },
  // (the Flying Squirrel's hit rolls Bucket (20) on its target: the icon comes in the spark's frame, ASK 49)
  FLYING_SQUIRREL: { move: 'Attack', chance: 20, at: 0, icon: [52, 40, 40], attackAt: 0 },
  // (the Mosquito's hit rolls Poison (20) on its target, the icon in the first spark's frame: ASK 141)
  MOSQUITO: { move: 'Attack', chance: 20, at: 0, icon: [52, 40, 40], attackAt: 0 },
};

/**
 * From the tick the battle dispatches a monster's Attack to the frame of the move's first allocation (the frame numbering of the recordings: the recorded rolls are at tick + 2):
 * the Siren's 31 (46 -> 77, 40 -> 71 and 53 -> 84 on the matching rounds, ASK 23), Clay Doll's and the Red Elemental's about 40 (the first allocation is the AI's last roll + 34,
 * one or two frames later with extra scan frames). The Siren's Special has none: its heap call is made when its damage lands, with the frame it started on.
 * @type {Record<string, Record<string, number>>}
 */
export const ENEMY_START_OFFSET = {
  SIREN_1: { Attack: 31 },
  SIREN_2: { Attack: 31 },
  // (the fast party's round 1: the Doll's Attack starts 6 ticks later, in 2 of 3 seeds' rounds; the third seed's has other words wrong)
  CLAY_DOLL: { Attack: 40, AttackFastFirst: 46 },
  RED_ELEMENTAL: { Attack: 40 },
  KOBOLD_SWORD: { Attack: 40 },
  KOBOLD_BOW: { Attack: 40 },
  VETERAN_SOLDIER_BOW: { Attack: 37 },
  // (the Strong Arm's launch comes 62 frames after its dispatch in the game; 50 to 56 give the same words in the Strong Arm group's 18 rounds, below and above them words are wrong)
  STRONG_ARM: { Attack: 53 },
  ROBOT_SOLDIER_SPEAR: { Attack: 50 },
  ROBOT_SOLDIER_SWORD: { Attack: 50 },
  // (the Slasher Rabbit's Attack: its spark is on the damage tick, 80 ticks after the dispatch)
  SLASHER_RABBIT: { Attack: 80 },
  MOSQUITO: { Attack: 58 },
  BLACK_ELEMENTAL: { Attack: 40 },
  // (Viperman's and Delf's first allocations, from the dispatch tick: the group oracle, ASK 38)
  VIPERMAN: { Attack: 31 },
  DELF: { Attack: 2 },
  HOLLY_FAIRY: { Attack: 0 },
  HOLLY_SPIRIT: { Attack: 0 },
  HOLLY_BOY_2: { Flee: 22 },
  FLYING_SQUIRREL: { Attack: 0 },
};

// Devil Shield's Special (ASK 60): the generated table doubled a single Special into two back-to-back cycles, since the extractor's
// sample round had both Devil Shields using it; truncated to the first cycle's 366 events (183 allocs, 183 frees, self-balanced).
ENEMY_MOVE_EVENTS.DEVIL_SHIELD = {
  Special: [
    8, 240, 16384, -3, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, -6, -7, -5, -4, -10, -11,
    -9, -8, -14, -15, -13, -12, -18, -19, -17, -16, -22, -23, -21, -20, -26, -27, -25, -24, -30,
    -31, -29, -28, -34, -35, -33, -32, -38, -39, -37, -36, -42, -43, -41, -40, -46, -47, -45, -44,
    -50, -51, -49, -48, -54, -55, -53, -52, -58, -59, -57, -56, -62, -63, -61, -60, -66, -67, -65,
    -64, -70, -71, -69, -68, -74, -75, -73, -72, -78, -79, -77, -76, -82, -83, -81, -80, -86, -87,
    -85, -84, -90, -91, -89, -88, -94, -95, -93, -92, -98, -99, -97, -96, -102, -103, -101, -100,
    -106, -107, -105, -104, -110, -111, -109, -108, -114, -115, -113, -112, -118, -119, -117, -116,
    -122, -123, -121, -120, -126, -127, -125, -124, -130, -131, -129, -128, -134, -135, -133, -132,
    -138, -139, -137, -136, -142, -143, -141, -140, -146, -147, -145, -144, -150, -151, -149, -148,
    -154, -155, -153, -152, -158, -159, -157, -156, -162, -163, -161, -160, -166, -167, -165, -164,
    -170, -171, -169, -168, -174, -175, -173, -172, -178, -179, -177, -176, -182, -183, -181, -180,
    -2, -1,
  ],
};
ENEMY_MOVE_EVENT_TICKS.DEVIL_SHIELD = {
  Special: [
    [0, 1],
    [2, 2],
    [17, 1],
    [18, 180],
    [269, 181],
    [271, 1],
  ],
  SpecialFast: [
    [0, 1],
    [2, 2],
    [16, 1],
    [17, 180],
    [268, 181],
    [270, 1],
  ],
  SpecialFirst: [
    [0, 1],
    [2, 2],
    [15, 1],
    [16, 180],
    [267, 181],
    [269, 1],
  ],
};

// Neclord's Castle (ASK 64-68; F1 / Fs1 / Pvslow recordings, the allocator log of enemy_profiles/neclord_ve3): Neclord's three moves and Viktor's special (his first turn, the
// battle script's, called as 'ViktorSpecial'). Wind (21 allocs), Lightning (101), Bats (82, without the Poison status icon ENEMY_STATUS_ICON adds); Viktor's special is 131
// allocations: 16 particle groups of an 80 / 52 / 40 / 40 and the big effect blocks, freed 354 ticks after the first. Ticks are from the move's script start (the battle's `startHeld`
// tick) for Neclord's moves, whose first allocation comes 1 (Wind, Bats) or 19 (Lightning) ticks after it, and from the special's first allocation for Viktor's.
ENEMY_MOVE_EVENTS.NECLORD = {
  Wind: [
    20, 40, 24, 136, 864, 864, 136, 864, 864, 136, 864, 864, 136, 864, 864, 136, 864, 864, 136, 864,
    864, -5, -6, -4, -8, -9, -7, -11, -12, -10, -14, -15, -13, -17, -18, -16, -20, -21, -19, -3, -2,
    -1,
  ],
  Lightning: [
    20, 132, 16384, -3, 80, 52, 120, 120, 80, 52, 80, 80, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
    120, 120, 80, 52, 80, 80, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 120, 120, 80, 52, 80, 80, 80,
    52, 40, 40, 80, 52, 40, 40, 80, 52, 120, 120, 80, 52, 80, 80, 80, 52, 40, 40, 80, 52, 40, 40,
    80, 52, 120, 120, 80, 52, 80, 80, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 120, 120, 80, 52, 80,
    80, 80, 52, 40, 40, 80, 52, 40, 40, 92, 96, -6, -7, -5, -4, -10, -11, -9, -8, -14, -15, -13,
    -12, -18, -19, -17, -16, -22, -23, -21, -20, -26, -27, -25, -24, -30, -31, -29, -28, -34, -35,
    -33, -32, -38, -39, -37, -36, -42, -43, -41, -40, -46, -47, -45, -44, -50, -51, -49, -48, -54,
    -55, -53, -52, -58, -59, -57, -56, -62, -63, -61, -60, -66, -67, -65, -64, -70, -71, -69, -68,
    -74, -75, -73, -72, -78, -79, -77, -76, -82, -83, -81, -80, -86, -87, -85, -84, -90, -91, -89,
    -88, -94, -95, -93, -92, -98, -99, -97, -96, -100, -101, -2, -1,
  ],
  Bats: [
    20, 164, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
    40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
    40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
    40, 40, 80, 52, 40, 40, 80, 52, 40, 40, -5, -6, -4, -3, -9, -10, -8, -7, -13, -14, -12, -11,
    -17, -18, -16, -15, -21, -22, -20, -19, -25, -26, -24, -23, -29, -30, -28, -27, -33, -34, -32,
    -31, -37, -38, -36, -35, -41, -42, -40, -39, -45, -46, -44, -43, -49, -50, -48, -47, -53, -54,
    -52, -51, -57, -58, -56, -55, -61, -62, -60, -59, -65, -66, -64, -63, -69, -70, -68, -67, -73,
    -74, -72, -71, -77, -78, -76, -75, -81, -82, -80, -79, -2, -1,
  ],
  ViktorSpecial: [
    116, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40,
    40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 76, 24, 84, 1152, 384, 1152,
    384, 84, 1152, 384, 1152, 384, 84, 1152, 384, 1152, 384, 84, 1152, 384, 1152, 384, 84, 1152,
    384, 1152, 384, 84, 1152, 384, 1152, 384, 84, 360, 120, 360, 120, 92, 40, 52, 40, 40, 52, 40,
    40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, 52, 40, 40, -106, -107, -105,
    -109, -110, -108, -112, -113, -111, -115, -116, -114, -118, -119, -117, -121, -122, -120, -124,
    -125, -123, -127, -128, -126, -104, 52, 80, 80, -130, -131, -129, -69, -71, -70, -72, -68, -74,
    -76, -75, -77, -73, -79, -81, -80, -82, -78, -84, -86, -85, -87, -83, -89, -91, -90, -92, -88,
    -94, -96, -95, -97, -93, -67, -66, -4, -5, -3, -2, -8, -9, -7, -6, -12, -13, -11, -10, -16, -17,
    -15, -14, -20, -21, -19, -18, -24, -25, -23, -22, -28, -29, -27, -26, -32, -33, -31, -30, -36,
    -37, -35, -34, -40, -41, -39, -38, -44, -45, -43, -42, -48, -49, -47, -46, -52, -53, -51, -50,
    -56, -57, -55, -54, -60, -61, -59, -58, -64, -65, -63, -62, -99, -101, -100, -102, -98, -103,
    -1,
  ],
};
ENEMY_MOVE_EVENT_TICKS.NECLORD = {
  Wind: [
    [1, 1],
    [2, 20],
    [84, 20],
    [87, 1],
  ],
  Lightning: [
    [19, 1],
    [22, 2],
    [33, 1],
    [34, 98],
    [165, 99],
    [167, 1],
  ],
  Bats: [
    [1, 1],
    [2, 81],
    [242, 81],
    [244, 1],
  ],
  ViktorSpecial: [
    [0, 103],
    [112, 25],
    [155, 25],
    [155, 3],
    [174, 3],
    [354, 103],
  ],
};
// (Bats' Poison is certain: the status icon of the member it poisons, built at its first free group)
ENEMY_STATUS_ICON.NECLORD = { move: 'Bats', chance: 100, at: 165, icon: [52, 40, 40], attackAt: 0 };

// A party member's Attack on Neclord before Viktor's strip is a plain miss (ASK 66 / 79, five members, the same events): the 20-byte block at the miss moment, 2 ticks later the 48 dodge rolls
// and 49 blocks (an 80-byte control block and 12 groups of the wrapper machine: 80 / 52 / 40 / 40, positions from the rolls with radius 100), all freed in one frame 124 ticks after the
// miss moment (each group's 40, 40, 52, 80, then the control block), the 20-byte block 2 ticks later. Ticks from the miss moment.
// `delay`: the miss moment (the 20-byte block) comes this many ticks after the battle's dodge decision (the attack's t0 plus the character's dodge point): ASK 80 measured it at 64, 66,
// 52, 71 and 37 ticks after t0 for Hix, Flik, McDohl, Luc and Cleo, and the battle's dodge points are 63, 65, 51, 70 and 36. Measured on Neclord only (no other monster has a party-miss recording).
export const NECLORD_PARTY_MISS = {
  delay: 1,
  events: [
    20, 80, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
    40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52, 40, 40, 80, 52,
    40, 40, -5, -6, -4, -3, -9, -10, -8, -7, -13, -14, -12, -11, -17, -18, -16, -15, -21, -22, -20,
    -19, -25, -26, -24, -23, -29, -30, -28, -27, -33, -34, -32, -31, -37, -38, -36, -35, -41, -42,
    -40, -39, -45, -46, -44, -43, -49, -50, -48, -47, -2, -1,
  ],
  ticks: [
    [0, 1],
    [2, 49],
    [124, 49],
    [126, 1],
  ],
};

/**
 * A party member's blow that lands on Neclord (after the strip): one spark triple (52 / 80 / 80) 2 ticks after the damage, freed in the order 80, 80, 52 this many ticks later (ASK 76 / 79).
 * Cleo's weapon effect (a 52 / 40 / 40 resource and a 24 / 40 / 40 shadow, built 25 ticks after the attack's start) is freed in the frame of the spark's allocation, hit or miss at its own tick.
 */
export const NECLORD_HIT_SPARK_TICKS = { default: 19, LUC: 21, CLEO: 18 };
/**
 * The timings of a party member's blow on a monster, in ticks (ASK 76 / 79 / 98): Cleo's weapon group is built `weaponAfterStart` ticks after the attack's start (hit or miss) and, on a miss, freed
 * `weaponMissLife` ticks after that; the hit's spark is built `sparkAfterDamage` ticks after the damage and a monster's counter spark `sparkAfterDamage` after the counter's roll, freed
 * `counterSparkLife` ticks later (a hit's spark lives NECLORD_HIT_SPARK_TICKS, by character).
 */
export const PARTY_EFFECT_TIMING = {
  weaponAfterStart: 25,
  weaponMissLife: 47,
  sparkAfterDamage: 2,
  counterSparkLife: 21,
  // (the block a monster's death builds when a party blow kills it while others stay, ASK 98 / 103, every species recorded: Kobold, Banshee, Clay Doll, Hawk Man, Elite Soldier, Strong Arm; the
  // enemy's dead flag is set 36 ticks after a normal blow's damage (28 after Cleo's), the 4-byte fade-counter block is built a tick later and freed 92 ticks after that)
  deathBlockAfterDamage: 37,
  deathBlockAfterCleoDamage: 29,
  deathBlockLife: 92,
};

export const CLEO_WEAPON_EFFECT = [52, 40, 40, 24, 40, 40];

// The enemies the extractor recorded that have no hand-written entry: their moves come from the generated tables (hand-written entries take precedence, ASK 47).
{
  const derived = deriveMoveTables();
  for (const [key, moves] of Object.entries(derived.events))
    for (const [name, events] of Object.entries(moves)) {
      if (ENEMY_MOVE_EVENTS[key]?.[name] || events.length === 0) continue;
      (ENEMY_MOVE_EVENTS[key] ??= {})[name] = events;
      for (const [timing, groups] of Object.entries(derived.ticks[key] ?? {}))
        if (timing === name || timing.startsWith(name))
          (ENEMY_MOVE_EVENT_TICKS[key] ??= {})[timing] = groups;
      if (derived.late[key]?.[name]) (ENEMY_MOVE_LATE[key] ??= {})[name] = derived.late[key][name];
    }
}

// (the Red Soldier Ant's missed Attack, ASK 211: the effect object's triple (52 / 80 / 80, anim 1, last of the round) is allocated all the same, 19 frames' life)
{
  (ENEMY_MOVE_EVENTS.RED_SOLDIER_ANT ??= {}).Attack = [52, 80, 80, -2, -3, -1];
  (ENEMY_MOVE_EVENT_TICKS.RED_SOLDIER_ANT ??= {}).Attack = [
    [0, 3],
    [19, 3],
  ];
  // (from the dispatch tick: +111 with the slow party, +107 with the fast one, in the 6 combos' rounds 1-3; ASK 211 measured a hit's at +85 and a Double Strike's at +29, used below)
  ENEMY_START_OFFSET.RED_SOLDIER_ANT = {
    AttackMiss: 111,
    AttackMissFast: 107,
    // (ASK 211: a landed Attack's hit triple comes 85 ticks after its dispatch, a Double Strike's 29 after its cast tick; 60 to 110 give the same words in the Mosquito group's rounds, 22 to 40 for the Strike: ASK 215)
    Attack: 85,
    'Double StrikeCast': 29,
  };
}

// The Unwinnable Neclord (Lv55 hp 10000, ASK 142): the recorded Bats of a target not yet poisoned has the icon's three allocations (52, 40, 40) in its own group, one that already has
// the status has none, so the table is the icon-less one and ENEMY_STATUS_ICON adds the icon, as in the castle.
{
  const bats = ENEMY_MOVE_EVENTS.NECLORD_L?.Bats;
  const ticks = ENEMY_MOVE_EVENT_TICKS.NECLORD_L?.Bats;
  const group = ticks?.findIndex(([, count]) => count === 3);
  if (bats && ticks && group !== undefined && group > 0) {
    const first = ticks.slice(0, group).reduce((n, [, count]) => n + count, 0);
    if (bats.slice(first, first + 3).join() === '52,40,40') {
      ENEMY_MOVE_EVENTS.NECLORD_L.Bats = [...bats.slice(0, first), ...bats.slice(first + 3)];
      ENEMY_MOVE_EVENT_TICKS.NECLORD_L.Bats = ticks.filter((_, i) => i !== group);
      ENEMY_STATUS_ICON.NECLORD_L = {
        move: 'Bats',
        chance: 100,
        at: ticks[group][0],
        icon: [52, 40, 40],
        attackAt: 0,
      };
    }
  }
}

// The Soldier Ants (six, ASK 143 item 3: per actor, from the rounds files' script chains). Every hit is the Red Soldier Ant's single triple (52 / 80 / 80, freed 18 ticks later):
// a landed Attack's comes 87 ticks after its dispatch, a Double Strike's 31 after its cast tick (it always lands), a counter blow's about 4 after its damage tick (the party's Defend
// counters kill the ants one by one: one more triple per death in 18 of 18 recorded rounds), and a missed Attack allocates nothing. The generated table is a whole round's six hits mixed.
{
  const triple = [52, 80, 80, -2, -3, -1];
  ENEMY_MOVE_EVENTS.SOLDIER_ANT = {
    ...ENEMY_MOVE_EVENTS.SOLDIER_ANT,
    AttackHit: triple,
    'Double Strike': triple,
    Countered: triple,
  };
  ENEMY_MOVE_EVENT_TICKS.SOLDIER_ANT = {
    AttackHit: [
      [0, 3],
      [18, 3],
    ],
    'Double Strike': [
      [0, 3],
      [18, 3],
    ],
    Countered: [
      [0, 3],
      [18, 3],
    ],
  };
  ENEMY_START_OFFSET.SOLDIER_ANT = { Attack: 87, Countered: 4, 'Double StrikeCast': 31 };
}

/** The monsters whose recorded misses allocate nothing (the Soldier Ants'): a miss leaves the round modelled */
export const ENEMY_MISS_ALLOCATES_NOTHING = new Set(['SOLDIER_ANT']);
