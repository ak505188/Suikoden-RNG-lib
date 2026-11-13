import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { closeMenuFrames } from '../../lib/Game/Heap/MenuClose.js';

/**
 * The closing menu runs through frame 42 and the round's first frame is frame 43 (ASK 42): the prompt's blocks plus the frames' writes equal the packet blocks of the
 * Devil Armor's round-2 first frame (the agent's per-frame recording), every word the model knows (a word it cannot give is skipped).
 */
const DIR = new URL('../fixtures/heap/oracle_devil_armor_slow/', import.meta.url);
const f1 = fs.readFileSync(
  new URL('../fixtures/heap/oracle_devil_f1/f1_blocks.bin', import.meta.url),
);

describe('the closing menu at the round start: Devil Armor round 2, 9e3779b1', () => {
  const stem = 'devil_armor_L-fire-slow_9e3779b1_r2_prompt';
  const arena = fs.readFileSync(new URL(`${stem}.bin`, DIR));
  const sidecar = JSON.parse(fs.readFileSync(new URL(`${stem}.json`, DIR), 'utf8'));
  const blocks = /** @type {string[]} */ (sidecar.battleBlocks).map(Number);
  const read = (/** @type {number} */ a) => arena.readUInt32LE(a - 0x80182000);
  let tile = 0;
  for (let off = 0; off < 6000; off += 4)
    if (read(blocks[0] + off) === 0xe1000220) {
      tile = off;
      break;
    }
  const cells = (tile - 4) / 24;
  for (const promptIdx of [0, 1]) {
    it(`prompt index ${promptIdx}`, () => {
      const writes = closeMenuFrames({
        blocks,
        read,
        cells,
        enemies: 1,
        promptIdx,
        frames: 42,
        window2: 23,
      });
      let known = 0;
      let wrong = 0;
      for (let b = 0; b < 2; b++)
        for (let off = 0; off < 6000; off += 4) {
          const a = blocks[b] + off;
          const v = writes.has(a) ? writes.get(a) : read(a);
          if (v === undefined) continue;
          known++;
          if (v !== f1.readUInt32LE(b * 6000 + off)) {
            wrong++;
            if (process.env.DBG)
              console.log(
                'W',
                b,
                off,
                v.toString(16),
                f1.readUInt32LE(b * 6000 + off).toString(16),
              );
          }
        }
      if (promptIdx === 1) assert.ok(known > 2000);
      if (promptIdx === 1) assert.strictEqual(wrong, 0);
      else assert.ok(wrong > 0, 'the other parity differs');
    });
  }
});
