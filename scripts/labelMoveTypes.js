// Labels the extractor's move types by what the simulator's AI chose in the same recorded round (the AI models are exact: a Dagon's Special the extractor names AttackHit is
// found as the round where the simulator picked the Special). For every package in <oracle_gen> it replays the Defend rounds of the recording's seeds (the oracle harness of
// test/heap/oracleGenerality.test.js), records the move the heap is given per round, matches it with the extractor's move type of that round (ask47_<name>.json) and writes
// scripts/data/moveLabels.json: { package: { 'party/seed/round': 'Attack' | 'AttackHit' | 'Special' | ... } }; generateMoveEvents.js renames the variants with it (a type the
// extractor names 'AttackHit' can be a Special with the same footprint, or one type can hold both).
// usage: node scripts/labelMoveTypes.js <name>[,<name>...] [<Suikoden-Bizhawk-HUD>/enemy_profiles/vfx_effects]
import fs from 'node:fs';
import RNG from '../lib/rng.js';
import VfxHeap from '../lib/Game/Heap/VfxHeap.js';
import Enemy from '../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../lib/Game/Battle/Party.js';
import Battle, { BATTLE_STATUS } from '../lib/Game/Battle/Battle.js';
import { defend } from '../test/helpers/heapScenarios.js';
import Rounds from '../test/fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };
import { HUD } from './hud.js';
import NeclordScript from '../lib/Game/Battle/Scripts/Neclord.js';
import { ORACLES } from '../test/helpers/oracleManifest.js';

const names = (process.argv[2] ?? '').split(',').filter(Boolean);
const DIR = process.argv[3] ?? `${HUD}/enemy_profiles/vfx_effects`;
const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);
const OUT = new URL('./data/moveLabels.json', import.meta.url);
/** @type {Record<string, Record<string, string>>} */
const labels = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};

for (const name of names) {
  const data = JSON.parse(fs.readFileSync(`${DIR}/ask47_${name}.json`, 'utf8'));
  /** @type {Record<string, string>} */
  const perRound = {};
  /** The rounds in which the monster's first Special of its run was chosen */
  const firstSpecials = new Set();
  for (const party of ['slow', 'fast']) {
    const tag = party === 'fast' ? 'L-fire' : 'L-fire-slow';
    const seeds = [
      ...new Set(
        data.rounds
          .filter((/** @type {any} */ r) => r.party === party)
          .map((/** @type {any} */ r) => String(r.file).slice(-8)),
      ),
    ];
    for (const seed of /** @type {string[]} */ (seeds)) {
      const stem = `${DIR}/oracle_gen/${name}_${tag}_${seed}_r1_prompt`;
      if (!fs.existsSync(`${stem}.bin`)) continue;
      const sidecar = JSON.parse(fs.readFileSync(`${stem}.json`, 'utf8'));
      const rounds = fs.readFileSync(`${DIR}/oracle_gen/${name}_${tag}_${seed}_rounds.txt`, 'utf8');
      const index = Number(/F1 idx (\d)/.exec(rounds)?.[1] ?? 0);
      const heap = new VfxHeap(
        {
          arena: new Uint8Array(fs.readFileSync(`${stem}.bin`)),
          rover: Number(sidecar.rover),
          menuState: Number(sidecar.menuState),
          battleBlocks: [Number(sidecar.battleBlocks[0]), Number(sidecar.battleBlocks[1])],
        },
        {
          party: tag,
          index,
          menuFrames: 19,
          menuDelay: ORACLES.find((o) => o.name === name)?.menuDelay,
        },
      );
      /** @type {string[]} */
      let chosen = [];
      let specials = 0;
      let current = 0;
      const original = heap.enemyMove.bind(heap);
      heap.enemyMove = (key, move, options) => {
        chosen.push(move === 'Attack' ? (options?.landed ? 'AttackHit' : 'Attack') : move);
        if (move === 'Special' && key === data.enemy_keys[0] && specials++ === 0)
          firstSpecials.add(`${party}/${seed}/${current}`);
        return original(key, move, options);
      };
      const characters = structuredClone(run.characters);
      if (party === 'slow') {
        characters[0].stats.SPD = 1;
        characters[3].stats.SPD = 1;
      }
      const rng = new RNG(0);
      const battle = new Battle({
        party: PlayerParty.fromCharacterJSON(characters),
        enemies: new EnemyParty(
          data.enemy_keys.map((/** @type {string} */ key) => new Enemy(/** @type {any} */ (key))),
        ),
        rng,
        freeWillGate: 10,
        // (the castle fight's battle script, as the oracle registry says)
        script:
          ORACLES.find((o) => o.name === name)?.script === 'neclord'
            ? new NeclordScript()
            : undefined,
        heap,
      });
      for (let r = 1; r <= 6; r++) {
        for (const c of battle.party.combatants.slice(0, 6)) if (c.HP > 0) c.HP = c.stats.HP - 1;
        rng.raw = (parseInt(seed, 16) + r) >>> 0;
        chosen = [];
        current = r;
        if (battle.status !== BATTLE_STATUS.IN_PROGRESS) break;
        battle.playTurn(Array(6).fill(defend));
        const real = data.rounds.find(
          (/** @type {any} */ x) =>
            x.party === party && String(x.file).endsWith(seed) && x.round === r,
        );
        if (!real || chosen.length !== 1) continue;
        perRound[`${party}/${seed}/${r}`] = chosen[0];
      }
    }
  }
  // (a Special type that only ever comes as the first Special of a run, while another type of the same name comes later: the first one's tables are `SpecialStart`, Ain Gide's has six more 8-byte allocations)
  /** @type {Map<number, { first: number, later: number }>} */
  const byType = new Map();
  for (const x of data.rounds) {
    const key = `${x.party}/${String(x.file).slice(-8)}/${x.round}`;
    if (perRound[key] !== 'Special') continue;
    const t = byType.get(x.move_type) ?? { first: 0, later: 0 };
    t[firstSpecials.has(key) ? 'first' : 'later']++;
    byType.set(x.move_type, t);
  }
  const startTypes = [...byType].filter(([, t]) => t.first > 0 && t.later === 0).map(([id]) => id);
  if (startTypes.length > 0 && [...byType.values()].some((t) => t.later > 0))
    for (const x of data.rounds) {
      const key = `${x.party}/${String(x.file).slice(-8)}/${x.round}`;
      if (perRound[key] === 'Special' && startTypes.includes(x.move_type))
        perRound[key] = 'SpecialStart';
    }
  labels[name] = perRound;
  const counts = new Map();
  for (const label of Object.values(perRound)) counts.set(label, (counts.get(label) ?? 0) + 1);
  console.log(name, [...counts].map(([k, v]) => `${k} ${v}`).join(', '));
}
fs.mkdirSync(new URL('./data/', import.meta.url), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(labels, null, 1) + '\n');
