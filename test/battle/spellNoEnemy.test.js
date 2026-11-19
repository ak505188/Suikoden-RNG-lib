import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import RNG from '../../lib/rng.js';
import Character from '../../lib/Game/Battle/Character.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { LOG_TYPES } from '../../lib/Game/Battle/ActionLog.js';
import { CHARACTER_KEYS, ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';

// ASK 138: the party's spell resolver (battle_select_special_ability, v1.0 0x800f56b0) returns -1 when no enemy is left (every one fled or died before the caster's turn: the Holly Boys of the six-enemy
// scene all fled), and the turn resolves as a no-op: no MP spent, nothing cast, no busy byte, no RNG.
/** @param {(enemies: Enemy[]) => void} setup */
function cast(setup) {
  const caster = new Character(CHARACTER_KEYS.VIKTOR)
    .setStats({ PWR: 119, SKL: 48, DEF: 94, SPD: 68, MGC: 51, LUK: 65, HP: 432 })
    .setRune(RUNES.FIRE);
  const enemies = [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW].map(
    (k) => new Enemy(ENEMY_KEYS[/** @type {keyof typeof ENEMY_KEYS} */ (k)]),
  );
  for (const e of enemies) e.HP = e.stats.HP = 30000;
  const rng = new RNG(0x1234);
  const battle = new Battle({
    party: new PlayerParty([caster]),
    enemies: new EnemyParty(enemies),
    rng,
    freeWillGate: 10,
  });
  // (after the Battle is made: it starts every combatant in the fight)
  setup(enemies);
  const mp = [...caster.MP];
  const before = rng.count;
  battle.playTurn([/** @type {any} */ ({ type: ACTION_TYPES.RUNE, slot: 0, target: 0 })]);
  return { battle, caster, mp, rngDrawsInCast: rng.count - before, enemies };
}

describe('a party spell with no living enemy left', () => {
  it('is a no-op: no MP spent, no cast, nothing hit', () => {
    const { battle, caster, mp, enemies } = cast((list) => {
      for (const e of list) e.removedFromFight = true;
    });
    assert.deepEqual(caster.MP, mp, 'no MP spent');
    assert.ok(!battle.log.entries.some((e) => e.type === LOG_TYPES.CAST), 'no cast');
    assert.ok(
      battle.log.entries.some(
        (e) => e.type === LOG_TYPES.DEFEND && /no enemy left/.test(String(e.detail)),
      ),
      'the turn is a no-op',
    );
    for (const e of enemies) assert.equal(e.HP, 30000);
  });

  it('casts as usual while one enemy is left, even if the target was the one that fled', () => {
    const { battle, caster, mp } = cast((list) => {
      list[0].removedFromFight = true;
    });
    assert.ok(
      battle.log.entries.some((e) => e.type === LOG_TYPES.CAST),
      'the spell is cast',
    );
    assert.ok(caster.MP[0] < mp[0], 'and its MP is spent');
  });
});
