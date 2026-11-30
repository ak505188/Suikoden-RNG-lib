/**
 * The Fight menu on the heap: its names, the rebuilt blocks and their words, the closing stream and the drawn text (the pieces VfxHeap.roundEnd and the casts call).
 */

import { menuObjectWrites } from './MenuObject.js';
import { MANUAL_ROUTE_WORDS } from './MenuRouteWords.js';
import { glyphName, menuStream, popupPrimWords, primBuildWords, windowText } from './MenuStream.js';
import { closeMenuFrames } from './MenuClose.js';

/** The cells (width x height) of the windows 3 to 7 (MenuBuild.js WINDOWS) */
const BLANK_WINDOW_CELLS = [36, 52, 26, 15, 180];

/** The old menu's blocks (indexes) of the never-opened windows 3-7: text and attribute arrays, window 7's prim arrays */
const QUIET_OLD = new Set([15, 16, 20, 21, 25, 26, 30, 31, 35, 36, 37, 38]);

/**
 * The Fight menu on the heap: its names, the rebuilt blocks and their words, the closing stream and the drawn text (the pieces VfxHeap.roundEnd and the casts call).
 */
export class MenuModel {
  /** @param {import('./VfxHeap.js').default} heap */
  constructor(heap) {
    this.heap = heap;
  }

  /**
   * The names the Fight menu shows, read from the prompt's text cells (the party's in window 0, the enemies' in window 1): they do not change in a fight.
   * @returns {{ party: string[], enemies: string[] } | undefined}
   */
  readMenuNames() {
    const [t0, t1] = [this.heap.menuBlocks[0], this.heap.menuBlocks[5]];
    if (t0 === undefined || t1 === undefined) return undefined;
    const cells = (
      /** @type {number} */ ptr,
      /** @type {number} */ from,
      /** @type {number} */ n,
    ) => {
      const out = [];
      for (let i = from; i < from + n; i++) {
        const a = ptr + ((2 * i) & ~3);
        const word =
          this.heap.state.known.get(a) ??
          (this.heap.state.unknown.has(a) ? undefined : this.heap.state.heap.u32(a));
        // (an enemy row's last cell, the odd one of a lone enemy's text block, is blank under any name that fits: a name has at most 14 characters)
        if (word === undefined && n === 15 && i === from + 14) {
          out.push(0x10);
          continue;
        }
        if (word === undefined) return undefined;
        out.push(i % 2 === 0 ? word & 0xffff : word >>> 16);
      }
      return out;
    };
    const party = [];
    for (let r = 0; r < 6; r++) {
      const row = cells(t0, r * 17, 8);
      const name = row && glyphName(row);
      if (name === undefined || name === '') return undefined;
      party.push(name);
    }
    const enemies = [];
    const rows = Math.floor(((this.heap.state.heap.u32(t1 - 4) - 1) * 8) / 30);
    for (let r = 0; r < rows; r++) {
      const row = cells(t1, r * 15, 15);
      const name = row && glyphName(row);
      if (name === undefined || name === '') return undefined;
      enemies.push(name);
    }
    return { party, enemies };
  }

