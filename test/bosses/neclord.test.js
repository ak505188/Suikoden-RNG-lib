import { describe, it } from 'node:test';
import assert from 'node:assert';
import { AREAS } from '../../lib/Game/Bestiary/Areas.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import { ITEM_KEYS } from '../../lib/Game/Keys.js';
import { ACTION_TYPES, ROUND_COMMANDS } from '../../lib/Game/Battle/Actions.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import RNG from '../../lib/rng.js';
import NeclordScript from '../../lib/Game/Battle/Scripts/Neclord.js';
import NeclordParty from '../fixtures/bosses/neclord_party.json' with { type: 'json' };

/** @typedef {import('../../lib/Game/Battle/Actions.js').Action} Action */
/** @typedef {import('../../lib/Game/Battle/Actions.js').Round} Round */
/** @typedef {import('../../lib/Game/Battle/Character.js').CharacterJSON[]} CharacterJSON */

describe('Neclord fight from speedrun with Flik faster', () => {
  /** @type {CharacterJSON} */
  const members = structuredClone(/** @type {any} */ (NeclordParty));
  const party = PlayerParty.fromCharacterJSON(members);
  const enemies = EnemyParty.fromFormation(AREAS.NECLORDS_CASTLE.scripted[0]);
  const rng = new RNG(0x42).jump(69057);
  const battle = new Battle({ party, enemies, rng, escapable: false, script: new NeclordScript() });

  /** What the game showed at the end of each round */
  const ROUNDS_RESULTS = [
    { count: 69158, partyHPs: [266, 320, 335, 413, 143, 325], enemyHPs: [7500] },
    { count: 99458, partyHPs: [67, 112, 191, 336, 54, 254], enemyHPs: [5032] },
    // Hix and Viktor died
    { count: 124095, partyHPs: [0, 0, 28, 265, 59, 114], enemyHPs: [2955] },
    // McDohl Died
    { count: 148914, partyHPs: [0, 0, 500, 0, 59, 114], enemyHPs: [1432] },
    // Count is at end of round before drop rolls
    { count: 173769, partyHPs: [0, 0, 500, 0, 59, 114], enemyHPs: [0] },
  ];

  // Slot order: Hix, Viktor, Flik, McDohl, Luc, Cleo
  const A = { type: ACTION_TYPES.ATTACK, target: 0 };
  const D = { type: ACTION_TYPES.DEFEND };
  // Tier 3 and tier 4 spell shortcuts
  const S3 = { type: ACTION_TYPES.RUNE, slot: 2, target: 0 };
  const S4 = { type: ACTION_TYPES.RUNE, slot: 3, target: 0 };
  const ROUNDS = [
    { command: ROUND_COMMANDS.RUN },
    [A, D, A, { type: ACTION_TYPES.RUNE, slot: 1 }, S4, S4],
    [{ type: ACTION_TYPES.ITEM, itemKey: ITEM_KEYS.MEDICINE, target: 4 }, A, A, A, S4, A],
    [D, D, A, { type: ACTION_TYPES.ITEM, itemKey: ITEM_KEYS.MEGA_MEDICINE, target: 2 }, S4, A],
    [D, D, D, D, S4, S3],
  ];

  const snapshots = ROUNDS.map((actions) => {
    battle.playTurn(actions);
    return Battle.snapshot(battle);
  });

  ROUNDS_RESULTS.forEach(({ count, partyHPs, enemyHPs }, round) => {
    const snap = snapshots[round];
    describe(`Turn ${round + 1}`, () => {
      it(`RNG index should be ${count}`, () => {
        assert.strictEqual(snap.count, count);
      });
      battle.party.combatants.forEach((c, index) => {
        it(`${c.name} HP == ${partyHPs[index]}`, () => {
          assert.strictEqual(snap.partyHPBySlot[index], partyHPs[index]);
        });
      });
      snap.enemyHPBySlot.forEach((hp, index) => {
        it(`Enemy ${index + 1} HP == ${enemyHPs[index]}`, () => {
          assert.strictEqual(hp, enemyHPs[index]);
        });
      });
    });
  });
});

