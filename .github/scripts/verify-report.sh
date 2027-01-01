#!/bin/bash
# Tell people how the daily run ended (the Report job in verify.yml):
# a failure opens an issue, or comments on the one that is open, and
# the next run that passes closes it. With PAPER=newer it was a run of
# verify-newer.yml, which has an issue of its own.
set -euo pipefail

if [ "${PAPER:-}" = newer ]; then
    TITLE="新しい Paper での日次の検証が失敗している"
else
    TITLE="日次の全スイート検証が失敗している"
fi
export TITLE
version="$(SANDBOX_PAPER="${PAPER:-}" bash "$(dirname "$0")/verify-sandbox.sh" --version)"
issue="$(gh api "repos/$REPO/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" --jq \
    '[.[] | select(.title == env.TITLE and .pull_request == null)][0].number // empty')"

if [ "$RESULT" = success ]; then
    if [ -n "$issue" ]; then
        gh issue close "$issue" --repo "$REPO" --comment "日次の検証が合格しました: $RUN_URL"
    fi
    exit 0
fi

# What each job came to when it last ran: a mode, or a part of one
# ("engine-2"), or "newer-engine-2" in a run of verify-newer.yml, which
# GitHub lists as "Newer Paper / Verify newer-engine-2". One that was cancelled, or lost its runner, left nothing
# behind but still has to be named, and one that a second attempt passed
# has left its old results.
jobs="$(gh api "repos/$REPO/actions/runs/$RUN_ID/jobs?filter=latest&per_page=100" --jq '
    .jobs[] | select(.conclusion != "success" and .conclusion != "skipped")
    | select(.name | test("^(Newer Paper / )?(Plan verification|Verify (newer-)?(skript|engine)(-[0-9]+)?)$"))
    | [(.name | sub("^(Newer Paper / )?(Verify )?"; "")), .conclusion, .started_at] | @tsv')" || jobs=""
artifacts="$(gh api "repos/$REPO/actions/runs/$RUN_ID/artifacts?per_page=100" --jq \
    '.artifacts[] | [.name, .created_at] | @tsv')" || artifacts=""
logs="$(mktemp -d)"
failed=""
while IFS=$'\t' read -r job conclusion started; do
    [ -n "$job" ] || continue
    lines=""
    # Results from before the job started belong to an earlier attempt.
    if awk -F'\t' -v name="verify-logs-$job" -v started="$started" \
        '$1 == name && $2 >= started { found = 1 } END { exit !found }' <<<"$artifacts" &&
        gh run download "$RUN_ID" --repo "$REPO" --name "verify-logs-$job" --dir "$logs/$job" </dev/null; then
        file="$(find "$logs/$job" -name "$job.json" | head -n 1)"
        lines="$([ -z "$file" ] || jq -r --arg job "$job" '
            (.stages[] | select(.status == "failed") | "- \($job): ステージ `\(.name)`"),
            (.behavior[] | select(.status == "failed") | "- \($job): スイート `\(.name)`")' \
            "$file" || true)"
    fi
    failed+="${lines:-- $job: 結果を読み取れませんでした（$conclusion）}"$'\n'
done <<<"$jobs"
[ -n "${failed//[[:space:]]/}" ] || failed="失敗したスイートは結果から読み取れませんでした。実行のログを見てください。"
body="$(printf '日次の検証が失敗しました（Paper %s、コミット %s）: %s\n\n%s\n' "$version" "$SHA" "$RUN_URL" "$failed")"
if [ -n "$issue" ]; then
    gh issue comment "$issue" --repo "$REPO" --body "$body"
else
    gh issue create --repo "$REPO" --title "$TITLE" --body "$body"
fi