  /**
   * The next prompt's Fight menu: the text cells and attributes of the three windows and the stream the draw writes into the two packet blocks, from the
   * party's HP at the round's end (the menu stream tests: every word of 162 prompts). A text cell with a blank has no packet, so the stream's length follows the
   * digits of the HP; what lies past it is what the closing menu and the earlier stream left.
   * @param {(number | null)[]} ptrs - the rebuild's blocks
   * @param {{ hp: number[], maxHp: number[], enemyAlive?: boolean[], roundRanges?: [number, number][], moveRanges?: [number, number][] }} info - `roundRanges`: the blocks the round allocated before the rebuild, given for a bulk round only; `moveRanges`: the same always, for the part-written words (a word under a move's block, not a table's, keeps nothing of the old menu)
   */
  drawMenu(ptrs, { hp, maxHp, enemyAlive, roundRanges = [], moveRanges = [] }) {
    const names = /** @type {{ party: string[], enemies: string[] }} */ (this.heap.menuNames);
    // (the menu lists the living enemies only, so after one has left its names are compacted while the battle's slots are not: `enemySlots` keeps which slot each listed name is)
    const slots =
      this.heap.enemySlots?.length === names.enemies.length
        ? this.heap.enemySlots
        : names.enemies.map((_, i) => i);
    const keep = slots.map((slot) => enemyAlive?.[slot] ?? true);
    const living = names.enemies.filter((_, k) => keep[k]);
    this.heap.enemySlots = slots.filter((_, k) => keep[k]);
    const windows = windowText({
      party: names.party.map((name, i) => ({ name, hp: hp[i] ?? 0, maxHp: maxHp[i] ?? 0 })),
      enemies: living,
      canRun: !this.heap.letGo,
    });
    if (!windows) return;
    /** @type {(addr: number, word: number) => void} */
    const put = (addr, word) => {
      this.heap.state.heap.over.set(addr, word >>> 0);
      this.heap.state.known.set(addr, word >>> 0);
      this.heap.state.partial.delete(addr);
      this.heap.state.unknown.delete(addr);
    };
    // the text (two 16-bit cells a word) and the attributes (a byte a cell) of window k, in the blocks the rebuild allocated
    windows.forEach((win, k) => {
      const [text, attr] = [ptrs[2 + 5 * k], ptrs[3 + 5 * k]];
      // (the last cells of a window whose size is not a whole word: the rest of the word is what the same block held in the menu before, where the snapshot has it)
      /** @param {number | null | undefined} block @param {number} offset @param {number} value @param {number} mask */
      const partWord = (block, offset, value, mask) => {
        if (block === null || block === undefined || this.heap.roundMoves.bulk) return;
        const addr = block + (offset & ~3);
        // (a word the round left unknown (a move table's cleared word) has other bytes than the old menu's: the Imperial Guards' hit left 0x197f in the top half of a word the menu had as 0x1918)
        if (this.heap.underMoveBlock(addr, moveRanges)) return;
        const old = this.heap.menuSnapshot.get(block)?.words.get(addr);
        if (old !== undefined) put(addr, ((old & ~mask) | (value & mask)) >>> 0);
      };
      if (text !== null && text !== undefined)
        for (let i = 0; i + 1 < win.text.length; i += 2)
          put(text + 2 * i, win.text[i] | (win.text[i + 1] << 16));
      if (win.text.length % 2 === 1) {
        const i = win.text.length - 1;
        partWord(text, 2 * i, win.text[i] << (16 * (i % 2)), 0xffff << (16 * (i % 2)));
      }
      if (attr !== null && attr !== undefined)
        for (let i = 0; i + 3 < win.attr.length; i += 4)
          put(
            attr + i,
            win.attr[i] |
              (win.attr[i + 1] << 8) |
              (win.attr[i + 2] << 16) |
              (win.attr[i + 3] << 24),
          );
      if (win.attr.length % 4 !== 0) {
        let value = 0;
        let mask = 0;
        for (let i = win.attr.length - (win.attr.length % 4); i < win.attr.length; i++) {
          value |= win.attr[i] << (8 * (i % 4));
          mask |= 0xff << (8 * (i % 4));
        }
        partWord(attr, win.attr.length - 1, value >>> 0, mask >>> 0);
      }
    });
    // the windows 3-7 hold no text at a prompt: their text arrays are blank cells (0x10) and their attribute arrays zero; only the whole words (a window of an odd cell count leaves the last word's other half to the block's earlier owner)
    BLANK_WINDOW_CELLS.forEach((cells, n) => {
      const k = 3 + n;
      const [text, attr] = [ptrs[2 + 5 * k], ptrs[3 + 5 * k]];
      if (text !== null && text !== undefined)
        for (let o = 0; o + 3 < 2 * cells; o += 4) {
          put(text + o, 0x00100010);
        }
      if (attr !== null && attr !== undefined)
        for (let o = 0; o + 3 < cells; o += 4) {
          put(attr + o, 0);
        }
    });
    // (a member out of the fight is drawn with other attribute bytes in the party window, which the build's text does not model: 0x4000404 and 4 in the recorded fast party after a death; the window's attribute words are unknown then)
    const partyAttr = ptrs[3];
    if (this.heap.anyDead && partyAttr !== null && partyAttr !== undefined)
      for (let off = 0; off < 17 * 6; off += 4) {
        const a = partyAttr + off;
        this.heap.state.known.delete(a);
        this.heap.state.partial.delete(a);
        this.heap.state.unknown.add(a);
      }
    // (and three words of the menu object's unwritten bytes at +0x1290, +0x1294 and +0x129c that a death changes in the recording: 0x80182000, 0x600000c and 5 where the old menu's words were, in the round a member fell (and so on, the words stay unknown), Sonya Shulen's Special, ASK 142: the stale words are not the menu's any more; Shell Venus's Special table knows its own there)
    if (this.heap.diedThisRound && ptrs[0] !== null && ptrs[0] !== undefined)
      for (const off of [0x1290, 0x1294, 0x129c]) {
        const a = ptrs[0] + off;
        // (a Special that has a table word there (Shell Venus's, under its loader block) knows them)
        if (this.heap.moveTableWords.has(a)) continue;
        this.heap.state.known.delete(a);
        this.heap.state.partial.delete(a);
        this.heap.state.unknown.add(a);
      }
    // the build's uv words of all eight windows' prims, the ones the draw never reaches (windows 3-5 and 7) included
    for (let k = 0; k < 4; k++)
      for (const buffer of [0, 1]) {
        const array = ptrs[4 + 5 * k + buffer];
        if (array === null || array === undefined) continue;
        for (const [a, w] of primBuildWords(k, array)) put(a, w);
      }
    let end = 0;
    /** @type {Set<number>} */
    const written = new Set();
    /** @type {Set<number>} */
    const closing = new Set();
    /** @type {Set<number>} */
    const attrXy = new Set();
    for (const buffer of [0, 1]) {
      const block = ptrs[42 + buffer];
      if (block === null || block === undefined) continue;
      const words = menuStream({
        windows,
        buffer,
        block,
        prims: (k) => /** @type {number} */ (ptrs[4 + 5 * k + buffer]),
      });
      for (const [a, w] of words) {
        put(a, w);
        written.add(a);
        if (a >= block && a < block + 6000) end = Math.max(end, a + 4 - block);
      }
      // (the closing animation's 12 line packets at the block's start, 192 bytes, and the cursor's TILE and lines at the stream's end, 84 bytes: rewritten before the next prompt)
      let top = 0;
      for (const a of words.keys()) if (a >= block && a < block + 6000) top = Math.max(top, a + 4);
      for (let a = block; a < block + 192; a += 4) closing.add(a);
      for (const a of /** @type {{ attrXy?: Set<number> }} */ (words).attrXy ?? []) {
        closing.add(a);
        attrXy.add(a);
      }
      for (let a = Math.max(block, top - 84); a < top; a += 4) closing.add(a);
      // past the stream: what the closing menu and the earlier stream left, where the heap knows it
      const was = this.heap.menuSnapshot.get(block);
      for (const [a, w] of was?.words ?? []) {
        if (words.has(a) || a >= block + 6000 || this.streamBackupHeader(a, ptrs)) continue;
        // (a word under a block the round's move allocated holds what that move wrote there: only a move table's words are known)
        if (this.heap.underMoveBlock(a, roundRanges)) continue;
        if (
          this.heap.restoreTableWords.has(a) &&
          (this.heap.state.known.has(a) || this.heap.moveTablePartial.has(a))
        )
          continue;
        // (the closing menu's packets over it, or unknown where their words are)
        const v = this.heap.streamOverlay.has(a) ? this.heap.streamOverlay.get(a) : w;
        if (v !== undefined) put(a, v);
      }
      // (a word the old block at this address did not hold: what the memory held under the new block, known before the rebuild)
      for (const [a, w] of this.heap.streamHeld) {
        if (a < block || a >= block + 6000 || words.has(a) || this.streamBackupHeader(a, ptrs))
          continue;
        if (was?.words.has(a)) continue;
        if (this.heap.streamClosingPrev.has(a)) {
          // (the enemy list's cell xy: the x half is what the draw wrote, the y of the highlighted row is rewritten at the close: known to the low 24 bits, which is all a spell reads)
          if (this.heap.streamAttrXyPrev.has(a) && w !== undefined) this.markPartial(a, w);
          continue;
        }
        if (this.heap.restoreTableWords.has(a) && this.heap.state.known.has(a)) continue;
        const v = this.heap.streamOverlay.has(a) ? this.heap.streamOverlay.get(a) : w;
        if (v !== undefined) put(a, v);
      }
      for (const [a, w] of this.heap.streamHeldPartial) {
        if (a < block || a >= block + 6000 || words.has(a) || this.streamBackupHeader(a, ptrs))
          continue;
        if (was?.words.has(a)) continue;
        // (the enemy list's cell xy stays known to its low 24 bits through the next rebuild)
        if (this.heap.streamClosingPrev.has(a) && !this.heap.streamAttrXyPrev.has(a)) continue;
        if (this.heap.state.known.has(a) || !this.heap.state.unknown.has(a)) continue;
        this.markPartial(a, w);
      }
      // (the packet blocks moved, ASK 158: the new stream is written from the block's start, and what lies at and past its end keeps what the old menu's last draw of the same buffer wrote at that address; the buffers are drawn on alternate frames, and one of them, one of them got the frame after the cursor move, which changes the cursor's packets and the chosen row's glyph y (the buffer is draw index 1 - h, h the round header's index of the round that allocated the old menu, which the Banshee's rounds do not fit): those words are known to their low 24 bits in both)
      if (this.heap.packetMoved) {
        const oldBlocks = [...this.heap.menuSnapshot].filter(([, v]) => v.size === 6000);
        const owner = oldBlocks[buffer];
        if (owner !== undefined)
          for (let a = block + top - block; a < block + 6000 - 690; a += 4) {
            if (
              words.has(a) ||
              this.streamBackupHeader(a, ptrs) ||
              this.heap.state.allocWrites?.has(a)
            )
              continue;
            if (this.heap.state.known.has(a) || !this.heap.state.unknown.has(a)) continue;
            if (this.heap.underMoveBlock(a, moveRanges)) continue;
            const w = a >= owner[0] && a < owner[0] + 6000 ? owner[1].words.get(a) : undefined;
            if (w === undefined) continue;
            const cursor =
              a >= owner[0] + (this.heap.streamEnd ?? 0) - 84 &&
              a < owner[0] + (this.heap.streamEnd ?? 0);
            if (cursor || this.heap.streamAttrXyPrev.has(a)) this.markPartial(a, w);
            else put(a, w);
          }
      }
    }
    this.heap.streamWritten = written;
    this.heap.streamClosing = closing;
    this.heap.streamAttrXy = attrXy;
    if (end > 0) this.heap.streamEnd = end;
  }

