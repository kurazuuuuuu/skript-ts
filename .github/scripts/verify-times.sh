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
# Looked up by the name of the results: there can be any number of daily
# runs in between that had nothing to do. Pull requests leave none, and a
# fork may call its branch main, but not be this repository.
runs="$(for name in engine-1 engine; do
    gh api "repos/$REPO/actions/artifacts?name=verify-results-$name&per_page=100" --jq \
        '[.artifacts[] | select(.expired | not) | .workflow_run
          | select(.head_branch == "main" and .head_repository_id == .repository_id) | .id][:3][]'
done)" || runs=""
for run in $runs; do
    if gh run download "$run" --repo "$REPO" --pattern 'verify-results-*' --dir "$1"; then
        echo "times: run $run"
        exit 0
    fi
done
echo "times: none measured yet"
