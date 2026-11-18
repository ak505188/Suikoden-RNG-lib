// ASK 124 check (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask124/oracle_gen): cures and deaths of members with a status icon. Party L-fire-slow, round 1 everyone Defends (the monster's
// first move gives icons at the recorded seed), the action in round 2 (or 3 for the deaths), the five casts the round after. Compares the arena at the cast round's prompt (ArenaDiff), the round's
// length in ticks and the casts' known words and RNG counts with the recording's.
// usage: node scripts/ask124Check.mjs <tag e.g. WaterOfKindness | RainOfKindness | MotherOcean | ShiningWindRig | Antitoxin | Needle | DeathYell>
// env: ARENA=1 prints the arena comparison, CASTS=1 the casts, CURES=1 the cures the heap hears of, STATUS=1 the members' statuses after each round, UNKNOWN=1 the flagged casts
// A scratch comparison (no assertions); the result is in lib/Game/Heap/README.md 7d.1f.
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
  '/home/alex/Projects/Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/ask124/oracle_gen/';
const item = (itemKey, target) => ({ type: ACTION_TYPES.ITEM, itemKey, target });
const BANSHEE = { monster: 'banshee', seed: '78dde6c4', arena: '9e3779b1' };
// the party's members: 0 McDohl, 1 Viktor, 2 Flik, 3 Luc, 4 Tengaar, 5 Hellion (the Banshee silences 4 and 5 in round 1 at this seed)
const SCENARIOS = {
  control: { ...BANSHEE, round: 2, acts: {} },
  WaterOfKindness: { ...BANSHEE, round: 2, runes: { 0: 3 }, acts: { 0: rune(2) } },
  RainOfKindness: { ...BANSHEE, round: 2, runes: { 0: 3 }, acts: { 0: rune(3) } },
  MotherOcean: { ...BANSHEE, round: 2, runes: { 0: 28 }, acts: { 0: rune(3) } },
  ShiningWindRig: { ...BANSHEE, round: 2, runes: { 2: 29 }, acts: { 2: rune(3) }, bigHp: true },
  Thor: {
    ...BANSHEE,
    round: 2,
    runes: { 0: 5, 3: 3 },
    acts: { 0: rune(3), 3: rune(3) },
    bigHp: true,
  },
  WaterDragon: {
    ...BANSHEE,
    round: 2,
    runes: { 1: 4, 3: 3 },
    acts: { 1: rune(3), 3: rune(3) },
    bigHp: true,
  },
  oannesControl: { monster: 'oannes', seed: '78dde6c4', arena: '3c6ef362', round: 2, acts: {} },
  hollyControl: { monster: 'holly_fairy', seed: '6a99b44c', arena: '3c6ef362', round: 2, acts: {} },
  Antitoxin: {
    monster: 'oannes',
    seed: '78dde6c4',
    arena: '3c6ef362',
    round: 2,
    acts: { 0: item('ANTITOXIN', 2) },
  },
  AntitoxinNoStatus: {
    monster: 'oannes',
    seed: '78dde6c4',
    arena: '3c6ef362',
    round: 2,
    acts: { 0: item('ANTITOXIN', 1) },
  },
  Needle: {
    monster: 'holly_fairy',
    seed: '6a99b44c',
    arena: '3c6ef362',
    round: 2,
    acts: { 3: item('NEEDLE', 0) },
  },
  NeedleNoStatus: {
    monster: 'holly_fairy',
    seed: '6a99b44c',
    arena: '3c6ef362',
    round: 2,
    acts: { 3: item('NEEDLE', 1) },
  },
  NeedleNoStatus3: {
    monster: 'holly_fairy',
    seed: '6a99b44c',
    arena: '3c6ef362',
    round: 2,
    acts: { 3: item('NEEDLE', 2) },
  },
  // the deaths: Tengaar's HP is 1 at the start of round 2 and the Banshee's Special kills him; round 3 has the action (a revive or Defend), the casts follow in round 4
  DeathOnly: { ...BANSHEE, round: 3, hp1: 4, acts: {} },
  DeathYell: { ...BANSHEE, round: 3, hp1: 4, runes: { 0: 7 }, acts: { 0: rune(1, 4) } },
  DeathScream: { ...BANSHEE, round: 3, hp1: 4, runes: { 0: 7 }, acts: { 0: rune(2) } },
  DeathMotherOcean: { ...BANSHEE, round: 3, hp1: 4, runes: { 0: 28 }, acts: { 0: rune(3) } },
  DeathThor: {
    ...BANSHEE,
    round: 3,
    hp1: 4,
    runes: { 0: 5, 3: 3 },
    acts: { 0: rune(3), 3: rune(3) },
    bigHp: true,
  },
  DeathWaterDragon: {
    ...BANSHEE,
    round: 3,
    hp1: 4,
    runes: { 1: 4, 3: 3 },
    acts: { 1: rune(3), 3: rune(3) },
    bigHp: true,
  },
};
const setRune = (battle, i, id) =>
  battle.party.combatants[i].setRune(Object.values(RUNES).find((x) => x.id === id));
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

const tag = process.argv[2];
const sc = SCENARIOS[tag];
if (!sc) throw new Error(`no scenario ${tag}`);
const name = sc.monster === 'banshee' ? 'banshee' : sc.monster.replace('_', '');
const fileTag = tag.endsWith('Control') ? 'control' : tag;
const stemOf = (r) => `${DIR}${name}-${fileTag}_L-fire-slow_${sc.seed}_r${r}_prompt`;
const live = parseLive(
  `${DIR}heap_after_move_words_${name}-${fileTag}_L-fire-slow_cast_r${sc.round + 1}.txt`,
);
const oracle = { ...ORACLES.find((o) => o.name === sc.monster && !o.fast), timed: false };