describe('Neclord fight from speedrun with Flik & Luc speed tie', () => {
  /** @type {CharacterJSON} */
  const members = structuredClone(/** @type {any} */ (NeclordParty));
  const party = PlayerParty.fromCharacterJSON(members);

  // Edit Flik Speed to 130 to match Luc
  party.combatants[2].stats.SPD = 130;

  const enemies = EnemyParty.fromFormation(AREAS.NECLORDS_CASTLE.scripted[0]);
  const rng = new RNG(0x42).jump(69057);
  const battle = new Battle({ party, enemies, rng, escapable: false, script: new NeclordScript() });

  /** What the game showed at the end of each round */
  const ROUNDS_RESULTS = [
    { count: 69158, partyHPs: [266, 320, 335, 413, 143, 325], enemyHPs: [7500] },
    { count: 99458, partyHPs: [67, 112, 191, 336, 54, 254], enemyHPs: [5032] },
    // Hix and Viktor died
    { count: 124095, partyHPs: [0, 0, 28, 265, 59, 114], enemyHPs: [2955] },
    // McDohl Died
    { count: 148914, partyHPs: [0, 0, 500, 0, 59, 114], enemyHPs: [1432] },
    // Count is at end of round before drop rolls
    { count: 173769, partyHPs: [0, 0, 500, 0, 59, 114], enemyHPs: [0] },
  ];

  // Slot order: Hix, Viktor, Flik, McDohl, Luc, Cleo
  const A = { type: ACTION_TYPES.ATTACK, target: 0 };
  const D = { type: ACTION_TYPES.DEFEND };
  // Tier 3 and tier 4 spell shortcuts
  const S3 = { type: ACTION_TYPES.RUNE, slot: 2, target: 0 };
  const S4 = { type: ACTION_TYPES.RUNE, slot: 3, target: 0 };
  const ROUNDS = [
    { command: ROUND_COMMANDS.RUN },
    [A, D, A, { type: ACTION_TYPES.RUNE, slot: 1 }, S4, S4],
    [{ type: ACTION_TYPES.ITEM, itemKey: ITEM_KEYS.MEDICINE, target: 4 }, A, A, A, S4, A],
    [D, D, A, { type: ACTION_TYPES.ITEM, itemKey: ITEM_KEYS.MEGA_MEDICINE, target: 2 }, S4, A],
    [D, D, D, D, S4, S3],
  ];

  const snapshots = ROUNDS.map((actions) => {
    battle.playTurn(actions);
    return Battle.snapshot(battle);
  });

  ROUNDS_RESULTS.forEach(({ count, partyHPs, enemyHPs }, round) => {
    const snap = snapshots[round];
    describe(`Turn ${round + 1}`, () => {
      it(`RNG index should be ${count}`, () => {
        assert.strictEqual(snap.count, count);
      });
      battle.party.combatants.forEach((c, index) => {
        it(`${c.name} HP == ${partyHPs[index]}`, () => {
          assert.strictEqual(snap.partyHPBySlot[index], partyHPs[index]);
        });
      });
      snap.enemyHPBySlot.forEach((hp, index) => {
        it(`Enemy ${index + 1} HP == ${enemyHPs[index]}`, () => {
          assert.strictEqual(hp, enemyHPs[index]);
        });
      });
    });
  });
});

describe('Neclord fight from speedrun with Luc faster than Flik', () => {
  /** @type {CharacterJSON} */
  const members = structuredClone(/** @type {any} */ (NeclordParty));
  const party = PlayerParty.fromCharacterJSON(members);

  // Edit Flik Speed to 129 to be slower than Luc
  party.combatants[2].stats.SPD = 129;

  const enemies = EnemyParty.fromFormation(AREAS.NECLORDS_CASTLE.scripted[0]);
  const rng = new RNG(0x42).jump(69057);
  const battle = new Battle({ party, enemies, rng, escapable: false, script: new NeclordScript() });

  /** What the game showed at the end of each round */
  const ROUNDS_RESULTS = [
    { count: 69158, partyHPs: [266, 320, 335, 413, 143, 325], enemyHPs: [7500] },
    { count: 99463, partyHPs: [53, 131, 175, 344, 49, 261], enemyHPs: [4719] },
    // Hix and Viktor died
    { count: 124095, partyHPs: [0, 0, 12, 273, 54, 121], enemyHPs: [2857] },
    // McDohl Died
    { count: 148914, partyHPs: [0, 0, 12, 0, 54, 121], enemyHPs: [1410] },
    // Count is at end of round before drop rolls
    { count: 173771, partyHPs: [0, 0, 12, 0, 54, 121], enemyHPs: [0] },
  ];

  // Slot order: Hix, Viktor, Flik, McDohl, Luc, Cleo
  const A = { type: ACTION_TYPES.ATTACK, target: 0 };
  const D = { type: ACTION_TYPES.DEFEND };
  // Tier 3 and tier 4 spell shortcuts
  const S3 = { type: ACTION_TYPES.RUNE, slot: 2, target: 0 };
  const S4 = { type: ACTION_TYPES.RUNE, slot: 3, target: 0 };
  const ROUNDS = [
    { command: ROUND_COMMANDS.RUN },
    [A, A, A, { type: ACTION_TYPES.RUNE, slot: 1 }, S4, S4],
    [{ type: ACTION_TYPES.ITEM, itemKey: ITEM_KEYS.MEDICINE, target: 4 }, D, A, A, S4, S3],
    [D, D, D, A, S4, D],
    [D, D, A, D, S4, A],
  ];

  const snapshots = ROUNDS.map((actions) => {
    battle.playTurn(actions);
    return Battle.snapshot(battle);
  });

  ROUNDS_RESULTS.forEach(({ count, partyHPs, enemyHPs }, round) => {
    const snap = snapshots[round];
    describe(`Turn ${round + 1}`, () => {
      it(`RNG index should be ${count}`, () => {
        assert.strictEqual(snap.count, count);
      });
      battle.party.combatants.forEach((c, index) => {
        it(`${c.name} HP == ${partyHPs[index]}`, () => {
          assert.strictEqual(snap.partyHPBySlot[index], partyHPs[index]);
        });
      });
      snap.enemyHPBySlot.forEach((hp, index) => {
        it(`Enemy ${index + 1} HP == ${enemyHPs[index]}`, () => {
          assert.strictEqual(hp, enemyHPs[index]);
        });
      });
    });
  });
});
