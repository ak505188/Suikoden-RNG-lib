// The frames of a round the battle's tick count does not have (the round's offset), which decide the draw index of the next prompt: the draw index toggles once per frame without lag, so a round's
// parity is (ticks + offset) % 2 (ASK 35 / 36). The offsets are measured per monster and, for the armors, per move, party and round (frames - lag - the simulator's ticks of every recorded round,
// README 7d.1j); `moveRoundOffset` picks between the tables, test/heap/roundOffsets.test.js pins that, and test/heap/drawIndex.test.js checks the result against the recorded index of every round of every
// oracle.
//
// What the numbers are: the game's rule is that the next prompt comes 22 frames after the last busy release, so a simulator that ends every move on the game's tick would give 23 everywhere; the values that
// are not 23 are inputs the battle doesn't have (the armors' idle-cycle start, Neclord's menu wait), kept as measured. The Specials' own offsets (Sorcerer and Magus 20, Clay Doll and Nightmare 22, Ain
// Gide 20, Shell Venus 21, the Golem 2, the Dragon 20), the groups' that reconciled them, and the Black Elemental's 22 went when the timings were fixed (briefs 5 and 6): each is 23 now.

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
  BANSHEE: 23,
  WYVERN: 23,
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
  NIGHTMARE: 23,
  // (ASK 56 flagged these as having no constant tick offset across Defend/Attack rounds; checked directly instead against Explosion,
  // the only spell whose stale words depend on this.index's parity: every odd value gives the same result, 9 of 9 cast contexts, so
  // the cast round's own tick-count error against these two is an even number of ticks, unlike Death Machine's, ASK 56)
  MAGIC_SHIELD: 23,
  MIRAGE_2: 23,
  // (ASK 59 follow-up: Magus's Attack rounds 23; its Special rounds were 20 until its timing was fixed, brief 6: 23 too)
  MAGUS: 23,
  // (the Kobold Mage group, 36 recorded rounds: 23 in every one, its Special's too since the Special ends on the game's tick, 242 / 276: it was 22 with the Special 1 tick late)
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
  // (three Black Elementals with a Sunshine King or two Magic Shields: 23 in every round of roundTicks.json; 22 until briefs 5 and 6)
  BLACK_ELEMENTAL: 23,
  // (the oracles that passed on the assumed 23 before they had an entry, measured from their rounds files: the Roc 30 of 30 rounds (6 runs), the Imperial Guards (sword) 30 of 30, the Orc 4 of 4, the Larvae 4
  // of 4, the Red Elementals 12 of 12, the Strong Arm's group of five every round since its timings were fixed (library 54545ad))
  // (the Sorcerer's Attack rounds: 20 of 20 of its six runs; its Special rounds too since brief 6)
  SORCERER: 23,
  // (Ekidonna's Special rounds, 16 of 16 in both parties, and her Attack-only rounds: 23, ASK 141's group of three Imperial Guards)
  EKIDONNA: 23,
  // (Shell Venus, ASK 142: 23 in its 18 Attack rounds, hit or missed, both parties; its Special rounds too since brief 6)
  SHELL_VENUS: 23,
  // (the Golem, ASK 142: 23 in its Attack rounds (hit or miss), and in its Special rounds since its Special is a held move on its true ticks, brief 6)
  GOLEM: 23,
  // (Gigantes, ASK 142: 23 in all 36 rounds of six runs, his Special rounds too)
  GIGANTES: 23,
  // (the Dragon, ASK 142: all 36 rounds of six runs, Fire Breath and Lightning alike; 20 until its timings were fixed, brief 6)
  DRAGON: 23,
  // (Sonya Shulen, ASK 142: 23 in all 36 rounds of six runs, Attack hit / miss and Special alike)
  SONYA_SHULEN: 23,
  // (Ain Gide, ASK 142: 23 in his Attack rounds, hit or miss, and his Special rounds since brief 6; 36 of 36 rounds)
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

/** The round's frames minus the battle's ticks when no monster acted in it (the recorded Rabbit Bird, Holly Fairy and Holly Boy rounds: 7 of 7) */
export const PARTY_ONLY_ROUND_OFFSET = 23;

/**
 * The round's frames the battle's ticks do not have for a monster without an entry, when all it did was its basic Attack: 23, the value of nearly every monster recorded (the others are the armors
 * and Neclord). The draw index then follows the round and is flagged `indexAssumed` (`assumedCasts` counts the casts after it; not `uncertainCasts`).
 * A monster outside them would have the other parity. Without it the index would be lost for the rest of the battle; every monster an oracle covers has an entry, so no oracle runs on it
 * (test/heap/drawIndex.test.js).
 */
export const ASSUMED_ATTACK_ROUND_OFFSET = 23;

/**
 * A formation's key: its enemies' keys in formation order without the empty slots (the real game's Black Elementals stand at positions 1-3 and 5, the oracle's at 1-4: the same group).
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
 * The offset one monster's move leaves its round with: the move by party and round, else the monster's. A basic Attack with no entry is assumed (`ASSUMED_ATTACK_ROUND_OFFSET`); any other move with
 * none is undefined, which leaves the index unknown.
 * @param {{ enemyKey: string, moveName: string, fastParty: boolean, firstRound: boolean }} move
 * @returns {{ offset: number | undefined, assumed: boolean }}
 */
export function moveRoundOffset({ enemyKey, moveName, fastParty, firstRound }) {
  const party = fastParty ? 'fast' : 'slow';
  const recorded =
    MOVE_BY_PARTY_ROUND_OFFSET[`${enemyKey}/${moveName}/${party}${firstRound ? '/first' : ''}`] ??
    ENEMY_ROUND_OFFSET[enemyKey];
  const assumed = recorded === undefined && moveName === 'Attack';
  return { offset: recorded ?? (assumed ? ASSUMED_ATTACK_ROUND_OFFSET : undefined), assumed };
}
