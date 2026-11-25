import { describe, it } from 'node:test';
import assert from 'node:assert';
import { diffArena } from '../../lib/Game/Heap/ArenaDiff.js';
import { defend } from '../helpers/heapScenarios.js';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { ORACLES } from '../helpers/oracleManifest.js';
import { startOracle, castOracle, PARTY_TAGS } from '../helpers/oracleStart.js';

const start = startOracle;

// (ORACLE_NAME=<name> runs one package's oracles: scripts/importPackage.sh, which fails when none ran)
const only = process.env.ORACLE_NAME;
if (only !== undefined && !ORACLES.some((o) => o.name === only))
  throw new Error(`ORACLE_NAME=${only} matches no registered oracle`);
for (const oracle of ORACLES.filter((o) => only === undefined || o.name === only)) {
  for (const seed of oracle.seeds ?? ['9e3779b1', '3c6ef362', 'daa66d13']) {
    describe(`${oracle.label}, seed ${seed}`, () => {
      it('the recorded layout and HP, no wrong word in free memory or the menu', () => {
        const { heap, battle, rng, load, round } = start(oracle, seed);
        for (let r = 1; r <= (oracle.rounds ?? 3); r++) {
          round.n = r;
          for (const c of battle.party.combatants.slice(0, 6)) if (c.HP > 0) c.HP = c.stats.HP - 1;
          rng.raw = (parseInt(seed, 16) + r) >>> 0;
          battle.playTurn(Array(6).fill(defend));
          const report = diffArena(heap, load(r + 1));
          assert.strictEqual(report.layoutDiffers, 0, `round ${r} layout`);
          assert.strictEqual(report.byKind.free.wrong, 0, `round ${r} free wrong`);
          assert.ok(report.byKind.menu.wrong <= 0, `round ${r} menu wrong`);
          assert.ok(report.byKind.free.gap <= oracle.gap.free, `round ${r} free gap`);
          assert.ok(report.byKind.menu.gap <= oracle.gap.menu, `round ${r} menu gap`);
        }
      });
    });
  }

  const cast = (
    /** @type {string} */ seed,
    /** @type {number} */ before,
    /** @type {string} */ spell,
  ) => castOracle(oracle, seed, before, spell);

  for (const before of oracle.casts ?? [1, 2, 3]) {
    const live = liveWords(
      /** @type {any} */ (oracle.name),
      'after_move',
      `_${PARTY_TAGS[oracle.party ?? 'L'][oracle.fast ? 'fast' : 'slow']}_cast_r${before + 1}`,
    );
    describe(`${oracle.label}: the spells cast after ${before} Defend round(s)`, () => {
      for (const spell of /** @type {const} */ ([
        'FlamingArrow',
        'Explosion',
        'Thor',
        'BlackShadow',
        'Hell',
      ])) {
        // (`castSeeds`: the seeds whose cast arenas the oracle checks, when its layout is exact for some seeds only)
        for (const seed of Object.keys(live[spell] ?? {}).filter(
          (s) => oracle.castSeeds === undefined || oracle.castSeeds.includes(s),
        )) {
          it(`${spell} seed ${seed}: no known word is wrong`, () => {
            const sim = cast(seed, before, spell);
            const want = liveList(live[spell][seed]);
            const p = sim.pred;
            assert.ok(p, 'a prediction was made');
            const words = p.staleResidual ? [...p.staleResidual, ...p.staleScale] : p.residual;
            const flags = p.staleResidual
              ? [...p.staleResidualUnknown, ...p.staleScaleUnknown]
              : p.unknown;
            let wrong = 0;
            words.forEach((/** @type {number} */ w, /** @type {number} */ i) => {
              if (!flags[i] && w !== want[i]) wrong++;
            });
            assert.strictEqual(wrong, 0, 'known words wrong');
            // (a cast that read a word the model could not give is counted: the search rates such a path uncertain)
            // (the soul eaters' accumulator word, whose low 12 bits every active slot's scale takes, is the model's input too: a cast is uncertain when it is unknown)
            const unknown =
              flags.some(Boolean) || p.accumUnknown === true || p.windupUnknown === true;
            assert.strictEqual(sim.uncertain, unknown ? 1 : 0, 'uncertain casts');
            if (!unknown) assert.strictEqual(sim.calls, live[spell][seed].calls, 'calls');
          });
        }
      }
    });
  }
}
