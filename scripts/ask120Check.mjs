// ASK 120 check (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask120/oracle_gen: the round-1 prompts of the two Unite parties; ask110/oracle_gen: the arenas after the round): starts the
// Unite party's fight from its round-1 prompt, plays round 1 (the control's Defends, or the Unite of ASK 110) with no recorded hit frame, and compares the simulator's arena with the recorded
// round-2 prompt arena (the whole arena, ArenaDiff). usage: node scripts/ask120Check.mjs <kobold2|banshee> <control|Talisman|WildArrow> [seed]
// CASTS=1: plays the five casts of ASK 110 in round 2 after it and counts the known words the model has wrong against the recorded live words (EVENTED=1: the Unite counts as an evented action, no flag; TARGET: the Flaming Arrow's enemy index)
// A scratch comparison (no assertions); the result is in lib/Game/Heap/README.md 7d.1d.
import fs from 'node:fs';
import RNG from '../lib/rng.js';
import VfxHeap from '../lib/Game/Heap/VfxHeap.js';
import Enemy from '../lib/Game/Battle/Enemy.js';
import { EnemyParty, PlayerParty } from '../lib/Game/Battle/Party.js';
import Battle from '../lib/Game/Battle/Battle.js';
import { ACTION_TYPES } from '../lib/Game/Battle/Actions.js';
import { ENEMY_KEYS } from '../lib/Game/Keys.js';
import { defend, rune } from '../test/helpers/heapScenarios.js';
import { RUNES } from '../lib/Game/Magic/Runes.js';
import { STATUS } from '../lib/Game/Constants.js';
import { liveList } from '../test/helpers/heapAfterMoves.js';
import { diffArena } from '../lib/Game/Heap/ArenaDiff.js';
import { HUD } from './hud.js';

