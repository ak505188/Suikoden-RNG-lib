// ASK 121 check (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask121/oracle_gen): a Unite in round 1 on two Kobolds (bow) in the party UX-<idx>-slow, then the five casts in round 2 (tag as named) or, for a tag ending in x,
// round 2 all Defend and the casts in round 3. Compares the simulator's arena at the last prompt with the recorded one (ArenaDiff) and the casts' known words and RNG counts with the live ones.
// usage: node scripts/ask121Check.mjs <tag e.g. U04Pirate | U01Fishermanx> [seed] ; ARENA=1 prints the arena comparison, CASTS=1 the casts
// A scratch comparison (no assertions); the result is in lib/Game/Heap/README.md 7d.1d.
import fs from 'node:fs';
import RNG from '../lib/rng.js';
import VfxHeap from '../lib/Game/Heap/VfxHeap.js';
import Enemy from '../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../lib/Game/Battle/Party.js';
import Battle from '../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS, UNITE_KEYS } from '../lib/Game/Keys.js';
import { UNITES } from '../lib/Game/Unites.js';
import { defend, rune } from '../test/helpers/heapScenarios.js';
import { diffArena, arenaBlocks } from '../lib/Game/Heap/ArenaDiff.js';
import HeapModel from '../lib/Game/Heap/HeapModel.js';
import { RUNES } from '../lib/Game/Magic/Runes.js';
import { STATUS } from '../lib/Game/Constants.js';
import { liveList } from '../test/helpers/heapAfterMoves.js';
import { HUD } from './hud.js';

const PROFILES = `${HUD}/enemy_profiles/`;
const DIR = process.env.ASK_DIR ?? `${PROFILES}vfx_effects/ask121/oracle_gen/`;
const tag = process.argv[2];
const seedArg = process.argv[3];
const x = tag.endsWith('x');
const plain = x ? tag.slice(0, -1) : tag;
const idx = tag.slice(1, 3);
const partyTag = tag.includes('MiliaFirst') ? `UX-${idx}b-slow` : `UX-${idx}-slow`;
const uniteKey = Object.values(UNITE_KEYS)[Number(idx)];
const def = UNITES[uniteKey];
const lastRound = x ? 3 : 2;
const bigHp = [2, 9, 14, 19, 20, 25, 29, 31].includes(Number(idx));
const stem = (t, r, seed) => `${DIR}kobold2-${t}_${partyTag}_${seed}_r${r}_prompt`;

const parseLive = (file) => {
  const rows = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^(?:\[.*?\]\s*)?(\w+) seed (\w+) \| (.*)$/);
    if (m) ((rows[m[1]] ??= {})[m[2]] ??= []).push(m[3]);
  }
  const hex = (s) => s.split(',').map((y) => parseInt(y, 16) >>> 0);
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
const live = parseLive(
  `${DIR}heap_after_move_words_kobold2-${tag}_${partyTag}_cast_r${lastRound}.txt`,
);
const seeds = [...new Set(Object.values(live).flatMap((o) => Object.keys(o)))].filter(
  (s) => !seedArg || s === seedArg,
);
const setRune = (battle, i, id) =>
  battle.party.combatants[i].setRune(Object.values(RUNES).find((r) => r.id === id));
