import { describe, it } from 'node:test';
import assert from 'node:assert';
import { slowHeap } from '../helpers/heapFixtures.js';
import { WORD_FLAG } from '../../lib/Game/Heap/MoveWordFlags.js';

// A move table's pointers into the move's own blocks (EnemyMoveWords.js, WORD_FLAG.RELATIVE; LINK for a link of the packets' ordering table with its size byte on top) follow the blocks where they lie now:
// the recorded value only where the blocks lie at the recorded addresses (ASK 140: the Strong Arm group's Kobold Mage, its loader 160 bytes below the Kobold Mage group's).
describe('move table words that point into the move`s blocks', () => {
  const heap = slowHeap({ index: 0 });
  heap.roundStart();
  /** @type {[number, [number, number, number?, number?][]][]} */
  const table = [
    [
      0,
      [
        [0, 0x10, WORD_FLAG.RELATIVE],
        [4, 0x06000020, WORD_FLAG.LINK, 1],
        [8, 0x1234],
      ],
    ],
    [1, [[0, 0x40, WORD_FLAG.RELATIVE, 0]]],
  ];
  const ptrs = [0x80190000, 0x80190100];
  heap.applyMoveWords(table, ptrs);
  const word = (/** @type {number} */ a) => heap.state.known.get(a);

  it('an offset from its own block is the block`s address plus the offset', () => {
    assert.strictEqual(word(0x80190000), 0x80190010);
  });
  it('an offset from another block of the move is that block`s address plus the offset', () => {
    assert.strictEqual(word(0x80190100), 0x80190040);
  });
  it('a link with its size byte on top keeps the byte and adds the block`s low 24 bits', () => {
    assert.strictEqual(word(0x80190004), 0x06190120);
  });
  it('a plain word is the recorded value wherever the block lies', () => {
    assert.strictEqual(word(0x80190008), 0x1234);
  });
  it('a word pointing into a block the move did not allocate is left alone', () => {
    const other = slowHeap({ index: 0 });
    other.roundStart();
    other.applyMoveWords([[0, [[0, 0x10, WORD_FLAG.RELATIVE, 1]]]], [0x80190000, null]);
    assert.strictEqual(other.state.known.get(0x80190000), undefined);
  });
});
