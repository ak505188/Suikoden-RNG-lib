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

// ASK 125 items 2 and 6: a character Unite on other monsters (a Clay Doll, a Wyvern, three Rock Busters, six weak monsters) and in rounds 2 and 3 (all Defend before it), the party's slow variant, the monsters'
// HP rigged to 30000; the next prompt's arena and the five casts after it are the recording's. The first prompt, the recorded arenas and the live words are in oracle_unite_kobold2.
const FIXTURES = new URL('../fixtures/heap/', import.meta.url);
export const SEED = '9e3779b1';
/** The scenes' monsters (the "six" are the weak monsters of group 8: Holly Boys, HP 80) @type {Record<string, string[]>} */
export const SCENE_ENEMIES = {
  kobold2: ['KOBOLD_BOW', 'KOBOLD_BOW'],
  claydoll: ['CLAY_DOLL'],
  wyvern: ['WYVERN'],
  rb3: ['ROCK_BUSTER', 'ROCK_BUSTER', 'ROCK_BUSTER'],
  six: Array(6).fill('HOLLY_BOY_2'),
  banshee: ['BANSHEE'],
};
/** Who casts what in the casts' round, by member key: [member key, rune id, level slot]; the Talisman's party has no Luc @type {Record<string, Record<string, [string, number, number][]>>} */
export const CASTS = {
  UX: {
    FlamingArrow: [['LUC', 2, 0]],
    Explosion: [['MCDOHL', 27, 2]],
    Thor: [
      ['MCDOHL', 5, 3],
      ['LUC', 3, 3],
    ],
    BlackShadow: [['MCDOHL', 1, 1]],
    Hell: [['MCDOHL', 1, 2]],
  },
  // (the Elf Unite's party: McDohl and the three elves; Sylvina casts the Flaming Arrow and pairs with McDohl's Thor)
  E: {
    FlamingArrow: [['SYLVINA', 2, 0]],
    Explosion: [['MCDOHL', 27, 2]],
    Thor: [
      ['MCDOHL', 5, 3],
      ['SYLVINA', 3, 3],
    ],
    BlackShadow: [['MCDOHL', 1, 1]],
    Hell: [['MCDOHL', 1, 2]],
  },
  U: {
    FlamingArrow: [['GREMIO', 2, 0]],
    Explosion: [['MCDOHL', 27, 2]],
    Thor: [
      ['MCDOHL', 5, 3],
      ['GREMIO', 3, 3],
    ],
    BlackShadow: [['MCDOHL', 1, 1]],
    Hell: [['MCDOHL', 1, 2]],
  },
};

/** @typedef {{ scene: string, tag: string, partyTag: string, variant?: string, uniteRound?: number, seed?: string, hp1?: string[], enemyHp?: number[], native?: boolean, forceUnite?: boolean, attack?: string, command?: { key: string, runeId: number, slot: number } }} UniteScene `command`: a Command Rune cast in round 1 instead of the Unite (ASK 130: Valeria's Falcon Rune), `enemyHp`: each enemy's HP (the maximum stays 30000, the monsters' own when `native`), `attack`: the member key who Attacks the first enemy in the Unite's round (ASK 125 item 5b: the target dies first); `hp1`: the members whose HP is 1 at round 1 (ASK 125 item 5); a Unite with a member down falls back to Defend, as in the game */

/** @param {UniteScene} s @param {number} r */
export const uniteStem = (s, r) =>
  `oracle_unite_kobold2/${s.scene}-${s.tag}${s.variant ?? ''}_${s.partyTag}_${s.seed ?? SEED}_r${r}_prompt`;

/**
 * Plays the scene: the Unite in round `uniteRound` (all Defend before), then optionally the casts in the next round.
 * @param {UniteScene} s @param {{ spell?: string, rounds?: number }} [options]
 */
