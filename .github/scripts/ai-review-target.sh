#!/bin/bash
# Decide which pull request the AI review should judge (the Target job
# in ai-review.yml). Holds no secret and reads no pull request code.
#
# Writes pr / sha to $GITHUB_OUTPUT when there is one to judge and marks
# that commit `ai-review` pending. Without outputs the review job, which
# holds the secret, is skipped. It is skipped without a status when the
# pull request is closed, targets another branch, or has moved on to a
# newer commit (whose own CI run comes here again), and with the status
# failure when CI did not succeed or the pull request is from a fork.
#
# Forks are judged only by hand, for the exact commit a person looked
# at. A pull request whose head repository is gone counts as a fork.
set -euo pipefail

status() {
    gh api --silent "repos/$REPO/statuses/$sha" -f context=ai-review \
        -f state="$1" -f description="$2" -f target_url="$RUN_URL"
}

fail() {
    echo "::error::$1"
    exit 1
}

# number, head commit, and whether the head is this repository
row='"\(.number) \(.head.sha) \(.head.repo.id == (env.REPO_ID | tonumber))"'

if [ "$EVENT" = workflow_dispatch ]; then
    [[ "$PR_INPUT" =~ ^[1-9][0-9]*$ ]] || fail "not a pull request number"
    found="$(gh api "repos/$REPO/pulls/$PR_INPUT" --jq \
        "select(.state == \"open\" and .base.ref == env.DEFAULT_BRANCH) | $row")"
else
    # workflow_run.pull_requests is empty for forks, so go by the commit
    # CI ran on. A fork can open a pull request for a commit of this
    # repository, so the head repository has to match as well.
    found="$(gh api --paginate "repos/$REPO/pulls?state=open&base=$DEFAULT_BRANCH&per_page=100" --jq \
        ".[] | select(.head.sha == env.HEAD_SHA)
             | select(.head.repo == null or (.head.repo.id | tostring) == env.HEAD_REPO_ID)
             | $row")"
fi

if [ -z "$found" ]; then
    echo "no open pull request to judge"
    exit 0
fi
read -r pr sha same_repo <<<"$found"

if [ "$EVENT" = workflow_dispatch ]; then
    # CI is not checked: a person asked, and CI Gate is required anyway.
    if [ -n "$SHA_INPUT" ] && [ "$SHA_INPUT" != "$sha" ]; then
        fail "the head of #$pr is $sha, not the given commit"
    fi
    if [ "$same_repo" != true ] && [ -z "$SHA_INPUT" ]; then
        fail "#$pr is from a fork: give the full commit SHA you looked at"
    fi
elif [ "$same_repo" != true ]; then
    status failure "fork の PR は自動では判定しない。メンテナーの手動判定が要る"
    echo "#$pr is from a fork"
    exit 0
elif [ "$CI_CONCLUSION" != success ]; then
    status failure "CI が成功していないので判定しない ($CI_CONCLUSION)"
    echo "#$pr: CI ended as $CI_CONCLUSION"
    exit 0
fi

# Judged without a Crit on the owner's machine (.githooks/gate.sh):
# relay that, except where a person has to look or asked for a hold.
if [ "$EVENT" != workflow_dispatch ] &&
    [ "$(bash .github/scripts/local-pass.sh ai-review "$sha")" = true ]; then
    held="$(gh api "repos/$REPO/pulls/$pr" --jq 'any(.labels[]; .name == "no-auto-merge")')"
    if [ "$held" = false ] &&
        gh api --paginate "repos/$REPO/pulls/$pr/files?per_page=100" --jq '.[] | .filename, .previous_filename // empty' |
        node .github/scripts/needs-human.ts; then
        status success "オーナーの手元の判定で Crit なし"
        echo "#$pr: judged locally"
        exit 0
    fi
fi

status pending "AI レビューの開始待ち"
printf 'pr=%s\nsha=%s\n' "$pr" "$sha" | tee -a "$GITHUB_OUTPUT"
