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

/**
 * The Unites on the scenes: [tag of the plain run, whether the recording has the round-2 Defend variant ("x"), the recorded length of round 1 (round complete, frames), the length of the simulator's round
 * against it (0: exact)].
 * @type {[string, boolean, number, number][]}
 */
export const UNITE_SCENES = [
  ['U01Fisherman', true, 382, 0],
  ['U02WildArrowSylvina', true, 398, 0],
  ['U04Pirate', false, 401, 0],
  ['U05Blacksmith', false, 509, 0],
  ['U06Bumpy', false, 480, 0],
  ['U07PrettyBoy', false, 500, 0],
  ['U08PrettyGirl', true, 554, 0],
  ['U09BeautyCleo', true, 560, 0],
  // (ASK 125: the Beauty Unites in a fast and a mixed party)
  ['U09BeautyCleo_fast', true, 527, 0],
  ['U09BeautyCleo_mix', true, 509, 0],
  ['U25BeautySonya_fast', true, 571, 0],
  ['U25BeautySonya_mix', true, 565, 0],
  // (ASK 125 item 3: the other Unites with fast and mixed parties, every enemy rigged to 30000 HP)
  ['U01Fisherman_fast', false, 284, 0],
  ['U01Fisherman_mix', false, 282, 0],
  ['U02WildArrowSylvina_fast', false, 371, 0],
  ['U02WildArrowSylvina_mix', false, 367, 0],
  ['U13Fatal_fast', false, 464, 0],
  ['U13Fatal_mix', false, 470, 0],
  ['U27BeatEmUp_fast', false, 616, 0],
  ['U27BeatEmUp_mix', false, 613, 0],
  ['U10Flash', true, 523, 0],
  ['U11Kobold', false, 398, 0],
  ['U12DragonKnight', false, 396, 0],
  ['U12DragonKnightMiliaFirst', false, 390, 0],
  ['U13Fatal', false, 551, 0],
  ['U14Trickster', false, 498, 0],
  ['U15Warrior', false, 467, 0],
  ['U16Couple', false, 430, 0],
  ['U17Bandit', false, 434, 0],
  ['U18Carpenter', false, 396, 0],
  ['U19WildArrowRubi', true, 398, 0],
  ['U20WildArrowStallion', true, 398, 0],
  ['U21BlacksmithMose21', false, 507, 0],
  ['U22BlacksmithMaas22', false, 509, 0],
  ['U23BlacksmithMoose23', false, 509, 0],
  ['U24BlacksmithMeese24', false, 509, 0],
  ['U25BeautySonya', true, 693, 0],
  ['U26KoboldPlus1', false, 445, 0],
  ['U27BeatEmUp', true, 717, 0],
  ['U28Ninja', false, 548, 0],
  ['U29MartialArts', false, 706, 0],
  ['U30LepantFamily', false, 537, 0],
  ['U31MasterPupil', false, 431, 0],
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

/** Whether a tag is the "x" variant (round 2 all Defend, the casts in round 3): a trailing x, but not the mixed party's "_mix" @param {string} tag */
export const isDefendVariant = (tag) => tag.endsWith('x') && !tag.endsWith('_mix');

/** @param {string} tag @param {string} seed @param {{ spell?: string, rounds?: number }} [options] `rounds`: how many rounds to play (default: the cast round) */
export function playUniteScene(tag, seed, { spell, rounds } = {}) {
  const x = isDefendVariant(tag);
  const plain = x ? tag.slice(0, -1) : tag;
  const idx = tag.slice(1, 3);
  const partyTag = sceneParty(tag);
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
    { party: partyTag, index: (sidecar.drawIdx + 1) % 2, menuFrames: 19, route: 'Free Will' },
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
  // (ASK 125's fast and mixed runs rigged every enemy to 30000, maximum included: no Kobold dies in them)
  if ([2, 9, 14, 19, 20, 25, 29, 31].includes(Number(idx)) || /_(fast|mix)x?$/.test(tag))
    battle.enemies.combatants.forEach((e) => {
      // (a copy: the Enemy's stats are the monster table's, shared by every battle of the process)
      e.stats = { ...e.stats, HP: 30000 };
      e.HP = 30000;
    });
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

/** The party of a scene's tag */
export const sceneParty = (/** @type {string} */ tag) =>
  tag.includes('MiliaFirst')
    ? `UX-${tag.slice(1, 3)}b-slow`
    : `UX-${tag.slice(1, 3)}-${/_(fast|mix)x?$/.exec(tag)?.[1] ?? 'slow'}`;

/** The arena the heap has after the Unite round (plain tag) or after the Defend round that follows it (x tag), against the recorded prompt's @param {string} tag @param {string} seed */
export function uniteSceneArena(tag, seed) {
  const x = isDefendVariant(tag);
  const { heap } = playUniteScene(tag, seed, { rounds: x ? 2 : 1 });
  const stem = `oracle_unite_kobold2/kobold2-${tag}_${sceneParty(tag)}_${seed}_r${x ? 3 : 2}_prompt`;
  return diffArena(heap, {
    arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
    sidecar: JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8')),
  });
}
