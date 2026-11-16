import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { Battle, EnemyParty, PlayerParty, RNG, ACTION_TYPES } from '../../battle.js';
import { VfxHeap, readHeapDump } from '../../heap.js';
import { diffArena } from '../../lib/Game/Heap/ArenaDiff.js';
import { AREAS } from '../../lib/Game/Bestiary/Areas.js';
import NeclordScript from '../../lib/Game/Battle/Scripts/Neclord.js';
import NeclordParty from '../fixtures/bosses/neclord_party.json' with { type: 'json' };

// Neclord's Castle (ASK 64-69): the F1 recording, the forced flow from the real first prompt (round 1 all Defend: Viktor's special, then
// Neclord's Wind) and the real Black Shadow cast McDohl made first in round 2. The real cast's 81 read words were captured at its first tick
// (bs_cast_81_words_F1bs.json: scale, posX low 12 bits, scaleAccum), and equal BlackShadowWindTable.js.

const DIR = new URL('../fixtures/heap/oracle_neclord/', import.meta.url);
const stem = (/** @type {string} */ name) => new URL(name, DIR).pathname;
const REAL_CAST = JSON.parse(fs.readFileSync(new URL('bs_cast_81_words_F1bs.json', DIR), 'utf8'));
const DEFEND = { type: ACTION_TYPES.DEFEND };

/** The F1 battle from its first prompt, with the heap of that prompt's arena */
async function start() {
  const heap = new VfxHeap(await readHeapDump(stem('F1_before_round1_prompt')), {
    party: 'none',
    index: 0,
  });
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(structuredClone(/** @type {any} */ (NeclordParty))),
    enemies: EnemyParty.fromFormation(AREAS.NECLORDS_CASTLE.scripted[0]),
    rng,
    escapable: false,
    script: new NeclordScript(),
    heap,
  });
  return { heap, battle, rng };
}

describe("Neclord's Castle on the heap model", () => {
  it('round 1 (the special, then Wind) leaves the recorded layout and free memory', async () => {
    const { heap, battle, rng } = await start();
    rng.raw = 0xc8dff797; // F1's natural seed: Wind
    battle.playTurn(Array(6).fill(DEFEND));
    assert.ok(battle.log.format().includes('casts Wind'), 'Neclord opened with Wind');
    const real = {
      arena: new Uint8Array(fs.readFileSync(stem('F1_before_round2_prompt.bin'))),
      sidecar: JSON.parse(fs.readFileSync(stem('F1_before_round2_prompt.json'), 'utf8')),
    };
    const report = diffArena(heap, real);
    assert.strictEqual(report.layoutDiffers, 0);
    assert.strictEqual(report.byKind.free.wrong, 0);
    assert.strictEqual(report.byKind.free.gap, 0);
  });

  it("Viktor's special and Wind heap events are the recorded ones (131 and 21 allocations)", async () => {
    const { ENEMY_MOVE_EVENTS, ENEMY_MOVE_EVENT_TICKS } =
      await import('../../lib/Game/Heap/EnemyMoveEvents.js');
    const count = (/** @type {number[]} */ events) => events.filter((e) => e > 0).length;
    const move = ENEMY_MOVE_EVENTS.NECLORD;
    assert.deepStrictEqual(
      ['ViktorSpecial', 'Wind', 'Lightning', 'Bats'].map((name) => count(move[name])),
      [131, 21, 101, 82],
    );
    for (const name of Object.keys(move)) {
      const groups = ENEMY_MOVE_EVENT_TICKS.NECLORD[name];
      assert.strictEqual(
        groups.reduce((n, [, c]) => n + c, 0),
        move[name].length,
        `${name}: the schedule covers every event`,
      );
    }
  });

  it("McDohl's Black Shadow in round 2 reads the real cast's 81 words, certain", async () => {
    const { heap, battle, rng } = await start();
    rng.raw = 0xc8dff797;
    battle.playTurn(Array(6).fill(DEFEND));
    /** @type {any} */
    let read = null;
    const predict = heap.predictSoulEater.bind(heap);
    heap.predictSoulEater = (/** @type {'BlackShadow' | 'Hell'} */ spell) =>
      (read = predict(spell));
    rng.raw = 0x6a2d97b4;
    battle.playTurn([DEFEND, DEFEND, DEFEND, { type: ACTION_TYPES.RUNE, slot: 1 }, DEFEND, DEFEND]);
    assert.ok(read, 'the cast read its words from the heap');
    assert.strictEqual(read.structPtr, Number(REAL_CAST.ctx));
    assert.deepStrictEqual(
      Array.from(read.scale, (w) => w >>> 0),
      REAL_CAST.scale,
    );
    assert.deepStrictEqual(Array.from(read.residual), REAL_CAST.posXLow12);
    assert.strictEqual(read.scaleAccumInit, REAL_CAST.scaleAccum);
    assert.strictEqual(read.unknownWords, 0);
    assert.strictEqual(heap.uncertainCasts, 0);
  });
});