const PROFILES = `${HUD}/enemy_profiles/`;
const A120 = `${PROFILES}vfx_effects/ask120/oracle_gen/`;
const A110 = `${PROFILES}vfx_effects/ask110/oracle_gen/`;
const [name, tag, seedArg] = process.argv.slice(2);
const PARTIES = {
  control: null,
  Talisman: { party: 'U-00-slow', control: 'controlU00', uniteKey: 'TALISMAN', members: [1, 3] },
  WildArrow: { party: 'UL-03-slow', control: 'controlU03', uniteKey: 'ELF', members: [3, 4, 5] },
};
const ENEMIES = {
  kobold2: [ENEMY_KEYS.KOBOLD_BOW, ENEMY_KEYS.KOBOLD_BOW],
  banshee: [ENEMY_KEYS.BANSHEE],
};
const run = (spec, seed) => {
  const stem = (dir, t, r) => `${dir}${name}-${t}_${spec.party}_${seed}_r${r}_prompt`;
  const first = {
    arena: new Uint8Array(fs.readFileSync(`${stem(A120, spec.control, 1)}.bin`)),
    sidecar: JSON.parse(fs.readFileSync(`${stem(A120, spec.control, 1)}.json`, 'utf8')),
  };
  const sc = first.sidecar;
  const heap = new VfxHeap(
    {
      arena: first.arena,
      rover: Number(sc.rover),
      menuState: Number(sc.menuState),
      battleBlocks: [Number(sc.battleBlocks[0]), Number(sc.battleBlocks[1])],
    },
    { party: spec.party, index: (sc.drawIdx + 1) % 2, menuFrames: 19, route: 'Free Will' },
  );
  const json = JSON.parse(fs.readFileSync(`${PROFILES}parties/${spec.party}.json`, 'utf8'));
  // the Fight menu's slot order (partyOrder "slot:id:..."), not the file's
  const order = sc.partyOrder.split(' ').map((s) => Number(s.split(':')[1]));
  const characters = order.map((id) => structuredClone(json.find((c) => c.id === id)));
  const rng = new RNG(0);
  const battle = new Battle({
    party: PlayerParty.fromCharacterJSON(characters),
    enemies: new EnemyParty(ENEMIES[name].map((key) => new Enemy(/** @type {any} */ (key)))),
    rng,
    freeWillGate: 10,
    heap,
  });
  // (the Banshee's runs had its HP raised: the Unites killed it)
  if (name === 'banshee') battle.enemies.combatants.forEach((e) => (e.HP = 30000));
  return { heap, battle, rng, stem, order };
};
const spec = PARTIES[tag] ?? PARTIES.Talisman;
const seeds = seedArg ? [seedArg] : ['9e3779b1', '3c6ef362', 'daa66d13'];
for (const seed of seeds) {
  for (const which of tag === 'control' ? ['Talisman', 'WildArrow'] : [tag]) {
    const sp = PARTIES[which];
    const { heap, battle, rng, stem } = run(sp, seed);
    const n = battle.party.combatants.length;
    const actions = Array(n).fill(defend);
    if (tag !== 'control')
      for (const m of sp.members)
        actions[m - 1] = { type: ACTION_TYPES.UNITE, uniteKey: sp.uniteKey, target: 0 };
    battle.party.combatants.forEach((c) => (c.HP = c.stats.HP - 1));
    rng.raw = (parseInt(seed, 16) + 1) >>> 0;
    let err = '';
    try {
      battle.playTurn(actions);
    } catch (e) {
      err = String(e.message).slice(0, 120);
    }
    const t = tag === 'control' ? sp.control : tag;
    const file = `${stem(A110, t, 2)}`;
    const live = {
      arena: new Uint8Array(fs.readFileSync(`${file}.bin`)),
      sidecar: JSON.parse(fs.readFileSync(`${file}.json`, 'utf8')),
    };
    const r = diffArena(heap, live);
    if (process.env.WRONG) {
      const real = new DataView(live.arena.buffer, live.arena.byteOffset, live.arena.byteLength);
      for (const b of r.blocks.filter((x) => x.kind !== 'live' && x.counts.wrong > 0)) {
        const words = r.wrongWords.filter((w) => w >= b.addr && w < b.addr + b.bytes);
        console.log(
          'WRONG',
          name,
          tag,
          seed,
          'block',
          b.addr.toString(16),
          b.bytes,
          b.free ? 'free' : b.kind,
          'wrong',
          b.counts.wrong,
          words
            .slice(0, 8)
            .map(
              (w) =>
                `${(w - b.addr).toString(16)}:${((heap.state.known.get(w) ?? heap.state.heap.u32(w)) >>> 0).toString(16)}/${real.getUint32(w - 0x80182000, true).toString(16)}`,
            )
            .join(' '),
        );
      }
    }
    console.log(
      name,
      tag === 'control' ? `control(${sp.party})` : tag,
      seed,
      'lastTick',
      battle.turn.tick,
      err,
      'layoutDiffers',
      r.layoutDiffers,
      'wrong',
      r.counts.wrong,
      'gap',
      r.counts.gap,
      'verified',
      r.counts.verified,
      'free w/g',
      r.byKind.free.wrong,
      r.byKind.free.gap,
      'menu w/g',
      r.byKind.menu.wrong,
      r.byKind.menu.gap,
      'guessRight free/menu',
      r.byKind.free.guessRight,
      r.byKind.menu.guessRight,
    );
  }
}

