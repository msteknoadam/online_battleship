#!/usr/bin/env bash
# Deploys Online Battleship to a server: runs deploy/setup-server.sh there as root, which checks out
# the branch from GitHub (so push first), builds it as the "battleship" user and restarts the
# service. The restart ends games in progress: they're only kept in memory.
#
# Usage: scripts/deploy.sh <ssh-host> [branch]      e.g. scripts/deploy.sh tekno-main
# The first time on a server, also give it a Node install (20 or newer, with yarn) to copy:
#   NODE_FROM=/root/.nvm/versions/node/v24.23.0 scripts/deploy.sh <ssh-host>
set -euo pipefail
host=${1:?usage: scripts/deploy.sh <ssh-host> [branch]}
branch=${2:-master}
node_from=${NODE_FROM:-}
[[ $branch =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "Odd branch name: $branch" >&2; exit 1; }
[[ -z $node_from || $node_from =~ ^/[A-Za-z0-9._/-]+$ ]] || { echo "Odd NODE_FROM: $node_from" >&2; exit 1; }
cd "$(dirname "$0")/.."

git fetch --quiet origin "$branch"
if [ "$(git rev-parse HEAD)" != "$(git rev-parse "origin/$branch")" ]; then
  echo "Note: this checkout is at $(git rev-parse --short HEAD), but the server deploys origin/$branch ($(git rev-parse --short "origin/$branch"))." >&2
fi

# The setup files go over SSH into a fresh folder only root can read, and are removed afterwards.
COPYFILE_DISABLE=1 tar --no-xattrs -C deploy -cf - setup-server.sh battleship.service nginx-site.conf |
  ssh "$host" "d=\$(mktemp -d) && tar --no-same-owner -C \"\$d\" -xf - && BRANCH='$branch' NODE_FROM='$node_from' bash \"\$d/setup-server.sh\"; s=\$?; rm -rf \"\$d\"; exit \$s"
