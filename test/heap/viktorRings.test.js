import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { viktorRingWords } from '../../lib/Game/Heap/ViktorRings.js';

// Viktor's special's rings (ASK 85, F1): every word the rules give equals the expected words of the recorded ring end state (the RE agent's viktor_ring_words.mjs on the
// F1 inputs, which matched the arena at the frame before the frees: 4987 words), under the byte masks of words whose top byte is the arena's.
const f = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/viktor_rings_ask85.json', import.meta.url),
    'utf8',
  ),
);
const expected = new Map(
  /** @type {[number, number, number][]} */ (f.expected).map(([a, v, m]) => [
    a,
    [v >>> 0, m >>> 0],
  ]),
);

test('the Viktor rings: every word the rules give matches the recorded end state', () => {
  const table = viktorRingWords({ lastBuffer: f.lastBuffer })(f.ptrs, new Map());
  let n = 0;
  for (const [block, words] of table)
    for (const [offset, word, partial] of words) {
      const e = expected.get(f.ptrs[block] + offset);
      assert.ok(e, `block ${block} +${offset} is expected`);
      const mask = partial ? 0xffffff : 0xffffffff;
      assert.equal((word ^ e[0]) & mask & e[1], 0, `block ${block} +${offset}`);
      n++;
    }
  assert.ok(n > 4900, `${n} words`);
});

test('the Viktor rings: the other draw buffer is wrong', () => {
  const table = viktorRingWords({ lastBuffer: 1 - f.lastBuffer })(f.ptrs, new Map());
  let wrong = 0;
  for (const [block, words] of table)
    for (const [offset, word, partial] of words) {
      const e = expected.get(f.ptrs[block] + offset);
      if (e && ((word ^ e[0]) & (partial ? 0xffffff : 0xffffffff) & e[1]) !== 0) wrong++;
    }
  assert.ok(wrong > 0, `${wrong} wrong`);
});
