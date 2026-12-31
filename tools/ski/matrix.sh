#!/usr/bin/env bash
# the ski test in six setups (Chromium and WebKit, reduced motion on and off, two phones): bash tools/ski/matrix.sh <build> <out>
B="$1"; O="$2"; fails=0
for setup in "chromium no-preference" "chromium reduce" "webkit no-preference" "webkit reduce" "chromium no-preference phone" "webkit reduce phone"; do
  node tools/ski/ski_test.mjs "$B" "$O" $setup | tail -3 || fails=$((fails + 1))
done
echo "matrix done, failed setups: $fails"
