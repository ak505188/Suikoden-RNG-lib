import fs from 'node:fs';
import RNG from '../../lib/rng.js';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { STATUS } from '../../lib/Game/Constants.js';
import { defend, rune } from './heapScenarios.js';

// The two Unite parties of ASK 110 / 120 on two Kobolds (bow): the first prompt of round 1 (oracle_unite_kobold2), the Unite in round 1 and the five casts in round 2, with no recorded hit frame.
// `U-00-slow` is McDohl, Pahn, Gremio (the Fight menu's slot order Pahn, McDohl, Gremio) and plays Talisman; `UL-03-slow` is McDohl, Luc, Kirkis, Stallion, Sylvina and plays the Elf Unite (the recording's "Wild Arrow").
const FIXTURES = new URL('../fixtures/heap/', import.meta.url);

/** @type {Record<string, { control: string, uniteKey: string, members: number[], casts: Record<string, [number, number, number][]> }>} */
export const UNITE_PARTIES = {
  'U-00-slow': {
    control: 'controlU00',
    uniteKey: 'TALISMAN',
    // (slot order indexes: Pahn 1 and Gremio 3 are slots 0 and 2)
    members: [0, 2],
    // who casts what, by slot order index: [member, rune id, level slot]
    casts: {
      FlamingArrow: [[2, 2, 0]],
      Explosion: [[1, 27, 2]],
      Thor: [
        [1, 5, 3],
        [2, 3, 3],
      ],
      BlackShadow: [[1, 1, 1]],
      Hell: [[1, 1, 2]],
    },
  },
  'UL-03-slow': {
    control: 'controlU03',
    uniteKey: 'ELF',
    members: [2, 3, 4],
    casts: {
      FlamingArrow: [[1, 2, 0]],
      Explosion: [[0, 27, 2]],
      Thor: [
        [0, 5, 3],
        [1, 3, 3],
      ],
      BlackShadow: [[0, 1, 1]],
      Hell: [[0, 1, 2]],
    },
  },
};

/**
 * @param {string} partyTag @param {string} seed @param {'kobold2' | 'banshee'} [monster] - the Banshee's runs had its HP raised (the Unites killed it)
 */
export function startUnite(partyTag, seed, monster = 'kobold2') {
  const spec = UNITE_PARTIES[partyTag];
  const stem = `oracle_unite_${monster}/${monster}-${spec.control}_${partyTag}_${seed}_r1_prompt`;
  const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8'));
  const heap = new VfxHeap(
    {
      arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
      rover: Number(sidecar.rover),
      menuState: Number(sidecar.menuState),
      battleBlocks: [Number(sidecar.battleBlocks[0]), Number(sidecar.battleBlocks[1])],
    },
    // (the heap's index is the draw buffer's at the first confirm: the recorded prompt's plus the odd number of frames the confirm comes after it; with it the Banshee's ring words are exact in every party)
    { party: partyTag, index: (sidecar.drawIdx + 1) % 2, menuFrames: 19, route: 'Free Will' },
  );
  const json = JSON.parse(
    fs.readFileSync(new URL(`tables/parties/${partyTag}.json`, FIXTURES), 'utf8'),
  );
  // (the Fight menu's slot order, "slot:id:...", not the file's)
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
      (monster === 'banshee'
        ? [ENEMY_KEYS.BANSHEE]
        : [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW]
      ).map((k) => new Enemy(k)),
    ),
    rng,
    freeWillGate: 10,
    heap,
  });
  if (monster === 'banshee') battle.enemies.combatants.forEach((e) => (e.HP = 30000));
  return { heap, battle, rng, spec };
}

/**
 * Round 1 (the Unite, or the control's Defends) then the cast in round 2: the heap's prediction of the cast's words and its RNG call count.
 * @param {string} partyTag @param {string} seed @param {string} spell @param {boolean | 'boar'} unite - 'boar': Pahn casts his Boar Rune in round 1 (ASK 125, the Command Rune's Unbalanced)
 * @param {'kobold2' | 'banshee'} [monster] @param {(round: number, heap: VfxHeap, battle: Battle) => void} [onRound] - called after each round
 * @param {number} [castRound] - the round of the cast (the rounds between are all Defend)
 */
export function castAfterRound(
  partyTag,
  seed,
  spell,
  unite,
  monster = 'kobold2',
  onRound,
  castRound = 2,
) {
  const { heap, battle, rng, spec } = startUnite(partyTag, seed, monster);
  const out = { calls: -1, pred: /** @type {any} */ (null) };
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
  // (the Boar Rune's recording had the monsters' HP at 30000: the Kobold it hits does not die)
  if (unite === 'boar') battle.enemies.combatants.forEach((e) => (e.HP = 30000));
  const n = battle.party.combatants.length;
  for (let round = 1; round <= castRound; round++) {
    battle.party.combatants.forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
    });
    const actions = /** @type {any[]} */ (Array(n).fill(defend));
    if (round === 1 && unite === 'boar') {
      // (Pahn is slot 0 of U-00-slow: his rune is the Boar Rune, id 8, spell slot 0, on the first Kobold)
      battle.party.combatants[0].setRune(
        /** @type {any} */ (Object.values(RUNES).find((x) => x.id === 8)),
      );
      actions[0] = rune(0, 0);
    } else if (round === 1 && unite)
      for (const m of spec.members)
        actions[m] = { type: ACTION_TYPES.UNITE, uniteKey: spec.uniteKey, target: 0 };
    if (round === castRound) {
      for (const [member, id, slot] of spec.casts[spell]) {
        battle.party.combatants[member].status[STATUS.SILENCE] = false;
        battle.party.combatants[member].setRune(
          /** @type {any} */ (Object.values(RUNES).find((x) => x.id === id)),
        );
        actions[member] = rune(slot, 0);
      }
      on = true;
    }
    rng.raw = (parseInt(seed, 16) + round) >>> 0;
    battle.playTurn(actions);
    onRound?.(round, heap, battle);
  }
  return out;
}
