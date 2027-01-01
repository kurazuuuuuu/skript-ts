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
# Several pushes are checked at once, each in a checkout of its own, but
# they queue, first come first served, for what this machine has once:
#
#   run      four pushes at a time, for the memory of checkouts and reviews
#   tests    one, from the merge to the end of check, test and engine:
#            they use every core, and tests with a time limit fail when two
#            of them share the machine
#   server   one: the servers share ports and directories
#
# While the machine is busy, a push keeps its turn for the tests until its
# server verification is over, so that only one of the two runs.
#
# A push that is killed keeps nobody waiting: see enter().
#
# Exit code: 0 passed (or nothing to do), 1 failed.
set -euo pipefail

# git sets these for hooks; they would redirect the commands below.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX
# No git command here runs a hook, least of all one of the commit.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null

# Whoever works on this machine goes first; what this starts inherits it.
renice 10 -p $$ >/dev/null 2>&1 || true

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
waited=0
repo="$(gh repo view "$(git remote get-url "$remote" 2>/dev/null || echo "$remote")" --json nameWithOwner --jq .nameWithOwner)"
cache="${SKRIPT_TS_GATE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/skript-ts-gate}"
run="$cache/runs/$$"
tree="$run/tree"
logs="$cache/logs/${sha:0:8}-$$"
mkdir -p "$cache/passed" "$cache/runs" "$cache/libs" "$logs"
find "$cache/logs" -mindepth 1 -maxdepth 1 -mtime +7 -exec rm -rf {} + 2>/dev/null || true

# --- the queues ---------------------------------------------------------
# Does the run with this pid still live? Its pid may be in use again.
alive() {
    kill -0 "$1" 2>/dev/null || return 1
    case "$(ps -ww -o command= -p "$1" || true)" in *gate.sh* | "") return 0 ;; esac
    return 1
}
# The places in a queue, first come first: files named <number>.<pid>.
places() {
    # Only whole names: half a one would stand for the folder of all runs.
    # shellcheck disable=SC2012 # they have no odd characters
    ls "$1" | { grep -Ex '[1-9][0-9]*\.[1-9][0-9]*' || true; } | sort -t . -k 1,1n -k 2,2n
}
# enter QUEUE SIZE: wait until fewer than SIZE runs are ahead.
# Nothing is ever locked: who is ahead follows from the files, and those
# of a run that died do not count.
enter() {
    local queue="$cache/queue/$1" last mine place listed ahead said="" since=$SECONDS
    mkdir -p "$queue"
    # Take the next number. If another run took a higher one meanwhile, it
    # may not have seen this one, so try again behind it.
    while :; do
        last="$(places "$queue" | tail -n 1)"
        mine="$((${last%%.*} + 1)).$$"
        : >"$queue/$mine"
        [ "$(places "$queue" | tail -n 1)" != "$mine" ] || break
        rm -f "$queue/$mine"
    done
    while :; do
        # A list without this run is no list: nobody ahead in it means nothing.
        listed="$(places "$queue")" || listed=""
        if ! grep -Fxq "$mine" <<<"$listed"; then
            [ -e "$queue/$mine" ] || { log "lost the place $queue/$mine; push again" && exit 1; }
            [ "$said" = unreadable ] || log "cannot read $queue; trying again"
            said=unreadable
            sleep 2
            continue
        fi
        ahead=()
        for place in $listed; do
            [ "$place" != "$mine" ] || break
            if alive "${place#*.}"; then
                ahead+=("${place#*.}")
            else
                clear_up "${place#*.}"
                rm -f "$queue/$place"
            fi
        done
        [ "${#ahead[@]}" -ge "$2" ] || break
        if [ "$said" != "${#ahead[@]}" ]; then
            said="${#ahead[@]}"
            log "waiting ($1): $said ahead (pid ${ahead[*]})"
        fi
        sleep 2
    done
    waited=$((waited + SECONDS - since))
}
leave() {
    rm -f "$cache/queue/$1/"*".$$"
}
# The servers have a lock of their own as well, a link to the pid. It is
# the one that versions of this script without queues take.
server_lock="$cache/lock.pid"
enter_server() {
    local holder since said=""
    enter server 1
    since=$SECONDS
    until ln -sn $$ "$server_lock" 2>/dev/null; do
        holder="$(readlink "$server_lock" || true)"
        if [ -n "$holder" ] && ! alive "$holder"; then
            rm -f "$server_lock"
            continue
        fi
        if [ -n "$holder" ] && [ "$said" != "$holder" ]; then
            said="$holder"
            log "waiting (server): a push with an older hook is ahead (pid $holder)"
        fi
        sleep 2
    done
    waited=$((waited + SECONDS - since))
}
leave_server() {
    if [ "$(readlink "$server_lock" || true)" = $$ ]; then rm -f "$server_lock"; fi
    leave server
}

