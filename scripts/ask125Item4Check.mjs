// ASK 125 item 4 check (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask125): the Beauty Unite (Cleo) in the same round as McDohl's / Luc's action, parties UX-09-npfast / UX-09-npslow on two Kobolds (HP 30000): the simulator's round length against the recorded frames to round complete.
// usage: node scripts/ask125Item4Check.mjs   (prints sim, live and the difference: 2 is the Kobold baseline, the npslow Healing Wind and Flaming Arrow have 1 lag frame; the Explosion rounds have 384 lag frames in the recording). The result is in lib/Game/Heap/README.md 7d.1g and test/battle/uniteOtherActions.test.js.
import fs from 'node:fs';
import RNG from '../lib/rng.js';
import Enemy from '../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../lib/Game/Battle/Party.js';
import Battle from '../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS, UNITE_KEYS } from '../lib/Game/Keys.js';
import { UNITES } from '../lib/Game/Unites.js';
import { RUNES } from '../lib/Game/Magic/Runes.js';
import { defend, rune } from '../test/helpers/heapScenarios.js';
import { HUD } from './hud.js';
const PROFILES = `${HUD}/enemy_profiles/`;
const RECORDED = {
  npfast: {
    Defend: 566,
    Attack: 668,
    Medicine: 635,
    HealWind: 868,
    FlamingArrow: 874,
    Explosion: 1416,
  },
  npslow: {
    Defend: 537,
    Attack: 635,
    Medicine: 595,
    HealWind: 843,
    FlamingArrow: 849,
    Explosion: 1383,
  },
};
const def = UNITES[UNITE_KEYS.BEAUTY_CLEO ?? Object.values(UNITE_KEYS)[9]];
for (const party of ['npfast', 'npslow']) {
  const partyTag = `UX-09-${party}`;
  const json = JSON.parse(fs.readFileSync(`${PROFILES}parties/${partyTag}.json`, 'utf8'));
  const sidecar = JSON.parse(
    fs.readFileSync(
      `${PROFILES}vfx_effects/ask125/oracle_gen/kobold2-U09BeautyCleo_${party}_Defend_${partyTag}_9e3779b1_r1_prompt.json`,
      'utf8',
    ),
  );
  const order = sidecar.partyOrder.split(' ').map((s) => Number(s.split(':')[1]));
  for (const kind of Object.keys(RECORDED[party])) {
    const characters = order.map((id) => structuredClone(json.find((c) => c.id === id)));
    const rng = new RNG(0);
    const battle = new Battle({
      party: PlayerParty.fromCharacterJSON(characters),
      enemies: new EnemyParty(
        [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW].map((k) => new Enemy(k)),
      ),
      rng,
      freeWillGate: 10,
    });
    battle.enemies.combatants.forEach((e) => {
      e.stats = { ...e.stats, HP: 30000 };
      e.HP = 30000;
    });
    const idx = (key) => battle.party.combatants.findIndex((c) => c.key === key);
    const n = battle.party.combatants.length;
    const actions = Array(n).fill(defend);
    for (const k of def.participants)
      actions[idx(k)] = {
        type: ACTION_TYPES.UNITE,
        uniteKey: Object.values(UNITE_KEYS)[9],
        target: 0,
      };
    const set = (i, id) =>
      battle.party.combatants[i].setRune(Object.values(RUNES).find((r) => r.id === id));
    const mc = idx('MCDOHL'),
      luc = idx('LUC');
    battle.party.combatants.forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
    });
    if (kind === 'Attack') actions[mc] = { type: ACTION_TYPES.ATTACK, target: 0 };
    if (kind === 'Medicine') {
      battle.party.combatants[mc].inventory.add('MEDICINE', 5);
      actions[mc] = { type: ACTION_TYPES.ITEM, itemKey: 'MEDICINE', target: idx('CLEO') };
    }
    if (kind === 'HealWind') {
      set(luc, 4);
      battle.party.combatants[luc].MP = [9, 9, 9, 9];
      actions[luc] = rune(2, luc);
    }
    if (kind === 'FlamingArrow') {
      set(luc, 2);
      battle.party.combatants[luc].MP = [9, 9, 9, 9];
      actions[luc] = rune(0, 0);
    }
    if (kind === 'Explosion') {
      set(mc, 27);
      battle.party.combatants[mc].MP = [9, 9, 9, 9];
      actions[mc] = rune(2, 0);
    }
    rng.raw = (0x9e3779b1 + 1) >>> 0;
    try {
      battle.playTurn(actions);
      const sim = battle.turn.tick + 23,
        live = RECORDED[party][kind];
      console.log(party, kind.padEnd(13), 'sim', sim, 'live', live, 'diff', sim - live);
    } catch (e) {
      console.log(party, kind, 'ERROR', e.message.slice(0, 120));
    }
  }
}
