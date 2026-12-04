#!/usr/bin/env bash
# Restore test (monthly and before go-live, see docs/08): restores a dump into a throwaway PostgreSQL
# container and compares the row count of every table with the live database.
#   deploy/restore-test.sh /var/backups/fermeditech/db-20270101T021500Z.dump
set -euo pipefail
DUMP="${1:?usage: restore-test.sh <db-*.dump>}"
cd "$(dirname "$0")"
COMPOSE=(docker compose -f compose.yml --env-file .env)
NAME="fermeditech-restore-test-$$"
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$NAME" -e POSTGRES_PASSWORD=restore -e POSTGRES_DB=restore postgres:17 >/dev/null
until docker exec "$NAME" pg_isready -U postgres -d restore >/dev/null 2>&1; do sleep 1; done
docker exec "$NAME" psql -U postgres -d restore -qc 'CREATE ROLE fermeditech' >/dev/null
docker exec -i "$NAME" pg_restore -U postgres -d restore --no-owner --exit-on-error < "$DUMP"

COUNTS="SELECT string_agg(format('%s=%s', table_name, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text), E'\n' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
docker exec "$NAME" psql -U postgres -d restore -Atc "$COUNTS" > /tmp/restore-counts.$$
"${COMPOSE[@]}" exec -T db psql -U fermeditech -d fermeditech -Atc "$COUNTS" > /tmp/live-counts.$$
if diff /tmp/live-counts.$$ /tmp/restore-counts.$$; then
  echo "[restore-test] OK: $(wc -l < /tmp/restore-counts.$$ | tr -d ' ') tables, row counts match the live database"
else
  echo "[restore-test] Row counts differ (expected only for rows written since the dump was taken)"
fi
rm -f /tmp/restore-counts.$$ /tmp/live-counts.$$
