import Rounds from '../../fixtures/enemies/larvae_lv45_hp180_rounds.json' with { type: 'json' };
import { describeFixture } from '../../helpers/recordedRounds.js';

// The Larvae's attack script starts on the first boundary of its sprite's 28-frame idle cycle (ASK 105 saw it start 21-27 ticks after the turn's first frame by the menu time): the battle's own
// Battle.idleResolve, with the recordings' clock (the origin 20 and 57 frames between rounds, mod 28), gives every recorded resolve of the Larvae alone and x3 (20 seeds, 4 rounds: 320 attacks) with no
// recorded input. The Hell Unicorn's groups with Larvae (and its Specials) keep the recorded resolves: the clock advances by the round's ticks and the gap after a Special round is not 57 (not modelled).
describeFixture(
  Rounds,
  'Larvae Lv45 hp180: the attack resolves follow the idle cycle, no recorded input',
  {
    ownResolves: true,
  },
);
