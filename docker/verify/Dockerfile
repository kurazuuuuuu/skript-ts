# The image `skript-ts verify --container` runs in: Node, a JDK and the
# npm packages of pnpm-lock.yaml, nothing else. The project comes in
# when a container starts, so editing code never rebuilds the image.
#
# It may be published. Never add the project's files, credentials, or
# server software: Minecraft's files must not be redistributed, so
# prepare-server.sh downloads them into a volume on each machine.
FROM eclipse-temurin:21-jdk@sha256:a23dfdaf46f0fed2a5332565fe504fc02cfe0149ca68f6a58722ab96020cf68d AS jdk

FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6
LABEL dev.skript-ts.verify=image
# curl fetches the server jars.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=jdk /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk PATH=/opt/java/openjdk/bin:$PATH
# Without the locale Java prints "?" for every character outside ASCII.
# Without the limit glibc gives the server's many threads a memory pool
# each.
ENV LANG=C.UTF-8 MALLOC_ARENA_MAX=2

WORKDIR /opt/skript-ts-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" \
    && pnpm install --frozen-lockfile --store-dir /tmp/pnpm-store \
    && rm -rf /tmp/pnpm-store /root/.npm /root/.cache
