import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { liveList, liveWords } from '../helpers/heapAfterMoves.js';
import { castAfterRound, UNITE_PARTIES } from '../helpers/uniteOracle.js';

// ASK 120: a Unite that frees every block it allocates (Talisman, the Elf Unite) counts as an evented action: on two Kobolds (bow) the five casts after it have no known word wrong and the RNG
// counts of the recording (ASK 110's runs, three seeds), with the Unite's own events and nothing flagged for it. The parties' own Defend rounds are the baseline (the same casts, the same check).
const SPELLS = ['FlamingArrow', 'Explosion', 'Thor', 'BlackShadow', 'Hell'];

for (const monster of /** @type {const} */ (['kobold2', 'banshee'])) {
  for (const [partyTag, spec] of Object.entries(UNITE_PARTIES)) {
    for (const unite of [false, true]) {
      const tag = unite ? (partyTag === 'U-00-slow' ? 'Talisman' : 'WildArrow') : spec.control;
      const live = liveWords(
        /** @type {any} */ (`${monster}-${tag}`),
        'after_move',
        `_${partyTag}_cast_r2`,
      );
      describe(`${tag} (${partyTag}), ${monster === 'banshee' ? 'a Banshee' : 'two Kobolds'}`, () => {
        for (const spell of SPELLS) {
          for (const seed of Object.keys(live[spell] ?? {})) {
            it(`${spell} seed ${seed}: no known word wrong${monster === 'kobold2' ? ", the recording's RNG count" : ''}`, () => {
              const { pred, calls } = castAfterRound(partyTag, seed, spell, unite, monster);
              const want = liveList(live[spell][seed]);
              const words = pred.staleResidual
                ? [...pred.staleResidual, ...pred.staleScale]
                : pred.residual;
              const flags = pred.staleResidual
                ? [...pred.staleResidualUnknown, ...pred.staleScaleUnknown]
                : pred.unknown;
              const wrong = words.filter(
                (/** @type {number} */ w, /** @type {number} */ i) => !flags[i] && w !== want[i],
              );
              assert.equal(wrong.length, 0);
              // (a word the model cannot vouch for makes its RNG count a guess: the Banshee's ring and Explosion's words)
              if (flags.every((/** @type {boolean} */ f) => !f))
                assert.equal(calls, live[spell][seed].calls);
              // (the Unite is not flagged: what it did not touch is known, so a Defend round or a Unite leaves most words known)
              if (monster === 'kobold2' && spell !== 'Explosion')
                assert.equal(flags.filter(Boolean).length, 0, 'nothing flagged');
            });
          }
        }
      });
    }
  }
}