  streamBackupHeader(a, ptrs) {
    return ptrs.some((p) => p !== null && (a === p - 8 || a === p - 4));
  }

  /**
   * The rebuilt Fight menu object's words from the build code: a word whose bytes the build writes in full is known; a word it writes
   * part of keeps the earlier owner's other bytes, known when the heap knew them before the rebuild's allocation.
   * @param {(number | null)[]} ptrs - the 44 rebuilt blocks, in allocation order
   * @param {Map<number, number>} knownBefore - the known words before the rebuild
   * @param {Set<number>} unknownBefore - the unknown words before the rebuild
   * @param {[number, number][]} [roundRanges] - the blocks the round allocated: a part-written word under one of them keeps nothing of the earlier owner (the move's block words, not modelled, are there); without, every part-written word keeps the earlier owner's bytes
   */
  applyMenuObject(ptrs, knownBefore, unknownBefore, roundRanges) {
    const at = /** @type {number[]} */ (ptrs);
    const menu = at[0];
    const heap = this.heap.state.heap;
    const windows = Array.from({ length: 8 }, (_, k) => at[1 + 5 * k]);
    // (several writes can set different bytes of one word: join them)
    /** @type {Map<number, [number, number]>} */
    const writes = new Map();
    for (const [offset, value, mask] of menuObjectWrites({ windows, cursor: at[41] })) {
      const [v, m] = writes.get(offset) ?? [0, 0];
      writes.set(offset, [((v & ~mask) | (value & mask)) >>> 0, (m | mask) >>> 0]);
    }
    // the words the build does not write keep what the memory held (ASK 44, 46: the gradients are never drawn, the old menu's blocks are at their frozen state): a word the heap
    // knew before the rebuild's allocation is known still, unless a block the round allocated lies over it (only the words of a move table are known there)
    /** @type {Map<number, number>} */
    const carried = new Map();
    if (roundRanges)
      for (let offset = 0x100; offset < 0x3188; offset += 4) {
        // (the tail's window words, +0x30f0 and from +0x3188, are the menu handlers' own)
        if (offset === 0x30f0) continue;
        const addr = menu + offset;
        if (this.heap.underMoveBlock(addr, roundRanges)) continue;
        // (a word known to its low 24 bits only stays so: unknown, partial, its low 24 bits in the heap)
        const low = this.heap.low16Before.get(addr);
        if (low !== undefined) {
          this.markLow16(addr, low);
          continue;
        }
        const partialWord = this.heap.partialBefore.get(addr);
        if (partialWord !== undefined) {
          this.markPartial(addr, partialWord);
          continue;
        }
        const word =
          knownBefore.get(addr) ?? (unknownBefore.has(addr) ? undefined : heap.u32(addr));
        if (word === undefined) continue;
        carried.set(addr, word);
        this.heap.state.known.set(addr, word);
        this.heap.state.partial.delete(addr);
        this.heap.state.unknown.delete(addr);
      }
    // the two packet streams (6000 bytes): what the draw does not write keeps what the memory held at the address (the rebuilt blocks need not lie where the old stream did); kept for the draw (`drawMenu`)
    /** @type {Map<number, number>} */
    const held = new Map();
    /** @type {Map<number, number>} the stream words known to their low 24 bits, which stay so */
    const heldPartial = new Map();
    if (roundRanges)
      for (const stream of [at[42], at[43]]) {
        if (stream === null || stream === undefined) continue;
        for (let offset = 0; offset < 6000; offset += 4) {
          const addr = stream + offset;
          if (this.heap.underMoveBlock(addr, roundRanges)) continue;
          const word =
            knownBefore.get(addr) ?? (unknownBefore.has(addr) ? undefined : heap.u32(addr));
          if (word !== undefined) held.set(addr, word);
          else if (this.heap.streamPartialBefore.has(addr))
            heldPartial.set(addr, /** @type {number} */ (this.heap.streamPartialBefore.get(addr)));
          else if (this.heap.state.partial.has(addr)) heldPartial.set(addr, heap.u32(addr));
        }
      }
    // (the castle Neclord's effects draw their packets into the same buffer; its recordings have no gap words to keep)
    this.heap.streamHeld = this.heap.party === 'none' ? new Map() : held;
    this.heap.streamHeldPartial = this.heap.party === 'none' ? new Map() : heldPartial;
    // (a word the last draw wrote may be rewritten by the closing frames, which are not all modelled: only the words no draw wrote are kept)
    this.heap.streamWrittenPrev = this.heap.streamWritten;
    this.heap.streamClosingPrev = this.heap.streamClosing;
    this.heap.streamAttrXyPrev = this.heap.streamAttrXy;
    for (const [offset, [value, mask]] of writes) {
      const addr = menu + offset;
      // (a word known to its low half only, of which the build writes bytes: the written bytes win, and what is left of the claim goes)
      if (this.heap.state.low16.has(addr) && (mask & 0xffff) !== 0 && mask !== 0xffffffff) {
        if ((mask & 0xffff) === 0xffff) this.markLow16(addr, value & 0xffff);
        else {
          this.heap.state.partial.delete(addr);
          this.heap.state.low16.delete(addr);
          this.heap.state.unknown.add(addr);
        }
        continue;
      }
      // (a word known to its low 24 bits, of which the build writes some of those bytes: they take the build's, the rest of the claim stays)
      if (
        this.heap.state.partial.has(addr) &&
        !this.heap.state.low16.has(addr) &&
        mask !== 0 &&
        mask >>> 24 === 0 &&
        mask !== 0x00ffffff
      ) {
        this.markPartial(addr, ((this.heap.state.heap.u32(addr) & ~mask) | (value & mask)) >>> 0);
        continue;
      }
      // (Neclord's tables carry the words as the move left them: a word the build writes the low 24 bits of has the previous owner's top byte, which they do not give: partial, ASK 162)
      if (
        mask === 0x00ffffff &&
        (this.heap.formationKey === 'NECLORD_L' ||
          (this.heap.formationKey === 'NECLORD' &&
            this.heap.party !== 'none' &&
            this.heap.chainInfo !== undefined)) &&
        this.heap.moveTableWords.has(addr)
      ) {
        this.markPartial(addr, value);
        continue;
      }
      let word;
      if (mask === 0xffffffff) word = value;
      else if (roundRanges) {
        // (Neclord's rounds: a word known now, a move table's, is what the build writes over: ASK 164, the old menu's gradient words under the Bats)
        const stale =
          carried.get(addr) ??
          (this.heap.formationKey === 'NECLORD_L' ? this.heap.state.known.get(addr) : undefined);
        word = stale === undefined ? undefined : ((stale & ~mask) | (value & mask)) >>> 0;
        // (a word of which the build writes the low 24 bits is known to those bits whatever lay under it: the top byte is the earlier owner's)
        if (
          word === undefined &&
          mask === 0x00ffffff &&
          !this.heap.moveTableWords.has(addr) &&
          this.heap.restoreTableWords.size === 0
        ) {
          this.markPartial(addr, value);
          continue;
        }
      } else {
        const special = this.heap.specialWords;
        const inLoader = special && addr >= special.loader && addr < special.loader + 16384;
        // the earlier owner's word: the Special's own final word where it wrote one; the loader buffer's other words are file data
        const stale = special?.known.has(addr)
          ? special.known.get(addr)
          : inLoader
            ? undefined
            : (knownBefore.get(addr) ?? (unknownBefore.has(addr) ? undefined : heap.u32(addr)));
        word = stale === undefined ? undefined : ((stale & ~mask) | (value & mask)) >>> 0;
      }
      if (word === undefined) continue;
      this.heap.state.known.set(addr, word);
      this.heap.state.partial.delete(addr);
      this.heap.state.unknown.delete(addr);
    }
  }

