import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ORACLES } from '../helpers/oracleManifest.js';
import { startOracle } from '../helpers/oracleStart.js';
import { defend, rune } from '../helpers/heapScenarios.js';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { diffArena } from '../../lib/Game/Heap/ArenaDiff.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { STATUS } from '../../lib/Game/Constants.js';

// ASK 130 part 4: McDohl uses the Dragon seal incense in round 2 (round 1 all Defend) on two Kobolds and on the Banshee (the enemies' HP at 30000), the party L-fire-slow. All six members get a Medicine's effect
// with two sparkles on the tick it fires, freed 64 ticks later: the round has the recorded length, the next prompt's arena is the recording's, nothing is flagged and the five casts after it have no known word wrong
// and the recorded RNG counts (the Banshee's Explosion, Black Shadow and Hell read sparkle words that are unknown). The controls have Defend.
const FIXTURES = new URL('../fixtures/heap/oracle_ask130_items/', import.meta.url);
const SCENES = {
  kobold2: {
    seed: '9e3779b1',
    arena: '3c6ef362',
    ticks: { DragonSeal: 350, DefendCtl: 195 },
    offset: 1,
  },
  banshee: {
    seed: '78dde6c4',
    arena: '9e3779b1',
    ticks: { DragonSeal: 506, DefendCtl: 382 },
    offset: 1,
  },
};
const CASTS = {
  FlamingArrow: [[3, 2, 0]],
  Explosion: [[0, 27, 2]],
  Thor: [
    [0, 5, 3],
    [3, 3, 3],
  ],
  BlackShadow: [[0, 1, 1]],
  Hell: [[0, 1, 2]],
};

/** @param {'kobold2' | 'banshee'} scene @param {string} tag @param {string} [spell] */
function play(scene, tag, spell) {
  const sc = SCENES[scene];
  const oracle = { ...ORACLES.find((o) => o.name === scene && !o.fast), timed: false };
  const { heap, battle, rng } = startOracle(/** @type {any} */ (oracle), sc.arena);
  let calls = -1;
  /** @type {any} */
  let pred = null;
  let on = false;
  for (const method of /** @type {const} */ (['castSpell', 'castFlamingArrow'])) {
    const original = /** @type {(...a: any[]) => any} */ (heap[method]).bind(heap);
    /** @type {any} */ (heap)[method] = (/** @type {any[]} */ ...a) => {
      const r = a[a.length - 1];
      const begin = r.count;
      const result = original(...a);
      if (on) calls = r.count - begin;
      return result;
    };
  }
  for (const method of /** @type {const} */ (['predictParticles', 'predictSoulEater'])) {
    const original = /** @type {(...a: any[]) => any} */ (heap[method]).bind(heap);
    /** @type {any} */ (heap)[method] = (/** @type {any[]} */ ...a) => {
      const result = original(...a);
      if (on) pred = result;
      return result;
    };
  }
  let ticks = 0;
  /** @type {ReturnType<typeof diffArena> | undefined} */
  let report;
  for (let k = 1; k <= (spell ? 3 : 2); k++) {
    battle.party.combatants.forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
      if (k === 3) c.status[STATUS.SILENCE] = false;
    });
    if (scene === 'banshee')
      battle.enemies.combatants.forEach((e) => {
        e.stats = { ...e.stats, HP: 30000 };
        e.HP = 30000;
      });
    const actions = /** @type {any[]} */ (Array(6).fill(defend));
    if (k === 2 && tag === 'DragonSeal') {
      battle.party.combatants[0].inventory.add('DRAGON_SEAL_INCENSE', 5);
      actions[0] = { type: ACTION_TYPES.ITEM, itemKey: 'DRAGON_SEAL_INCENSE', target: 0 };
    }
    if (k === 3 && spell) {
      for (const [i, id, slot] of /** @type {number[][]} */ (
        CASTS[/** @type {keyof typeof CASTS} */ (spell)]
      )) {
        battle.party.combatants[i].setRune(
          /** @type {any} */ (Object.values(RUNES).find((r) => r.id === id)),
        );
        actions[i] = rune(slot, 0);
      }
      on = true;
    }
    rng.raw = (parseInt(sc.seed, 16) + k) >>> 0;
    battle.playTurn(actions);
    if (k === 2) {
      ticks = battle.turn.tick + 22;
      const stem = `${scene}-${tag}_L-fire-slow_${sc.seed}_r3_prompt`;
      report = diffArena(heap, {
        arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
        sidecar: JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8')),
      });
    }
  }
  return { heap, calls, pred, ticks, report: /** @type {ReturnType<typeof diffArena>} */ (report) };
}

for (const scene of /** @type {const} */ (['kobold2', 'banshee']))
  for (const tag of ['DragonSeal', 'DefendCtl'])
    describe(`${tag === 'DragonSeal' ? 'the Dragon seal incense' : 'a Defend round'} on ${scene}`, () => {
      it("has the recorded length and leaves the next prompt's arena as recorded, nothing flagged", () => {
        const { heap, ticks, report } = play(scene, tag);
        const sc = SCENES[scene];
        assert.equal(
          ticks - /** @type {number} */ (sc.ticks[/** @type {'DragonSeal'} */ (tag)]),
          sc.offset,
        );
        assert.equal(report.layoutDiffers, 0);
        assert.equal(report.byKind.free.wrong, 0);
        assert.equal(report.byKind.menu.wrong, 0);
        assert.equal(heap.tainted.size, 0);
      });
      const live = liveWords(
        /** @type {any} */ (`${scene}-${tag}`),
        'after_move',
        '_L-fire-slow_cast_r3',
      );
      for (const spell of Object.keys(CASTS))
        it(`${spell}: no known word wrong, the recording's RNG count when nothing is unknown`, () => {
          const { pred, calls } = play(scene, tag, spell);
          const want = liveList(live[spell][SCENES[scene].seed]);
          const words = pred.staleResidual
            ? [...pred.staleResidual, ...pred.staleScale]
            : pred.residual;
          const flags = pred.staleResidual
            ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
            : pred.unknown;
          const wrong = words.filter(
            (/** @type {number} */ w, /** @type {number} */ i) => !flags[i] && w !== want[i],
          );
          assert.equal(wrong.length, 0);
          if (flags.every((/** @type {boolean} */ f) => !f))
            assert.equal(calls, live[spell][SCENES[scene].seed].calls);
        });
    });