const run = (seed) => {
  const first = {
    arena: new Uint8Array(fs.readFileSync(`${stem(plain, 1, seed)}.bin`)),
    sidecar: JSON.parse(fs.readFileSync(`${stem(plain, 1, seed)}.json`, 'utf8')),
  };
  const sc = first.sidecar;
  const heap = new VfxHeap(
    {
      arena: first.arena,
      rover: Number(sc.rover),
      menuState: Number(sc.menuState),
      battleBlocks: [Number(sc.battleBlocks[0]), Number(sc.battleBlocks[1])],
    },
    { party: partyTag, index: (sc.drawIdx + 1) % 2, menuFrames: 19, route: 'Free Will' },
  );
  const json = JSON.parse(fs.readFileSync(`${PROFILES}parties/${partyTag}.json`, 'utf8'));
  const order = sc.partyOrder.split(' ').map((s) => Number(s.split(':')[1]));
  const characters = order.map((id) => structuredClone(json.find((c) => c.id === id)));
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(
      [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW].map((k) => new Enemy(k)),
    ),
    rng,
    freeWillGate: 10,
    heap,
  });
  return { heap, battle, rng };
};
const memberIdx = (battle, key) => battle.party.combatants.findIndex((c) => c.key === key);
const CAST = {
  FlamingArrow: [['LUC', 2, 0]],
  Explosion: [['MCDOHL', 27, 2]],
  Thor: [
    ['MCDOHL', 5, 3],
    ['LUC', 3, 3],
  ],
  BlackShadow: [['MCDOHL', 1, 1]],
  Hell: [['MCDOHL', 1, 2]],
};
const play = (seed, spell, rounds = lastRound) => {
  const { heap, battle, rng } = run(seed);
  if (bigHp) battle.enemies.combatants.forEach((e) => (e.HP = 30000));
  let calls = -1,
    pred = null,
    on = false;
  if (spell) {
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
  }
  if (process.env.LOG) battle.setLogging(true);
  const n = battle.party.combatants.length;
  const participants = def.participants.map((k) => memberIdx(battle, k));
  for (let k = 1; k <= rounds; k++) {
    battle.party.combatants.forEach((c) => {
      if (c.HP > 0) c.HP = c.stats.HP - 1;
    });
    const actions = Array(n).fill(defend);
    if (k === 1)
      for (const m of participants) actions[m] = { type: ACTION_TYPES.UNITE, uniteKey, target: 0 };
    if (k === lastRound && spell) {
      for (const [key, id, slot] of CAST[spell]) {
        const i = memberIdx(battle, key);
        battle.party.combatants[i].status[STATUS.SILENCE] = false;
        setRune(battle, i, id);
        actions[i] = rune(slot, 0);
      }
      on = true;
    }
    rng.raw = (parseInt(seed, 16) + k) >>> 0;
    battle.playTurn(actions);
  }
  if (process.env.LOG)
    for (const e of battle.log.entries)
      console.log(
        'LOG',
        e.round,
        e.tick,
        e.type,
        e.actor ?? '',
        e.target ?? '',
        e.detail ?? '',
        e.amount ?? '',
      );
  return { heap, battle, calls, pred };
};
// the recorded round 1 (round complete, frames; the 9e3779b1 runs of ASK 121 / 122): the simulator's last tick + 22 is that plus 1 when the length is exact
const RECORDED = {
  U01Fisherman: 382,
  U02WildArrowSylvina: 398,
  U04Pirate: 401,
  U05Blacksmith: 509,
  U06Bumpy: 480,
  U07PrettyBoy: 500,
  U08PrettyGirl: 554,
  U09BeautyCleo: 560,
  U10Flash: 523,
  U11Kobold: 398,
  U12DragonKnight: 396,
  U12DragonKnightMiliaFirst: 390,
  U13Fatal: 551,
  U14Trickster: 498,
  U15Warrior: 467,
  U16Couple: 430,
  U17Bandit: 434,
  U18Carpenter: 396,
  U19WildArrowRubi: 398,
  U20WildArrowStallion: 398,
  U21BlacksmithMose21: 507,
  U22BlacksmithMaas22: 509,
  U23BlacksmithMoose23: 509,
  U24BlacksmithMeese24: 509,
  U25BeautySonya: 693,
  U26KoboldPlus1: 445,
  U27BeatEmUp: 717,
  U28Ninja: 548,
  U29MartialArts: 706,
  U30LepantFamily: 537,
  U31MasterPupil: 431,
};
for (const seed of seeds) {
  if (process.env.ARENA) {
    const { heap, battle } = play(seed, undefined, lastRound - 1);
    const file = stem(tag, lastRound, seed);
    const r = diffArena(heap, {
      arena: new Uint8Array(fs.readFileSync(`${file}.bin`)),
      sidecar: JSON.parse(fs.readFileSync(`${file}.json`, 'utf8')),
    });
    if (seed === '9e3779b1' && !x && RECORDED[tag])
      console.log(
        tag,
        'ROUND sim',
        battle.turn.tick + 22 - 1,
        'recorded',
        RECORDED[tag],
        'diff',
        battle.turn.tick + 22 - 1 - RECORDED[tag],
      );
    console.log(
      tag,
      seed,
      'ARENA lastTick',
      battle.turn.tick,
      'layoutDiffers',
      r.layoutDiffers,
      'wrong',
      r.counts.wrong,
      'gap',
      r.counts.gap,
      'free w/g',
      r.byKind.free.wrong,
      r.byKind.free.gap,
      'menu w/g',
      r.byKind.menu.wrong,
      r.byKind.menu.gap,
      'drawIdx sim/live',
      heap.index,
      JSON.parse(fs.readFileSync(`${file}.json`, 'utf8')).drawIdx,
    );
  }
  if (process.env.WRONG) {
    const { heap } = play(seed, undefined, lastRound - 1);
    const file = stem(tag, lastRound, seed);
    const real = new DataView(new Uint8Array(fs.readFileSync(`${file}.bin`)).buffer);
    const r = diffArena(heap, {
      arena: new Uint8Array(fs.readFileSync(`${file}.bin`)),
      sidecar: JSON.parse(fs.readFileSync(`${file}.json`, 'utf8')),
    });
    for (const b of r.blocks.filter((x) => x.kind !== 'live' && x.counts.wrong > 0)) {
      const words = r.wrongWords.filter((a) => a >= b.addr && a < b.addr + b.bytes);
      console.log(
        tag,
        'WRONG block',
        b.addr.toString(16),
        b.bytes,
        b.kind,
        'wrong',
        b.counts.wrong,
        words
          .slice(0, 12)
          .map(
            (a) =>
              `${(a - b.addr).toString(16)}:${(heap.state.known.get(a) ?? heap.state.heap.u32(a)) >>> 0 === 0 ? 0 : (heap.state.known.get(a) >>> 0).toString(16)}/${real.getUint32(a - 0x80182000, true).toString(16)}`,
          )
          .join(' '),
      );
    }
  }
  if (process.env.BLOCKS) {
    const { heap } = play(seed, undefined, lastRound - 1);
    const file = stem(tag, lastRound, seed);
    const sidecar = JSON.parse(fs.readFileSync(`${file}.json`, 'utf8'));
    const realHeap = new HeapModel(
      new Uint8Array(fs.readFileSync(`${file}.bin`)),
      Number(sidecar.rover),
    );
    const key = (b) => `${b.addr.toString(16)}:${b.bytes}:${b.free ? 'F' : 'U'}`;
    const mine = arenaBlocks(heap.state.heap).map(key);
    const real = arenaBlocks(realHeap).map(key);
    const rs = new Set(real);
    const ms = new Set(mine);
    {
      const ms2 = arenaBlocks(heap.state.heap);
      const rs2 = arenaBlocks(realHeap);
      let i = 0;
      while (
        i < ms2.length &&
        i < rs2.length &&
        ms2[i].bytes === rs2[i].bytes &&
        ms2[i].free === rs2[i].free
      )
        i++;
      const show = (l) =>
        l
          .slice(Math.max(0, i - 2), i + 8)
          .map((b) => `${b.addr.toString(16)}:${b.bytes}${b.free ? 'F' : ''}`)
          .join(' ');
      console.log(
        tag,
        seed,
        'FIRST DIFF idx',
        i,
        'of',
        ms2.length,
        rs2.length,
        '\n  sim ',
        show(ms2),
        '\n  real',
        show(rs2),
        '\n  sim tail',
        ms2
          .slice(-4)
          .map((b) => `${b.addr.toString(16)}:${b.bytes}${b.free ? 'F' : ''}`)
          .join(' '),
        '\n  real tail',
        rs2
          .slice(-4)
          .map((b) => `${b.addr.toString(16)}:${b.bytes}${b.free ? 'F' : ''}`)
          .join(' '),
      );
    }
    console.log(tag, seed, 'ONLY SIM', mine.filter((k) => !rs.has(k)).join(' '));
    console.log(tag, seed, 'ONLY REAL', real.filter((k) => !ms.has(k)).join(' '));
  }
  if (process.env.CASTS)
    for (const spell of Object.keys(CAST)) {
      if (!live[spell]?.[seed]) continue;
      const { heap, calls, pred } = play(seed, spell);
      const want = live[spell][seed];
      let wrong = 0,
        flagged = 0,
        guessWrong = 0,
        cnt = 0;
      if (pred) {
        const liveL = liveList(want);
        const words = pred.staleResidual
          ? [...pred.staleResidual, ...pred.staleScale]
          : pred.residual;
        const flags = pred.staleResidual
          ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
          : pred.unknown;
        words.forEach((w, i) => {
          cnt++;
          if (flags[i]) {
            flagged++;
            if (w !== liveL[i]) guessWrong++;
          } else if (w !== liveL[i]) wrong++;
        });
      }
      console.log(
        tag,
        seed,
        spell,
        'wrong',
        wrong,
        'flagged',
        `${flagged}/${cnt}`,
        'guessWrong',
        guessWrong,
        'calls',
        calls,
        'real',
        want.calls,
        calls === want.calls ? '' : 'CALLS',
        heap.tainted.size ? `tainted ${heap.tainted.size}` : '',
      );
    }
}
