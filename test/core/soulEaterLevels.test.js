import { describe, it } from 'node:test';
import assert from 'node:assert';
import RNG from '../../lib/rng.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import Character from '../../lib/Game/Battle/Character.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import { ENEMY_KEYS, RUNE_KEYS } from '../../lib/Game/Keys.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';

/**
 * A battle with McDohl (Soul Eater, MP 7 / 5 / 3 / 1) and the given Soul Eater level count
 * @param {number | undefined} levels
 */
function battleWith(levels) {
  const mcdohl = Character.fromCharacterJSON(
    /** @type {any} */ ({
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
    }),
  );
  const battle = new Battle({
    party: new PlayerParty([mcdohl]),
    enemies: new EnemyParty([new Enemy(ENEMY_KEYS.ZOMBIE_DRAGON)]),
    rng: new RNG(1),
    ...(levels !== undefined && { soulEaterLevels: levels }),
  });
  return { battle, mcdohl };
}

describe('Soul Eater levels unlocked (a battle option)', () => {
  it('defaults to all four spells', () => {
    const { battle, mcdohl } = battleWith(undefined);
    assert.strictEqual(battle.soulEaterLevels, 4);
    for (let level = 0; level < 4; level++)
      assert.strictEqual(battle.hasSpellUnlocked(mcdohl, level), true);
  });

  it('hides the spells above the count', () => {
    const { battle, mcdohl } = battleWith(2);
    assert.deepStrictEqual(
      [0, 1, 2, 3].map((l) => battle.hasSpellUnlocked(mcdohl, l)),
      [true, true, false, false],
    );
  });

  it('survives a clone', () => {
    assert.strictEqual(battleWith(1).battle.clone().soulEaterLevels, 1);
  });

  it('does not affect another rune, and is not part of the character JSON', () => {
    const { battle, mcdohl } = battleWith(1);
    const fire = Character.fromCharacterJSON({
      ...mcdohl.toCharacterJSON(),
      rune: { id: RUNES[RUNE_KEYS.FIRE].id },
    });
    assert.strictEqual(battle.hasSpellUnlocked(fire, 3), true);
    assert.strictEqual('soulEaterLevels' in mcdohl.toCharacterJSON(), false);
  });
});
