#!/bin/bash
# Fetch how long each suite took in the last run on main that measured it,
# for verify-split.ts:
#
#   verify-times.sh DIR
#
# The times only help to divide the suites evenly. Without them the run
# is as complete, so this never fails.
set -uo pipefail

mkdir -p "$1"
# Nobody but this repository starts these events, whatever a fork calls
# its branch. A daily run that had nothing to do left no results.
runs="$(gh api "repos/$REPO/actions/workflows/verify.yml/runs?branch=main&status=completed&per_page=50" --jq \
    '[.workflow_runs[] | select(.event == "schedule" or .event == "workflow_dispatch") | .id][:5][]')" || runs=""
for run in $runs; do
    if gh run download "$run" --repo "$REPO" --pattern 'verify-results-*' --dir "$1"; then
        echo "times: run $run"
        exit 0
    fi
done
echo "times: none measured yet"
