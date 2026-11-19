import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import RNG from '../../lib/rng.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { STATUS } from '../../lib/Game/Constants.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { SPELL_LAG } from '../../lib/Game/Magic/SpellLag.js';
import Rounds from '../fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };

// Lag frames (frames in which the battle does not advance a tick): a party spell's cast adds its SpellLag.js count to `lagFrames` when it resolves, and `durationFrames` is the ticks plus them. The battle's
// own clock, `frames`, stays in ticks. The table is generated from recordings; these tests set entries by hand.
const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);
const defend = { type: ACTION_TYPES.DEFEND };
const rune = (/** @type {number} */ slot, target = 0) => ({
  type: ACTION_TYPES.RUNE,
  slot,
  target,
});

/** A round on a Banshee: McDohl (and Luc) cast, the others Defend. @param {Record<number, any>} acts @param {Record<number, number>} runes */
const playRound = (acts, runes) => {
  const characters = structuredClone(run.characters);
  characters[0].stats.SPD = 1;
  characters[3].stats.SPD = 1;
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty([new Enemy(ENEMY_KEYS.BANSHEE)]),
    rng,
    freeWillGate: 10,
  });
  battle.enemies.combatants.forEach((e) => {
    e.stats = { ...e.stats, HP: 30000 };
    e.HP = 30000;
  });
  const actions = /** @type {any[]} */ (Array(6).fill(defend));
  for (const [i, id] of Object.entries(runes)) {
    const c = battle.party.combatants[Number(i)];
    c.setRune(/** @type {any} */ (Object.values(RUNES).find((r) => r.id === id)));
    c.MP = [9, 9, 9, 9];
    c.status[STATUS.SILENCE] = false;
  }
  for (const [i, a] of Object.entries(acts)) actions[Number(i)] = a;
  rng.raw = 0x78dde6c5;
  battle.playTurn(actions);
  return battle;
};

describe('lag frames', () => {
  afterEach(() => {
    for (const name of Object.keys(SPELL_LAG)) delete SPELL_LAG[name];
  });

  it('a round with no cast, or a spell with no lag in the table, has none', () => {
    assert.strictEqual(playRound({}, {}).lagFrames, 0);
    const battle = playRound({ 0: rune(2) }, { 0: 3 });
    assert.strictEqual(battle.lagFrames, 0);
    assert.strictEqual(battle.frames, battle.ticks);
  });

  it("a cast adds its spell's lag once it resolves, and the ticks do not change", () => {
    const plain = playRound({ 0: rune(2) }, { 0: 3 });
    SPELL_LAG['Water of Kindness'] = 120;
    const lagged = playRound({ 0: rune(2) }, { 0: 3 });
    assert.strictEqual(lagged.lagFrames, 120);
    assert.strictEqual(lagged.ticks, plain.ticks);
    assert.strictEqual(lagged.frames, plain.ticks + 120);
  });

  it("a magic Unite's lag counts once, not once per caster", () => {
    SPELL_LAG['Water Dragon'] = 280;
    const battle = playRound({ 1: rune(3), 3: rune(3) }, { 1: 4, 3: 3 });
    assert.strictEqual(battle.lagFrames, 280);
  });

  it('a copy of the battle keeps the lag', () => {
    SPELL_LAG['Water of Kindness'] = 120;
    assert.strictEqual(playRound({ 0: rune(2) }, { 0: 3 }).clone().lagFrames, 120);
  });
});
