#!/bin/sh
# Run the engine's plain main-based unit checks (engine/tests/).
#
# Compile-classpath rules as build.sh: the jars in engine/libs/
# verified by their committed .sha512 pins. The checks are
# compiled together with the engine sources into a scratch
# directory (never into build/, so the shipped jar is unaffected)
# and run with a bare JVM.
#
# JDK resolution order: $SKRIPT_TS_JDK (when set it is
# authoritative), then a JDK 21 bundled at
# ~/workspace/tools/jdk-21.0.13+9 (the default this script used
# before, kept ahead of the looser fallbacks), then $JAVA_HOME
# when its javac is version 21 or newer, then the macOS java_home
# for 21, then javac on PATH when it is version 21 or newer. So
# this script finds a JDK 21 on its own instead of requiring
# SKRIPT_TS_JDK to be set by hand.
set -eu
cd "$(dirname "$0")"

# True when $1/bin/javac reports version 21 or newer. Only the
# "javac ..." line counts: JAVA_TOOL_OPTIONS/_JAVA_OPTIONS can
# prepend a "Picked up ..." line whose numbers are not the version.
is_jdk21_or_newer() {
    major="$("$1/bin/javac" -version 2>&1 | grep '^javac ' | grep -oE '[0-9]+' | head -n 1)"
    [ -n "$major" ] && [ "$major" -ge 21 ]
}

JDK=""
if [ -n "${SKRIPT_TS_JDK:-}" ]; then
    JDK="$SKRIPT_TS_JDK"
elif [ -n "${HOME:-}" ] && [ -x "$HOME/workspace/tools/jdk-21.0.13+9/bin/javac" ]; then
    JDK="$HOME/workspace/tools/jdk-21.0.13+9"
elif [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ] && is_jdk21_or_newer "$JAVA_HOME"; then
    JDK="$JAVA_HOME"
elif [ -x /usr/libexec/java_home ] && JDK21="$(/usr/libexec/java_home -v 21 2>/dev/null)" && [ -x "$JDK21/bin/javac" ]; then
    JDK="$JDK21"
elif command -v javac >/dev/null 2>&1; then
    CANDIDATE="$(dirname "$(dirname "$(command -v javac)")")"
    if [ -x "$CANDIDATE/bin/javac" ] && is_jdk21_or_newer "$CANDIDATE"; then
        JDK="$CANDIDATE"
    fi
fi
if [ -z "$JDK" ] || [ ! -x "$JDK/bin/javac" ] || [ ! -x "$JDK/bin/java" ]; then
    echo "javac not found (set SKRIPT_TS_JDK to a JDK 21, or put javac on PATH)" >&2
    exit 1
fi

CP=""
for sum in libs/*.sha512; do
    [ -f "$sum" ] || continue
    jar="${sum%.sha512}"
    if [ ! -f "$jar" ]; then
        echo "missing $jar — run engine/fetch-libs.sh first" >&2
        exit 1
    fi
    # Only for the test plugin (build.sh): the engine must not need Vault.
    case "$jar" in libs/Vault-*) continue ;; esac
    CP="${CP:+$CP:}$jar"
done
if [ -z "$CP" ]; then
    echo "no libraries in engine/libs — run engine/fetch-libs.sh first" >&2
    exit 1
fi

OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
find src/main/java tests -name '*.java' | sort > "$OUT/sources.txt"
"$JDK/bin/javac" -proc:none -encoding UTF-8 -cp "$CP" -d "$OUT/classes" @"$OUT/sources.txt"
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.VariablesMigrationTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.VariablesSaveTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.VariablesValuesTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.ExtensionsTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.MaterialWarningsTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.EntityNamesTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.FeatureHooksTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.NumberTextsTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.AreasTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.ComparisonsTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.ListIndexTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.MobControlTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.ScoreDeckTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.JsonTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.EventOrderTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.TablesSegmentsTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.PluginApisTest
"$JDK/bin/java" -cp "$OUT/classes:$CP" net.krz.skriptts.PluginLifecycleTest
