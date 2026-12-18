#!/usr/bin/env bash
# Sets up or updates Online Battleship on a Debian server: a "battleship" system user with no
# login, its own Node in /opt/battleship/node, the app checked out from GitHub and built in
# /opt/battleship/app (that folder belongs to the battleship user, which also runs the build), and
# a hardened systemd service that starts on boot, with the nginx site in front of it. Safe to run
# again: scripts/deploy.sh runs it on every deploy.
#
# Run as root, normally through scripts/deploy.sh. By hand:
#   NODE_FROM=/root/.nvm/versions/node/v24.23.0 bash setup-server.sh
# NODE_FROM: a Node install (20 or newer, with yarn) to copy; needed the first time.
# BRANCH: the branch to deploy, default master.
# BUILD_ONLY=1: check out and build, but leave the service as it is.
set -euo pipefail
ROOT=/opt/battleship
APP=$ROOT/app
REPO=https://github.com/msteknoadam/online_battleship.git
BRANCH=${BRANCH:-master}
DOMAIN=battleship.goktug.dev
src=$(cd "$(dirname "$0")" && pwd)
cd /

echo "== User and folders"
id battleship >/dev/null 2>&1 || useradd --system --home-dir "$ROOT" --no-create-home --shell /usr/sbin/nologin battleship
install -d -m 755 -o root -g root "$ROOT"
install -d -m 755 -o battleship -g battleship "$APP" "$ROOT/.cache"

echo "== Node"
if [ -n "${NODE_FROM:-}" ]; then
  rm -rf "$ROOT/node.new"
  cp -a "$NODE_FROM" "$ROOT/node.new"
  # Copied files keep their owner, which may be some other user id: only root may change them.
  chown -R root:root "$ROOT/node.new"
  rm -rf "$ROOT/node"
  mv "$ROOT/node.new" "$ROOT/node"
fi
[ -x "$ROOT/node/bin/node" ] && [ -x "$ROOT/node/bin/yarn" ] ||
  { echo "No Node with yarn in $ROOT/node: run again with NODE_FROM set." >&2; exit 1; }

# Runs a command as the battleship user, in a fresh environment without a terminal, able to write
# only to the app folder and its cache. Root itself never runs git, yarn or node in the app folder:
# that folder and everything in it belongs to battleship.
as_battleship() {
  systemd-run --quiet --wait --pipe --collect --uid=battleship --gid=battleship \
    -p WorkingDirectory="$APP" -p ReadWritePaths="$APP $ROOT/.cache" \
    -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes -p NoNewPrivileges=yes \
    -E HOME="$ROOT" -E PATH="$ROOT/node/bin:/usr/bin:/bin" -E XDG_CACHE_HOME="$ROOT/.cache" \
    -E YARN_CACHE_FOLDER="$ROOT/.cache/yarn" -E PREFIX="$ROOT/.cache/yarn-global" -E CI=1 \
    "$@" </dev/null
}

echo "== Code ($BRANCH) and build"
as_battleship bash -euc '
  if [ -d .git ]; then
    git fetch --quiet origin
    git checkout --quiet "$1"
    git merge --quiet --ff-only "origin/$1"
  else
    git clone --quiet --branch "$1" "$2" .
  fi
  git log -1 --format="Commit %h: %s"
  echo "Node $(node --version), yarn $(yarn --version)"
  yarn install --frozen-lockfile --non-interactive --no-progress
  echo "Checking backend types"
  node_modules/.bin/tsc --noEmit -p backend
  yarn start:frontend
  mkdir -p logs
' build "$BRANCH" "$REPO"

if [ "${BUILD_ONLY:-}" = 1 ]; then
  echo "Built. BUILD_ONLY=1, so the service was left as it is."
  exit 0
fi

echo "== nginx"
site=/etc/nginx/sites-available/$DOMAIN
if ! cmp -s "$src/nginx-site.conf" "$site"; then
  previous=$(mktemp)
  [ -f "$site" ] && cp "$site" "$previous"
  install -m 644 "$src/nginx-site.conf" "$site"
  ln -sfn "$site" "/etc/nginx/sites-enabled/$DOMAIN"
  if ! nginx -t -q; then
    echo "nginx rejected the new site, so the previous one is back in place." >&2
    if [ -s "$previous" ]; then cat "$previous" > "$site"; else rm -f "$site" "/etc/nginx/sites-enabled/$DOMAIN"; fi
    rm -f "$previous"
    exit 1
  fi
  rm -f "$previous"
  systemctl reload nginx
fi

echo "== Service"
if ! cmp -s "$src/battleship.service" /etc/systemd/system/battleship.service; then
  install -m 644 "$src/battleship.service" /etc/systemd/system/battleship.service
  systemctl daemon-reload
fi
systemctl enable --quiet battleship
systemctl restart battleship
for _ in $(seq 1 60); do
  if curl -fs -o /dev/null http://127.0.0.1:3000/; then
    echo "== Live"
    exit 0
  fi
  sleep 0.5
done
echo "No answer on 127.0.0.1:3000 after 30 s. Logs: journalctl -u battleship -n 50" >&2
exit 1
