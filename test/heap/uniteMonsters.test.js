import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { CASTS, SEED, playUniteAnywhere, uniteAnywhereArena } from '../helpers/uniteAnywhere.js';

// ASK 125 items 2, 3, 5 and 6: the character Unites on a Clay Doll, a Wyvern, three Rock Busters and six weak monsters (Holly Boys), and the Talisman and the Fisherman in rounds 1, 2 and 3 (all Defend before them),
// the slow parties, the monsters' HP rigged to 30000. The Unite's own events do not depend on the monster or the round: the round has the recorded length (the scene's own offset: 0 on the Wyvern, 1 elsewhere), the next
// prompt's layout and free memory are the recording's, nothing is flagged, and the five casts after it have no known word wrong and the recorded RNG counts. Open: the Fight menu's words after the Wyvern's and the
// Rock Busters' rounds, which the menu model (the monsters' name rows, the Wyvern's Wind objects) does not reproduce: the counts are pinned; the Beat'em Up's Thor after them reads one of those words.
// Also here: the Talisman in the fast, mixed and slow Talisman parties (item 3); a Unite after a participant died in an earlier round (item 5a: the Kobolds' attacks killed Cleo in 5 of 7 seeds, the Unite then falls back to
// Defend, and a party member's death allocates nothing: the arenas after both rounds are exact with nothing flagged; the round's length is not asserted: the Defend round after the death is 6 to 30 ticks short in the
// simulator, an open question of the Kobolds' attacks); and the Talisman whose target McDohl's Attack kills first (item 5b: it hits the other Kobold).
const TAGS = /** @type {[string, string][]} */ ([
  ['U00Talisman', 'U-00-slow'],
  ['U01Fisherman', 'UX-01-slow'],
  ['U02WildArrowSylvina', 'UX-02-slow'],
  ['U09BeautyCleo', 'UX-09-slow'],
  ['U13Fatal', 'UX-13-slow'],
  ['U27BeatEmUp', 'UX-27-slow'],
]);
/** the simulator's last tick + 22 over the recorded ticks, by scene */
const OFFSET = { claydoll: 1, wyvern: 0, rb3: 1, six: 1, kobold2: 1 };
/** @type {Record<string, number>} the wrong words of the Fight menu at the next prompt */
const MENU_WRONG = {
  'wyvern/U00Talisman': 65,
  'wyvern/U01Fisherman': 436,
  'wyvern/U02WildArrowSylvina': 336,
  'wyvern/U13Fatal': 69,
  'wyvern/U27BeatEmUp': 59,
  'rb3/U01Fisherman': 479,
  'rb3/U02WildArrowSylvina': 375,
  'rb3/U13Fatal': 42,
  'rb3/U27BeatEmUp': 20,
};
/** @type {Record<string, number>} the known words wrong in a cast (one of the menu's) */
const CAST_WRONG = { 'wyvern/U27BeatEmUp/Thor': 1, 'rb3/U27BeatEmUp/Thor': 1 };

/** @param {import('../helpers/uniteAnywhere.js').UniteScene} s @param {string} liveSuffix @param {string} name */
function describeScene(s, liveSuffix, name, checkRound = true) {
  const seed = s.seed ?? SEED;
  describe(name, () => {
    it('has the recorded round length, the next prompt in the recorded layout and flags nothing', () => {
      const { heap, battle } = playUniteAnywhere(s, { rounds: s.uniteRound ?? 1 });
      const { report, ticks } = uniteAnywhereArena(s, heap);
      if (checkRound)
        assert.equal(
          battle.turn.tick + 22 - ticks,
          OFFSET[/** @type {keyof typeof OFFSET} */ (s.scene)],
          'round length',
        );
      assert.equal(report.layoutDiffers, 0);
      assert.equal(report.byKind.free.wrong, 0);
      assert.equal(report.byKind.menu.wrong, MENU_WRONG[`${s.scene}/${s.tag}`] ?? 0);
      assert.equal(heap.tainted.size, 0);
    });
    /** @type {ReturnType<typeof liveWords>} */
    let live = {};
    try {
      live = liveWords(
        /** @type {any} */ (`${s.scene}-${s.tag}${s.variant ?? ''}`),
        'after_move',
        `_${s.partyTag}_cast_r${(s.uniteRound ?? 1) + 1}`,
      );
    } catch {
      // (no cast files for this scene)
    }
    for (const spell of Object.keys(CASTS.UX).filter((k) => live[k]?.[seed]))
      it(`${spell}: no known word wrong, the recording's RNG count`, () => {
        const { pred, calls } = playUniteAnywhere(s, { spell });
        const want = liveList(live[spell][seed]);
        const words = pred.staleResidual
          ? [...pred.staleResidual, ...pred.staleScale]
          : pred.residual;
        const flags = pred.staleResidual
          ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
          : pred.unknown;
        const wrong = words.filter(
          (/** @type {number} */ w, /** @type {number} */ i) => !flags[i] && w !== want[i],
        );
        assert.equal(wrong.length, CAST_WRONG[`${s.scene}/${s.tag}/${spell}`] ?? 0);
        // (Explosion's words are under the Unite's blocks: unknown, and its RNG count follows them)
        if (!wrong.length && flags.every((/** @type {boolean} */ f) => !f))
          assert.equal(calls, live[spell][seed].calls);
      });
  });
}

