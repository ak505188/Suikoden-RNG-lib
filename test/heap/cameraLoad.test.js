import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraAfterOp, cameraView, presetWords } from '../../lib/Game/Heap/CameraLoad.js';

// ASK 90: Viktor's load in the class 2 flow: target look (-128, 0, 0), rot (-768, 0, 384), scale 5120, 32 ticks: steps look x -0x4000, rot x +0x3000, rot z -0xd000, scale -0x8000 per tick,
// the snap on tick 33.
const VIKTOR = { look: [-128, 0, 0], rotation: [-768, 0, 384], scale: [5120, 5120, 5120] };

test("Viktor's load from the class 2 preset steps as logged", () => {
  const start = presetWords(2);
  const one = cameraAfterOp(start, VIKTOR, 32, 1);
  assert.equal(one.look[0] - start.look[0], -0x4000);
  assert.equal(one.rotation[0] - start.rotation[0], 0x3000);
  assert.equal(one.rotation[2] - start.rotation[2], -0xd000);
  assert.equal(one.scale[0] - start.scale[0], -0x8000);
  const last = cameraAfterOp(start, VIKTOR, 32, 32);
  assert.equal(last.look[0], start.look[0] + 32 * -0x4000);
});

test('the load ends on the target one tick after its N ticks, and k <= 0 is the start', () => {
  const start = presetWords(0);
  assert.deepEqual(cameraAfterOp(start, VIKTOR, 32, 0), start);
  const done = cameraAfterOp(start, VIKTOR, 32, 33);
  assert.deepEqual(done.look, [-128 * 4096, 0, 0]);
  assert.deepEqual(done.scale, [5120 * 4096, 5120 * 4096, 5120 * 4096]);
  assert.deepEqual(cameraAfterOp(start, VIKTOR, 32, 99), done);
});

test('the settled Viktor camera projects with the offsets (124, 32)', () => {
  const view = cameraView(cameraAfterOp(presetWords(1), VIKTOR, 32, 40));
  assert.deepEqual(view.offset, [124, 32]);
  assert.deepEqual(view.look, [-128, 0, 0]);
  assert.equal(view.scale, 5120);
});

test('a truncating step keeps the remainder for the snap', () => {
  const start = presetWords(1);
  const mid = cameraAfterOp(start, { look: [-1, 0, 0] }, 32, 32);
  // (-4096 / 32 = -128 per tick: exact here; a target with a remainder snaps on tick 33)
  assert.equal(mid.look[0], -4096);
  const odd = cameraAfterOp(start, { look: [-1, 0, 0] }, 30, 30);
  assert.notEqual(odd.look[0], -4096);
  assert.equal(cameraAfterOp(start, { look: [-1, 0, 0] }, 30, 31).look[0], -4096);
});
