import { GENERATED_MOVE_EVENTS } from './GeneratedMoveEvents.js';

/**
 * The simulator's move tables derived from the extractor's output (`GENERATED_MOVE_EVENTS`): for every recorded single-enemy file, per move name the events of its most common
 * variant, per timing variant (`name`, `nameFast`, `nameFirst`, `nameFastFirst`: by the party and round of the rounds that used it) its tick groups, and the number of late frees.
 * Hand-written entries take precedence (`EnemyMoveEvents.js` fills only the gaps), so a new enemy needs no table edit.
 * @param {typeof GENERATED_MOVE_EVENTS} [generated]
 * @returns {{ events: Record<string, Record<string, number[]>>, ticks: Record<string, Record<string, [number, number][]>>, late: Record<string, Record<string, number>> }}
 */
export function deriveMoveTables(generated = GENERATED_MOVE_EVENTS) {
  /** @type {Record<string, Record<string, number[]>>} */
  const events = {};
  /** @type {Record<string, Record<string, [number, number][]>>} */
  const ticks = {};
  /** @type {Record<string, Record<string, number>>} */
  const late = {};
  /** @type {Map<string, number>} */
  const samples = new Map();
  for (const data of Object.values(generated)) {
    // (one enemy kind, even twice in the group: either one's moves are the same; a group of different kinds needs the extractor's slot split)
    if (new Set(data.enemyKeys).size !== 1) continue;
    const [key] = data.enemyKeys;
    for (const type of data.types) {
      if (!type.name) continue;
      // (two move types with one name, Banshee's Special with and without the status icon: the one with more samples)
      if ((samples.get(`${key}.${type.name}`) ?? 0) >= type.samples) continue;
      samples.set(`${key}.${type.name}`, type.samples);
      /** @type {Map<string, number>} the count behind each timing key */
      const best = new Map();
      type.variants.forEach((variant, vi) => {
        const rounds = data.rounds.filter((r) => r.move_type === type.id && r.variant === vi);
        if (rounds.length === 0) return;
        // (a variant that served both parties, or the first and later rounds, is the plain one: the simulator falls back to it)
        const fast = rounds.every((r) => r.party === 'fast');
        const first = rounds.every((r) => r.round === 1);
        const timing = `${type.name}${fast ? 'Fast' : ''}${first ? 'First' : ''}`;
        if ((best.get(timing) ?? 0) >= variant.count) return;
        best.set(timing, variant.count);
        (ticks[key] ??= {})[timing] = variant.groups;
        // (the move's events: the most common variant's)
        if (variant.count > (best.get(`events:${type.name}`) ?? 0)) {
          (events[key] ??= {})[type.name] = variant.events;
          best.set(`events:${type.name}`, variant.count);
          if (variant.late > 0) (late[key] ??= {})[type.name] = variant.late;
        }
      });
    }
  }
  // (a timing variant whose groups do not add up to the move's events is another variant's: the move's name has several event lists, as the Veteran Soldiers' hits do with two, three and one allocation sets; its
  // timing is left to the plain one)
  for (const [key, timings] of Object.entries(ticks))
    for (const [timing, groups] of Object.entries(timings)) {
      const name = Object.keys(events[key] ?? {})
        .filter((n) => timing.startsWith(n))
        .sort((a, b) => b.length - a.length)[0];
      const total = groups.reduce((n, [, count]) => n + count, 0);
      if (name !== undefined && events[key][name].length !== total) delete timings[timing];
    }
  return { events, ticks, late };
}
