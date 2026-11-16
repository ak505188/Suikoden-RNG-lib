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

// The other attackers (ASK 82, AQ recordings, round 2): Luc's own entry on the fight camera, Hix / Flik / Viktor the generic entry on the round's class camera. The dumps are the frame before
// the frees, where the header's depth word is still the live one (the free routine takes one off: the model's words are the ones after it).
const fixture82 = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/party_spark_ask82.json', import.meta.url),
    'utf8',
  ),
);

for (const [name, f] of Object.entries(fixture82)) {
  test(`${name}: the spark's 53 words match the recording (the depth word one lower after the frees)`, () => {
    const prior = new Map(
      Object.entries(f.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]),
    );
    const table = hitSparkWords({
      kind: f.kind,
      cameraClass: f.cameraClass ?? undefined,
      buffer: f.buffer,
      header: f.header,
      arrays: f.arrays,
      blocks: [0, 1, 2],
      prior,
    });
    const base = [f.header, ...f.arrays];
    let n = 0;
    for (const [block, words] of table)
      for (const [offset, word] of words) {
        const live = f.after[base[block] + offset];
        assert.equal(
          word,
          block === 0 && offset === 12 ? live - 1 : live,
          `block ${block} +${offset}`,
        );
        n++;
      }
    assert.equal(n, 53);
  });
}

// ASK 83: the normal hits of McDohl, Cleo and Luc (entries 1, 2, 0 on the class camera, clut 7) and the crits of Hix, Flik and Viktor (McDohl's entry 0x12 on the fight camera), forced with
// rigged seeds. The dumps are the frame before the frees, as above.
const fixture83 = JSON.parse(
  fs.readFileSync(
    new URL('../fixtures/heap/oracle_neclord/party_spark_ask83.json', import.meta.url),
    'utf8',
  ),
);

for (const [name, f] of Object.entries(fixture83)) {
  test(`${name}: the spark's 53 words match the recording`, () => {
    const prior = new Map(
      Object.entries(f.before).map(([a, w]) => [Number(a), /** @type {number} */ (w)]),
    );
    const table = hitSparkWords({
      kind: f.kind,
      cameraClass: f.cameraClass ?? undefined,
      buffer: f.buffer,
      header: f.header,
      arrays: f.arrays,
      blocks: [0, 1, 2],
      prior,
    });
    const base = [f.header, ...f.arrays];
    let n = 0;
    for (const [block, words] of table)
      for (const [offset, word] of words) {
        const live = f.after[base[block] + offset];
        assert.equal(
          word,
          block === 0 && offset === 12 ? live - 1 : live,
          `block ${block} +${offset}`,
        );
        n++;
      }
    assert.equal(n, 53);
  });
}
