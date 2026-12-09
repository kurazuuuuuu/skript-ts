#!/bin/bash
# Decide which pull request the AI review should judge (the Target job
# in ai-review.yml). Holds no secret and reads no pull request code.
#
# Writes pr / sha to $GITHUB_OUTPUT when there is one to judge and marks
# that commit `ai-review` pending. Without outputs the review job is
# skipped: the pull request is closed, targets another branch, or has
# moved on to a newer commit whose own CI run will trigger a review.
# When CI did not succeed the status becomes failure, never success.
set -euo pipefail

status() {
    gh api --silent "repos/$REPO/statuses/$sha" -f context=ai-review \
        -f state="$1" -f description="$2" -f target_url="$RUN_URL"
}

if [ "$EVENT" = workflow_dispatch ]; then
    if ! [[ "$PR_INPUT" =~ ^[1-9][0-9]*$ ]]; then
        echo "::error::not a pull request number"
        exit 1
    fi
    CI_CONCLUSION=success # asked for by hand; CI Gate is required separately
    found="$(gh api "repos/$REPO/pulls/$PR_INPUT" --jq \
        'select(.state == "open" and .base.ref == env.DEFAULT_BRANCH) | "\(.number) \(.head.sha)"')"
else
    # workflow_run.pull_requests is empty for forks, so look the pull
    # request up by its head branch. The commit must still be its head.
    found="$(gh api --method GET "repos/$REPO/pulls" -f state=open \
        -f base="$DEFAULT_BRANCH" -f head="$HEAD_OWNER:$HEAD_BRANCH" --jq \
        '[.[] | select(.head.sha == env.HEAD_SHA)][0] // empty | "\(.number) \(.head.sha)"')"
fi

if [ -z "$found" ]; then
    echo "no open pull request to judge"
    exit 0
fi
read -r pr sha <<<"$found"

if [ "$CI_CONCLUSION" != success ]; then
    status failure "CI が成功していないので判定しない ($CI_CONCLUSION)"
    echo "#$pr: CI ended as $CI_CONCLUSION"
    exit 0
fi

status pending "AI レビューの開始待ち"
printf 'pr=%s\nsha=%s\n' "$pr" "$sha" | tee -a "$GITHUB_OUTPUT"
