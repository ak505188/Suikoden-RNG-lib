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
import { SCENE_CASTS } from './uniteScene.js';

// ASK 125 item 4: the Beauty Unite (Cleo, Eileen, Valeria) in the same round as McDohl's or Luc's action, in UX-09-npfast (McDohl and Luc fast, the participants slow: the other action goes first) and
// UX-09-npslow (the participants fast: the Unite goes first), on two Kobolds with 30000 HP; the next prompt's arena and the five casts after it are the recording's.
const FIXTURES = new URL('../fixtures/heap/', import.meta.url);
export const OTHER_KINDS = [
  'Defend',
  'Attack',
  'Medicine',
  'HealWind',
  'FlamingArrow',
  'Explosion',
];
const BEAUTY = Object.values(UNITE_KEYS)[9];

/** @param {string} party 'npfast' | 'npslow' @param {string} kind @param {string} [file] */
export const otherStem = (party, kind, file = '') =>
  `oracle_unite_kobold2/kobold2-U09BeautyCleo_${party}_${kind}_UX-09-${party}_9e3779b1_${file}`;

/**
 * Round 1 (the Unite with the other action), then optionally the five casts in round 2.
 * @param {string} party @param {string} kind @param {{ spell?: string, speed?: 'slow' | 'mix' | 'fast', rounds?: number }} [options]
 */
export function playUniteOther(party, kind, { spell, speed, rounds } = {}) {
  const partyTag = `UX-09-${party}`;
  const stem = otherStem(party, kind, 'r1_prompt');
  const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8'));
  const heap = new VfxHeap(
    {
      arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
      rover: Number(sidecar.rover),
      menuState: Number(sidecar.menuState),
      battleBlocks: [Number(sidecar.battleBlocks[0]), Number(sidecar.battleBlocks[1])],
    },
    {
      party: speed ? `${partyTag}-${speed}` : partyTag,
      index: (sidecar.drawIdx + 1) % 2,
      menuFrames: 19,
      route: 'Free Will',
    },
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
  battle.enemies.combatants.forEach((e) => {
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
  const idx = (/** @type {string} */ key) =>
    battle.party.combatants.findIndex((c) => c.key === key);
  const mcdohl = idx('MCDOHL');
  const luc = idx('LUC');
  const n = battle.party.combatants.length;
  for (let k = 1; k <= (rounds ?? (spell ? 2 : 1)); k++) {
    battle.party.combatants.forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
    });
    const actions = /** @type {any[]} */ (Array(n).fill(defend));
    if (k === 1) {
      for (const key of UNITES[BEAUTY].participants)
        actions[idx(key)] = { type: ACTION_TYPES.UNITE, uniteKey: BEAUTY, target: 0 };
      const set = (/** @type {number} */ member, /** @type {number} */ id) => {
        battle.party.combatants[member].setRune(
          /** @type {any} */ (Object.values(RUNES).find((r) => r.id === id)),
        );
        battle.party.combatants[member].MP = [9, 9, 9, 9];
      };
      if (kind === 'Attack') actions[mcdohl] = { type: ACTION_TYPES.ATTACK, target: 0 };
      if (kind === 'Medicine') {
        battle.party.combatants[mcdohl].inventory.add('MEDICINE', 5);
        actions[mcdohl] = { type: ACTION_TYPES.ITEM, itemKey: 'MEDICINE', target: idx('CLEO') };
      }
      if (kind === 'HealWind') {
        set(luc, 4);
        actions[luc] = rune(2, luc);
      }
      if (kind === 'FlamingArrow') {
        set(luc, 2);
        actions[luc] = rune(0, 0);
      }
      if (kind === 'Explosion') {
        set(mcdohl, 27);
        actions[mcdohl] = rune(2, 0);
      }
    }
    if (k === 2 && spell) {
      for (const [key, id, slot] of SCENE_CASTS[spell]) {
        const i = idx(key);
        battle.party.combatants[i].status[STATUS.SILENCE] = false;
        battle.party.combatants[i].setRune(
          /** @type {any} */ (Object.values(RUNES).find((r) => r.id === id)),
        );
        battle.party.combatants[i].MP = [9, 9, 9, 9];
        actions[i] = rune(slot, 0);
      }
      on = true;
    }
    rng.raw = (0x9e3779b1 + k) >>> 0;
    battle.playTurn(actions);
  }
  return { heap, battle, ...out };
}

/** The arena the heap has after round 1 against the recorded prompt of round 2 @param {string} party @param {string} kind @param {ReturnType<typeof playUniteOther>['heap']} heap */
export function otherArena(party, kind, heap) {
  const stem = otherStem(party, kind, 'r2_prompt');
  return diffArena(heap, {
    arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
    sidecar: JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8')),
  });
}
