import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ORACLES } from '../helpers/oracleManifest.js';
import { startOracle } from '../helpers/oracleStart.js';
import { defend, rune } from '../helpers/heapScenarios.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';

// ASK 115: a recorded round's frames include lag frames (frames the draw index does not toggle on) that the scene sets, so a spell's length is in battle ticks: round complete minus lag frames.
// Over the Defend-only control, on the Banshee (seed 9e3779b1, rounds of 382 frames, 0 lag): Fog 332 ticks (809 frames, 95 lag), Copper Flesh 462 (894 frames, 50 lag). The simulator's last tick is the round's
// complete frame + 2 here, which cancels in the difference.
const oracle = {
  .../** @type {(typeof ORACLES)[number]} */ (ORACLES.find((o) => o.name === 'banshee' && !o.fast)),
  timed: false,
};

/** @param {{ member: number, rune: number, action: ReturnType<typeof rune>, hp?: boolean } | null} cast */
const lastTick = (cast) => {
  const { battle, rng, round } = startOracle(oracle, '9e3779b1');
  battle.party.combatants.slice(0, 6).forEach((c) => (c.HP = c.stats.HP - 1));
  const actions = Array(6).fill(defend);
  if (cast?.hp) battle.enemies.combatants.forEach((e) => (e.HP = 30000));
  if (cast) {
    battle.party.combatants[cast.member].setRune(
      /** @type {any} */ (Object.values(RUNES).find((x) => x.id === cast.rune)),
    );
    actions[cast.member] = cast.action;
  }
  rng.raw = 0x9e3779b1 + 1;
  round.n = 1;
  battle.playTurn(actions);
  return battle.turn.tick;
};

describe('spell lengths in battle ticks (Banshee, ASK 115)', () => {
  const control = lastTick(null);
  it('Fog (McDohl) is 332 ticks over the control', () => {
    assert.equal(lastTick({ member: 0, rune: 3, action: rune(1, 0) }) - control, 332);
  });
  it('Copper Flesh (Tengaar) is 462 ticks over the control', () => {
    assert.equal(lastTick({ member: 4, rune: 6, action: rune(2, 0) }) - control, 462);
  });
  // Earthquake: 334 ticks for every caster (716 / 718 frames: McDohl and Luc have 2 lag frames in the cast's loader window, Hellion 1, Tengaar and Viktor none); the Banshee's HP is raised so the round has no kill
  for (const [name, member] of /** @type {[string, number][]} */ ([
    ['McDohl', 0],
    ['Luc', 3],
    ['Tengaar', 4],
  ])) {
    it(`Earthquake (${name}) is 334 ticks over the control`, () => {
      assert.equal(lastTick({ member, rune: 6, action: rune(3, 0), hp: true }) - control, 334);
    });
  }
  // ASK 117 (the slow casters McDohl and Luc: their 2 lag frames are not in the ticks): ticks over the control on the Banshee
  for (const [
    name,
    member,
    id,
    action,
    ticks,
    hp,
  ] of /** @type {[string, number, number, ReturnType<typeof rune>, number, boolean][]} */ ([
    ['Drops of Kindness', 0, 3, rune(0, 0), 320, false],
    ['Scream', 0, 7, rune(2, 0), 378, false],
    ['Yell', 0, 7, rune(1, 0), 382, false],
    ['Dancing Flames', 3, 2, rune(2, 0), 507, true],
    ['Firestorm', 3, 2, rune(1, 0), 447, true],
    ['Healing Wind', 2, 4, rune(2, 0), 302, false],
  ])) {
    it(`${name} is ${ticks} ticks over the control`, () => {
      assert.equal(lastTick({ member, rune: id, action, hp }) - control, ticks);
    });
  }
});
