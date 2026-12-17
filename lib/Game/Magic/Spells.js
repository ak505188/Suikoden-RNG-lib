import { ELEMENTS, SIDE, TARGET } from '../Constants.js';

/** @typedef {import('../Constants.js').Element} Element */
/** @typedef {import('../Constants.js').Target} Target */
/** @typedef {import('../Constants.js').Side} Side */

/**
 * @typedef {Object} Spell
 * @property {string} name
 * @property {number} id
 * @property {number} power
 * @property {Element|[Element, Element]} element
 * @property {Target} target
 * @property {Side} side
 * @property {string} description
 * @property {{ at: number, gap: number }} [burst] - the particle burst's tick from the wind-up's start and the ticks from it to the HP change
 *   (frames = at + gap): with a recorded burst (Battle.castBurst) the spell runs from it
 * @property {number} [frames] - Cast wind-up, from ready to damage (Battle.DEFAULT_CAST_FRAMES if unset)
 * @property {number} [tail] - Ticks the turn is held past its usual end (the tick after the damage): a spell whose
 *   machine runs on after the damage. Default 0.
 * @property {number} [cureAfter] - Ticks from the resolve (frames) to the tick the status icons of the party are cleared, 0 if unset: the +300 / +500 heals' machines clear them 3 ticks after the heal
 *   (ASK 124: Water of Kindness, Rain of Kindness, Shining Wind, Mother Ocean, Water Dragon; Scream 700 -> 703), Drops of Kindness 1. Only a heap model needs it (it frees the icons one tick after).
 */