const SPELLS = ['FlamingArrow', 'Explosion', 'Thor', 'BlackShadow', 'Hell'];
for (const spell of SPELLS) {
  if (!live[spell]?.[sc.seed]) continue;
  if (process.env.SPELL && process.env.SPELL !== spell) continue;
  const { heap, battle, rng } = startOracle(oracle, sc.arena);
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
  if (process.env.CURES) {
    const orig = heap.statusCured.bind(heap);
    heap.statusCured = (m, n, when) => {
      if (spell === 'FlamingArrow')
        console.error('CURE member', m, 'n', n, 'tick', when.tick, 'exact', !!when.exact);
      orig(m, n, when);
    };
  }
  if (process.env.TAINTSTACK && spell === 'FlamingArrow') {
    const add = heap.tainted.add.bind(heap.tainted);
    let shown = 0;
    heap.tainted.add = (x) => {
      if (shown++ < 1)
        console.error('TAINT', x, new Error().stack.split('\n').slice(2, 7).join('\n'));
      return add(x);
    };
  }
  let roundTicks = 0;
  const casting = sc.round + 1;
  for (let k = 1; k <= casting; k++) {
    const acting = k === sc.round;
    const casters = new Set([
      3,
      ...Object.keys(CASTS[spell].acts).map(Number),
      ...Object.keys(CASTS[spell].runes).map(Number),
    ]);
    battle.party.combatants.slice(0, 6).forEach((c, i) => {
      if (c.HP > 0 && !(sc.hp1 !== undefined && k === 2 && i === sc.hp1)) c.HP = c.stats.HP - 1;
      if (sc.hp1 !== undefined && k === 2 && i === sc.hp1) c.HP = 1;
      if ((k === casting && casters.has(i)) || (acting && sc.runes?.[i]))
        c.status[STATUS.SILENCE] = false;
    });
    const actions = Array(6).fill(defend);
    if (acting) {
      if (sc.bigHp) for (const e of battle.enemies.combatants) e.HP = 30000;
      for (const [i, id] of Object.entries(sc.runes ?? {})) {
        setRune(battle, Number(i), id);
        battle.party.combatants[Number(i)].MP = [9, 9, 9, 9];
      }
      for (const [i, a] of Object.entries(sc.acts)) {
        if (a.itemKey) battle.party.combatants[Number(i)].inventory.add(a.itemKey, 5);
        actions[Number(i)] = a;
      }
    }
    if (k === casting) {
      if (spell !== 'Thor') setRune(battle, 3, 2);
      for (const [i, id] of Object.entries(CASTS[spell].runes)) setRune(battle, Number(i), id);
      for (const [i, a] of Object.entries(CASTS[spell].acts)) actions[Number(i)] = a;
      on = true;
    }
    if (process.env.STATUS && spell === 'FlamingArrow')
      console.error(
        'STATUS before round',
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
    rng.raw = (parseInt(sc.seed, 16) + k) >>> 0;
    battle.playTurn(actions);
    if (acting) roundTicks = battle.turn.tick + 23;
    if (acting && process.env.ARENA && spell === 'FlamingArrow') {
      const stem = stemOf(sc.round + 1);
      if (fs.existsSync(`${stem}.bin`)) {
        const report = diffArena(heap, {
          arena: new Uint8Array(fs.readFileSync(`${stem}.bin`)),
          sidecar: JSON.parse(fs.readFileSync(`${stem}.json`, 'utf8')),
        });
        console.log(
          tag,
          'ARENA layoutDiffers',
          report.layoutDiffers,
          'freeWrong',
          report.byKind.free.wrong,
          'freeGap',
          report.byKind.free.gap,
          'menuWrong',
          report.byKind.menu.wrong,
          'drawIdx sim/live',
          heap.index,
          JSON.parse(fs.readFileSync(`${stem}.json`, 'utf8')).drawIdx,
          'ticks sim',
          roundTicks,
          'live',
          JSON.parse(fs.readFileSync(`${stem}.json`, 'utf8')).actionRoundTiming?.ticks,
        );
      } else console.log(tag, 'no prompt arena; ticks sim', roundTicks);
    }
  }
  const want = live[spell][sc.seed];
  let wrong = 0,
    flagged = 0,
    guessWrong = 0,
    n = 0;
  if (pred) {
    const liveL = liveList(want);
    const words = pred.staleResidual ? [...pred.staleResidual, ...pred.staleScale] : pred.residual;
    const flags = pred.staleResidual
      ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
      : pred.unknown;
    words.forEach((w, i) => {
      n++;
      if (flags[i]) {
        flagged++;
        if (w !== liveL[i]) guessWrong++;
      } else if (w !== liveL[i]) wrong++;
    });
  }
  if (process.env.CASTS || true)
    console.log(
      tag,
      spell,
      'wrong',
      wrong,
      'flagged',
      `${flagged}/${n}`,
      'guessWrong',
      guessWrong,
      'uncertain',
      heap.uncertainCasts,
      'calls',
      calls,
      'real',
      want.calls,
      calls === want.calls ? '' : 'CALLS',
      heap.tainted.size ? `tainted ${heap.tainted.size}` : '',
    );
}
