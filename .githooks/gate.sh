#!/bin/bash
# Run on this machine what CI and the AI review would run for a pull
# request, and record each pass as a commit status on GitHub:
#
#   local/gate       the jobs ci.yml plans for the change
#   local/verify     the suites verify.yml plans for it, only when they
#                    are few: git holds the connection to GitHub open
#                    during the hook, and GitHub closes it after 6 minutes
#   local/ai-review  tools/ai-review found nothing to post (Crit, Major,
#                    Minor) for the title and body named by a hash
#
# The workflows accept a status its owner set (local-pass.sh) instead of
# running the same thing again. Without one they run as usual.
#
#   gate.sh [SHA] [--remote NAME] [--branch NAME] [--body-file FILE]
#
# The hook that install.sh sets up runs a copy of this from origin/main.
# Whatever decides on a pass comes from that copy ($scripts); from the
# commit under test comes only what the tests consist of.
#
# Like CI, this tests the commit merged into origin/main, in a checkout
# of its own, so uncommitted changes neither count nor get in the way.
# The AI review reads the title and body of the pull request: $PR_TITLE,
# and --body-file or $PR_BODY_FILE, else those of the open pull request of
# the branch. Without a body it is left to GitHub, which also judges again
# when title or body turn out different (local-review.ts). A commit that
# passed is not tested again until main moves.
#
# Exit code: 0 passed (or nothing to do), 1 failed.
set -euo pipefail

# git sets these for hooks; they would redirect the commands below.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX
# No git command here runs a hook, least of all one of the commit.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null

scripts="$(cd "$(dirname "$0")/.." && pwd)"

sha=HEAD
remote=origin
branch=""
body_file="${PR_BODY_FILE:-}"
while [ $# -gt 0 ]; do
    case "$1" in
        --remote) remote="$2" && shift 2 ;;
        --branch) branch="$2" && shift 2 ;;
        --body-file) body_file="$2" && shift 2 ;;
        *) sha="$1" && shift ;;
    esac
done
sha="$(git rev-parse --verify "$sha^{commit}")"
branch="${branch:-$(git branch --show-current)}"
log() { echo "gate: $*" >&2; }
if [ -n "$body_file" ] && { [ ! -r "$body_file" ] || [ -d "$body_file" ]; }; then
    log "cannot read the pull request body $body_file (looked from $PWD)"
    exit 1
fi
if [ -n "$body_file" ]; then body_file="$(cd "$(dirname "$body_file")" && pwd)/$(basename "$body_file")"; fi

started=$SECONDS
repo="$(gh repo view "$(git remote get-url "$remote" 2>/dev/null || echo "$remote")" --json nameWithOwner --jq .nameWithOwner)"
cache="${SKRIPT_TS_GATE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/skript-ts-gate}"
tree="$cache/tree"
logs="$cache/logs"
mkdir -p "$cache/passed" "$logs"

# One run at a time: they share the checkout, the servers and the ports.
# The lock is a link to the pid, so there is none without a pid.
lock="$cache/lock.pid"
until ln -sn $$ "$lock" 2>/dev/null; do
    holder="$(readlink "$lock" || true)"
    if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then
        rm -f "$lock"
        continue
    fi
    log "waiting for another run (pid ${holder:-?})"
    sleep 10
