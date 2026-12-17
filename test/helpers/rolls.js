// A round's rand() calls by tick, against a recording's: [tick, calls] pairs in tick order (suikoden-core's
// crates/core/tests/common/rolls.rs).

/** The calls made by a tick, in all. @param {[number, number][]} rolls @param {number} tick */
export const sumBy = (rolls, tick) =>
  rolls.reduce((sum, [t, calls]) => (t <= tick ? sum + calls : sum), 0);

/**
 * Whether the played calls are the recorded ones: the same ticks with the same calls, in order.
 * @returns {string | null} null when they match, else the first difference
 * @param {[number, number][]} played
 * @param {[number, number][]} recorded
 */
export function rollsMatch(played, recorded) {
  let i = 0;
  for (const [tick, calls] of recorded) {
    const p = played[i];
    if (!p) return `recorded ${tick}:${calls} with nothing played for it`;
    if (p[0] === tick && p[1] === calls) i += 1;
    else return `recorded ${tick}:${calls} against played ${p[0]}:${p[1]}`;
  }
  return i === played.length
    ? null
    : `the played calls run on past the recording, from ${played[i][0]}:${played[i][1]}`;
}

/**
 * The calls of a round whose move the library lumps: every tick it rolls on is one the game rolls on, and on
 * each of them the library is never behind the game, and ahead by no more than the calls the game makes later on
 * ticks the library doesn't roll on: a lump (particle effects, the Dragon's move roll) is the game's spread made
 * at once, before or after it. The same calls in all.
 * @returns {string | null} null when they match, else the first difference
 * @param {[number, number][]} played
 * @param {[number, number][]} recorded
 */
export function lumpedMatch(played, recorded) {
  const spreadAfter = (/** @type {number} */ tick) =>
    recorded
      .filter(([t]) => t > tick && !played.some(([p]) => p === t))
      .reduce((sum, [, calls]) => sum + calls, 0);
  for (const [tick, calls] of played) {
    if (!recorded.some(([t]) => t === tick)) return `recorded - against played ${tick}:${calls}`;
    const ahead = sumBy(played, tick) - sumBy(recorded, tick);
    if (ahead < 0 || ahead > spreadAfter(tick))
      return `played ${tick}:${calls}, ${ahead} calls ahead of the recording by then`;
  }
  const playedTotal = sumBy(played, Infinity);
  const recordedTotal = sumBy(recorded, Infinity);
  return playedTotal === recordedTotal
    ? null
    : `recorded ${recordedTotal} calls in all against played ${playedTotal}`;
}
