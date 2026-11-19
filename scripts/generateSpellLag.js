// Generates lib/Game/Magic/SpellLag.js from the RE agent's spell_durations.csv (Suikoden-Bizhawk-HUD enemy_profiles/vfx_effects/ask128, ASK 128): per party spell the median over its recorded scenes and
// seeds of the lag frames its round has over the same scene's and seed's all-Defend round (which has none), a spell with less than MIN_LAG left out.
// usage: node scripts/generateSpellLag.js [path to the CSV]   (then prettier --write lib/Game/Magic/SpellLag.js)
// The CSV's columns: kind,spell,scene,seed,frames,lag,ticks,resolveFrame,resolveTick,busyClearFrame,busyClearTick,controlTicks,idx (kind: cast | control | attack | item).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MIN_LAG } from '../lib/Game/Magic/SpellLag.js';
import { SPELLS } from '../lib/Game/Magic/Spells.js';

const SOURCE = process.argv[2]
  ? path.resolve(process.argv[2])
  : fileURLToPath(
      new URL(
        '../../Suikoden-Bizhawk-HUD/enemy_profiles/vfx_effects/ask128/spell_durations.csv',
        import.meta.url,
      ),
    );

/** @param {string} text @returns {Record<string, string>[]} */
export function parseCsv(text) {
  const [head, ...lines] = text.trim().split('\n');
  const names = head.split(',').map((s) => s.trim());
  return lines
    .filter((l) => l.trim())
    .map((l) => Object.fromEntries(l.split(',').map((v, i) => [names[i], v.trim()])));
}

/** The spells by their name without spaces or case: the CSV has `WaterOfKindness`, and `Explosion27` where the spell was cast from the Rage rune's slot */
const LIB_NAMES = new Map(
  Object.values(SPELLS).map((s) => [s.name.toLowerCase().replace(/[^a-z]/g, ''), s.name]),
);
/** @param {string} csvName @returns {string | undefined} */
const libName = (csvName) =>
  LIB_NAMES.get(
    csvName
      .replace(/\d+$/, '')
      .toLowerCase()
      .replace(/[^a-z]/g, ''),
  );

/**
 * Spells ASK 128 could not measure (the round never returns a Fight prompt), with the earlier recording they come from.
 * @type {Record<string, { lag: number, source: string }>}
 */
export const MANUAL = {
  Hell: {
    lag: 444,
    source:
      'ASK 128: 444 lag frames between the cast start and the first round-end allocation (the round never completes: Hell kills every enemy, whatever its HP, and the battle ends); ASK 63 had 441 to the death flag',
  },
};

/** @param {number[]} values @returns {number} */
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/**
 * @param {Record<string, string>[]} rows
 * @returns {{ lag: Record<string, number>, report: { spell: string, runs: number, min: number, max: number, median: number }[] }}
 */
export function buildLag(rows) {
  /** @type {Map<string, number>} the lag of each scene and seed's all-Defend round */
  const control = new Map();
  for (const r of rows)
    if (r.kind === 'control' && r.spell === 'Defend')
      control.set(`${r.scene}/${r.seed}`, Number(r.lag));
  /** @type {Map<string, number[]>} */
  const bySpell = new Map();
  for (const r of rows) {
    if (r.kind !== 'cast') continue;
    const base = control.get(`${r.scene}/${r.seed}`) ?? 0;
    const name = libName(r.spell);
    if (!name) {
      console.warn(`${r.spell}: not a spell of the lib`);
      continue;
    }
    bySpell.set(name, [...(bySpell.get(name) ?? []), Number(r.lag) - base]);
  }
  /** @type {Record<string, number>} */
  const lag = {};
  const report = [];
  for (const [spell, values] of [...bySpell].sort((a, b) => a[0].localeCompare(b[0]))) {
    const m = median(values);
    report.push({
      spell,
      runs: values.length,
      min: Math.min(...values),
      max: Math.max(...values),
      median: m,
    });
    if (m >= MIN_LAG) lag[spell] = m;
  }
  for (const [name, { lag: n }] of Object.entries(MANUAL))
    if (!bySpell.has(name) && n >= MIN_LAG) lag[name] = n;
  return { lag, report };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { lag, report } = buildLag(parseCsv(fs.readFileSync(SOURCE, 'utf8')));
  for (const r of report)
    console.log(
      r.spell.padEnd(20),
      'runs',
      r.runs,
      'lag',
      r.min,
      '..',
      r.max,
      'median',
      r.median,
      r.median >= MIN_LAG ? '' : '(left out)',
    );
  const current = fs.readFileSync(
    new URL('../lib/Game/Magic/SpellLag.js', import.meta.url),
    'utf8',
  );
  const entries = Object.entries(lag).map(([name, n]) => `  ${JSON.stringify(name)}: ${n},`);
  fs.writeFileSync(
    new URL('../lib/Game/Magic/SpellLag.js', import.meta.url),
    current.replace(
      /export const SPELL_LAG = \{[\s\S]*?\};/,
      `export const SPELL_LAG = {\n${entries.join('\n')}\n};`,
    ),
  );
}
