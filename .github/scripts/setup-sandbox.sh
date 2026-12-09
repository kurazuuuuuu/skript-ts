#!/bin/sh
# Prepare a GitHub-hosted Ubuntu runner for the sandbox the AI review
# runs Claude in (tools/ai-review/src/sandbox.ts). Ubuntu's AppArmor
# policy forbids the user namespaces bubblewrap needs.
set -eu
sudo apt-get update -qq
sudo apt-get install -y -qq bubblewrap
if [ -e /proc/sys/kernel/apparmor_restrict_unprivileged_userns ]; then
    sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
fi
