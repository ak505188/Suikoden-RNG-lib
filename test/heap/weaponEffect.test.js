import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { weaponWords } from '../../lib/Game/Heap/WeaponEffect.js';

// Cleo's weapon effect (ASK 87 / 95): the six blocks' words after the free in two recordings (CCw: a hit on the class-1 camera, MY6: a plain miss on the class-2 camera,
// 49 ticks of flight). Every word the model gives must be the recorded one; the echo arrays' xy words and the packets' links are not given (the narrow version).
const fixture = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/weapon_effect_ask95.json', import.meta.url),
    'utf8',
  ),
);

/** @param {any} f @param {Partial<{ buffer: number | undefined, prior: boolean }>} [over] */
function run(f, over = {}) {
  const prior =
    over.prior === false
      ? undefined
      : new Map(Object.entries(f.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]));
  const table = weaponWords({
    cameraClass: f.cameraClass,
    slot: f.slot,
    miss: f.miss,
    buffer: 'buffer' in over ? over.buffer : f.buffer,
    ptrs: f.ptrs,
    first: 0,
    prior,
  });
  let given = 0;
  /** @type {string[]} */
  const wrong = [];
  for (const [block, words] of table)
    for (const [offset, word] of words) {
      given++;
      if (f.after[f.ptrs[block] + offset] >>> 0 !== word >>> 0)
        wrong.push(`block ${block} +${offset}`);
    }
  return { given, wrong };
}

for (const [tag, f] of Object.entries(fixture)) {
  test(`${tag}: every word given is the recorded one`, () => {
    const { given, wrong } = run(f);
    assert.deepStrictEqual(wrong, []);
    // (13 header + 2 x 9 array + 6 holder + 2 x 5 echo words: the links and the echo arrays' xy words are not given)
    assert.strictEqual(given, 47, `${given} words given`);
  });

  test(`${tag}: without the words before, fewer words are given and none is wrong`, () => {
    const bare = run(f, { prior: false });
    assert.deepStrictEqual(bare.wrong, []);
    assert.ok(bare.given < run(f).given);
  });

  test(`${tag}: the other draw buffer does not reproduce the arrays`, () => {
    assert.ok(run(f, { buffer: 0 }).wrong.length > 0);
  });
}

test('without the draw array the corner words are left out, and none given is wrong', () => {
  for (const f of Object.values(fixture)) {
    const bare = run(f, { buffer: undefined });
    assert.deepStrictEqual(bare.wrong, []);
    assert.strictEqual(bare.given, run(f).given - 8);
  }
});

test('the class-0 camera, another slot, and a missing block give nothing', () => {
  const f = fixture.CCw;
  const base = { slot: f.slot, miss: false, buffer: 1, ptrs: f.ptrs, first: 0 };
  assert.deepStrictEqual(weaponWords({ ...base, cameraClass: 0 }), []);
  assert.deepStrictEqual(weaponWords({ ...base, cameraClass: undefined }), []);
  assert.deepStrictEqual(weaponWords({ ...base, cameraClass: 1, slot: 3 }), []);
  assert.deepStrictEqual(
    weaponWords({ ...base, cameraClass: 1, ptrs: [...f.ptrs.slice(0, 5), null] }),
    [],
  );
});
