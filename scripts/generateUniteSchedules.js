// Generates lib/Game/Battle/UniteSchedules.js from the RE agent's Unite recordings (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask107, ASK 107: json/unite_NN_{boss,b3,c6}.json, one
// recording of each of the 32 character Unites against 1, 3 and 6 enemies; static/unite_NN_static.json, the handlers decompiled): per Unite, from the boss recording, the frames (relative to S,
// the tick unite_gather_participants runs) of each participant's impact (0x2), cue (0x10), done (0x4) and busy clear, the target's reaction windows (busy bit 8), the damage rolls' frames, the
// other rand() calls inside the handler, and the frame the handler ends (the tick before the next actor's turn roll). `independent` says whether the 3-enemy and 6-enemy recordings give the same
// numbers (the damage events of an AoE Unite per enemy): a Unite whose timing depends on the target (its position) or on the number of enemies is not.
// Run from the repo root: node scripts/generateUniteSchedules.js && node_modules/.bin/prettier --write lib/Game/Battle/UniteSchedules.js
import fs from 'node:fs';
import { UNITES } from '../lib/Game/Unites.js';
import { CHARACTER_ATTACK_TIMINGS } from '../lib/Game/Battle/CharacterAttackTimings.js';

const DIR = '../Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/ask107/';
/** the same recordings re-parsed without the 20-entry cap on the busy list and the cut of the heap list at S - 2 (ASK 123: ask123/json, whose busyWindows and firstAlloc this reads; the rest is ask107's) */
const DIR_FULL = '../Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/ask123/json/';
/** the callers of the turn-order rolls, and of a damage roll */
const TURN = new Set(['800f48d8', '800f492c', '80019820', '800f7ff4']);
const DAMAGE = '800f80f4';
/** The Unites that killed the target of the six-enemy recording (ASK 108); Flash and Dragon Knight also did, and their damage comes a frame earlier / later there: not explained */
const KILLED_IN_C6 = new Set(['BUMPY', 'FATAL', 'BANDIT']);
/** The Unites whose damage frame follows the initiator (the one that won the turn roll), which the recordings' groups changed: not the enemies (ASK 109, 14 of 14 runs) */
const INITIATOR_GATED = new Set(['FLASH', 'DRAGON_KNIGHT']);
const unites = Object.entries(UNITES).sort(([, a], [, b]) => a.slot - b.slot);

/** @param {string} setup @param {number} i */
const load = (setup, i) => {
  const name = `unite_${String(i).padStart(2, '0')}_${setup}.json`;
  const rec = JSON.parse(fs.readFileSync(`${DIR}json/${name}`, 'utf8'));
  rec.full = JSON.parse(fs.readFileSync(`${DIR_FULL}${name}`, 'utf8'));
  return rec;
};

/**
 * One recording's numbers, by participant (def order) and by enemy.
 * @param {any} rec @param {import('../lib/Game/Unites.js').Unite} def
 */
function digest(rec, def, clip = Infinity) {
  const byId = new Map(Object.values(rec.participants).map((/** @type {any} */ p) => [p.id, p]));
  const participants = def.participants.map((key) => {
    const p = byId.get(CHARACTER_ATTACK_TIMINGS[key].id);
    const flag = (/** @type {number} */ bit) =>
      p.flags40?.find((/** @type {number[]} */ [, v]) => v === bit)?.[0] ?? null;
    return {
      impact: p.impact ?? null,
      cue: flag(0x10),
      done: p.done ?? null,
      busyClear: p.busyClear || null,
    };
  });
  const firstTurn = Math.min(
    ...rec.rands
      .filter((/** @type {any[]} */ [, callers]) =>
        callers.some((/** @type {string} */ c) => TURN.has(c)),
      )
      .map((/** @type {any[]} */ [f]) => f),
    Infinity,
  );
  /** @type {[number, number][]} */
  const damage = [];
  /** @type {[number, string][]} */
  const other = [];
  for (const [frame, callers] of rec.rands) {
    if (frame >= firstTurn) break;
    for (const c of callers)
      if (c === DAMAGE) {
        const last = damage[damage.length - 1];
        if (last && last[0] === frame) last[1]++;
        else damage.push([frame, 1]);
      } else if (!TURN.has(c)) other.push([frame, c]);
  }
  // (the target's reaction windows: the first enemy's busy-9 stretches, from the uncapped re-parse)
  const enemy = Object.values(rec.full.enemies)[0];
  /** @type {[number, number][]} */
  const reactions = /** @type {any[][]} */ (enemy.busyWindows)
    .filter(([start, , value]) => value === 9 && start < clip)
    .map(([start, end]) => [start, end]);
  const enemies = Object.keys(rec.enemies).length;
  return {
    participants,
    damage,
    other,
    reactions,
    enemies,
    firstTurn,
    S: rec.S,
    first: rec.full.firstAlloc.rel,
  };
}

