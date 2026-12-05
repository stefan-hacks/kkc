#!/bin/sh
# Validate every sample config (and regenerated copies) with the real kanata binary.
# Usage: KANATA=/path/to/kanata sh tools/check-kanata.sh   (defaults to `kanata` in PATH)
K="${KANATA:-kanata}"; cd "$(dirname "$0")/.." || exit 1; rc=0
for f in sample-configs/*.kbd; do
  if "$K" --cfg "$f" --check >/dev/null 2>&1; then echo "ok   $f"; else echo "FAIL $f"; "$K" --cfg "$f" --check 2>&1 | tail -5; rc=1; fi
done
exit $rc
