#!/bin/bash
# Decide which CI jobs a change needs (the Plan job in ci.yml).
#
# Writes test / engine / ai_review = true|false to $GITHUB_OUTPUT.
# `pnpm check` is not planned: it also formats Markdown, YAML and
# tools/, so every change can break it and it always runs.
#
# On a pull request HEAD is GitHub's merge commit, so HEAD^1..HEAD is
# exactly what merging would change. Everything else (push to main)
# runs all jobs, which also fills the caches pull requests read.
# A path no rule below knows runs all jobs, too.
set -euo pipefail

test=false
engine=false
ai_review=false
all() {
    test=true
    engine=true
    ai_review=true
}

if [ "${GITHUB_EVENT_NAME:-}" = pull_request ] && git rev-parse -q --verify 'HEAD^2' >/dev/null; then
    # --no-renames lists a moved file under both its old and new path.
    files="$(git diff --name-only --no-renames 'HEAD^1' HEAD)"
    while IFS= read -r file; do
        case "$file" in
            "") ;;
            tools/ai-review/*) ai_review=true ;;
            docs/* | skills/* | LICENSE) ;;
            .github/ISSUE_TEMPLATE/* | .github/pull_request_template.md | .github/dependabot.yml) ;;
            .github/workflows/audit.yml | .github/workflows/release.yml) ;;
            .github/workflows/ai-review*.yml | .github/scripts/ai-review-*.sh) ;;
            .githooks/* | .github/scripts/local-*) test=true ;;
            .github/scripts/verify-*.ts | .github/scripts/verify-report.sh) test=true ;;
            engine/*) engine=true && test=true ;;
            src/* | tests/* | examples/* | bin/*) test=true ;;
            fontchar-registry.json | resourcepack-registry.json) test=true ;;
            tsconfig.json | tsconfig.build.json | vite.config.ts) test=true ;;
            pnpm-lock.yaml | pnpm-workspace.yaml) test=true ;;
            */*) all ;;
            *.md) ;;
            *) all ;;
        esac
    done <<<"$files"
    printf 'changed files:\n%s\n' "$files"
else
    all
fi

# The harness is its own package and may not be in the tree.
if [ ! -f tools/ai-review/package.json ]; then
    ai_review=false
fi

printf 'test=%s\nengine=%s\nai_review=%s\n' "$test" "$engine" "$ai_review" |
    tee -a "${GITHUB_OUTPUT:-/dev/null}"
