#!/bin/bash
# Provision the throwaway sandbox for verify.yml and .githooks/gate.sh,
# following section 3 of docs/agent-setup.md. $SANDBOX_DIR is where
# (default server/), $SANDBOX_PORT its port (default 25565).
#
# Both jars are pinned to one build and its SHA-256, so a run always
# tests the same bits; a jar that is already there is verified again.
# When bumping one, cross-check the new hash against the checksum its
# upstream publishes (Paper: fill.papermc.io, Skript: the GitHub
# release's asset digest) before committing it.
set -euo pipefail

PAPER_JAR="paper-1.21.11-132.jar"
PAPER_SHA256="5ffef465eeeb5f2a3c23a24419d97c51afd7dbb4923ff42df9a3f58bba1ccfba"
PAPER_URL="https://fill-data.papermc.io/v1/objects/$PAPER_SHA256/$PAPER_JAR"
SKRIPT_SHA256="ed91e01f4cac55e1349577d36bdd6d536fe5a02291aebbdcfe54b273505c2000"
SKRIPT_URL="https://github.com/SkriptLang/Skript/releases/download/2.17.1/Skript-2.17.1.jar"

server="${SANDBOX_DIR:-server}"

verify() {
    echo "$2  $1" | sha256sum -c -
}

fetch() {
    local dest="$1" sha256="$2" url="$3"
    if [ ! -f "$dest" ]; then
        curl -fsSL --proto '=https' --proto-redir '=https' --tlsv1.2 \
            --retry 3 --max-time 600 -o "$dest.part" "$url"
        verify "$dest.part" "$sha256"
        mv "$dest.part" "$dest"
    fi
    verify "$dest" "$sha256"
}

mkdir -p "$server"/plugins/skript-ts
fetch "$server/paper.jar" "$PAPER_SHA256" "$PAPER_URL"
# Engine mode sets the jar aside under this name; do not download it again.
if [ ! -f "$server/plugins/Skript.jar" ] && [ -f "$server/plugins/Skript.jar.skript-ts-disabled" ]; then
    mv "$server/plugins/Skript.jar.skript-ts-disabled" "$server/plugins/Skript.jar"
fi
fetch "$server/plugins/Skript.jar" "$SKRIPT_SHA256" "$SKRIPT_URL"

echo "eula=true" >"$server/eula.txt"

# The mineflayer bots have no Minecraft accounts, hence offline mode;
# the sandbox therefore listens on loopback only. The behavior suites
# are written for an empty flat world (surface at y=-60): villagers
# of a generated village get picked up by tests that look for their own.
# The seed is fixed so that every run gets the same world.
# view-distance / simulation-distance stay at the low end that still
# covers every suite's own setup spot: at the defaults (10) each bot
# alone keeps a 21x21 chunk area resident, which is the single biggest
# chunk of the sandbox footprint.
cat >"$server/server.properties" <<PROPS
server-port=${SANDBOX_PORT:-25565}
online-mode=false
server-ip=127.0.0.1
level-type=minecraft\\:flat
generate-structures=false
level-seed=1
view-distance=4
simulation-distance=3
PROPS

# No suite touches the nether or the end (checked: nothing references
# them), so do not load those worlds at all; the bundled spark
# profiler is likewise unused by the suites. Paper fills in the
# defaults for the keys omitted here on first boot. Chunk IO/worker
# threads are pinned to 1: on a flat world there is nothing for a
# thread farm to parallelize, and every extra thread costs stacks.
cat >"$server/bukkit.yml" <<'YAML'
settings:
  allow-end: false
YAML
mkdir -p "$server/config"
cat >"$server/config/paper-global.yml" <<'YAML'
_version: 31
chunk-system:
  io-threads: 1
  worker-threads: 1
misc:
  enable-nether: false
spark:
  enabled: false
YAML

# Paper kicks a player who sends commands in quick succession, which is
# what the bots do. Excluding "/" exempts every command.
cat >"$server/spigot.yml" <<'YAML'
commands:
  enable-spam-exclusions: true
  spam-exclusions:
  - /
YAML

# The HTTP behavior suite fetches from a stub on loopback, which the
# engine's URL policy refuses unless this is on.
echo '{ "http": { "allowPrivateAddresses": true } }' >"$server/plugins/skript-ts/config.json"
