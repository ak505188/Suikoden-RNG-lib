import fs from 'node:fs';
import RNG from '../../lib/rng.js';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { STATUS } from '../../lib/Game/Constants.js';
import NeclordScript from '../../lib/Game/Battle/Scripts/Neclord.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { CASTS, defend } from './heapScenarios.js';
import Rounds from '../fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };
import NSlow from '../fixtures/heap/tables/parties/N-slow.json' with { type: 'json' };
import NFast from '../fixtures/heap/tables/parties/N-fast.json' with { type: 'json' };

const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);

// The oracle's recorded party, by `oracle.party` ('L' when absent, the two generality-batch characters derived from the Crystal Core fixture with slots 0/3 slowed for the 'slow'
// tag; 'N' is ASK 52's party, recorded with its own slow/fast character files, so no SPD hack is needed). Every oracle so far uses 'L' or 'N'; a third party adds a case here.
/** @type {Record<string, { slow: string, fast: string }>} */
export const PARTY_TAGS = {
  L: { slow: 'L-fire-slow', fast: 'L-fire' },
  N: { slow: 'N-slow', fast: 'N-fast' },
};

/** @param {(typeof import('./oracleManifest.js').ORACLES)[number]} oracle @param {string} seed */
export function startOracle(oracle, seed) {
  const tag = PARTY_TAGS[oracle.party ?? 'L'][oracle.fast ? 'fast' : 'slow'];
  const dir = new URL(`../fixtures/heap/${oracle.dir}/`, import.meta.url);
  const load = (/** @type {number} */ r) => {
    const stem = `${oracle.name}_${tag}_${seed}_r${r}_prompt`;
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
    {
      ...// (the draw index at the first prompt: the recorded F1 index of round 1; the later rounds' follow from the battle's ticks, ASK 35)
      { party: tag, index: oracle.index, menuFrames: 19, menuDelay: oracle.menuDelay },
      route: 'Free Will',
    },
  );
  let characters;
  if (oracle.party === 'N') {
    // (N-slow / N-fast list their characters as Kasumi, Camille, Pahn, Cleo, Gremio, Kamandol; the Fight menu's rows for this formation
    // are Cleo, Pahn, Gremio, Kasumi, Camille, Kamandol (read back from the ASK 52 recording's window 0: a battle-slot order, not the file's).
    // Both already carry the slowed slots' SPD 1 in battle-slot order (0 and 3 = Cleo, Kasumi).
    const order = [3, 2, 4, 0, 1, 5];
    characters = order.map((i) => structuredClone(oracle.fast ? NFast : NSlow)[i]);
  } else {
    characters = structuredClone(run.characters);
    if (!oracle.fast) {
      characters[0].stats.SPD = 1;
      characters[3].stats.SPD = 1;
    }
  }
  const rng = new RNG(0);
  const round = { n: 1 };
  /** @type {{ rounds: Record<string, { damageFrame: number | null }[]> } | undefined} */
  const hits = oracle.timed
    ? JSON.parse(fs.readFileSync(new URL('hits.json', dir), 'utf8'))
    : undefined;
  // (the frames the recorded damage rolls are ahead of the hit tick: 2, or 1 for the Banshee and Wyvern, whose hit is the HP change one after the rolls)
  const rollLead = oracle.rollLead ?? 2;
  const battle = new Battle({
    // (a timed move's hit tick is the recorded input: the frame of its damage rolls, rollLead ahead of the tick)
    timingEvents: hits
      ? () => {
          const { damageFrame: frame, lag = 0 } = /** @type {any} */ (
            hits.rounds[seed][round.n - 1]
          );
          // (a lag frame before the hit is a frame the battle's ticks do not have)
          return frame === null ? undefined : { hit: frame - rollLead - lag };
        }
      : undefined,
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(
      oracle.enemies.map((key, i) => {
        const enemy = new Enemy(/** @type {any} */ (key));
        // (the recorded group's slot where it is not the first: Areas.js lists [null, DEMON_HOUND] for the Demon Hound's)
        const at = oracle.positions?.[i];
        if (at !== undefined) enemy.position = at;
        return enemy;
      }),
    ),
    rng,
    freeWillGate: 10,
    escapable: oracle.escapable ?? true,
    // (the castle fight's battle script: Viktor's first turn is the scripted special that strips Neclord)
    script: oracle.script === 'neclord' ? new NeclordScript() : undefined,
    heap,
  });
  return { heap, battle, rng, load, round };
}

const setRune = (/** @type {Battle} */ battle, /** @type {number} */ i, /** @type {number} */ id) =>
  battle.party.combatants[i].setRune(
    /** @type {any} */ (Object.values(RUNES).find((x) => x.id === id)),
  );

/**
 * The battle after the Defend rounds before a cast, kept per (oracle, seed, rounds): the rounds do not depend on the spell, so the five spells of a seed share them (a clone of the kept battle
 * plays the cast round). `ORACLE_NO_CACHE=1` replays every cast from the first prompt, and `ORACLE_VERIFY_CACHE=1` does both and asserts the same result.
 * @type {Map<string, { battle: Battle, round: { n: number } }>}
 */
