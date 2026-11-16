import { describe, it } from 'node:test';
import assert from 'node:assert';
import Character, { exportCharacters, importCharacters } from '../../lib/Game/Battle/Character.js';
import { PlayerParty } from '../../lib/Game/Battle/Party.js';
import { CHARACTER_KEYS, ITEM_KEYS, RUNE_KEYS } from '../../lib/Game/Keys.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { ARMOR_SLOT, STATUS, WEAPON_ELEMENTS } from '../../lib/Game/Constants.js';

// The example from Suikoden-Bizhawk-HUD docs/Character_JSON_Format.md. Loosely typed, as the
// tests also feed it bad values.
/** @type {any} */
const SPEC_EXAMPLE = [
  {
    key: 'CLEO',
    id: 1,
    LVL: 22,
    EXP: 340,
    stats: { HP: 210, PWR: 60, SKL: 55, DEF: 50, SPD: 48, MGC: 70, LUK: 40 },
    HP: 180,
    MP: [4, 3, 2, 0],
    rune: { id: 6 },
    weapon: { lvl: 5, runePiece: { element: 'EARTH', amount: 3 } },
    status: { poison: true, balloon: 2 },
    inventory: [
      { id: 12, quantity: 2 },
      { id: 140, slot: 'ACCESSORY_1', locked: true },
      { id: 170, appraised: true },
    ],
  },
];

/** The export, less the readability-only rune and item keys the spec example leaves out */
const withoutOptionalKeys = (/** @type {any[]} */ characters) =>
  characters.map((c) => ({
    ...c,
    rune: { id: c.rune.id },
    inventory: c.inventory.map(({ key: _key, ...item }) => item),
  }));

const cleoJSON = (/** @type {any} */ overrides = {}) => ({
  ...structuredClone(SPEC_EXAMPLE[0]),
  ...overrides,
});

describe('Character JSON', () => {
  it("round-trips the spec's example", () => {
    const exported = exportCharacters(importCharacters(structuredClone(SPEC_EXAMPLE)));
    assert.deepStrictEqual(withoutOptionalKeys(exported), SPEC_EXAMPLE);
  });

  it('adds rune and item keys on export', () => {
    const [json] = exportCharacters(importCharacters(structuredClone(SPEC_EXAMPLE)));
    assert.strictEqual(json.rune.key, RUNE_KEYS.EARTH);
    assert.deepStrictEqual(
      json.inventory.map((item) => item.key),
      [ITEM_KEYS.BRASS_ARMOR, ITEM_KEYS.CLONE_CRYSTAL, ITEM_KEYS.JUNK],
    );
  });

  it('imports every field', () => {
    const cleo = Character.fromCharacterJSON(cleoJSON());
    assert.strictEqual(cleo.key, CHARACTER_KEYS.CLEO);
    assert.strictEqual(cleo.LVL, 22);
    assert.strictEqual(cleo.EXP, 340);
    assert.strictEqual(cleo.stats.HP, 210);
    assert.strictEqual(cleo.stats.MGC, 70);
    assert.strictEqual(cleo.HP, 180); // not refilled to max by setStats
    assert.deepStrictEqual(cleo.MP, [4, 3, 2, 0]);
    assert.strictEqual(cleo.rune, RUNES.EARTH);
    assert.strictEqual(cleo.weapon.lvl, 5);
    assert.deepStrictEqual(cleo.weapon.runePiece, { element: WEAPON_ELEMENTS.EARTH, amount: 3 });
    assert.strictEqual(cleo.status[STATUS.POISON], true);
    assert.strictEqual(cleo.status[STATUS.BALLOON], 2);
    assert.deepStrictEqual(cleo.inventory.entries, [
      { key: ITEM_KEYS.BRASS_ARMOR, quantity: 2 },
      { key: ITEM_KEYS.CLONE_CRYSTAL, quantity: 1, slot: ARMOR_SLOT.ACCESSORY_1, locked: true },
      { key: ITEM_KEYS.JUNK, quantity: 1, appraised: true },
    ]);
  });

  it('treats an antique without appraised as appraised, and exports unappraised ones explicitly', () => {
    const cleo = Character.fromCharacterJSON(cleoJSON({ inventory: [{ id: 170 }] }));
    assert.strictEqual(cleo.inventory.entries[0].appraised, true);

    cleo.inventory.entries[0].appraised = false;
    assert.strictEqual(cleo.toCharacterJSON().inventory[0].appraised, false);
  });

  it('throws on a key that disagrees with the id', () => {
    assert.throws(
      () => Character.fromCharacterJSON(cleoJSON({ key: 'MCDOHL' })),
      /doesn't match id 1/,
    );
  });

  it('throws on an unknown rune piece element', () => {
    const json = cleoJSON({ weapon: { lvl: 5, runePiece: { element: 'THUNDER', amount: 3 } } });
    assert.throws(() => Character.fromCharacterJSON(json), /unknown rune piece element THUNDER/);
  });

  it('throws on unknown ids', () => {
    assert.throws(
      () => Character.fromCharacterJSON(cleoJSON({ id: 9999 })),
      /unknown character id/,
    );
    assert.throws(
      () => Character.fromCharacterJSON(cleoJSON({ rune: { id: 9999 } })),
      /unknown rune id/,
    );
    assert.throws(
      () => Character.fromCharacterJSON(cleoJSON({ inventory: [{ id: 9999 }] })),
      /unknown item id/,
    );
    assert.throws(
      () =>
        Character.fromCharacterJSON(
          cleoJSON({ weapon: { id: 9999, lvl: 1, runePiece: { element: 'NONE', amount: 0 } } }),
        ),
      /unknown weapon id/,
    );
  });

  describe("Viktor's Star Dragon Sword", () => {
    const STAR_DRAGON_SWORD = 79;
    const viktor = () => {
      const json = new Character(CHARACTER_KEYS.VIKTOR).toCharacterJSON();
      json.weapon = { id: STAR_DRAGON_SWORD, lvl: 4, runePiece: { element: 'NONE', amount: 0 } };
      return json;
    };

    it('swaps the weapon when the JSON carries an id', () => {
      const character = Character.fromCharacterJSON(viktor());
      assert.strictEqual(character.weapon.wpn.NAMES[0], 'Star Dragon Sword');
      assert.strictEqual(character.weapon.lvl, 4);
      assert.strictEqual(character.weapon.ATK, 16);
    });

    it('keeps the default weapon when it has no id, and leaves the id off on export', () => {
      const plain = new Character(CHARACTER_KEYS.VIKTOR);
      assert.strictEqual(plain.weapon.wpn.NAMES[0], 'Taia Sword');
      assert.strictEqual(plain.toCharacterJSON().weapon.id, undefined);
    });

    it('round-trips the swapped weapon', () => {
      const exported = Character.fromCharacterJSON(viktor()).toCharacterJSON();
      assert.strictEqual(exported.weapon.id, STAR_DRAGON_SWORD);
      assert.strictEqual(
        Character.fromCharacterJSON(exported).weapon.wpn.NAMES[0],
        'Star Dragon Sword',
      );
    });
  });
});

