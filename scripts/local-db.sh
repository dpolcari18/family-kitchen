#!/bin/sh
# A private Postgres just for development and tests, stored in .local/ and
# reachable only from this computer. Usage: local-db.sh start|stop
set -eu
cd "$(dirname "$0")/.."
DATA="$PWD/.local/postgres"
PORT=54329
PSQL=$(command -v psql) || { echo "Postgres is not installed (brew install postgresql)"; exit 1; }
BIN=$(dirname "$(readlink -f "$PSQL")")

case "${1:-start}" in
  start)
    if [ ! -d "$DATA" ]; then
      mkdir -p .local
      "$BIN/initdb" -D "$DATA" -U postgres --auth=trust --encoding=UTF8 --locale=C >/dev/null
    fi
    "$BIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1 ||
      "$BIN/pg_ctl" -D "$DATA" -w -l .local/postgres.log \
        -o "-p $PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" start >/dev/null
    for db in kitchen_dev kitchen_test; do
      "$BIN/psql" -h 127.0.0.1 -p $PORT -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 ||
        "$BIN/createdb" -h 127.0.0.1 -p $PORT -U postgres "$db"
    done
    echo "Local database is running on port $PORT" ;;
  stop) "$BIN/pg_ctl" -D "$DATA" -m fast stop ;;
esac