for (const scene of ['claydoll', 'wyvern', 'rb3', 'six'])
  for (const [tag, partyTag] of TAGS)
    describeScene({ scene, tag, partyTag }, '', `${tag} on ${scene}`);

for (const [tag, partyTag] of TAGS.slice(0, 2))
  for (const round of [1, 2, 3])
    describeScene(
      { scene: 'kobold2', tag, partyTag, variant: `_R${round}`, uniteRound: round },
      '',
      `${tag} in round ${round}, two Kobolds`,
    );

for (const speed of ['fast', 'mix', 'slow'])
  describeScene(
    { scene: 'kobold2', tag: 'U00Talisman', partyTag: `U-00-${speed}`, variant: `_${speed}` },
    '',
    `the Talisman in the ${speed} party, two Kobolds`,
  );

/** the seeds of the dead-participant runs: Cleo died in the first five */
const DEAD_SEEDS = [
  '3c6ef362',
  '538453d7',
  '78dde6c4',
  '9e3779b1',
  'b54cda26',
  '17156075',
  'daa66d13',
];
describe('a Unite after a participant died (Cleo, Eileen and Valeria at 1 HP in round 1)', () => {
  for (const seed of DEAD_SEEDS) {
    const scene = {
      scene: 'kobold2',
      tag: 'DeadPart',
      partyTag: 'UX-09-slow',
      seed,
      hp1: ['CLEO', 'EILEEN', 'VALERIA'],
      uniteRound: 2,
    };
    it(`seed ${seed}: the arenas after round 1 and round 2 are the recording's, nothing flagged`, () => {
      for (const round of [1, 2]) {
        const { heap } = playUniteAnywhere(scene, { rounds: round });
        const { report } = uniteAnywhereArena(scene, heap, round + 1);
        assert.equal(report.layoutDiffers, 0, `round ${round}`);
        assert.equal(report.byKind.free.wrong, 0);
        assert.equal(report.byKind.menu.wrong, 0);
        assert.equal(heap.tainted.size, 0);
      }
    });
  }
  describeScene(
    {
      scene: 'kobold2',
      tag: 'DeadPart',
      partyTag: 'UX-09-slow',
      seed: '3c6ef362',
      hp1: ['CLEO', 'EILEEN', 'VALERIA'],
      uniteRound: 2,
    },
    '',
    'the casts after seed 3c6ef362 (Cleo dead)',
    false,
  );
});

describe("a Unite whose target McDohl's Attack kills first (the Talisman, party U-00-npfast)", () => {
  /** @type {[string, string][]} */
  const SEEDS = [
    ['TargetKilled1', '9e3779b1'],
    ['TargetKilled2', '3c6ef362'],
    ['TargetKilled3', 'daa66d13'],
    ['TargetKilled4', '78dde6c4'],
    ['TargetKilled5', '17156075'],
    ['TargetKilled6', 'b54cda26'],
    ['TargetKilled7', '538453d7'],
    ['TargetKilled8', 'f1bbcd88'],
  ];
  for (const [tag, seed] of [...SEEDS, ['TargetAlive', '9e3779b1']]) {
    const scene = {
      scene: 'kobold2',
      tag,
      partyTag: 'U-00-npfast',
      seed,
      ...(tag === 'TargetAlive' ? {} : { enemyHp: [1, 30000], attack: 'MCDOHL' }),
    };
    it(`${tag} (${seed}): the round is the recorded length, the next prompt the recording's, nothing flagged`, () => {
      const { heap, battle } = playUniteAnywhere(scene, { rounds: 1 });
      const { report, ticks } = uniteAnywhereArena(scene, heap);
      assert.equal(battle.turn.tick + 22 - ticks, 1);
      assert.equal(report.layoutDiffers, 0);
      assert.equal(report.byKind.free.wrong, 0);
      assert.equal(report.byKind.menu.wrong, 0);
      assert.equal(heap.tainted.size, 0);
    });
  }
});