  /**
   * The words of the eight windows' prim arrays that the menu's build writes in part, or the draw never writes (ASK 149, main.exe's window_new / prim_array_init / window_update): the code byte 0x2f, the uv
   * words and the low halves of w7 / w9 are the build's; the colour bytes, the high halves of w7 / w9 and, in windows 3-7, the links and the xy words are never written, so they are the earlier owner's: the old word
   * at the address when the heap knew it (and no block of the round's moves lies over it).
   * @param {(number | null)[]} ptrs - the 44 rebuilt blocks, in allocation order
   * @param {Map<number, number>} knownBefore @param {Set<number>} unknownBefore @param {[number, number][]} roundRanges
   */
  applyPrimStale(ptrs, knownBefore, unknownBefore, roundRanges) {
    const { known, unknown, partial, heap } = this.heap.state;
    for (let k = 0; k < 8; k++) {
      const step = k < 4 ? 8 : 12;
      for (const buffer of [0, 1]) {
        const array = ptrs[4 + 5 * k + buffer];
        if (array === null || array === undefined) continue;
        for (let r = 0; r < 9; r++) {
          const [u, v] = k < 4 ? [120, 8 * r] : [12 * r, 0];
          const du = r === 0 || r === 5 || r === 6 ? -1 : 0;
          const dv = r === 0 || r === 7 || r === 8 ? -1 : 0;
          /** @type {[number, number, number][]} word, mask, value */
          const list = [
            [1, 0xff000000, 0x2f000000],
            [3, 0xffffffff, 0x7e3f0000 | (v << 8) | u],
            [5, 0xffffffff, 0x000f0000 | (v << 8) | (u + step + du)],
            [7, 0x0000ffff, ((v + step + dv) << 8) | u],
            [9, 0x0000ffff, ((v + step + dv) << 8) | (u + step + du)],
          ];
          // (windows 3, 4, 5 and 7 are never opened at a Fight prompt, so nothing writes their links or xy words; window 6, the confirm popup, was drawn by the previous menu in its closing frames and is not claimed:
          // the words the simulator holds of that old popup are not the game's (ASK 149's correction, the Clay Doll Attack's round)
          if (k >= 3 && k !== 6) list.push([0, 0xff000000, 0x09000000]);
          if (k >= 3 && k !== 6) for (const w of [2, 4, 6, 8]) list.push([w, 0, 0]);
          for (const [w, mask, value] of list) {
            const a = array + 40 * r + 4 * w;
            // (a word the build writes in full is the build's wherever the round's moves lay: the rebuild comes after their frees)
            if (known.has(a) || (mask !== 0xffffffff && this.heap.underMoveBlock(a, roundRanges)))
              continue;
            let word;
            if (mask === 0xffffffff) word = value >>> 0;
            else {
              // (the old text cells of windows 3 and 7 are 0x0010 pairs where the prim build keeps them: ASK 210; windows 4 and 5 hold text of the enemy and party rows there)
              let stale = knownBefore.get(a) ?? (unknownBefore.has(a) ? undefined : heap.u32(a));
              if (
                stale === undefined &&
                (k === 3 || k === 7) &&
                this.heap.quietOld.get(a) === 0x00100010
              )
                stale = 0x00100010;
              if (stale === undefined) continue;
              word = ((stale & ~mask) | (value & mask)) >>> 0;
            }
            heap.over.set(a, word);
            known.set(a, word);
            unknown.delete(a);
            partial.delete(a);
            // (the uv words of windows 0-3 were known before: they are the build's, which a cast reads right)
            // (a cast redraws nothing the build wrote: the oracle's cast builds no spell windows, ASK 208; only the draw's links and xy words are not the prompt's)
          }
        }
      }
    }
    // the window structs' and the cursor object's words nothing at a Fight prompt changes (ASK 149 (3), (4); observed in 400 of 400 prompt arenas): the open windows 0-2 hold 0x0a0800 in the low 24 bits of +0x10 (the top
    // byte counts the update frames since the open: 8 at a prompt, 11 and 13 in the Clay Doll preconfirm dumps) and 0x0c0002 of +0 (its top byte, a timer, was 1 in 2 of 400), the never-opened windows 3, 4, 5 and 7
    // 0x02000002 at +0 (window 6, the popup, is opened at a confirm); the cursor's pointer to window 2 (its row, 0x101 and its rect move with the command chosen: row 3 at a Defend confirm)
    /** @type {[number | null | undefined, number, number, boolean?][]} block, offset, word, whether only the low 24 bits */
    const fixed = [];
    for (let k = 0; k < 8; k++) {
      if (k < 3) {
        fixed.push(
          [ptrs[1 + 5 * k], 0x10, 0x080a0800, true],
          [ptrs[1 + 5 * k], 0, 0x000c0002, true],
        );
      } else if (k !== 6) fixed.push([ptrs[1 + 5 * k], 0, 0x02000002]);
    }
    // (+0x14 and +0x54 of every window struct are zero in all 6 recorded Banshee prompts, ASK 207)
    for (let k = 0; k < 8; k++) fixed.push([ptrs[1 + 5 * k], 0x14, 0], [ptrs[1 + 5 * k], 0x54, 0]);
    // (+0x34 of every window struct is never written by the build, ASK 212: 30 of 30 checked; it keeps the word the old block there held)
    // (+4: the build writes byte 0 (2) and byte 3 (0 in the never-opened windows) only, bytes 1-2 are the old word's, ASK 212)
    for (const k of [4]) {
      const block = ptrs[1 + 5 * k];
      if (block === null || block === undefined) continue;
      const a = block + 4;
      const was =
        knownBefore.get(a) ??
        this.heap.quietOld.get(a) ??
        (unknownBefore.has(a) ? undefined : heap.u32(a));
      if (was === undefined || known.has(a) || this.heap.underMoveBlock(a, roundRanges)) continue;
      const word = ((was & 0x00ffff00) | 2) >>> 0;
      heap.over.set(a, word);
      known.set(a, word);
      unknown.delete(a);
      partial.delete(a);
    }
    for (let k = 0; k < 8; k++) {
      const block = ptrs[1 + 5 * k];
      if (block === null || block === undefined) continue;
      const a = block + 0x34;
      const old = knownBefore.get(a) ?? (unknownBefore.has(a) ? undefined : heap.u32(a));
      if (old === undefined || known.has(a) || this.heap.underMoveBlock(a, roundRanges)) continue;
      heap.over.set(a, old);
      known.set(a, old);
      unknown.delete(a);
      partial.delete(a);
    }
    fixed.push([ptrs[41], 0x20, ptrs[11] ?? 0]);
    for (const [block, offset, word, low] of fixed) {
      if (block === null || block === undefined) continue;
      const a = block + offset;
      if (known.has(a) || this.heap.underMoveBlock(a, roundRanges)) continue;
      if (low) this.markPartial(a, word);
      else {
        heap.over.set(a, word >>> 0);
        known.set(a, word >>> 0);
        unknown.delete(a);
        partial.delete(a);
      }
    }
    // (choosing a spell rebuilds the windows the cast's menu uses: what a cast reads there is not these words)
  }

