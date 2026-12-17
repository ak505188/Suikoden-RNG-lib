import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { ENEMY_MOVE_EVENTS } from '../../lib/Game/Heap/EnemyMoveEvents.js';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import { slowHeap } from '../helpers/heapFixtures.js';
import { loadHeapDump } from '../helpers/heapAfterMoves.js';
import {
  ENEMY_ROUND_OFFSET,
  MOVE_ROUND_OFFSET,
  MOVE_IN_GROUP_ROUND_OFFSET,
  MOVE_BY_PARTY_ROUND_OFFSET,
  GROUP_ATTACK_ROUND_OFFSET,
  GROUP_ROUND_OFFSET,
  SPECIAL_FIRST_ROUND_OFFSET,
  ASSUMED_ATTACK_ROUND_OFFSET,
  groupKey,
  moveRoundOffset,
  specialFirstRoundOffset,
} from '../../lib/Game/Heap/RoundOffsets.js';

// The round's offset (frames - lag - ticks) comes from several tables with a fixed precedence; the oracles check the result per fight (test/heap/drawIndex.test.js), this pins the precedence itself and the
// tables' keys (a mistyped key would fall through to a shorter one, or to the assumed 23, without any error).
const STRONG_ARM_GROUP = 'KOBOLD_BOW,STRONG_ARM,KOBOLD_BOW,KOBOLD_MAGE';
const BLACK_ELEMENTALS = 'BLACK_ELEMENTAL,BLACK_ELEMENTAL,BLACK_ELEMENTAL,SUNSHINE_KING';

/** @param {string} enemyKey @param {string} moveName @param {Partial<Parameters<typeof moveRoundOffset>[0]>} [more] */
const offset = (enemyKey, moveName, more = {}) =>
  moveRoundOffset({ enemyKey, moveName, fastParty: false, firstRound: false, ...more });

