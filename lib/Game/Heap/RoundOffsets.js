// The frames of a round the battle's tick count does not have (the round's offset), which decide the draw index of the next prompt: the draw index toggles once per frame without lag, so a round's
// parity is (ticks + offset) % 2 (ASK 35 / 36). The offsets are measured per monster, per move, per party and per group (frames - lag - the simulator's ticks of every recorded round, README 7d.1j);
// `moveRoundOffset` is the one place that picks among the tables, in a fixed order that test/heap/roundOffsets.test.js pins, and test/heap/drawIndex.test.js checks the result against the recorded index of
// every round of every oracle.
//
// What the numbers are: the game's rule is that the next prompt comes 22 frames after the last busy release, so a simulator that ends every move on the game's tick would give 23 everywhere; the values that
// are not 23 are the simulator's per-move timing errors (a cast: Sorcerer 20, Kobold Mage 22, Ghost Armor 24; Black Elemental's Attack 22), kept as measured until the move's timing is fixed.

/**
 * The offset by monster, for any of its moves (a monster without an entry leaves the index unknown after its round, except for its basic Attack: `ASSUMED_ATTACK_ROUND_OFFSET`).
 * @type {Record<string, number>}
 */
export const ENEMY_ROUND_OFFSET = {
  KOBOLD_BOW: 23,
  KOBOLD_SWORD: 23,
  DWARF: 23,
  SIREN_1: 23,
  SIREN_2: 23,
  BANSHEE: 24,
  WYVERN: 24,
  CLAY_DOLL: 23,
  DEVIL_ARMOR: 24,
  // Neclord (ASK 64-76's recordings): the frames from the confirm to the next prompt, less the lag and the round's ticks, are 21 in round 1 and 23 in round 2 (nine recordings); the model's
  // convention is one less (its `index` is the counter before the prompt's own increment), 20 and 22, so 22 here: the parity is the same in every round. The recordings wait 46 frames at the
  // Fight menu before each confirm, so their rounds after the first run with `heap.menuDelay = 1` (then the model's index at each confirm is the recorded one in 12 of 12 rounds)
  NECLORD: 22,
  // ASK 56 (2026-11-14): frames - lag - battle.turn.tick, 9 of 9 Defend/Attack rounds per party, both seeds
  COLOSSUS: 23,
  CREEPER: 23,
  DAGON: 23,
  DEATH_BOAR: 23,
  DEATH_MACHINE_SWORD: 23,
  DEATH_MACHINE_SPEAR: 23,
  DEMON_SORCERER: 23,
  EAGLE_MAN: 23,
  EARTH_GOLEM: 23,
  ELITE_SOLDIER_2: 23,
  FLYING_SQUIRREL: 23,
  GIANT_SLUG: 23,
  GIANT_SNAIL: 23,
  GRAVE_MASTER: 23,
  HAWK_MAN: 23,
  HELL_HOUND_2: 23,
  HELL_UNICORN: 23,
  HOLLY_FAIRY: 23,
  IMPERIAL_GUARDS_SABRE: 23,
  IVY: 23,
  MAD_IVY: 23,
  MIRAGE: 23,
  NINJA: 23,
  NINJA_MASTER: 23,
  OANNES: 23,
  PHANTOM: 23,
  RABBIT_BIRD: 23,
  RED_SOLDIER_ANT: 23,
  // (the Soldier Ant's Attack and Double Strike: 23 in all 18 rounds of the six-ant group, ASK 141)
  SOLDIER_ANT: 23,
  ROCK_BUSTER: 23,
  SHADOW: 23,
  SHADOW_MAN: 23,
  VETERAN_SOLDIER_SABRE: 23,
  VIPERMAN: 23,
  DELF: 23,
  NIGHTMARE: 22,
  // (ASK 56 flagged these as having no constant tick offset across Defend/Attack rounds; checked directly instead against Explosion,
  // the only spell whose stale words depend on this.index's parity: every odd value gives the same result, 9 of 9 cast contexts, so
  // the cast round's own tick-count error against these two is an even number of ticks, unlike Death Machine's, ASK 56)
  MAGIC_SHIELD: 23,
  MIRAGE_2: 23,
  // (ASK 59 follow-up: Magus's own round shape depends on its move, unlike the enemies above; Attack rounds 23, Special rounds 20: `MOVE_ROUND_OFFSET`,
  // confirmed against every recorded Defend/Attack/Special round)
  MAGUS: 23,
  // (ASK 140: the Kobold Mage group, 36 recorded rounds: frames - lag - the battle's ticks is 23 in the rounds where the Mage attacks and 22 in the ones where it casts: 'KOBOLD_MAGE/Special')
  KOBOLD_MAGE: 23,
  DEVIL_SHIELD: 23,
  // ASK 104 (2026-11-17, 44 monsters, 4 Defend rounds each, the slow party, seed 3c6ef362; offset = frames - lag - the sim's turn.tick)
  SUNSHINE_KING: 23,
  CRIMSON_DWARF: 23,
  BONBON: 23,
  CROW: 23,
  WILD_BOAR: 23,
  SIMURGH: 23,
  DEMON_HOUND: 23,
  GRIZZLY_BEAR: 23,
  SLOT_MAN: 23,
  HELL_HOUND_1: 23,
  FURFUR: 23,
  ELITE_SOLDIER_1: 23,
  BANDIT_GREEN: 23,
  BANDIT_RED: 23,
  BLACK_WILD_BOAR: 23,
  KILLER_SLIME: 23,
  SLASHER_RABBIT: 23,
  VETERAN_SOLDIER_SPEAR: 23,
  VETERAN_SOLDIER_BOW: 23,
  KERBEROS: 23,
  RED_SLIME: 23,
  EMPIRE_SOLDIER_SWORD_4: 23,
  HOLLY_BOY_1: 23,
  HOLLY_BOY_2: 23,
  HOLLY_SPIRIT: 23,
  MOSQUITO: 23,
  ROBOT_SOLDIER_SWORD: 23,
  ROBOT_SOLDIER_SPEAR: 23,
  WHIP_WOLF: 23,
  WHIP_MASTER: 23,
  BANDIT_YELLOW: 23,
  BEAST_COMMANDER: 23,
  KILLER_RABBIT: 23,
  BLACK_ELEMENTAL: 22,
  // (the oracles that passed on the assumed 23 before they had an entry, measured from their rounds files: the Roc 30 of 30 rounds (6 runs), the Imperial Guards (sword) 30 of 30, the Orc 4 of 4, the Larvae 4
  // of 4, the Red Elementals 12 of 12 (the Clay Doll's Special rounds are its own, below); the Strong Arm's own Attack rounds are the group's, `GROUP_ATTACK_ROUND_OFFSET`, and its group's Special rounds the Mage's)
  // (the Sorcerer's Attack rounds: 20 of 20 of its six runs; its Special is 20, `MOVE_ROUND_OFFSET`)
  SORCERER: 23,
  // (Ekidonna's Special rounds, 16 of 16 in both parties, and her Attack-only rounds: 23, ASK 141's group of three Imperial Guards)
  EKIDONNA: 23,
  // (Shell Venus, ASK 142: 23 in its 18 Attack rounds, hit or missed, both parties; its Special 21, below)
  SHELL_VENUS: 23,
  // (the Golem, ASK 142: 23 in its Attack rounds (hit or miss), 2 in its Special rounds: the simulator's Special round is 21 ticks long of the game's, the parity is what counts)
  GOLEM: 23,
  // (Gigantes, ASK 142: 23 in all 36 rounds of six runs, his Special rounds too)
  GIGANTES: 23,
  // (the Dragon, ASK 142: 20 in all 36 rounds of six runs, Fire Breath and Lightning alike)
  DRAGON: 20,
  // (Sonya Shulen, ASK 142: 23 in all 36 rounds of six runs, Attack hit / miss and Special alike)
  SONYA_SHULEN: 23,
  // (Ain Gide, ASK 142: 23 in his Attack rounds, hit or miss, 20 in his Special rounds, below; 36 of 36 rounds)
  AIN_GIDE: 23,
  // (the Unwinnable Neclord, ASK 142 hp 10000: 23 in all 36 rounds of six runs, Lightning, Wind and Bats alike)
  NECLORD_L: 23,
  ROC: 23,
  ORC: 23,
  LARVAE: 23,
  IMPERIAL_GUARDS_SWORD: 23,
  RED_ELEMENTAL: 23,
  STRONG_ARM: 23,
  // (the Ghost Armor's only move, the simulator's Ghost Spirits; the key was 'GHOST_ARMOR/Special' before it had an oracle, so the offset was unknown for it and the next prompt's draw index with it)
  GHOST_ARMOR: 24,
};

