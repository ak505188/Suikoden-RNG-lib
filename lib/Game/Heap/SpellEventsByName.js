/**
 * The recorded heap events of every party spell by its name: the rune slots' casts of SpellEvents.js (McDohl's, Suikoden-Bizhawk-HUD HeapSpellEvents) under the spell each rune's slot holds, the
 * magic Unites under theirs, and OtherSpellEvents.js (the spells recorded by name) first. The five particle spells (Flaming Arrows, Explosion, Black Shadow, Hell, Thor) have no entry here:
 * their own cast models (VfxHeap.castSpell / castFlamingArrow) apply their events. A spell is the same effect whichever rune holds it (the Flowing rune's Fog of Deception is the Water rune's), so
 * its events are the same.
 */

import { RUNES } from '../Magic/Runes.js';
import { OTHER_SPELL_EVENTS } from './OtherSpellEvents.js';
import { SPELL_EVENTS } from './SpellEvents.js';

/** The spells whose casts the heap models itself */
const PARTICLE_SPELLS = new Set(['Flaming Arrows', 'Explosion', 'Black Shadow', 'Hell', 'Thor']);

/** The magic Unites (MagicUnites.js COMBOS) and the Final Flame, whose events are not under a rune slot's name */
const NAMED_KEYS = {
  'Scorched Earth': 'Unite Earth+Fire',
  'Storm Fang': 'Unite Wind+Earth',
  'Blazing Camp': 'Unite Fire+Lightning',
  'Water Dragon': 'Unite Water+Wind',
  'Final Flame': 'Final Flame',
};

/** @type {Record<string, number[]>} */
const events = { ...OTHER_SPELL_EVENTS };
for (const rune of Object.values(RUNES)) {
  /** @type {{ name: string }[]} */
  const spells = /** @type {any} */ (rune).spells ?? [];
  spells.forEach((spell, i) => {
    if (!spell || PARTICLE_SPELLS.has(spell.name) || events[spell.name]) return;
    const recorded = SPELL_EVENTS[`${rune.name} slot ${i + 1}`];
    if (recorded) events[spell.name] = recorded;
  });
}
for (const [name, key] of Object.entries(NAMED_KEYS))
  if (!events[name] && SPELL_EVENTS[key]) events[name] = SPELL_EVENTS[key];

/** @type {Record<string, number[]>} the heap events of a spell's cast, by the spell's name */
export const SPELL_EVENTS_BY_NAME = events;
