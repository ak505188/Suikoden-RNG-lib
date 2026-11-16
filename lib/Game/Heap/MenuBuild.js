/**
 * The bits the Fight menu build writes in the 44 blocks it allocates (v1.0 fight_menu_build 0x800ea040 and its callees: the gradient, window object, text / attribute and
 * primitive builders, the cursor): for any party and enemy count. Port of the RE agent's menu_build_exact.py / MenuBuildExact.mjs (Suikoden-Bizhawk-HUD, ASK 86), which reproduced the
 * rebuild frame of the F1 recording byte for byte (8951 bytes, 0 differences).
 */

/** The 8 windows: [type, x, y, width, height] (table 0x8017022c); window 1's height is the living enemy count */
const WINDOWS = [
  [2, -150, 42, 17, 6],
  [2, 30, -96, 15, 1],
  [2, -150, -96, 10, 4],
  [2, 2, 42, 6, 6],
  [0, -104, -24, 26, 2],
  [0, -104, -18, 26, 1],
  [0, -20, -18, 5, 3],
  [1, -150, -96, 20, 9],
];
const UV_TYPE_0 = [0, 12, 24, 36, 48, 60, 72, 84, 96].map((u) => [u, 0]);
const UV_TYPE_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64].map((v) => [120, v]);

/** The roles of the 44 blocks, in allocation order */
export const MENU_BLOCK_ROLES = (() => {
  /** @type {[string, number][]} */
  const roles = [['menu', 0]];
  for (let k = 0; k < 8; k++)
    roles.push(['win', k], ['text16', k], ['attr', k], ['prim0', k], ['prim1', k]);
  roles.push(['cursor', 0], ['buf6000', 0], ['buf6000', 1]);
  return roles;
})();

/**
 * @typedef {Object} MenuParams
 * @property {number[]} partyList - the 1-based slot of the member shown in each row, in order
 * @property {number[]} partyFlags - per row: 1 when the member can be chosen (alive, no blocking status)
 * @property {number[]} enemyList - the slots of the living enemies (7 on)
 * @property {number} enemies - their count (window 1's height)
 * @property {number} tbl - table 0x801764cc[battle +0x1b90] (2 in every dump)
 * @property {number} shade - 0 for the usual semi-transparent primitives
 */

/**
 * @param {number[]} payloads - the 44 blocks' payload addresses, in allocation order
 * @param {MenuParams} p
 * @returns {Map<number, [number, number]>} byte address -> [bit mask, value]
 */
