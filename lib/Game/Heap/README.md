# VFX heap simulator: goal, state and plan

Reference for whoever continues this work (a new agent or a new session). Written 2026-11-11 from the working sessions with the user.
Read it before touching `lib/Game/Heap`. It states what we are building, what exists, what is wrong with it, and how we get to the goal.

## 0. Using the model in a search (public API)

`suikoden-rng-lib/heap` (`heap.js`): `readHeapDump(stem)` / `parseHeapDump({ arena, sidecar })` read a first-prompt vfxPool dump (the arena and its sidecar: rover, menuState, battleBlocks), `new VfxHeap(dump, { party, index })` makes the heap, and `new Battle({ ..., heap })` runs the battle on it (the heap is
cloned with the battle and is part of its state key). `index` is the draw buffer index of the first round (the recorded F1 index, 0 or 1). A monster's timed moves (the Wyvern's and the Banshee's hit ticks, Devil Shield, mage Kobold) need the battle's `timingEvents` input as before. Everything the simulator derives is exact where it is known; where a spell reads a stale word it cannot give, `heap.uncertainCasts` counts
the casts concerned (a search should rate such a path uncertain). Open: see sections 7e-7f (the Crystal Core Special's ring objects' packet words and G4 systems, the Clay Doll and Wyvern Wind objects, other monsters' moves without an oracle). Tests: `test/heap/publicApi.test.js`.

### Status, 2026-11-15 (read this before the older sections)

Full suite: 65625 of 65625 tests pass (`node --test`), zero failures, after a week of generality work past Crystal Core (ASK 29-63 in
`2026-11-09_vfx_simulator_status.md`). Two things closed out this week that were open for a while:

- **The cast-duration bug is fixed, not worked around.** `Spell.frames` (`lib/Game/Magic/Spells.js`) was measured in emulator frames
  including lag, but `Battle.castMagic()`/`continueMagic()` uses it directly as a battle-tick count -- a units mismatch that made every
  cast round's simulated length wrong by hundreds of ticks. Invisible until a round's exact tick count mattered (Devil Shield's two
  Specials in one round, ASK 59-60) rather than just its parity. All five spells (Explosion, Black Shadow, Thor, Flaming Arrows, Hell)
  now have real, measured battle-tick `frames` values; `CAST_ROUND_TOGGLE` (a hardcoded recorded-parity stopgap for Death Machine) is
  gone, no longer needed once the underlying timing was right.
- **New oracles past Crystal Core, all five spells exact:** Death Machine (sword and spear, both parties -- the hit shape's spark
  between its two attack waves is also confirmed exact, `EnemyMoveEvents.js`), grave_master, Mirage (both `MIRAGE` and the `MIRAGE_2`
  mapping), magic_shield, magus, devil_shield (including a round with two Devil Shields casting Special in the same round, which needed
  its own `ENEMY_MOVE_LATE`/`ROUND_TICK_OFFSET` handling and exposed a real data bug: the extractor's generated event table for Devil
  Shield's Special had concatenated two creatures' cycles into one 732-event table instead of one 366-event cycle).

Each of these came from the same pattern: ask the RE agent for existing data or a short recording before guessing, test every change
against the full suite immediately, and when something breaks a previously-passing test, that's new information, not noise -- it found
real bugs every time (ASK 55's `this.index` lookup, ASK 58's late-free-group scoping, ASK 59's doubled event table, ASK 62's units
mismatch). Full thread: `2026-11-09_vfx_simulator_status.md`, ASK 55 onward.

### Status, 2026-11-13 (superseded by the above; kept for the per-fight detail below)

Oracles the simulator is played against by `Battle` (`test/heap/oracleGenerality.test.js`, `oracleSiren.test.js`, the Crystal Core ratchet): the arena at every prompt and the five spells' stale words at the casts, against recordings of the real game.

| fight                                                        | what is exact                                                                                                                                                        | what is open                                                                                                                             |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Crystal Core (6 recorded members)                            | layout, free memory, the menu (closing menu frames), the Black Shadow / Hell pairs, the casts after every recorded shape; the Special's ring objects' header w2      | ~20k gap words of the Special (the ring objects' packet words, G4 systems' per-word table), cross-round shapes outside the recorded ones |
| two Kobolds (bow), slow and fast party                       | layout, free memory, the menu; all five spells, 45 contexts each, no wrong word, none uncertain                                                                      | -                                                                                                                                        |
| Banshee, slow and fast                                       | layout, HP, free memory (1 unknown word); Black Shadow and Hell never uncertain                                                                                      | the next prompts' menu stream from round 2 (the lone enemy's names), Explosion in 8 of 9 contexts                                        |
| Wyvern, slow and fast                                        | layout, HP, free memory, the menu; Wind and Fire moves                                                                                                               | Explosion after a 307-frame round (the cursor word's phase)                                                                              |
| Clay Doll (Attack hit / miss / Special)                      | layout, free memory                                                                                                                                                  | the Special's 12 objects' words (rules in ASK 36 part 1, not written), Explosion in 3 contexts                                           |
| two Sirens Lv53                                              | layout, free memory (rings, wrapper objects, links), the menu; all five spells                                                                                       | the Special's other unmodelled draws                                                                                                     |
| Death Machine (sword / spear), both parties                  | layout, free memory, the menu, all five spells incl. the hit shape's spark between its two attack waves; the cast-round parity (no recorded-parity table needed now) | -                                                                                                                                        |
| grave_master, Mirage (`MIRAGE` and `MIRAGE_2`), both parties | layout, free memory, all five spells                                                                                                                                 | -                                                                                                                                        |
| magic_shield, magus, devil_shield, both parties              | layout, free memory, all five spells (devil_shield incl. the round where both of its creatures cast Special together)                                                | -                                                                                                                                        |

A search reads `heap.uncertainCasts` (the casts that read a word the model could not give) and rates such paths uncertain; every other cast is exact. Not modelled at all: monsters without an oracle (their moves leave the heap model as it was, flagged as unmodelled in the round), the party's non-Defend actions other than the recorded ones (they taint the five spells instead).

## 1. Why this exists

The battle search (`../Suikoden-Battle-Search`, uses this library) brute-forces action sequences and needs the exact RNG state after every
action. A few spells' RNG call counts depend on **stale words in the game's VFX heap**: Flaming Arrow, Explosion, Thor, Black Shadow and Hell
read words out of structs they allocate before initialising them, and use them in rolls. Which stale words they read depends on everything
that wrote to that heap earlier in the battle: menu draws, enemy moves, party actions, earlier casts. So the number of `rand()` calls a spell
makes (and so every later roll in the search) depends on the VFX heap's contents.

The heap is the arena at `0x80182000`, `0x18000` bytes ("vfxPool"), managed by `heap_alloc` / `heap_free` (next-fit, 8-byte headers).

## 2. The goal

**A simulator of the VFX heap for any battle**: any party, any characters, any enemies, any spell, any party action, any enemy move.

- **Input:** the vfxPool (the arena) as it is at the first prompt of the battle, plus the battle's own data (party, enemies, formation, the
  game's data tables). Nothing else.
- **Output:** the arena's real contents at any point, so that the five spells' stale words are _read from the simulated arena_, never
  predicted. RNG call counts then come out of running the spells' code on those words.
- **No recordings in the finished version.** Recorded images, hit tables, tick/parity tables, footprint/pair/kill taint tables are scaffolding.
  Recordings (BizHawk dumps of the real game) are only inputs while implementing and **test oracles** afterwards.
- **No guesswork, no "known/unknown" flags.** An unknown word is a gap to decode, not an acceptable end state. The user needs exact results.
- **Not tied to Crystal Core, Luc, or the recorded parties.** Crystal Core and the six recorded characters (McDohl, Viktor, Flik, Luc,
  Tengaar, Hellion) are only the first oracle set. If a rule mentions them, it is temporary.

It is a _simulator_ (it executes the game's effect code on the arena), not a _predictor_ (a model that guesses which words it can vouch for).
The user corrected this explicitly: "we need a simulator, not a predictor."

## 3. What we have now, honestly

Layers in `lib/Game/Heap` (26 files, ~39k lines; 32k of them are one recorded data file):

| layer                                                                 | state                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HeapModel.js` allocator (alloc / free / headers / free list / rover) | **real simulation**, exact                                                                                                                                                                                                                                                                                                                                                                                  |
| `HeapEvents.js`, `HeapPrediction.js` `applyEvents`                    | replays an alloc/free list on the allocator                                                                                                                                                                                                                                                                                                                                                                 |
| which blocks each action allocates and frees                          | **recorded lists** per action (`PartyActionEvents.js`, `OtherSpellEvents.js`, `SpellEvents.js`, `EnemyMoveEvents.js`), not derived; timing recorded too                                                                                                                                                                                                                                                     |
| what is _in_ the blocks                                               | a mix: **derived from code** for the Special's particle systems (`ParticleSystems.js`, `SpecialEffect.js`, `SpecialObjects.js`), the menu object (`MenuObject.js`), the menu's packet stream (`MenuStream.js`, not wired), the Flaming Arrow cast, the Explosion's pool, the spell RNG (`../Magic/SpellRNG`); **replayed from recorded images** for the rest (`EnemyMoveImages.js`, `HitKeyTables.js`, ...) |
| words nothing models                                                  | a per-word `known` / `unknown` / `partial` flag in `VfxHeap.state`, plus per-spell **taint tables** (`ActionFootprints.js`, `PAIR_TAINT`, `KILL_TAINT`, `TURN_ORDER_TAINT`) that mark a spell's prediction unusable                                                                                                                                                                                         |

`VfxHeap.js` is the orchestrator the `Battle` engine calls (`enemyMove`, `partyAction`, `castOtherSpell`, `castSpell`, `castFlamingArrow`,
`roundStart` / `roundEnd`, `predictParticles` / `predictSoulEater`). `lib/Game/Magic/Behavior.js` `spellRand` calls it for spell casts.

### What is tied to Crystal Core / one party / one recording (the audit)

Full inventory: `Suikoden-Bizhawk-HUD/notes/2026-11-11_vfx_simulator_generality_audit.md`. Summary:

- Crystal Core: `EnemyMoveImages.js`, `EnemyMoveEvents.js`, `HitKeyTables.js`, `HitEffect.js` (its Attack hit effect, `CRYSTAL_POSITION`),
  the Special files, `ScanPrediction.js`, `KILL_PAD_BYTES` (Luc's Flaming Arrow kill), `enemyKey === 'CRYSTAL_CORE'`, special cases on
  `moveName === 'Special' | 'Attack'`.
- One party: `RECORDED_ORDER`, action tags `m<member>...` in that order, `this.party === 'L-fire'` used as a proxy for "enemy acts after the
  party", `FIRST_DRAW`, the turn-order speed tables.
- One recording shape: all action lists / tick parities / footprints were recorded in the party `L-fire-slow`, rounds 1 and 3.
- All tests use one enemy, six characters, two party shapes and ten turn-order parties built from the same six. **Nothing proves generality.**

### What I got wrong (do not repeat)

1. I built a predictor with escape hatches (flags, taint tables, images) because they pass recordings. They hide gaps instead of closing them.
2. Recorded images cannot say, per word, whether the game writes the whole word or only some bytes and keeps the old top byte (a word whose
   history byte happened to be constant looks fully written). That produced wrong claims once the history changed (a rune cast earlier in the
   round). Derive writes from code; never infer them from a snapshot.
3. I read the agent's `frees_own_alloc` (index of the _event_) as an allocation ordinal. The lists were complete; my "missing frees" patch was
   a bug. The v2 lists (`party_action_event_lists_v2.json`, `signed_r1_9e3779b1`) are correct and are what the generator uses now.
4. Framing: "baseline scenario", "Crystal Core's Attack", "Luc's kill" are the oracle, not the product.
5. I wrongly said every spell's loader buffer holds a per-spell disc file. The 16384-byte loader image is **constant for every spell and
   fight** (`LoaderImage.js`). Some effects (the Special) read their own files.

## 4. How the game works (what the simulator must reproduce)

Facts established so far (v1.0 disc). Sources are in the notes (section 8).

- **Allocator:** next-fit over the arena; each block has an 8-byte header `{next, size in units}` just below the payload; `heap_alloc` /
  `heap_free` / merges write header words (they are the last write to some bytes). `HeapModel.js` reproduces them.
- **Spell cast:** each party spell first allocates a 16384-byte loader buffer, fills it with the constant loader image, frees it, then
  allocates its setup blocks (`PoolRecipes.js` for the five particle spells). Allocations land over whatever was there, so the first words a
  struct reads are the previous owner's.
- **Round shape:** at the confirm the game frees the Fight menu's 44 blocks (`roundStart`); the round's actions and the enemy's move run; at
  the round's end the menu is rebuilt (44 allocations incl. a 12776-byte object, `roundEnd`). Two 6000-byte packet buffers are re-allocated
  at the same addresses and rewritten from offset 0 by the menu draw every frame (`MenuStream.js`).
- **Draw buffer index** (`idx`, 0/1): the game double-buffers packets; its parity at a tick selects which buffer's words an effect writes.
  It follows the tick count, so action timing (ticks added by an action, lag frames) matters.
- **Turn order and timing:** actions run in speed order, one at a time; the enemy's move starts when the faster members are done. Round
  length is a function of the members' speeds (`speedClass`, `fastFillers` in `VfxHeap.js` are the recorded cases only).
- **Writes are byte-level.** Many effects write a word's low 24 bits and keep the old top byte, or write only a halfword. The kept byte is
  whatever the heap held one frame before: a block's payload, an allocator header word, the initial arena. (Poison test by the agent:
  `special_pad_write_width_v10.json`.)
- **Effects are partly data-driven.** The agent's catalogue (`2026-11-09_vfx_effect_catalogue.md`): 12 effect tables, 155 direct build call
  sites in main.exe, 32 indirect sites in 17 overlays, 230 script start sites, 177 decoded effect scripts, 43 spawn50 effect functions; the
  12 rune spells' tick functions are hard-coded handlers. **How much is script and how much is handler is the question the census
  (section 6, step 1) answers.**

## 5. How we work

Three repos:

- `Suikoden-RNG-lib` (this one): the simulator, written in JS. Branch `agentic-simulator-additions`.
- `Suikoden-Bizhawk-HUD`: reverse engineering (Ghidra, v1.0 disc), BizHawk recordings, Lua tools, and the notes. `notes/` and
  `enemy_profiles/vfx_effects/` hold everything the simulator is built from. `scripts/heap/` has the original heap tools.
- `Suikoden-Battle-Search`: the consumer.

**Division of labour.** A separate **RE agent** works in the HUD repo: decodes code, records the real game, writes notes and fixtures. The
**simulator agent** (this side) implements and tests. The **human only decides** and pastes prompts between the two; neither agent talks to
the other directly. Protocol: `Suikoden-Bizhawk-HUD/notes/2026-11-09_vfx_working_protocol.md`. Files:

- `2026-11-09_vfx_findings_index.md` (RE agent owns): reading order, data, gaps.
- `2026-11-09_vfx_simulator_status.md` (simulator side owns): what is ported / derived / tabled, what blocks it. Both sides append answers
  there. **Read its last sections first** to see the current asks and answers.
- `2026-11-09_vfx_corrections.md` (both append): one line per correction of an earlier claim.
- Prompts for the RE agent are written as complete, self-contained text (the human pastes them). Give goals, evidence needed, the files to
  read, the format of the answer ("append to ... status.md"). Never ask the RE agent for permission to record; recordings are allowed.
- Watching for the agent's reply: a polling loop on `stat` of `notes/*vfx_*` (no `inotifywait` here). Only the notes folder: watching the
  recordings folder floods the session with events.

**Rules from the user** (follow exactly):

- **Commit only when asked.** Then end the message with the attribution line from the session's system reminder.
- **Let tests fail and report semantic changes.** Never rewrite a failing test to match; if an expectation changed on purpose, say so.
- Before reporting done: `npx prettier --write lib test scripts`, `npx tsc --noEmit`, `npx eslint lib test`, and the full suite
  (`node --test`, about 60k tests, ~2 min; run `node --test test/heap` for the heap's 780). `test/minigames/war.test.js` has an unrelated
  type error from a merged branch.
- Do not duplicate RNG mechanics already in `lib/Game/Magic/SpellRNG/*.js` or `lib/Game/Heap/SpellEvents.js`.
- Mark Crystal-Core-specific rules as temporary; prefer deriving to adding tables; treat an unknown word as a gap to decode.
- Report plainly: what was verified and how, what was not.

## 6. The plan

**Principle:** one engine of primitives, per-effect handlers on top, game data loaded from the disc. No per-battle recordings, no flags.
Recordings are used to _verify_ each piece exactly (every word equal), not to supply values.

1. **Census (the RE agent; prompt given, answer pending in `2026-11-11_vfx_effect_census.md`).** Every `heap_alloc` caller in battle by
   subsystem; per effect: script-driven or hard-coded handler; the shared build / update / draw primitives and how many effects use each;
   the enemy side (how many distinct handlers across all enemies); the data each effect reads and how to extract it from the disc; which
   parts of the first-prompt arena depend on the battle. The answer sizes the job and orders the ports by reuse.
2. **Whole-arena diff harness (simulator side).** After each round (and at each effect's free frame) compare the _entire_ simulated arena with
   a recorded one, attribute every differing word to the effect that last wrote it. "Done" for an effect means zero differing words. This
   replaces the known / unknown flags with a number that has to reach zero.
3. **Engine and data extraction.** The primitives (sprite-object family, rings, prim sets, strips, fx blocks, particle systems, camera + GTE
   projection, OT link writes), the tick scheduler inside `Battle`'s clock (real draw-buffer index, OT state, camera), the generated data
   tables (from the disc, via the HUD repo's extraction, not from recordings).
4. **Port handlers by reuse, not by what is recorded.** The agent's byte-exact models are the templates: Healing Wind (2524 of 2524 words),
   Clay Guardian, Earthquake (`spell_*_model.py`), the Special, the five spells, the menu. Each port is accepted only when the arena at its
   free frame equals the recording on every seed and target.
5. **Generality oracle.** Record two or three other battles (another enemy, another character set, other spells and formations) so nothing
   stays keyed to Crystal Core by accident. Test the simulator against them _before_ retiring the old code.
6. **Retire the scaffolding** (images, tables, taint, `KILL_PAD_BYTES`, `party === 'L-fire'`) as each part reaches an exact arena match.

## 7. Where things stand (2026-11-11)

Done and committed (latest first): `5b5daa6` rune-spell allocations / frees replayed (generator + menu-rebuild fix + Flaming Arrow
propagation), `7893e83` Flaming Arrow after Flaming Arrow and the camera-class kill byte `0x80190edf` (= 11 + 5 x the round's first
`rand() % 3`), `7395cf9` the fast party's first Special at bulk index 1 (185 swapped G4 word pairs), `161e851` Explosion after Explosion
(trail words survive the menu redraw for the first 12 structs, the menu stream rewrites the rest), `1832123` the turn-order parties
(Luc's kill pad bytes by draw index), `87b9a79` `MenuStream.js`.

**Uncommitted** (suite passes, 60514 tests): `scripts/generateOtherSpellEvents.js` now reads the agent's v2 lists (Dancing Flames included),
`OtherSpellEvents.js` regenerated, and `castFlamingArrow` leaves _every_ trail word unknown when any of the six cells it reads is unknown (the
rolls depend on all six).

Exact today, for the recorded scenarios only: the five spells after the all-Defend rounds, Attack and item rounds of the recorded party,
Luc's kill (slow, fast and the ten turn-order parties), pairs of the five spells. Everything else is flagged by taint tables.

**An attempt that failed (so nobody repeats it):** dropping the flat taint after a rune cast and trusting per-word flags made 8, then 28,
tests fail. Cause: the second Special after Luc's kill is not derived from its code (the kill cast's blocks lie under it), so it takes a
recorded image, and the image cannot tell written words from kept ones. The agent has since delivered the exact write map of the Special
(`special_pad_write_width_v10.json`: the 864-byte G4 buffers keep the top byte of words +0xc, +0x14, +0x1c of every record), but applying
it to the image path regressed the baseline because the model cannot tell a trusted dump word from one a fresh allocation marked unknown.
The right fix is the plan above (derive the Special from code), not another patch to the image path.

Open asks / known gaps:

- Census (step 1): done (see the HUD notes `2026-11-11_vfx_effect_census.md`); an effect with no port must be a hard "unsupported" error, never a per-word guess. The whole-arena diff harness (`scripts/heapArenaDiff.js`, `ArenaDiff.js`, ratchet `test/heap/heapArenaDiff.test.js`) is in place.
- Rune spells: 3 of 12 families have byte-exact word models (Healing Wind, Clay Guardian, Earthquake); the other 9 need decoding and ports.
  The agent's pre-cast arenas for all rune tags (2550 files, `spell_casts_others_castpre/`) are the oracle.
- Not decoded: physical Unites, deaths, formation moves, most enemy moves other than Crystal Core's, other parties / enemies / formations.
- `MenuStream` is not wired into the heap: the stream end and words assume the first prompt's text, so an HP change that alters the digit
  count (or a name with other glyphs) gives wrong words without a flag. This is a silent-error risk.
- Hellion in the fast parties (round 3 casts) does not match the plain-cast constants (agent's guess: draw buffer / OT state after the
  Special).
- Flaming Arrow after a Flaming Arrow, Explosion pair, turn-order parties are exact only for the recorded orders.

## 7b. Hidden inputs (2026-11-12, agent's perturbation test, `hidden_inputs_v10.json`)

Besides the first-prompt arena (0x80182000, 0x18000 bytes) and the battle's own data (party, enemies, background grid), the simulator
takes exactly two scalars:

- the draw index at 0x8018023c at the first prompt (history dependent); within a round it is `idx0 xor (frame mod 2)`;
- the RNG state at 0x80009010 (an input in all 15 round kinds tested).

Everything else outside the arena is a constant (599 of 603 words in Crystal Core are identical in 3 builds; the other 4 are the tick and
the parity family). The vblank counter matters only relatively. The menu dwell is not in RAM: it follows from the actions (CC: Defend 259,
Attack 357, rune 567 frames).

Constants the simulator must carry, never derive from a recording: 0x8017c48c = 4 (display setup; another value moves the Soul Eater spells'
rand counts by +1148 / +1896), and the heap-node words after the arena (0x801b8c60, 0x801b8c68, 0x801b9478: object lists every spell walks,
+-500 rand when changed). Not covered: the per-kind scans for the rune, Explosion, Flaming Arrow, Thor, Black Shadow, Hell and Luc-kill rounds.

## 7c. Derived since the diff harness (2026-11-12)

- The Special's sobj x / y words come from the battle's own RNG: `specialRolls(rng)` in `SpecialObjects.js` (rand calls 23 + a after the round
  start, xi = rand % 198 - 99, r = SquareRoot0(10000 - xi^2), yr = rand % (2r) - r; 200 of 200 recorded pairs). A later party action in the
  round (`rollsInterleaved`) makes them unknown. The Special's other roll words (header / packet projected xy, OT links) are gaps, no longer
  claimed from the recorded Luc run; the camera model (`special_camera.md`, verified for the G4 systems only) is the way to derive them.
- The menu rebuild's gradient initialiser (FUN_800efad0) is derived (`gradientWord` in `VfxHeap.js`): RGB, the 0x30 code byte, and the kept top
  byte of the cast's trail words.
- The kill round at draw index 1 swaps the Fight menu's two packet buffers (`swapPacketBuffers`): the buffers hold neighbouring frames; links into
  the own buffer follow, other links stay. The cursor rectangle (4 LINE_F2 over window 2, row 3 for Free Will) is written into the buffer of the
  index at the rebuild: an assumption about the chosen command.
- The Flaming Arrow particle model (words 0..8 of the 20 structs) is exact when it starts from the real stale words (179 of 180 are what the
  simulator already has; the agent's `fa_particle_stale_words_v10.json` is the oracle). Not derived yet: the particle structs' LINE_F2 / DR_MODE
  packets (about 84 words), the 30 spark-child sprite groups (about 1000 payload words; the agent gave a recorded table, not a formula, for
  the xy words of groups 14..29 and the one-off top halfwords of w7 / w9), the Special's projected words.
- Whole-arena diff after this: wrong partial words in the menu 1315 -> 29, free 90 (the sprite packets), wrong claims 0.

## 7d. The effect-script engine (2026-11-12)

`lib/Game/Heap/Engine/EffectEngine.js` is a JS port of the battle's effect-script engine (start, interpreter, sprite builder, the decoded ops, the effect
actors' flag countdown and buffer copy) from the RE agent's verified reference (`effect_script_engine_v10.py`). It equals the reference on the party
Attack hit of all 78 characters at two parities, events and every changed word (`test/heap/effectEngine.test.js`, fixture from
`scripts/generateEffectEngineParity.py`). It runs on the simulator's heap state with byte-level knowledge (`EngineMemory`): an unwritten byte keeps its
knowledge, the placement / draw words are written unknown, a read of an unknown byte throws (`UnknownInput`), never a guess.

Not wired into the party Attack yet: the hit script's start frame is the missing input (the simulator's tick at the Attack's rolls and the real frame differ
by 73 / 47 / 71 / 76 / 71 for McDohl / Viktor / Flik / Luc / Hellion; ASK 9 asks the agent for the slot-1 walk and lunge of every attacker and the constant).
Then: drop `forgetMoveBlocks` and the Attack footprints' taint for an engine-run Attack, and check with the arena diff (vf scenarios). Enemy attacks need the
enemies' overlay data (only Crystal Core's is extracted).

**The game data is generated into the repo on purpose, for now** (`lib/Game/Heap/Engine/EffectData.js` by `scripts/generateEffectData.js`, about 200 KB of
character files up to their resource tables, main.exe / battle.bin script tables, Crystal Core's overlay). The user decided to keep it in this repo until the
heap work is done and to move it somewhere more appropriate then.

### 7d.1 What blocks running every party Attack on the engine: ordering (ASK 11 answer, 2026-11-12)

The engine runs a party Attack only when it ends the fight (no enemy move in the round). In other rounds the hit child's allocation (frame R + 48..77, R = the
simulator's tick at the Attack's roll + 2) lies amid the allocations of Crystal Core's move, but the model applies a whole enemy move at its start. The agent's
frame tables for Crystal Core's moves (`ask11_cc_move_frames_v10.json`, HUD repo), in ticks from A (the move's first allocation):

- Attack: A = H + 8 (H = the hit roll frame = the simulator's dispatch tick + 2, so A = tick + 10): +0 the 12 launch groups (36 allocs), +34 its hit child (52/80/80),
  +55 child freed, +98 the 12 groups freed. No lag frames in Attack rounds.
- Special (first and repeated are identical, 974 events): A = last turn-order poll + 3 = the simulator's tick + 3: +0 the 8-byte container, +2 the 148 B struct and the
  16384 B loader, +13 loader freed, +14 the whole bulk (466 allocs), +100 / +136 / +172 six 8-byte hit objects each (freed +132 / +168 / +204), +254 the bulk freed,
  +257 the container freed. In frames: 0..3 lag frames before the bulk, about 93..98 more from about A + 98 (not computable).
- A party hit child (alloc R + D, D = 74 / 48 / 72 / 77 / 73 for McDohl / Viktor / Flik / Luc / Hellion, freed 19-21 frames later) therefore falls after the Special's bulk
  (+14) and before its 8-byte hit objects (+100 plus lag) for Viktor and Flik, and near that boundary for the others; in an Attack round Viktor's child falls between the
  launch groups and Crystal Core's child.

What the fix needs (not done): the enemy move's events with their ticks (expand the agent's table onto `EnemyMoveEvents.js`, which has the same 78 / 974 events in
order), a scheduler that applies party and enemy events in frame order (engine attacks as steppable runs: `Engine.tick()` already is; commit the engine's words after
each step), the enemy move applied lazily (at the round's end or when a cast needs the state) so a party action that comes after it in call order can still interleave,
and the recorded images (`EnemyMoveImages.js`) applied after the merged events. Until then Attacks that do not end the fight keep the recorded footprint and its taint.

### 7d.1b What the scheduler is now (2026-11-16)

Two ordering mechanisms exist. (1) The timed `pendingMoves` (`VfxHeap.queueTimed`): an effect's events with their ticks, applied together in frame order when a cast or the round's end needs the state
(`flushEnemyMoves`). Every monster whose moves are events with ticks uses it, and since ASK 98 so does a party hit on every monster but Crystal Core (`partyHit` / `partyMiss` / `partyCountered`,
`enemyDeath`: the spark at damage + 2 freed 19 ticks later, Cleo's weapon at the start + 25, a dodge builds nothing). (2) The `EventSchedule` with `_mergeAttacks` / `_interleavedEngineAttack`, for Crystal
Core, whose moves are anchored to the engine (`ENEMY_MOVE_ANCHORS`) and whose party Attacks run on the effect engine between its groups. `timedTarget(enemyKey)` is the line between them.

### 7d.1c Where the code lives now (2026-11-17)

`VfxHeap.js` is the orchestrator and the state; its helpers are `PartyEffects.js` (a party member's blows on monsters: spark, Cleo's weapon, dodge, counter, death; the spark words of the formation's monsters) and `MenuModel.js`
(the Fight menu: names, the rebuilt blocks, the closing stream, the drawn text). Both are classes built once per heap (`heap.partyEffects`, `heap.menuModel`) that read and write the heap they belong to; VfxHeap keeps the public
calls (`partyHit`, `drawMenu`, ...) as thin delegates. `BattleHeap.js` lists what the battle engine calls (the type `Battle` and the spells use for `heap`). `Fixed.js` holds the shared fixed-point helpers (`s16`, `cdiv`, `sra`,
`xyWord`, `rsin`, `rcos`). Timings of a party blow are in `EnemyMoveEvents.js` (`PARTY_EFFECT_TIMING`, `NECLORD_HIT_SPARK_TICKS`, `ENEMY_DEATH_BLOCK`).

### 7d.1d What a party action flags (2026-11-17)

A party action in a round with no particle cast used to flag every spell it might change (`VfxHeap.tainted`), except the 104 recorded actions of Crystal Core's rounds, whose footprint table says which. An action whose
recorded events were applied (a spell by name: SpellEventsByName.js; an item: ItemEvents.js) now flags nothing outside Crystal Core's rounds: its blocks are over the words it overwrites in the model's state, and the
round's other events are placed in time. Inside Crystal Core's rounds the table still decides: with the events alone the five spells' words came out wrong for the Flaming Arrow, Water and Resurrection casts of
heap_actions (8 of 8 recorded jobs), because that fight's moves are applied whole at their start, not in time (the anchored path), so a cast's blocks land in the wrong order against them. An action without events (the
Dragon seal incense, the Antitoxin) and a Unite that leaves blocks allocated (below) still flags every spell. `VfxHeap.eventedActions` counts the actions covered.

Checked against ASK 110 (Kobold bow x2, party L-fire-slow, one action in round r then the five casts in r + 1, 3 seeds; scripts/ask110Check.mjs): on two Kobolds all 17 spell / item actions leave the casts' live words and
RNG counts the control's, and the model (with the events, no flag) has no known word wrong. Both recorded Unites (Talisman, Wild Arrow) change three to five of the five casts on both monsters; see "Unites" below for what that needed.
The Banshee half of ASK 110 was re-recorded (the first files were measured after a reload that flipped the draw parity). With the simulator's own Banshee timing (no recorded hit frame: the hit comes at the pick roll + 233,
the pick being the end of the last party action before it; ASK 111; the default was one tick late, now 233) and four spell durations calibrated to the recording (Spells.js: Healing Wind, Copper Flesh, Drops of Kindness,
Fog of Deception), the model has no known word wrong in 31 of 36 (action, round) pairs on a Banshee (35 with the menu frame below), the unflagged actions among them. The five others:

- Fog of Deception and Scream (both whole-party spells, no target to pick): wrong by the parity of the draw index; one more or fewer menu frame in the action round (`heap.menuDelay` 1) makes both right, so it is the
  recording script's menu input (the target step is skipped), not the battle.
- Healing Wind on Luc in round 2, seed 9e3779b1: Luc holds a Silence icon from round 1 that the cure frees and the Banshee's roll builds again. The heap now keeps each status icon's three blocks
  (`VfxHeap.statusIcons`, with the party member) and frees them when PartyActions tells it of a cure (`statusCured`), as ASK 112 recorded for Healing Wind: the clear is 2 frames before the spell's roll, the free 1 frame
  before it (40, 40, 52; the next Silence icon reused the same three addresses). Drops of Kindness is recorded too (ASK 112: the clear at the end of its machine, 306 ticks after its roll, the free the tick after: the same order; the effect's tick plus one in the battle, which cannot clear on the tick the turn ends). Any other cure (the whole-party spells, Antitoxin, Needle) or two icons at once
  still flags every spell: the frame or order is inferred or not recorded.
  scripts/ask110Check.mjs (UNTIMED=1) reproduces the table.

**Unites (ASK 120 / 121).** The ASK 110 Unites were recorded in two parties that the L-fire-slow oracles cannot start (`U-00-slow`: McDohl, Pahn, Gremio, the Fight menu's slots Pahn, McDohl, Gremio; `UL-03-slow`: McDohl, Luc, Kirkis, Stallion, Sylvina), so the first Fight prompts were recorded (ASK 120; test/fixtures/heap/oracle_unite_kobold2, test/helpers/uniteOracle.js, scripts/ask120Check.mjs); ASK 121 recorded fifteen more Unites in parties `UX-NN-slow` (McDohl, Luc and the Unite's participants; no participant casts; test/helpers/uniteScene.js, scripts/ask121Check.mjs). On two Kobolds (bow), with no recorded hit frame:

- The Defend controls of the two ASK 120 parties replay (round length exact in 6 of 6, the next prompt's layout exact, no free-memory word wrong, the five casts after them no known word wrong with the recording's RNG counts in 30 of 30: the model holds for a 3 and a 5 member party). The earlier "a Unite changes 3 to 5 of the 5 casts" was the Unite's own effect against the party's control, which its events account for.
- Talisman, the Elf Unite (the recording's "Wild Arrow": Kirkis + Stallion + Sylvina, who Unbalances nobody) and Pirate, Blacksmith (no Mose), Pretty Boy, Kobold, Ninja and Master Pupil apply their recorded events as one block and leave the next prompt's layout exact (layoutDiffers 0, no wrong free word, 4 unknown free words, about 1,700 more unknown menu words: the Unite's sparks); the five casts have no known word wrong and the recording's RNG counts. Explosion's words are all unknown after most of them (the Unite's blocks lie over them; the model's best guess, the control's words, is right in 25 to 30 of 30 and gives the recording's RNG count in 41 of 42 casts: ASK 126 / 7d.1e). A Unite that frees every block it allocates counts as an evented action, one per participant (`partyUnite({ participants })`), and flags nothing.
- The Unites that leave Unbalanced icons (Fisherman, the three Wild Arrows, Pretty Girl, Flash) were not the same list: the icon is built when the status lands, not at the handler's start (a no-roll Unite: the tick before the participant's busy clears, S + 141 for Fisherman, S + 283 / 284 for Flash; a roll: the roll's tick, Kasumi's in Pretty Girl), so `partyUnite` keeps the list whole and cuts it where each icon is built (`uniteIcon`, `finalizeUnite`); the icons are kept in `statusIcons` and freed by the round-end pass of the next round (the status bit leaves ~20 frames before the round completes, +1 frame the icon's blocks, in the same frame as the Fight menu's rebuild and after its 44 allocations, per member 40, 40, 52: `roundEnd`'s `unbalancedEnded`, `Party.decayStatuses`). The prompt after the Unite round and the one after the Defend round that frees the icons both have the recording's layout, and the casts in both rounds have no known word wrong (6 Unites, 2 seeds). The monsters' death block follows a Unite's kill too (a 4-byte block when the target's reaction ends, S + 103 / 276 / 245, freed 92 ticks later: `enemyDeath({ at })`, the list of ASK 107 had none because its enemies did not die).
- The Beauty Unites and the Dragon Knight, which ASK 107 recorded with two lists each, are not flagged either: the Beauty lists follow the party's speed (`UNITE_EVENT_LISTS`: the slow party's has 402 events, the mixed party's 402 and the fast party's 408 (the same 201 allocations, and 3 more in the fast party's), each freeing everything it allocates (ASK 107's 326 for the fast and mixed parties were cut short, 164 allocations; the Kobold x2 trace of ASK 121 is the slow list exactly), so a Beauty Unite in a slow, mixed or fast party leaves the layout exact at the next prompt and at the one after the Defend round, the draw index right and the casts with no known word wrong (Cleo and Sonya; Explosion 3 words unknown); the Dragon Knight's lists differ by the damage tick (Milia's impact fires it on S + 90, Futch's on S + 96: the spark is built before or after the effect's frees), so the list follows the initiator (`partyUnite({ initiator })`; not checked against a recording).
- ASK 122 covered the rest: Bumpy, Dragon Knight (Futch and Milia first), Fatal, Trickster, Warrior, Couple, Bandit, Carpenter, the four other Blacksmith variants, Kobold +1, Martial Arts and Lepant Family, and ASK 121's Beat'em Up with Pahn's icon: all 32 character Unites now have a recorded round on two Kobolds, and all but the fast / mixed party's Beauty lists leave the layout exact (40 scenes, test/heap/uniteScenes.test.js: layout of the next prompt, round 1's length, the casts with no known word wrong). No Unbalanced icon outside the nine of ASK 121 appeared. The Dragon Knight's initiator is the first of its members in battle-slot order, as chosen (Futch first: the damage rolls come on S + 96, Milia first: S + 90).
- Round lengths (ASK 121 / 122 / 123): the target's reaction window (its busy 9) is the Unite's own, the same for a boss and a Kobold, killed or not: wherever the boss recording is complete the Kobold's window is the schedule's (Fisherman [82, 103], the Wild Arrows [86, 126] on Kobolds that did not die, Master Pupil, the Beauty Unites). A kill adds only the dying script after it (busy 1, 93 frames; the death block's allocation starts it, its free ends it), and the round completes 23 ticks after the last busy clears. The schedules' apparent differences on a Kobold were two gaps in the ASK 107 data the lib's UniteSchedules came from, both in the agent's parser, not the recorder (ASK 123 re-parsed the raw logs: ask123/json, which scripts/generateUniteSchedules.js now reads for the reaction windows and the first heap event): the busy list was cut at 20 entries, so the last reaction window of the four-hit Blacksmiths (209-230), the Kobold +1 (136-167), the Beat'em Up (61-438, the whole beating) and the Martial Arts (106-470) was lost (the Kobold traces had the same ends: 230 / 228, 167, 438); and the heap list was cut at S - 2, so the 16384-byte loader the Beauty Unites, the Warrior and the Couple start with, 12 frames before their S (46, where the others' is 34), and the Blacksmiths' 60-byte context, 1 before (35), were not in it: their choreography starts `delay` ticks (12 / 1) after the first heap event, in every party. The Dragon Knight, which fires on its initiator's impact, shifts its reaction with the initiator (Futch 6 later than Milia). Master Pupil's handler ends the tick before the next actor's turn roll, 41 ticks after its last cue is done (the boss recording S + 208, three enemies 327, six 446; two Kobolds 213), and its participants are busy until their own cue is done + 46. With these all 31 recorded round lengths are exact.
- The Fight menu's object overlaps the Unite's freed blocks in two scenes (the Martial Arts' party has Pahn first, the Dragon Knight's Milia first), where the model claimed 745 / 48 words the Unite's sprite data overwrote until the two Unites had lists with frames (ASK 136, 137: the effect sets lie where the game has them and the words under them are unknown); the casts were not affected.
- The Fight menu's closing state word (block 41, +0x18) is the party's size, 6 in the L party and 4 / 5 in the Unite parties (`VfxHeap.partySize`, from `roundEnd`'s `order`): it was a constant 6, wrong in 4 of the icon scenes.
- The Banshee with these parties (U-00, UL-03): with the draw index's convention (7d.1e) its Defend control and the Talisman / Elf Unite rounds leave the layout exact, no wrong free word and no known word wrong in the casts after (the Banshee's HP raised: the Unites killed it); the earlier failure was the index's parity.

**Lag frames (ASK 114 / 115).** A recorded round's length counts emulator frames, and some of them are lag frames the draw index does not toggle on: in all 60 runs, round complete minus lag = the number of toggles, so the next prompt's index is the round prompt's index XOR ((complete + 2 - lag) mod 2). The battle's ticks are the toggling frames, so a spell's length belongs in ticks and the scene's lag is on top of it.

- Copper Flesh is 462 ticks over the control on every monster and seed; its 512-598 frames by monster are 50-139 lag frames inside the effect (Banshee 50, Clay Doll 58, Wyvern 74-76, Kobold x2 80, six monsters 117, three Rock Busters 136-139: what sets the count is not derived). Now 461.
- Fog on the Banshee: 809 frames with 95 lag (2 in the loader window, 93 in the effect), 331 ticks. The old 426 had the round's parity wrong on the Banshee (28 wrong words in the cast after it); 331 gives none there and on two Kobolds.
- Earthquake: McDohl and Luc (after the Banshee's Special) have 2 lag frames in the cast's loader window, Hellion 1, Tengaar and Viktor none: the casters' 716 / 718 are 334 ticks for all of them. The Crystal Core fixture's cast intro also has 2 lag frames (the notes of ASK 62: Flaming Arrows' `at` 78 ticks = 80 frames there), which is where the old 272 and tail-63 round came from: now `frames: 270, burst.at: 13` (gap 257, tail 63 unchanged), exact on the Banshee for every caster and on the Clay Doll (Tengaar 319, Luc 337 over the control); the fixture's 80 kill_quake rounds still pass.
- New recordings carry it (ASK 116): a move's header reads `Special(809f 714t lag 95 lagat 335,337,506-690/2 idx 1 ...)`: f frames to round complete, t = f minus lag, lagat the round-relative lag frames (`first-last/stride`), idx the draw index at round complete; the sidecars gain `drawIdx`. Read the tokens with `\((\d+)f (\d+)t lag (\d+) lagat (\S+) idx (\d+)`; older files have none (calibrate spells from `t`).
- ASK 117 (new recorders, seed 9e3779b1; ticks over each scene's control, Banshee / Kobold x2 / Clay Doll / Wyvern): Drops 320 / 351 / 320 / 320, Fog 332 / 363 / 332 / 332, Scream 378 / 409 / 378 / 378, Yell 382 / 413 / 382 / 382, Dancing 507 / 541 / 510 / 507, Firestorm 447 / 481 / 450 / 447, Healing Wind 302 and Copper Flesh 462 everywhere, Earthquake (Tengaar) 334 / 335 / 319 / 377, (Luc) 334 / 368 / 337 / 334. A spell is the same number of ticks on every scene (the Kobold x2 and Clay Doll differences are the monsters' moves around a slow caster, which the battle derives); the slow casters' 2 lag frames sit at F335 / F337 on the Banshee and F184 / F186 on Kobold x2 and not at all on the Clay Doll and Wyvern, so what puts them there is not derived. Drops 319, Scream 377, Yell 381, Dancing 506, Firestorm 383 now (each was 2 frames, the lag, over); the Crystal Core cast intro's 2 lag frames between the loader and the context are confirmed (Viktor loader F40, lag F50 / F52, context F54; none from the burst to the round end). The Wyvern's Earthquake by Tengaar (377) needed the Wyvern's own roll: see the next bullet.
- The Wyvern (ASK 118): its one move is the breath, and its script rolls once, 71 ticks after its AI tick (the 21st-25th rand() of an undisturbed round): (r * 100) // 32767 < 51 is the long breath (six hit rolls 180 ticks after the AI tick, turn end 22 after the hit, round complete 305 frames), else the short one (115 ticks, 262 frames; "Attack" and "Special" in the recordings' headers are these two lengths). A party action changes the move only when a cast that acts before the roll consumes rand() calls (Tengaar's Earthquake: p 22 / 47 / 1, all long); the slow casters act after the Wyvern and see the control roll. The battle now derives it (`HeldTiming.script.hit`, EnemyActions.startScripted): the 18 oracle rounds' lengths in ticks are the recorded ones (the three rounds that are 1 / 1 / 3 frames longer have that many lag frames in the move's loader window: ASK 119, the long breath is 113 ticks after its roll in every round), and the words after one to three Defend rounds are right with no recorded hit (test/heap/wyvernDerived.test.js). Luc's Earthquake on 3c6ef362 / daa66d13 (335 over the move, not 334) is one lag frame in the cast's loader window too.
- Seed-dependent "jitter" is lag (ASK 119): 0-3 lag frames in a cast's or a move's loader window, 3-12 frames after its 16384-byte loader alloc (shapes [+3, +5, +12], [+6], [+5, +7] repeat); McDohl's Drops on the Banshee 3c6ef362 round 2 is 13 ticks from busy to roll like 9e3779b1 with 3 lag frames instead of 2, the rest is the Banshee's own +1 pick, which the battle already has. Why the count varies is not found (not HP, status, the previous move, the round, the draw index or an absolute-frame residue); the battle needs nothing, the ticks are the same.

### 7d.1e The draw index's convention, the Banshee in other parties, items (2026-11-18)

- **The heap's `index` is the draw buffer's at the first confirm, the recorded prompt's `drawIdx` + 1 (mod 2)** (the confirm comes an odd number of frames after the prompt: the L-fire Banshee's prompt is 1 and its oracle index 0, the Kobold x2's 1 and 0). The Unite harnesses (test/helpers/uniteOracle.js, uniteScene.js, scripts/ask12*Check.mjs) used the prompt's index as it was, which the Kobold fights do not notice. The Banshee does: its ring packets of the two draw buffers hold two consecutive ticks, so the wrong parity swaps them and puts 1024 words 3-6 pixels off. With the convention the Banshee's ring words and the casts after it are exact in the N party (ASK 52's banshee_n, 1096 wrong with the wrong parity: now an oracle, test/fixtures/heap/oracle_banshee_n_slow), the U-00 and UL-03 Unite parties (a Defend round, Talisman, the Elf Unite; 3 seeds: layout exact, no wrong free word, 60 casts with no known word wrong, test/heap/uniteCasts.test.js 'a Banshee'). So **the ring model does not depend on the party**: the earlier "the Banshee fails with another party / formation" (ASK 52, and this file's Unite notes) was this offset.
- **Items**: a Needle or Antitoxin on a member without the status plays nothing (ASK 110: the casts after are the control's) and now counts as an evented action with no events (`partyActionNothing`); the Mega medicine's recorded footprint (the Crystal Core fixture's) is used only in Crystal Core's fight (`PartyAction.crystalCore`), elsewhere its events are placed in time like the Medicine's. On two Kobolds and the Banshee, both rounds, all of Medicine / Mega medicine / Needle on McDohl and on Luc leave no known word wrong and flag nothing outside Explosion's. Not recorded still: the Antitoxin's and the Dragon seal incense's own events, a Needle that cures.
- **Beauty's first re-randomisation frame**: the 159 + roll jitter of ASK 108 (a +-3 frame spread of the first re-randomisations' rand() calls) has no observable consequence: nothing else rolls or allocates while a Unite runs, the calls' count is the rule (90 minus the particles that skip), and the 22 Beauty scenes' casts, RNG counts and layouts are exact with the calls at their fixed frames.
- **The Larvae** (battle/enemies, not the heap): the attack script starts on the first boundary of its sprite's 28-frame idle cycle, the clock being the battle's frames plus a fixed gap per round (`Battle.idleResolve`; origin 20, gap 57, mod 28 = 1): all 320 recorded attacks of the Larvae alone and x3 follow it with no recorded input (test/enemies/recorded/larvaeIdleCycle.test.js); where the Hell Unicorn's Special rounds come between (groups 8 / 9) the clock does not advance by the same gap (the sprite idle clock runs on ticks, a Special round's lag frames are not counted: not modelled), so those fixtures keep their recorded resolves.
- **The words of a Unite's freed blocks, and the loader's lag: not decodable (ASK 126, static).** The stale words are the GPU packets (POLY_FT4: x / y, UV + CLUT, ordering-table links) the draw code rewrites every frame into the sprite resources' 40-byte arrays: they follow the sprite's screen position, its animation frame, its table slot and which of the two arrays was drawn last, a model of which is not decoded; a rule needs a per-frame dump of one Unite sprite's POLY arrays (a recording). What the data gives: after Talisman the Explosion's 30 words are the control's in all six checks (r2 / r3, three seeds), but not after every Unite: on 29 Unites (42 casts, Kobold x2, `scripts/ask121Check.mjs` `CASTS=1`, which now prints `guessWrong`) the control's words are wrong in 19 casts by one to five words (Beat'em Up 4-5, Blacksmith / Flash / Lepant family 2, the rest 1) and the RNG count still comes out right in 41 of 42 (the exception, Wild Arrow with Stallion seed 3c6ef362, has one wrong word and 1260 calls against 1264). The words stay flagged unknown after a Unite, so an Explosion there is uncertain, a guess that is right about 98% of the time. The lag of a loader window (0-3 frames, 3-12 after the 16384-byte alloc 0x800c3558, made by `FUN_800c3530`, which neither waits nor polls) is only present where that buffer exists (the nine short Wyvern rounds have none); it looks like a disc-streaming or drive-timing cost whose inputs (head position, elapsed time) the lib has no way to know: take lag from a recording, nowhere else (ticks do not change with it).
- The Fight menu object's overlap gaps of two Unite scenes (the Martial Arts, the Dragon Knight with Milia first: 745 / 48 wrong words in the gradient primitives) were not covered by the Unite's own allocations as the untimed list had them; explained in ASK 135 / 136 / 137: the effect sets (packet blocks rewritten every frame) lie at other addresses when the list is applied as one block, and both lists have frames now.

### 7d.1f Cures, deaths and revives of members with a status icon (ASK 124, 2026-11-18)

Recorded on the Banshee (seed index 4, round 1: its Special silences Tengaar and Hellion), the Oannes (Flik poisoned) and the Holly Fairy (McDohl, later Viktor, Balloon); nothing was forced. Round 1 all Defend, the action in round 2
(round 3 for the deaths), the five casts after it; `test/heap/cureIcons.test.js`, `test/helpers/cureOracle.js`, `scripts/ask124Check.mjs`, fixtures `test/fixtures/heap/oracle_ask124/`. Replayed from the round-1 prompt with the
recorded seed and no recorded timing, all 18 scenarios leave the next prompt in the recorded layout (`layoutDiffers` 0), the round the recorded number of ticks over the control's and no known word wrong in any of the five casts.

- **The cure frees the icon one tick after the clear, whoever cures** (Water of Kindness, Rain of Kindness, Shining Wind, Mother Ocean, Scream, Thor, Water Dragon, Antitoxin, Needle, and a death): both silenced members clear on one tick and their icons' blocks
  are freed the next, in slot order, 40, 40, 52 each. Water Dragon's "+3 frames" (ASK 124's open question) is a half-rate stretch of its machine (every other frame from 115 to 687 is a lag frame): +3 frames is +1 tick.
- **The party-wide heals clear the status 3 ticks after the heal's resolve** (`Spell.cureAfter`). Two were calibrated before and give the 3 independently: Scream (resolve 700 from ASK 117's frames 377, cleared at 703, the round 757 ticks) and Thor (resolve 717 from ASK 61 / 62's
  frames 397, cleared at 720). Water of Kindness, Rain of Kindness, Mother Ocean, Shining Wind and Water Dragon had `frames` and `tail` in emulator frames (137 lag frames in Mother Ocean's cast, 147 in Shining Wind's, 255 + 32 in Water Dragon's); they are now ticks, set with the 3: Water of Kindness 259 +
  tail 60, Rain of Kindness 409, Mother Ocean 379 + 64 (509 + 65 before), Shining Wind 396 + 1 (554), Water Dragon 332 + 65 (592 + 101). The recording's cleanup frees of Water of Kindness and Mother Ocean (61 and 65 ticks after the clear) are then resolve + 1 + tail + 3, as the
  tails say. A round length one tick off flips the draw index's parity and put 4 to 29 known words wrong in every cast of the next round, so the tails are exact to the tick.
- **Mother Ocean cures** (the decompile reading "no cure" was wrong: it clears the Silence like the others; that fix is a commit of the battle-simulator branch, `b3d9583`, and comes here by merging it). Water Dragon and Thor's party half is implemented here: revive the downed, heal to full, cure (`Behavior.applySpell`).
- **A member with an icon who dies** (the Banshee's hit kills Tengaar at HP 1): the status clears on the death tick and the icon's blocks are freed one tick later, nothing else is allocated or freed, so such a death flags nothing (a death without an icon is the same, see 7d.1g). A revive (Yell on the dead ally, Mother Ocean, Thor, Water Dragon) builds no icon again. Yell on a dead ally, Scream with a dead member and Mother Ocean are exact.
- **An icon a move built this round and a cure frees the same round** (the Holly Fairy's Balloon on Viktor at tick 107, the Needle's clear at 219): the free joins the pending move that builds the icon (`_freeIconInMove`) instead of flagging every spell.
- **Antitoxin** on a poisoned member: a 368-byte block and one sparkle (52, 40, 40) at the item's resolve, freed 32 ticks later in the frame the poison's icon is freed (clear 31 after the resolve, the lib's constant; the Needle's 12 was right too); on a member without poison it plays
  nothing (as the Needle). `ItemEvents.js`.
- A magic Unite (Water Dragon, Scorched Earth...) is the action of both its casters (`castOtherSpell(name, 2)`): it flagged the round before.
- Open: two icons on one member (no fight gives them), an icon at Balloon stage 2 or 3 (the lib assumes the icon stays until the last stage), the Dragon seal incense's own events, a Needle that cures on the Oannes-like scenes with other users, other characters' item sparkle arrays.
  The word counts the arena diff still finds at the prompt: the Fight menu's HP digits after an Antitoxin (33), a dead member's row after a death without a revive (2 + 2) and Yell's (6).

### 7d.1g The Command Rune's Unbalanced and the Unite with other actions (ASK 125, 2026-11-18, partly answered)

- **Pahn's Boar Rune** (the "Command Rune", id 8; Unbalances its user): on two Kobolds with their HP at 30000, party U-00-slow, the cast's own events are recorded (`CommandRuneEvents.js`, generated by `scripts/generateCommandRuneEvents.js` from the ASK 125 trace: 76 allocations
  from S + 15 to S + 252, all freed, none left over) and placed at their ticks from the cast's S (`VfxHeap.partyCommandRune`); the Unbalanced icon (52, 40, 40) is built on the roll's tick S + 344 like the Unites' (`uniteIcon`) and freed at the next round's end pass (clear at round complete - 20,
  free one frame later, 40, 40, 52). Round 1 (the Boar) and round 2 (all Defend, the icon's free) leave the next prompt in the recorded layout (`layoutDiffers` 0, no wrong free or menu word, nothing flagged) and the casts after both have no known word wrong and the recorded RNG counts
  (`test/heap/commandRune.test.js`; the Falcon Rune, which does not Unbalance, was recorded in ASK 130: 7d.1h). Before, the rune counted as an action with no events and flagged every spell.
- **Beauty in a fast or mixed party** (item 1): ASK 107's "two blocks nothing frees" are not reproduced: aligned on the loader, slow, fast and mixed parties free everything except the 44 blocks of the round-end setup of the next round (the same set in all three, freed during round 2). ASK 107's fast / mixed lists were cut short
  (164 allocations). The traces have 216 (fast) and 207 (mixed) against the slow party's 201 after the loader, of which 12 and 6 are the Kobolds' own attacks that land while the Unite runs (each lands a hit set 52 / 40 / 40 and a reaction set 24 / 40 / 40 on its hit frame, freed 17-18 and 35 frames later): those the battle's enemy
  moves build, so they are out of the Unite's list, which is 204 (fast) and 201 (mixed) allocations. `scripts/generateUniteEvents.js` builds those lists from the traces (the loader's allocation on, without the round-end 44 and the Kobolds' sets) with each event's frame from the first (`ticks`), `uniteList` picks the list by the party's
  speed (`slow` / `mix` / the rest; the party tag decides, 'L-fire' being the fast party) and a list with ticks runs in time (`timeGroups`, and `finalizeUnite` keeps the order around the icons). Round 1 is 527 / 509 frames (U09 fast / mixed, slow 560) and 571 / 565 (U25; slow 693), round 2 after it 198 / 178, no lag frame, the loader
  to the Unite's S 12 frames as in the slow party. Round 1 and the Defend round after it (`U09BeautyCleo_fast`, `_mix`, `U25BeautySonya_fast`, `_mix` in `test/heap/uniteScenes.test.js`): the battle's round exact, layout exact, the casts of round 2 with no known word wrong and the recorded RNG counts, nothing flagged (the
  round-3 casts, empty in ASK 125, were re-recorded in ASK 130 and are exact too).
- **A Unite in the same round as other actions** (item 4; McDohl and Luc are not participants; UX-09-npfast, where they are fast and the Unite waits for them, and UX-09-npslow, where the Unite goes first): the simulator's rounds match all twelve recordings (Defend, Attack, Medicine on Cleo,
  Healing Wind, Flaming Arrow, Explosion; `test/battle/uniteOtherActions.test.js`). My first comparison found Attack +50 / +75, Medicine -47 and Explosion -304 frames off; all three were mistakes of the replay: the Kobolds' maximum HP had to be 30000 too (McDohl's Attack clamped it back and killed one),
  the Medicine goes to Cleo, and the Explosion's round has 384 lag frames (half rate, "52-816/2"; 1416 frames are 1032 ticks). The Unite's S is the frame every busy byte is 0, plus 14; the other action goes first in the npfast party (the Unite's S moves by the action's length: Attack 102, Medicine 69, Healing Wind 302,
  Flaming Arrow 308, Explosion 850 frames) and the Kobolds always act once each, never as a counter.
  The heap (`test/heap/uniteOtherActions.test.js`): the Defend, Attack, Medicine (on Cleo: her sparkle arrays are 80 bytes, `ItemEvents.js`) and Healing Wind rounds leave the next prompt exact (layout, free and menu words) with nothing flagged, and the five casts after them have no known word wrong and the recorded RNG counts, in both parties. With a Flaming Arrow or an Explosion in the round the layout is exact and no known
  word is wrong, but the pairs of particle spells are modelled as recorded only: Thor, Black Shadow and Hell after either are flagged, and the Explosion round's free memory has 938 words the particle systems wrote that the model claims otherwise (no cast reads them).
- **A Unite that fails** (item 5): a participant who dies before the Unite starts (the Kobolds' attacks kill a participant with 1 HP in 5 of 8 seeds) makes it fall back to Defend: no Special, no loader, a round of 220-227 frames. The simulator has the same five seeds die, plays no Unite and gives 222-225 ticks (within 4 of the recording). A Unite whose target dies earlier in the round still plays, on the other Kobold (U-00-npfast: McDohl's Attack kills Kobold 1, the Talisman then hits Kobold 2 for 534-610; round 459-463 frames): the simulator's rounds are 462 / 464 for seeds 9e3779b1 / 3c6ef362 against 460 / 462 and the Talisman on a live target does 582 damage and a 376-frame round exactly as recorded. (A Unite chosen
  in the menu with a participant already dead stays an invalid plan: the menu does not offer it.)
  The heap: the arenas after the death round and after the Defend round that follows are exact in all seven seeds (the five where Cleo, killed by a Kobold's Attack with no icon, died, and the two where nobody did and the Unite played), and the casts after are exact: a party member's death allocates and frees nothing
  (with ASK 124's Tengaar, whose icon's free was its only event), so a party death no longer flags every spell (`VfxHeap.taintRound`), unless the round used one of Crystal Core's recorded images: those were made for the whole party and the later moves of a fight with a dead member then differ (the recorded Crystal Core deaths have known words wrong without the flag). Round 2 after the death has the recorded length (all five seeds, the usual +1): the survivors' Unite attempt (the recorder forced it, the menu would not offer it; `forceUnite` in the test harness) waits for every busy byte to clear, then fails to Defend, and no order roll happens meanwhile (ASK 131 traced it; the 6 to 30 ticks I had short were the harness's Defends in place of the attempts). The Talisman whose target dies first: the arenas of all eight seeds and of the alive control are exact, and the casts after three of them and the control (ASK 130 re-recorded them, the first cast files were empty) have no known word wrong and the recorded RNG counts.
- **Other monsters** (item 2: a Clay Doll, a Wyvern, 3 x Rock Buster, 6 x id 4, slow parties, enemy HP rigged): the Unite's own timeline does not depend on the monster (hit window / round end from S: Talisman 67 / 211, Fisherman 82 / 165, Wild Arrow 86 / 232, Beauty 159 / 386, Fatal 124 / 339, Beat'em Up 61 / 461; Wild Arrow's round end is 3 later with more than one enemy), only S moves with
  the monster's earlier turns, as the lib has it. The enemy's death block and its busy windows were recorded in ASK 130 part 3 (7d.1h). The four Unites with four-member parties on the six Holly Boys have no casts (the recorder's cast round never starts with ten combatants, ASK 130: cause not found).
  The heap (`test/heap/uniteMonsters.test.js`, the six Unites on the four groups; the six weak monsters are Holly Boys): all 24 rounds have the recorded length, the layout and free memory exact, nothing flagged, and the casts no known word wrong with the recorded RNG counts, and the Fight menu's words after the Wyvern's and the Rock Busters' rounds unknown, not wrong (the monster's file loader's bytes, 7d.1h; the Beat'em Up's Thor after them has 1 known word wrong, not a menu word: open).
- **Fast and mixed parties** (item 3, round lengths slow / fast / mixed): Talisman 375 / 350 / 350, Fisherman 382 / 284 / 282, Wild Arrow 398 / 371 / 367, Beauty 560 / 527 / 509, Fatal 551 / 464 / 470, Beat'em Up 717 / 616 / 613; the hit offset from S is the same in the three. The simulator has Beauty, Wild Arrow (Sylvina), Fisherman and Fatal exact in fast and mixed parties, round, layout of the next prompt and casts (`uniteScenes.test.js`; every enemy of those runs is rigged to 30000 HP, maximum included: with only the HP raised a Kobold dies in the replay and the round is 12 ticks short, which I first took for a schedule difference). The Beat'em Up (no 16384 loader: its list starts at S) in a fast and a mixed party is exact too, with its own lists (142 allocations, 3 of them Pahn's icon, against the slow party's 136: two more (52, 80, 80) triples; the Kobolds' 12 are out) run in time: with the Unite's list applied whole at S the Kobolds' attacks, which come while it runs, were placed in the wrong free spots (98 blocks differ). The Talisman in the fast, mixed and slow Talisman parties is exact too (round, layout, casts). ASK 130 part 2 recorded the other 25 Unites in both (`uniteMonsters.test.js`): all 50 runs have the layout and free memory exact, nothing flagged and the casts with no known word wrong and the recorded RNG counts; the round is exact in 47, the Wild Arrow with Rubi (U19) is 1 tick long in both parties and the Master Pupil in the mixed party 9 ticks (in the simulator the slow member's Defend comes after the Kobolds' attacks, one of which hits that member, and ends the round later than the recording; unverified, a battle question), and the Martial Arts' Fight menu had 745 wrong words (gone with its timed list, ASK 136). With the earlier six, all 32 Unites are now checked in the slow, fast and mixed parties on two Kobolds.
- **Unites in round 2 and 3** (item 6, Talisman and Fisherman after all-Defend rounds): the Unite is identical in each round (the same allocations and offsets; round end S + 211 for the Talisman in all three; S moves 1-2 frames with the enemies' turns); as the lib assumes, and all six runs (rounds 1, 2 and 3) are exact in round length, layout and casts. The Talisman's hit allocations come 8 frames later in round 1 on two Kobolds (S + 77 against S + 69) with the round end unchanged: cause open, not modelled (the Unite's list is one block at S).

### 7d.1h ASK 130: the other Unites, kills among several monsters, items, the Falcon Rune, Balloon stages (2026-11-18)

- **A Unite that kills one of several monsters** (part 3: three Rock Busters of HP 600 and six Holly Boys of HP 80 at their own HP; `test/heap/uniteMonsters.test.js`, `native` scenes): none of the four Unites kills a Rock Buster, so the first has HP 1 ("kill1"; the only forced value). The damage the simulator rolls is the recorded
  HP after every run (Talisman 214 / 600 / 600, Fisherman 30 / 600 / 600, Wild Arrow 396 / 403 / 393, Fatal 256 / 600 / 600; on the six: the Talisman kills 2, the Fisherman 1, Fatal 1 and hits another, the Wild Arrow kills all six and the battle ends: no prompt). The death script's block (4 bytes, caller 0x800f1270) is
  allocated when the target's reaction ends and freed 92 ticks later: the existing `enemyDeath({ at })` model, and the rounds come out as recorded, +9 / +54 / +7 / +49 frames over the no-kill round on three Rock Busters (the 93-frame death window overlaps the rest of the Unite by a different amount in each: the simulator's reaction
  timing reproduces all four; +97 / +54 / +49 on the six). One thing was missing: the list is applied as a block at S, and the Wild Arrow's death block comes while its list is part way, in the hole its last hit spark left (F573 the spark's frees, F574 the block, F623 the end-of-script frees; the block then went to the end of the arena and the next
  prompt differed in 104 blocks). `uniteDeath` cuts the Wild Arrows' lists after the last hit spark's frees (`hitSetEnd`: the last 52 / 80 / 80 set and its three frees) when a hit of the Unite kills, and the rest runs on the tick after the death block: the layout is exact, the casts have no known word wrong. The Talisman, Fisherman and Fatal are exact with or without the cut
  (their block comes after the list's last free, by luck of the free list or in fact), and the Flash's and the Beat'em Up's recorded kills (ASK 121) are exact only without it (their block comes after the whole list: 110 blocks differ with the cut), so the cut is the Wild Arrows' alone; a kill by a Unite whose list has timed events (Beauty, the fast and mixed Beat'em Up) was not recorded. The Talisman on the six has a second 4-byte block (F508): the death block of a Holly Boy that died before the Unite (ASK 134); its layout is exact without it.
- **Medicine's sparkle arrays** (part 4): the table of the 55 characters is in `ItemEvents.js` (80 bytes for McDohl, Cleo, Kanak and Eikei, 40 for the other 51 recorded). **Dragon seal incense** (Dragon Knight's Seal item: every member in slot order gets a Medicine-with-two-sparkles at the fire tick, freed 64 ticks later): `incenseEvents`, in the
  round of the item (`test/heap/dragonSealIncense.test.js`: 350 / 195-frame rounds on two Kobolds (the Kobolds' own offset 1) and 506 / 382 on the Banshee exact, the arenas, the casts no known word wrong).
- **The Falcon Rune** (part 5, Valeria's Command Rune id 10: no status, no icon): 30 allocations from S + 65 to S + 176, all freed (`CommandRuneEvents.js`); two Kobolds (round diff 1) and the Banshee (0), the prompts after round 1 and 2 exact, the casts of round 2 and 3 with no known word wrong
  (`test/heap/falconRune.test.js`).
- **Balloon stage 2** (part 6): one icon per stage, not per status: a member at stage 2 has two icons (the second built when the status moved to the next stage), and a cure frees the newest first (last in, first out). `iconCount` (PartyActions.js) counts the icons (one for Poison, Bucket, Silence, the stage number for Balloon), the death hook clears
  as many; `statusCured` frees `held[held.length - 1]`. (`test/heap/balloonStages.test.js`.) Stage 3 and two icons of different statuses on one member were not recorded (no fight gives them).
- **ASK 131: turn order and the Kobolds' targets** (traces in the HUD's `ask131/`): the order roll takes one value per actor that has no busy byte and no action tag (a dead member has a tag and never rolls), and a Kobold's target scan skips a busy member with no roll (accepting a roll % 100 above 50 on the others; the lib's `EnemyAI` already did). The Master Pupil's two busy times were swapped (McDohl is busy until S + 216 and Kai S + 212 on two Kobolds, the lib had 213 and 217), so in the mixed party Kobold 1 scanned McDohl as free and hit him,
  the round was 9 ticks long and Luc's late Defend extended it; fixed in `PartyActions.js` (planUnite): the mixed and fast rounds are the recorded +1, the party's and enemies' HP after the round are the recording's in all 50 fast and mixed runs (`test/heap/uniteMonsters.test.js`, the HP test).
  ASK 132 closed the last eight (traces in `ask132/`): (1) the always-applied Unbalanced of the Fisherman, the Wild Arrows and the Flash draws a status roll for each participant on the frame its own script ends (U19 F222 / F234, U20 both at F234, the Flash's three), even though it always lands, as the Command Rune's does; the lib drew none, so the Kobolds' damage rolls were one to three draws off and U19's round was a tick long (`PartyActions.js`, the end-of-handler event). (2) The Pretty Boy's damage was 16% under the recordings': the multiplier is 3.0 as defined, but Alen's Fire Sword (weapon 42) had no element in `Weapons.js` and the Kobold is weak to Fire (+roll/2 on Alen's roll alone: 1470 and 1371).
  The rest of the weapon table was read from the game (ASK 133: the +0x55 byte of all 77 records, the same in v1.0 and v1.1; `test/battle/weaponElements.test.js`): only weapon 74 (Wind darts) was missing an element; the 16 Wind bows, darts, needles, knives and shuriken are the game's data, and Punishment's byte 6 is out of range (no element).
  A Unite whose partner is dead waits for every busy byte to clear and then fails to Defend, with no order roll meanwhile (the recorder forced it, the menu would not offer it): the lib's `resolvePartyUnite` does exactly that, and with the command forced in the harness (`forceUnite`) round 2 after the death is the recorded length +1 in all five seeds; a failed Unite is an action with no events for the heap (`partyActionNothing`), and a member who was down at the round's start is not in the heap's action list.
- **ASK 134** (2026-11-18): (1) the Fight menu's words after the Wyvern's and the Rock Busters' Unite rounds (65 to 479 wrong in the pins) are bytes of the monster's own 16384-byte file loader block (the loader returns to 0x800c3558; the Wyvern has it in all five of its rounds, the Rock Busters in four, not the Talisman's, the Kobolds and the Clay Doll in none): it lies under the rebuilt 12776-byte menu object (Wyvern Fatal: loader 0x8018ce08 to 0x80190e10, object 0x8018dcd0 to 0x80190eb8), the build writes only its own words and every other word of the object is the loader's data, constant per monster and load slot but not derivable. All of the lib's wrong words were move-table words (`moveTableWords`): the tables were taken from rounds without a Unite, with the object at the loader's one alignment (menu minus loader 0xec8 against 0xd88 or 0x718 here), so they hold the object's own words and its pointers at that base (the links were off by 288 x 1, 2 or 3: the object bases differ in steps of 288). `VfxHeap.underMoveBlock` therefore ignores a table word under a 16384-byte block in a round with a Unite (`roundMoves.unite`): those words are unknown and the 15 pinned scenes have none wrong (`uniteMonsters.test.js`; only the Martial Arts' 745 stay pinned: not recorded, probably its own loader). A recorded block per monster, aligned by the loader's offset with its links rebased (link minus the recording's object base plus this round's), would make them known. (2) The 4-byte block at F508 in the Talisman on six is the death block of a Holly Boy that died before the Unite (slot 9 lost its 80 HP at F439 with no party action running, busy 1 from F399, caller 0x800f1270, the same allocation as ASK 130 part 3's death block; freed by 0x800f1630): not an icon, and the cause of that death (a counter-attack?) is not in the traces; the layout was exact without it. (3) The casts after the four 4-member Unites on six enemies: not decodable. The cast round's first action (Luc, ActionType 2, target 7) is confirmed and every member's ActionTag is set, the Holly Boys act F100 to F300 and nothing is busy by F400, no party member is ever busy and no cast context is allocated; the working cases have the caster busy by F400. What the turn-order selection does differently with ten combatants is not logged.
- **ASK 135 / 136 / 137: the Martial Arts' and the Dragon Knight's timed lists** (2026-11-19): the Martial Arts' 745 menu words (the same in the slow, mixed and fast parties) were the Unite's own effect sets: 34 sets of 52 / 80 / 80 sprite packet blocks that the effect rewrites every frame while it plays and whose last words stay when they are freed, with the rebuilt menu object carved over them without writing those words. The lib applied ASK 107's list (152 allocations, no frames: all the allocations, then all the frees) as one block at S, so its sets lay at other addresses than the game's (the game's step down from 0x801903a0 to 0x8018f300; the lib's covered 7 blocks of that window). The agent extracted the Unite's own events with their frames from the traces (`ask135/martial_arts_own.json`, 456 events: 1 context block of 88 bytes, 5 of 40, 40 sets of 52 / 40 / 40 and the 34 sets of 52 / 80 / 80, every allocation freed in the list; the same events, pointers and frames from the first in the three parties; the Kobolds' hit sets come before it in the slow party and after it in the fast and mixed ones). The list is now a timed one in `UNITE_EVENT_LISTS` (`scripts/generateUniteEvents.js`, like the Beauty Unites' and the Beat'em Up's), the sets lie where the game has them, and the words under them are unknown: the 745 are gone in all three parties (the arenas, the free memory and the casts were exact before and after). The two single Thor words: the Wyvern's is the animation field of a 40-byte hit-effect block (its low byte steps 0x80, 0xa0, 0xc0, 0xe0 every 4 frames while the block lives, so the stale word depends on its lifetime; the move table's 0x6d000000 is the word with the field at 0), the Rock Busters' is the allocator's header word of a 52-byte hit block that the cast round's Rock Buster allocates at 0x80190940 (the lib's carve has another boundary there). The casts after the four 4-member Unites on six enemies: the party is dispatched (ActionType 2) and nothing is cast (no busy byte, no cast context: the dispatcher falls to Defend); the target index is not the cause; which check fails is not visible, and the lib's turn order needs no change. The Dragon Knight's 48 menu words (Milia first) were the same kind and went the same way (ASK 137: its own events, 54 allocations after the 4-byte death block is left out, 16 sets of 52 / 40 / 40, the spark of 52 / 80 / 80 and a 56-byte context block, one list per initiator that differ only by the spark's place among the frees, the same in the three parties; `UNITE_EVENT_LISTS.DRAGON_KNIGHT` selects by `initiator`).
- **ASK 138** (2026-11-19): (1) the casts after the four 4-member Unites on six enemies never happen because every enemy has fled by the caster's turn: four of the six Holly Boys fled in the Unite round (+0x45 = 1, HP still 30000), the other two ran a ~300-frame action and fled at F341 and F351, and the spell resolver (v1.0 `battle_select_special_ability` 0x800f56b0 to 0x800f593c; it waits for every combatant to be idle at 0x800f5720, then switches on the spell's target type, def +0x16 low 2 bits) returns -1 with no living enemy (whole-side spells read the living count at battle+0x2c, single-target ones fail on an invalid target or retarget to a ready enemy): the turn resolves as a no-op, no busy byte, no cast, and the battle has no enemy (the structure reads as garbage by F800). It is a game rule, not a recorder artefact; the other party sizes keep a Holly Boy (the order rolls follow the seed). `resolvePartyRune` has the rule (nothing cast, no MP spent when every enemy is out of the fight; `test/battle/spellNoEnemy.test.js`); which spells have which target type is not mapped. (2) The Wyvern's Thor word 0x80190c5c: the 40-byte hit-effect block (caller 0x800e2084, allocated on cast frame 117, freed on 214 by 0x800e2d20) has 0x94904080 from the allocator, 0x6dfb4080 from frame 118 and its low byte steps +0x20 every 4 frames from frame 122 (0x80, 0xa0, 0xc0, 0xe0, last logged steps 158 and 162, nothing changes after 162): 0x6dfb40e0 at the free, the stale word the Thor particle reads (low 12 bits 0xe0); the Wyvern's move table had 0x6d000000 there (a `const|partly` word: the move wrote the top byte, the samples held zeros in the rest), a lifetime-dependent word: `scripts/generateMoveWords.js` leaves +12 of the Wyvern's 40-byte hit-effect blocks (caller 0x800e2084) out of the table, so the word is unknown and the Thor cast flags it instead of reading 0 (one lifetime recorded; whether the step is in frames or ticks is not separated; the other monsters' hit objects have the same code and match in their own fights, so they keep their words). (3) The Rock Busters' Thor word 0x8019093c is the header (size 8 units) of the 52-byte block at 0x80190940, allocated on cast frame 89 with the hit sets and freed on 107; the game keeps its neighbours allocated when it is freed, so the header keeps 8. The lib replayed the same blocks at the same addresses but in another order, and the cause was not the tick tables (ASK 139: the Rock Buster's Attack [[0, 6], [42, 6]] and AttackHit [[0, 6], [12, 9], [30, 3]] are the game's, the events the Clay Doll's; the set on frame 102 is the third Rock Buster's miss, not a second reaction set; the three act 12 and 13 frames apart, here with two hits and a miss): on the frame where one Rock Buster's second set is allocated (t 12) the next one starts (t 0), and the game allocates both sets' blocks and only then frees the first set, where the lib applied the first move's nine events (3 allocations, 6 frees) before the next move's. The Rock Buster's hit is now the Clay Doll's split table (`[[0, 6], [12, 3], [12, 6], [30, 3]]`, written out with its Attack in `EnemyMoveEvents.js` so that the generated Attack does not replace it) and `FREES_AFTER_ALLOCS` orders the Rock Busters' frees after the allocations of every move on the same frame (not general: the same rule for every monster breaks 11 of Neclord's Bats oracles). The Thor word is right now.
- **Open**: Balloon stage 3 and two icons of different statuses on one member are not recorded (no fight gives them: none in 219 seeds; the rule extends). The Unite block's own words and the loader's lag are not decodable from the traces.

### 7d.1i ASK 140: oracle batch 2 (2026-11-19)

The coverage plan's step "record, import, generate, test" for the enemies that complete the most encounter groups (`COVERAGE.md`: 55 enemies verified before, 61 now; groups fully verified 166 of 243 before, 189 now). Per package: `scripts/importOracle.js`, `scripts/generateMoveEvents.js` and `scripts/generateMoveWords.js` over the agent's `ask47_<enemy>.json` / `ask45_<enemy>_words_v10.json`, `scripts/tightenOracleGaps.mjs` (the ceilings of the imported oracle set to what its rounds measure), `castCoverage.js` / `heapCoverage.js` / `updateCoverageBaseline.js`, the suite.

- **Tools added.** A package that mixes monster kinds in one group is split by slot (`SPLIT` in `generateMoveEvents.js`: the kind's own events plus, for a Special, the events no slot owns; the enemies' slots in ascending order are the package's `enemy_keys`); the word generator matches a split move to the round's type by the first allocation sizes; `scripts/calibrateMoveWords.mjs` finds the table words the recorded oracles contradict ("const over a few samples" is wrong where the memory under the block differs in another group: the Clay Doll's tables lost 105 words to the Red Elementals' group, and the Clay Doll oracle's menu gap went from 470 to 523) and `scripts/data/moveWordDrops.json` keeps them out of every table; the extractor's padding of empty events after a variant's real ones is cut. The N-party packages (ASK 52) stay out of the move tables.
- **Heap rules found.** A Special with an offset of its own in `ROUND_TICK_OFFSET` decides the round's offset (the Kobold Mage group: 22 in the 20 rounds with its Special, 23 in the 16 without, the Kobolds' Attacks in the Special's round included: two moves of different parity used to leave the draw index unknown); the menu keeps which enemy slots it lists (`enemySlots`: after one enemy has left, the listed names are compacted and the battle's slots are not, so the second departure dropped the wrong row: 176 and 188 menu words wrong in two Kobold Mage rounds).
- **Battle logic found** (in battle-simulator first): the Kobold Mage's Special takes at least 1 HP from a Soul Eater wearer (McDohl, MGC 154 against 130: the halved damage rounded to 0, the game's 1).
- **Verified** (both parties, 3 seeds, rounds and casts, 0 wrong words, free memory exact): the Kobold Mage group (three Kobold swords and the Mage: the Mage's Special is 76 allocations with its own table, the swords' Attack is the Kobold's), the Whip Master group (three Hell Hounds that allocate nothing and the Whip Master, whose only recorded move is the lib AI's Command: the hounds' three attacks, unowned blocks), the Elite Soldier (Lv52), the Red Slime. The Red Elementals' group (three Red Elementals and a Clay Doll) is verified in the slow party only.
- **Open.** The Red Elementals' fast party: in two first rounds the lib places the Clay Doll's Attack 10 ticks earlier than the game does (its first allocation 50 frames after the dispatch here, 40 in the Kobold and Clay Doll oracles), so the allocation addresses differ mid-round and 45 / 102 menu words are wrong (layout and free memory exact); asked of the agent as a trace addendum. The Holly Boys (Holly Boy 1's package is excluded): their flee effect differs by whether other Holly Boys remain (the recording has hit-set events where the lib's AI has two of them flee in round 1; the long dissolve effect, 38 real events and 150 padding, belongs to a later round), and the fights end early (2 to 5 rounds with prompts).

### 7d.2 The Special round with a party Attack (ASK 12 answer, 2026-11-12)

The agent recorded luc2 round 3 twice (`enemy_profiles/vfx_effects/luc2r3_trace/`: Viktor attacks vs everyone Defends; whole arenas at the round start, just before the
round-end menu rebuild, and at the prompt). Findings: Viktor's Attack (child at frame 87) moves the Special's start (container at frame 152 against 43 without it; the simulator's
A is 125) and, through the rover, its whole block layout (loader 0x8018b7e0 against 0x8018b890; the simulator reproduces that layout). So different Special blocks lie under the freed
menu object, and the menu rebuild keeps the top byte of every gradient word it writes (RGB 404040): the byte is the Special's last write there (atk 0x8018c814 80061720, c8f4 2e7f7f7f,
c9d4 7f7f0000, cbe4 66bb0020 ...; def 00). The simulator takes those words from the recorded image (the no-attack layout) because `objectDerived` is false once `partyAttackHistory` is
set (any kill or Attack): it gives 0x404040 where the game holds 80/2e/7f/00/66... Using the model's words instead (objectDerived = derived) fixes 0x8018c8f4 and cbe4 but regresses
luc1/3/5 and the vf rounds, so the guard needs its own derivation: which earlier events make the model's words not the dump's. The cast then reads those words through the loader pass
(e1 / fe / 02 / ff / fe are loader image bytes, ASK 12). A scratch script that diffs the simulator's round 3 against the agent's arenas is kept out of the repo; the recipe: luc2 flow with
Crystal Core at 5000 HP (1 HP in round 2), Luc's Flaming Arrow in round 2, Viktor Attacks in round 3, `diffArena(heap, { arena: atk_r3_prompt.bin, sidecar: { rover } })`; compare the menu
object's gradient words (0x8018c814, c8f4, c9d4, cac8, cbe4, ccc4, cf8c, cfa0, d51c). The prompt arenas include the menu dwell, so the menu packet buffers differ from the preconfirm fixtures.
Until then a party Attack in a Special round keeps the footprint and its taint. D (slot-1 start to child) is unchanged in Special rounds (McDohl 74, Viktor 48, Luc 77, Hellion 73) and Hellion's
K = 1 was a round-1 artefact (K = 2 with a visible poll); a child never falls inside the Special's lag window (slow members' children come after the whole Special, at frames 500 to 507).

Done after that (same day): the menu object's stale words come from the Special model whenever the Special's blocks are not where the recorded image had them (`sameLayout`
in `roundEnd`; before, only when nothing unmodelled had used the heap), and a word of the Special's loader buffer that the table of its own loader words does not hold is
unknown (the loader file's data, not the arena's word from before the decode). On the agent's atk round-3 prompt arena that gives the right top byte at 0x8018c8f4, c9d4 and
cbe4, and an honest unknown at c814, cf8c and d51c (it was 0x404040 claimed). Not done: the luc2 round 3 oracle's LIVE cast words (Black Shadow, 7 words, top bytes e1 / fe / 02 / ff / fe)
still disagree when the Attack is merged, so a party Attack in a Special round keeps the footprint and its taint (`_mergeAttacks` has the `beforeOnly` guard ready). Open question for
the agent: how the cast's loader decode leaves the low 24 bits of the menu object's gradient words (404040) and sets the top byte from the image.

ASK 13 answer (agent, same day): the cast's loader decode (FUN_800c3330, an LZ decoder) writes whole words: after it the menu words equal the loader image at (address - 0x8018b890)
(the loader buffer is at 0x8018b890 in round 4 with or without Viktor's Attack). The tops bytes e1 / 02 / ff / 3b / 80 / 08 of the words Black Shadow reads come from two later steps:
the Black Shadow particle blocks (432 B, ra 0x80120b14, and 1296 B, ra 0x80120b00) are allocated over the freed loader area at frame 451 and their init writes whole words, the low 3
bytes or the top byte only, per word (0x8018c814 e1eef101 -> e1000040, c8f4 80068012 -> 02068012, c9d4 800b800e -> 80000000, cac8 / d51c -> 3b000000, cbe4 b8 -> 08); then the round-end
rebuild writes 0x404040 into the low 3 bytes and keeps the top byte. So predicting those words means porting the Soul Eater block builders (around 0x80120a50) as the Special's were:
image at the buffer, the blocks' byte writes, their tick writes, then the rebuild (ASK 14 asks the agent for the field-by-field init).

Resolved the same day (ASK 13 / 14 and a comparison with the real castpre arena of the luc2 round 3 oracle): (1) a repeated Special's recorded image holds the words the recorded first Special
left, so when an earlier Special's blocks were not where its image was recorded (`specialShifted`, set when a party Attack moved them) the repeated Special comes from the model (with the
history's top bytes kept), (2) the kill-pad byte is not applied to a word a shifted Special has written whole, (3) a party Attack in a Special round whose whole run ends before the Special starts
is merged with it like in an Attack round (`_mergeAttacks(..., beforeOnly)`). Black Shadow's 40 scale words are now 0 wrong against the real castpre arena and the oracle passes untainted. Not
yet ported: the Soul Eater ring builder's word rules (ASK 14: `ask14_word_rules_v10.json`, FUN_80120a50: 36-byte G4 packets, 12-byte link records, an 84-byte header; params BS = Hell:
group rgb 0 / 0 abr 2, ring(10) rgb 0x20 / 0x50 abr 2, ring(36) rgb 0 / 0x7f abr 1; stale words = the loader image at (address - 0x8018b890)): needed to derive what a Black Shadow or Hell cast leaves
for the spells after it.

## 7e. The Soul Eater particle rings (ASK 14 answer, 2026-11-12)

`SoulEaterRings.js` ports the ring builder (FUN_80120a50): each of a Black Shadow / Hell cast's eight rings (the group's six latitude
segments, ring(10), ring(36)) is an 84-byte header plus, per draw buffer, n 36-byte POLY_G4 packets and n 12-byte link records. The
builder's bytes are exact (packet code byte, rgb copies, link `0xe1000000 | abr << 5`, header counts / pointers / constants); every
other word of a block keeps what it held, so those blocks are allocated with `applyEvents(..., { keep })` instead of being made unknown.
Verified against the agent's setup-frame arenas (`test/fixtures/heap/soul_eater_rings`, `soulEaterRings.test.js`): every word the model
knows in the blocks under the loader buffer is the game's, BS and Hell (3973 of 3973 each; the blocks below the loader buffer keep what
the arena held, which no recording reaches). Hell's group headers carry a different `+0x1c` (-178 for segments 1-5), observed, not derived.
After a cast the per-tick words (projected points, ordering-table links, group colours) are unknown (`ticked`).

### Slots left for the next cast (`SoulEaterSlots.js`)

A second Black Shadow / Hell reads its 80 stale words from the FIRST cast's 2804-byte struct (same pointer, 0x80190840): the 40 particle
slots' position, scale, velocity and life words (the agent's "rng" class). `blackShadowRand` / `hellRand` now simulate the whole slot state
(y and z with `sqrt0`, the spawn keeping the low 12 bits of the old words) and, with a `final` argument, run the handler's remaining
calls (BS: 10 calls down by the increment, 64 up, 59 plain; Hell: 271 plain) and hand back the slots and the accumulator;
`applySlotWords` writes them into the struct. Hell's wind-up is 96 calls (it was 95: the RNG count does not see the difference, the
final posX low 12 bits do). Checked against the agent's pair recordings (`soul_eater_pairs.json`, `soulEaterPairs.test.js`): the same
spell in the next round is complete and exact (80 of 80 words, RNG count, 3 seeds, both spells); across the two spells and after an
everyone-Defends round the words that are known are right (0 wrong in 24 cases), but 5-41 of 80 are known, so those predictions are
incomplete. `PAIR_TAINT` keeps the other spells (and Flaming Arrow, Explosion and Thor after either).

The words a cast writes into its struct are remembered (`slotWords`): a recorded menu-rebuild image over one of them is another run's cast
history (the Hell kill scenarios showed 5 of 80 known words wrong, the image's `0x05195f5f` against the live `0xfff45f5f`), so
such a word stays unknown after an image touches it, for good.

**The Attack in a round between (ASK 15 answer).** Crystal Core's Attack allocates 12 launch resources (52-byte header + two 40-byte packets,
the engine's own sprite builder through the Core overlay) and a child (52 / 80 / 80) over the struct's slots 9..39. `AttackLaunch.js` applies the
agent's per-word rules for the launch (E: the builder's exact words by party size; T: links, projected points and the header's placement words,
unknown; S: the pad halves, which keep what was there, and the unbuilt packet copies the built one whole) to an Attack that has no recorded
image. Known words of the second cast's 80 after a Defend round: BS->BS 23 -> 45, BS->Hell 13 -> 33, Hell->BS 5 -> 27, Hell->Hell 21 -> 41
(heap-only run: the draw buffer parity at the burst is not known there; 0 wrong in all 12 cases; the Battle path knows it). The child's blocks are
still wholly unknown (its S words are four pad halves), and the rest of the unknown words are the draws' xy / link words, which need the orb
controller's placement (slot-1 script 0x8006b14c, handler FUN_80017b04, controller FUN_8001874c; not in the engine).

**The particle spells after a Soul Eater cast.** Flaming Arrow, Explosion and Thor read the Soul Eater's ring blocks (the ring words the cast wrote, past
the menu stream: the rebuild's recorded image must not replace them, `slotWords` / the packet-block restore in `roundEnd`). Known words of the
residual lists (heap-only runs, 36 recorded pairs, 0 wrong): Flaming Arrow 17-19 of 20, Explosion 25-27 of 30, Thor 9-12 of 20, so they are no longer
tainted after either cast (the predictions stay incomplete: the unknown words are the draws' xy / links in the struct and rings). The cross pairs Black
Shadow -> Hell and Hell -> Black Shadow stay tainted: a Hell kill followed by a Black Shadow had two known words wrong (a scale word's top byte,
`0x05195f60` against `0x02195f60`, and an xy word).

**Why Black Shadow <-> Hell stay tainted (ASK 16 answer).** The two wrong words of a Hell kill then a Black Shadow are words of Crystal Core's Attack
launch groups, not of the Hell struct: a packet's pad half in the other buffer is a whole COPY of the built buffer's block (the builder's
`copy`), and a header's `+0x12` keeps the last draw's record xy of the slot under it. The recorded Attack image holds another run's pads, so when the
Attack comes from the image they are wrong (`AttackLaunch.js` has the copy rule for the no-image path). Restoring them after the image (a guard
over the pad words, the pre-move words and the draw buffer parity at the burst) fixed those two words and broke 13 other scenarios, so it is not
done; the taint stays until the images are replaced by the rules (ASK 15's launch rules need the first Attack's image gone too).

**Special words whose top byte is stale (ASK 18 classification).** 288 of the 293 tail-block gap words after a Special are the ring builder's colour words
(w3 / w5 / w7: rgb in the low 24 bits, the top byte the arena's before the Special). The Special model already computed them, but a word that
depends on an unknown never-written word was simply made unknown, with the arena's old value as the estimate. `specialEffectFrom` now keeps the
words whose flipped run differs only in the top byte as partial (low 24 bits the model's, the top byte the best estimate): the whole-arena diff's
gap in the free and menu kinds drops from 23,051 to 21,526 words (vf2 / vf3 tail block 293 -> 83, vf1 292 -> 4), 0 wrong. The rest of the gap
are the wrapper objects' header w2 / packet xy / links (1067 words) and the G4 systems' xy / links, which need the Special's per-object state at
its last draw (ASK 18: position, rotation, scale, last draw call, the camera of ASK 17, bucket heads) and a port of the Spr drawing code.

**Impact objects' header w2 (ASK 19).** FUN_801238d0 projects the object's position plus (120, 0, 0) through the Special's last camera
(ASK 17 constants), so an impact's header w2 is `(Y << 19) | (2 << 16) | ((X & 0x1fff) << 3) | 4` (checked on the 3 intact impacts of vf3 round 4;
`SpecialEffect.js`, given the rolls). The ring objects are redrawn from a trail (last draw L(g) = 184 for g = 0, 164 + 2g otherwise; the head at
L - 1, trail j at L + j) with a draw-time z, scale and shake per call that are not derived, and the packet xy words need the GTE corner path
(scale 3840 * res+0x14 >> 12, rotation z 1, width + 1): not ported. The agent also found that 48 of the 78 header-w2 and 269 of the 610 xy gap words
lie in blocks that were overwritten after the Special (the menu rebuild), so no Special rule can produce them.

## 7f. The generality oracle: Clay Doll (ASK 20, 2026-11-12)

A second battle (Clay Doll Lv44, screen 4/1/10, party L-fire-slow, 3 seeds; `test/fixtures/heap/oracle_clay_doll`, `oracleClayDoll.test.js`).
The simulator gets the first-prompt arena and nothing about the enemy (no image, no heap events of its Attack or Special, no taint). Its five spells
at the casts of rounds 2 and 3 (30 recorded casts, six contexts: Attack hit / no hit / Special): Flaming Arrow, Explosion and Thor 20 / 30 / 20 words known
and right, Black Shadow and Hell all 80 words right, with the struct pointer and the accumulator, complete. The recorded words are the same in
all six contexts: against this enemy the stale words come from the fight's own earlier heap (menu, loader), not from its moves.
What it took: one rule, taken from the real arenas, not from a Clay Doll image. The Fight menu freed at a round's start is allocated again at the same
pointers at its end and draws the same menu: the rebuilt blocks keep the words the menu held (`menuSnapshot`), in a round in which nothing modelled drew
scene primitives (the packet buffers' stream holds those); in another, only the words past the stream are restored (arena diff 0 wrong). Without it
Explosion's 30 words were unknown (the rebuild marked the blocks unknown). The RNG counts were not run (the start state's pre-cast rolls need
Clay Doll's AI), the words are what they follow from.
Clay Doll's Attack is in too (`ENEMY_MOVE_EVENTS.CLAY_DOLL`: Attack = the 52 / 40 / 40 resource and its 24 / 40 / 40 shadow, AttackHit adds the
52 / 80 / 80 spark; 14 of 14 recorded Attack rounds follow it): the hit result now reaches the heap (`resolveEnemyAttack` calls the move's start
once the result is known, `enemyMove(..., { landed })`), and played through `Battle` the arena after round 1 and 2 has 0 differing blocks, free memory
all right (7260 words) and no wrong word in the menu kind, for the seeds whose round is an Attack (`oracleClayDoll.test.js`; a round that is a Special is
not modelled: 20 wrong block-header words in the menu kind, the Special's payload over the allocator's links). `Battle` reproduces the recorded
move sequence for 2 of 3 seeds (the third, daa66d13, picks an Attack where the recording has the Special in round 2: not heap related).
A move without recorded events marks its round `unmodelled`, so the rebuilt menu's stream is not restored whole in it.
ASK 21 (more parties; `oracleClayDollFast.test.js`, 90 casts): Clay Doll against the fast L-fire party (the cast runs before its round's move) and the 4-member party
E-mcd-vik-luc-flik, casts in rounds 2-4 after the recorded moves (Attack hit / miss from the events, Special unmodelled): Flaming Arrow, Thor, Black Shadow and
Hell are complete and right in every cast; Explosion has all 30 words right and 24 of 30 known with moves replayed (all 30 with none): its words lie in the
menu's stream, whose words the rebuild restores only in a round without a move or a cast and only where both packet buffers hold the same word (a first-prompt
stream differs from the later ones in animated scene primitives: 147 wrong words in the Attack round's arena when restored whole). The recording found the
words do not depend on the move in any of the 9 move contexts per party, so these oracles do not yet exercise the moves; an enemy with a pool-sized Attack or a
multi-enemy group (Clay Doll group 9: 3 Red Elementals + Clay Doll) would. Rock Buster's casts are recorded without arenas, so not run.
ASK 22 (a four-enemy group; `oracleGroup9.test.js`, 90 casts): Clay Doll group 9 = three Red Elementals (slots 7-9) + the Clay Doll, both parties, every enemy
attacks every round. `ENEMY_MOVE_EVENTS.RED_ELEMENTAL` is Clay Doll's list (the spark is freed 21 ticks after, not 18: ticks not modelled here). Replaying each
round's four moves in the recorded order, one after the other, gives the arena at every round's end with 0 differing blocks and no wrong word in the free and menu
kinds, in every round whose four moves are Attacks (18 of 18 rounds without a Special; the Special rounds have 19 wrong block-header words, as before). The casts:
Flaming Arrow, Thor, Black Shadow and Hell complete and right in all 90; Explosion right, 17-30 words known. Only Explosion depends on the moves (one word of the
eleven that lie in the menu's stream differs between the move contexts; the other ten are static but not claimed in a round with moves). The moves overlap in time
in the game (an enemy's spark and the next enemy's launch fall in the same frame); one after the other gives the same layout at the round's end because every block
is freed by then, but an in-round cast would need the interleaving (ticks), as the Crystal Core path has it.
ASK 23 (Siren Lv53 x2, `oracleSiren.test.js`): `ENEMY_MOVE_EVENTS` / `ENEMY_MOVE_EVENT_TICKS` for SIREN_1 / SIREN_2 (Attack: five 52-40-40 + 24-40-40 pairs, four freed at +11, one at +21, a hit
builds the spark at +23, freed at +44; Special: 20 bytes, the bulk of 84 blocks at +22, freed at +221 and the 20 bytes at +224). Two monsters' moves overlap, so an enemy
move whose table has no anchor and a given `tick` (the frame of its first allocation) is held in `pendingMoves` and applied with the round's other moves, group by group in
tick order (`flushEnemyMoves`: at the round's end, before a cast, before a prediction). Check: round 1 of L-fire-slow seed 3c6ef362 allocates and frees exactly the 118 + 118
recorded pointers. What breaks the rest: status icons (ASK 24: op 40 of the hit script rolls a 10% status per member in a frame after the six damage rolls, and an
(52, 40, 40) icon is built, never freed, for each member that gains it; also an Attack hit once at the spark frame): they change the layout, so the next cast's loader and
every spell's words move. ASK 24's rule is in (`enemyMove(..., { statusRolls })`, `ENEMY_STATUS_ICON`, `statusHeld`): after the six damage rolls a second frame of six rolls
(`((rand * 100) / 0x7fff) % 100`, party order); a roll below 10 on a member without the status builds a never-freed (52, 40, 40) icon, before the bulk's frees of the same frame.
Round 1 of L-fire-slow 3c6ef362 then allocates and frees the recorded 121 + 118 pointers. The 90 Siren casts (single round from the real arena, harness not kept as a test: the
move subset of a slow cast comes from `allocsBeforeCtx`): Flaming Arrow, Thor, Black Shadow, Hell 0 wrong words in all 90 (known 28-44 of 180 per spell: the Special's ring
and object words are unknown), Explosion 3 wrong of 475 known (three cells, probably the Attack hit's 10% status icon, not modelled). The Attack hit's own status roll at the spark frame is not built.
ASK 25 (the Siren Special's rings, `applySirenRings` in `SoulEaterRings.js`, hooked at the bulk's group of the Special's pending move): all four rings are the builder with the same
parameters (24 segments, rgb0 (0x64, 0x90, 0), rgb1 black, abr 1; a segment's colours do not depend on its index), so after the Special the packets' init words, the link
records (w0 = their own packet's address, w1 `0xe1000020`, w2 0) and the headers' owner words are known (2384 words written; against the recorded first-Special timeline at frame
320: 825 exact, 576 partial with the stale top byte exact, 0 wrong); the packets' links and projected points (T) and the headers' activity and scale words stay unknown (the GTE
quad xy and the bucket heads are not ported). With it the 90 Siren casts: Flaming Arrow 108 / 180 (slow) and 84 / 180 (fast) known, Thor 116 / 88, Black Shadow and Hell 312 / 276 of 720,
0 wrong words in the four, Explosion 3 wrong of 475 known (the same three cells). ASK 26 (`RingUpdate.js`, the ring update FUN_80120d08 as the agent ported it): `ringTick` gives a ring's per-segment screen points and bucket depth; the agent's check value
(ring segment 0 at its last tick, scale 0xfc1: xy `00c50061 00b80091 005d0041 0056005f`, depth 251) is a test. `applySirenRings(..., { bufferLast })` writes the last two ticks' packets
(xy and the links to a previous record of the same ring; the first packet of a bucket links to the empty marker or another system's primitive: unknown) and matches the recorded first
Special at frame 320 exactly (1656 exact words, 576 exact but the top byte, 0 wrong). ASK 27: the rings' headers are the same in every Special except w8 (position y) = the CASTER's actor y (slot 7: +0x32, slot 8: -0x32; the 16 bulk rolls do not set them; the agent
reproduces 4 of 4 Specials' xy words exactly this way), so the quads are on: `enemyMove` for SIREN_1 (slot 7) / SIREN_2 (slot 8) passes `casterY` and the draw buffer of the rings' last tick
(`idx0 + the bulk's frame + 127`). The 90 Siren casts: 0 wrong words in Flaming Arrow, Thor, Black Shadow and Hell (known: Flaming Arrow 169 / 113 of 180, Thor 180 / 120 of 180, i.e.
Thor complete against the slow party, Black Shadow 526 / 382 and Hell 521 / 381 of 720, slow / fast); Explosion 3 wrong of 475 known as before. (Before the caster: 35 wrong, ring 2's y
was the other caster's.) The header's w0 = 0 and scale 0x1000 after the last draw are in (checked in the same timeline).
ASK 28 (the closing menu, `closeMenuStream` / `castState`): the two 6000-byte packet blocks are not drawn again during a round, so a cast reads three overlaid draws: the prompt's stream, the draw after
Free Will is chosen (window 2's 21 text cells replaced by four LINE_F2 packets at stream offset 24 K + 0, 16, 32, 48, K = the prompt's text cells - 21; nothing after them, the old cells and
the cursor stay where they were) and the F1 draw (four LINE_F2 at offsets 0..63). The packets' second words are 0x40808080, their tag and points are not known: the words a cast reads are
the prompt's, with those overlaid (the prompt's cell count from the cursor TILE packet's place in the block). That was the three Explosion words (0x20f in the stream vs the real 0x80).
With it the 90 Siren casts have 0 wrong words in all five spells (`oracleSiren.test.js` has the daa66d13 round-3 cast of the slow party: Explosion and Thor complete). The words are given to
the predictions on a copy of the state (`castState`), not written into the heap, since the next prompt's draw rewrites the stream.
A guard against a bug this exposed: the rebuild's restore of the casts' words (`slotWords`) must not write over
the allocator's header words of the rebuilt blocks (it overwrote a block's size word with a ring link record and broke the next round's free walk).
Siren through `Battle` (2026-11-13). Compared with the recording (two Lv53 Sirens = two `SIREN_2`, the slow party's McDohl and Luc at SPD 1, every living member topped up to max HP - 1 before each round as the
recording script does): the battle's roll groups equal the recorded ones (frame = tick + 2) and the party's HP after the round is the recorded one in 35 and 36 of 36 rounds (the one difference: a missed
Attack that waits behind the other Siren's Special has its last two roll groups a tick late in the battle, which the heap does not see). So `Battle` drives the heap: `enemyMove(..., { dispatchTick, slot })` for an Attack
(the first allocation's frame = the dispatch tick + `ENEMY_START_OFFSET`: Siren 31, Clay Doll and Red Elemental about 40), and the Siren's Special (`heapAtApply`) tells the heap when its damage lands: it started
219 ticks before that tick, and the members that gained Silence in the battle's own status rolls get an icon (`statusGained`; `slot` 0 / 1 puts the rings at the caster's y +0x32 / -0x32, so two Sirens of the same key
work). Played by `Battle` the 18 recorded rounds of rounds 1-3 start every move on the recorded frame, have the recorded layout (0 blocks differ, 0 wrong word in free memory) and round 1 of 3c6ef362 (slow)
allocates and frees the recorded 121 + 118 pointers (`oracleSiren.test.js`).
The next prompt's menu from the party's HP (`drawMenu`, 2026-11-13). `Battle` gives the round's end the party's HP and the living enemies; the heap reads the names from the old prompt's text cells (`readMenuNames`) and writes
the next prompt's three windows' text and attributes and the 2D stream into the rebuilt blocks with `MenuStream` (a text cell with a blank has no packet, so the stream's length follows the HP digits); past the
stream's new end the words are the old ones with the closing menu's LINE_F2 packets over them. The closing draws are also in the heap from the round's start (`streamOverlay`: they stay in a block that the rebuild does not
reuse), the packet blocks' pointers follow the rebuild, and the words of an old packet block that was freed are not known (the game's draws keep writing them). Played by `Battle` the Siren rounds 1-3 (L-fire-slow 3c6ef362,
`oracleSiren.test.js`) and the other five oracle runs have the recorded arena at every prompt: 0 differing blocks, 0 wrong word in free memory, 0 wrong in the menu (before: up to 158 wrong menu words). Not used for a round with a
recorded Crystal Core move or a party action (an Attack's or a cast's sprites own the stream's start, and the Crystal Core recordings compare against the `preconfirm` dumps, which hold several frames of the closing menu over the stream's
start: the whole-arena ratchet there moved by one menu gap word, +1 in five Special rounds, -2 in the first rounds: the closing lines are in the heap now, the old known word was right by luck).
ASK 29 (`MenuClose.js`, `menuFrames` option, `closedMenu()`): the closing menu over the 19 frames between the prompt and the round: frame f writes only the block of its draw index (f 3 moves window 2's cells and FT4 prims; f 4-5 four LINE_F2 of window 2's
closing rectangle at 24 K, linked from the old first cell's link; f 6-17 four groups of LINE_F2 at 0/64/128/192, windows 0, 1 (n = f - 5), window 2 (n = f - 3) and the opening popup (n = 17 - f), rect(n) = (centre n + window (12 - n)) / 12 per field; f 19 the popup's
eight SPRT and border lines). Both recorded blocks equal the generator word for word at frames 3, 16, 17, 19 (`menuClose.test.js`, two rounds). With `menuFrames: 19` the whole-arena ratchet compares `heap.closedMenu()` (the state at the round's start) to the `preconfirm`
dumps: the packet blocks have 0 wrong words in all 10 scenarios (were: unknown), menu gaps down by 2653 words in all; three kill rounds (vf1/3/5 round k, whose next prompt is not drawn) hold 21 more gap words (the stale stream words there are the closing menu's, not luck).
The prompt's draw index is `index + 1` (the counter before the prompt's own increment). The Siren and Clay Doll cast arenas keep the two-stage overlay (`menuFrames` undefined): their harness froze at F1, not at frame 19.
ASK 30 (`applyLaunchPads`, `ask30_attack_word_rules_v10.json`): the Crystal Core Attack's launch blocks have only a few bytes no store reaches (header +0x12/0x13 and +0x1e/0x1f, a packet's +0x1e/0x1f and +0x26/0x27; the other packet array copies the current one's): they hold the block's
previous occupant's bytes, not the recorded image's, so they are taken from the heap before the move (unknown where it is). No word of the Attack's blocks depends on a roll. The cause of the Black Shadow <-> Hell taint was found with it: a cast that runs after the boss's Attack in the round allocates over the Attack's blocks, and the Attack's recorded image, applied again at the round's end, gave those words back as known
(`castDirty`: the words a cast allocated since the round's last enemy move are not claimed by the move's image; the kill image is the kill cast's own words and still is). With both, the two spells no longer taint each other (`PAIR_TAINT`): a Hell kill then Black Shadow had 2 known
words wrong before, none now; every recorded pair (heap_pairs, 300+) has no known word wrong and the right RNG count where the prediction is complete.
Siren ring first-in-bucket links (measured on the 3c6ef362 round 2 prompt arena, 8 ring packet arrays, caster y -0x32): a ring packet that is the first of its ordering-table bucket links to the empty slot, bucket - 4, in 112 of 148 cases; the other 36 link to a
primitive of the Special's other objects (blocks 0x8018d3xx-0x8018e2xx, 0x191870-0x191990), at buckets 227-249: so the links are decided by those objects' last-draw depths (ASK 31), not by the rings. Not applied (a guess would be wrong one time in four).
ASK 31 (3), the impact packets' corners (`IMPACT_CORNERS` in `SpecialEffect.js`): an impact's one sprite has its four corners at (-30, -34), (30, -34), (-31, 26), (29, 26) from the header's screen point, in both packet arrays (14 of 14 arrays on the vf3 round 4 arena). Those arrays
lie in the packet block past the menu stream, which the rebuild does not write, so the words (and the objects' rolled x / y) are known again after it (`specialRollWords` restored there): the menu gap -56 words in each of the 10 Special rounds, 0 wrong. (Restoring every Special word there was wrong: 92 words, the later draws overwrite them.)
ASK 32 (`SirenObjects.js`): the rings' first-in-bucket links are the head of the bucket at the draw: per tick the actors' body sprites (slots 1-8, bucket depth by formation: 225 230 231 207 213 216 282 288, the party bobbing one up at t = 49 + 16 n .. 57 (slots 2, 3) and 51 .. 55 (slots 1, 4, 6); the packet is
`pk[idx]` of the resource at the actor record +0x84), then the 16 wrapper objects (drawn for tau = t - 4 k in 1..63 and 65..127; scale 0x40 ((tau - 1) mod 64 + 1) + 1, rz = roll_k & 0xfff + 0x30 min(tau, 128), pos (180, 0, -300), at the caster's ring position, depth = SZ3 >> 2), then the rings; an empty
bucket's head is the marker (bucket - 4). The 16 rolls are the first 16 rand() values of the Special's bulk frame (`Enemy.bulkRolls`, passed to `enemyMove`). On the Siren round 1 arena the free memory verifies 148 more words (the links), 0 wrong; used for a party of six and two Sirens.
ASK 33 parts 1, 1b and 4 (the Crystal Core Special per frame; `specialEffect` takes `cameraClass`, `heap.camera`): a ring object's last draw is (xi, yr, -15), the group's last roll, scale 0x1000, rotation 0, T (0x78, 0, 0), through the preset camera with the screen offset p0 - pL (p0 the projection of the origin, pL of the look point (112, 0, 0) -> (-93, -21)); on the
odd ticks 85..185 after the bulk the look is (112 + dx, 0, 5): dx 1 for camera class 2 ((-94, -26)), 2 for class 0 ((-95, -26)); class 1 was not recorded, so those headers stay unknown. The tick is the frame count without lag frames (the earlier "no residue mod 4" was lag). Object (g, j) is last drawn at tick L_g + max(j - 1, 0) (L_0 = 183, L_g = 163 + 2 g), the impacts at 193 + 2 i.
The ring's header w2 is `(Y << 19) | ((X & 0x1fff) << 3) | 7` (validated by the agent on 2000 of 2000 ring headers of the 20 dumps): in the whole-arena ratchet the menu gap -5 to -18 words in each Special round, 0 wrong words (one partial word more in 9 scenarios: a menu block's word the image calls varying in its high bits, whose low 12 bits are right; the diff compares 24).
The ring objects' packet xy words (the G4 systems' too) are still gaps.
ASK 33 part 2 (handlers decoded, nothing to integrate): the Siren Special handler 0x80016694 is what the model already has (four rings of 24 segments at the caster's position (x, y, z - 40), 16 wrapper objects spawned 4 ticks apart with the 16 bulk rolls as their start angles, 128 + 70 ticks, damage at S + 220 and the status rolls at S + 221). The Clay Doll attack's child
(0x8001409c, as the Red Elemental's) ends at once on a hit (freed at A + 12) and flies 30 frames on a miss (A + 42): the `AttackHit` events. The Clay Doll Special (0x80014470: 12 objects of the T6 entries 1 and 2 round the actor at z - 200, phases 64 / 48 / 128 ticks) has its objects' per-tick positions undecoded, so its words stay gaps.
ASK 33 part 3, the Kobold oracle (`oracleGenerality.test.js`, two Kobolds (bow), L-fire-slow, 3 seeds; fixtures `oracle_kobold2`, `heap_after_move_words_kobold2_*`): the Kobolds' basic Attack is the Clay Doll's (aliased: events, ticks, start offset 40); played by `Battle` from the round-1 prompt the arena after rounds 1-3 has the recorded layout, no wrong and no unknown
word in free memory, no wrong word in the menu, and the five spells cast after 1, 2 and 3 Defend rounds (45 contexts) have no wrong known word. Two things the oracle showed: (1) the menu offers "Let go" in place of "Run" here (the game's test compares the party's and the enemies' strength, `ctx[0x1268] * 60 / ctx[0x1c] < ctx[0x126c] * 60 / ctx[0x20]`: not modelled; `VfxHeap` option `letGo`),
which makes window 2 have 23 text cells (the blank of "Let go" makes no packet; "Run" has 3, 21 in all) and K = cells - 23 for the closing menu; (2) the sword Kobold is aliased the same but not recorded. Banshee (the ring Special every round) and Wyvern (two moves with non-builder blocks) are recorded, not yet played.
ASK 33 part 3, the Banshee oracle (same test, `oracle_banshee`): the Special every round is modelled from the recording (`ENEMY_MOVE_EVENTS.BANSHEE`: a 20, then 22 ticks later a 48 and four ring systems 84 / 1152 / 384 / 1152 / 384 freed in pairs at +221, the container at +223; a status icon per member that gains the Silence; the battle's
`BANSHEE_SPECIAL` calls the heap 218 ticks before its damage rolls, like the Siren's); played by `Battle` the HP after every round equals the recording's, the layout is the recorded one in 3 seeds x 3 rounds, no wrong word in free memory or the menu, and the 45 spell contexts have no wrong known word. The Banshee also shows "Let go". Its ring blocks'
words are not modelled (the builder parameters are asked in ASK 34): free memory keeps up to 2961 unknown words and the menu thousands in the rounds where the rings lie under it, until then.
ASK 33 part 3, the Wyvern oracle (same test, `oracle_wyvern`): the breath's script rolls once at +71 and picks Fire or Wind; the battle names the heap move then (`held.script.heapMoves`, frame = tick + 1), and `ENEMY_MOVE_EVENTS.WYVERN` has the two recorded block lists: Wind (an 8, a 40, a 24 and six objects of 136 + 2 x 360, freed 66 ticks
later) and Fire (an 8, the 152 and the 16384 loader, thirty wrapper objects of 80 / 52 / 40 / 40, two waves of six 8-byte hit objects, like the Crystal Core Special's smaller). Played by `Battle` with the recorded hit frame as the timing input, the HP after each round, the layout and free memory (no unknown word) are the recording's in 3 seeds, and the 45 spell
contexts have no wrong known word. The menu shows "Run" here (Kobolds and Banshee: "Let go") and keeps 4 wrong words: the closing menu's frame-3 remnants of window 2's FT4 prims past the stream, which the two-stage overlay does not draw; `menuFrames: 19` needs the draw index, which for these monsters' rounds (264 / 307 frames, lag frames) is not modelled.
ASK 34: (1) Run or Let go is computed (`VfxHeap.setEncounter`, called by `Battle`): Run iff 60 x the party's level sum / its size < 60 x the enemies' level sum / their count (C division), or the group is the scripted Crystal Core fight (sign bit of the group record's flags); else "Let go" (window 2 = 23 cells). With the party of level sum 282 the Kobolds, Banshee, Clay Doll
and group 9 show "Let go", the Wyvern, the Sirens, Rock Buster and Crystal Core "Run" (the oracles' prompt arenas agree). (2) The Banshee's ring Special is the Siren's machine without wrapper objects: four rings of 32 segments at the actor's (x, y, z - 70) = (-128, 0, -70), the rings after the 48 of the bulk frame; `applySirenRings` takes `n`, `z`, `first` and the camera
(the Banshee's settled camera has rotation (-800, 0, 1024), the Siren's (-800, 0, 864): `BANSHEE_CAMERA`); the first-in-bucket links follow `SirenObjects.bucketHeads` with the party's and the Banshee's body sprites' depths through that camera. The party's bob phase was recorded relative to the bulk frame for the Sirens only, so the buckets a bobbing member can sit in
stay unknown for the Banshee. With the recorded hit frame as the battle's timing input the Banshee's rings reproduce the recorded free memory: no wrong word, 36 unknown words (was 2961), 6362 verified (was 4002); the battle calls the heap 219 ticks before the damage rolls (the rings' buffer parity fixes the frame).
ASK 35: (1) the party's bob is an x-offset curve, not a depth rule: slots 1-6 get dx (16.12 fixed point: 0x1800 0x2ba3 0x3ae9 0x45d2 0x4c5e 0x4e8d 0x4c5f 0x45d4 0x3aec 0x2ba7 0x1805 in frames 0-10 of a 16-frame cycle, 0 in 11-15) added to their formation x, the cycles starting 48 + 16 n ticks after the bulk frame (n = 0..7), and the bucket is the depth of that point
through the camera (`SirenObjects.partyDepth`; it replaces the Siren-only depth rule and unknown buckets of the Banshee: its free memory has 16 unknown words, was 36, 0 wrong). (2) The draw index toggles once per tick and a lag frame repeats it: the next prompt's index is the round's index plus the battle's ticks (`roundEnd({ ticks })`, `Battle` passes them except in Crystal Core's fight, where the recorded
round shapes decide); lag is not predictable, but the battle's ticks are the frames without it. A Siren's turn is one tick short in the battle's model (the accepted 1-tick difference): its rounds add 1 (`roundMoves.parity`). With it the oracles use `menuFrames: 19` and `index` = the recorded F1 draw index of round 1 (Wyvern 1, Kobold and Banshee 0, Siren 1): the Wyvern's menu is exact too (was 4 wrong words). The rings' buffer
is `(idx0 + start + 22 + 127 + 1) % 2` with the heap's start frame (the Banshee's `tick - 218`, the Siren's `tick - 219`).
Window 2 of the Fight menu has 23 text cells with "Let go": the closing menu's frame-3 move of its rows and prims (`MenuClose.frame3(window2)`) is placed by it (before, the 21-cell layout's offsets left an Explosion word unknown in 5 of 9 Kobold contexts: now all five spells are fully known in the 27 Kobold contexts); `heap.uncertainCasts` counts the casts that read an unknown word
(the Wyvern's Wind objects' blocks, 136 / 360 bytes of an undecoded handler, leave five Explosion words unknown).
ASK 36 part 2: the 16 unknown Banshee words were the Special's control blocks, not ring words: the 48-byte block (the four ring headers' pointers, the centre (-128, 0, -70), 70, 2, 0, 0x01000000) and the 20-byte one (its link to the 48-byte block); written after the rings. The Banshee's free memory has 1 unknown word, a pad word the game sets between the first prompt and the confirm of round 1.
Ring blocks keep the words nobody writes: a monster's ring Special's ring blocks (84 / 288 / 384 / 864 / 1152 bytes) are applied with `keep` (the builder sets some bytes of a word, the other bytes are what the memory held, known where the dump or the earlier model knew them), the allocator's rounding pad of each is unknown, and the Special's other blocks (wrapper objects: written by the handler every tick, unmodelled) are
not kept. The Siren round 1: verified 5134 -> 5647 and the partial words 576 -> 69 (the top bytes now known), 0 wrong; the Banshee: verified 6397 -> 7174, and its Black Shadow and Hell casts are never uncertain any more (0 of 18 contexts, was 12). The Soul Eater residual and the particle spells count a top-byte-unknown (partial) word and a word the state knows as known. Measured and not adopted: restoring a rebuilt menu block's words in a round with a move
when no move or cast allocated over it (wrong words: the freed menu is redrawn by other code), and the menu object's gradient words in every round (wrong words in the Kobold oracle).
ASK 36 part 3, the fast party (L-fire: McDohl and Luc act before the monsters): the three oracles are also recorded with it (`oracle_kobold2_fast`, `oracle_banshee_fast`, `oracle_wyvern_fast`, same test, 3 seeds): the arenas at every prompt of rounds 1-3 are as exact as the slow party's (the Kobolds' 45 spell contexts too: no wrong known word); the Banshee's and the Wyvern's spell contexts are not run, since a fast caster delays the monster's start in the cast round
and that round's hit tick is not in the recording.
ASK 36 part 4 / ASK 37, the draw index: the round's frames are the battle's ticks plus a per-monster offset (`ROUND_TICK_OFFSET`: Kobolds, Dwarf, Sirens, Clay Doll 23; Banshee, Wyvern 24; the Clay Doll Special 22), the index toggles once per frame without lag, and the offset's parity decides the next prompt's index (a monster without an entry: index unknown after the round). The Crystal Core's round-shape
tables apply only in its fight (before, an Attack round of another monster took the Crystal Core table's parity, which was right for the Kobolds by chance). The Explosion word that looked like a cursor (0xffa4ff71 / 0xffa2ff6e) is the closing menu's frames 4 and 5 (n = 1: (-146,-94), n = 2: (-143,-92)) at 24K + 60 of each block: which block holds which follows the draw index. A lone enemy's menu text has an odd trailing cell the draw never wrote: it is now written over the previous
menu's word (not after a round with a big block: the Special's loader or rings lie over it), and the unreadable last cell reads as blank, so the names are known from round 2 on and the next prompts' stream is drawn (Banshee menu gap 5400 -> 4000 in seeds 9e and 3c, 5960 in daa where its rings sit under more of the menu). A timed monster's hit tick as a recorded input is in battle ticks: the recorded frame less 2 and the lag frames before it.
ASK 36 part 4, Devil Armor (`ENEMY_MOVE_EVENTS.DEVIL_ARMOR['Multi-hit']`, 62 events, the same in all 36 recorded rounds): the gap from its first allocation to the bulk is 2 ticks, 22 in a fight's first round, 29 for the fast party and 16 in its first round (the tick table's `Fast` / `First` variants by `heap.party` and `roundCount`), and its last six frees come after the menu rebuild's allocations
in the game's frame (`ENEMY_MOVE_LATE`: applied right after the rebuild, which then carves the menu around those blocks). A rebuilt block's first header word is a stale one after a round with a move: unknown. `castAt(tick)` lets a cast see the enemy moves up to its tick (a slow party's cast comes mid-move). Dwarf Lv21 is the generic Attack (a spark on a hit, nothing on a miss), already modelled.
`heap.statusIcon`, called when the battle's reaction roll lands a status; `ENEMY_STATUS_ICON.attackAt` 23): with it the heap's allocations per
round from the battle's own rolls equal the recorded number in all 36 rounds (6 rounds x 3 seeds x 2 parties), icons included (`oracleSiren.test.js`; the one Attack hit icon is L-fire-slow 9e3779b1 round 6).
The agent's best next oracle: Siren Lv53 x2 (9/49/2, group 4), where all five spells' words and the Soul Eater struct depend on the moves (5 distinct sets in 6 contexts).
ASK 39, the windows' prim arrays: each window (0-7) has two 360-byte arrays of nine FT4 prims (one per draw buffer). The build writes the uv words (w3, w5; style A for windows 0-3, B for 4-7; the colours and the high halves of w7 / w9 are stale), the draw of windows 0-2 writes xy (the window rectangle's 9-slice, border 8; window 1's height is 10 x the living enemies) and the links (prim k links to k - 1; prim 0 to the head the window's text left). `menuStream` returns them (`primBuildWords` for the uv words of windows 0-3: windows 4-7 are left unknown, writing them gave 2 wrong Banshee Explosion words); the closing animation does not touch them and a rebuild at the same addresses keeps them. Menu gap per round: Kobold 2000 -> 289, Dwarf 3000 -> 142, Viperman + Delf 2000 -> 557, Devil Armor / Wyvern / Clay Doll ~2700-2900, Banshee 4000 (the popup array, window 6, is not modelled: it holds the closing draw, and a round's own blocks overwrite it in 30 of 216 prompts). The Banshee Explosion is still uncertain in 6 of 9 contexts (words of windows 4-5's arrays that the Banshee's blocks change: not understood, see `project_vfxheap_ask_state`).
Devil Armor casts (2026-11-13, solved over ASK 41-43; all 90 contexts, slow and fast, 3 seeds, have no wrong known word and no uncertain cast): (1) the Devil Armor's round offset is 24 (a round is 181 ticks + 24, the first + 44: even), which fixes the draw index parity; (2) the closing menu runs through menu frame 42 and the round's first frame is frame 43 (`MenuClose.js`: frames 20 / 21 draw the popup cells again, middle row up one pixel, and the cursor's TILE and four lines over them, frames 22-30 nothing, frames 31-42 the popup's closing lines at slot 0); the round start uses frame 42, `closedMenu()` (the recorded preconfirm) frame 19; at the Devil Armor's round-2 first frame (`oracle_devil_f1`, `menuCloseF1.test.js`) both 6000-byte blocks equal the recording word for word; (3) the slow caster's loader buffer (16 KB, a constant image) is allocated 2 frames BEFORE the Multi-hit's last six frees (F182 vs F184) and freed at F195, so it lands 0x148 lower and covers the freed Multi-hit memory: a monster move's `late` frees are applied between a cast's loader allocation and its free (`HeapState.afterLoader`; the rebuild applies them otherwise). The whole-arena ratchet's menu gap is one word more in five Special rounds (0x80188ff8: a guessed word, 0 wrong).
The menu object (12776 bytes, block 41 of the rebuild) in a rebuild without a recorded image (ASK 44): the gradients are never drawn, so its words are residue: object(r + 1) = object(r), then the round's blocks lie over it (payload and free-list headers), then the build writes its own words (ones, 0x30 + rgb, length bytes, header zeros, window pointers). `applyMenuObject` does that: a fully written word is known; a part-written word keeps the earlier object's other bytes when the rebuilt object lies at the old object's address and no block the round allocated covers the word (`HeapModel.allocRanges`); elsewhere it stays unknown. 0 wrong words in the 13 oracle fights' rounds and the Crystal Core ratchet. Menu gap per round: Banshee 4018 -> 3486 (fast 3045), Devil Armor 2918 -> 2374, Viperman + Delf 557 -> 540; Wyvern and Clay Doll hardly move (2650-2730): what is left there is the content of the moves' own blocks (Wyvern's breath objects, Banshee's rings, Siren), which dominate the unknown count (Wyvern 15983 of 15998 words that change under the move's blocks).
ASK 45 (the moves' own blocks): `EnemyMoveWords.js` (generated by `scripts/generateMoveWords.js` from the agent's `ask45_<enemy>_words_v10.json`) lists, per move and allocation, the words the move wrote with one value in every recorded sample (Wyvern's BreathWind / BreathFire, the Clay Doll's Attack, AttackHit and Special, the Devil Armor's Multi-hit: 5000 words); `flushEnemyMoves` makes them known when the move's last group is applied (`applyMoveWords`: a later allocation of the round makes them unknown again, a cast before the move's end does not see them). 0 wrong words in all the oracles; menu gap per round: Clay Doll 2727 -> 1533, Wyvern 2622 -> 1802, Devil Armor 2374 -> 2319. Not in the table: the words that depend on the fight (by_seed / party: the Wind's ribbon packets, the launches' xy: the Attack launch rules of ASK 30 give those), the `stale` ones (the earlier owner's), Viperman + Delf (one combined allocation list: the mapping to the two monsters follows the ASK 38 timing) and the Banshee (its ring words are the ring port's output, already modelled). Viperman + Delf (added): the agent's 52-allocation type is split into the two monsters' lists (Delf's first five triples, Viperman's 116 and five triples, Delf's other five, Delf's spark, Viperman's spark: the ASK 38 order, checked against the recorded size sequence), const words only; menu gap 456 -> 219.
The menu object, carry version (ASK 46, adopted): every word of the gradient area (+0x100..+0x3188, the tail from +0x3188 and +0x30f0 excepted) that the build does not write keeps what the memory held before the rebuild's allocation: a known word stays known, a dump word nothing touched stays as the dump has it; under a block the round allocated (`HeapModel.allocRanges`) only the words of a move table (`moveTableWords`) are carried. The old menu's blocks are read at their frozen F1 state, not the prompt's: `freezeOldMenu` makes unknown the words the closing animation changes between the prompt and the round's first frame (the object's runtime words, the window objects, the highlight text arrays, the cursor block, the popup's prim arrays, window 7's blocks) except under the round's blocks, and not in a round with a recorded Special image. 0 wrong words in all the oracle rounds and the Crystal Core ratchet; menu gap per round: Clay Doll 1533 -> 527, Wyvern 1802 -> 1000, Banshee 3486 -> 2297 (fast 3045 -> 2307), Devil Armor 2319 -> 1142. The frozen state's words that are known and general are written as known: the cursor block over the popup (+0 = 1, +4 = 0x01050100, the rectangle words 0xfff8ffec / 0x000c0028, +32 the popup's window object), the object's +0x10 / +0x14 / +0x18 (0xffffffff, 0, 6), the popup's prim arrays (`popupPrimWords`: the 9-slice of (-16, -14, 32, 28), the chain, link 0 = stream block + 168) and window 2's highlight array B words +0..+8 (0); the window objects' counters are animation values that differ by fight (a Banshee window had 0x09 where the Devil Armor's had 0x0b) and stay unknown. Menu gap then: Banshee 2126 (fast 2208), Clay Doll 446, Wyvern 916, Devil Armor 1027, Viperman + Delf 456, Kobold 203, Dwarf 57. (Carrying without the freeze gave wrong known words in the first rebuild: Banshee 87, Wyvern 6, Devil Armor 3, Clay Doll 2: the old cursor block, popup arrays and the object's +4 / +0x10 / +0x14 / +0x18 at their frozen values.)
Still not generic: the Clay Doll moves themselves (Attack events with ticks, the shadow resource builder, the child's handler 0x8001409c: ASK 20).

Still open here: the other-spell reads (a Hell struct read at a Black Shadow's slot offsets lands on the packets' words: links and
projected points, which need the camera), the Defend round in between (its Attack overwrites part of the struct; the known part is
right but conservative), and Flaming Arrow / Explosion / Thor after a Soul Eater cast.

## 8. Where to read

In `Suikoden-Bizhawk-HUD/notes/` (all `2026-11-0x_vfx_*.md`; the index lists them): `working_protocol`, `findings_index`,
`simulator_status` (newest sections last), `corrections`, `effect_catalogue`, `move_to_effect`, `generic_effects`, `spells_decode` and the
per-spell notes (`spell_thor`, `spell_explosion`, `spell_soul_eater`, `spell_others`), `kill_round`, `menu_draw`, `menu_rebuild`,
`special_*`, `party_actions_code`, `party_actions_events`, `VFX_Pool_Investigation.md`, `simulator_generality_audit`. Data and models in
`enemy_profiles/vfx_effects/` (`*_v10.json`, `spell_*_model.py`), tools in `scripts/heap/` and the Lua recorders (`SpellCastTrace.lua`,
`SpellCastPoison.lua`).

In this repo: `lib/Game/Heap/*.js`, `lib/Game/Magic/SpellRNG/*.js`, `lib/Game/Battle/` (`PartyActions.js`, `EnemyActions.js`, `Battle.js`
call into `VfxHeap`), `scripts/generate*.js` (code that regenerates the data files from the HUD repo), `test/heap/` and `test/fixtures/heap/`
(recorded oracles). Generated data files start with "Generated by scripts/... Do not edit"; change the generator.
