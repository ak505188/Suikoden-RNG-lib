// ASK 110 check (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask110/oracle_gen): plays one party action in round r from the oracle start, then the five casts in r + 1, and counts the known words the model has wrong
// against the recorded live words. usage: FRAMES_K=109 node scripts/ask110Check.mjs <kobold2|banshee> <tag> <r>   (FRAMES_K: the Banshee move frame from the recording minus the hit frame; FRAMES_K<round> per round)
// A scratch comparison (no assertions), kept for the recipe; the result is in lib/Game/Heap/README.md 7d.1d.
import fs from 'node:fs';
import { ORACLES } from '../test/helpers/oracleManifest.js';
import { startOracle } from '../test/helpers/oracleStart.js';
import { CASTS, defend, rune } from '../test/helpers/heapScenarios.js';
import { liveList } from '../test/helpers/heapAfterMoves.js';
import { diffArena } from '../lib/Game/Heap/ArenaDiff.js';
import { RUNES } from '../lib/Game/Magic/Runes.js';
import { STATUS } from '../lib/Game/Constants.js';
import { ACTION_TYPES } from '../lib/Game/Battle/Actions.js';

const DIR =
  process.env.ASK_DIR ??
  '/home/alex/Projects/Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/ask110/oracle_gen/';
const setRune = (battle, i, id) =>
  battle.party.combatants[i].setRune(Object.values(RUNES).find((x) => x.id === id));
