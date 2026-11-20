#!/bin/zsh
# The oracle-package pipeline of ASK 140 (README 7d.1i, COVERAGE_PLAN.md), the two halves of it:
#   scripts/importPackage.sh import <package> <ENEMY,ENEMY,...> <F1 idx of round 1> "<label>"
#       register the package (one enemy key per combatant; the F1 idx is the "F1 idx N" line under round 1 in the rounds file, not the ROUND header's), regenerate the move events and words
#       from the agent's files (the root and ask140 directories merged), tighten the gap ceilings and run the package's oracle tests. Look at the failures before going on (the recorded
#       rounds against the simulator's: `SPLIT` / `RENAME` / `EXCLUDE` in generateMoveEvents.js, a battle-logic difference, a word calibrateMoveWords.mjs drops).
#   scripts/importPackage.sh finish "<commit subject>" "<commit body>"
#       the coverage reports and baseline, tsc, the full suite, prettier; commits only when the suite and prettier are clean. (Never pushes.)
# SUIKODEN_HUD overrides the sibling repository's place (scripts/hud.js).
set -u
cd "${0:A:h}/.."
HUD="${SUIKODEN_HUD:-$PWD/../Suikoden-Bizhawk-HUD}"
R="$HUD/enemy_profiles/vfx_effects"

case "${1:-}" in
import)
  [[ $# -eq 5 ]] || { echo "usage: $0 import <package> <ENEMY,ENEMY,...> <F1 idx> \"<label>\""; exit 2; }
  MERGED="$(mktemp -d)"
  setopt null_glob
  # (the root files, then the batches' directories ask14x in order: a later batch's package of the same name replaces an earlier one)
  for f in "$R"/ask47_*.json "$R"/ask45_*_words_v10.json "$R"/ask14[0-9]/ask47_*.json "$R"/ask14[0-9]/ask45_*_words_v10.json; do ln -sf "$f" "$MERGED/"; done
  node scripts/generateMoveEvents.js "$MERGED" 2>&1 | tail -1
  npx prettier --write lib/Game/Heap/GeneratedMoveEvents.js >/dev/null 2>&1
  node scripts/generateMoveWords.js "$MERGED" 2>&1 | tail -1
  npx prettier --write lib/Game/Heap/EnemyMoveWords.js >/dev/null 2>&1
  node scripts/importOracle.js --from "$R/oracle_gen" --name "$2" --enemies "$3" --index "$4" --label "$5" --casts 1,2,3 --parties slow,fast 2>&1 | tail -2
  node scripts/exportDrawIndices.js 2>&1 | tail -1
  npx prettier --write test/fixtures/heap/tables/oracles.json test/fixtures/heap/tables/drawIndices.json >/dev/null 2>&1
  node scripts/tightenOracleGaps.mjs "$2" 2>&1
  npx prettier --write test/fixtures/heap/tables/oracles.json >/dev/null 2>&1
  node --test --test-name-pattern="$5" test/heap/oracleGenerality.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)|^\s+✖" | head -8
  rm -rf "$MERGED"
  ;;
finish)
  [[ $# -eq 3 ]] || { echo "usage: $0 finish \"<commit subject>\" \"<commit body>\""; exit 2; }
  node scripts/castCoverage.js 2>&1 | tail -1
  node scripts/heapCoverage.js >/dev/null 2>&1
  npx prettier --write lib/Game/Heap/COVERAGE.md scripts/data/moveWordDrops.json >/dev/null 2>&1
  node scripts/updateCoverageBaseline.js 2>&1 | tail -1
  npx tsc --noEmit -p . 2>&1 | head -3
  RESULT="$(node --test "test/**/*.test.js" 2>&1 | grep -E "^ℹ (tests|pass|fail)|^\s+✖" | head -6)"
  echo "$RESULT"
  echo "$RESULT" | grep -q "^ℹ fail 0" || { echo "SUITE NOT GREEN: not committing"; exit 1; }
  sed -n 5,6p lib/Game/Heap/COVERAGE.md | cut -c1-120
  npx prettier --check . 2>&1 | tail -1 | grep -q "All matched" || { echo "PRETTIER: not committing"; exit 1; }
  git add -A && git commit -q -m "$2" -m "$3" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" && git log --oneline -1
  ;;
*)
  echo "usage: $0 import|finish ..."; exit 2
  ;;
esac
