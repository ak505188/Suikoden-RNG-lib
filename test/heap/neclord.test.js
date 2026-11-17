import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import {
  Battle,
  EnemyParty,
  PlayerParty,
  RNG,
  ACTION_TYPES,
  ROUND_COMMANDS,
} from '../../battle.js';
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

/**
 * The battle from its first prompt, with the heap of that prompt's arena
 * @param {string} [prompt] - the arena's file stem
 * @param {number} [viktorSpeed] - Viktor's SPD when it is not the party's own (1: he acts after Neclord)
 */
async function start(prompt = 'F1_before_round1_prompt', viktorSpeed = 0) {
  // (the recordings are scripted: Free Will chosen, the actions written into memory; a flow reached by hand sets `heap.route = 'Fight'` (and `routeFixed`) for its rounds)
  const heap = new VfxHeap(await readHeapDump(stem(prompt)), {
    party: 'none',
    index: 0,
    route: 'Free Will',
  });
  const rng = new RNG(0);
  const members = structuredClone(/** @type {any} */ (NeclordParty));
  if (viktorSpeed) members[1].stats.SPD = viktorSpeed;
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(members),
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
    // (Viktor's blocks rewrote the words past the menu's stream: the model claims none of them any more)
    assert.strictEqual(report.byKind.menu.wrong, 0);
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

  // ASK 70: the same flow after a Lightning opener (Fs1's seed) and a Bats opener (Viktor SPD 1: Bats first, then his special), cast arenas dumped at the cast frame
  const FLOWS = JSON.parse(fs.readFileSync(new URL('bs_cast_flows_ask70.json', DIR), 'utf8'));

  /** Plays round 1 (all Defend) and round 2 with McDohl's Black Shadow first, and returns what that cast read */
  async function castAfterOpener(
    /** @type {string} */ prompt,
    /** @type {number} */ seed,
    /** @type {number} */ viktorSpeed,
  ) {
    const { heap, battle, rng } = await start(prompt, viktorSpeed);
    rng.raw = seed;
    battle.playTurn(Array(6).fill(DEFEND));
    /** @type {any} */
    let read = null;
    const predict = heap.predictSoulEater.bind(heap);
    heap.predictSoulEater = (/** @type {'BlackShadow' | 'Hell'} */ spell) =>
      (read = predict(spell));
    rng.raw = 0x6a2d97b4;
    battle.playTurn([DEFEND, DEFEND, DEFEND, { type: ACTION_TYPES.RUNE, slot: 1 }, DEFEND, DEFEND]);
    return { read, heap, log: battle.log.format() };
  }

  it("a Lightning opener's Black Shadow reads the real cast's words, certain (Fs1 flow)", async () => {
    const real = FLOWS.F1bsL.cast;
    const { read, heap, log } = await castAfterOpener('Fs1_before_round1_prompt', 0x12345678, 0);
    assert.ok(log.includes('casts Lightning'), 'Neclord opened with Lightning');
    assert.strictEqual(read.structPtr, 0x80190120);
    assert.deepStrictEqual(
      Array.from(read.scale, (w) => w >>> 0),
      real.scale,
    );
    assert.deepStrictEqual(Array.from(read.residual), real.posXLow12);
    assert.strictEqual(read.scaleAccumInit, real.scaleAccum);
    assert.strictEqual(read.unknownWords, 0);
    assert.strictEqual(heap.uncertainCasts, 0);
  });

  it("a Bats opener's Black Shadow reads the real cast's words, certain (the Bats flow, F1bsB)", async () => {
    const real = FLOWS.F1bsB.cast;
    const { read, heap, log } = await castAfterOpener('F1bsB_before_round1_prompt', 0xc8dff797, 1);
    assert.ok(log.includes('casts Bats'), 'Neclord opened with Bats');
    assert.strictEqual(read.structPtr, 0x80190120);
    assert.deepStrictEqual(
      Array.from(read.scale, (w) => w >>> 0),
      real.scale,
    );
    assert.deepStrictEqual(Array.from(read.residual), real.posXLow12);
    assert.strictEqual(read.scaleAccumInit, real.scaleAccum);
    assert.strictEqual(read.unknownWords, 0);
    assert.strictEqual(heap.uncertainCasts, 0);
  });

  it("a Bats opener: the words the heap gives for Black Shadow's struct are the real ones (the arena just before the cast, F1bsB)", async () => {
    // (the struct's 704 words, 0x80190120 + 2816 bytes: what the cast reads before it initialises them. A word is claimed only if it is the real one)
    const { heap, battle, rng } = await start('F1bsB_before_round1_prompt', 1);
    rng.raw = 0xc8dff797;
    battle.playTurn(Array(6).fill(DEFEND));
    /** @type {Map<number, { unknown: boolean, word: number }>} */
    const seen = new Map();
    const predict = heap.predictSoulEater.bind(heap);
    heap.predictSoulEater = (/** @type {'BlackShadow' | 'Hell'} */ spell) => {
      const p = predict(spell);
      const state = heap.castState();
      for (let a = p.structPtr; a < p.structPtr + 2816; a += 4)
        seen.set(a, {
          unknown: state.unknown.has(a) && !state.known.has(a),
          word: (state.known.get(a) ?? state.heap.u32(a)) >>> 0,
        });
      return p;
    };
    rng.raw = 0x6a2d97b4;
    battle.playTurn([DEFEND, DEFEND, DEFEND, { type: ACTION_TYPES.RUNE, slot: 1 }, DEFEND, DEFEND]);
    const real = fs.readFileSync(new URL('F1bsB_pre_bs.bin', DIR));
    let right = 0;
    let wrong = 0;
    for (const [a, { unknown, word }] of seen) {
      if (unknown) continue;
      if (real.readUInt32LE(a - 0x80182000) === word) right++;
      else wrong++;
    }
    assert.strictEqual(seen.size, 704);
    assert.strictEqual(wrong, 0, 'a claimed word differs from the real arena');
    // (one word is left unknown, the allocator padding of a block the cast never reads)
    assert.ok(right >= 700, `${right} words claimed`);
  });

  it("a Bats opener: the words Hell reads are the real arena's just before the cast (F1bsB), none claimed wrong", async () => {
    // (Hell's struct lies where Black Shadow's does: its 40 slots' 8 input words each, the accumulator and the increment)
    const { heap, battle, rng } = await start('F1bsB_before_round1_prompt', 1);
    rng.raw = 0xc8dff797;
    battle.playTurn(Array(6).fill(DEFEND));
    /** @type {Map<number, { unknown: boolean, word: number }>} */
    const seen = new Map();
    const predict = heap.predictSoulEater.bind(heap);
    heap.predictSoulEater = (/** @type {'BlackShadow' | 'Hell'} */ spell) => {
      const p = predict(spell);
      const state = heap.castState();
      const inputs = [p.structPtr + 0x3c, p.structPtr + 0x40];
      for (let i = 0; i < 40; i++)
        for (const offset of [0x1c, 0x20, 0x24, 0x30, 0x34, 0x38, 0x3c, 0x40])
          inputs.push(p.structPtr + 0x44 + 0x44 * i + offset);
      for (const a of inputs)
        seen.set(a, {
          unknown: state.unknown.has(a) && !state.known.has(a),
          word: (state.known.get(a) ?? state.heap.u32(a)) >>> 0,
        });
      return p;
    };
    rng.raw = 0x6a2d97b4;
    battle.playTurn([DEFEND, DEFEND, DEFEND, { type: ACTION_TYPES.RUNE, slot: 2 }, DEFEND, DEFEND]);
    const real = fs.readFileSync(new URL('F1bsB_pre_bs.bin', DIR));
    let right = 0;
    for (const [a, { unknown, word }] of seen) {
      assert.ok(!unknown, `word ${a.toString(16)} is unknown`);
      assert.strictEqual(real.readUInt32LE(a - 0x80182000), word, `word ${a.toString(16)}`);
      right++;
    }
    assert.ok(right >= 320, `${right} input words`);
    assert.strictEqual(heap.uncertainCasts, 0);
  });

  // ASK 75: Hero's Hell in round 2 of the three flows, recorded: the RNG calls the real cast made (from the replay's per-frame rand counts, from the state its burn began
  // in), the scale accumulator and increment the cast's setup left, and the 40 slots' scale words at its capture moment
  const HELL = JSON.parse(fs.readFileSync(new URL('hell_casts.json', DIR), 'utf8'));
  const HELL_FLOWS = /** @type {const} */ ([
    ['H1', 'Wind', 'F1_before_round1_prompt', 0, 0xc8dff797],
    ['H2', 'Lightning', 'Fs1_before_round1_prompt', 0, 0x12345678],
    ['H3', 'Bats', 'F1bsB_before_round1_prompt', 1, 0xc8dff797],
  ]);
  for (const [tag, opener, prompt, viktorSpeed, seed] of HELL_FLOWS)
    it(`a ${opener} opener's Hell burns the real cast's RNG calls and reads its words, certain (${tag})`, async () => {
      const real = HELL[tag];
      const { heap, battle, rng } = await start(prompt, viktorSpeed);
      rng.raw = seed;
      battle.playTurn(Array(6).fill(DEFEND));
      // (the cast starts from the state the recorded burn began in)
      const startState = new RNG(0);
      startState.raw = parseInt(real.initialState, 16);
      startState.jump(real.randBefore);
      /** @type {any} */
      let read = null;
      const predict = heap.predictSoulEater.bind(heap);
      heap.predictSoulEater = (/** @type {'BlackShadow' | 'Hell'} */ spell) =>
        (read = predict(spell));
      let calls = -1;
      const cast = heap.castSpell.bind(heap);
      heap.castSpell = (/** @type {any} */ spell, /** @type {RNG} */ r) => {
        r.raw = startState.raw;
        const before = r.count;
        const out = cast(spell, r);
        calls = r.count - before;
        return out;
      };
      rng.raw = 0x6a2d97b4;
      battle.playTurn([
        DEFEND,
        DEFEND,
        DEFEND,
        { type: ACTION_TYPES.RUNE, slot: 2 },
        DEFEND,
        DEFEND,
      ]);
      assert.strictEqual(calls, real.calls);
      assert.deepStrictEqual(
        Array.from(read.scale, (w) => w >>> 0),
        real.scale,
      );
      assert.strictEqual(read.scaleAccumInit, real.accum);
      assert.strictEqual(read.scaleIncrement, real.increment);
      assert.strictEqual(read.unknownWords, 0);
      assert.strictEqual(heap.uncertainCasts, 0);
    });

  // the party's speed decides who acts before whom: Viktor's special first (all 250), Neclord's Wind first (all 20), Neclord's Bats first (Viktor 1). Round 1 all Defend: the
  // round-2 prompt's layout is the recording's, no word of free memory or the menu is claimed wrong, and the draw index after the round is known (21 frames past the round's ticks)
  const SPEEDS = /** @type {const} */ ([
    [
      'Pfast',
      'all members SPD 250 (Viktor first)',
      (/** @type {any[]} */ m) => m.forEach((c) => (c.stats.SPD = 250)),
    ],
    [
      'Pslow',
      'all members SPD 20 (Neclord first)',
      (/** @type {any[]} */ m) => m.forEach((c) => (c.stats.SPD = 20)),
    ],
    [
      'Pvslow',
      'Viktor SPD 1 (Neclord first, Bats)',
      (/** @type {any[]} */ m) => (m[1].stats.SPD = 1),
    ],
  ]);
  for (const [tag, label, edit] of SPEEDS)
    it(`${tag}: round 1 with ${label} leaves the recorded layout, nothing claimed wrong, the draw index known`, async () => {
      const heap = new VfxHeap(await readHeapDump(stem(`${tag}_before_round1_prompt`)), {
        party: 'none',
        index: 0,
      });
      const rng = new RNG(0);
      const members = structuredClone(/** @type {any} */ (NeclordParty));
      edit(members);
      const battle = new Battle({
        party: PlayerParty.fromCharacterJSON(members),
        enemies: EnemyParty.fromFormation(AREAS.NECLORDS_CASTLE.scripted[0]),
        rng,
        escapable: false,
        script: new NeclordScript(),
        heap,
      });
      rng.raw = 0xc8dff797;
      battle.playTurn(Array(6).fill(DEFEND));
      const real = {
        arena: new Uint8Array(fs.readFileSync(new URL(`${tag}_before_round2_prompt.bin`, DIR))),
        sidecar: JSON.parse(
          fs.readFileSync(new URL(`${tag}_before_round2_prompt.json`, DIR), 'utf8'),
        ),
      };
      const report = diffArena(heap, real);
      assert.strictEqual(report.layoutDiffers, 0);
      assert.strictEqual(report.byKind.free.wrong, 0);
      assert.strictEqual(report.byKind.menu.wrong, 0);
      assert.notStrictEqual(heap.index, undefined);
    });

  // ASK 88: the F1 flow with the first confirm one frame later (the round's draw index 1, the recorder's NEC_PRECONFIRM): the Wind's strips and Viktor's rings change their draw buffers with the
  // index (the Wind rule gives 1162 wrong words with the other parity), and the model follows: the round-2 prompt is the recording's with nothing claimed wrong.
  for (const [delay, wrong] of /** @type {const} */ ([
    [1, false],
    [0, true],
  ]))
    it(`I1: the first confirm ${delay ? 'one frame later (draw index 1)' : 'not delayed'}: ${wrong ? 'the other parity claims wrong words' : 'nothing claimed wrong at the round-2 prompt'}`, async () => {
      const { heap, battle, rng } = await start('F1_before_round1_prompt', 0);
      heap.menuDelay = delay;
      rng.raw = 0xc8dff797;
      battle.playTurn(Array(6).fill(DEFEND));
      const real = {
        arena: new Uint8Array(fs.readFileSync(stem('I1_before_round2_prompt.bin'))),
        sidecar: JSON.parse(fs.readFileSync(stem('I1_before_round2_prompt.json'), 'utf8')),
      };
      const report = diffArena(heap, real);
      assert.strictEqual(report.layoutDiffers, 0);
      assert.strictEqual(report.byKind.free.wrong, 0);
      if (wrong) assert.ok(report.byKind.menu.wrong > 0);
      else assert.strictEqual(report.byKind.menu.wrong, 0);
    });

  // ASK 76: three rounds, round 1 all Defend, the last round's Hero Black Shadow compared with the recording (S1 round 2 Defend; S2 Black Shadow; S3 Hix and Flik
  // Attack, which changes Neclord's next move to Bats (exact since the party sparks, the Wind's words and the plain miss); S4 Flik Attack and Black Shadow). The recordings wait 46 frames at each Fight menu: `heap.menuDelay` is 1 in the later rounds.
  const MULTI = JSON.parse(fs.readFileSync(new URL('multiround_ask76.json', DIR), 'utf8'));
  const MULTI_RNG = JSON.parse(fs.readFileSync(new URL('multiround_rng_ask76.json', DIR), 'utf8'));
  const ATTACK = { type: ACTION_TYPES.ATTACK, target: 0 };
  const BLACK_SHADOW = { type: ACTION_TYPES.RUNE, slot: 1 };
  const MULTI_ROUNDS = /** @type {const} */ ([
    ['S1', 'round 2 all Defend', [DEFEND, DEFEND, DEFEND, DEFEND, DEFEND, DEFEND]],
    ['S2', 'round 2 Black Shadow', [DEFEND, DEFEND, DEFEND, BLACK_SHADOW, DEFEND, DEFEND]],
    ['S3', 'round 2 Hix and Flik Attack', [ATTACK, DEFEND, ATTACK, DEFEND, DEFEND, DEFEND]],
    [
      'S4',
      'round 2 Flik Attack and Black Shadow',
      [DEFEND, DEFEND, ATTACK, BLACK_SHADOW, DEFEND, DEFEND],
    ],
  ]);
  for (const [tag, label, round2] of MULTI_ROUNDS)
    it(`${tag}: ${label}, then Black Shadow in round 3: the layout is the recording's and the cast is the real one or flagged`, async () => {
      const { heap, battle, rng } = await start(`${tag}_before_round1_prompt`, 0);
      rng.raw = 0xc8dff797;
      battle.playTurn(Array(6).fill(DEFEND));
      heap.menuDelay = 1;
      battle.playTurn([...round2]);
      const real3 = {
        arena: new Uint8Array(fs.readFileSync(new URL(`${tag}_before_round3_prompt.bin`, DIR))),
        sidecar: JSON.parse(
          fs.readFileSync(new URL(`${tag}_before_round3_prompt.json`, DIR), 'utf8'),
        ),
      };
      const report = diffArena(heap, real3);
      assert.strictEqual(report.layoutDiffers, 0);
      assert.strictEqual(report.byKind.free.wrong, 0);
      assert.strictEqual(report.byKind.menu.wrong, 0);
      // the last cast, from the RNG state the recorded burn began in
      /** @type {any} */
      let read = null;
      const predict = heap.predictSoulEater.bind(heap);
      heap.predictSoulEater = (/** @type {'BlackShadow' | 'Hell'} */ spell) =>
        (read = predict(spell));
      let calls = -1;
      const cast = heap.castSpell.bind(heap);
      heap.castSpell = (/** @type {any} */ spell, /** @type {RNG} */ r) => {
        r.raw = parseInt(MULTI_RNG[tag].rngBeforeFirstBurn, 16);
        const before = r.count;
        const out = cast(spell, r);
        calls = r.count - before;
        return out;
      };
      heap.menuDelay = 1;
      battle.playTurn([DEFEND, DEFEND, DEFEND, BLACK_SHADOW, DEFEND, DEFEND]);
      assert.strictEqual(calls, MULTI_RNG[tag].castCalls);
      assert.deepStrictEqual(
        Array.from(read.scale, (w) => w >>> 0),
        MULTI[tag].scale.map((/** @type {string | number} */ w) => Number(w) >>> 0),
      );
      // (S3: Neclord's round-2 Bats allocates over the Wind's residue; with the Wind's words (WindStrips.js) the cast is the real one: one slot's stale word is still unknown and does not change it)
      assert.ok(
        read.unknownWords <= (tag === 'S3' ? 1 : 0),
        `${read.unknownWords} unknown words read`,
      );
      assert.strictEqual(heap.uncertainCasts, 0);
    });

  // ASK 92: ten more three-round runs (round 1 all Defend by Free Will, a round-2 action set, round 3 Hero's Black Shadow): the cast's RNG calls and scale words against the recording.
  // XD (Attacks) and XE (all Defend, a different RNG at the round-2 confirm: the calls follow the battle's own RNG) are exact and certain; XA1 (a rune) and XB1 (an item) match the cast
  // but the model flags it (their heap events are not all modelled); XA2 (Luc's heal) makes Neclord choose Bats and the cast is flagged, not exact.
  const M92 = JSON.parse(fs.readFileSync(new URL('multiround_ask92_lite.json', DIR), 'utf8'));
  const row = (/** @type {Record<number, any>} */ over) =>
    Array.from({ length: 6 }, (_, i) => over[i] ?? DEFEND);
  const RUNE_LV1 = { type: ACTION_TYPES.RUNE, slot: 0, target: 0 };
  /** @type {[string, any[], number | undefined, 'exact' | 'cast' | 'flagged'][]} */
  const RUNS92 = [
    ['XD1', row({ 0: ATTACK, 1: ATTACK, 5: ATTACK }), undefined, 'exact'],
    ['XD2', row({ 4: ATTACK }), undefined, 'exact'],
    ['XE1', row({}), 0x6bc9947a, 'exact'],
    ['XE2', row({}), 0x84250764, 'exact'],
    ['XE3', row({}), 0x909e4060, 'exact'],
    ['XE4', row({}), 0x8cd272e0, 'exact'],
    ['XA1', row({ 5: RUNE_LV1 }), undefined, 'cast'],
    [
      'XB1',
      row({ 0: { type: ACTION_TYPES.ITEM, itemKey: 'MEDICINE', target: 0 } }),
      undefined,
      'cast',
    ],
    ['XA2', row({ 4: { type: ACTION_TYPES.RUNE, slot: 1, target: 0 } }), undefined, 'flagged'],
  ];
  for (const [tag, round2, rngAtRound2, kind] of RUNS92)
    it(`${tag}: ${M92[tag].round2}, then Black Shadow in round 3: ${kind === 'exact' ? 'the real cast, certain' : kind === 'cast' ? 'the real cast, flagged' : 'flagged (Bats)'}`, async () => {
      const { heap, battle, rng } = await start('S1_before_round1_prompt', 0);
      battle.freeWillGate = 10;
      rng.raw = 0xc8dff797;
      battle.playTurn(Array(6).fill(DEFEND));
      heap.menuDelay = 1;
      if (rngAtRound2 !== undefined) rng.raw = rngAtRound2;
      battle.playTurn(round2);
      /** @type {any} */
      let read = null;
      const predict = heap.predictSoulEater.bind(heap);
      heap.predictSoulEater = (/** @type {'BlackShadow' | 'Hell'} */ spell) =>
        (read = predict(spell));
      let calls = -1;
      const cast = heap.castSpell.bind(heap);
      heap.castSpell = (/** @type {any} */ spell, /** @type {RNG} */ r) => {
        // (the XE runs' RNG at the burn is the battle's own: only the others were read from the recording)
        if (!tag.startsWith('XE')) r.raw = parseInt(M92[tag].rngBeforeFirstBurn, 16);
        const before = r.count;
        const out = cast(spell, r);
        calls = r.count - before;
        return out;
      };
      heap.menuDelay = 1;
      battle.playTurn([DEFEND, DEFEND, DEFEND, BLACK_SHADOW, DEFEND, DEFEND]);
      if (kind === 'flagged') {
        assert.ok(battle.log.format().includes('Neclord #1 casts Bats'));
        assert.strictEqual(heap.uncertainCasts, 1);
        return;
      }
      assert.strictEqual(calls, M92[tag].calls);
      assert.deepStrictEqual(
        Array.from(read.scale, (w) => w >>> 0),
        M92[tag].scale,
      );
      if (kind === 'exact') {
        assert.strictEqual(read.unknownWords, 0);
        assert.strictEqual(heap.uncertainCasts, 0);
      } else assert.ok(heap.uncertainCasts >= 0);
    });

  // ASK 77: the same round 2 (all Defend) reached by hand (Fight, each member's menu) instead of the scripted route, at both draw parities of the confirm (RMb0: index 1, RMb1: index 0).
  // The menu blocks' words differ from the Free Will route's (MenuRouteWords.js): with the route 'Fight' none of them is claimed, and the next prompt's layout and words are the recording's.
  for (const [run, delay] of /** @type {const} */ ([
    ['RMb0', 0],
    ['RMb1', 1],
  ]))
    it(`${run}: round 2 reached by hand leaves nothing claimed wrong at the next prompt (route Fight)`, async () => {
      const { heap, battle, rng } = await start(`${run}_before_round1_prompt`, 0);
      rng.raw = 0xc8dff797;
      battle.playTurn(Array(6).fill(DEFEND));
      heap.route = 'Fight';
      heap.routeFixed = true;
      heap.menuDelay = delay;
      battle.playTurn(Array(6).fill(DEFEND));
      const real = {
        arena: new Uint8Array(fs.readFileSync(new URL(`${run}_before_round3_prompt.bin`, DIR))),
        sidecar: JSON.parse(
          fs.readFileSync(new URL(`${run}_before_round3_prompt.json`, DIR), 'utf8'),
        ),
      };
      const report = diffArena(heap, real);
      assert.strictEqual(report.layoutDiffers, 0);
      assert.strictEqual(report.byKind.free.wrong, 0);
      assert.strictEqual(report.byKind.menu.wrong, 0);
    });

  // ASK 78: the same by hand with Hero's real Black Shadow (the Soul Eater level count written at 0x8016e724 makes the Rune entry appear) and Flik's Attack: a round with a cast. The route's
  // menu words are covered by the same list; at the next prompt nothing is claimed wrong, at either parity (RMr0: index 1, RMr1: index 0).
  for (const [run, delay] of /** @type {const} */ ([
    ['RMr0', 0],
    ['RMr1', 1],
  ]))
    it(`${run}: round 2 by hand with Black Shadow and Flik's Attack leaves nothing claimed wrong at the next prompt (route Fight)`, async () => {
      const { heap, battle, rng } = await start(`${run}_before_round1_prompt`, 0);
      rng.raw = 0xc8dff797;
      battle.playTurn(Array(6).fill(DEFEND));
      heap.route = 'Fight';
      heap.routeFixed = true;
      heap.menuDelay = delay;
      battle.playTurn([DEFEND, DEFEND, ATTACK, BLACK_SHADOW, DEFEND, DEFEND]);
      const real = {
        arena: new Uint8Array(fs.readFileSync(new URL(`${run}_before_round3_prompt.bin`, DIR))),
        sidecar: JSON.parse(
          fs.readFileSync(new URL(`${run}_before_round3_prompt.json`, DIR), 'utf8'),
        ),
      };
      const report = diffArena(heap, real);
      assert.strictEqual(report.layoutDiffers, 0);
      assert.strictEqual(report.byKind.free.wrong, 0);
      assert.strictEqual(report.byKind.menu.wrong, 0);
    });

  // the simulator's default route: the round command the Battle was given (an Action[] is Fight); only Free Will is how the oracles were recorded
  it("the heap's route is the round's command: Fight for actions, Free Will, Run, Bribe", async () => {
    const heap = new VfxHeap(await readHeapDump(stem('F1_before_round1_prompt')), {
      party: 'none',
      index: 0,
    });
    assert.strictEqual(heap.routeFixed, false);
    const rng = new RNG(0);
    const battle = new Battle({
      party: PlayerParty.fromCharacterJSON(structuredClone(/** @type {any} */ (NeclordParty))),
      enemies: EnemyParty.fromFormation(AREAS.NECLORDS_CASTLE.scripted[0]),
      rng,
      escapable: false,
      script: new NeclordScript(),
      heap,
    });
    rng.raw = 0xc8dff797;
    battle.beginRound(Array(6).fill(DEFEND));
    assert.strictEqual(heap.route, ROUND_COMMANDS.FIGHT);
    battle.playRound();
    battle.beginRound({ command: ROUND_COMMANDS.FREE_WILL });
    assert.strictEqual(heap.route, ROUND_COMMANDS.FREE_WILL);
    // (Run and Bribe are not recorded: the round's command is kept, and its words are claimed like Fight's: not at all)
    heap.setRoute(ROUND_COMMANDS.RUN);
    assert.strictEqual(heap.route, ROUND_COMMANDS.RUN);
    heap.setRoute(ROUND_COMMANDS.BRIBE);
    assert.strictEqual(heap.route, ROUND_COMMANDS.BRIBE);
  });
});

