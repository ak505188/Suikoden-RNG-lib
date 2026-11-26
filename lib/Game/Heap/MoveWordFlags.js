/**
 * The third element of a move table word, [byte offset, word, flag?, allocation?] (VfxHeap.applyMoveWords): what the word is when it is not a plain known value.
 *  PARTIAL   the top byte is the arena's, not known; the low 24 bits are
 *  CLEARED   the move overwrote part of the word and what is left is not known: the earlier claim on it goes
 *  RELATIVE  a pointer into one of the move's own blocks, stored as an offset from the block (the fourth element: its allocation index, the word's own when absent): it follows the block where it lies now
 *  LOW16     only the low 16 bits are known (the other half is a stale half the heap does not know): a spell that reads 12 bits of the word has it
 *  LINK      a link of the packets' ordering table, its size byte on top of the address's low 24 bits: the offset is from the block's low 24 bits
 *  TOP       only the top byte is known (the low 24 bits are not): a later write of the low 24 bits leaves it
 */
export const WORD_FLAG = Object.freeze({
  PARTIAL: 1,
  CLEARED: 2,
  RELATIVE: 3,
  LINK: 4,
  LOW16: 5,
  TOP: 6,
});
/** @typedef {(typeof WORD_FLAG)[keyof typeof WORD_FLAG]} WordFlag */