  /**
   * A word known to its low 16 bits only (unknown, partial and low16: the heap holds them, the high half is the earlier owner's and not known).
   * @param {number} addr @param {number} low
   */
  markLow16(addr, low) {
    const { heap, known, unknown, partial } = this.heap.state;
    const held = heap.u32(addr);
    heap.over.set(addr, ((held & 0xffff0000) | low) >>> 0);
    known.delete(addr);
    unknown.add(addr);
    partial.add(addr);
    this.heap.state.low16.add(addr);
  }

  /**
   * A word known to its low 24 bits (unknown and partial, the heap holds the low 24 bits and the top byte is the earlier owner's, as the effect engine leaves such a word).
   * @param {number} addr @param {number} word
   */
  markPartial(addr, word) {
    const { heap, known, unknown, partial } = this.heap.state;
    const { topKnown } = this.heap.state;
    // (the word's top byte survives the build's write: known when the word was, or its top byte was, before)
    // (not a move table's word: a table's top byte is not the owner's the build's write leaves, ASK 162)
    const was = known.get(addr);
    // (a pointer into the arena keeps its top byte 0x80 under the build's write of the low 24 bits)
    const pointer =
      was !== undefined &&
      was >>> 24 === 0x80 &&
      (was & 0xffffff) >= 0x180000 &&
      (was & 0xffffff) < 0x1a0000;
    const before =
      this.heap.moveTableWords.has(addr) && !this.heap.trustedTopWords.has(addr) && !pointer
        ? undefined
        : (was ?? (unknown.has(addr) ? undefined : heap.u32(addr)));
    let top =
      before !== undefined
        ? before >>> 24
        : this.heap.state.low16.has(addr)
          ? undefined
          : topKnown?.get(addr);
    // (a word of the Lightning chain's arrays under the build's stamp, ASK 182, 183)
    if (top === undefined) top = this.heap.chainPadTop(addr);
    if (top === undefined) topKnown?.delete(addr);
    else topKnown?.set(addr, top);
    const held =
      top === undefined ? heap.u32(addr) : ((top << 24) | (heap.u32(addr) & 0xffffff)) >>> 0;
    const next = ((held & 0xff000000) | (word & 0xffffff)) >>> 0;
    if (next !== held) heap.over.set(addr, next);
    known.delete(addr);
    unknown.add(addr);
    partial.add(addr);
    this.heap.state.low16.delete(addr);
  }

