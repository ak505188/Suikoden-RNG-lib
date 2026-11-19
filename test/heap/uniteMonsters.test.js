import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import {
  CASTS,
  SEED,
  playUniteAnywhere,
  uniteAnywhereArena,
  uniteStem,
} from '../helpers/uniteAnywhere.js';

// ASK 125 items 2, 3, 5 and 6: the character Unites on a Clay Doll, a Wyvern, three Rock Busters and six weak monsters (Holly Boys), and the Talisman and the Fisherman in rounds 1, 2 and 3 (all Defend before them),
// the slow parties, the monsters' HP rigged to 30000. The Unite's own events do not depend on the monster or the round: the round has the recorded length (the scene's own offset: 0 on the Wyvern, 1 elsewhere), the next
// prompt's layout and free memory are the recording's, nothing is flagged, and the five casts after it have no known word wrong and the recorded RNG counts. Open: the Fight menu's words after the Wyvern's and the
// Rock Busters' rounds, which the menu model (the monsters' name rows, the Wyvern's Wind objects) does not reproduce: the counts are pinned; the Beat'em Up's Thor after them reads one of those words.
// Also here: the other 25 Unites in the fast and mixed parties (ASK 130 part 2: all exact in layout, free memory and casts; the Martial Arts' menu words are the slow party's 745, the Wild Arrow with Rubi
// is 1 tick too long; the Master Pupil in the mixed party was 9 until ASK 131: its participants' busy times were swapped, so a Kobold's target scan took McDohl); the Talisman in the fast, mixed and slow Talisman parties (item 3); a Unite after a participant died in an earlier round (item 5a: the Kobolds' attacks killed Cleo in 5 of 7 seeds, the Unite then falls back to
// Defend, and a party member's death allocates nothing: the arenas after both rounds are exact with nothing flagged, and round 2 has the recorded length: the survivors' Unite attempt, which the recorder forced and the menu would not offer (`forceUnite`), waits until every
// busy byte is clear and then fails to Defend, so the order rolls come late; ASK 131 traced it, and the 6 to 30 ticks the Defend round was short were the harness turning those Unite commands into Defends); and the Talisman whose target McDohl's Attack kills first (item 5b: it hits the other Kobold).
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
/** The rounds the simulator still gets ticks wrong (none now: the Wild Arrow with Rubi was 1 long until ASK 132, see the Unbalanced roll in PartyActions.js) */
const TICKS_EXTRA = /** @type {Record<string, number>} */ ({});
/** @type {Record<string, number>} the wrong words of the Fight menu at the next prompt */
const MENU_WRONG = {
  'kobold2/U29_Eikei_Pahn': 745,
  'wyvern/U00Talisman': 65,
  'wyvern/U01Fisherman': 436,
  'wyvern/U02WildArrowSylvina': 336,
  'wyvern/U13Fatal': 69,
  'wyvern/U27BeatEmUp': 59,
  'rb3/U01Fisherman': 479,
  'rb3/U01Fisherman_native': 479,
  'rb3/U01Fisherman_kill1': 250,
  'rb3/U02WildArrowSylvina_native': 375,
  'rb3/U02WildArrowSylvina_kill1': 39,
  'rb3/U13Fatal_native': 42,
  'rb3/U13Fatal_kill1': 42,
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
          OFFSET[/** @type {keyof typeof OFFSET} */ (s.scene)] +
            (TICKS_EXTRA[`${s.tag}${s.variant ?? ''}`] ?? 0),
          'round length',
        );
      assert.equal(report.layoutDiffers, 0);
      assert.equal(report.byKind.free.wrong, 0);
      assert.equal(
        report.byKind.menu.wrong,
        MENU_WRONG[`${s.scene}/${s.tag}${s.native ? s.variant : ''}`] ?? 0,
      );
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
        assert.equal(
          wrong.length,
          CAST_WRONG[`${s.scene}/${s.tag}${s.native ? s.variant : ''}/${spell}`] ?? 0,
        );
        // (Explosion's words are under the Unite's blocks: unknown, and its RNG count follows them)
        if (!wrong.length && flags.every((/** @type {boolean} */ f) => !f))
          assert.equal(calls, live[spell][seed].calls);
      });
  });
}

for (const scene of ['claydoll', 'wyvern', 'rb3', 'six'])
  for (const [tag, partyTag] of TAGS)
    describeScene({ scene, tag, partyTag }, '', `${tag} on ${scene}`);