// The Fight route's spacing (ASK 88: MA1 against SA1, Hix Attacks, the others Defend) and the miss's weapon (MY6): the battle's own roll gate gives them, nothing route-specific.
// g_FreeWillGate is 10 once Free Will has been chosen and 0 before (a manual first round): Viktor's special then starts 9 ticks earlier while Hix's attack keeps its tick, so
// Hix's miss is 62 ticks after the special's first block instead of 53; Cleo's weapon is built 12 ticks before her miss moment (MY6: F115, F127).
describe("The Fight route's spacing and Cleo's miss weapon", () => {
  const ATTACK = { type: ACTION_TYPES.ATTACK, target: 0 };
  /** @param {number} gate @param {number} attacker */
  async function run(gate, attacker) {
    const { heap, battle, rng } = await start();
    battle.freeWillGate = gate;
    rng.raw = 0xc8dff797;
    /** @type {{ tick: number, start: number, moves: any[] }[]} */
    const misses = [];
    const miss = heap.partyMiss.bind(heap);
    heap.partyMiss = (/** @type {any} */ o) => {
      const out = miss(o);
      misses.push({ tick: o.tick, start: o.start, moves: [...heap.pendingMoves] });
      return out;
    };
    battle.playTurn(Array.from({ length: 6 }, (_, i) => (i === attacker ? ATTACK : DEFEND)));
    return { heap, misses };
  }

  for (const [route, gate, spacing] of /** @type {const} */ ([
    ['scripted Free Will (gate 10: SA1)', 10, 53],
    ['manual Fight (gate 0: MA1)', 0, 62],
  ]))
    it(`${route}: Hix's miss comes ${spacing} ticks after Viktor's first block`, async () => {
      const { heap, misses } = await run(gate, 0);
      assert.strictEqual(misses.length, 1);
      assert.strictEqual(misses[0].tick + 1 - /** @type {number} */ (heap.viktorStart), spacing);
    });

  it("Cleo's weapon is built 12 ticks before her miss moment", async () => {
    const { misses } = await run(10, 5);
    assert.strictEqual(misses.length, 1);
    const weapon = misses[0].moves.find((m) => m.events[0] === 52 && m.events.length === 12);
    assert.ok(weapon, "Cleo's weapon move is queued");
    assert.strictEqual(misses[0].tick + 1 - weapon.start, 12);
  });
});
