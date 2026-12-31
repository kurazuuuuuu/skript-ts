#!/bin/bash
# Fill the volume in $1 with the server files every containerized verify
# starts from, unless another run already has. The downloads, their
# checksums and the server settings are verify-sandbox.sh's; Paper then
# unpacks itself once, which includes downloading Mojang's server jar.
#
# The volume's name contains the hash of this script and of
# verify-sandbox.sh, so changing either one starts a new volume.
set -euo pipefail

volume="$1"
sandbox_script="$2"

[ -d "$volume/server" ] && exit 0
exec 9>"$volume/lock"
# Several runs may find the volume empty at once: one prepares it, the
# others wait. The lock goes away with the container that holds it.
flock 9
[ -d "$volume/server" ] && exit 0

echo "Preparing the server files (once per server version)" >&2
rm -rf "$volume/partial"
mkdir "$volume/partial"
cd "$volume/partial"
bash "$sandbox_script" >&2
(cd server && java -Dpaperclip.patchonly=true -jar paper.jar >&2)
# Last, so that an interrupted preparation is never taken for a whole one.
mv server "$volume/server"
rm -rf "$volume/partial"
