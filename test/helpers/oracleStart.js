import fs from 'node:fs';
import RNG from '../../lib/rng.js';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import Rounds from '../fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };

const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);

/** @param {(typeof import('./oracleManifest.js').ORACLES)[number]} oracle @param {string} seed */
export function startOracle(oracle, seed) {
  const dir = new URL(`../fixtures/heap/${oracle.dir}/`, import.meta.url);
  const load = (/** @type {number} */ r) => {
    const stem = `${oracle.name}_${oracle.fast ? 'L-fire' : 'L-fire-slow'}_${seed}_r${r}_prompt`;
    return {
      sidecar: JSON.parse(fs.readFileSync(new URL(`${stem}.json`, dir), 'utf8')),
      arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, dir))),
    };
  };
  const first = load(1);
  const heap = new VfxHeap(
    {
      arena: first.arena,
      rover: Number(first.sidecar.rover),
      menuState: Number(first.sidecar.menuState),
      battleBlocks: [Number(first.sidecar.battleBlocks[0]), Number(first.sidecar.battleBlocks[1])],
    },
    // (the draw index at the first prompt: the recorded F1 index of round 1; the later rounds' follow from the battle's ticks, ASK 35)
    { party: oracle.fast ? 'L-fire' : 'L-fire-slow', index: oracle.index, menuFrames: 19 },
  );
  const characters = structuredClone(run.characters);
  if (!oracle.fast) {
    characters[0].stats.SPD = 1;
    characters[3].stats.SPD = 1;
  }
  const rng = new RNG(0);
  const round = { n: 1 };
  /** @type {{ rounds: Record<string, { damageFrame: number | null }[]> } | undefined} */
  const hits = oracle.timed
    ? JSON.parse(fs.readFileSync(new URL('hits.json', dir), 'utf8'))
    : undefined;
  const battle = new Battle({
    // (a timed move's hit tick is the recorded input: the frame of its damage rolls, two ahead of the tick)
    timingEvents: hits
      ? () => {
          const { damageFrame: frame, lag = 0 } = /** @type {any} */ (
            hits.rounds[seed][round.n - 1]
          );
          // (a lag frame before the hit is a frame the battle's ticks do not have)
          return frame === null ? undefined : { hit: frame - 2 - lag };
        }
      : undefined,
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(oracle.enemies.map((key) => new Enemy(/** @type {any} */ (key)))),
    rng,
    freeWillGate: 10,
    heap,
  });
  return { heap, battle, rng, load, round };
}
