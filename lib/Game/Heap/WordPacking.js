/**
 * Word packing shared by the heap models' effect builders.
 */
import { WORD_FLAG } from './MoveWordFlags.js';

/** Two signed 16-bit screen coordinates in one prim word: y in the top half, x in the low half. @param {number} x @param {number} y */
export const xy = (x, y) => (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;

/**
 * A pad word's table entry: the build writes the low half and the earlier owner's high half stays. With the earlier word known the entry is whole; without it the low half is claimed alone (LOW16).
 * @param {number} offset @param {number | undefined} was the word at the place before the build, if known @param {number} low
 * @returns {[number, number, number?]}
 */
export const paddedWord = (offset, was, low) =>
  was === undefined ? [offset, low, WORD_FLAG.LOW16] : [offset, (((was >>> 16) << 16) | low) >>> 0];
