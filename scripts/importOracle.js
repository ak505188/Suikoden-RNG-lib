// Imports an oracle package of the Suikoden-Bizhawk-HUD recordings (enemy_profiles/vfx_effects/oracle_gen) as test fixtures and registers it in test/fixtures/heap/tables/oracles.json,
// which test/helpers/oracleManifest.js appends to the hand-written entries: a new enemy then needs no test edit.
// usage: node scripts/importOracle.js --from <oracle_gen dir> --name <package name> --enemies KEY[,KEY] --index <F1 draw index of round 1> [--label "a Dwarf"] [--timed] [--rounds N] [--casts 1,2,3] [--seeds 9e3779b1,...]
//                                    [--gap-free N] [--gap-menu N] [--parties slow,fast] [--party L|N]
// `--party N` imports ASK 52's recorded party (N-slow / N-fast) instead of the default L-fire one; test/helpers/oracleStart.js picks its character fixture by the entry's `party` field.
// Files copied, per party (slow = L-fire-slow, fast = L-fire; N-slow/N-fast with --party N): <name>_<party>_<seed>_r<k>_prompt.{bin,json} into test/fixtures/heap/oracle_<name>_<slow|fast>/ (plus its hits.json when
// --timed: <from>/<name>_<party>_hits.json), the cast files heap_after_move_words_<name>_<party>_cast_r<k>.txt into test/fixtures/heap/. Without --gap-* the gap ceilings start loose
// (free 100, menu 6000): run the test, then tighten them to what the report shows. Re-importing a package keeps the entry's other fields (escapable, script, menuDelay, castSeeds, openSpells, timed, rounds, seeds).
import fs from 'node:fs';
import path from 'node:path';

/** @param {string} flag */
const arg = (flag) => {
  const i = process.argv.indexOf(flag);
  return i < 0 ? undefined : process.argv[i + 1];
};
const from = arg('--from');
const name = arg('--name');
const enemies = arg('--enemies')?.split(',');
const index = Number(arg('--index'));
if (!from || !name || !enemies || Number.isNaN(index)) {
  console.error(
    'usage: node scripts/importOracle.js --from <oracle_gen dir> --name <name> --enemies KEY[,KEY] --index <0|1> [--label ...] [--timed] [--rounds N] [--casts 1,2,3] [--parties slow,fast]',
  );
  process.exit(1);
}
const FIXTURES = new URL('../test/fixtures/heap/', import.meta.url).pathname;
const registry = path.join(FIXTURES, 'tables', 'oracles.json');
/** @type {Record<string, unknown>[]} */
const entries = fs.existsSync(registry) ? JSON.parse(fs.readFileSync(registry, 'utf8')) : [];
const PARTY_TAGS = {
  L: { slow: 'L-fire-slow', fast: 'L-fire' },
  N: { slow: 'N-slow', fast: 'N-fast' },
};
const partyKey = /** @type {'L' | 'N'} */ (arg('--party') ?? 'L');
const PARTY = PARTY_TAGS[partyKey];
for (const party of /** @type {('slow' | 'fast')[]} */ (
  (arg('--parties') ?? 'slow,fast').split(',')
)) {
  const tag = PARTY[party];
  const dir = path.join(FIXTURES, `oracle_${name}_${party}`);
  fs.mkdirSync(dir, { recursive: true });
  const prompts = fs
    .readdirSync(from)
    .filter((f) => f.startsWith(`${name}_${tag}_`) && /_r\d+_prompt\.(bin|json)$/.test(f));
  if (prompts.length === 0) {
    console.warn(`no ${tag} prompt files for ${name} in ${from}: skipped`);
    continue;
  }
  for (const f of prompts) fs.copyFileSync(path.join(from, f), path.join(dir, f));
  const hits = path.join(from, `${name}_${tag}_hits.json`);
  if (arg('--timed') !== undefined || process.argv.includes('--timed')) {
    if (!fs.existsSync(hits)) throw new Error(`--timed needs ${hits}`);
    fs.copyFileSync(hits, path.join(dir, 'hits.json'));
  }
  const casts = fs
    .readdirSync(from)
    .filter((f) => f.startsWith(`heap_after_move_words_${name}_${tag}_cast_r`));
  for (const f of casts) fs.copyFileSync(path.join(from, f), path.join(FIXTURES, f));
  const entry = {
    name,
    label: `${arg('--label') ?? name}${party === 'fast' ? ', fast party' : ''}`,
    dir: `oracle_${name}_${party}`,
    enemies,
    ...(process.argv.includes('--timed') ? { timed: true } : {}),
    ...(party === 'fast' ? { fast: true } : {}),
    ...(partyKey !== 'L' ? { party: partyKey } : {}),
    index,
    ...(arg('--rounds') ? { rounds: Number(arg('--rounds')) } : {}),
    ...(arg('--seeds') ? { seeds: arg('--seeds')?.split(',') } : {}),
    casts: arg('--casts')?.split(',').map(Number) ?? (casts.length ? [1, 2, 3] : []),
    gap: { free: Number(arg('--gap-free') ?? 100), menu: Number(arg('--gap-menu') ?? 6000) },
  };
  const at = entries.findIndex((e) => e.dir === entry.dir);
  if (at >= 0) {
    // (a re-import keeps what the entry holds that this script does not write, escapable / script / menuDelay / castSeeds / openSpells ..., and the flags it was not given again: timed, rounds, seeds)
    const WRITTEN = new Set([
      'name',
      'label',
      'dir',
      'enemies',
      'fast',
      'party',
      'index',
      'casts',
      'gap',
    ]);
    const kept = Object.fromEntries(
      Object.entries(entries[at]).filter(([k]) => !WRITTEN.has(k) && !(k in entry)),
    );
    entries[at] = { ...entry, ...kept };
  } else entries.push(entry);
  console.log(`${entry.dir}: ${prompts.length / 2} prompt arenas, ${casts.length} cast files`);
}
fs.writeFileSync(registry, `${JSON.stringify(entries, null, 1)}\n`);