# A process and everything it started (the CLI, its servers).
tree_of() {
    local child
    for child in $(pgrep -P "$1" || true); do tree_of "$child"; done
    echo "$1"
}
# When a process started. A pid alone may belong to another one by now.
born() {
    { TZ=UTC LC_ALL=C ps -o lstart= -p "$1" || true; } | xargs
}
# end_all FILE PID...: end processes and what they started. Paper hangs
# when it is told to stop while it starts, so what is still there after a
# while is killed. FILE lists them all before the first one is gone: with
# its parent goes the only trace of a server, should this be cut short or
# another run look for it meanwhile.
end_all() {
    local noted="$1" job pid new list running=""
    shift
    # Again for what they started meanwhile, until there is nothing new.
    for _ in 1 2 3 4 5; do
        new="$(for job in "$@"; do tree_of "$job"; done | grep -Fxv -e "$running" || true)"
        [ -n "$new" ] || break
        list="$(for pid in $new; do echo "$pid $(born "$pid")"; done)"
        echo "$list" 2>/dev/null >>"$noted" || true
        running="$new${running:+$'\n'$running}"
    done
    for pid in $running; do kill "$pid" 2>/dev/null || true; done
    for _ in $(seq 20); do
        running="$(for pid in $running; do if kill -0 "$pid" 2>/dev/null; then echo "$pid"; fi; done)"
        [ -n "$running" ] || break
        sleep 0.5
    done
    for pid in $running; do kill -9 "$pid" 2>/dev/null || true; done
}
# First thing in what runs in the background: note it for clear_up(). It
# goes no further when this run is gone, as the note may come too late then.
remember() {
    local pid
    # $$ is the run here, too, and the bash of macOS has no $BASHPID.
    # shellcheck disable=SC2016 # the inner shell expands it
    pid="$(exec sh -c 'echo "$PPID"')"
    echo "$pid $(born "$pid")" >>"$run/started" && kill -0 $$ || exit 1
}
# What a run that was killed left behind: what it started, its checkout
# and its ref on GitHub. Another run may be at it, too, so each file can
# be gone at any moment: read it once, then look at what came.
clear_up() {
    local old="$cache/runs/$1" round pid since ref noted left
    [[ "$1" =~ ^[1-9][0-9]*$ ]] || return 0
    # Again when the list grew, by this or by another run: what had lost
    # its parent by now is found only there. Not for ever, though.
    for round in 1 2 3 4 5; do
        left=()
        noted="$(cat "$old/started" 2>/dev/null || true)"
        while read -r pid since; do
            if [ -n "$since" ] && [ "$(born "$pid")" = "$since" ]; then left+=("$pid"); fi
        done <<<"$(sort -u <<<"$noted")"
        if [ "${#left[@]}" -gt 0 ]; then end_all "$old/started" "${left[@]}"; fi
        [ "$noted" != "$(cat "$old/started" 2>/dev/null || true)" ] || break
        [ "$round" = 5 ] || continue
        for pid in ${left[@]+"${left[@]}"}; do
            if kill -0 "$pid" 2>/dev/null; then log "could not end pid $pid, left by the push $1"; fi
        done
    done
    ref="$(cat "$old/ref" 2>/dev/null || true)"
    # Nothing but those: an empty name would push every branch.
    if [[ "$ref" == refs/gates/?* ]]; then git push -q "$remote" ":$ref" 2>/dev/null || true; fi
    rm -rf "$old" || true
}
gate_ref=""
git_dir="$(git rev-parse --path-format=absolute --git-common-dir)"
# Leave no server behind, and only then let the next run have the ports.
cleanup() {
    trap '' INT TERM HUP
    set +m # should start() have been cut short
    # shellcheck disable=SC2046 # one word per pid
    end_all "$run/started" $(jobs -p)
    leave_server
    leave tests
    if [ -n "$gate_ref" ]; then git push -q "$remote" ":$gate_ref" || true; fi
    cd "$cache"
    if [ -e "$tree" ]; then git --git-dir="$git_dir" worktree remove --force "$tree" || true; fi
    rm -rf "$run"
    leave run
}
trap cleanup EXIT
# A terminal that is closed sends SIGHUP more than once. Nothing else ends
# the checks, so only the first signal counts; cleanup() then runs to its end.
trap 'trap "" INT TERM HUP; exit 130' INT TERM HUP
# A run that was killed may have had this pid. Do not wait for it.
leave_server
leave tests
leave run
clear_up $$

