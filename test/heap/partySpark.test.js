import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hitSparkWords } from '../../lib/Game/Heap/HitSpark.js';

// A party hit's spark on Neclord (ASK 81, AH2 recordings: McDohl's at frame 606, Cleo's at 683): the header and both packet arrays, word for word,
// from the words the blocks held before the spark and the draw buffer of the spawn.
const fixture = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/party_spark_ask81.json', import.meta.url),
    'utf8',
  ),
);

for (const [kind, buffer] of /** @type {const} */ ([
  ['HERO', 1],
  ['CLEO', 0],
])) {
  test(`${kind}: the spark's 53 words match the recording`, () => {
    const f = fixture[kind];
    const prior = new Map(
      Object.entries(f.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]),
    );
    const table = hitSparkWords({
      kind,
      buffer,
      header: f.header,
      arrays: f.arrays,
      blocks: [0, 1, 2],
      prior,
    });
    const base = [f.header, ...f.arrays];
    let n = 0;
    for (const [block, words] of table)
      for (const [offset, word] of words) {
        assert.equal(word, f.after[base[block] + offset], `block ${block} +${offset}`);
        n++;
      }
    assert.equal(n, 53);
  });

  test(`${kind}: the wrong draw buffer does not reproduce it`, () => {
    const f = fixture[kind];
    const prior = new Map(
      Object.entries(f.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]),
    );
    const table = hitSparkWords({
      kind,
      buffer: 1 - buffer,
      header: f.header,
      arrays: f.arrays,
      blocks: [0, 1, 2],
      prior,
    });
    const base = [f.header, ...f.arrays];
    const wrong = table.flatMap(([block, words]) =>
      words.filter(([o, w]) => w !== f.after[base[block] + o]),
    );
    assert.ok(wrong.length > 0);
  });
}
