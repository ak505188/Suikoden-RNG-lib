import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Character from '../../../lib/Game/Battle/Character.js';
import Enemy from '../../../lib/Game/Battle/Enemy.js';
import { ENEMY_MOVES } from '../../../lib/Game/Battle/EnemyAI.js';
import { PlayerParty } from '../../../lib/Game/Battle/Party.js';
import { CHARACTER_KEYS, ENEMY_KEYS } from '../../../lib/Game/Keys.js';
import { RUNES } from '../../../lib/Game/Magic/Runes.js';
import RNG from '../../../lib/rng.js';

// ASK 140: the Kobold Mage's Special (an Earth ring: MGC 130 against the target's MGC, the roll, the halving of a Soul Eater wearer's) always takes at least 1 HP: McDohl (MGC 154, Soul Eater) lost 1 HP in each of the
// six recorded rounds where 130 - 154 + the roll came to 1 and the halving to 0.
/** @param {number} MGC @param {typeof RUNES[keyof typeof RUNES]} rune */
const hit = (MGC, rune) => {
  const target = new Character(CHARACTER_KEYS.MCDOHL)
    .setStats({ PWR: 82, SKL: 102, DEF: 80, SPD: 93, MGC, LUK: 85, HP: 600 })
    .setRune(rune);
  const mage = new Enemy(ENEMY_KEYS.KOBOLD_MAGE);
  ENEMY_MOVES.KOBOLD_MAGE_SPECIAL.apply(/** @type {any} */ (mage), {
    party: new PlayerParty([target]),
    target,
    rng: new RNG(0x1234),
  });
  return target.pendingDamage;
};

describe("the Kobold Mage's Special", () => {
  it('takes 1 HP from a Soul Eater wearer whose halved damage is 0', () => {
    assert.equal(hit(154, RUNES.SOUL_EATER), 1);
  });
  it("takes 1 HP from a target whose MGC is above the Mage's", () => {
    assert.equal(hit(154, RUNES.FIRE), 1);
  });
  it('is the usual damage against a low MGC', () => {
    const damage = hit(79, RUNES.HOLY);
    assert.ok(damage >= 40 && damage <= 60, `${damage}`);
  });
});