# --- the merge commit GitHub would test ---------------------------------
# A pass holds for this commit on this main.
passed() { [ -f "$pass.$1" ]; }
# Sets $base and $pass; fails when there is something to test.
nothing_to_test() {
    # Runs of one checkout share FETCH_HEAD and origin/main: write neither.
    base="$(git ls-remote "$remote" refs/heads/main | cut -f 1)"
    [ -n "$base" ] || { log "cannot read main of $remote" && exit 1; }
    if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
        git fetch -q --no-write-fetch-head --refmap= "$remote" main || exit 1
    fi
    pass="$cache/passed/$sha-$base"
    if git merge-base --is-ancestor "$sha" "$base"; then
        log "nothing to test: already in main"
    elif passed gate && passed verify && passed ai-review; then
        log "$sha already passed on main $base"
    else
        return 1
    fi
}
if nothing_to_test; then exit 0; fi
enter run 4
# Before the merge, so that the wait does not make it out of date: a pass
# on a main that has moved on counts for nothing.
enter tests 1
if [ "$waited" -gt 0 ] && nothing_to_test; then exit 0; fi

for old in "$cache/runs"/*; do
    if [ -e "$old" ] && ! alive "${old##*/}"; then clear_up "${old##*/}"; fi
done
git worktree prune || true
mkdir -p "$run"
git worktree add -q --detach "$tree" "$base"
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

# --- plan, with the scripts CI uses ------------------------------------
stop() {
    if [ -f "$logs/$1.log" ]; then tail -n 20 "$logs/$1.log" >&2; fi
    log "$2 (log: $logs/$1.log)"
    exit 1
}
plan="$run/plan"
GITHUB_EVENT_NAME=pull_request GITHUB_OUTPUT="$plan" bash "$scripts/.github/scripts/ci-plan.sh" >"$logs/plan.log" 2>&1 ||
    stop plan "could not plan the checks"
pnpm install --frozen-lockfile >"$logs/install.log" 2>&1 || stop install "could not install the dependencies"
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
    # In a process group of its own: Ctrl-C in a terminal then reaches only
    # this script, which ends the rest in order. Otherwise the CLI would be
    # gone at once, and nothing would lead to its server any more.
    set -m
    (remember; "$@") </dev/null >"$logs/$name.log" 2>&1 &
    set +m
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
    # The libraries are downloaded once, or again when one is not what its
    # checksum says. fetch-libs.sh verifies them all.
    local sum jar saved
    for sum in engine/libs/*.jar.sha512; do
        jar="${sum%.sha512}"
        saved="$cache/libs/${jar##*/}"
        if [ -f "$saved" ] && [ "$(sha512sum <"$saved" | cut -d ' ' -f 1)" = "$(cat "$sum")" ]; then
            cp "$saved" "$jar"
        fi
    done
    sh "$tree/engine/fetch-libs.sh"
    for jar in engine/libs/*.jar; do
        saved="$cache/libs/${jar##*/}"
        if ! cmp -s "$jar" "$saved"; then
            cp "$jar" "$saved.$$"
            mv "$saved.$$" "$saved"
        fi
    done
    sh "$tree/engine/build.sh"
    sh "$tree/engine/test.sh"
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
        pnpm --dir tools/ai-review install --frozen-lockfile >"$logs/install-harness.log" 2>&1 ||
            stop install-harness "could not install the AI review under test"
        start harness run_harness
    fi
    if planned engine; then
        start engine-jar run_engine_jar
        done_list+=", engine"
    fi
    finish || exit 1
    echo "$done_list" >"$pass.gate"