const PREFIXES = new Map();
/** The oracle the kept battles belong to @type {string | undefined} */
let prefixOwner;

/** @param {Battle} battle @param {{ n: number }} round @param {RNG} rng @param {string} seed @param {number} from @param {number} to @param {string} spell the spell the cast round is for (its casters' state) */
function playRounds(battle, round, rng, seed, from, to, spell, before) {
  for (let r = from; r <= to; r++) {
    round.n = r;
    const casters = new Set([
      3,
      ...Object.keys(CASTS[spell].acts).map(Number),
      ...Object.keys(CASTS[spell].runes).map(Number),
    ]);
    battle.party.combatants.slice(0, 6).forEach((c, i) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
      // (the recording's casters are never silenced: the monsters' status rolls of the earlier rounds may land on them, the harness casts anyway;
      // the other members keep their status, so no second icon is made for them)
      if (r === before + 1 && casters.has(i)) {
        // (the recording keeps the icon the member's Silence built and makes no second one: the cleared status must not build another)
        if (c.status[STATUS.SILENCE] && battle.heap)
          /** @type {import('../../lib/Game/Heap/VfxHeap.js').default} */ (
            battle.heap
          ).suppressedIcons.add(i);
        c.status[STATUS.SILENCE] = false;
      }
    });
    const actions = Array(6).fill(defend);
    if (r === before + 1) {
      if (spell !== 'Thor') setRune(battle, 3, 2);
      for (const [i, id] of Object.entries(CASTS[spell].runes))
        setRune(battle, Number(i), /** @type {number} */ (id));
      for (const [i, a] of Object.entries(CASTS[spell].acts)) actions[Number(i)] = a;
    }
    rng.raw = (parseInt(seed, 16) + r) >>> 0;
    battle.playTurn(actions);
  }
}

/** @param {(typeof import('./oracleManifest.js').ORACLES)[number]} oracle @param {string} seed @param {number} before @param {string} spell */
export function castOracle(oracle, seed, before, spell) {
  if (process.env.ORACLE_NO_CACHE) return castFresh(oracle, seed, before, spell, false);
  const cached = castFresh(oracle, seed, before, spell, true);
  if (process.env.ORACLE_VERIFY_CACHE) {
    const fresh = castFresh(oracle, seed, before, spell, false);
    const same = (/** @type {typeof cached} */ x) => JSON.stringify([x.calls, x.uncertain, x.pred]);
    if (same(cached) !== same(fresh))
      throw new Error(`the prefix cache changed ${oracle.name} ${seed} ${before} ${spell}`);
  }
  return cached;
}

/** @param {(typeof import('./oracleManifest.js').ORACLES)[number]} oracle @param {string} seed @param {number} before @param {string} spell @param {boolean} cache */
function castFresh(oracle, seed, before, spell, cache) {
  let { heap, battle, rng, round } = startOracle(oracle, seed);
  const key = `${oracle.name}|${oracle.party ?? 'L'}|${oracle.fast ? 'fast' : 'slow'}|${seed}|${before}`;
  let from = 1;
  if (cache) {
    // (the tests go oracle by oracle: the earlier oracles' battles are not needed again, and all of them kept were over the default 4 GB heap)
    if (prefixOwner !== oracle.name) {
      PREFIXES.clear();
      prefixOwner = oracle.name;
    }
    let kept = PREFIXES.get(key);
    if (!kept) {
      // (the rounds before the cast do not depend on the spell: the first spell's casters, the same for the five, are not touched before it)
      playRounds(battle, round, rng, seed, 1, before, spell, before);
      kept = { battle: battle.clone(), round };
      PREFIXES.set(key, kept);
    } else {
      battle = kept.battle.clone();
      round = kept.round;
      heap = /** @type {VfxHeap} */ (battle.heap);
      rng = battle.rng;
    }
    from = before + 1;
  }
  const out = { calls: -1, pred: /** @type {any} */ (null), uncertain: -1, heap };
  let on = false;
  for (const method of /** @type {const} */ (['castSpell', 'castFlamingArrow'])) {
    const original = /** @type {(...a: any[]) => any} */ (heap[method]).bind(heap);
    /** @type {any} */ (heap)[method] = (/** @type {any[]} */ ...args) => {
      const r = /** @type {RNG} */ (args[args.length - 1]);
      const begin = r.count;
      const result = original(...args);
      if (on) out.calls = r.count - begin;
      return result;
    };
  }
  for (const method of /** @type {const} */ (['predictParticles', 'predictSoulEater'])) {
    const original = /** @type {(...a: any[]) => any} */ (heap[method]).bind(heap);
    /** @type {any} */ (heap)[method] = (/** @type {any[]} */ ...args) => {
      const result = original(...args);
      if (on) out.pred = result;
      return result;
    };
  }
  playRounds(battle, round, rng, seed, from, before, spell, before);
  on = true;
  playRounds(battle, round, rng, seed, before + 1, before + 1, spell, before);
  out.uncertain = heap.uncertainCasts;
  return out;
}