export function playUniteAnywhere(s, { spell, rounds } = {}) {
  const uniteRound = s.uniteRound ?? 1;
  const first = JSON.parse(fs.readFileSync(new URL(`${uniteStem(s, 1)}.json`, FIXTURES), 'utf8'));
  // (the Unite of the tag's name; "DeadPart" has no index of its own: Beauty)
  const heap = new VfxHeap(
    {
      arena: new Uint8Array(fs.readFileSync(new URL(`${uniteStem(s, 1)}.bin`, FIXTURES))),
      rover: Number(first.rover),
      menuState: Number(first.menuState),
      battleBlocks: [Number(first.battleBlocks[0]), Number(first.battleBlocks[1])],
    },
    { party: s.partyTag, index: (first.drawIdx + 1) % 2, menuFrames: 19, route: 'Free Will' },
  );
  const json = JSON.parse(
    fs.readFileSync(new URL(`tables/parties/${s.partyTag}.json`, FIXTURES), 'utf8'),
  );
  const order = /** @type {string} */ (first.partyOrder)
    .split(' ')
    .map((p) => Number(p.split(':')[1]));
  const characters = order.map((id) =>
    structuredClone(json.find((/** @type {any} */ c) => c.id === id)),
  );
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(
      SCENE_ENEMIES[s.scene].map(
        (k) => new Enemy(ENEMY_KEYS[/** @type {keyof typeof ENEMY_KEYS} */ (k)]),
      ),
    ),
    rng,
    freeWillGate: 10,
    heap,
  });
  // (the monsters' own HP and maximum when `native`, the recorded ones of ASK 130 part 3; `enemyHp` then forces single values)
  battle.enemies.combatants.forEach((e, i) => {
    if (!s.native) e.stats = { ...e.stats, HP: 30000 };
    e.HP = s.enemyHp?.[i] ?? (s.native ? e.stats.HP : 30000);
  });
  // (the recorder forced the Unite on the survivors of a dead participant: the menu would not offer it, so the plan check is off for those scenes)
  if (s.forceUnite) battle.party.checkUnites = () => {};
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
  const uniteIndex =
    s.tag === 'DeadPart' ? 9 : s.tag.startsWith('Target') ? 0 : Number(s.tag.slice(1, 3));
  const uniteKey = Object.values(UNITE_KEYS)[uniteIndex];
  const def = s.command ? { participants: /** @type {string[]} */ ([]) } : UNITES[uniteKey];
  const idx = (/** @type {string} */ key) =>
    battle.party.combatants.findIndex((c) => c.key === key);
  const n = battle.party.combatants.length;
  // (the parties with Luc cast as the UX parties do, the Talisman's has Gremio instead, the Elf Unite's Sylvina)
  const has = (/** @type {string} */ key) => battle.party.combatants.some((c) => c.key === key);
  const casters = CASTS[has('LUC') ? 'UX' : has('SYLVINA') ? 'E' : 'U'];
  const last = rounds ?? (spell ? uniteRound + 1 : uniteRound);
  for (let k = 1; k <= last; k++) {
    battle.party.combatants.forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
      if (k === 1 && s.hp1?.includes(c.key)) c.HP = 1;
    });
    const actions = /** @type {any[]} */ (Array(n).fill(defend));
    if (k === 1 && s.command) {
      const c = battle.party.combatants[idx(s.command.key)];
      c.setRune(/** @type {any} */ (Object.values(RUNES).find((r) => r.id === s.command?.runeId)));
      actions[idx(s.command.key)] = rune(s.command.slot, 0);
    }
    if (k === uniteRound && s.attack)
      actions[idx(s.attack)] = { type: ACTION_TYPES.ATTACK, target: 0 };
    // (a participant who died in an earlier round: the menu would not offer the Unite; the recording chose it, and it fell back to Defend)
    const down = def.participants.some((key) => battle.party.combatants[idx(key)].outOfFight);
    if (k === uniteRound && (!down || s.forceUnite))
      for (const key of def.participants)
        actions[idx(key)] = { type: ACTION_TYPES.UNITE, uniteKey, target: 0 };
    if (spell && k === uniteRound + 1) {
      for (const [key, id, slot] of casters[spell]) {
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
    rng.raw = (parseInt(s.seed ?? SEED, 16) + k) >>> 0;
    battle.playTurn(actions);
  }
  return { heap, battle, ...out };
}

/** The arena after the Unite's round against the recorded prompt, and the recorded round's ticks @param {UniteScene} s @param {ReturnType<typeof playUniteAnywhere>['heap']} heap */
export function uniteAnywhereArena(s, heap, round = (s.uniteRound ?? 1) + 1) {
  const stem = uniteStem(s, round);
  const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8'));
  return {
    report: diffArena(heap, {
      arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
      sidecar,
    }),
    ticks: /** @type {number} */ (sidecar.actionRoundTiming?.ticks),
  };
}
