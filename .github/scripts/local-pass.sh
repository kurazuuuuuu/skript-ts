#!/bin/bash
# Did the gates already pass for this change on the owner's machine?
#
#   local-pass.sh gate|verify SHA
#
# HEAD has to be the merge commit under test, which merges SHA into
# main. Prints true when the newest commit status local/<name> on SHA is
# a success for that very main, set by the repository owner
# (.githooks/gate.sh), else false. Setting a status needs write access,
# so a fork cannot forge one; statuses of other accounts and of
# workflows do not count.
set -euo pipefail

BASE="$(git rev-parse -q --verify 'HEAD^1' || true)"
if [ -z "$BASE" ] || [ "$(git rev-parse -q --verify 'HEAD^2' || true)" != "$2" ]; then
    echo false
    exit 0
fi
export BASE
result="$(CONTEXT="local/$1" OWNER="${REPO%%/*}" gh api "repos/$REPO/commits/$2/statuses?per_page=100" --jq \
    '[.[] | select(.context == env.CONTEXT and .creator.login == env.OWNER)][0]
     | .state == "success" and ((.description // "") | startswith("base \(env.BASE) "))' || echo false)"
[ "$result" = true ] && echo true || echo false
