import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { batsWords, viktorWords } from '../../lib/Game/Heap/WrapperEffect.js';

// The wrapper-object effect of Viktor's special and Bats (ASK 71): the words of every group at the effect's end, recorded in the real game
// (Viktor: the strip-frame arena of the F1 and Pvslow recordings, 16 groups each; Bats: the arena one frame before its frees, 20 groups) with the
// effect's rolls and the blocks' addresses. The model must give a word only where it is exactly the recorded one.
const RECORDED = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/wrapper_groups.json', import.meta.url),
    'utf8',
  ),
);

/**
 * @param {{ addr: number[], o: number[], h: number[], p0: number[], p1: number[] }[]} groups
 * @param {[number, [number, number][]][]} table
 * @param {number} first
 */
function compare(groups, table, first) {
  let given = 0;
  /** @type {string[]} */
  const wrong = [];
  for (const [index, words] of table) {
    const j = Math.floor((index - first) / 4);
    const block = [groups[j].o, groups[j].h, groups[j].p0, groups[j].p1][(index - first) % 4];
    for (const [offset, word] of words) {
      given++;
      if (block[offset / 4] >>> 0 !== word >>> 0)
        wrong.push(`group ${j} block ${(index - first) % 4} +${offset}`);
    }
  }
  return { given, wrong };
}

/**
 * The words the groups' blocks held before the effect (the arena of the prompt the effect ran from): what a word the builder does not write keeps
 * @param {{ addr: number[] }[]} groups @param {string} arenaFile
 * @returns {Map<number, number | undefined>}
 */
function priorWords(groups, arenaFile) {
  const arena = fs.readFileSync(
    new URL(`../fixtures/heap/oracle_neclord/${arenaFile}`, import.meta.url),
  );
  const prior = new Map();
  for (const g of groups)
    [80, 52, 40, 40].forEach((size, k) => {
      for (let a = g.addr[k]; a < g.addr[k] + Math.ceil(size / 8) * 8; a += 4)
        prior.set(a, arena.readUInt32LE(a - 0x80182000));
    });
  return prior;
}

/** @param {{ addr: number[] }[]} groups @param {number} lead - the allocations before the first group */
const pointers = (groups, lead) => [...Array(lead).fill(0), ...groups.flatMap((g) => g.addr)];

describe("Viktor's special: the groups' words at the effect's end", () => {
  for (const tag of Object.keys(RECORDED.viktor)) {
    const { phi, rolls, groups } = RECORDED.viktor[tag];
    it(`${tag}: every word given is the recorded one (draw parity ${phi})`, () => {
      const table = viktorWords({ rolls, first: 1, phi })(pointers(groups, 1));
      const { given, wrong } = compare(groups, table, 1);
      assert.deepStrictEqual(wrong, []);
      assert.ok(given >= 500, `${given} words given`);
    });

    it(`${tag}: with the words the blocks held before, the stale halves are given too, and are the recorded ones`, () => {
      const prior = priorWords(groups, `${tag}_before_round1_prompt.bin`);
      const bare = viktorWords({ rolls, first: 1, phi })(pointers(groups, 1));
      const table = viktorWords({ rolls, first: 1, phi })(pointers(groups, 1), prior);
      const { given, wrong } = compare(groups, table, 1);
      // (the padding word is outside the recorded 13 words of a header: compare what the recording has)
      assert.deepStrictEqual(
        wrong.filter((w) => !/block 1 \+52/.test(w)),
        [],
      );
      assert.ok(given > compare(groups, bare, 1).given, 'more words than without the arena');
    });

    it(`${tag}: without the draw parity the packet arrays' words are not given`, () => {
      const table = viktorWords({ rolls, first: 1 })(pointers(groups, 1));
      const arrays = table.filter(([index]) => (index - 1) % 4 >= 2);
      assert.strictEqual(arrays.length, 0);
      assert.ok(table.length > 0);
    });
  }
});

describe("Bats: the groups' words at the effect's end", () => {
  it('with the words the blocks held before, the stale halves are given too, and are the recorded ones', () => {
    const { rolls, groups } = RECORDED.bats;
    const prior = priorWords(groups, 'F1bats_before_round1_prompt.bin');
    const bare = batsWords({ rolls, first: 2 })(pointers(groups, 2));
    const table = batsWords({ rolls, first: 2 })(pointers(groups, 2), prior);
    const { given, wrong } = compare(groups, table, 2);
    assert.deepStrictEqual(
      wrong.filter((w) => !/block 1 \+52/.test(w)),
      [],
    );
    assert.ok(given > compare(groups, bare, 2).given);
  });

  it('every word given is the recorded one', () => {
    const { rolls, groups } = RECORDED.bats;
    const table = batsWords({ rolls, first: 2 })(pointers(groups, 2));
    const { given, wrong } = compare(groups, table, 2);
    assert.deepStrictEqual(wrong, []);
    assert.ok(given >= 400, `${given} words given`);
  });
});
