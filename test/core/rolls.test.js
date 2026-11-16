import { describe, it } from 'node:test';
import assert from 'node:assert';
import RNG from '../../lib/rng.js';
import {
  CAMERA_ANGLES,
  calculateDamageRoll,
  cameraAngle,
  countWheelAttempts,
  isCliveAppearance,
  isMarieDialogue,
  isRun,
} from '../../lib/Game/Rolls.js';
import { div32ulo } from '../../lib/util/math.js';

describe('isRun', () => {
  it('succeeds above 50, on rand % 100', () => {
    assert.strictEqual(isRun(50), false);
    assert.strictEqual(isRun(51), true);
    assert.strictEqual(isRun(100), false); // 100 % 100 == 0
    assert.strictEqual(isRun(199), true); // 99
    assert.strictEqual(isRun(0x7fff), 0x7fff % 100 > 50);
  });
});

describe('cameraAngle', () => {
  it('picks one of the three variations by rand % 3', () => {
    assert.strictEqual(cameraAngle(0).index, 0);
    assert.strictEqual(cameraAngle(1).index, 1);
    assert.strictEqual(cameraAngle(2).index, 2);
    assert.strictEqual(cameraAngle(0x7fff).index, 0x7fff % 3);
    assert.strictEqual(cameraAngle(4), CAMERA_ANGLES[1]);
  });

  it('zooms in from variation 0 to 2 and describes each', () => {
    const scales = CAMERA_ANGLES.map((c) => c.scale);
    assert.deepStrictEqual(scales, [2816, 4096, 5376]);
    for (const c of CAMERA_ANGLES) assert.ok(c.description.length > 20, c.name);
  });

  it('matches the Battle: the round start makes the roll as its first RNG call', () => {
    // (the camera roll is the first call of a round: Battle.roundStart, "1 for camera angle")
    const rng = new RNG(0x1234);
    const probe = new RNG(0x1234);
    probe.next();
    rng.next();
    assert.strictEqual(cameraAngle(rng.rand).index, probe.rand % 3);
  });
});

describe('isCliveAppearance / isMarieDialogue', () => {
  it('hold when rand is under a third / a ninth of the 15-bit range', () => {
    const clive = div32ulo(0x7fff, 3),
      marie = div32ulo(0x7fff, 9);
    assert.strictEqual(isCliveAppearance(0), true);
    assert.strictEqual(isCliveAppearance(clive - 1), true);
    assert.strictEqual(isCliveAppearance(clive), false);
    assert.strictEqual(isMarieDialogue(0), true);
    assert.strictEqual(isMarieDialogue(marie - 1), true);
    assert.strictEqual(isMarieDialogue(marie), false);
  });
});

describe('countWheelAttempts', () => {
  it('advances the RNG to the call that stops the wheel, and counts the calls before it', () => {
    for (const seed of [1, 0x12, 0x43, 0xdeadbeef]) {
      const rng = new RNG(seed);
      const attempts = countWheelAttempts(rng);
      const pos = div32ulo(rng.rand, 0x5a);
      assert.ok(pos >= 0x7f && pos <= 0xa0, `seed ${seed}: stopped at ${pos}`);
      assert.strictEqual(rng.count, attempts + 1);
      // Nothing earlier was in the window
      const earlier = new RNG(seed);
      for (let i = 0; i < attempts; i++) {
        const p = div32ulo(earlier.next().rand, 0x5a);
        assert.ok(p < 0x7f || p > 0xa0, `seed ${seed}: call ${i + 1} was already in it`);
      }
    }
  });
});

describe('calculateDamageRoll', () => {
  it('is (diff / 2 - rand % diff) / 5 truncated towards zero', () => {
    // 120 - 78 = 42: (21 - rand % 42) / 5
    assert.strictEqual(calculateDamageRoll(120, 78, 0), 4); // 21 / 5
    assert.strictEqual(calculateDamageRoll(120, 78, 21), 0);
    assert.strictEqual(calculateDamageRoll(120, 78, 41), -4); // -20 / 5
    assert.strictEqual(calculateDamageRoll(120, 78, 40), -3); // -19 / 5 -> -3
  });
});
