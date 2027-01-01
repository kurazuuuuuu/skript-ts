#!/bin/bash
# Manual (not CI) extraction of the Skript 2.17.1 registry and of the syntax
# elements in our emitted .sk corpus, from a real Paper server.
#
# Usage:
#   SANDBOX_DIR=server-coverage SANDBOX_PORT=25666 \
#     bash .github/scripts/verify-sandbox.sh
#   bash tools/coverage/extract.sh
#
# Env: SANDBOX_DIR (default server-coverage), SANDBOX_PORT (default 25666),
#      COVERAGE_OUT (default tools/coverage/raw), SKRIPT_TS_JAVA.
# The server runs once, alone, on its own port and shuts itself down.
set -euo pipefail
cd "$(dirname "$0")/../.."

server="${SANDBOX_DIR:-server-coverage}"
out="${COVERAGE_OUT:-tools/coverage/raw}"
java="${SKRIPT_TS_JAVA:-$(command -v java)}"
javac="$(dirname "$java")/javac"
[ -x "$javac" ] || javac="$(command -v javac)"

# Refuse anything that is not the dedicated sandbox: this script deletes
# *.sk under it and leaves the probe jar behind, which would harm a
# server in daily use (and the probe shuts the server down).
if [ ! -f "$server/paper.jar" ] || [ ! -f "$server/plugins/Skript.jar" ]; then
  echo "sandbox not provisioned at $server (paper.jar / plugins/Skript.jar missing):" >&2
  echo "  SANDBOX_DIR=$server SANDBOX_PORT=25666 bash .github/scripts/verify-sandbox.sh" >&2
  exit 1
fi
if grep -q '^server-port=25565' "$server/server.properties" 2>/dev/null; then
  echo "refusing to use $server: it listens on the default port 25565" >&2
  exit 1
fi
# The dedicated sandbox is named; anything else needs an explicit opt-in,
# so a typo'd SANDBOX_DIR cannot delete a working server's scripts.
case "$(basename "$server")" in
  server-coverage) ;;
  *)
    if [ "${COVERAGE_ALLOW_OTHER_SANDBOX:-}" != "1" ]; then
      echo "refusing to use $server: only a server-coverage sandbox is used by default" >&2
      echo "set COVERAGE_ALLOW_OTHER_SANDBOX=1 only for a throwaway server you own" >&2
      exit 1
    fi
    ;;
esac

port="${SANDBOX_PORT:-25666}"
if ! grep -q "^server-port=${port}$" "$server/server.properties" 2>/dev/null; then
  echo "refusing to use $server: its server-port is not $port (SANDBOX_PORT)" >&2
  exit 1
fi

mkdir -p "$out" "$server/plugins/Skript/scripts" "$server/plugins/CoverageProbe"

# Pin the extraction to the verified pair: refuse jars other than the
# builds verify-sandbox.sh provisions by default (its first pins).
pin() { grep -m1 -oE "$1=\"[^\"]+\"" .github/scripts/verify-sandbox.sh | cut -d'"' -f2; }
paper_sha="$(pin PAPER_SHA256)"
skript_sha="$(pin SKRIPT_SHA256)"
if [ -z "$paper_sha" ] || [ "$(shasum -a 256 "$server/paper.jar" | cut -d' ' -f1)" != "$paper_sha" ]; then
  echo "refusing to use $server: paper.jar is not the pinned Paper build (see .github/scripts/verify-sandbox.sh)" >&2
  exit 1
fi
if [ -z "$skript_sha" ] || [ "$(shasum -a 256 "$server/plugins/Skript.jar" | cut -d' ' -f1)" != "$skript_sha" ]; then
  echo "refusing to use $server: plugins/Skript.jar is not the pinned Skript build (see .github/scripts/verify-sandbox.sh)" >&2
  exit 1
fi
rm -f "$server/plugins/CoverageProbe/registry.jsonl" "$server/plugins/CoverageProbe/corpus.jsonl" \
  "$server/plugins/CoverageProbe/patterns.jsonl" "$server/plugins/CoverageProbe/done.txt"

