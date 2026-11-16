import { div32ulo } from '../util/math.js';
import { hellRand } from './Magic/SpellRNG/SoulEater.js';

/** @typedef {import('../rng.js').default} RNG */

/**
 * Whether a Run's escape roll succeeds. One RNG call decides it.
 * @param {number} rand
 */
export function isRun(rand) {
  return rand % 100 > 50;
}

/**
 * @typedef {Object} CameraAngle
 * @property {number} index - The roll's result, 0-2
 * @property {string} name
 * @property {number[]} look - The point the camera looks at (x, y, z, world units)
 * @property {number[]} rotation - The camera's rotation (x, y, z, 4096 = a full turn): x tilts it down onto the field, z turns it round the vertical axis
 * @property {number} scale - The zoom (4096 = 1.0)
 * @property {string} description
 */

/**
 * The three camera variations a round starts with. The first RNG call of every round (the turn-start camera roll, `rand % 3`) picks one; the camera settles on it about 30 ticks
 * after the round starts (recorded in the heap work). The numbers are the game's presets (the camera table in the battle overlay); what each does to the picture is read off them
 * (zoom, tilt, turn, look point) and not otherwise verified. The battle's logic never reads the roll: only the screen positions of effects drawn under the round camera do.
 *
 * Other cameras that are NOT picked by this roll, for reference: a critical hit zooms in on the target (look (-128, 0, -20), rotation (-864, 0, 512), scale 10000); Viktor's
 * special in Neclord's Castle and Neclord's Wind each load their own camera (scale 5120 and 3072), and a plain miss's effect still sees Viktor's.
 * @type {readonly CameraAngle[]}
 */
export const CAMERA_ANGLES = [
  {
    index: 0,
    name: 'Wide, panned',
    look: [-32, 0, 0],
    rotation: [-704, 0, 640],
    scale: 2816,
    description:
      'The widest view (zoom 0.69): the only variation whose look point is off-centre (32 units along -x), tilted about 62 degrees down and turned about 56 degrees.',
  },
  {
    index: 1,
    name: 'Standard',
    look: [0, 0, 0],
    rotation: [-768, 0, 608],
    scale: 4096,
    description:
      'The neutral view (zoom 1.0): centred on the field, tilted 67.5 degrees down and turned about 53 degrees.',
  },
  {
    index: 2,
    name: 'Close, steep',
    look: [0, 0, 0],
    rotation: [-864, 0, 800],
    scale: 5376,
    description:
      'The closest view (zoom 1.31): centred on the field, tilted about 76 degrees down (the steepest) and turned about 70 degrees.',
  },
];

/**
 * The camera variation a round starts with, from the round's first RNG call.
 * @param {number} rand
 * @returns {CameraAngle}
 */
export function cameraAngle(rand) {
  return CAMERA_ANGLES[rand % 3];
}

/** @param {number} rand */
export function isCliveAppearance(rand) {
  return div32ulo(rand, div32ulo(0x7fff, 3)) === 0;
}

/** @param {number} rand */
export function isMarieDialogue(rand) {
  return div32ulo(rand, div32ulo(0x7fff, 9)) === 0;
}

/**
 * How many RNG calls the wheel takes to stop in its window (positions 0x7f to 0xa0). It advances
 * `rng` to the call that stops it, so pass a clone to keep the original.
 * @param {RNG} rng
 */
export function countWheelAttempts(rng) {
  let counter = 0;
  do {
    counter++;
    rng.next();
  } while (!isWheelStopped(div32ulo(rng.rand, 0x5a)));
  return counter - 1;
}

/** @param {number} pos */
const isWheelStopped = (pos) => pos >= 0x7f && pos <= 0xa0;

/**
 * The variance roll of a damage formula: (diff / 2 - rand % diff) / 5, truncated towards zero.
 * @param {number} atk
 * @param {number} def
 * @param {number} rand
 */
export function calculateDamageRoll(atk, def, rand) {
  const diff = atk - def;
  const r3 = rand % diff;
  let r2 = diff < 0 ? -1 : 0;
  r2 += diff;
  r2 = r2 >> 1;
  r2 = r2 - r3;
  const res = r2 / 5;
  return res < 0 ? Math.ceil(res) : Math.floor(res);
}

/** @param {RNG} rng - The scripted Mt. Seifu Queen Ant fight where Ted casts Hell */
export function simulateTedQueenAntHell(rng) {
  // 1 for camera angle, and 2 for turn order rolls.
  // Fight is scripted and doesnt depend on speed / turn order rolls, but still does them.
  rng.jump(5);
  hellRand(rng);
}