done
gate_ref=""
# A process and everything it started (the CLI, its servers).
tree_of() {
    local child
    for child in $(pgrep -P "$1" || true); do tree_of "$child"; done
    echo "$1"
}
# Leave no server behind: Paper hangs when it is told to stop while it
# starts, so what is still there after a while is killed. Only then
# release the lock, so that the next run finds the ports and worlds free.
cleanup() {
    local job pid running
    running="$(for job in $(jobs -p); do tree_of "$job"; done)"
    for pid in $running; do kill "$pid" 2>/dev/null || true; done
    for _ in $(seq 20); do
        running="$(for pid in $running; do if kill -0 "$pid" 2>/dev/null; then echo "$pid"; fi; done)"
        [ -n "$running" ] || break
        sleep 0.5
    done
    for pid in $running; do kill -9 "$pid" 2>/dev/null || true; done
    if [ -n "$gate_ref" ]; then git push -q "$remote" ":$gate_ref" || true; fi
    rm -f "$lock"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

# --- the merge commit GitHub would test ---------------------------------
git fetch -q "$remote" main
base="$(git rev-parse FETCH_HEAD)"
if git merge-base --is-ancestor "$sha" "$base"; then
    log "nothing to test: already in main"
    exit 0
fi
# A pass holds for this commit on this main.
pass="$cache/passed/$sha-$base"
passed() { [ -f "$pass.$1" ]; }
if passed gate && passed verify && passed ai-review; then
    log "$sha already passed on main $base"
    exit 0
fi
if [ "$(git -C "$tree" rev-parse --git-common-dir 2>/dev/null || true)" != "$(cd "$(git rev-parse --git-common-dir)" && pwd)" ]; then
    rm -rf "$tree"
    git worktree prune
    git worktree add -q --detach "$tree" "$base"
fi
git -C "$tree" merge --abort 2>/dev/null || true
git -C "$tree" checkout -q --force --detach "$base"
# As empty as the checkout CI gets. What an earlier commit built must not
# be there: the CLI prefers dist/, and some suites read build/. Only the
# downloaded libraries stay; fetch-libs.sh verifies them.
git -C "$tree" clean -ffdxq -e '/engine/libs/*.jar'
if ! git -C "$tree" -c commit.gpgsign=false merge -q --no-ff -m "gate: $sha" "$sha" >"$logs/merge.log" 2>&1; then
    cat "$logs/merge.log" >&2
    if [ -n "$(git -C "$tree" ls-files --unmerged)" ]; then
        log "conflicts with main; merge main first"
    else
        log "could not merge the commit into main for the test, though nothing conflicts (see above)"
    fi
    exit 1
fi
cd "$tree"
# build.sh refuses a library that is no longer listed.
for jar in engine/libs/*.jar; do
    [ -f "$jar.sha512" ] || rm -f "$jar"
done

# --- plan, with the scripts CI uses ------------------------------------
stop() {
    if [ -f "$logs/$1.log" ]; then tail -n 20 "$logs/$1.log" >&2; fi
    log "$2 (log: $logs/$1.log)"
    exit 1
}
plan="$(mktemp)"
GITHUB_EVENT_NAME=pull_request GITHUB_OUTPUT="$plan" bash "$scripts/.github/scripts/ci-plan.sh" >"$logs/plan.log" 2>&1 ||
    stop plan "could not plan the checks"
pnpm install --frozen-lockfile >"$logs/install.log" 2>&1 || { cat "$logs/install.log" >&2 && exit 1; }
GITHUB_EVENT_NAME=pull_request GITHUB_OUTPUT="$plan" node "$scripts/.github/scripts/verify-plan.ts" >"$logs/verify-plan.log" 2>&1 ||
    stop verify-plan "could not plan the server verification"
for job in test engine ai_review; do
    grep -Eq "^$job=(true|false)$" "$plan" || stop plan "the plan does not say whether to run $job"
done
# "<mode>=<suites>" for each planned mode, then "ok". Without that last
# line the plan was not read, which must not pass for "nothing to run".
modes="$(sed -n 's/^plan=//p' "$plan" | jq -r '
    if type == "array" and all(.[]; (.mode | IN("skript", "engine")) and (.suites | type == "string"))
    then (.[] | "\(.mode)=\(.suites)"), "ok" else error("not a plan") end' 2>>"$logs/verify-plan.log")" || modes=""
[ "$(tail -n 1 <<<"$modes")" = ok ] || stop verify-plan "could not read the plan of the server verification"
planned() { grep -q "^$1=true$" "$plan"; }
# The --suites argument for a mode; fails when the mode is not planned.
suites() {
    grep -q "^$1=" <<<"$modes" && sed -n "s/^$1=//p" <<<"$modes"
}
log "$(grep -E '^(skript|engine): ' "$logs/verify-plan.log" | paste -sd ';' - | sed 's/;/; /g') (reasons: $logs/verify-plan.log)"

names=()
pids=()
# Run a command in the background with its output in a log. Never call
# this as part of `if`, `&&` or `||`: that would turn off `set -e` in it.
start() {
    local name="$1"
    shift
    log "$name ..."
    ("$@") >"$logs/$name.log" 2>&1 &
    names+=("$name")
    pids+=($!)
}
# Wait for everything started; show the log of what failed.
finish() {
    local i failed=0
    for i in "${!pids[@]}"; do
        if wait "${pids[$i]}"; then
            log "${names[$i]}: passed"
        else
            failed=1
            tail -n 60 "$logs/${names[$i]}.log" >&2
            log "${names[$i]}: FAILED (log: $logs/${names[$i]}.log)"
            if grep -q EADDRINUSE "$logs/${names[$i]}.log"; then
                log "a port was in use: another verify runs on this machine? Push again after it"
            fi
        fi
    done
    names=()
    pids=()
    return $failed
}

# An early warning only: CI repeats it, because the tests of the sandbox
# need Linux.
run_harness() {
    pnpm --dir tools/ai-review typecheck
    pnpm --dir tools/ai-review test
}
run_engine_jar() {
    sh engine/fetch-libs.sh
    sh engine/build.sh
    sh engine/test.sh
}
# Each mode has a server directory and a port of its own. Like in CI, the
# server is new and the output goes to build/, where some suites look for
# the pack; only what verify-sandbox.sh and Paper download stays.
run_verify() {
    local name="$1" port="$2" args=(--suites "$3") server="$cache/server-$1"
    rm -rf build
    mkdir -p "$server/plugins"
    find "$server" -mindepth 1 -maxdepth 1 ! -name paper.jar ! -name plugins \
        ! -name cache ! -name libraries ! -name versions -exec rm -rf {} +
    find "$server/plugins" -mindepth 1 -maxdepth 1 ! -name 'Skript.jar*' -exec rm -rf {} +
    SANDBOX_DIR="$server" SANDBOX_PORT="$port" bash .github/scripts/verify-sandbox.sh
    if [ "$name" = engine ]; then
        args+=(--engine)
        set -a
        # shellcheck source=/dev/null
        . .github/scripts/verify-engine.env
        set +a
    fi
    node bin/skript-ts.mjs verify "${args[@]}" --java "$SKRIPT_TS_JDK/bin/java" \
        --server-dir "$server"
}

skript="$(suites skript)" && skript_planned=true || skript_planned=false
engine="$(suites engine)" && engine_planned=true || engine_planned=false
# Leave more than ten suites, or a plan for all of them, to CI.
verify_here=true
if [ "$skript" = all ] || [ "$engine" = all ] ||
    [ "$(echo "$skript,$engine" | tr ',' '\n' | grep -c .)" -gt 10 ]; then
    verify_here=false
fi
if passed verify || ! $verify_here; then
    skript_planned=false
    engine_planned=false
fi

if planned engine || $engine_planned || $skript_planned; then
    if [ -z "${SKRIPT_TS_JDK:-}" ] && [ -x /usr/libexec/java_home ]; then
        SKRIPT_TS_JDK="$(/usr/libexec/java_home -v 21)"
    fi
    export SKRIPT_TS_JDK="${SKRIPT_TS_JDK:-${JAVA_HOME:-}}"
    [ -x "$SKRIPT_TS_JDK/bin/java" ] || { log "set SKRIPT_TS_JDK to a JDK 21" && exit 1; }
fi

if ! passed gate; then
    done_list="check"
    start check pnpm check
    if planned test; then
        start test pnpm test
        done_list+=", test"
    fi
    if planned ai_review; then
        pnpm --dir tools/ai-review install --frozen-lockfile >>"$logs/install.log" 2>&1
        start harness run_harness
    fi
    if planned engine; then
        start engine-jar run_engine_jar
        done_list+=", engine"
    fi
    finish || exit 1
    echo "$done_list" >"$pass.gate"
fi

if ! $verify_here; then
    log "server verification is left to CI: too many suites for a push. To run it here:"
    log "  bin/skript-ts.mjs verify, and with --engine (docs/verification.md)"
elif ! passed verify; then
    # One after the other: two servers at once take too much memory.
    done_list=""
    if $skript_planned; then
        start verify-skript run_verify skript 28571 "$skript"
        finish || exit 1
        done_list+="skript [${skript:-load}] "
    fi
    if $engine_planned; then
        # Always, because the jar of another commit may still be there.
        start engine-jar run_engine_jar
        finish || exit 1
        start verify-engine run_verify engine 28572 "$engine"
        finish || exit 1
        done_list+="engine [${engine:-load}]"
    fi
    echo "${done_list:-no suite affected}" >"$pass.verify"
fi

if ! passed ai-review; then
    body="$(mktemp)"
    pull="{}"
    if [ -n "$branch" ]; then
        pull="$(gh pr view "$branch" --repo "$repo" --json state,title,body \
            --jq 'if .state == "OPEN" then . else {} end' 2>/dev/null || echo '{}')"
    fi
    title="${PR_TITLE:-$(jq -r '.title // ""' <<<"$pull")}"
    title="${title:-$(git log -1 --format=%s "$sha")}"
    if [ -n "$body_file" ]; then cp "$body_file" "$body"; else jq -r '.body // ""' <<<"$pull" >"$body"; fi
    if grep -q "[^[:space:]]" "$body"; then
        log "ai-review ..."
        pnpm --dir "$scripts/tools/ai-review" install --frozen-lockfile >>"$logs/install.log" 2>&1
        code=0
        node "$scripts/tools/ai-review/src/cli.ts" local --base "$base" --body-file "$body" \
            --title "$title" >"$logs/ai-review.log" 2>"$logs/ai-review.err" || code=$?
        cat "$logs/ai-review.err" "$logs/ai-review.log" >&2
        case "$code" in
            0)
                if verdict="$(node "$scripts/.github/scripts/local-review.ts" record "$logs/ai-review.log" "$title" "$body")"; then
                    echo "$verdict" >"$pass.ai-review"
                else
                    log "ai-review: no Crit, but findings; left to GitHub, which posts them"
                fi
                ;;
            1) log "ai-review: Crit found" && exit 1 ;;
            *) log "ai-review could not judge; left to GitHub" ;;
        esac
    else
        log "no pull request body yet; ai-review is left to GitHub (give one with --body-file)"
    fi
fi

# --- record ------------------------------------------------------------
# The statuses have to be there before the push starts the workflows, so
# the commit goes up first under a ref no workflow listens to.
gate_ref="refs/gates/$sha"
git push -q "$remote" "$sha:$gate_ref"
for name in gate verify ai-review; do
    passed "$name" || continue
    gh api --silent "repos/$repo/statuses/$sha" -f "context=local/$name" -f state=success \
        -f "description=base $base $(head -c 90 "$pass.$name")"
    log "recorded local/$name"
done
git push -q "$remote" ":$gate_ref"
gate_ref=""
log "done in $((SECONDS - started))s"