describe('moveRoundOffset: the order of the tables', () => {
  it("a group's offset beats the monsters' own and decides the round (the oracle's slots and the game's, with its gap, are the same group)", () => {
    for (const key of [
      BLACK_ELEMENTALS,
      'BLACK_ELEMENTAL,BLACK_ELEMENTAL,BLACK_ELEMENTAL,-,SUNSHINE_KING',
    ]) {
      assert.deepEqual(offset('SUNSHINE_KING', 'Attack', { formationKey: key }), {
        offset: 22,
        assumed: false,
        decides: true,
      });
      assert.equal(offset('BLACK_ELEMENTAL', 'Attack', { formationKey: key }).offset, 22);
    }
    // (the Sunshine King alone is 23, the Black Elemental alone 22: the group is why two parities do not meet)
    assert.equal(offset('SUNSHINE_KING', 'Attack').offset, 23);
    assert.equal(offset('BLACK_ELEMENTAL', 'Attack').offset, 22);
  });

  it("a move's offset in a group beats the move's own, and a Special with an offset of its own decides the round", () => {
    const mage = offset('KOBOLD_MAGE', 'Special');
    assert.deepEqual(mage, { offset: 22, assumed: false, decides: true });
    const inGroup = offset('KOBOLD_MAGE', 'Special', { formationKey: STRONG_ARM_GROUP });
    assert.deepEqual(inGroup, { offset: 23, assumed: false, decides: true });
    // (its Attack does not decide: it is the monster's 23)
    assert.deepEqual(offset('KOBOLD_MAGE', 'Attack'), {
      offset: 23,
      assumed: false,
      decides: false,
    });
  });

  it("a group's Attack-only rounds: the fast party's every round, the slow party's round 1; never a Special", () => {
    const key = STRONG_ARM_GROUP;
    assert.equal(offset('STRONG_ARM', 'Attack', { formationKey: key, fastParty: true }).offset, 30);
    assert.equal(
      offset('STRONG_ARM', 'Attack', { formationKey: key, fastParty: true, firstRound: true })
        .offset,
      30,
    );
    assert.equal(
      offset('KOBOLD_BOW', 'Attack', { formationKey: key, firstRound: true }).offset,
      30,
    );
    assert.equal(offset('KOBOLD_BOW', 'Attack', { formationKey: key }).offset, 23);
    // (without the group the same move is the monster's own)
    assert.equal(offset('KOBOLD_BOW', 'Attack', { fastParty: true }).offset, 23);
    // (a Special is the Mage's: its group offset, not the Attack rounds')
    assert.equal(
      offset('KOBOLD_MAGE', 'Special', { formationKey: key, fastParty: true }).offset,
      23,
    );
  });

  it("a move by party and round beats the monster's offset: the first round, then the party's later rounds", () => {
    assert.equal(offset('GHOST_ARMOR', 'Ghost Spirits', { firstRound: true }).offset, 44);
    assert.equal(
      offset('GHOST_ARMOR', 'Ghost Spirits', { fastParty: true, firstRound: true }).offset,
      38,
    );
    assert.equal(offset('GHOST_ARMOR', 'Ghost Spirits', { fastParty: true }).offset, 51);
    // (the slow party's later rounds have no entry of their own: the monster's)
    assert.equal(offset('GHOST_ARMOR', 'Ghost Spirits').offset, 24);
    assert.equal(offset('DEVIL_ARMOR', 'Multi-hit', { fastParty: true }).offset, 51);
    assert.equal(offset('DEVIL_ARMOR', 'Attack').offset, 24);
  });

  it("a Special that has an offset only in a group decides the round there, a group's Attack-only offset covers both rounds of a party", () => {
    const group = 'BLACK_ELEMENTAL,BLACK_ELEMENTAL,BLACK_ELEMENTAL,-,MAGIC_SHIELD,MAGIC_SHIELD';
    assert.deepEqual(offset('MAGIC_SHIELD', 'Special', { formationKey: group }), {
      offset: 22,
      assumed: false,
      decides: true,
    });
    // (alone the Shield's Special is its own 23 and decides nothing)
    assert.deepEqual(offset('MAGIC_SHIELD', 'Special'), {
      offset: 23,
      assumed: false,
      decides: false,
    });
    // (the Elementals' 22 and the Shields' 23 would leave the index unknown in a round of Attacks: the group's 23, both parties, first round or not)
    for (const fastParty of [false, true])
      for (const firstRound of [false, true])
        assert.equal(
          offset('BLACK_ELEMENTAL', 'Attack', { formationKey: group, fastParty, firstRound })
            .offset,
          23,
        );
  });

  it("a monster's Special without an offset of its own does not decide the round", () => {
    assert.deepEqual(offset('SORCERER', 'Special'), { offset: 20, assumed: false, decides: true });
    assert.deepEqual(offset('SORCERER', 'Attack'), { offset: 23, assumed: false, decides: false });
    assert.deepEqual(offset('WYVERN', 'BreathFire'), {
      offset: 23,
      assumed: false,
      decides: false,
    });
  });

  it('a basic Attack with no entry is assumed; any other move with none is unknown', () => {
    assert.deepEqual(offset('EMPIRE_CAPTAIN', 'Attack'), {
      offset: ASSUMED_ATTACK_ROUND_OFFSET,
      assumed: true,
      decides: false,
    });
    assert.deepEqual(offset('EMPIRE_CAPTAIN', 'Special'), {
      offset: undefined,
      assumed: false,
      decides: false,
    });
  });

  it("a formation key drops the empty slots; an unknown formation is no group's", () => {
    assert.equal(groupKey('-,A,-,B,-'), 'A,B');
    assert.equal(groupKey('A'), 'A');
    assert.equal(offset('SUNSHINE_KING', 'Attack', { formationKey: undefined }).offset, 23);
  });
});

describe('specialFirstRoundOffset: a Special that moves first, with another monster after it', () => {
  it("leaves the round with the table's offset, from the round's moves in order", () => {
    assert.equal(specialFirstRoundOffset(['DEVIL_SHIELD.Special', 'DEVIL_SHIELD.AttackHit']), 23);
    assert.equal(specialFirstRoundOffset(['DEVIL_SHIELD.Special', 'DEVIL_SHIELD.Specialx2']), 23);
    // (a Special that moves second is its own; one that moves alone too)
    assert.equal(
      specialFirstRoundOffset(['DEVIL_SHIELD.AttackHit', 'DEVIL_SHIELD.Special']),
      undefined,
    );
    assert.equal(specialFirstRoundOffset(['DEVIL_SHIELD.Special']), undefined);
    assert.equal(specialFirstRoundOffset([]), undefined);
    assert.equal(
      specialFirstRoundOffset(new Set(['DEVIL_SHIELD.Special', 'DEVIL_SHIELD.Attack'])),
      23,
    );
  });

  it("is what a heap's index follows: the Special first is the ticks + 23, the Special second the ticks + 22", () => {
    /** @param {string[]} moves @param {number} ticks */
    const indexAfter = (moves, ticks) => {
      const heap = slowHeap({ index: 0 });
      heap.roundStart();
      for (const move of moves) {
        const name = move === 'Special' ? 'Special' : 'Attack';
        heap.enemyMove('DEVIL_SHIELD', name, { dispatchTick: 10, landed: name === 'Attack' });
      }
      heap.roundEnd({ ticks });
      return heap;
    };
    // (415 ticks + 23 = 438: even; + 22 = 437: odd)
    assert.equal(indexAfter(['Special', 'Attack'], 415).index, 0);
    assert.equal(indexAfter(['Attack', 'Special'], 415).index, 1);
    // (and an offset that decides is not an assumed one)
    assert.equal(indexAfter(['Special', 'Attack'], 415).indexAssumed, false);
  });
});