  /**
   * The words the Free Will navigation (the route the oracles were recorded on: the popup of window 6 opens and closes) rewrites in the old Fight menu's blocks between the prompt and the round's first move (ASK 187: the
   * handlers 0x800ea31c / 0x800ea458, the window tick FUN_80145440, the frame prims' writer FUN_8014468c; values read from the five slow/fast, hp 7500/hp 10000 runs). Block roles by descending address, as MENU_BLOCK_ROLES: 0 menu object,
   * 1 + 5k window k's object, 5k + 2 text16, 5k + 3 attr, 5k + 4 prim0, 5k + 5 prim1, 41 cursor, 42 and 43 the packet blocks.
   */
  navigationWrites() {
    if (this.heap.menuBlocks.length !== 44) return;
    const blocks = [...this.heap.menuBlocks].sort((a, b) => b - a);
    const state = this.heap.state;
    /** @param {number} addr @param {number} word */
    const set = (addr, word) => {
      state.heap.over.set(addr, word >>> 0);
      state.known.set(addr, word >>> 0);
      state.unknown.delete(addr);
      state.partial.delete(addr);
      state.low16.delete(addr);
      state.topKnown?.delete(addr);
    };
    /** @param {number} addr @param {number} mask @param {number} value */
    const setMasked = (addr, mask, value) => {
      const old =
        state.known.get(addr) ?? (state.unknown.has(addr) ? undefined : state.heap.u32(addr));
      if (old === undefined) return;
      set(addr, ((old & ~mask) | (value & mask)) >>> 0);
    };
    const [menu] = blocks;
    for (const [off, word] of /** @type {[number, number][]} */ ([
      [4, 0x63],
      [16, 0xffffffff],
      [24, 6],
      [12684, 0],
      [12708, 0],
      [12712, 0x801b3000],
      [12736, 0],
    ]))
      set(menu + off, word);
    const win = (/** @type {number} */ k) => blocks[1 + 5 * k];
    for (const k of [0, 1]) {
      set(win(k), 0x000c0002);
      set(win(k) + 16, 0x0b0a0800);
      setMasked(win(k) + 32, 0xffff, 0);
    }
    set(win(2) + 16, 0x090a0800);
    setMasked(win(2) + 32, 0xffff, 0);
    // (window 6, the popup)
    for (const [off, word] of /** @type {[number, number][]} */ ([
      [0, 0x010c0002],
      [8, 0x02030305],
      [16, 0x0d0c0800],
      [48, 0x00010001],
    ]))
      set(win(6) + off, word);
    setMasked(win(6) + 32, 0xffff, 0);
    // (three words the menu build never writes: the new value is the same in every fight, ASK 188; the Unwinnable's old value happened to equal it)
    set(menu + 20, 0);
    set(win(6) + 12, 0x00090000);
    set(win(6) + 44, 0);
    const text = blocks[2 + 5 * 6];
    [0x00390010, 0x00580035, undefined, 0x002f0043, 0x0010003d, 0x00380010, 0x00100039].forEach(
      (w, j) => {
        if (w !== undefined) set(text + 4 * j, w);
      },
    );
    const attr2 = blocks[3 + 5 * 2];
    set(attr2, 0);
    set(attr2 + 4, 0);
    set(attr2 + 8, 0);
    set(attr2 + 28, 0x10100000);
    set(attr2 + 32, 0x10101010);
    set(attr2 + 36, 0x10101010);
    const attr6 = blocks[3 + 5 * 6];
    set(attr6 + 4, 0x10101000);
    set(attr6 + 8, 0x00001010);
    // (the popup's frame prims: nine FT4 of 40 bytes in each draw buffer's block; prim j >= 1 is linked to prim j - 1, prim 0 to the bucket's earlier head, 0xa8 into the packet block)
    /** @type {[number, number, number, number][]} */
    const rect = [
      [-16, -14, 16, 14],
      [-28, -26, -16, -14],
      [16, -26, 28, -14],
      [-28, 14, -16, 26],
      [16, 14, 28, 26],
      [-16, -26, 16, -14],
      [-16, 14, 16, 26],
      [-28, -14, -16, 14],
      [16, -14, 28, 14],
    ];
    const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
      (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;
    for (const d of [0, 1]) {
      const prims = blocks[4 + 5 * 6 + d];
      const head = blocks[42 + d] + 0xa8;
      rect.forEach(([x0, y0, x1, y1], j) => {
        const base = prims + 40 * j;
        const old = state.known.get(base);
        const top = old === undefined ? 0x09 : old >>> 24;
        set(base, ((top << 24) | ((j === 0 ? head : prims + 40 * (j - 1)) & 0xffffff)) >>> 0);
        set(base + 8, xy(x0, y0));
        set(base + 16, xy(x1, y0));
        set(base + 24, xy(x0, y1));
        set(base + 32, xy(x1, y1));
      });
    }
    const cursor = blocks[41];
    set(cursor, 1);
    set(cursor + 4, 0x01050100);
    for (const o of [8, 16, 24]) set(cursor + o, 0xfff8ffec);
    for (const o of [12, 20, 28]) set(cursor + o, 0x000c0028);
    set(cursor + 32, win(6));
  }

  /**
   * Whether the rebuilt menu's blocks are not where the heap had them: an earlier action's blocks changed the allocator, so the rebuild
   * (and the next round's free of it) is somewhere else.
   * @param {(number | null)[]} ptrs - the 44 rebuilt blocks, in allocation order
   */
  menuMoved(ptrs) {
    const at = /** @type {number[]} */ (ptrs);
    const last = new Set(this.heap.menuBlocks);
    return at.some((p) => !last.has(p));
  }

  /**
   * A player who reached the confirm by hand (Fight, the member menus) leaves other words in the menu blocks than the Free Will route: those words are not known.
   */
  forgetRouteWords() {
    for (const [k, runs] of MANUAL_ROUTE_WORDS) {
      const p = this.heap.menuBlocks[k];
      if (p === undefined || p === null) continue;
      for (const [first, count] of runs)
        for (let w = first; w < first + count; w++) {
          const a = p + 4 * w;
          if (a < 0x80182000 || a >= 0x80182000 + 0x18000) continue;
          this.heap.state.known.delete(a);
          this.heap.state.partial.delete(a);
          this.heap.state.unknown.add(a);
          // (the rebuilt menu does not hold what the old one did there either)
          this.heap.menuSnapshot.get(p)?.words.delete(a);
        }
    }
  }

  /**
   * The Fight menu closing at the round's confirm draws into the two 6000-byte packet blocks (ASK 28; the blocks are not drawn again in the round): after Free Will is
   * chosen window 2 (21 text cells) closes, its cells replaced by four LINE_F2 packets (16 bytes: the tag, 0x40808080, two points) at stream offset 24 K + 0, 16, 32, 48,
   * with K = the text cells of windows 0 and 1 = the prompt's cells - 21; the F1 draw puts four LINE_F2 at offsets 0..63. The packets' second words are 0x40808080; their tag
   * (the link) and points are not known. The prompt's cell count is found from where the cursor's TILE packet (second word 0xe1000220) lies in the block. Taken at the
   * round's start (the prompt's stream is still in the blocks), applied to what a cast reads.
   */
  closeMenuStream(frames = this.heap.menuFrames) {
    this.heap.streamOverlay =
      frames === undefined ? this.menuLines([0, 1]) : this.menuFramesOverlay(frames);
    // (the blank windows' words stay the prompt's: the real Magic menu rewrites them in place and restores them before the cast, ASK 209)
  }

  /**
   * The closing menu as `menuFrames` frames of it (ASK 29, MenuClose.js) over the prompt's two packet blocks: the words of the frames, known where the prompt's stream is.
   * @param {number} frames
   * @returns {Map<number, number | undefined>}
   */
  menuFramesOverlay(frames) {
    const [b0, b1] = this.heap.packetBlocks;
    if (this.heap.index === undefined || b0 === undefined || b1 === undefined) return new Map();
    if ([b0, b1].some((b) => b < 0x80182000 || b + 6000 > 0x80182000 + 0x18000)) return new Map();
    const read = (/** @type {number} */ a) =>
      this.heap.state.known.get(a) ??
      (this.heap.state.unknown.has(a) ? undefined : this.heap.state.heap.u32(a));
    let tile = -1;
    for (let off = 0; off + 4 <= 6000; off += 4)
      if (read(b0 + off) === 0xe1000220) {
        tile = off;
        break;
      }
    const cells = (tile - 4) / 24;
    if (tile < 4 || !Number.isInteger(cells) || cells < (this.heap.letGo ? 23 : 21))
      return new Map();
    const enemies = this.heap.menuNames?.enemies.length ?? 1;
    return closeMenuFrames({
      blocks: [b0, b1],
      read,
      cells,
      window2: this.heap.letGo ? 23 : 21,
      enemies,
      // (`index` is the counter before the prompt's own increment: the prompt's draw index, which MenuClose.js uses, is the next one)
      promptIdx: (this.heap.index + 1) & 1,
      frames,
    });
  }

  /**
   * The old menu's words that the closing animation changes between the prompt and the round's first frame (ASK 46): the object's runtime words, the window objects, the
   * highlight text arrays, the cursor block, the popup's prim arrays and window 7's blocks. They are what the memory holds when the menu is freed; not known here.
   * @param {[number, number][]} [roundRanges] - the blocks the round allocated (their words are not the old menu's)
   */
  freezeOldMenu(roundRanges = /** @type {[number, number][]} */ ([])) {
    /** @type {[number, number, number][]} block index, from, to (byte offsets, [from, to)) */
    const parts = [
      [41, 4, 8],
      [41, 0x30f0, 0x30f4],
      [41, 0x3188, 0x31c4],
      // (the structs of the never-opened windows 3, 4, 5 and 7 are not changed by the closing: 0 of 2616 recorded prompt/preconfirm pairs differ in them, and the unit tests agree)
      ...[0, 1, 2, 6].map((k) => /** @type {[number, number, number]} */ ([5 * k + 4, 0, 88])),
      ...[2, 3, 4, 5, 6, 7].flatMap(
        (k) =>
          /** @type {[number, number, number][]} */ ([
            [5 * k, 0, 400],
            [5 * k + 1, 0, 400],
          ]),
      ),
      ...[35, 36, 37, 38, 39].map((i) => /** @type {[number, number, number]} */ ([i, 0, 400])),
    ];
    // the words the old menu holds at its frozen state, known (ASK 46): the cursor block over the popup, the object's runtime words, the popup's prim arrays as the closing frames drew them
    /** @type {Map<number, number>} */
    const frozen = new Map();
    const at = (/** @type {number} */ index) => this.heap.menuBlocks[index];
    // (a round in which no enemy acted shows no popup: the cursor block and the popup arrays are in another state, not the closing menu's)
    if (!this.heap.enemyActed) parts.push([32, 0, 360], [33, 0, 360]);
    if (!this.heap.enemyActed && at(40) !== undefined) parts.push([40, 0, 0x40]);
    if (this.heap.enemyActed && at(40) !== undefined) {
      const cursor = at(40);
      [
        1, 0x01050100, 0xfff8ffec, 0x000c0028, 0xfff8ffec, 0x000c0028, 0xfff8ffec, 0x000c0028,
      ].forEach((w, i) => frozen.set(cursor + 4 * i, w));
      if (at(34) !== undefined) frozen.set(cursor + 32, at(34));
    }
    if (at(41) !== undefined) {
      frozen.set(at(41) + 0x10, 0xffffffff);
      frozen.set(at(41) + 0x14, 0);
      // (the closing menu's state word: the party's size, 6 in the recorded party, 4 and 5 in the Unite parties of ASK 121)
      frozen.set(at(41) + 0x18, this.heap.partySize ?? 6);
    }
    if (at(11) !== undefined) [0, 0, 0].forEach((w, i) => frozen.set(at(11) + 4 * i, w));
    for (const buffer of this.heap.enemyActed ? [0, 1] : [])
      if (at(32 + buffer) !== undefined && this.heap.packetBlocks[buffer] !== undefined)
        for (const [a, w] of popupPrimWords(at(32 + buffer), this.heap.packetBlocks[buffer]))
          frozen.set(a, w);
    // (what the closing animation changed, for the rebuild's restore of an unchanged block: the frozen words, and the words that are not known)
    this.heap.frozenWords = new Map();
    this.heap.frozenUnknown = new Set();
    for (const [a, w] of frozen) {
      if (roundRanges.some(([lo, hi]) => a >= lo && a < hi)) continue;
      this.heap.frozenWords.set(a, w >>> 0);
      this.heap.state.heap.over.set(a, w >>> 0);
      this.heap.state.known.set(a, w >>> 0);
      this.heap.state.partial.delete(a);
      this.heap.state.unknown.delete(a);
    }
    this.heap.quietOld = new Map();
    for (const [index, from, to] of parts) {
      const block = this.heap.menuBlocks[index];
      if (block === undefined) continue;
      const size = (this.heap.state.heap.u32(block - 4) - 1) * 8;
      for (let off = from; off < Math.min(to, size); off += 4) {
        const a = block + off;
        // (a word under a block the round allocated was written by it, after the menu was frozen)
        if (frozen.has(a) || roundRanges.some(([lo, hi]) => a >= lo && a < hi)) continue;
        this.heap.frozenUnknown.add(a);
        // (windows 3-7 are never opened: nothing changes their arrays, so where the new menu does not lie over them the old value stays, ASK 210)
        const was = this.heap.state.known.get(a);
        if (was !== undefined && QUIET_OLD.has(index)) this.heap.quietOld.set(a, was);
        this.heap.state.known.delete(a);
        this.heap.state.partial.delete(a);
        this.heap.state.unknown.add(a);
      }
    }
  }

  /**
   * The old windows 3-7 words the freeze forgot that the new menu does not cover keep their value (ASK 210: nothing writes them between the prompts).
   * @param {(number | null | undefined)[]} ptrs - the new menu's blocks
   * @param {Map<number, number>} knownBefore - the known words before the rebuild's allocations
   * @param {[number, number][]} roundRanges - the blocks the round allocated
   */
  restoreQuietOld(ptrs, knownBefore, roundRanges) {
    const { known, unknown, partial, heap } = this.heap.state;
    // (the new menu's blocks and what its build writes of them: a word beyond the written cells is the earlier owner's)
    /** @type {[number, number, number][]} */
    const covered = ptrs
      .filter((b) => b !== null && b !== undefined)
      .map((b) => /** @type {[number, number, number]} */ ([b, b + (heap.u32(b - 4) - 1) * 8, 0]));
    BLANK_WINDOW_CELLS.forEach((cells, n) => {
      const k = 3 + n;
      for (const [index, written] of [
        [2 + 5 * k, 2 * cells],
        [3 + 5 * k, cells],
      ]) {
        const entry = covered.find(([lo]) => lo === ptrs[index]);
        if (entry) entry[2] = written;
      }
    });
    // (the padding after the written cells of the new windows 3-7 text and attribute arrays: the allocation made them unknown, the build never writes them)
    for (const [lo, hi, written] of covered) {
      if (written === 0) continue;
      for (let a = lo + ((written + 3) & ~3); a < hi; a += 4) {
        const value = knownBefore.get(a) ?? this.heap.quietOld.get(a);
        if (value === undefined || !unknown.has(a) || known.has(a)) continue;
        if (roundRanges.some(([from, to]) => a >= from && a < to)) continue;
        heap.over.set(a, value);
        known.set(a, value);
        unknown.delete(a);
        partial.delete(a);
      }
    }
    for (const [a, value] of this.heap.quietOld) {
      if (!unknown.has(a) || known.has(a)) continue;
      if (
        covered.some(
          ([lo, hi, written]) => a >= lo - 8 && a < hi && (written === 0 || a < lo + written),
        )
      )
        continue;
      if (roundRanges.some(([lo, hi]) => a >= lo && a < hi)) continue;
      heap.over.set(a, value);
      known.set(a, value);
      unknown.delete(a);
      partial.delete(a);
    }
  }

  applyStreamOverlay() {
    for (const [a, v] of this.heap.streamOverlay) {
      if (v === undefined) {
        this.heap.state.known.delete(a);
        this.heap.state.unknown.add(a);
      } else {
        this.heap.state.heap.over.set(a, v);
        this.heap.state.known.set(a, v);
        this.heap.state.unknown.delete(a);
      }
      this.heap.state.partial.delete(a);
    }
  }

  /**
   * A copy of the heap as it stands at the round's start, the Fight menu closed over the packet blocks (the recorded `preconfirm` dumps).
   * @returns {import("./VfxHeap.js").default}
   */
  closedMenu() {
    const copy = this.heap.clone();
    copy.menuNames = copy.readMenuNames();
    copy.closeMenuStream();
    copy.applyStreamOverlay();
    return copy;
  }

  /**
   * The closing menu's LINE_F2 packets over the packet blocks as they stand: `stages` 0 = the F1 draw (offset 0), 1 = the draw after Free Will is chosen (offset 24 K).
   * @param {number[]} stages
   * @returns {Map<number, number | undefined>} address -> value (undefined: not known)
   */
  menuLines(stages) {
    /** @type {Map<number, number | undefined>} */
    const overlay = new Map();
    for (const block of this.heap.packetBlocks) {
      // (an in-round dump has no packet blocks of its own)
      if (block < 0x80182000 || block + 6000 > 0x80182000 + 0x18000) continue;
      let tile = -1;
      for (let off = 0; off + 4 <= 6000; off += 4) {
        const a = block + off;
        const word =
          this.heap.state.known.get(a) ??
          (this.heap.state.unknown.has(a) ? undefined : this.heap.state.heap.u32(a));
        if (word === 0xe1000220) {
          tile = off;
          break;
        }
      }
      if (tile < 4) continue;
      const cells = (tile - 4) / 24;
      // (window 2's text cells: Fight, Run, Bribe, Free Will = 21 (a blank makes no packet); 'Let go' for 'Run' makes 23)
      const window2 = this.heap.letGo ? 23 : 21;
      if (!Number.isInteger(cells) || cells < window2) continue;
      for (const stage of stages) {
        const start = stage === 0 ? 0 : 24 * (cells - window2);
        for (let line = 0; line < 4; line++)
          for (let w = 0; w < 4; w++)
            overlay.set(block + start + 16 * line + 4 * w, w === 1 ? 0x40808080 : undefined);
      }
    }
    return overlay;
  }

  /**
   * The rebuild moved the menu (a window of another size): the next round frees the blocks where they are now, and the packet blocks' old words are not the game's.
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   * @param {Map<number, number>} [knownBefore] - the known words before the rebuild: a word known now with another value was written by the build (a rebuilt array lying in the old packet block), not the old block's
   */
  relayoutMenuBlocks(ptrs, knownBefore) {
    // the blocks carve from the tail of the free block, so a window of another size moves every later block: the next round frees the
    // new ones (in the menu's destroy order: per window the text, attribute, two prim arrays, the window; then the object, the menu, the buffers)
    const at = /** @type {number[]} */ (ptrs);
    this.heap.menuBlocks = [];
    for (let k = 0; k < 8; k++)
      this.heap.menuBlocks.push(
        at[2 + 5 * k],
        at[3 + 5 * k],
        at[4 + 5 * k],
        at[5 + 5 * k],
        at[1 + 5 * k],
      );
    this.heap.menuBlocks.push(at[41], at[0], at[42], at[43]);
    // (the two 6000-byte packet blocks moved with them: the old ones' words are not what the game's draws left there, so they are not known)
    for (const old of this.heap.packetBlocks)
      if (
        old !== at[42] &&
        old !== at[43] &&
        old >= 0x80182000 &&
        old + 6000 <= 0x80182000 + 0x18000
      )
        for (let w = old; w < old + 6000; w += 4) {
          const now = this.heap.state.known.get(w);
          if (knownBefore && now !== undefined && now !== knownBefore.get(w)) continue;
          this.heap.state.known.delete(w);
          this.heap.state.partial.delete(w);
          this.heap.state.unknown.add(w);
        }
    this.heap.packetBlocks = [at[42], at[43]];
    this.heap.packetMoved = true;
    this.heap.menuRanges = this.heap.menuBlocks.map((p) => [
      p,
      p + (this.heap.state.heap.u32(p - 4) - 1) * 8,
    ]);
    this.heap.menuSizeChanged = false;
  }

  /**
   * A rebuilt menu block that lies where the same-sized one did holds the words that menu held, when no recorded image says otherwise.
   * @param {(number | null)[]} ptrs - the rebuilt blocks
   * @param {[number, number][]} roundRanges - the blocks the round allocated
   * @returns {Set<number>} the allocator's header words of the rebuilt blocks (they are its own)
   */
  restoreOldMenuWords(ptrs, roundRanges) {
    // a rebuilt menu block that lies where the same-sized one did holds the words that menu held, when no recorded image says otherwise:
    // the packet buffers' words past the menu's stream, and inside it the words both buffers hold alike (the scene's animated primitives differ
    // frame by frame, so between the two buffers); the other blocks only in a round without a move or a cast
    const quiet =
      this.heap.roundMoves.attack === undefined &&
      !this.heap.roundMoves.special &&
      !this.heap.roundMoves.unmodelled &&
      this.heap.roundMoves.casts === 0 &&
      this.heap.engineAttacks.size === 0 &&
      this.heap.actionDirty.size === 0;
    // (the allocator's header words of the rebuilt blocks are its own)
    const headers = new Set(ptrs.flatMap((p) => (p === null ? [] : [p - 8, p - 4])));
    // a carved block's first header word is the memory's stale one (the free list's pointer is written only into free blocks): after a round with a move it lies in the move's blocks' words, which are not modelled
    if (this.heap.roundMoves.unmodelled)
      for (const p of ptrs) {
        if (p === null) continue;
        this.heap.state.known.delete(p - 8);
        this.heap.state.partial.delete(p - 8);
        this.heap.state.unknown.add(p - 8);
      }
    if (!this.heap.pendingMenuImage)
      for (const p of ptrs) {
        const was = p === null ? undefined : this.heap.menuSnapshot.get(p);
        if (!was || (this.heap.state.heap.u32(p - 4) - 1) * 8 !== was.size) continue;
        const packet = this.heap.packetBlocks.includes(p);
        const other = packet
          ? this.heap.menuSnapshot.get(this.heap.packetBlocks.find((q) => q !== p) ?? 0)
          : undefined;
        for (const [a, word] of was.words) {
          if (headers.has(a) || this.heap.frozenUnknown.has(a)) continue;
          const w = this.heap.frozenWords.get(a) ?? word;
          // (a word under a block the round's move allocated holds what the move wrote there: only a move table's words are known; the Elite Soldier, Hawk Man oracles)
          if (this.heap.underMoveBlock(a, roundRanges)) continue;
          // (and a move table's word there stays the table's: the old menu's word is not what the move wrote)
          if (
            this.heap.restoreTableWords.has(a) &&
            (this.heap.state.known.has(a) || this.heap.moveTablePartial.has(a))
          )
            continue;
          if (packet) {
            const inStream = a < p + this.heap.streamEnd;
            const twin = other?.words.get(
              a - p + (this.heap.packetBlocks.find((q) => q !== p) ?? 0),
            );
            if (inStream && (!quiet || twin === undefined || twin !== w)) continue;
          } else if (!quiet) continue;
          this.heap.state.heap.over.set(a, w);
          this.heap.state.known.set(a, w);
          this.heap.state.partial.delete(a);
          this.heap.state.unknown.delete(a);
        }
      }
    return headers;
  }

  /**
   * The enemy window's two blocks scale with the living enemies (15 cells each, 2 and 1 bytes per cell): the rebuild's sizes follow.
   * @param {number | undefined} enemies
   */
  resizeEnemyWindow(enemies) {
    // the enemy window (the second of the eight: blocks 7 and 8 of the 44) is 15 cells per living enemy, 2 and 1 bytes per cell
    if (enemies !== undefined && enemies > 0) {
      const [text, attr] = [30 * enemies, 15 * enemies].map((n) => Math.ceil(n / 8) * 8);
      if (this.heap.menuRebuild[7] !== text || this.heap.menuRebuild[8] !== attr) {
        this.heap.menuRebuild = [...this.heap.menuRebuild];
        this.heap.menuRebuild[7] = text;
        this.heap.menuRebuild[8] = attr;
        this.heap.menuSizeChanged = true;
      }
    }
  }

  /**
   * Whether the Fight menu's stream, drawn again between casts, covers a word of the two packet blocks.
   * @param {number} addr
   * @returns {boolean}
   */
  inMenuStream(addr) {
    return this.heap.packetBlocks.some(
      (block) => addr >= block && addr < block + this.heap.streamEnd,
    );
  }
}
