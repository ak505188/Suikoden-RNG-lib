import fs from 'node:fs';
import RNG from '../../lib/rng.js';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS, UNITE_KEYS } from '../../lib/Game/Keys.js';
import { UNITES } from '../../lib/Game/Unites.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { STATUS } from '../../lib/Game/Constants.js';
import { diffArena } from '../../lib/Game/Heap/ArenaDiff.js';
import { defend, rune } from './heapScenarios.js';

// ASK 121: a Unite in round 1 on two Kobolds (bow) in the party UX-<idx>-slow (McDohl, Luc and the Unite's participants; no participant casts), then the five casts in round 2, or, for a tag ending in
// x, round 2 all Defend and the casts in round 3. The first prompt, the recorded arenas and the live words are the fixtures of oracle_unite_kobold2.
const FIXTURES = new URL('../fixtures/heap/', import.meta.url);

/** The Unites on the scenes: [tag of the plain run, whether the recording has the round-2 Defend variant ("x")] */
export const UNITE_SCENES = [
  ['U01Fisherman', true],
  ['U02WildArrowSylvina', true],
  ['U04Pirate', false],
  ['U05Blacksmith', false],
  ['U07PrettyBoy', false],
  ['U08PrettyGirl', true],
  ['U10Flash', true],
  ['U11Kobold', false],
  ['U19WildArrowRubi', true],
  ['U20WildArrowStallion', true],
  ['U28Ninja', false],
  ['U31MasterPupil', false],
];

/** who casts what: [member key, rune id, level slot] */
export const SCENE_CASTS = /** @type {Record<string, [string, number, number][]>} */ ({
  FlamingArrow: [['LUC', 2, 0]],
  Explosion: [['MCDOHL', 27, 2]],
  Thor: [
    ['MCDOHL', 5, 3],
    ['LUC', 3, 3],
  ],
  BlackShadow: [['MCDOHL', 1, 1]],
  Hell: [['MCDOHL', 1, 2]],
});

/** @param {string} tag @param {string} seed @param {{ spell?: string, rounds?: number }} [options] `rounds`: how many rounds to play (default: the cast round) */
export function playUniteScene(tag, seed, { spell, rounds } = {}) {
  const x = tag.endsWith('x');
  const plain = x ? tag.slice(0, -1) : tag;
  const idx = tag.slice(1, 3);
  const partyTag = `UX-${idx}-slow`;
  const uniteKey = Object.values(UNITE_KEYS)[Number(idx)];
  const def = UNITES[uniteKey];
  const lastRound = x ? 3 : 2;
  const stem = `oracle_unite_kobold2/kobold2-${plain}_${partyTag}_${seed}_r1_prompt`;
  const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8'));
  const heap = new VfxHeap(
    {
      arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
      rover: Number(sidecar.rover),
      menuState: Number(sidecar.menuState),
      battleBlocks: [Number(sidecar.battleBlocks[0]), Number(sidecar.battleBlocks[1])],
    },
    { party: partyTag, index: sidecar.drawIdx, menuFrames: 19, route: 'Free Will' },
  );
  const json = JSON.parse(
    fs.readFileSync(new URL(`tables/parties/${partyTag}.json`, FIXTURES), 'utf8'),
  );
  const order = /** @type {string} */ (sidecar.partyOrder)
    .split(' ')
    .map((s) => Number(s.split(':')[1]));
  const characters = order.map((id) =>
    structuredClone(json.find((/** @type {any} */ c) => c.id === id)),
  );
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(
      [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW].map((k) => new Enemy(k)),
    ),
    rng,
    freeWillGate: 10,
    heap,
  });
  // (the area Unites kill the native-HP Kobolds: the recording raised their HP)
  if ([2, 9, 19, 20, 25, 31].includes(Number(idx)))
    battle.enemies.combatants.forEach((e) => (e.HP = 30000));
  const out = { calls: -1, pred: /** @type {any} */ (null) };
  let on = false;
  if (spell) {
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
  }
  const n = battle.party.combatants.length;
  const memberIdx = (/** @type {string} */ key) =>
    battle.party.combatants.findIndex((c) => c.key === key);
  const participants = def.participants.map(memberIdx);
  for (let k = 1; k <= (rounds ?? lastRound); k++) {
    battle.party.combatants.forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
    });
    const actions = /** @type {any[]} */ (Array(n).fill(defend));
    if (k === 1)
      for (const m of participants) actions[m] = { type: ACTION_TYPES.UNITE, uniteKey, target: 0 };
    if (k === lastRound && spell) {
      for (const [key, id, slot] of SCENE_CASTS[spell]) {
        const i = memberIdx(key);
        battle.party.combatants[i].status[STATUS.SILENCE] = false;
        battle.party.combatants[i].setRune(
          /** @type {any} */ (Object.values(RUNES).find((r) => r.id === id)),
        );
        actions[i] = rune(slot, 0);
      }
      on = true;
    }
    rng.raw = (parseInt(seed, 16) + k) >>> 0;
    battle.playTurn(actions);
  }
  return { heap, battle, ...out };
}

/** The arena the heap has after the Unite round (plain tag) or after the Defend round that follows it (x tag), against the recorded prompt's @param {string} tag @param {string} seed */
export function uniteSceneArena(tag, seed) {
  const x = tag.endsWith('x');
  const { heap } = playUniteScene(tag, seed, { rounds: x ? 2 : 1 });
  const stem = `oracle_unite_kobold2/kobold2-${tag}_UX-${tag.slice(1, 3)}-slow_${seed}_r${x ? 3 : 2}_prompt`;
  return diffArena(heap, {
    arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
    sidecar: JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8')),
  });
}
