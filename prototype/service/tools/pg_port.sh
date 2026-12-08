#!/usr/bin/env bash
# Opens the database for programs on this PC only: 127.0.0.1:5433 -> atlas-pg-probe:5432.
# The database container is not touched. Run from Git Bash: bash prototype/service/tools/pg_port.sh
set -euo pipefail
export MSYS_NO_PATHCONV=1
here="$(cd "$(dirname "$0")" && pwd)"
docker="$LOCALAPPDATA/Programs/DockerDesktop/resources/bin/docker.exe"
[ -x "$docker" ] || docker=docker

"$docker" rm -f atlas-pg-port >/dev/null 2>&1 || true
"$docker" run -d --name atlas-pg-port --network atlas-net --restart unless-stopped \
    -p 127.0.0.1:5433:5432 --entrypoint python3 dpage/pgadmin4:latest -c "$(cat "$here/pg_port.py")"
