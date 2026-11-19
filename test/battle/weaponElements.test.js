import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../../lib/Game/Weapons.js';
import { WEAPON_ELEMENTS } from '../../lib/Game/Constants.js';

// ASK 133: the innate element of every weapon, read statically from the game's weapon table (v1.1 main.exe 0x80165890, 77 records, identical in v1.0): the +0x55 byte of the record, element + 1.
// calc_damage (0x800f809c) reads it as an element for a byte of 1 to 5 (Fire, Water, Earth, Lightning, Wind) and as none for 0 or 6 and above; a socketed Rune Piece is tried first. A record holds
// all three tiers of a weapon. The table lists the records with a non-zero byte, by the lib's weapon id.
/** @type {Record<number, number>} */
const ELEMENT_BYTES = {
  9: 5, // Ruisui
  11: 5, // Odessa
  17: 5, // Darts
  18: 5, // Needle
  19: 5, // Gear
  20: 5, // Light Bow
  27: 6, // Punishment: out of range, no element
  30: 5, // Light Knife
  37: 2, // Blue
  38: 5, // Night Bow
  39: 5, // Bow of Amrita
  42: 1, // Fire Sword
  43: 4, // Flashing Sword
  51: 5, // Bow of Vlitra
  53: 5, // Shuriken
  54: 5, // Short Bow
  56: 4, // Thunder
  58: 3, // Seeding How
  61: 5, // Dagger
  62: 5, // Throwing Knife
  74: 5, // Wind
  77: 5, // Steel Bow
};
const BYTE_ELEMENT = [
  WEAPON_ELEMENTS.NONE,
  WEAPON_ELEMENTS.FIRE,
  WEAPON_ELEMENTS.WATER,
  WEAPON_ELEMENTS.EARTH,
  WEAPON_ELEMENTS.LIGHTNING,
  WEAPON_ELEMENTS.WIND,
];

describe("the weapons' innate elements are the game's table", () => {
  WEAPONS.forEach((weapon, id) => {
    if (!weapon) return;
    const element = BYTE_ELEMENT[ELEMENT_BYTES[id] ?? 0] ?? WEAPON_ELEMENTS.NONE;
    it(`${weapon.NAMES[0]} (weapon ${id}) is ${element}`, () => {
      assert.equal(weapon.ELEMENT ?? WEAPON_ELEMENTS.NONE, element);
    });
  });
});