/**
 * The offset by monster and move (`<monster>/<move>`), for a move that does not leave the round where the monster's others do: a Special that has an offset of its own decides the round (`decides`).
 * @type {Record<string, number>}
 */
export const MOVE_ROUND_OFFSET = {
  'CLAY_DOLL/Special': 22,
  'MAGUS/Special': 20,
  'SORCERER/Special': 20,
  'KOBOLD_MAGE/Special': 22,
  'DEVIL_SHIELD/Special': 22,
  'GOLEM/Special': 2,
  'AIN_GIDE/Special': 20,
  'SHELL_VENUS/Special': 21,
};

/**
 * The offset by monster, move and group (`<monster>/<move>@<group>`): the same move measured differently in another group. The Mage's Special in the Strong Arm group, ASK 140: frames - lag - ticks is 23 in all
 * 8 of its Special rounds, 22 in the Kobold Mage group.
 * @type {Record<string, number>}
 */
export const MOVE_IN_GROUP_ROUND_OFFSET = {
  'KOBOLD_MAGE/Special@KOBOLD_BOW,STRONG_ARM,KOBOLD_BOW,KOBOLD_MAGE': 23,
  // (the Magic Shield's earth-ring Special among three Black Elementals, ASK 143 item 1: 22 in all 18 of the group's rounds with one, in either party; the single Shield's own Specials are 23, its entry above)
  'MAGIC_SHIELD/Special@BLACK_ELEMENTAL,BLACK_ELEMENTAL,BLACK_ELEMENTAL,MAGIC_SHIELD,MAGIC_SHIELD': 22,
};

