import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ENEMY_KEYS } from '../../lib/Game/Keys.js';
import { ENEMY_MOVE_EVENTS } from '../../lib/Game/Heap/EnemyMoveEvents.js';
import VfxHeap from '../../lib/Game/Heap/VfxHeap.js';
import { slowHeap } from '../helpers/heapFixtures.js';
import { loadHeapDump } from '../helpers/heapAfterMoves.js';
import {
  ENEMY_ROUND_OFFSET,
  MOVE_BY_PARTY_ROUND_OFFSET,
  ASSUMED_ATTACK_ROUND_OFFSET,
  groupKey,
  moveRoundOffset,
} from '../../lib/Game/Heap/RoundOffsets.js';

// The round's offset (frames - lag - ticks) comes from the armors' move-by-party table, else the monster's; the oracles check the result per fight (test/heap/drawIndex.test.js), this pins the order and
// the tables' keys (a mistyped key would fall through to the monster's, or to the assumed 23, without any error).

/** @param {string} enemyKey @param {string} moveName @param {Partial<Parameters<typeof moveRoundOffset>[0]>} [more] */
const offset = (enemyKey, moveName, more = {}) =>
  moveRoundOffset({ enemyKey, moveName, fastParty: false, firstRound: false, ...more });

describe('moveRoundOffset: the order of the tables', () => {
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

  it("every move of a monster with an entry is the monster's: its Special as its Attack", () => {
    assert.deepEqual(offset('SORCERER', 'Special'), { offset: 23, assumed: false });
    assert.deepEqual(offset('SORCERER', 'Attack'), { offset: 23, assumed: false });
    assert.deepEqual(offset('WYVERN', 'BreathFire'), { offset: 23, assumed: false });
    assert.deepEqual(offset('NECLORD', 'Wind'), { offset: 22, assumed: false });
  });

  it('a basic Attack with no entry is assumed; any other move with none is unknown', () => {
    assert.deepEqual(offset('EMPIRE_CAPTAIN', 'Attack'), {
      offset: ASSUMED_ATTACK_ROUND_OFFSET,
      assumed: true,
    });
    assert.deepEqual(offset('EMPIRE_CAPTAIN', 'Special'), { offset: undefined, assumed: false });
  });

  it('a formation key drops the empty slots', () => {
    assert.equal(groupKey('-,A,-,B,-'), 'A,B');
    assert.equal(groupKey('A'), 'A');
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
      ...Object.keys(MOVE_BY_PARTY_ROUND_OFFSET).map((k) => k.split('/')[0]),
    ].filter((k) => !keyOk(k));
    assert.deepEqual(bad, []);
  });

  it("every move is Attack, Special or one the monster's events have", () => {
    const entries = [
      ...Object.keys(MOVE_BY_PARTY_ROUND_OFFSET).map((k) => k.split('/').slice(0, 2)),
    ];
    assert.deepEqual(
      entries.filter(([enemy, move]) => !moveOk(enemy, move)),
      [],
    );
  });

  it('every suffix is a party and round the lookup builds', () => {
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
