import { describe, it } from 'node:test';
import assert from 'node:assert';
import Banshee from '../../fixtures/enemies/banshee_lv41_hp120_rounds.json' with { type: 'json' };
import Wyvern from '../../fixtures/enemies/wyvern_lv53_hp1000_rounds.json' with { type: 'json' };
import { playRecordedRun } from '../../helpers/recordedRounds.js';

// The Banshee's and the Wyvern's default hit ticks (no recorded input, how a search plays them): the damage roll
// ASK 110 / 111 / 118 timed, and the HP change one tick later that the default gives (EnemyAI.js). The HUD
// recordings replayed without their recorded ticks: the RNG must match every round, and the lengths exact on
// the Banshee, 0 to -3 over on the Wyvern (its recorded frames include lag frames, which a tick count doesn't).

/**
 * Every run of one fixture, cloned with each round's timingEvents deleted, replayed without the recorded
 * ticks: every round the recording didn't end in must keep the RNG and its length within [min, 0] of the
 * recording's. Returns how many rounds were compared.
 * @param {any} data the converted fixture JSON
 * @param {number} min how far under the recording's length a round may be (0: exact)
 */
function replayWithoutRecordedTicks(data, min) {
  let compared = 0;
  for (const run of data.runs) {
    const clone = structuredClone(run);
    for (const seed of clone.seeds) for (const round of seed.rounds) delete round.timingEvents;
    for (const { seed, rounds } of playRecordedRun(clone))
      for (const r of rounds) {
        if (r.expectedEnded) continue; // the victory wait after a round that ends the battle isn't modelled
        assert.strictEqual(
          r.rngEnd,
          r.expectedRngEnd,
          `seed ${seed} round ${r.round}: RNG at the round end`,
        );
        const off = r.frames - r.expectedFrames;
        assert.ok(
          off <= 0 && off >= min,
          `seed ${seed} round ${r.round}: length ${off} over the recording's`,
        );
        compared++;
      }
  }
  return compared;
}

describe("the Specials' default hits, replayed without the recorded ticks", () => {
  it("the Banshee: every round's length exact", () => {
    assert.ok(replayWithoutRecordedTicks(Banshee, 0) > 0, 'at least one round compared');
  });
  it("the Wyvern: every round's length 0 to -3 over the recording's (its lag frames)", () => {
    assert.ok(replayWithoutRecordedTicks(Wyvern, -3) > 0, 'at least one round compared');
  });
});
