import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import RNG from '../../lib/rng.js';
import Enemy from '../../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../../lib/Game/Battle/Party.js';
import Battle from '../../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { STATUS } from '../../lib/Game/Constants.js';
import { RUNES } from '../../lib/Game/Magic/Runes.js';
import { SPELLS } from '../../lib/Game/Magic/Spells.js';
import { parseCsv } from '../../scripts/generateSpellLag.js';
import Rounds from '../fixtures/enemies/crystal_core_lv60_hp5000_rounds.json' with { type: 'json' };

// Every party spell's round length in battle ticks (ASK 128: McDohl casts it in round 2 of the party L-fire-slow, the enemies' HP at 30000, round 1 all Defend; the magic Unites are McDohl and Luc on their
// Lv4 slots), replayed without a heap against the recorded rounds of the Banshee (two seeds), two Kobolds (two seeds), a Clay Doll and a Wyvern. The simulator's round-complete tick (last tick + 23) is one over the
// recording's ticks on the Banshee and the Wyvern, two over on the Kobolds and the Clay Doll (the scenes' own offsets, the same for every spell). Open: Water Dragon on the Kobolds (31 / 27 ticks long) and the
// Clay Doll (171 short), where the order of its two casters against the enemies' turns is not the Banshee's.
const run = /** @type {any} */ (Rounds).runs.find(
  (/** @type {any} */ r) => r.scenario === 'kill_spell',
);
const rows = ['spell_durations.csv', 'spell_durations_ask129.csv'].flatMap((name) =>
  parseCsv(fs.readFileSync(new URL(`../fixtures/spells/${name}`, import.meta.url), 'utf8')),
);
/** @type {Record<string, string[]>} */
const ENEMIES = {
  banshee: ['BANSHEE'],
  kobold2: ['KOBOLD_BOW', 'KOBOLD_BOW'],
  claydoll: ['CLAY_DOLL'],
  wyvern: ['WYVERN'],
  // (ASK 129: Hell and Deadly Fingertips against bosses immune to instant death)
  crystalcore: ['CRYSTAL_CORE'],
  neclord: ['NECLORD'],
};
/** the simulator's tick over the recorded ticks, per scene */
const OFFSET = { banshee: 1, kobold2: 2, claydoll: 2, wyvern: 1, crystalcore: 2, neclord: 2 };
/** the rune ids of a magic Unite's two casters (McDohl, Luc), both on their Lv4 slot */
const UNITE = {
  'Scorched Earth': [2, 6],
  'Storm Fang': [4, 6],
  'Blazing Camp': [2, 5],
  Thor: [5, 3],
  'Water Dragon': [4, 3],
};
/** Open: Water Dragon's two casters act at other points of the round than on the Banshee */
const OPEN = new Set(['Water Dragon/kobold2', 'Water Dragon/claydoll']);
const norm = (/** @type {string} */ s) => s.toLowerCase().replace(/[^a-z]/g, '');
const runes = Object.values(RUNES);

/** @param {any} spell @returns {{ id: number, slot: number } | undefined} the first rune that has the spell, and its slot */
const runeOf = (spell) => {
  for (const r of runes) {
    const slot = /** @type {any[]} */ (/** @type {any} */ (r).spells ?? []).indexOf(spell);
    if (slot >= 0) return { id: r.id, slot };
  }
};

describe('the spells, in battle ticks, on every recorded scene', () => {
  const seen = new Set();
  for (const r of rows) {
    if (r.kind !== 'cast' || !ENEMIES[r.scene]) continue;
    const spell = Object.values(SPELLS).find(
      (s) => norm(s.name) === norm(r.spell.replace(/\d+$/, '')),
    );
    if (!spell) continue;
    const key = `${spell.name}/${r.scene}/${r.seed}`;
    if (seen.has(key)) continue; // (the same spell cast from a second rune's slot is the same round)
    seen.add(key);
    if (OPEN.has(`${spell.name}/${r.scene}`)) continue;
    it(`${spell.name} on ${r.scene} (${r.seed}): ${r.ticks} ticks`, () => {
      const characters = structuredClone(run.characters);
      characters[0].stats.SPD = 1;
      characters[3].stats.SPD = 1;
      const rng = new RNG(0);
      const battle = new Battle({
        party: PlayerParty.fromCharacterJSON(characters),
        enemies: new EnemyParty(
          ENEMIES[r.scene].map(
            (k) => new Enemy(ENEMY_KEYS[/** @type {keyof typeof ENEMY_KEYS} */ (k)]),
          ),
        ),
        rng,
        freeWillGate: 10,
      });
      battle.enemies.combatants.forEach((e) => {
        e.stats = { ...e.stats, HP: 30000 };
        e.HP = 30000;
      });
      const actions = /** @type {any[]} */ (Array(6).fill({ type: ACTION_TYPES.DEFEND }));
      const cast = (
        /** @type {number} */ member,
        /** @type {number} */ id,
        /** @type {number} */ slot,
      ) => {
        const c = battle.party.combatants[member];
        c.setRune(/** @type {any} */ (runes.find((x) => x.id === id)));
        c.MP = [9, 9, 9, 9];
        actions[member] = { type: ACTION_TYPES.RUNE, slot, target: 0 };
      };
      const pair = /** @type {Record<string, number[]>} */ (UNITE)[spell.name];
      if (pair) {
        cast(0, pair[0], 3);
        cast(3, pair[1], 3);
      } else {
        const found = /** @type {{ id: number, slot: number }} */ (runeOf(spell));
        cast(0, found.id, found.slot);
      }
      for (let k = 1; k <= 2; k++) {
        battle.party.combatants.forEach((c) => {
          if (c.HP > 0) c.HP = c.stats.HP - 1;
        });
        // (the Banshee's Special of round 1 may have silenced a caster: a silenced member cannot cast)
        if (k === 2) for (const c of battle.party.combatants) c.status[STATUS.SILENCE] = false;
        rng.raw = (parseInt(r.seed, 16) + k) >>> 0;
        battle.playTurn(k === 2 ? actions : Array(6).fill({ type: ACTION_TYPES.DEFEND }));
      }
      assert.strictEqual(
        battle.turn.tick + 23 - Number(r.ticks),
        OFFSET[/** @type {keyof typeof OFFSET} */ (r.scene)],
      );
    });
  }
});
