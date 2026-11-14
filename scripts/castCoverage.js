// Writes test/fixtures/heap/tables/cast_coverage.json: per registered oracle, the recorded spell casts (five spells, after 1-3 Defend rounds) and how many of them read a word the
// simulator cannot give (`uncertainCasts`). That is what matters for the search: the arena-wide gaps mostly lie where no spell allocates (every enemy move frees what it allocates, so
// only stale words and the status icons persist). heapCoverage.js reads the file.
// usage: node scripts/castCoverage.js
import fs from 'node:fs';
import { ORACLES } from '../test/helpers/oracleManifest.js';
import { castOracle, PARTY_TAGS } from '../test/helpers/oracleStart.js';
import { liveWords } from '../test/helpers/heapAfterMoves.js';

/** @type {Record<string, { casts: number, unknown: number, bySpell: Record<string, number> }>} */
const out = {};
for (const oracle of ORACLES) {
  const tag = PARTY_TAGS[oracle.party ?? 'L'][oracle.fast ? 'fast' : 'slow'];
  const entry = (out[`${oracle.name}${oracle.fast ? '/fast' : ''}`] = {
    casts: 0,
    unknown: 0,
    bySpell: {},
  });
  for (const before of oracle.casts ?? [1, 2, 3]) {
    const live = liveWords(
      /** @type {any} */ (oracle.name),
      'after_move',
      `_${tag}_cast_r${before + 1}`,
    );
    for (const spell of ['FlamingArrow', 'Explosion', 'Thor', 'BlackShadow', 'Hell']) {
      for (const seed of Object.keys(live[spell] ?? {})) {
        const sim = castOracle(oracle, seed, before, spell);
        entry.casts++;
        if (sim.uncertain > 0) {
          entry.unknown++;
          entry.bySpell[spell] = (entry.bySpell[spell] ?? 0) + 1;
        }
      }
    }
  }
}
fs.writeFileSync(
  new URL('../test/fixtures/heap/tables/cast_coverage.json', import.meta.url),
  `${JSON.stringify(out, null, 1)}\n`,
);
const total = Object.values(out).reduce((n, e) => n + e.casts, 0);
const unknown = Object.values(out).reduce((n, e) => n + e.unknown, 0);
console.log(`${total} casts, ${unknown} read an unknown word`);
