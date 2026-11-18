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

/** @param {{ member: number, rune: number, action: ReturnType<typeof rune> } | null} cast */
const lastTick = (cast) => {
  const { battle, rng, round } = startOracle(oracle, '9e3779b1');
  battle.party.combatants.slice(0, 6).forEach((c) => (c.HP = c.stats.HP - 1));
  const actions = Array(6).fill(defend);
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
});