/** @satisfies {Record<string, Spell>} */
export const SPELLS = {
  // Fire Rune / Rage Rune
  FLAMING_ARROWS: {
    name: 'Flaming Arrows',
    id: 1,
    power: 100,
    element: ELEMENTS.FIRE,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: '100 damage to 1 enemy',
    // (ASK 62 follow-up: battle ticks, not emulator frames -- Crystal Core's cast intro has 2 lag frames between the loader and the
    // context that Death Machine's doesn't, so burst.at is 78 ticks (80 frames) though burst.gap (burst to HP change, no lag there) stays 229)
    frames: 307,
    burst: { at: 78, gap: 229 },
  },
  FIRESTORM: {
    name: 'Firestorm',
    id: 2,
    power: 150,
    element: ELEMENTS.FIRE,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '150 damage to all enemies',
    frames: 383, // battle ticks (ASK 117: 2 less than the 385 frames of the slow caster's cast, whose loader window has 2 lag frames)
    // ASK 110 / 113: 2 ticks less than the 65 (kill rounds, Crystal Core) on every monster and caster recorded (Banshee, two Kobolds, Wyvern, Clay Doll; McDohl and Luc), whatever the target
    tail: 63,
  },
  DANCING_FLAMES: {
    name: 'Dancing Flames',
    id: 3,
    power: 400,
    element: ELEMENTS.FIRE,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '400 damage to all enemies',
    frames: 506, // battle ticks (ASK 117; was 508 frames with 2 lag frames in them)
  },
  EXPLOSION: {
    name: 'Explosion',
    id: 4,
    power: 700,
    element: ELEMENTS.FIRE,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '700 damage to all enemies',
    // (ASK 61/62: 846 counted emulator frames including 383 lag frames; the battle-tick count to damage is 461, confirmed identical in
    // both parties against Death Machine)
    frames: 461,
  },

  // Resurrection Rune
  SCOLDING: {
    name: 'Scolding',
    id: 5,
    power: 70,
    element: ELEMENTS.RESURRECTION,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: '70 damage against one foe, double damage against undead',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 271)
    frames: 269,
  },
  YELL: {
    name: 'Yell',
    id: 6,
    power: 0,
    element: ELEMENTS.RESURRECTION,
    target: TARGET.ANY,
    side: SIDE.ALLY,
    description: 'Raises one unconscious ally',
    frames: 381, // battle ticks (ASK 117: 382 over the Banshee control, 2 lag frames fewer than the 383 frames before)
  },
  SCREAM: {
    name: 'Scream',
    id: 7,
    power: 0,
    element: ELEMENTS.RESURRECTION,
    target: TARGET.AOE,
    side: SIDE.ALLY,
    description: 'Heals 300 HP for all allies',
    frames: 377, // battle ticks (ASK 117: 378 over the control, the same on every scene; the 379 before had a slow caster's 2 lag frames in it)
    cureAfter: 3, // ASK 124: with Tengaar dead, Hellion's Silence is cleared at 703, 3 after this resolve, and the round is 757 ticks
  },
  CHARM_ARROW: {
    name: 'Charm Arrow',
    id: 8,
    power: 500,
    element: ELEMENTS.RESURRECTION,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '400 damage to all foes, double damage against undead',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 241)
    frames: 238,
  },

  // Water Rune / Flowing Rune
  DROPS_OF_KINDNESS: {
    name: 'Drops of Kindness',
    id: 9,
    power: 0,
    element: ELEMENTS.WATER,
    target: TARGET.ANY,
    side: SIDE.ALLY,
    description: 'Fully heals one ally, heals all negative status.',
    frames: 319, // battle ticks (ASK 117: 320 over the control on every scene; the 321 before had a slow caster's 2 lag frames in it)
    cureAfter: 1,
  },
  FOG_OF_DECEPTION: {
    name: 'Fog of Deception',
    id: 10,
    power: 0,
    element: ELEMENTS.WATER,
    target: TARGET.AOE,
    side: SIDE.ALLY,
    description: 'Increases evade rate of all allies',
    frames: 331, // battle ticks (ASK 115: the Banshee round has 95 lag frames, 2 in the cast's loader window and 93 in the effect, so its 426 frames are 331 ticks: the draw index toggles once per tick, and 426 had the round's parity wrong)
  },
  WATER_OF_KINDNESS: {
    name: 'Water of Kindness',
    id: 11,
    power: 0,
    element: ELEMENTS.WATER,
    target: TARGET.AOE,
    side: SIDE.ALLY,
    description: 'Heals 300 HP to all allies, cures all negative status to all allies.',
    // battle ticks (ASK 124, the Banshee at seed 78dde6c4: the Silence of two members is cleared 588 ticks into the round, the round is 702 ticks and the spell's own cleanup frees come 61 after the clear (resolve + 1 + tail + 3 = 64 ticks after the resolve);
    // the old 262 / tail 61 had the clear at the resolve, 3 ticks late, the round 4 ticks long)
    frames: 259,
    tail: 60,
    cureAfter: 3,
  },
  RAIN_OF_KINDNESS: {
    name: 'Rain of Kindness',
    id: 12,
    power: 0,
    element: ELEMENTS.WATER,
    target: TARGET.AOE,
    side: SIDE.ALLY,
    description: 'Heals 300 HP to all allies, cures all negative status to all allies.',
    frames: 409, // battle ticks (ASK 124: the clear is at 738 ticks, the round 792; the old 441 was in emulator frames, 9 lag frames and the clear 3 after the resolve)
    cureAfter: 3,
  },

  // Wind Rune / Cyclone Rune
  WIND_OF_SLEEP: {
    name: 'Wind of Sleep',
    id: 13,
    power: 0,
    element: ELEMENTS.WIND,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: 'Casts sleep on all enemies',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 433)
    frames: 429,
  },
  THE_SHREDDING: {
    name: 'The Shredding',
    id: 14,
    power: 400,
    element: ELEMENTS.WIND,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: '400 damage to 1 enemy',
    // (ASK 128: the round's length over the control, on four scenes, is 4 ticks less than frames + 1 + tail gave; the hit tick is kept, the tail is 53, was 57)
    frames: 224,
    tail: 53,
  },
  HEALING_WIND: {
    name: 'Healing Wind',
    id: 15,
    power: 0,
    element: ELEMENTS.WIND,
    target: TARGET.ANY,
    side: SIDE.ALLY,
    description: 'Heals 1 ally, cures all negative status.',
    frames: 301, // ASK 110 / 111: Flik's cast before a Banshee: its pick roll (and so its hit, pick + 234, the roll one tick earlier) comes 4 ticks earlier than 305 gives, in 6 of 6 rounds
  },
  STORM: {
    name: 'Storm',
    id: 16,
    power: 500,
    element: ELEMENTS.WIND,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '500 damage to all enemies',
    // (ASK 128: the round's length over the control, on four scenes, is 4 ticks less than frames + 1 + tail gave; the hit tick is kept, the tail is 53, was 57)
    frames: 240,
    tail: 53,
  },

  // Lightning Rune / Thunder Rune
  ANGRY_BLOW: {
    name: 'Angry Blow',
    id: 17,
    power: 150,
    element: ELEMENTS.LIGHTNING,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: '150 damage to 1 enemy',
    // (ASK 128: the round's length over the control, on four scenes, is 4 ticks less than frames + 1 + tail gave; the hit tick is kept, the tail is 61, was 65)
    frames: 256,
    tail: 61,
  },
  RAINSTORM: {
    name: 'Rainstorm',
    id: 18,
    power: 100,
    element: ELEMENTS.LIGHTNING,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '100 damage to all enemies',
    // (ASK 128: the round's length over the control, on four scenes, is 4 ticks less than frames + 1 + tail gave; the hit tick is kept, the tail is 60, was 64)
    frames: 361,
    tail: 60,
  },
  RAGING_BLOW: {
    name: 'Raging Blow',
    id: 19,
    power: 600,
    element: ELEMENTS.LIGHTNING,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: '600 damage to 1 enemy',
    // (ASK 128: the round's length over the control, on four scenes, is 4 ticks less than frames + 1 + tail gave; the hit tick is kept, the tail is 60, was 64)
    frames: 353,
    tail: 60,
  },
  BALL_OF_LIGHTNING: {
    name: 'Ball of Lightning',
    id: 20,
    power: 1000,
    element: ELEMENTS.LIGHTNING,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: '1000 damage to 1 enemy',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 401)
    frames: 397,
  },

  // Earth Rune / Mother Earth Rune
  CLAY_GUARDIAN: {
    name: 'Clay Guardian',
    id: 21,
    power: 0,
    element: ELEMENTS.EARTH,
    target: TARGET.ANY,
    side: SIDE.ALLY,
    description: 'Increases defense 1.5x for 1 ally (does not work in the PS version)',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 353)
    frames: 349,
  },
  VOICE_OF_EARTH: {
    name: 'Voice of Earth',
    id: 22,
    power: 300,
    element: ELEMENTS.EARTH,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '300 damage to all enemies',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 338)
    frames: 334,
  },
  COPPER_FLESH: {
    name: 'Copper Flesh',
    id: 23,
    power: 0,
    element: ELEMENTS.EARTH,
    target: TARGET.ANY,
    side: SIDE.ALLY,
    description: 'Grants invincibility for 3 turns to 1 ally (no damage nor healing taken)',
    frames: 461, // battle ticks (ASK 115: the cast's round is 462 ticks longer than the control's on every monster, with 50-139 lag frames on top that the scene sets: Banshee 50, Clay Doll 58, Wyvern 74-76, Kobold x2 80, 3 Rock Busters 136-139, 6 monsters 117). Was 513, the Banshee's frames with its 50 lag frames in them
  },
  EARTHQUAKE: {
    name: 'Earthquake',
    id: 24,
    power: 700,
    element: ELEMENTS.EARTH,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '700 damage to all enemies',
    frames: 270, // battle ticks (v1.0 PSTV, Crystal Core kill_quake*: 272 frames with the cast intro's 2 lag frames in them, as Flaming Arrows; v1.1's SpellDuration measurement is 273 frames)
    burst: { at: 13, gap: 257 },
    tail: 63, // v1.0: the round ends one tick earlier than the 64 (v1.1) after the kill, in all 120 quake rounds
  },

  // Soul Eater
  DEADLY_FINGERTIPS: {
    name: 'Deadly Fingertips',
    id: 25,
    power: 0,
    element: ELEMENTS.DARK,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: 'Sudden death to 1 enemy (except bosses)',
    // battle ticks (ASK 128: replayed against the two Kobolds' recordings, where the instant death leaves one enemy to end the round; the round is 606 ticks over the control's 204, with 211 lag frames; was 592)
    frames: 317,
    // ASK 129 (Crystal Core, Neclord): the effect alone is 380 ticks over the Defend round, the kill comes at frames 317 (the Kobold fit, where the death script ends the round later, 402)
    tail: 62,
  },
  BLACK_SHADOW: {
    name: 'Black Shadow',
    id: 26,
    power: 300,
    element: ELEMENTS.DARK,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '300 damage to all enemies',
    // (ASK 61/62: battle-tick count to damage, Death Machine sword, 168 lag frames; was the emulator-frame count 480)
    frames: 323,
  },
  HELL: {
    name: 'Hell',
    id: 27,
    power: 0,
    element: ELEMENTS.DARK,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: 'Sudden death to all enemies (except bosses)',
    // (ASK 63: battle-tick count to the death flag (combatant_rec +0x45, no HP write happens) -- Death Machine, both parties, Death
    // Boar; the old 858 was emulator frames from an unidentified earlier measurement, 32 off the real 890-frame count)
    frames: 449,
    // ASK 129, replayed against Crystal Core and Neclord, which are immune to instant death and so play the whole effect: the round is exactly 510 ticks over the scene's Defend round in all four recordings; frames 449 is the kill (the death flag, ASK 63), the effect runs 60 ticks past it
    tail: 60,
  },
  JUDGEMENT: {
    name: 'Judgement',
    id: 28,
    power: 1500,
    element: ELEMENTS.DARK,
    target: TARGET.ANY,
    side: SIDE.ENEMY,
    description: '1500 damage to 1 enemy',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 521)
    frames: 517,
  },

  // Level 5 spells (rune upgrades)
  FINAL_FLAME: {
    name: 'Final Flame',
    id: 29,
    power: 900,
    element: ELEMENTS.FIRE,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '900 damage to all enemies',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 695, emulator frames with 98 lag frames)
    frames: 598,
  },
  MOTHER_OCEAN: {
    name: 'Mother Ocean',
    id: 30,
    power: 0,
    element: ELEMENTS.WATER,
    target: TARGET.AOE,
    side: SIDE.ALLY,
    description: 'Fully heals all allies, including unconscious allies',
    // battle ticks (ASK 124: 137 lag frames in the cast, the clear 708 ticks into the round, 826 in all; the same gaps in the round-3 recording after a death; the cleanup frees come 65 after the clear)
    frames: 379,
    tail: 64,
    cureAfter: 3,
  },
  SHINING_WIND: {
    name: 'Shining Wind',
    id: 31,
    power: 500,
    element: ELEMENTS.WIND,
    target: TARGET.AOE,
    side: SIDE.BOTH,
    description: 'Heals 500 HP to all allies and cures negative status. 500 damage to all enemies',
    // battle ticks (ASK 124: Flik's cast, 147 lag frames in it: the clear is at tick 430 and the round 780; the old 554 was in emulator frames)
    frames: 396,
    tail: 1,
    cureAfter: 3,
  },
  THUNDER_GOD: {
    name: 'Thunder God',
    id: 32,
    power: 900,
    element: ELEMENTS.LIGHTNING,
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '900 damage to all enemies',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 501)
    frames: 497,
  },
  GUARDIAN_EARTH: {
    name: 'Guardian Earth',
    id: 33,
    power: 0,
    element: ELEMENTS.EARTH,
    target: TARGET.AOE,
    side: SIDE.ALLY,
    description: 'Increases defense for all allies (does not work in the PS version)',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 494, emulator frames with 122 lag frames)
    frames: 365,
  },

  // Magic Unite (combo spells)
  SCORCHED_EARTH: {
    name: 'Scorched Earth',
    id: 34,
    power: 1300,
    element: [ELEMENTS.FIRE, ELEMENTS.EARTH],
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '1300 damage to all enemies',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 515)
    frames: 511, // damage T0 + 515, next actor T0 + 581
    tail: 64,
  },
  STORM_FANG: {
    name: 'Storm Fang',
    id: 35,
    power: 1000,
    element: [ELEMENTS.EARTH, ELEMENTS.WIND],
    target: TARGET.AOE,
    side: SIDE.BOTH,
    description: '1000 damage to all enemies.',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 340)
    frames: 336, // damage T0 + 340, next actor T0 + 406
    tail: 64,
  },
  BLAZING_CAMP: {
    name: 'Blazing Camp',
    id: 36,
    power: 1500,
    element: [ELEMENTS.FIRE, ELEMENTS.LIGHTNING],
    target: TARGET.AOE,
    side: SIDE.ENEMY,
    description: '1500 damage to all enemies',
    // battle ticks (ASK 128: the round's length over the control, replayed against the Banshee, Kobold x2, Clay Doll and Wyvern recordings; was 389)
    frames: 387,
  },
  THOR: {
    name: 'Thor',
    id: 37,
    power: 2000,
    element: [ELEMENTS.LIGHTNING, ELEMENTS.WATER],
    target: TARGET.ANY,
    side: SIDE.BOTH,
    description:
      '2000 damage to 1 enemy. Revives all allies, heals all allies, cures all negative status.',
    // (ASK 61/62: battle-tick count to damage, Death Machine sword, 203 lag frames; was the emulator-frame count 586)
    frames: 397,
    cureAfter: 3, // ASK 124: the Silence is cleared at tick 720, 3 after the resolve (the resolve is at tick 717)
  },
  WATER_DRAGON: {
    name: 'Water Dragon',
    id: 38,
    power: 800,
    element: [ELEMENTS.WATER, ELEMENTS.WIND],
    target: TARGET.AOE,
    side: SIDE.BOTH,
    description:
      '800 damage to all enemies. Revives all allies, heals all allies, cures all negative status.',
    // battle ticks (ASK 124: the machine runs at half rate, every other frame a lag frame, from frame 115 to 687: of the old 592 + 101 frames, 255 and 32 were lag; the Silence is cleared 3 after the
    // resolve at tick 369, the round is 774 ticks)
    frames: 332,
    tail: 65,
    cureAfter: 3,
  },
};
