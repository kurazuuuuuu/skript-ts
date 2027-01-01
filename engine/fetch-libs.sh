#!/bin/sh
# Download the compile-time libraries for the engine into engine/libs/
# and verify each against the SHA-512 recorded next to it.
#
# Why curl and not a Java build tool: this VM's HTTP proxy breaks
# Java's HTTPS tunneling (the Paper downloader hit the same wall), so
# jars are fetched with curl, which handles the proxy correctly.
# The downloaded jars are gitignored; the .sha512 files are committed
# so a fresh checkout can reproduce and verify the exact same bits.
#
# Provenance: a .sha512 file pins the bits that were first fetched.
# When bumping a library, cross-check the new jar against the
# upstream project's own published checksum or signature before
# committing the new hash — the hash only proves "same as last
# time", not "genuine".
set -eu
cd "$(dirname "$0")"
mkdir -p libs

PAPER_API_VERSION="1.21.11-R0.1-20260511.115010-91"
PAPER_API="paper-api-${PAPER_API_VERSION}.jar"
PAPER_URL="https://repo.papermc.io/repository/maven-public/io/papermc/paper/paper-api/1.21.11-R0.1-SNAPSHOT/${PAPER_API}"
ADVENTURE_VERSION="4.26.1"

verify() {
    path="$1"
    file="$2"
    expected="$(cat "libs/$file.sha512")"
    actual="$(sha512sum "$path" | cut -d' ' -f1)"
    if [ "$expected" != "$actual" ]; then
        echo "SHA-512 mismatch for $file" >&2
        echo "  expected: $expected" >&2
        echo "  actual:   $actual" >&2
        exit 1
    fi
    echo "verified $file"
}

# HTTPS only, including across redirects (the committed hash is the
# real integrity check; this is defence in depth).
download() {
    curl -fSL --proto '=https' --proto-redir '=https' --tlsv1.2 \
        --retry 3 --max-time 600 -o "$1" "$2"
}

# Maven Central sometimes rate-limits a CI runner from the start:
# HTTP 429 on the first request and on every retry.
# Google's mirror serves the same files; the pinned hash checks them.
CENTRAL="https://repo1.maven.org/maven2"
CENTRAL_MIRROR="https://maven-central.storage-download.googleapis.com/maven2"

fetch() {
    file="$1"
    url="$2"
    if [ ! -f "libs/$file" ]; then
        echo "downloading $file"
        # Download to a .part file and verify before moving it into
        # place, so an interrupted download cannot leave a corrupt
        # jar that fails verification on every later run.
        if ! download "libs/$file.part" "$url"; then
            case "$url" in
                "$CENTRAL"/*) ;;
                *) exit 1 ;;
            esac
            echo "Maven Central failed, trying its mirror for $file"
            download "libs/$file.part" "$CENTRAL_MIRROR${url#"$CENTRAL"}"
        fi
        verify "libs/$file.part" "$file"
        mv "libs/$file.part" "libs/$file"
    fi
    verify "libs/$file" "$file"
}

fetch "$PAPER_API" "$PAPER_URL"
for artifact in adventure-api adventure-key adventure-text-serializer-plain adventure-text-serializer-legacy; do
    fetch "$artifact-${ADVENTURE_VERSION}.jar" \
        "$CENTRAL/net/kyori/$artifact/${ADVENTURE_VERSION}/$artifact-${ADVENTURE_VERSION}.jar"
done
# Transitive API surface the compiler needs (versions per the
# paper-api / adventure-api POMs): examination for adventure's
# Examinable, bungeecord-chat for Paper's chat component types.
EXAMINATION_VERSION="1.3.0"
for artifact in examination-api examination-string; do
    fetch "$artifact-${EXAMINATION_VERSION}.jar" \
        "$CENTRAL/net/kyori/$artifact/${EXAMINATION_VERSION}/$artifact-${EXAMINATION_VERSION}.jar"
done
BUNGEE_VERSION="1.21-R0.2-deprecated+build.21"
fetch "bungeecord-chat-${BUNGEE_VERSION}.jar" \
    "https://repo.papermc.io/repository/maven-public/net/md-5/bungeecord-chat/${BUNGEE_VERSION}/bungeecord-chat-1.21-R0.2-deprecated%2Bbuild.21.jar"
# JetBrains annotations + Guava (feedback F1): Paper/Adventure API
# classes carry @NotNull/@Nullable type annotations. JDK 21's javac
# tolerates the annotation classes being absent from the classpath,
# but JDK 25's javac aborts with a Symbol$CompletionFailure
# (org.jetbrains.annotations.NotNull not found). With the annotations
# jar present, JDK 25 then attaches those type annotations and needs
# the Guava types that appear in the annotated signatures (for
# example com.google.common.collect.Multimap), so Guava is required
# as well. Versions per the POMs: annotations 26.0.2-1 is the
# adventure-api compile dependency, guava 33.3.1-jre is the
# paper-api compile dependency. Both hashes below were cross-checked
# against the checksums Maven Central publishes for the same jars
# (annotations .sha512 / guava .sha1) before being pinned.
ANNOTATIONS_VERSION="26.0.2-1"
fetch "annotations-${ANNOTATIONS_VERSION}.jar" \
    "$CENTRAL/org/jetbrains/annotations/${ANNOTATIONS_VERSION}/annotations-${ANNOTATIONS_VERSION}.jar"
GUAVA_VERSION="33.3.1-jre"
fetch "guava-${GUAVA_VERSION}.jar" \
    "$CENTRAL/com/google/guava/guava/${GUAVA_VERSION}/guava-${GUAVA_VERSION}.jar"
# JOML: the vectors and rotations in the signatures of Paper's display
# entity API. Version per the paper-api POM.
JOML_VERSION="1.10.8"
fetch "joml-${JOML_VERSION}.jar" \
    "$CENTRAL/org/joml/joml/${JOML_VERSION}/joml-${JOML_VERSION}.jar"
# PlaceholderAPI (phase 10, Ersatz slice): compile-time dependency of
# the engine's placeholder bridge, and the jar the CLI deploys next
# to the engine in the sandbox so the bridge has its runtime plugin.
# Taken from the official GitHub release, checksum-pinned like the
# rest.
PAPI_VERSION="2.12.3"
fetch "PlaceholderAPI-${PAPI_VERSION}.jar" \
    "https://github.com/PlaceholderAPI/PlaceholderAPI/releases/download/${PAPI_VERSION}/PlaceholderAPI-${PAPI_VERSION}.jar"
# Vault: for the test plugin and the sandbox, not for the engine, which
# finds the plugins of definePluginApi at run time.
VAULT_VERSION="1.7.3"
fetch "Vault-${VAULT_VERSION}.jar" \
    "https://github.com/MilkBowl/Vault/releases/download/${VAULT_VERSION}/Vault.jar"
echo "all engine libraries present and verified"
