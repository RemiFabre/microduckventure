#!/usr/bin/env bash
# two setups of the ski test, one after the other: node tools/ski/ski_test.mjs for Chromium and WebKit
B="$1"; O="$2"
node tools/ski/ski_test.mjs "$B" "$O" chromium no-preference
node tools/ski/ski_test.mjs "$B" "$O" webkit reduce