/**
 * The offset by monster, move, party and round (`<monster>/<move>/fast|slow[/first]`): a move whose round length follows the party and the first round. The Ghost Armor's and the Devil Armor's round is 225
 * frames in the first round of either party, 205 later for the slow party and 238 for the fast one, ASK 140 (the battle's ticks are 181 and 187): the move starts 2, 22, 29 or 16 frames into the round and the
 * round is as much longer.
 * @type {Record<string, number>}
 */
export const MOVE_BY_PARTY_ROUND_OFFSET = {
  'GHOST_ARMOR/Ghost Spirits/slow/first': 44,
  'GHOST_ARMOR/Ghost Spirits/fast/first': 38,
  'GHOST_ARMOR/Ghost Spirits/fast': 51,
  'DEVIL_ARMOR/Multi-hit/slow/first': 44,
  'DEVIL_ARMOR/Multi-hit/fast/first': 38,
  'DEVIL_ARMOR/Multi-hit/fast': 51,
};

/**
 * The offset of a group's rounds with only Attacks (no Special), by group, party and round (`<group>/fast`, `<group>/slow/first`, `<group>/slow`; the group key is the enemies' keys in formation order, gaps
 * dropped, `groupKey`): the Strong Arm group's Attack-only rounds are as long as 30 frames beyond the ticks for the fast party in every round (7 of 7) and for the slow party in round 1 (2 of 2), and 23 in the slow
 * party's later ones (5 of 5, the default). A Special decides its round on its own (`decides`).
 * @type {Record<string, number>}
 */
export const GROUP_ATTACK_ROUND_OFFSET = {
  'KOBOLD_BOW,STRONG_ARM,KOBOLD_BOW,KOBOLD_MAGE/fast': 30,
  'KOBOLD_BOW,STRONG_ARM,KOBOLD_BOW,KOBOLD_MAGE/slow/first': 30,
  // (three Black Elementals (22 alone) and two Magic Shields (23): 23 in all 18 of the rounds where nobody casts, both parties, ASK 143 item 1)
  'BLACK_ELEMENTAL,BLACK_ELEMENTAL,BLACK_ELEMENTAL,MAGIC_SHIELD,MAGIC_SHIELD/fast': 23,
  'BLACK_ELEMENTAL,BLACK_ELEMENTAL,BLACK_ELEMENTAL,MAGIC_SHIELD,MAGIC_SHIELD/slow': 23,
};

/**
 * The offset of every round of a group whose monsters' own offsets disagree (the parity of two of them differs, which leaves the draw index unknown), by group: ASK 141 measured 22 in all 18 rounds of three
 * Black Elementals with a Sunshine King, whose own offset alone is 23. It beats every other table (`decides`).
 * @type {Record<string, number>}
 */
export const GROUP_ROUND_OFFSET = {
  'BLACK_ELEMENTAL,BLACK_ELEMENTAL,BLACK_ELEMENTAL,SUNSHINE_KING': 22,
};

/**
 * The offset of a round in which a monster's Special moves first and another monster acts after it, by the first move's name (a Special's own offset, `MOVE_ROUND_OFFSET`, is for a round where it moves
 * after another's Attack): the two Devil Shields measured 23 in all 14 such rounds, 8 with the other's Attack after the Special and 6 with its Special (ASK 59 had these 6 as offset 19, the same parity),
 * and 22 in the 12 rounds where the Special came second.
 * @type {Record<string, number>}
 */