fi
# Is there more to do than twice the cores can take? Yes, when that cannot
# be told. This decides only on waiting, never on what is checked.
busy() {
    local now cores number='^[0-9]+([.][0-9]+)?$'
    now="$(LC_ALL=C uptime | sed 's/.*load average[s]*: *//; s/[, ].*//')" || now=""
    cores="$(getconf _NPROCESSORS_ONLN)" || cores=""
    [[ "$now" =~ $number && "$cores" =~ $number ]] || return 0
    # Not named "load", which gawk refuses.
    ! awk -v now="$now" -v cores="$cores" 'BEGIN { exit (now > 2 * cores) }'
}
# For the server, unless the checks just built it in this new checkout.
if $engine_planned && [ ! -f engine/build/skript-ts.jar ]; then
    start engine-jar run_engine_jar
    finish || exit 1
fi
# Who holds the server never waits for the tests, so this cannot lock up.
if ! busy; then leave tests; fi

# The review waits for an answer most of the time, so the server
# verification runs beside it. Fails only when there is a Crit.
review() {
    local body="$run/body" pull="{}" title code=0 verdict
    if [ -n "$branch" ]; then
        pull="$(gh pr view "$branch" --repo "$repo" --json state,title,body \
            --jq 'if .state == "OPEN" then . else {} end' 2>/dev/null || echo '{}')"
    fi
    title="${PR_TITLE:-$(jq -r '.title // ""' <<<"$pull")}"
    title="${title:-$(git log -1 --format=%s "$sha")}"
    if [ -n "$body_file" ]; then cp "$body_file" "$body"; else jq -r '.body // ""' <<<"$pull" >"$body"; fi
    if ! grep -q "[^[:space:]]" "$body"; then
        log "no pull request body yet; ai-review is left to GitHub (give one with --body-file)"
        return 0
    fi
    pnpm --dir "$scripts/tools/ai-review" install --frozen-lockfile >"$logs/install-review.log" 2>&1 ||
        stop install-review "could not install the AI review"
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
        1) log "ai-review: Crit found" && return 1 ;;
        *) log "ai-review could not judge; left to GitHub" ;;
    esac
}
review_pid=""
if ! passed ai-review; then
    log "ai-review ..."
    (remember; review) &
    review_pid=$!
fi

# Another push of this commit may pass while this one waits for its turn.
if $skript_planned || $engine_planned; then enter_server; fi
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
        start verify-engine run_verify engine 28572 "$engine"
        finish || exit 1
        done_list+="engine [${engine:-load}]"
    fi
    echo "${done_list:-no suite affected}" >"$pass.verify"
fi
leave_server
leave tests

if [ -n "$review_pid" ]; then wait "$review_pid" || exit 1; fi

# --- record ------------------------------------------------------------
# The statuses have to be there before the push starts the workflows, so
# the commit goes up first under a ref no workflow listens to.
gate_ref="refs/gates/$sha-$$"
echo "$gate_ref" >"$run/ref"
git push -q "$remote" "$sha:$gate_ref"
for name in gate verify ai-review; do
    passed "$name" || continue
    gh api --silent "repos/$repo/statuses/$sha" -f "context=local/$name" -f state=success \
        -f "description=base $base $(head -c 90 "$pass.$name")"
    log "recorded local/$name"
done
git push -q "$remote" ":$gate_ref"
gate_ref=""
log "done in $((SECONDS - started))s, of which ${waited}s waiting"