describe('the tables name real monsters and moves', () => {
  const known = new Set(Object.keys(ENEMY_KEYS));
  /** @param {string} key */
  const keyOk = (key) => known.has(key);
  /** @param {string} enemyKey @param {string} move */
  const moveOk = (enemyKey, move) =>
    move === 'Attack' || move === 'Special' || ENEMY_MOVE_EVENTS[enemyKey]?.[move] !== undefined;

  it('every monster key is an enemy key', () => {
    const bad = [
      ...Object.keys(ENEMY_ROUND_OFFSET),
      ...Object.keys(MOVE_ROUND_OFFSET).map((k) => k.split('/')[0]),
      ...Object.keys(MOVE_IN_GROUP_ROUND_OFFSET).map((k) => k.split('/')[0]),
      ...Object.keys(MOVE_BY_PARTY_ROUND_OFFSET).map((k) => k.split('/')[0]),
      ...Object.keys(SPECIAL_FIRST_ROUND_OFFSET).map((k) => k.split('.')[0]),
    ].filter((k) => !keyOk(k));
    assert.deepEqual(bad, []);
  });

  it("every move is Attack, Special or one the monster's events have", () => {
    const entries = [
      ...Object.keys(MOVE_ROUND_OFFSET).map((k) => k.split('/')),
      ...Object.keys(MOVE_IN_GROUP_ROUND_OFFSET).map((k) => k.split('@')[0].split('/')),
      ...Object.keys(MOVE_BY_PARTY_ROUND_OFFSET).map((k) => k.split('/').slice(0, 2)),
      ...Object.keys(SPECIAL_FIRST_ROUND_OFFSET).map((k) => k.split('.')),
    ];
    assert.deepEqual(
      entries.filter(([enemy, move]) => !moveOk(enemy, move)),
      [],
    );
  });

  it('every group key is a list of enemy keys without gaps, and every suffix is a party and round the lookup builds', () => {
    const groups = [
      ...Object.keys(GROUP_ROUND_OFFSET),
      ...Object.keys(GROUP_ATTACK_ROUND_OFFSET).map((k) => k.split('/')[0]),
      ...Object.keys(MOVE_IN_GROUP_ROUND_OFFSET).map((k) => k.split('@')[1]),
    ];
    for (const group of groups) {
      assert.equal(groupKey(group), group, `${group} has a gap`);
      assert.deepEqual(
        group.split(',').filter((k) => !keyOk(k)),
        [],
        group,
      );
    }
    const suffixes = Object.keys(GROUP_ATTACK_ROUND_OFFSET).map((k) => k.slice(k.indexOf('/') + 1));
    assert.deepEqual(
      suffixes.filter((s) => !['fast', 'slow', 'slow/first'].includes(s)),
      [],
    );
    const partySuffixes = Object.keys(MOVE_BY_PARTY_ROUND_OFFSET).map((k) =>
      k.split('/').slice(2).join('/'),
    );
    assert.deepEqual(
      partySuffixes.filter((s) => !['fast', 'slow', 'fast/first', 'slow/first'].includes(s)),
      [],
    );
  });

  it('a heap of the N party counts as fast for the monsters tables too', () => {
    const heap = new VfxHeap(loadHeapDump('crystal_core_L-fire-slow_r1_prompt'), {
      party: 'N-fast',
    });
    assert.equal(heap.fastParty, true);
    assert.equal(slowHeap().fastParty, false);
    assert.equal(
      new VfxHeap(loadHeapDump('crystal_core_L-fire-slow_r1_prompt'), { party: 'L-fire' })
        .fastParty,
      true,
    );
  });
});
