# online_battleship
Trying to build an online battleship 1v1 game using NodeJS

# First Time Install
In order to run the server in your local, you first need to install these: 
 - Node.JS (v20+, see `.nvmrc`)
 - yarn

When you have installed the required things, just run these commands:
 - `yarn install:backend`
 - `yarn install:backend`
 
## Running the server on local
To run the server for **development** on your local computer, open two terminals and run these commands:
 - `yarn dev:backend`
 - `yarn dev:frontend`
 
To run the server for **production** on a server, first build the client files using the first command and then serve them with backend using the second command and it should be ready to go:
 - `yarn start:frontend`
 - `yarn start:backend`

## Deploying (battleship.goktug.dev)
The live site runs on a Debian server as its own unprivileged `battleship` user (no login), not as root:
 - `/opt/battleship/app`: this repo, checked out from GitHub and built there. It belongs to `battleship`.
 - `/opt/battleship/node`: the Node it runs on (with yarn), a copy only root can change.
 - `battleship.service` ([deploy/battleship.service](deploy/battleship.service)): a hardened systemd service that starts on boot and restarts on crashes, listening on `127.0.0.1:3000` behind nginx. It can write only to `/opt/battleship/app/logs`.
 - The nginx site ([deploy/nginx-site.conf](deploy/nginx-site.conf)) passes requests to it and lets Socket.IO upgrade to WebSockets. Cloudflare sits in front.

To deploy, push to `master`, then run:
```
scripts/deploy.sh tekno-main
```
It runs [deploy/setup-server.sh](deploy/setup-server.sh) on the server as root. The script pulls `master` from GitHub, then runs `yarn install`, type-checks the backend (`tsc --noEmit`) and builds the client as the `battleship` user. If all of that passes, it updates the nginx site when it has changed (checked with `nginx -t` first) and restarts the service. The restart takes about two seconds and ends games in progress, since they're only kept in memory. Add a branch name to deploy another branch: `scripts/deploy.sh tekno-main my-branch`.

On a new server, also give it a Node install (20 or newer, with yarn) to copy: `NODE_FROM=/root/.nvm/versions/node/v24.23.0 scripts/deploy.sh <ssh-host>`. The nginx site uses the `goktug.dev` certificate in `/etc/ssl`.

Logs: `journalctl -u battleship` for the service, and `/opt/battleship/app/logs/` for the game log.
