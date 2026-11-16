import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { missWords } from '../../lib/Game/Heap/WrapperEffect.js';

// The pre-strip party Attack's plain miss (ASK 84 part A, AM2: Hix's miss): the 20-byte block, the 80-byte control block and the 12 groups (object, header, two packet arrays), from the 48 rolls
// of the setup, the draw index of its tick, the words the blocks held before, and Viktor's special camera. Compared with the arena after the miss's last free.
const f = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/miss_blocks_ask84.json', import.meta.url),
    'utf8',
  ),
);
const prior = new Map(
  Object.entries(f.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]),
);

/** @param {boolean} camera */
const table = (camera) => missWords({ rolls: f.rolls, phi: f.phi, camera })(f.ptrs, prior);

test('the plain miss: every word the rules give matches the arena (with the camera)', () => {
  let n = 0;
  for (const [block, words] of table(true))
    for (const [offset, word] of words) {
      assert.equal(word, f.after[f.ptrs[block] + offset], `block ${block} +${offset}`);
      n++;
    }
  assert.ok(n > 650, `${n} words`);
});

test('the plain miss: without the camera the screen words are left out, the rest still match', () => {
  const withCamera = table(true).reduce((n, [, words]) => n + words.length, 0);
  let n = 0;
  for (const [block, words] of table(false))
    for (const [offset, word] of words) {
      assert.equal(word, f.after[f.ptrs[block] + offset], `block ${block} +${offset}`);
      n++;
    }
  assert.ok(n < withCamera);
});

test('the plain miss: the wrong draw index parity changes the stale halves of the packets', () => {
  const other = missWords({ rolls: f.rolls, phi: 1 - f.phi, camera: true })(f.ptrs, prior);
  const wrong = other.flatMap(([block, words]) =>
    words.filter(([o, w]) => w !== f.after[f.ptrs[block] + o]),
  );
  assert.ok(wrong.length > 0);
});

// ASK 84 part B: a second run on the same member (BM1, draw parity 0) and Flik's miss (BM2, setup on the other parity: phi 1). Same camera at the last draw whatever the round's class.
const b = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/miss_blocks_ask84b.json', import.meta.url),
    'utf8',
  ),
);
for (const [name, r] of Object.entries(b)) {
  test(`the plain miss ${name}: every word the rules give matches the arena`, () => {
    const p = new Map(
      Object.entries(r.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]),
    );
    let n = 0;
    for (const [block, words] of missWords({ rolls: r.rolls, phi: r.phi, camera: true })(r.ptrs, p))
      for (const [offset, word] of words) {
        assert.equal(word, r.after[r.ptrs[block] + offset], `block ${block} +${offset}`);
        n++;
      }
    assert.ok(n > 650, `${n} words`);
    // (the other parity is wrong: 122 words on BM2)
    const wrong = missWords({ rolls: r.rolls, phi: 1 - r.phi, camera: true })(r.ptrs, p).flatMap(
      ([block, words]) => words.filter(([o, w]) => w !== r.after[r.ptrs[block] + o]),
    );
    assert.ok(wrong.length > 0);
  });
}