// tag -> { runes: {member: id}, acts: {member: action}, items }
const ACTS = {
  Drops: { runes: { 0: 3 }, acts: { 0: rune(0, 0) } },
  DropsLuc: { runes: { 0: 3 }, acts: { 0: rune(0, 3) } },
  Fog: { runes: { 0: 3 }, acts: { 0: rune(1, 0) } },
  HealWind: { runes: { 2: 4 }, acts: { 2: rune(2, 0) } },
  HealWindA: { runes: { 2: 4 }, acts: { 2: rune(2, 3) } },
  Firestorm: { runes: { 3: 2 }, acts: { 3: rune(1, 0) }, hp: true },
  Dancing: { runes: { 3: 2 }, acts: { 3: rune(2, 0) }, hp: true },
  Copper: { runes: { 4: 6 }, acts: { 4: rune(2, 0) } },
  CopperA: { runes: { 4: 6 }, acts: { 4: rune(2, 3) } },
  Yell: { runes: { 0: 7 }, acts: { 0: rune(1, 0) } },
  Scream: { runes: { 0: 7 }, acts: { 0: rune(2, 0) } },
  Quake: { runes: { 4: 6 }, acts: { 4: rune(3, 0) }, hp: true },
  ...Object.fromEntries(
    [0, 1, 2, 3, 5].map((m) => [
      `Quake${m}`,
      { runes: { [m]: 6 }, acts: { [m]: rune(3, 0) }, hp: true },
    ]),
  ),
  Medicine: { acts: { 0: { type: ACTION_TYPES.ITEM, itemKey: 'MEDICINE', target: 0 } } },
  MedicineA: { acts: { 0: { type: ACTION_TYPES.ITEM, itemKey: 'MEDICINE', target: 3 } } },
  Mega: { acts: { 0: { type: ACTION_TYPES.ITEM, itemKey: 'MEGA_MEDICINE', target: 0 } } },
  MegaA: { acts: { 0: { type: ACTION_TYPES.ITEM, itemKey: 'MEGA_MEDICINE', target: 3 } } },
  Needle: { acts: { 0: { type: ACTION_TYPES.ITEM, itemKey: 'NEEDLE', target: 0 } } },
  NeedleA: { acts: { 0: { type: ACTION_TYPES.ITEM, itemKey: 'NEEDLE', target: 3 } } },
  control: { acts: {} },
};
const parseLive = (file) => {
  const rows = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^(?:\[.*?\]\s*)?(\w+) seed (\w+) \| (.*)$/);
    if (m) ((rows[m[1]] ??= {})[m[2]] ??= []).push(m[3]);
  }
  const hex = (s) => s.split(',').map((x) => parseInt(x, 16) >>> 0);
  const out = {};
  for (const [spell, bySeed] of Object.entries(rows))
    for (const [seed, lines] of Object.entries(bySeed)) {
      const calls = Number(lines[0].match(/rand calls real (\d+)/)?.[1]);
      const stale = lines.find((l) => l.startsWith('live stale'));
      (out[spell] ??= {})[seed] = stale
        ? {
            calls,
            posX: hex(stale.match(/posX low12 ([0-9a-f,]+)/)[1]),
            scale: hex(stale.match(/live stale scale ([0-9a-f,]+)/)[1]),
          }
        : { calls, words: hex(lines[0].match(/live ([0-9a-f,]+) \|/)[1]) };
    }
  return out;
};
if (process.env.BANSHEE_SHIFT) {
  const { ENEMY_MOVES } = await import('../lib/Game/Battle/EnemyAI.js');
  const held = ENEMY_MOVES.BANSHEE_SPECIAL.held;
  for (const k of ['damage', 'end', 'free']) held[k] += Number(process.env.BANSHEE_SHIFT);
}
if (process.env.SHOW_HITS) {
  const { ENEMY_MOVES } = await import('../lib/Game/Battle/EnemyAI.js');
  const move = ENEMY_MOVES.BANSHEE_SPECIAL;
  const apply = move.apply;
  move.apply = (enemy, ctx) => {
    console.error('BANSHEE_APPLY', ctx.battle.turn.tick);
    return apply(enemy, ctx);
  };
}
const [name, tag, rstr = '1'] = process.argv.slice(2);
const r = Number(rstr);
const oracle = {
  ...ORACLES.find((o) => o.name === name && !o.fast),
  ...(process.env.UNTIMED ? { timed: false } : {}),
};
const act = ACTS[tag];
const liveFile = `${DIR}heap_after_move_words_${name}-${tag}_L-fire-slow_cast_r${r + 1}.txt`;
// (SHOW_HITS / SHOW_TICKS only read the battle's timings: the control's file stands in when the tag's is missing)
const live = parseLive(
  !fs.existsSync(liveFile) && (process.env.SHOW_HITS || process.env.SHOW_TICKS)
    ? `${DIR}heap_after_move_words_${name}-control_L-fire-slow_cast_r${r + 1}.txt`
    : liveFile,
);
const results = [];
for (const spell of ['FlamingArrow', 'Explosion', 'Thor', 'BlackShadow', 'Hell']) {
  for (const seed of Object.keys(live[spell] ?? {})) {
    const { heap, battle, rng, round } = startOracle(oracle, seed);
    const original = {};
    if (process.env.FRAMES_K) {
      const text = fs.readFileSync(
        `${DIR}heap_after_move_words_${name}-${tag}_L-fire-slow_cast_r${r + 1}.txt`,
        'utf8',
      );
      const frames = {};
      for (const line of text.split('\n')) {
        const mm = line.match(/^\[\w+ moves (.*?)\] \w+ seed (\w+)/);
        if (!mm || mm[2] !== seed) continue;
        for (const x of mm[1].matchAll(/r(\d+)=\w+\((\d+)f/g)) frames[Number(x[1])] = Number(x[2]);
        break;
      }
      battle.timingEvents = () =>
        frames[round.n]
          ? {
              hit:
                frames[round.n] -
                Number(process.env[`FRAMES_K${round.n}`] ?? process.env.FRAMES_K) -
                2,
            }
          : undefined;
    }
    let calls = -1,
      pred = null,
      on = false;
    for (const method of ['castSpell', 'castFlamingArrow']) {
      const o = heap[method].bind(heap);
      heap[method] = (...a) => {
        const rr = a[a.length - 1];
        const b = rr.count;
        const res = o(...a);
        if (on) calls = rr.count - b;
        return res;
      };
    }
    for (const method of ['predictParticles', 'predictSoulEater']) {
      const o = heap[method].bind(heap);
      heap[method] = (...a) => {
        const res = o(...a);
        if (on) pred = res;
        return res;
      };
    }
    for (let k = 1; k <= r + 1; k++) {
      round.n = k;
      const casting = k === r + 1;
      const acting = k === r;
      const casters = new Set([
        3,
        ...Object.keys(CASTS[spell].acts).map(Number),
        ...Object.keys(CASTS[spell].runes).map(Number),
      ]);
      battle.party.combatants.slice(0, 6).forEach((c, i) => {
        if (c.HP > 0) c.HP = c.stats.HP - 1;
        if ((casting && casters.has(i)) || (acting && act.runes?.[i]))
          c.status[STATUS.SILENCE] = false;
      });
      const actions = Array(6).fill(defend);
      if (acting) {
        if (act.hp)
          for (const e of battle.enemies.combatants) {
            e.HP = 30000;
          }
        for (const [i, id] of Object.entries(act.runes ?? {})) setRune(battle, Number(i), id);
        for (const [i, a] of Object.entries(act.acts)) {
          if (a.itemKey) battle.party.combatants[Number(i)].inventory.add(a.itemKey, 5);
          actions[Number(i)] = a;
        }
      }
      if (casting) {
        if (spell !== 'Thor') setRune(battle, 3, 2);
        for (const [i, id] of Object.entries(CASTS[spell].runes)) setRune(battle, Number(i), id);
        for (const [i, a] of Object.entries(CASTS[spell].acts)) actions[Number(i)] = a;
        on = true;
      }
      if (process.env.SHOW_CURES && acting) {
        const orig = heap.statusCured.bind(heap);
        heap.statusCured = (m, n, when) => {
          console.error(
            'CURE',
            tag,
            seed,
            'member',
            m,
            'n',
            n,
            'tick',
            when.tick,
            'exact',
            !!when.exact,
          );
          orig(m, n, when);
        };
      }
      if (acting && process.env.MENU_EXTRA) heap.menuDelay += Number(process.env.MENU_EXTRA);
      if (process.env.SHOW_STATUS)
        console.error(
          'STATUS',
          tag,
          seed,
          'round',
          k,
          battle.party.combatants
            .map(
              (c) =>
                Object.entries(c.status)
                  .filter(([, v]) => v)
                  .map(([n]) => n)
                  .join('+') || '-',
            )
            .join(' '),
        );
      rng.raw = (parseInt(seed, 16) + k) >>> 0;
      battle.playTurn(actions);
      if (process.env.DIFF_ARENA && acting) {
        const stem = `${DIR}${name}-${tag}_L-fire-slow_${seed}_r${r + 1}_prompt`;
        const report = diffArena(heap, {
          arena: new Uint8Array(fs.readFileSync(`${stem}.bin`)),
          sidecar: JSON.parse(fs.readFileSync(`${stem}.json`, 'utf8')),
        });
        console.error(
          'ARENA',
          tag,
          seed,
          'layoutDiffers',
          report.layoutDiffers,
          'freeWrong',
          report.byKind.free.wrong,
          'freeGap',
          report.byKind.free.gap,
          'menuWrong',
          report.byKind.menu.wrong,
        );
      }
      if (process.env.SHOW_IDX)
        console.error(
          'IDX',
          tag,
          seed,
          'round',
          k,
          'tick',
          battle.turn.tick,
          'index',
          heap.index,
          'idx0',
          heap.idx0,
        );
      if (process.env.SHOW_TICKS && acting)
        console.error('TICKS', tag, seed, battle.turn.tick + 23);
    }
    const want = live[spell][seed];
    let wrong = 0,
      flagged = 0,
      n = 0;
    if (pred) {
      const liveL = liveList(want);
      const words = pred.staleResidual
        ? [...pred.staleResidual, ...pred.staleScale]
        : pred.residual;
      const flags = pred.staleResidual
        ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
        : pred.unknown;
      words.forEach((w, i) => {
        n++;
        if (flags[i]) flagged++;
        else if (w !== liveL[i]) wrong++;
      });
    }
    results.push({
      spell,
      seed,
      wrong,
      flagged,
      n,
      uncertain: heap.uncertainCasts,
      callsOk: calls === want.calls,
      calls,
      real: want.calls,
    });
  }
}
for (const x of results)
  console.log(
    name,
    tag,
    r,
    x.spell,
    x.seed,
    'wrong',
    x.wrong,
    'flagged',
    x.flagged + '/' + x.n,
    'uncertain',
    x.uncertain,
    'calls',
    x.calls,
    'real',
    x.real,
  );