# 1. Build the emitted corpus: the sample programs only.
work="$(mktemp -d)"
trap 'rm -rf "$work"; rm -f "$server/plugins/CoverageProbe.jar"' EXIT
nice -n 10 ./bin/skript-ts.mjs build --src examples --out "$work/examples"
rm -f "$server/plugins/Skript/scripts/"*.sk
find "$work/examples" -name '*.sk' -exec cp {} "$server/plugins/Skript/scripts/" \;
# Golden fixtures are byte-identical copies of the sample output; loading
# both copies makes Skript drop one of each pair, so only samples are loaded.

# 2. Compile and install the probe plugin (our own code, Skript public API).
mkdir -p "$work/classes"
paper_api="$(ls engine/libs/paper-api-*.jar 2>/dev/null | head -1 || true)"
[ -n "$paper_api" ] || { echo "paper-api jar missing: run sh engine/fetch-libs.sh first" >&2; exit 1; }
nice -n 10 "$javac" -cp "$paper_api:engine/libs/*:$server/plugins/Skript.jar" \
  -d "$work/classes" tools/coverage/probe/src/net/krz/coverageprobe/CoverageProbe.java
cp tools/coverage/probe/plugin.yml "$work/classes/"
nice -n 10 jar cf "$server/plugins/CoverageProbe.jar" -C "$work/classes" .

# 3. Boot the dedicated server once; the probe dumps and shuts it down.
# Paper treats its working directory as the server directory, so run it
# inside $server (absolute paths for the log and the dump copies below).
case "$server" in /*) ;; *) server="$PWD/$server" ;; esac
case "$out" in /*) ;; *) out="$PWD/$out" ;; esac
(cd "$server" && nice -n 10 "$java" -Xms64m -Xmx512m -XX:+UseSerialGC -XX:MetaspaceSize=192m \
  -XX:MaxMetaspaceSize=192m -XX:ReservedCodeCacheSize=192m -XX:MaxDirectMemorySize=64m \
  -Xss1m -XX:-TieredCompilation -jar paper.jar nogui \
  >"$out/server.log" 2>&1) &
server_pid=$!
# The probe stops the server when its dump is done; if it never enables
# (e.g. Skript failed to load), do not wait forever.
for _ in $(seq 1 90); do
  kill -0 "$server_pid" 2>/dev/null || break
  sleep 2
done
kill "$server_pid" 2>/dev/null || true
wait "$server_pid" 2>/dev/null || true

# A dump that died midway leaves no completion marker; refuse its files
# rather than building tables from a partial registry or corpus.
if [ ! -f "$server/plugins/CoverageProbe/done.txt" ]; then
  echo "coverage dump did not complete (see $out/server.log); refusing partial files" >&2
  exit 1
fi
if grep -q '\[Skript\] Severe Error' "$out/server.log"; then
  echo "Skript reported severe errors while loading the corpus (see $out/server.log)" >&2
  exit 1
fi
# Ordinary parse errors skip single lines but keep the script, so the
# loaded-count check below cannot see them; refuse those dumps too.
if grep -Eq "Can't understand this (condition|effect|expression|event|section)|There's no [a-z ]+ in an? |isn't a valid|not a valid|Unknown (condition|effect|expression|event)" "$out/server.log"; then
  echo "Skript could not parse parts of the corpus (see $out/server.log); refusing partial corpus" >&2
  exit 1
fi
cp "$server/plugins/CoverageProbe/registry.jsonl" "$out/registry.jsonl"
cp "$server/plugins/CoverageProbe/corpus.jsonl" "$out/corpus.jsonl"
cp "$server/plugins/CoverageProbe/patterns.jsonl" "$out/patterns.jsonl"
# Every copied sample must show up as a loaded script; a sample Skript
# could not parse would silently shrink the corpus (and the tiers).
expected="$(find "$server/plugins/Skript/scripts" -maxdepth 1 -name '*.sk' | wc -l | tr -d ' ')"
actual="$(wc -l <"$out/corpus.jsonl" | tr -d ' ')"
if [ "$actual" != "$expected" ]; then
  echo "corpus has $actual loaded scripts but $expected .sk files were deployed (see $out/server.log)" >&2
  exit 1
fi
date +%F >"$out/extracted-on.txt"
echo "registry: $(wc -l <"$out/registry.jsonl") lines -> $out/registry.jsonl"
echo "corpus:   $(wc -l <"$out/corpus.jsonl") lines -> $out/corpus.jsonl"
