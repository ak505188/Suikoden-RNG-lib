/**
 * Extracts the six blocks of Cleo's weapon effect from the two recordings of ASK 87 / 95 (Suikoden-Bizhawk-HUD enemy_profiles/neclord_ve3: CCw, a hit on the class-1 camera,
 * and MY6, a plain miss on the class-2 camera) into test/fixtures/heap/oracle_neclord/weapon_effect_ask95.json: the words after the free and the words the blocks held before
 * the effect's allocation.
 * Usage: node scripts/generateWeaponFixture.js [path to enemy_profiles/neclord_ve3]
 */
import fs from 'node:fs';

const DIR = process.argv[2] ?? '../Suikoden-Bizhawk-HUD/enemy_profiles/neclord_ve3';
const BASE = 0x80182000;
/** the effect's blocks: header (13 words), two packet arrays (10), holder (6), two echo arrays (10): the addresses descend from the header */
const SIZES = [13, 10, 10, 6, 10, 10];
const RUNS = {
  CCw: { header: 0x80190be0, after: 'CCw_f939', before: 'CCw_f921', cameraClass: 1, miss: false },
  MY6: { header: 0x8018abc0, after: 'MY6_f162', before: 'MY6_f114', cameraClass: 2, miss: true },
};

const out = {};
for (const [tag, run] of Object.entries(RUNS)) {
  const after = fs.readFileSync(`${DIR}/${run.after}.bin`);
  const before = fs.readFileSync(`${DIR}/${run.before}.bin`);
  const word = (/** @type {Buffer} */ b, /** @type {number} */ a) => b.readUInt32LE(a - BASE);
  const header = run.header;
  const a0 = word(after, header + 40);
  const a1 = word(after, header + 44);
  const holder = a1 - 0x20;
  const echo = [word(after, holder + 16), word(after, holder + 20)];
  const ptrs = [header, a0, a1, holder, ...echo];
  /** @type {Record<number, number>} */
  const afterWords = {};
  /** @type {Record<number, number>} */
  const beforeWords = {};
  ptrs.forEach((p, i) => {
    for (let k = 0; k < SIZES[i]; k++) {
      afterWords[p + 4 * k] = word(after, p + 4 * k);
      beforeWords[p + 4 * k] = word(before, p + 4 * k);
    }
  });
  out[tag] = {
    cameraClass: run.cameraClass,
    miss: run.miss,
    slot: 6,
    buffer: 1,
    ptrs,
    after: afterWords,
    before: beforeWords,
  };
}
fs.writeFileSync(
  new URL('../test/fixtures/heap/oracle_neclord/weapon_effect_ask95.json', import.meta.url),
  JSON.stringify(out),
);
