/**
 * What the battle engine uses of the heap model: the one place that lists the calls `Battle` and its action code make (a fight without a heap passes `null`). VfxHeap implements all of it;
 * a stub for a test or a search needs only these. By area: the copy and the state key (`clone`, `stateKeyInto`); the fight and its rounds (`setRoster`, `setEncounter`, `setFormation`,
 * `setRoute`, `roundStart`, `roundEnd`, `cameraRoll`, `scanPass`); a monster's move and its status icon (`enemyMove`, `statusIcon`); a party member's action and blows on a monster
 * (`partyAction`, `partyActionNothing`, `partyCommandRune`, `statusCured`, `partyUnite`, `uniteDeath`, `uniteIcon`, `partyHit`, `partyMiss`, `partyCountered`, `enemyDeath`); the spells (`castAt`, `castSpell`, `castOtherSpell`, `castFlamingArrow`). Each is documented where VfxHeap defines it.
 * @typedef {Pick<
 *   import('./VfxHeap.js').default,
 *   'clone' | 'stateKeyInto' | 'setRoster' | 'setEncounter' | 'setFormation' | 'setRoute' | 'roundStart' | 'roundEnd' | 'cameraRoll' | 'scanPass' | 'enemyMove' | 'enemyCountered' | 'statusIcon' | 'partyAction' | 'partyActionNothing' | 'partyCommandRune' | 'partyUnite' | 'uniteDeath' | 'uniteIcon' | 'statusCured' | 'partyHit' | 'partyMiss' | 'partyCountered' | 'enemyDeath' | 'castAt' | 'castSpell' | 'castOtherSpell' | 'castFlamingArrow'
 * >} BattleHeap
 */

export {};
