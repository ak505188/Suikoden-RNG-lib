import { describe, it } from 'node:test';
import assert from 'node:assert';
import { GENERATED_MOVE_EVENTS } from '../../lib/Game/Heap/GeneratedMoveEvents.js';
import { ENEMY_MOVE_EVENTS, ENEMY_MOVE_EVENT_TICKS } from '../../lib/Game/Heap/EnemyMoveEvents.js';

/**
 * The generator (scripts/generateMoveEvents.js, from the agent's ask47 extractor) reproduces the hand-written event lists: for every recorded single-monster move type with a hand-written
 * entry of the same allocation sizes, every generated variant has the hand-written events, and the most common variant has one of the hand-written tick groups. This is what lets a new
 * enemy's events come from the extractor instead of being written by hand.
 */
/** Groups at the same tick are one (the hand-written lists split some of them in two) @param {[number, number][]} groups @returns {[number, number][]} */
const merged = (groups) =>
  groups.reduce((out, [tick, count]) => {
    const last = out[out.length - 1];
    if (last && last[0] === tick) last[1] += count;
    else out.push([tick, count]);
    return out;
  }, /** @type {[number, number][]} */ ([]));

const FILES = /** @type {Record<string, string[]>} */ ({
  banshee: ['BANSHEE'],
  clay_doll: ['CLAY_DOLL'],
  devil_armor: ['DEVIL_ARMOR'],
  wyvern: ['WYVERN'],
});

describe('generated move events equal the hand-written ones', () => {
  for (const [file, keys] of Object.entries(FILES)) {
    for (const type of GENERATED_MOVE_EVENTS[file].types) {
      const hand = keys.flatMap((key) =>
        Object.entries(ENEMY_MOVE_EVENTS[key] ?? {})
          .filter(([, events]) => events.filter((e) => e > 0).join() === type.signature.join())
          .map(([move, events]) => ({ key, move, events })),
      );
      if (hand.length === 0) continue;
      it(`${file} move type ${type.id} (${type.signature.length} allocations)`, () => {
        for (const variant of type.variants)
          assert.ok(
            hand.some((h) => JSON.stringify(h.events) === JSON.stringify(variant.events)),
            'a variant has no hand-written events',
          );
        const common = [...type.variants].sort((a, b) => b.count - a.count)[0];
        assert.ok(
          hand.some((h) =>
            Object.entries(ENEMY_MOVE_EVENT_TICKS[h.key] ?? {}).some(
              ([name, groups]) =>
                (name === h.move || name.startsWith(h.move)) &&
                JSON.stringify(merged(groups)) === JSON.stringify(merged(common.groups)),
            ),
          ),
          'the common variant has no hand-written tick groups',
        );
      });
    }
  }
});
