#!/usr/bin/env bash
set -euo pipefail
# Keep the dev servers and their children in separate process groups for cleanup.
set -m

cd "$(dirname "${BASH_SOURCE[0]}")"
project_dir="$PWD"
state_dir="$project_dir/.local-dev"
data_dir="$state_dir/mariadb"

fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

node_version="$(cat .nvmrc)"
for command in node npm; do
    command -v "$command" >/dev/null || fail "Node.js $node_version und npm werden benötigt."
done
[[ "$(node --version)" == "v$node_version" ]] \
    || fail "Node.js $node_version wird benötigt. Aktiv: $(node --version). Verwende nvm use."

for command in mariadbd mariadb-install-db mariadb; do
    command -v "$command" >/dev/null || fail "MariaDB fehlt. Unter macOS: brew install mariadb"
done

for port in 4242 5173; do
    if command -v lsof >/dev/null && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
        fail "Port $port ist bereits belegt."
    fi
done

umask 077
mkdir -p "$state_dir"
lock_dir="$state_dir/running"
mkdir "$lock_dir" 2>/dev/null || fail "Lokaler Start bereits aktiv oder $lock_dir ist von einem früheren Start übrig."

db_pid=
backend_pid=
frontend_pid=
runtime_dir=
cleanup() {
    trap - EXIT INT TERM
    for pid in "$frontend_pid" "$backend_pid"; do
        if [[ -n "$pid" ]]; then
            kill -TERM -- "-$pid" 2>/dev/null || true
        fi
    done
    if [[ -n "$db_pid" ]]; then
        kill -TERM "$db_pid" 2>/dev/null || true
    fi
    wait
    if [[ -n "$runtime_dir" ]]; then
        rm -f "$runtime_dir/mariadb.sock" "$runtime_dir/mariadb.pid"
        rmdir "$runtime_dir"
    fi
    rmdir "$lock_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

(
    cd backend
    npm ci --no-audit --no-fund
    npm run bundle:openapi
)
(
    cd frontend
    npm ci --no-audit --no-fund
)

# Use a short socket path and an isolated MariaDB instance with no TCP listener.
runtime_dir="$(mktemp -d /tmp/concerttracker.XXXXXXXX)"
socket="$runtime_dir/mariadb.sock"

if [[ ! -d "$data_dir/mysql" ]]; then
    mariadb-install-db --no-defaults --datadir="$data_dir" \
        --auth-root-authentication-method=socket --auth-root-socket-user="$(id -un)" \
        --skip-test-db
fi

mariadbd --no-defaults --datadir="$data_dir" --socket="$socket" \
    --pid-file="$runtime_dir/mariadb.pid" --skip-networking &
db_pid=$!
db_admin=(mariadb --no-defaults --protocol=socket --socket="$socket" --user="$(id -un)")

for ((attempt = 0; attempt < 60; attempt++)); do
    kill -0 "$db_pid" 2>/dev/null || fail "MariaDB konnte nicht gestartet werden."
    if "${db_admin[@]}" --execute='SELECT 1' >/dev/null 2>&1; then
        break
    fi
    sleep 1
done
(( attempt < 60 )) || fail "MariaDB war nach 60 Sekunden noch nicht erreichbar."

if [[ ! -f "$state_dir/schema-ready" ]]; then
    "${db_admin[@]}" <<'SQL'
CREATE DATABASE IF NOT EXISTS concert_tracker CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'concerttracker'@'localhost' IDENTIFIED BY 'concerttracker-local';
GRANT ALL PRIVILEGES ON concert_tracker.* TO 'concerttracker'@'localhost';
SQL
    "${db_admin[@]}" concert_tracker < backend/database/concert_tracker.sql
    touch "$state_dir/schema-ready"
fi

(
    cd backend
    export DB_SOCKET_PATH="$socket" DB_USER=concerttracker DB_PASSWORD=concerttracker-local
    export DB_NAME=concert_tracker CLIENT_ORIGIN=http://localhost:5173 BACKEND_HOST=127.0.0.1
    exec npm run dev
) &
backend_pid=$!

(
    cd frontend
    export VITE_USE_MOCK=false VITE_API_BASE_URL=http://localhost:4242/api
    exec ./node_modules/.bin/vite --host localhost --port 5173 --strictPort
) &
frontend_pid=$!

printf '\nFrontend: http://localhost:5173\nSwagger: http://localhost:4242/docs\nBeenden: Strg+C\n\n'
while kill -0 "$db_pid" "$backend_pid" "$frontend_pid" 2>/dev/null; do
    sleep 1
done
fail "Ein lokaler Dienst wurde beendet. Details stehen in der Terminalausgabe."
