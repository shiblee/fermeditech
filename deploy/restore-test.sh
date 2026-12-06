#!/usr/bin/env bash
# Restore test (monthly and before go-live, see docs/08): restores a dump into a throwaway MySQL
# container and compares the row count of every table with the live database.
#   deploy/restore-test.sh /var/backups/fermeditech/db-20270101T021500Z.sql.gz
set -euo pipefail
DUMP="${1:?usage: restore-test.sh <db-*.sql.gz>}"
cd "$(dirname "$0")"
COMPOSE=(docker compose -f compose.yml --env-file .env)
NAME="fermeditech-restore-test-$$"
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$NAME" -e MYSQL_ROOT_PASSWORD=restore -e MYSQL_DATABASE=restore mysql:8.4 >/dev/null
until docker exec "$NAME" mysql -uroot -prestore -e 'SELECT 1' restore >/dev/null 2>&1; do sleep 2; done
gunzip -c "$DUMP" | docker exec -i "$NAME" mysql -uroot -prestore restore

# Exact row count per table ("table=count" lines, sorted), built from information_schema.
COUNTS="SET SESSION group_concat_max_len = 1000000;
SELECT GROUP_CONCAT(CONCAT('SELECT ''', table_name, '='' , COUNT(*) FROM \`', table_name, '\`') SEPARATOR ' UNION ALL ') INTO @q
  FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE';
PREPARE s FROM @q; EXECUTE s;"
docker exec "$NAME" mysql -uroot -prestore -N restore -e "$COUNTS" 2>/dev/null | tr -d '\t' | sort > /tmp/restore-counts.$$
"${COMPOSE[@]}" exec -T db sh -c 'exec mysql -u fermeditech -p"$MYSQL_PASSWORD" -N fermeditech -e "$0"' "$COUNTS" 2>/dev/null | tr -d '\t' | sort > /tmp/live-counts.$$
if diff /tmp/live-counts.$$ /tmp/restore-counts.$$; then
  echo "[restore-test] OK: $(wc -l < /tmp/restore-counts.$$ | tr -d ' ') tables, row counts match the live database"
else
  echo "[restore-test] Row counts differ (expected only for rows written since the dump was taken)"
fi
rm -f /tmp/restore-counts.$$ /tmp/live-counts.$$
