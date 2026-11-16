import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { windWords } from '../../lib/Game/Heap/WindStrips.js';

// Neclord's Wind (ASK 85): the 20-byte handler block, the 40-byte context, the pointer array and six strips (136-byte control, two 864-byte draw buffers) in the frame before the frees,
// from the draw buffer parity and the words the arena held before the setup. W1 (round camera class 2) and WD10 (class 1, another seed).
const runs = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/wind_strips_ask85.json', import.meta.url),
    'utf8',
  ),
);

for (const [name, r] of Object.entries(runs)) {
  const prior = new Map(
    Object.entries(r.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]),
  );
  test(`the Wind ${name}: every word the rules give matches the arena`, () => {
    let n = 0;
    for (const [block, words] of windWords({ phi: r.phi })(r.ptrs, prior))
      for (const [offset, word, flag] of /** @type {[number, number, number?][]} */ (words)) {
        if (flag === 2) continue; // (a word the Wind overwrote in part and nothing known remains of)
        assert.equal(word, r.after[r.ptrs[block] + offset], `block ${block} +${offset}`);
        n++;
      }
    assert.ok(n > 2780, `${n} words`);
  });

  test(`the Wind ${name}: with the old words unknown, the low 24 bits of the quads' colour words are still right`, () => {
    let partial = 0;
    for (const [block, words] of windWords({ phi: r.phi })(r.ptrs, new Map()))
      for (const [offset, word, isPartial] of /** @type {[number, number, number?][]} */ (words)) {
        const real = r.after[r.ptrs[block] + offset];
        if (isPartial === 2) continue;
        if (isPartial) {
          assert.equal(word & 0xffffff, real & 0xffffff);
          partial++;
        } else assert.equal(word, real);
      }
    assert.ok(partial > 800);
  });

  test(`the Wind ${name}: the other draw buffer parity is wrong`, () => {
    const wrong = windWords({ phi: 1 - r.phi })(r.ptrs, prior).flatMap(([block, words]) =>
      words.filter(([o, w]) => w !== r.after[r.ptrs[block] + o]),
    );
    assert.ok(wrong.length > 100);
  });
}
