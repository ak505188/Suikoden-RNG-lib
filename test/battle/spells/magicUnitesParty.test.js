import { describe, it } from 'node:test';
import assert from 'node:assert';
import RNG from '../../../lib/rng.js';
import Character from '../../../lib/Game/Battle/Character.js';
import Enemy from '../../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../../lib/Game/Battle/Party.js';
import { CHARACTER_KEYS, ENEMY_KEYS } from '../../../lib/Game/Keys.js';
import { RUNES } from '../../../lib/Game/Magic/Runes.js';
import { SPELLS } from '../../../lib/Game/Magic/Spells.js';
import { STATUS } from '../../../lib/Game/Constants.js';
import { applySpell } from '../../../lib/Game/Magic/Behavior.js';

// Thor and Water Dragon, the magic Unites: besides the damage they revive every downed ally, heal all allies to full and cure all negative status (the descriptions say so; ASK 124 recorded both:
// the party's HP after the round is full, a dead member is back and both silenced members' Silence is cleared).
const makeCleo = () =>
  new Character(CHARACTER_KEYS.CLEO)
    .setLVL(22)
    .setRune(RUNES.FLOWING)
    .setStats({ PWR: 67, SKL: 82, DEF: 75, SPD: 74, MGC: 93, LUK: 53, HP: 217 })
    .rest();

const makeGremio = () =>
  new Character(CHARACTER_KEYS.GREMIO)
    .setLVL(22)
    .setStats({ PWR: 64, SKL: 68, DEF: 84, SPD: 49, MGC: 39, LUK: 66, HP: 201 })
    .rest();

/** @param {import('../../../lib/Game/Magic/Spells.js').Spell} spell @param {Character[]} members */
const cast = (spell, members) => {
  const enemy = new Enemy(ENEMY_KEYS.KOBOLD_BOW);
  enemy.HP = 30000;
  enemy.stats = { ...enemy.stats, HP: 30000 };
  const party = new PlayerParty(members);
  const applied = applySpell({
    actor: members[0],
    spell,
    target: enemy,
    party,
    enemies: new EnemyParty([enemy]),
    rng: new RNG(1),
  });
  members.forEach((c) => c.commitPendingDamage());
  return applied;
};

for (const spell of [SPELLS.THOR, SPELLS.WATER_DRAGON])
  describe(`${spell.name}'s party half`, () => {
    it('heals everyone to full and cures their ailments', () => {
      const cleo = makeCleo().setHP(10);
      const gremio = makeGremio().setHP(20);
      cleo.status[STATUS.SILENCE] = true;
      gremio.status[STATUS.POISON] = true;
      assert.ok(cast(spell, [cleo, gremio]));
      assert.strictEqual(cleo.HP, cleo.stats.HP);
      assert.strictEqual(gremio.HP, gremio.stats.HP);
      assert.strictEqual(cleo.status[STATUS.SILENCE], false);
      assert.strictEqual(gremio.status[STATUS.POISON], false);
    });

    it('revives a downed ally at full HP', () => {
      const cleo = makeCleo();
      const gremio = makeGremio().setHP(0);
      gremio.die(0);
      assert.ok(gremio.knockedOut);
      assert.ok(cast(spell, [cleo, gremio]));
      assert.strictEqual(gremio.knockedOut, false);
      assert.strictEqual(gremio.HP, gremio.stats.HP);
    });
  });
