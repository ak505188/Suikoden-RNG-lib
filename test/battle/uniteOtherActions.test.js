import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import RNG from '../../lib/rng.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS, UNITE_KEYS } from '../../lib/Game/Keys.js';
import { UNITES } from '../../lib/Game/Unites.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { defend, rune } from '../helpers/heapScenarios.js';

// ASK 125 item 4: the Beauty Unite (Cleo, Eileen, Valeria) in the same round as McDohl's or Luc's action, on two Kobolds with 30000 HP. In UX-09-npfast McDohl and Luc are fast and the participants
// slow (the other action goes first); in UX-09-npslow the participants are fast (the Unite goes first). Recorded round lengths in frames to round complete; the simulator's own offset is 2 on two Kobolds
// (as every round), less the lag frames of the recording: the Explosion's 384 (half rate, "52-816/2" in the npfast run, as Water Dragon's machine), the npslow Healing Wind's and Flaming Arrow's 1.
const FIXTURES = new URL('../fixtures/heap/', import.meta.url);
/** @type {Record<string, Record<string, [number, number]>>} the recorded frames and the lag frames among them */
const RECORDED = {
  npfast: {
    Defend: [566, 0],
    Attack: [668, 0],
    Medicine: [635, 0],
    HealWind: [868, 0],
    FlamingArrow: [874, 0],
    Explosion: [1416, 384],
  },
  npslow: {
    Defend: [537, 0],
    Attack: [635, 0],
    Medicine: [595, 0],
    HealWind: [843, 1],
    FlamingArrow: [849, 1],
    Explosion: [1383, 384],
  },
};
const BEAUTY = Object.values(UNITE_KEYS)[9];

describe('a Unite in the same round as other actions', () => {
  for (const [party, kinds] of Object.entries(RECORDED)) {
    const partyTag = `UX-09-${party}`;
    const parties = JSON.parse(
      fs.readFileSync(new URL(`tables/parties/${partyTag}.json`, FIXTURES), 'utf8'),
    );
    const sidecar = JSON.parse(
      fs.readFileSync(
        new URL(
          `oracle_unite_kobold2/kobold2-U09BeautyCleo_${party}_Defend_${partyTag}_9e3779b1_r1_prompt.json`,
          FIXTURES,
        ),
        'utf8',
      ),
    );
    const order = /** @type {string} */ (sidecar.partyOrder)
      .split(' ')
      .map((s) => Number(s.split(':')[1]));
    for (const [kind, [frames, lag]] of Object.entries(kinds))
      it(`${party}, ${kind}: ${frames - lag} ticks`, () => {
        const characters = order.map((id) =>
          structuredClone(parties.find((/** @type {any} */ c) => c.id === id)),
        );
        const rng = new RNG(0);
        const battle = new Battle({
          party: PlayerParty.fromCharacterJSON(characters),
          enemies: new EnemyParty(
            [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW].map((k) => new Enemy(k)),
          ),
          rng,
          freeWillGate: 10,
        });
        // (the rig: 30000 HP, maximum included, or McDohl's Attack clamps the Kobold's HP back to its own maximum and kills it)
        battle.enemies.combatants.forEach((e) => {
          e.stats = { ...e.stats, HP: 30000 };
          e.HP = 30000;
        });
        const idx = (/** @type {string} */ key) =>
          battle.party.combatants.findIndex((c) => c.key === key);
        const actions = /** @type {any[]} */ (Array(battle.party.combatants.length).fill(defend));
        for (const key of UNITES[BEAUTY].participants)
          actions[idx(key)] = { type: ACTION_TYPES.UNITE, uniteKey: BEAUTY, target: 0 };
        const mcdohl = idx('MCDOHL');
        const luc = idx('LUC');
        const cast = (
          /** @type {number} */ member,
          /** @type {number} */ id,
          /** @type {any} */ action,
        ) => {
          battle.party.combatants[member].setRune(
            /** @type {any} */ (Object.values(RUNES).find((r) => r.id === id)),
          );
          battle.party.combatants[member].MP = [9, 9, 9, 9];
          actions[member] = action;
        };
        battle.party.combatants.forEach((c) => {
          c.HP = c.stats.HP - 1;
        });
        if (kind === 'Attack') actions[mcdohl] = { type: ACTION_TYPES.ATTACK, target: 0 };
        if (kind === 'Medicine') {
          battle.party.combatants[mcdohl].inventory.add('MEDICINE', 5);
          actions[mcdohl] = { type: ACTION_TYPES.ITEM, itemKey: 'MEDICINE', target: idx('CLEO') };
        }
        if (kind === 'HealWind') cast(luc, 4, rune(2, luc));
        if (kind === 'FlamingArrow') cast(luc, 2, rune(0, 0));
        if (kind === 'Explosion') cast(mcdohl, 27, rune(2, 0));
        rng.raw = (0x9e3779b1 + 1) >>> 0;
        battle.playTurn(actions);
        assert.equal(battle.turn.tick + 23 - (frames - lag), 2);
      });
  }
});