const same = (/** @type {unknown} */ a, /** @type {unknown} */ b) =>
  JSON.stringify(a) === JSON.stringify(b);
const rows = [];
for (const [i, [key, def]] of unites.entries()) {
  const boss = digest(load('boss', i), def);
  const b3 = digest(load('b3', i), def, boss.firstTurn);
  const c6 = digest(load('c6', i), def, boss.firstTurn);
  const aoe = def.target === 'AOE';
  // (the damage rolls of an AoE Unite come per enemy: compare the per-enemy count)
  const per = (/** @type {typeof boss} */ d) =>
    d.damage.map(([f, n]) => [f, aoe ? n / d.enemies : n]);
  const independent =
    INITIATOR_GATED.has(key) ||
    ([b3, c6].every(
      (d) =>
        // (a field a recording lacks - a flag set after the handler, a busy that had not cleared when it ended - does not count)
        d.participants.every((p, k) =>
          Object.keys(p).every((f) => {
            const a = /** @type {any} */ (p)[f];
            const b = /** @type {any} */ (boss.participants[k])[f];
            return a === null || b === null || a === b;
          }),
        ) &&
        same(per(d), per(boss)) &&
        // (the six-enemy recording's target was killed by Bumpy, Fatal and Bandit: its reaction windows are the death's, ASK 108)
        (KILLED_IN_C6.has(key) && d === c6 ? true : same(d.reactions, boss.reactions)) &&
        same(d.other.length, boss.other.length) &&
        (d.firstTurn === Infinity || d.firstTurn === boss.firstTurn),
    ) &&
      boss.other.every(([f, c], k) => b3.other[k]?.[0] === f && b3.other[k]?.[1] === c));
  rows.push(
    `  [UNITE_KEYS.${key}]: ${JSON.stringify({
      participants: boss.participants,
      reactions: boss.reactions,
      delay: -boss.first,
      damage: per(boss),
      other: boss.other,
      end: boss.firstTurn === Infinity ? null : boss.firstTurn - 1,
      independent,
    })},`,
  );
}
fs.writeFileSync(
  new URL('../lib/Game/Battle/UniteSchedules.js', import.meta.url),
  `import { UNITE_KEYS } from '../Keys.js';

/**
 * The recorded timelines of the 32 character Unites, frames relative to S (the tick unite_gather_participants runs), from the boss recording of each (Suikoden-Bizhawk-HUD ASK 107, the
 * single 5000-HP enemy; generated by scripts/generateUniteSchedules.js, do not edit): per participant in def order the frames of its impact (0x2), cue (0x10), done (0x4) and the frame its
 * busy clears (null: it never set that flag); the target's reaction windows [start, end] (its busy bit 8); the damage rolls [frame, rolls per enemy]; the other rand() calls inside the handler
 * [frame, caller]; the frame the handler ends; \`delay\`: the frames the choreography (S, the gather) starts after the first heap event (the 16384-byte loader an effect needs first: 12 for the Beauty Unites, the Warrior and the Couple; the Blacksmiths' 60-byte context: 1); * \`independent\`: the 3-enemy and 6-enemy recordings give the same numbers (the Unite's timing does not depend on the target or the enemy count).
 * @typedef {{ impact: number | null, cue: number | null, done: number | null, busyClear: number | null }} UniteParticipantSchedule
 * @typedef {{ participants: UniteParticipantSchedule[], reactions: [number, number][], damage: [number, number][], other: [number, string][], end: number | null, independent: boolean, delay: number }} UniteSchedule
 * @type {Record<string, UniteSchedule>}
 */
export const UNITE_SCHEDULES = {
${rows.join('\n')}
};
`,
);
console.log(
  `${rows.length} Unites, ${rows.filter((r) => r.includes('"independent":true')).length} independent of the target`,
);
