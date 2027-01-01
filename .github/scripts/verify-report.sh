#!/bin/bash
# Tell people how the daily run ended (the Report job in verify.yml):
# a failure opens an issue, or comments on the one that is open, and
# the next run that passes closes it.
set -euo pipefail

TITLE="日次の全スイート検証が失敗している"
export TITLE
issue="$(gh api "repos/$REPO/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" --jq \
    '[.[] | select(.title == env.TITLE and .pull_request == null)][0].number // empty')"

if [ "$RESULT" = success ]; then
    if [ -n "$issue" ]; then
        gh issue close "$issue" --repo "$REPO" --comment "日次の検証が合格しました: $RUN_URL"
    fi
    exit 0
fi

# The results are attached to this run, for each job that failed: a mode,
# or a part of one ("engine-2"). Without them the link has to do.
logs="$(mktemp -d)"
gh run download "$RUN_ID" --repo "$REPO" --pattern 'verify-logs-*' --dir "$logs" || true
failed=""
for dir in "$logs"/verify-logs-*/; do
    [ -d "$dir" ] || continue
    job="$(basename "$dir")"
    job="${job#verify-logs-}"
    file="$(find "$dir" -name "$job.json" | head -n 1)"
    lines="$([ -z "$file" ] || jq -r --arg job "$job" '
        (.stages[] | select(.status == "failed") | "- \($job): ステージ `\(.name)`"),
        (.behavior[] | select(.status == "failed") | "- \($job): スイート `\(.name)`")' \
        "$file" || true)"
    failed+="${lines:-- $job: 結果を読み取れませんでした（時間切れなど）}"$'\n'
done
[ -n "${failed//[[:space:]]/}" ] || failed="失敗したスイートは結果から読み取れませんでした。実行のログを見てください。"
body="$(printf '日次の検証が失敗しました（コミット %s）: %s\n\n%s\n' "$SHA" "$RUN_URL" "$failed")"
if [ -n "$issue" ]; then
    gh issue comment "$issue" --repo "$REPO" --body "$body"
else
    gh issue create --repo "$REPO" --title "$TITLE" --body "$body"
fi