describe('PlayerParty JSON', () => {
  const doc = () => [cleoJSON(), new Character(CHARACTER_KEYS.MCDOHL).setLVL(5).toCharacterJSON()];

  it('imports members in the file order, in slots from 1', () => {
    const party = PlayerParty.fromCharacterJSON(doc());
    assert.deepStrictEqual(
      party.combatants.map((c) => [c.key, c.slot]),
      [
        [CHARACTER_KEYS.CLEO, 1],
        [CHARACTER_KEYS.MCDOHL, 2],
      ],
    );
  });

  it('round-trips', () => {
    const exported = PlayerParty.fromCharacterJSON(doc()).toCharacterJSON();
    assert.deepStrictEqual(
      PlayerParty.fromCharacterJSON(structuredClone(exported)).toCharacterJSON(),
      exported,
    );
    assert.deepStrictEqual(withoutOptionalKeys(exported)[0], SPEC_EXAMPLE[0]);
  });

  it('throws on more than 6 members', () => {
    const seven = Array.from({ length: 7 }, () => cleoJSON());
    assert.throws(() => PlayerParty.fromCharacterJSON(seven), /Party size > 6/);
  });
});

describe('Soul Eater levels unlocked', () => {
  /** McDohl (Soul Eater, MP 7 / 5 / 3 / 0) from the Neclord party fixture */
  const mcdohl = (/** @type {number | undefined} */ levels) => {
    const obj = /** @type {any} */ ({
      id: 8,
      LVL: 44,
      EXP: 0,
      stats: { HP: 485, SKL: 145, LUK: 125, PWR: 122, SPD: 139, MGC: 130, DEF: 115 },
      HP: 485,
      MP: [7, 5, 3, 1],
      rune: { id: RUNES[RUNE_KEYS.SOUL_EATER].id },
      weapon: { lvl: 3, runePiece: { element: 'NONE', amount: 0 } },
      status: { poison: false, balloon: 0 },
      inventory: [],
      ...(levels !== undefined && { soulEaterLevels: levels }),
    });
    return Character.fromCharacterJSON(obj);
  };

  it('defaults to all four spells and is left out of the export then', () => {
    const c = mcdohl(undefined);
    assert.strictEqual(c.soulEaterLevels, 4);
    for (let level = 0; level < 4; level++) assert.strictEqual(c.hasSpellUnlocked(level), true);
    assert.strictEqual('soulEaterLevels' in c.toCharacterJSON(), false);
  });

  it('hides the spells above the count, and round-trips through the JSON', () => {
    const c = mcdohl(2);
    assert.deepStrictEqual(
      [0, 1, 2, 3].map((l) => c.hasSpellUnlocked(l)),
      [true, true, false, false],
    );
    assert.strictEqual(c.toCharacterJSON().soulEaterLevels, 2);
    assert.strictEqual(Character.fromCharacterJSON(c.toCharacterJSON()).soulEaterLevels, 2);
  });

  it('does not affect another rune', () => {
    const fire = Character.fromCharacterJSON({
      ...mcdohl(1).toCharacterJSON(),
      rune: { id: RUNES[RUNE_KEYS.FIRE].id },
    });
    assert.strictEqual(fire.hasSpellUnlocked(3), true);
  });
});
