import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ORACLES } from '../helpers/oracleManifest.js';
import { startOracle } from '../helpers/oracleStart.js';
import { defend } from '../helpers/heapScenarios.js';
import { diffArena } from '../../lib/Game/Heap/ArenaDiff.js';
import { ACTION_TYPES } from '../../lib/Game/Battle/Actions.js';
import { STATUS } from '../../lib/Game/Constants.js';

// ASK 130 part 6: a Holly Fairy seed (0x1a7389f7) that gives McDohl Balloon in rounds 1 and 2 (stage 2: two icon sets), then Luc's Needle on McDohl in rounds 3 and 4 and on a member without Balloon in round 5
// (the control has Defends). Each Balloon stage has its own icon set, and each Needle use frees one, the newest first: the arenas of all five rounds, with and without the Needle, are the recording's. (Stage 3 was
// never recorded: no seed of 219 gave it.)
const SEED = '1a7389f7';
const FIXTURES = new URL('../fixtures/heap/oracle_ask130_balloon/', import.meta.url);

for (const tag of ['stage2Ctl', 'stage2Needle'])
  describe(`Balloon at stage 2, ${tag === 'stage2Needle' ? 'cured by three Needles' : 'left alone'}`, () => {
    it("leaves every prompt's arena as recorded, nothing flagged, and one icon per Balloon stage", () => {
      const oracle = { ...ORACLES.find((o) => o.name === 'holly_fairy' && !o.fast), timed: false };
      const { heap, battle, rng } = startOracle(/** @type {any} */ (oracle), '3c6ef362');
      for (let k = 1; k <= 5; k++) {
        battle.party.combatants.forEach((c) => {
          if (c.HP > 0) c.HP = c.stats.HP - 1;
        });
        const actions = /** @type {any[]} */ (Array(6).fill(defend));
        if (tag === 'stage2Needle' && k >= 3) {
          battle.party.combatants[3].inventory.add('NEEDLE', 5);
          actions[3] = { type: ACTION_TYPES.ITEM, itemKey: 'NEEDLE', target: k < 5 ? 0 : 2 };
        }
        rng.raw = (parseInt(SEED, 16) + k) >>> 0;
        battle.playTurn(actions);
        const stem = `hollyfairy-${tag}_L-fire-slow_${SEED}_r${k + 1}_prompt`;
        const report = diffArena(heap, {
          arena: new Uint8Array(fs.readFileSync(new URL(`${stem}.bin`, FIXTURES))),
          sidecar: JSON.parse(fs.readFileSync(new URL(`${stem}.json`, FIXTURES), 'utf8')),
        });
        assert.equal(report.layoutDiffers, 0, `round ${k}`);
        assert.equal(report.byKind.free.wrong, 0, `round ${k}`);
        assert.equal(report.byKind.menu.wrong, 0, `round ${k}`);
        assert.equal(heap.tainted.size, 0, `round ${k}`);
        const stage = Number(battle.party.combatants[0].status[STATUS.BALLOON]) || 0;
        assert.equal(heap.statusIcons.length, stage, `round ${k}: an icon set per Balloon stage`);
      }
    });
  });
