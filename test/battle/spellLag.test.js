import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { SPELLS } from '../../lib/Game/Magic/Spells.js';
import { MIN_LAG, SPELL_LAG, spellLag } from '../../lib/Game/Magic/SpellLag.js';
import { buildLag, parseCsv } from '../../scripts/generateSpellLag.js';

// SpellLag.js is generated from the ASK 128 recordings' CSV (the copy in the fixtures): the table is in step with it, only the spells with lag are in it, and every name is a spell of the lib.
const rows = ['spell_durations.csv', 'spell_durations_ask129.csv'].flatMap((name) =>
  parseCsv(fs.readFileSync(new URL(`../fixtures/spells/${name}`, import.meta.url), 'utf8')),
);

describe('the spells lag table', () => {
  const { lag, report } = buildLag(rows);

  it('is the generator output of the recorded CSV', () => {
    assert.deepStrictEqual(SPELL_LAG, lag);
  });

  it('holds spells that lag by at least the minimum, each a spell of the lib', () => {
    const names = new Set(Object.values(SPELLS).map((s) => s.name));
    for (const [name, frames] of Object.entries(SPELL_LAG)) {
      assert.ok(names.has(name), name);
      assert.ok(frames >= MIN_LAG, name);
    }
    for (const { spell, median } of report)
      assert.strictEqual(spell in SPELL_LAG, median >= MIN_LAG, spell);
  });

  it('has the heavy spells: Explosion, Thor and Water Dragon lag by hundreds of frames, the Unites and the loader-window spells none', () => {
    assert.ok(spellLag(SPELLS.EXPLOSION) > 300);
    assert.ok(spellLag(SPELLS.THOR) > 150);
    assert.ok(spellLag(SPELLS.WATER_DRAGON) > 250);
    assert.strictEqual(spellLag(SPELLS.DROPS_OF_KINDNESS), 0);
    assert.strictEqual(spellLag(SPELLS.FLAMING_ARROWS), 0);
    assert.ok(spellLag(SPELLS.HELL) > 400);
  });
});
