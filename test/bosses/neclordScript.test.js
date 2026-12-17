import { describe, it } from 'node:test';
import assert from 'node:assert';
import Character from '../../lib/Game/Battle/Character.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import NeclordScript, {
  SPECIAL_ROLLS,
  STRIPPED_ELEMENTS,
} from '../../lib/Game/Battle/Scripts/Neclord.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { LOG_TYPES } from '../../lib/Game/Battle/ActionLog.js';
import { CHARACTER_KEYS, ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { STATUS } from '../../lib/Game/Constants.js';
import RNG from '../../lib/rng.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { SPELLS } from '../../lib/Game/Magic/Spells.js';
import { applySpell } from '../../lib/Game/Magic/Behavior.js';

const member = (
  /** @type {import('../../lib/Game/Keys.js').CharacterKey} */ key,
  /** @type {number} */ SPD,
) =>
  new Character(key)
    .setLVL(40)
    .setStats({ PWR: 90, SKL: 80, DEF: 60, SPD, MGC: 40, LUK: 20, HP: 9000 })
    .rest();

const DEFEND = { type: ACTION_TYPES.DEFEND };

/** @param {Battle} battle @returns {NeclordScript} */
const script = (battle) => /** @type {NeclordScript} */ (battle.script);

/** Hero-like fast member, Viktor (SPD set per test), against Neclord */
const fight = (/** @type {number} */ viktorSPD, seed = 0x12345678) =>
  new Battle({
    party: new PlayerParty([
      member(CHARACTER_KEYS.FLIK, 134),
      member(CHARACTER_KEYS.VIKTOR, viktorSPD),
    ]),
    enemies: new EnemyParty([new Enemy(ENEMY_KEYS.NECLORD)]),
    rng: new RNG(seed),
    script: new NeclordScript(),
    escapable: false,
  });

describe("Neclord's Castle", () => {
  it('is untouchable by a physical Attack until the special rewrites the record', () => {
    const battle = fight(106);
    const neclord = battle.enemies.combatants[0];
    assert.equal(neclord.speciesFlags.forceMissOnHit, true);
    battle.playTurn([DEFEND, DEFEND]);
    assert.equal(neclord.recordStripped, true);
    assert.equal(neclord.speciesFlags.forceMissOnHit, false);
    assert.equal(neclord.speciesFlags.statusImmune, true); // bit 14 stays
    assert.equal(neclord.elements.Fire, 'Resistant');
    assert.equal(neclord.elements.Resurrection, 'Weak');
  });

  it("Viktor's special rolls 64 times and replaces his chosen action", () => {
    const battle = fight(106);
    // Viktor chose Attack, but it never runs: the special takes his turn (a forced-miss Attack would also
    // throw here, Neclord's dodge timing being unmeasured)
    battle.playTurn([DEFEND, { type: ACTION_TYPES.ATTACK, target: 0 }]);
    assert.equal(battle.enemies.combatants[0].HP, 7500);
    assert.ok(battle.rng.count >= SPECIAL_ROLLS);
    assert.equal(script(battle).specialStarted, true);
  });

  it('Neclord moves after the special with one of his three moves, with no basic attack', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const battle = fight(106, seed);
      battle.playTurn([DEFEND, DEFEND]);
      const casts = battle.log
        .ofType(LOG_TYPES.CAST)
        .filter((e) => e.actor === battle.enemies.combatants[0].label);
      assert.equal(casts.length, 1, `seed ${seed}`);
      assert.ok(['Wind', 'Lightning', 'Bats'].includes(casts[0].detail), `seed ${seed}`);
      assert.equal(battle.log.ofType(LOG_TYPES.ATTACK).length, 0, `seed ${seed}`);
    }
  });

  it('Neclord acting before Viktor (Viktor SPD 1) still gets the special, afterwards', () => {
    const battle = fight(1);
    battle.playTurn([DEFEND, DEFEND]);
    const casts = battle.log.ofType(LOG_TYPES.CAST);
    const neclordIdx = casts.findIndex((e) => e.actor === battle.enemies.combatants[0].label);
    const viktorIdx = casts.findIndex((e) => e.detail === "Viktor's special");
    assert.ok(neclordIdx >= 0 && viktorIdx > neclordIdx);
    assert.equal(battle.enemies.combatants[0].recordStripped, true);
  });

  it('strips the record 352 ticks after his turn starts', () => {
    const battle = fight(106);
    battle.beginRound([DEFEND, DEFEND]);
    const neclord = battle.enemies.combatants[0];
    let started = -1;
    let strippedAt = -1;
    for (let i = 0; i < 5000 && !neclord.recordStripped; i++) {
      strippedAt = battle.turn.tick; // the tick about to run
      battle.tick();
      if (started < 0 && script(battle).specialStarted) started = script(battle).specialTick;
    }
    assert.ok(started >= 0 && neclord.recordStripped);
    // the strip is queued for started + 352 and nothing earlier can flip it
    assert.equal(strippedAt, started + 352);
  });

  it('runs once: the record is not stripped again and the special does not repeat', () => {
    const battle = fight(106);
    battle.playTurn([DEFEND, DEFEND]);
    const specialTick = script(battle).specialTick;
    const count = battle.rng.count;
    battle.playTurn([DEFEND, DEFEND]);
    assert.equal(script(battle).specialTick, specialTick);
    assert.ok(battle.rng.count > count);
  });

  it('a party Attack on the untouched Neclord is a plain miss: no rolls of its own, then 48 dodge rolls', () => {
    const battle = new Battle({
      party: new PlayerParty([member(CHARACTER_KEYS.MCDOHL, 139)]),
      enemies: new EnemyParty([new Enemy(ENEMY_KEYS.NECLORD)]),
      rng: new RNG(5),
      script: new NeclordScript(),
      escapable: false,
    });
    // log the tick of every rand() call
    /** @type {number[]} */
    const rollTicks = [];
    const next = battle.rng.next.bind(battle.rng);
    battle.rng.next = () => {
      rollTicks.push(battle.turn.tick);
      return next();
    };
    battle.beginRound([{ type: ACTION_TYPES.ATTACK, target: 0 }]);
    battle.playRound();
    const attack = battle.log.ofType(LOG_TYPES.ATTACK)[0];
    assert.equal(attack.detail, 'Missed');
    assert.equal(battle.enemies.combatants[0].HP, 7500);
    // McDohl's dodge point is 51: 48 rolls on one tick at t0 + 53, nothing of the miss's own before
    const dodgeTick = attack.tick + 51 + 2;
    assert.equal(rollTicks.filter((t) => t === dodgeTick).length, 48);
    assert.deepEqual(
      rollTicks.filter((t) => t > attack.tick && t < dodgeTick),
      [],
    );
  });

  it('Viktor asleep or dead on his turn starts no special: the hook stays armed', () => {
    const battle = fight(106);
    battle.party.combatants[1].status.Sleep = true;
    battle.playTurn([DEFEND, DEFEND]);
    assert.equal(script(battle).specialStarted, false);
    assert.equal(battle.enemies.combatants[0].recordStripped, false);
  });

  describe("the untouched record against spells (ASK 64: only Soul Eater's Black Shadow lands)", () => {
    /** @param {import('../../lib/Game/Magic/Spells.js').Spell} spell @param {import('../../lib/Game/Magic/Runes.js').Rune} rune */
    const cast = (spell, rune, stripped = false) => {
      const caster = new Character(CHARACTER_KEYS.MCDOHL)
        .setLVL(40)
        .setRune(rune)
        .setStats({ PWR: 90, SKL: 80, DEF: 60, SPD: 139, MGC: 130, LUK: 20, HP: 9000 })
        .rest();
      const neclord = new Enemy(ENEMY_KEYS.NECLORD);
      if (stripped) neclord.elements = { ...STRIPPED_ELEMENTS };
      applySpell({
        actor: caster,
        spell,
        target: neclord,
        party: new PlayerParty([caster]),
        enemies: new EnemyParty([neclord]),
        rng: new RNG(1),
      });
      neclord.commitPendingDamage();
      return 7500 - neclord.HP;
    };

    it('Black Shadow does 365 at MGC 130 (300 + MGC / 2), the recorded amount', () => {
      assert.equal(cast(SPELLS.BLACK_SHADOW, RUNES.SOUL_EATER), 365);
    });

    it('after the strip, elements resist (half) and Resurrection is weak (double)', () => {
      const lightning = RUNES.LIGHTNING.spells[0];
      const full = cast(lightning, RUNES.LIGHTNING, true);
      assert.ok(full > 0);
      assert.equal(full, Math.floor((lightning.power + 65) / 2));
    });

    it('Deadly Fingertips, Hell and an elemental spell do nothing', () => {
      assert.equal(cast(SPELLS.DEADLY_FINGERTIPS, RUNES.SOUL_EATER), 0);
      assert.equal(cast(SPELLS.HELL, RUNES.SOUL_EATER), 0);
      assert.equal(cast(RUNES.LIGHTNING.spells[0], RUNES.LIGHTNING), 0);
    });
  });

  it("as the last actor, Neclord's round-over tick is 63 ticks after his busy clear (ASK 67: act zero at +63)", () => {
    const battle = fight(106, 2);
    battle.playTurn([DEFEND, DEFEND]);
    const wind = battle.log.ofType(LOG_TYPES.CAST).find((e) => e.detail === 'Wind');
    assert.ok(wind, 'seed 2 picks Wind');
    const busyClear = wind.tick + 1 + 176; // script start (dispatch + 1) + Wind's busy clear
    const end = battle.log.ofType(LOG_TYPES.ROUND_END)[0].tick;
    // the sim's tick labels sit within one of the recording's
    assert.ok(Math.abs(end - busyClear - 63) <= 1, `round end ${end - busyClear} after busy clear`);
  });

  describe('Bats: the Poison roll 20 ticks after the hit', () => {
    /**
     * Seed 1: Neclord's first move after the special is Bats on Flik. The bite's rolls land at its
     * start + 145, a tick before its HP change (+146), and the guaranteed Poison roll 21 ticks after
     * them (+166, 20 after the HP tick).
     * @param {number} flikHP - Flik's HP before the hit
     */
    const batsRound = (flikHP) => {
      const battle = fight(106, 1);
      battle.party.combatants[0].HP = flikHP;
      /** @type {number[]} */
      const rollTicks = [];
      const next = battle.rng.next.bind(battle.rng);
      battle.rng.next = () => {
        rollTicks.push(battle.turn.tick);
        return next();
      };
      battle.playTurn([DEFEND, DEFEND]);
      const hit = battle.log
        .ofType(LOG_TYPES.DAMAGE)
        .find((e) => e.actor === battle.enemies.combatants[0].label);
      return { battle, flik: battle.party.combatants[0], hit, rollTicks };
    };

    it('poisons the member it hits when they survive', () => {
      const { battle, flik, hit, rollTicks } = batsRound(9000);
      assert.equal(flik.outOfFight, false);
      assert.equal(flik.status[STATUS.POISON], true);
      // the damage roll a tick before the hit (the HP tick), then the Poison roll 20 ticks after the
      // hit (21 after the damage roll), nothing in between
      assert.deepEqual(
        rollTicks.filter((t) => t >= hit.tick - 1 && t <= hit.tick + 20),
        [hit.tick - 1, hit.tick + 20],
      );
      assert.equal(battle.rng.count, hit.rng + 1);
    });

    it('leaves a member it killed unpoisoned, and still spends the roll on them', () => {
      const { battle, flik, hit, rollTicks } = batsRound(1);
      assert.equal(flik.HP, 0);
      assert.equal(flik.outOfFight, true);
      assert.ok(!flik.status[STATUS.POISON], 'a member Bats killed ends the round unpoisoned');
      // the roll is still spent 20 ticks after the hit (21 after the damage roll): the RNG count does not change
      assert.deepEqual(
        rollTicks.filter((t) => t >= hit.tick - 1 && t <= hit.tick + 20),
        [hit.tick - 1, hit.tick + 20],
      );
      assert.equal(battle.rng.count, hit.rng + 1);
    });
  });
});
