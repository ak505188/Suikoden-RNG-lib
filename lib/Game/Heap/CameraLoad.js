/**
 * The battle camera's loads (Suikoden-Bizhawk-HUD notes ANSWER to ASK 90, exact on the logged loads: Viktor's 32 ticks and the Wind's retargeted 32: 0 mismatching ticks of 33 each):
 * the camera block holds four groups of three words (look, rotation, translation, scale; the value << 12, the low 12 bits fractional). A camera op with a target (int16 values) and N ticks
 * sets the target words to value << 12 and the step to trunc((target - current) / N) per word; every tick adds the step while the counter runs (N ticks), and the tick after
 * those N snaps the word to the target. A new op restarts from the current words. The screen offsets are not tweened: they are recomputed from the current words every tick.
 */

import { cameraMatrix, rtps } from './HitEffect.js';
import { CAMERA_PRESETS } from './HitEffectTables.js';

/**
 * @typedef {Object} CameraGroups - the camera as the four groups of three words
 * @property {number[]} look
 * @property {number[]} rotation
 * @property {number[]} translation
 * @property {number[]} scale
 */

/** @param {number} v C division by 4096's N: truncation toward zero @param {number} n */
const divide = (v, n) => Math.trunc(v / n);

/**
 * The words of a class preset, as the camera block holds them after the round-start load settled.
 * @param {number} cameraClass 0..2
 * @returns {CameraGroups}
 */
export function presetWords(cameraClass) {
  const w = CAMERA_PRESETS[cameraClass];
  return {
    look: w.slice(0, 3),
    rotation: w.slice(3, 6),
    translation: w.slice(6, 9),
    scale: w.slice(9, 12),
  };
}

/** @param {number[]} shorts three int16 values @returns {number[]} */
const toWords = (shorts) => shorts.map((v) => v * 4096);

/**
 * The camera words k ticks after a camera op.
 * @param {CameraGroups} start - the words when the op ran
 * @param {{ look?: number[], rotation?: number[], translation?: number[], scale?: number[] }} target - the op's targets in int16 values (a group left out is not changed)
 * @param {number} n - the op's tick count (the counter)
 * @param {number} k - ticks since the op (<= 0: the start; n + 1 and later: the target)
 * @returns {CameraGroups}
 */
export function cameraAfterOp(start, target, n, k) {
  /** @type {CameraGroups} */
  const out = { look: [], rotation: [], translation: [], scale: [] };
  for (const group of /** @type {(keyof CameraGroups)[]} */ ([
    'look',
    'rotation',
    'translation',
    'scale',
  ])) {
    const from = start[group];
    const to =
      target[group] === undefined ? from : toWords(/** @type {number[]} */ (target[group]));
    out[group] = from.map((word, i) => {
      if (k <= 0) return word;
      if (k > n) return to[i];
      return word + k * divide(to[i] - word, n);
    });
  }
  return out;
}

/**
 * The projection inputs of the camera words: the shorts the game derives each tick (value >> 12), the matrix and the screen offsets (RTPS of the origin less RTPS of the look point).
 * @param {CameraGroups} words
 * @returns {{ matrix: number[][], translation: number[], offset: number[], look: number[], rotation: number[], scale: number }}
 */
export function cameraView(words) {
  const shorts = (/** @type {number[]} */ g) => g.map((v) => v >> 12);
  const look = shorts(words.look);
  const rotation = shorts(words.rotation);
  const translation = shorts(words.translation);
  const scale = shorts(words.scale);
  const matrix = cameraMatrix(rotation, scale);
  const [x0, y0] = rtps(matrix, translation, [0, 0, 0]);
  const [xl, yl] = rtps(matrix, translation, look);
  return { matrix, translation, offset: [x0 - xl, y0 - yl], look, rotation, scale: scale[0] };
}
