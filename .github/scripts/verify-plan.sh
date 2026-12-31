#!/bin/bash
# Decide which modes of the server-backed verification a change needs
# (the Plan job in verify.yml).
#
# Writes modes = a JSON array of "skript" / "engine" to $GITHUB_OUTPUT.
#
# On a pull request HEAD is GitHub's merge commit, so HEAD^1..HEAD is
# exactly what merging would change. A run only repeats an earlier one
# unless one of its inputs changed:
#   - the engine jar (engine mode only);
#   - the harness, the behavior suites, the sandbox or the
#     dependencies (both modes);
#   - what the build emits from examples/: .sk files for Skript mode,
#     .ir.json files for engine mode, anything else (resource packs)
#     for both. A change to the library or the samples is judged by
#     building both sides and comparing.
# A path no rule below knows runs both modes, and so does a comparison
# that cannot be made. The daily run is skipped when the last daily run
# that passed was on the same commit; a manual run always runs both.
set -euo pipefail

skript=false
engine=false
compare=false
both() {
    skript=true
    engine=true
}

# Build examples/ of the tree $1 into $2 with the dependencies of this
# checkout (a change to those runs both modes without comparing).
emit() {
    (cd "$1" && node bin/skript-ts.mjs build --src examples --out "$2" >&2)
}

compare_output() {
    local tmp path
    tmp="$(mktemp -d)"
    git worktree add -q --detach "$tmp/base" 'HEAD^1'
    ln -s "$PWD/node_modules" "$tmp/base/node_modules"
    if ! emit "$tmp/base" "$tmp/out-base" || ! emit "$PWD" "$tmp/out-head"; then
        echo "could not build both sides; running both modes"
        both
    else
        # Every emitted file that differs or exists on one side only.
        while IFS= read -r path; do
            [ -n "$path" ] || continue
            cmp -s "$tmp/out-base/$path" "$tmp/out-head/$path" && continue
            echo "emitted output changed: $path"
            case "$path" in
                *.sk.map.json) ;;
                *.sk) skript=true ;;
                *.ir.json) engine=true ;;
                *) both ;;
            esac
        done < <(for out in out-base out-head; do (cd "$tmp/$out" && find . -type f); done | sort -u)
    fi
    git worktree remove --force "$tmp/base"
    rm -rf "$tmp"
}

case "${GITHUB_EVENT_NAME:-}" in
    pull_request)
        # --no-renames lists a moved file under both its old and new path.
        files="$(git diff --name-only --no-renames 'HEAD^1' HEAD)"
        printf 'changed files:\n%s\n' "$files"
        while IFS= read -r file; do
            case "$file" in
                "") ;;
                docs/* | skills/* | tests/* | tools/* | LICENSE | .gitignore) ;;
                engine/tests/* | engine/test.sh) ;;
                engine/*) engine=true ;;
                src/behavior.ts | src/cli.ts | src/cli/* | bin/*) both ;;
                examples/behavior/*) both ;;
                src/* | examples/*) compare=true ;;
                fontchar-registry.json | resourcepack-registry.json) compare=true ;;
                tsconfig.build.json | vite.config.ts) ;;
                .github/workflows/verify.yml | .github/scripts/verify-*) both ;;
                .github/* | .githooks/*) ;;
                */*) both ;;
                *.md) ;;
                *) both ;;
            esac
        done <<<"$files"
        if [ "$compare" = true ] && [ "$skript$engine" != truetrue ]; then
            compare_output
        fi
        ;;
    schedule)
        # Compared by commit, not by age: a delayed or dropped daily
        # run must not let a commit slip through. No answer runs both.
        verified="$(gh run list --workflow verify.yml --event schedule --status success \
            --limit 1 --json headSha --jq '.[0].headSha // ""' || true)"
        echo "last verified: ${verified:-unknown}"
        if [ "$verified" != "$(git rev-parse HEAD)" ]; then
            both
        fi
        ;;
    *) both ;;
esac

modes="$(jq -cn --argjson skript "$skript" --argjson engine "$engine" \
    '[if $skript then "skript" else empty end, if $engine then "engine" else empty end]')"
printf 'modes=%s\n' "$modes" | tee -a "${GITHUB_OUTPUT:-/dev/null}"
