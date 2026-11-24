#!/bin/zsh
# The oracle-package pipeline of ASK 140 (README 7d.1i, COVERAGE_PLAN.md), the two halves of it:
#   scripts/importPackage.sh import <package> <ENEMY,ENEMY,...> <F1 idx of round 1> "<label>"
#       register the package (one enemy key per combatant; the F1 idx is the "F1 idx N" line under round 1 in the rounds file, not the ROUND header's), regenerate the move events and words
#       from the agent's files (the root and the ask<N> batch directories merged, a later batch's package of the same name replacing an earlier one), tighten the gap ceilings and run the package's oracle tests. Look at the failures before going on (the recorded
#       rounds against the simulator's: `SPLIT` / `RENAME` / `EXCLUDE` in generateMoveEvents.js, a battle-logic difference, a word calibrateMoveWords.mjs drops).
#   scripts/importPackage.sh finish "<commit subject>" "<commit body>"
#       the coverage reports and baseline, tsc, the full suite, prettier; commits only when the suite and prettier are clean. (Never pushes.)
# SUIKODEN_HUD overrides the sibling repository's place (scripts/hud.js).
set -u -o pipefail
cd "${0:A:h}/.."
HUD="${SUIKODEN_HUD:-$PWD/../Suikoden-Bizhawk-HUD}"
R="$HUD/enemy_profiles/vfx_effects"
# (the commit's co-author line; override with CO_AUTHOR="Name <address>")
CO_AUTHOR="${CO_AUTHOR:-Claude Sonnet 5.5 <noreply@anthropic.com>}"

# step <lines> <command...>: run a command, print the last <lines> of its output, and stop the whole script when it fails (a pipe into `tail` would hide the failure)
step() {
  local keep="$1" out
  shift
  out="$("$@" 2>&1)" || { echo "$out"; echo "FAILED: $*"; exit 1; }
  [[ -n "$out" ]] && echo "$out" | tail -n "$keep"
  return 0
}

case "${1:-}" in
import)
  [[ $# -eq 5 ]] || { echo "usage: $0 import <package> <ENEMY,ENEMY,...> <F1 idx> \"<label>\""; exit 2; }
  MERGED="$(mktemp -d)"
  setopt null_glob
  # (the root files, then the batches' directories ask14x in order: a later batch's package of the same name replaces an earlier one)
  for f in "$R"/ask47_*.json "$R"/ask45_*_words_v10.json "$R"/ask[0-9]*/ask47_*.json "$R"/ask[0-9]*/ask45_*_words_v10.json; do ln -sf "$f" "$MERGED/"; done
  step 1 node scripts/generateMoveEvents.js "$MERGED"
  step 0 npx prettier --write lib/Game/Heap/GeneratedMoveEvents.js
  step 1 node scripts/generateMoveWords.js "$MERGED"
  step 0 npx prettier --write lib/Game/Heap/EnemyMoveWords.js
  step 2 node scripts/importOracle.js --from "$R/oracle_gen" --name "$2" --enemies "$3" --index "$4" --label "$5" --casts 1,2,3 --parties slow,fast
  step 1 node scripts/exportDrawIndices.js
  step 0 npx prettier --write test/fixtures/heap/tables/oracles.json test/fixtures/heap/tables/drawIndices.json
  step 20 node scripts/tightenOracleGaps.mjs "$2"
  step 0 npx prettier --write test/fixtures/heap/tables/oracles.json
  # (the package's oracles by name, not by a pattern of the label: a label with parentheses is a regular expression that matches nothing, and nothing run looks like all green)
  OUT="$(ORACLE_NAME="$2" node --test test/heap/oracleGenerality.test.js 2>&1)"
  echo "$OUT" | grep -q "matches no registered oracle" && { echo "NO TESTS RAN: $2 is not a registered oracle name (importOracle did not register it?)"; rm -rf "$MERGED"; exit 1; }
  echo "$OUT" | grep -E "^ℹ (tests|pass|fail)|^\s+✖" | head -8
  rm -rf "$MERGED"
  ;;
finish)
  [[ $# -eq 3 ]] || { echo "usage: $0 finish \"<commit subject>\" \"<commit body>\""; exit 2; }
  step 1 node --max-old-space-size=12000 scripts/castCoverage.js
  step 0 node scripts/heapCoverage.js
  step 0 npx prettier --write lib/Game/Heap/COVERAGE.md scripts/data/moveWordDrops.json
  step 1 node scripts/updateCoverageBaseline.js
  step 5 npx tsc --noEmit -p .
  RESULT="$(node --test "test/**/*.test.js" 2>&1 | grep -E "^ℹ (tests|pass|fail)|^\s+✖" | head -6)"
  echo "$RESULT"
  echo "$RESULT" | grep -qE "^ℹ tests [1-9]" && echo "$RESULT" | grep -q "^ℹ fail 0" || { echo "SUITE NOT GREEN: not committing"; exit 1; }
  sed -n 5,6p lib/Game/Heap/COVERAGE.md | cut -c1-120
  npx prettier --check . 2>&1 | tail -1 | grep -q "All matched" || { echo "PRETTIER: not committing"; exit 1; }
  # (only what the pipeline writes: lib, scripts and test; anything else that changed is left out, and listed)
  git add -A -- lib scripts test
  git commit -q -m "$2" -m "$3" -m "Co-Authored-By: $CO_AUTHOR" && git log --oneline -1
  [[ -z "$(git status --short)" ]] || { echo "not committed (outside lib, scripts, test):"; git status --short; }
  ;;
*)
  echo "usage: $0 import|finish ..."; exit 2
  ;;
esac
