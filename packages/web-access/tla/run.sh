#!/usr/bin/env bash
# Model-checks ProviderFailover.tla (routing/run.ts + routing/cooldowns.ts) in each MODE.
# Not package code and not published. Needs Java 11+ and tla2tools.jar
# (TLA_JAR, default ~/.cache/tla/tla2tools-1.7.4.jar).
# Every invariant runs on its own: TLC stops at the first one it finds broken.
set -u
cd "$(dirname "$0")"
JAR="${TLA_JAR:-$HOME/.cache/tla/tla2tools-1.7.4.jar}"
OUT="${TLA_OUT:-/private/tmp/web-access-tla}"
mkdir -p "$OUT"
INVARIANTS="${TLA_INVARIANTS:-LastAlwaysTried RouteOrder StopsStop ResultMatches CooldownNamesRefused NoWrongSkip NoLostUpdate}"
# check <mode> <invariant|PROPERTY:name>
check() {
  local mode=$1 what=$2 name="ProviderFailover-$1-${2#PROPERTY:}"
  {
    echo "SPECIFICATION Spec"
    echo "CONSTANTS"
    echo "  Procs = {${TLA_PROCS:-p1, p2}}"
    echo "  MaxReq = ${TLA_REQ:-2}"
    echo "  MaxTime = ${TLA_TIME:-3}"
    echo "  MaxRotations = ${TLA_ROT:-2}"
    echo "  MODE = \"$mode\""
    echo "VIEW View"
    echo "INVARIANT TypeOK"
    # Symmetry is unsound for liveness, so it is only used for invariants.
    if [[ $what == PROPERTY:* ]]; then echo "PROPERTY ${what#PROPERTY:}"; else echo "SYMMETRY Sym"; echo "INVARIANT $what"; fi
  } > "$OUT/$name.cfg"
  rm -rf "$OUT/states-$name"
  java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers "${TLA_WORKERS:-4}" -deadlock -metadir "$OUT/states-$name" \
    -config "$OUT/$name.cfg" ProviderFailover > "$OUT/$name.out" 2>&1
  local verdict states
  verdict=$(grep -oE "Invariant [A-Za-z]+ is violated|Temporal properties were violated|Model checking completed. No error|Error: .*" "$OUT/$name.out" | head -1)
  states=$(grep -E "distinct states found" "$OUT/$name.out" | tail -1 | sed -E 's/.* ([0-9,]+) distinct states found.*/\1 distinct/')
  echo "$mode ${what#PROPERTY:}: ${verdict:-?} ($states)"
}
for mode in ${TLA_MODES:-fixed preRead skipLast postRead}; do
  for inv in $INVARIANTS; do check "$mode" "$inv"; done
  [[ -n "${TLA_LIVENESS-1}" ]] && check "$mode" "PROPERTY:Terminates"
done