if (process.env.CASTS) {
  const setRune = (battle, i, id) =>
    battle.party.combatants[i].setRune(Object.values(RUNES).find((x) => x.id === id));
  // who casts what (ASK 120's notes), by slot order index: [member, rune id, level slot index] per caster
  const CAST = {
    'U-00-slow': {
      FlamingArrow: [[2, 2, 0]],
      Explosion: [[1, 27, 2]],
      Thor: [
        [1, 5, 3],
        [2, 3, 3],
      ],
      BlackShadow: [[1, 1, 1]],
      Hell: [[1, 1, 2]],
    },
    'UL-03-slow': {
      FlamingArrow: [[1, 2, 0]],
      Explosion: [[0, 27, 2]],
      Thor: [
        [0, 5, 3],
        [1, 3, 3],
      ],
      BlackShadow: [[0, 1, 1]],
      Hell: [[0, 1, 2]],
    },
  };
  const parseLive = (file) => {
    const rows = {};
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^(?:\[.*?\]\s*)?(\w+) seed (\w+) \| (.*)$/);
      if (m) ((rows[m[1]] ??= {})[m[2]] ??= []).push(m[3]);
    }
    const hex = (x) => x.split(',').map((y) => parseInt(y, 16) >>> 0);
    const out = {};
    for (const [spell, bySeed] of Object.entries(rows))
      for (const [sd, lines] of Object.entries(bySeed)) {
        const calls = Number(lines[0].match(/rand calls real (\d+)/)?.[1]);
        const stale = lines.find((l) => l.startsWith('live stale'));
        (out[spell] ??= {})[sd] = stale
          ? {
              calls,
              posX: hex(stale.match(/posX low12 ([0-9a-f,]+)/)[1]),
              scale: hex(stale.match(/live stale scale ([0-9a-f,]+)/)[1]),
            }
          : { calls, words: hex(lines[0].match(/live ([0-9a-f,]+) \|/)[1]) };
      }
    return out;
  };
  const which = tag === 'control' ? ['Talisman', 'WildArrow'] : [tag];
  for (const w of which) {
    const sp = PARTIES[w];
    const t = tag === 'control' ? sp.control : tag;
    const live = parseLive(`${A110}heap_after_move_words_${name}-${t}_${sp.party}_cast_r2.txt`);
    for (const spell of ['FlamingArrow', 'Explosion', 'Thor', 'BlackShadow', 'Hell'])
      for (const seed of seeds) {
        if (!live[spell]?.[seed]) continue;
        const { heap, battle, rng } = run(sp, seed);
        if (process.env.EVENTED) {
          const o = heap.partyUnite.bind(heap);
          heap.partyUnite = (u) => {
            const r = o(u);
            if (r) for (const _ of sp.members) heap.noteEvented('Unite');
            return r;
          };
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
        const n = battle.party.combatants.length;
        for (let k = 1; k <= 2; k++) {
          battle.party.combatants.forEach((c) => {
            if (c.HP > 0) c.HP = c.stats.HP - 1;
          });
          const actions = Array(n).fill(defend);
          if (k === 1 && tag !== 'control')
            for (const m of sp.members)
              actions[m - 1] = { type: ACTION_TYPES.UNITE, uniteKey: sp.uniteKey, target: 0 };
          if (k === 2) {
            for (const [i, id, slot] of CAST[sp.party][spell]) {
              battle.party.combatants[i].status[STATUS.SILENCE] = false;
              setRune(battle, i, id);
              actions[i] = rune(
                slot,
                spell === 'FlamingArrow' ? Number(process.env.TARGET ?? 0) : 0,
              );
            }
            on = true;
          }
          rng.raw = (parseInt(seed, 16) + k) >>> 0;
          battle.playTurn(actions);
        }
        const want = live[spell][seed];
        let wrong = 0,
          flagged = 0,
          cnt = 0;
        if (pred) {
          const liveL = liveList(want);
          const words = pred.staleResidual
            ? [...pred.staleResidual, ...pred.staleScale]
            : pred.residual;
          const flags = pred.staleResidual
            ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
            : pred.unknown;
          words.forEach((x, i) => {
            cnt++;
            if (flags[i]) flagged++;
            else if (x !== liveL[i]) wrong++;
          });
        }
        console.log(
          name,
          t,
          spell,
          seed,
          'wrong',
          wrong,
          'flagged',
          `${flagged}/${cnt}`,
          'calls',
          calls,
          'real',
          want.calls,
          calls === want.calls ? '' : 'CALLS',
        );
      }
  }
}
