#!/bin/bash
# Install the pre-push hook for this clone and its worktrees:
#
#   git fetch origin main && git show origin/main:.githooks/install.sh | bash
#
# The hook goes into the shared .git/hooks and runs the scripts of
# origin/main, never those of the checked-out tree. `core.hooksPath
# .githooks` would do that: checking out a stranger's branch then runs
# the hooks it brings, with your rights.
set -euo pipefail

mark="skript-ts pre-push hook, written by .githooks/install.sh"

if path="$(git config --get core.hooksPath)"; then
    echo "core.hooksPath is set ($path), so git ignores .git/hooks. Unset it first:" >&2
    echo "  git config --unset core.hooksPath" >&2
    exit 1
fi
hooks="$(git rev-parse --path-format=absolute --git-common-dir)/hooks"
hook="$hooks/pre-push"
if { [ -e "$hook" ] || [ -L "$hook" ]; } && ! grep -qsF "$mark" "$hook"; then
    echo "$hook exists and is not ours; left alone" >&2
    exit 1
fi

mkdir -p "$hooks"
cat >"$hook.new" <<HOOK
#!/bin/bash
# $mark
HOOK
cat >>"$hook.new" <<'HOOK'
set -euo pipefail
main=refs/remotes/origin/main
git fetch -q origin "+refs/heads/main:$main" </dev/null || echo "pre-push: using the origin/main fetched last" >&2
git cat-file -e "$main:.githooks/pre-push" 2>/dev/null || exit 0
scripts="$(mktemp -d)"
trap 'rm -rf "$scripts"' EXIT
git archive "$main" </dev/null | tar -x -C "$scripts"
bash "$scripts/.githooks/pre-push" "$@"
HOOK
chmod +x "$hook.new"
mv "$hook.new" "$hook"
echo "installed $hook"
