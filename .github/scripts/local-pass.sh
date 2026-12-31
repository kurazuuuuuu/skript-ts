#!/bin/bash
# Did the gates already pass for this commit on the owner's machine?
#
#   local-pass.sh gate|verify|ai-review SHA
#
# Prints true when the newest commit status local/<name> is a success
# set by the repository owner (.githooks/gate.sh), else false. Setting
# a status needs write access, so a fork cannot forge one; statuses of
# other accounts and of workflows do not count.
set -euo pipefail

result="$(CONTEXT="local/$1" OWNER="${REPO%%/*}" gh api "repos/$REPO/commits/$2/statuses?per_page=100" --jq \
    '[.[] | select(.context == env.CONTEXT and .creator.login == env.OWNER)][0].state == "success"' || echo false)"
[ "$result" = true ] && echo true || echo false