// ASK 130 part 3: the monsters' own HP (three Rock Busters of 600, six Holly Boys of 80), the Unites' hits kill (the six) or, with the first Rock Buster at HP 1, one of three ("kill1")
const NATIVE = /** @type {[string, string, string, string][]} */ ([
  ...['_native', '_kill1'].flatMap((v) =>
    TAGS.filter(([tag]) =>
      ['U00Talisman', 'U01Fisherman', 'U02WildArrowSylvina', 'U13Fatal'].includes(tag),
    ).map(
      ([tag, partyTag]) =>
        /** @type {[string, string, string, string]} */ (['rb3', tag, partyTag, v]),
    ),
  ),
  ['six', 'U00Talisman', 'U-00-slow', '_native'],
  ['six', 'U01Fisherman', 'UX-01-slow', '_native'],
  ['six', 'U13Fatal', 'UX-13-slow', '_native'],
]);
for (const [scene, tag, partyTag, variant] of NATIVE)
  describeScene(
    {
      scene,
      tag,
      partyTag,
      variant,
      native: true,
      ...(variant === '_kill1' ? { enemyHp: [1, 600, 600] } : {}),
    },
    '',
    `${tag} on ${scene} with the monsters' own HP${variant === '_kill1' ? ', the first at 1' : ''}`,
  );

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
      forceUnite: true,
    };
    it(`seed ${seed}: the arenas after round 1 and round 2 are the recording's, round 2 the recorded length, nothing flagged`, () => {
      for (const round of [1, 2]) {
        const { heap, battle } = playUniteAnywhere(scene, { rounds: round });
        const { report, ticks } = uniteAnywhereArena(scene, heap, round + 1);
        // (the recording has round 2's length only: the survivors' Unite waits for every busy byte and fails; ASK 131)
        if (round === 2) assert.equal(battle.turn.tick + 22 - ticks, 1, 'round 2 length');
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
      forceUnite: true,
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
  // (ASK 130: the casts were recorded for three of the eight seeds and the alive control)
  const CASTS_RECORDED = new Set([
    'TargetKilled1',
    'TargetKilled2',
    'TargetKilled3',
    'TargetAlive',
  ]);
  for (const [tag, seed] of [...SEEDS, ['TargetAlive', '9e3779b1']]) {
    const scene = {
      scene: 'kobold2',
      tag,
      partyTag: 'U-00-npfast',
      seed,
      ...(tag === 'TargetAlive' ? {} : { enemyHp: [1, 30000], attack: 'MCDOHL' }),
    };
    if (CASTS_RECORDED.has(tag)) {
      describeScene(scene, '', `${tag} (${seed}), with the casts after it`);
      continue;
    }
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

// the 25 Unites of ASK 130 part 2, in the fast and the mixed party (the scenes are the fixtures' prompt files)
const SPEED_SCENES = fs
  .readdirSync(new URL('../fixtures/heap/oracle_unite_kobold2/', import.meta.url))
  .flatMap((f) => {
    const m = f.match(
      /^kobold2-(U\d{2}_[A-Za-z_]+?)_(fast|mix)_((?:U|UX)-\d+-(?:fast|mix))_9e3779b1_r1_prompt\.json$/,
    );
    return m ? [{ scene: 'kobold2', tag: m[1], variant: `_${m[2]}`, partyTag: m[3] }] : [];
  })
  .sort((a, b) => (a.tag + a.variant).localeCompare(b.tag + b.variant));
for (const scene of SPEED_SCENES)
  describeScene(scene, '', `${scene.tag}${scene.variant} (${scene.partyTag}), two Kobolds`);

// The party's and the enemies' HP after round 1 are the recording's in all 50 runs: the Unite's damage, and the Kobolds' targets and hits, which follow the turn order's rolls, the participants' busy windows (ASK 131,
// where the Master Pupil's two busy times were swapped and McDohl, busy in his Unite, was scanned) and the rolls the participants' Unbalanced status draws when their scripts end (ASK 132: the Wild Arrows and the Flash
// drew none, so the Kobolds' damage rolls were 1 to 3 draws off; the Pretty Boy's damage was 16% under until Alen's Fire Sword had its element).
describe('the party and the enemies after the Unite round, fast and mixed parties (ASK 130 part 2, ASK 131)', () => {
  for (const scene of SPEED_SCENES) {
    const name = `${scene.tag}${scene.variant}`;
    it(`${name}: the HP is the recording's`, () => {
      const { battle } = playUniteAnywhere(scene, { rounds: 1 });
      const sidecar = JSON.parse(
        fs.readFileSync(
          new URL(`../fixtures/heap/${uniteStem(scene, 2)}.json`, import.meta.url),
          'utf8',
        ),
      );
      assert.equal(battle.party.combatants.map((c) => c.HP).join(), sidecar.partyHpAfter);
      assert.equal(battle.enemies.combatants.map((c) => c.HP).join(), sidecar.enemyHpAfter);
    });
  }
});