export const SPECIAL_FIRST_ROUND_OFFSET = { 'DEVIL_SHIELD.Special': 23 };

/** The round's frames minus the battle's ticks when no monster acted in it (the recorded Rabbit Bird, Holly Fairy and Holly Boy rounds: 7 of 7) */
export const PARTY_ONLY_ROUND_OFFSET = 23;

/**
 * The round's frames the battle's ticks do not have for a monster without an entry, when all it did was its basic Attack: 23, the value of nearly every monster recorded (the others are Devil Armor 24,
 * Nightmare 22 and Black Elemental 22, and the Specials' own offsets). The draw index then follows the round and is flagged `indexAssumed` (`assumedCasts` counts the casts after it; not `uncertainCasts`).
 * A monster outside them would have the other parity. Without it the index would be lost for the rest of the battle; every monster an oracle covers has an entry, so no oracle runs on it
 * (test/heap/drawIndex.test.js).
 */
export const ASSUMED_ATTACK_ROUND_OFFSET = 23;

/**
 * A formation's key for the offsets: its enemies' keys in formation order without the empty slots (the real game's Black Elementals stand at positions 1-3 and 5, the oracle's at 1-4: the same group).
 * @param {string} formationKey - the formation's key by slot, '-' for an empty one (VfxHeap.setFormation)
 * @returns {string}
 */
export function groupKey(formationKey) {
  return formationKey
    .split(',')
    .filter((k) => k !== '-')
    .join(',');
}

/**
 * The offset one monster's move leaves its round with, from the tables in this order: the group's (`GROUP_ROUND_OFFSET`), the move in this group, the group's Attack-only rounds, the move by party and round,
 * the move, the monster. A basic Attack with no entry is assumed (`ASSUMED_ATTACK_ROUND_OFFSET`); any other move with none is undefined, which leaves the index unknown.
 * @param {{ enemyKey: string, moveName: string, fastParty: boolean, firstRound: boolean, formationKey?: string }} move
 * @returns {{ offset: number | undefined, assumed: boolean, decides: boolean }} `decides`: the offset is the whole round's, whatever the other monsters do (a group's, or a Special with an offset of its own)
 */
export function moveRoundOffset({ enemyKey, moveName, fastParty, firstRound, formationKey }) {
  const group = formationKey === undefined ? undefined : groupKey(formationKey);
  const groupOffset = group === undefined ? undefined : GROUP_ROUND_OFFSET[group];
  const party = fastParty ? 'fast' : 'slow';
  const byParty =
    MOVE_BY_PARTY_ROUND_OFFSET[`${enemyKey}/${moveName}/${party}${firstRound ? '/first' : ''}`];
  const byGroupRound =
    moveName === 'Special' || group === undefined
      ? undefined
      : ((!fastParty && firstRound
          ? GROUP_ATTACK_ROUND_OFFSET[`${group}/slow/first`]
          : undefined) ?? GROUP_ATTACK_ROUND_OFFSET[`${group}/${party}`]);
  const inGroup =
    group === undefined
      ? undefined
      : MOVE_IN_GROUP_ROUND_OFFSET[`${enemyKey}/${moveName}@${group}`];
  const recorded =
    groupOffset ??
    inGroup ??
    byGroupRound ??
    byParty ??
    MOVE_ROUND_OFFSET[`${enemyKey}/${moveName}`] ??
    ENEMY_ROUND_OFFSET[enemyKey];
  const assumed = recorded === undefined && moveName === 'Attack';
  return {
    offset: recorded ?? (assumed ? ASSUMED_ATTACK_ROUND_OFFSET : undefined),
    assumed,
    decides:
      groupOffset !== undefined ||
      (moveName === 'Special' &&
        (inGroup !== undefined || MOVE_ROUND_OFFSET[`${enemyKey}/${moveName}`] !== undefined)),
  };
}

/**
 * The offset of a round whose first move is a Special that leaves the round with an offset of its own when another monster acts after it (`SPECIAL_FIRST_ROUND_OFFSET`).
 * @param {Iterable<string>} roundMoves - the round's moves in the order they were made, named `<monster>.<move>` (`x2` for a repeat)
 * @returns {number | undefined} undefined: the round is not of that shape
 */
export function specialFirstRoundOffset(roundMoves) {
  const moves = [...roundMoves];
  return moves.length > 1 ? SPECIAL_FIRST_ROUND_OFFSET[moves[0]] : undefined;
}