export function menuBuildWrites(payloads, p) {
  if (payloads.length !== 44) throw new Error('44 blocks expected');
  const at = (/** @type {string} */ role, k = 0) =>
    payloads[MENU_BLOCK_ROLES.findIndex(([a, b]) => a === role && b === k)];
  /** @type {Map<number, [number, number]>} */
  const m = new Map();
  const b = (/** @type {number} */ a, /** @type {number} */ v, mask = 0xff) => {
    const [oldMask, oldValue] = m.get(a) ?? [0, 0];
    m.set(a, [oldMask | mask, (oldValue & ~mask) | (v & mask)]);
  };
  const h = (/** @type {number} */ a, /** @type {number} */ v) => {
    b(a, v & 0xff);
    b(a + 1, (v >> 8) & 0xff);
  };
  const w = (/** @type {number} */ a, /** @type {number} */ v) => {
    for (let i = 0; i < 4; i++) b(a + i, (v >> (8 * i)) & 0xff);
  };
  const menu = payloads[0];
  w(menu + 4, 0);
  const wins = [...Array(8).keys()].map((k) => at('win', k));
  wins.forEach((x, k) => w(menu + 0x31c4 + 4 * k, x));
  const cursor = at('cursor');
  w(menu + 0x31e4, cursor);
  p.partyList.forEach((member, j) => {
    w(menu + 0x1c + 4 * j, member);
    w(menu + 0xb4 + 4 * j, p.partyFlags[j]);
  });
  p.enemyList.forEach((e, n) => w(menu + 0x38 + 4 * n, e));
  for (let i = 0; i < 13; i++) {
    const s = menu + 0x100 + 0x3bc * i;
    for (const buffer of [4, 0x1c4])
      for (let t = 0; t < 16; t++) {
        const q = s + buffer + 0x1c * t;
        b(q + 3, 6);
        b(q + 7, 0x30);
        const [c01, c2] =
          t < 8
            ? [(t << 4) & 0xff, (16 + 16 * t) & 0xff]
            : [(-16 * t) & 0xff, ((15 - t) * 16) & 0xff];
        for (const o of [4, 5, 6, 0xc, 0xd, 0xe]) b(q + o, c01);
        for (const o of [0x14, 0x15, 0x16]) b(q + o, c2);
      }
    h(s, 0);
    h(s + 0x384, 0x10);
    h(s + 0x386, 0);
    h(s + 0x388, 0);
    h(s + 0x38a, 0);
    for (const o of [0x38c, 0x390, 0x394, 0x39c, 0x3a0]) w(s + o, 0);
    // (the +0x398 word keeps its low 12 bits: bits 12-31 are written)
    b(s + 0x399, 0x00, 0xf0);
    b(s + 0x39a, 0x01);
    b(s + 0x39b, 0x00);
  }
  for (let i = 0; i < 13; i++) w(menu + 0xcc + 4 * i, 1);
  for (let k = 0; k < 8; k++) {
    let [type, x, y, width, height] = WINDOWS[k];
    if (k === 1) height = p.enemies;
    const o = wins[k];
    const cells = width * height;
    const cellWidth = 8;
    const cellHeight = type === 2 ? 10 : 12;
    b(o + 7, type);
    b(o + 0x11, cellWidth);
    b(o + 0x12, cellHeight);
    h(o + 0x3c, x);
    h(o + 0x3e, y);
    b(o + 8, width);
    b(o + 9, height);
    b(o + 1, 0);
    b(o + 2, 0);
    h(o + 0x20, 0);
    b(o + 0x13, 0);
    b(o, 2);
    h(o + 0x40, width * cellWidth);
    h(o + 0x42, height * cellHeight);
    w(o + 0x54, 0);
    b(o + 4, p.tbl);
    h(o + 0x14, 0);
    h(o + 0x16, 0);
    b(o + 3, p.tbl);
    const text = at('text16', k);
    const attr = at('attr', k);
    w(o + 0x4c, text);
    w(o + 0x50, attr);
    for (let i = 0; i < cells; i++) {
      h(text + 2 * i, 0x10);
      b(attr + i, 0);
    }
    b(o + 0xe, 9);
    const prims = [at('prim0', k), at('prim1', k)];
    w(o + 0x24, prims[0]);
    w(o + 0x28, prims[1]);
    const step = type === 2 ? 8 : 12;
    const table = type === 2 ? UV_TYPE_2 : UV_TYPE_0;
    for (const base of prims)
      for (let r = 0; r < 9; r++) {
        const q = base + 40 * r;
        const [u, v] = table[r];
        b(q + 3, 9);
        b(q + 7, 0x2c | 1 | (p.shade === 0 ? 2 : 0));
        h(q + 0xe, 0x7e3f);
        h(q + 0x16, 0x000f);
        b(q + 0xc, u);
        b(q + 0xd, v);
        b(q + 0x14, u + step);
        b(q + 0x15, v);
        b(q + 0x1c, u);
        b(q + 0x1d, v + step);
        b(q + 0x24, u + step);
        b(q + 0x25, v + step);
        const decrement = (/** @type {number} */ offset) => {
          const [mask, value] = /** @type {[number, number]} */ (m.get(q + offset));
          m.set(q + offset, [mask, (value - 1) & 0xff]);
        };
        if (r === 0) [0x1d, 0x25, 0x14, 0x24].forEach(decrement);
        else if (r === 5 || r === 6) [0x14, 0x24].forEach(decrement);
        else if (r === 7 || r === 8) [0x1d, 0x25].forEach(decrement);
      }
  }
  const [, x2, y2] = WINDOWS[2];
  b(cursor + 4, 0);
  b(cursor + 5, 0);
  b(cursor + 6, 10);
  b(cursor + 7, 1);
  h(cursor + 0x18, x2);
  h(cursor + 0x1a, y2 - 2);
  h(cursor + 0x1c, 80);
  b(cursor + 2, 0);
  b(cursor + 3, 0);
  b(cursor + 1, 0);
  w(cursor + 0x20, wins[2]);
  b(cursor, 1);
  h(cursor + 0x1e, 10);
  return m;
}

/**
 * The build's inputs as the first prompt's menu holds them (the party rows' slots and flags, the living enemies, window 1's height, the table byte): read from the menu object and
 * its windows in a dump taken with the menu open.
 * @param {Uint8Array} arena @param {number} menu - the menu object's payload address (the dump's menuState)
 * @param {number} [base] - the arena's base address
 * @returns {MenuParams}
 */
export function menuParamsFromArena(arena, menu, base = 0x80182000) {
  const view = new DataView(arena.buffer, arena.byteOffset, arena.byteLength);
  const u32 = (/** @type {number} */ a) => view.getUint32(a - base, true);
  const u8 = (/** @type {number} */ a) => view.getUint8(a - base);
  /** @type {number[]} */
  const partyList = [];
  /** @type {number[]} */
  const partyFlags = [];
  for (let j = 0; j < 6; j++) {
    const slot = u32(menu + 0x1c + 4 * j);
    if (slot < 1 || slot > 6) break;
    partyList.push(slot);
    partyFlags.push(u32(menu + 0xb4 + 4 * j));
  }
  const windows = [...Array(8).keys()].map((k) => u32(menu + 0x31c4 + 4 * k));
  const enemies = u8(windows[1] + 9);
  /** @type {number[]} */
  const enemyList = [];
  for (let n = 0; n < enemies; n++) {
    const slot = u32(menu + 0x38 + 4 * n);
    if (slot < 7 || slot > 12) break;
    enemyList.push(slot);
  }
  // (windows 0-2 clear their +3 byte after the build: window 3's +4 holds the table byte)
  return { partyList, partyFlags, enemyList, enemies, tbl: u8(windows[3] + 4), shade: 0 };
}

/**
 * The payload sizes the 44 blocks have for these parameters (window 1 grows with the living enemies, a window's text is 2 w h bytes and its attributes w h): a rebuild whose blocks differ
 * (an enemy died, another party size) is not the build the parameters describe.
 * @param {MenuParams} p
 * @returns {number[]}
 */
export function menuBlockSizes(p) {
  const sizes = [12776];
  for (let k = 0; k < 8; k++) {
    const [, , , width, height] = WINDOWS[k];
    const cells = width * (k === 1 ? p.enemies : height);
    sizes.push(88, 2 * cells, cells, 360, 360);
  }
  sizes.push(36, 6000, 6000);
  // (the allocator rounds a request up to 8 bytes)
  return sizes.map((n) => (n + 7) & ~7);
}
