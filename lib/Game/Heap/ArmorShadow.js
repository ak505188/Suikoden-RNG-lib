/**
 * The Ghost Armor's and Devil Armor's spirit sprites (ASK 191: the effect engine's child slots, spawned by script op 0x18): the first set of the move's allocations, [52 object, 40, 40 sprite arrays, 24 shadow header, 40, 40 shadow arrays],
 * and the words the last draw and the object's last frame leave in it. All of them are formulas of the camera class and the monster's home x:
 *  - the sprite's quad: xy0 = the projection of (home x, 0, 0) under the settled preset plus the slot's pixel offset (-25, -85) scaled by the preset's scale, the quad 31 x 39 pixels scaled;
 *  - the shadow's quad: xy0 the sprite's, the other corners the ground-plane projection (RotMatrix of the preset's x and y rotation and 0x168, the preset's scale, translation (0, 0, 0x400)) of (31, 0), (0, 39), (31, 39);
 *  - the object's depth and scale words, from the camera one step into its 30-tick return to the default preset (class 1): each of rotation and scale moves by floor((default - preset) / 30);
 *  - the shadow's last uv word: the keyframe's (u, v) + (31, 39); the pad halves keep their earlier words (except the last uv word's in the slow party's later rounds, where the half is another writer's: 0xff57 in the recordings, not derived).
 * (Not fitted: the second and third sets of the move; Devil Armor's class 2 depth, whose rounding boundary the formula misses by one.)
 */
import { cameraMatrix, depthOf, projector, rtps } from './HitEffect.js';
import { CAMERA_PRESETS } from './HitEffectTables.js';
import { sra } from './Fixed.js';
import { WORD_FLAG } from './MoveWordFlags.js';

/** The slot's pixel offset and the keyframe's size */
const OFFSET = [-25, -85];
const SIZE = [31, 39];

/**
 * @param {{ camera: number, homeX: number, ptrs: (number | null)[], at: number, prior?: Map<number, number | undefined>, rotationSteps: number, uv0?: number, padUv: boolean }} input at: the index of the set's object block
 * @returns {[number, [number, number, number?][]][]}
 */
export function armorShadowWords({ camera, homeX, ptrs, at, prior, rotationSteps, uv0, padUv }) {
  const preset = CAMERA_PRESETS[camera].map((x) => x >> 12);
  const standard = CAMERA_PRESETS[1].map((x) => x >> 12);
  const scale = preset[9];
  const [px, py] = projector(camera)([homeX, 0, 0]);
  const x0 = px + sra(OFFSET[0] * scale);
  const y0 = py + sra(OFFSET[1] * scale);
  const w = sra(SIZE[0] * scale);
  const h = sra(SIZE[1] * scale);
  const xy = (/** @type {number} */ x, /** @type {number} */ y) =>
    (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0;
  const sprite = [xy(x0, y0), xy(x0 + w, y0), xy(x0, y0 + h), xy(x0 + w, y0 + h)];
  const ground = cameraMatrix([preset[3], preset[4], 0x168], [scale, scale, scale]);
  const corner = (/** @type {number} */ cx, /** @type {number} */ cy) => {
    const [dx, dy] = rtps(ground, [0, 0, 0x400], [cx, cy, 0]);
    return xy(x0 + dx, y0 + dy);
  };
  const shadow = [sprite[0], corner(SIZE[0], 0), corner(0, SIZE[1]), corner(SIZE[0], SIZE[1])];
  // (one step of the return to the default preset)
  const step = (/** @type {number} */ i) => Math.floor((standard[i] - preset[i]) / 30);
  // (the depth word's rotation: one step along at a cast, two at the prompt, the scale one: the Devil Armor's class 2 reads 0x124 at a cast and 0x123 at the prompt; the other classes and the Ghost Armor agree with both)
  const rotation = [3, 4, 5].map((i) => preset[i] + rotationSteps * step(i));
  const stepScale = scale + step(9);
  const depth =
    (depthOf(
      cameraMatrix(rotation, [stepScale, stepScale, stepScale]),
      [0, 0, 1024],
      [homeX, 0, -10],
    ) >>
      2) -
    1;
  /** @type {[number, [number, number, number?][]][]} */
  const table = [];
  const object = ptrs[at];
  const given = (/** @type {number} */ index, /** @type {number} */ offset) => {
    const p = ptrs[index];
    return p == null ? undefined : prior?.get(p + offset);
  };
  /** a word whose high half is the earlier owner's: the earlier word's when known, else only the low half is */
  const withPad = (
    /** @type {number} */ index,
    /** @type {number} */ offset,
    /** @type {number} */ low,
  ) => {
    const was = given(index, offset);
    return /** @type {[number, number, number?]} */ (
      was === undefined
        ? [offset, low & 0xffff, WORD_FLAG.LOW16]
        : [offset, (((was >>> 16) << 16) | (low & 0xffff)) >>> 0]
    );
  };
  if (object != null) {
    table.push([
      at,
      [
        /** @type {[number, number]} */ ([12, ((stepScale << 16) | depth) >>> 0]),
        withPad(at, 16, stepScale),
      ],
    ]);
  }
  for (const [k, quad] of /** @type {[number, number[]][]} */ ([
    [at + 1, sprite],
    [at + 2, sprite],
    [at + 4, shadow],
    [at + 5, shadow],
  ]))
    if (ptrs[k] != null) table.push([k, quad.map((word, j) => [8 + 8 * j, word])]);
  // (the last shadow array's fourth uv word: the keyframe's origin, the table's uv0 half, plus its size)
  if (ptrs[at + 5] != null && uv0 !== undefined) {
    const u = (uv0 & 0xff) + SIZE[0];
    const v = ((uv0 >>> 8) & 0xff) + SIZE[1];
    const low = ((v & 0xff) << 8) | (u & 0xff);
    // (the slow party's later rounds: the pad half is not the word the last round left, something between the two moves writes it)
    table.push([at + 5, [padUv ? withPad(at + 5, 36, low) : [36, low, WORD_FLAG.LOW16]]]);
  }
  return table;
}
