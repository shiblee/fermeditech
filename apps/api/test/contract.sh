#!/usr/bin/env bash
# Runs this test suite against the Laravel version (apps/backend) on MariaDB, to check both APIs behave the same.
#   test/contract.sh                 # all tests
#   test/contract.sh test/crm.test.ts
# Needs MariaDB on 127.0.0.1:3307 (see apps/backend/README.md) with a root user without password.
# DB=mysql test/contract.sh runs it on MySQL 8 (127.0.0.1:3306) instead.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${DB:-mariadb}" = mysql ]; then DRIVER=mysql; DBPORT=3306; CLIENT="mysql -uroot"; else DRIVER=mariadb; DBPORT=3307; CLIENT="/opt/homebrew/opt/mariadb@10.11/bin/mariadb --no-defaults -h127.0.0.1 -P3307 -uroot"; fi
DB=fermeditech_contract_test
$CLIENT -e "CREATE DATABASE IF NOT EXISTS $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
PORT=8010
LOG=$(mktemp)
# A dedicated environment file: "php artisan serve" does not pass every variable on to its workers.
cat > ../backend/.env.contract <<ENV
APP_NAME=Fermeditech
APP_ENV=contract
APP_KEY=base64:$(printf 'contract-test-key-0123456789abcd' | base64)
APP_DEBUG=true
DB_CONNECTION=$DRIVER
DB_HOST=127.0.0.1
DB_PORT=$DBPORT
DB_DATABASE=$DB
DB_USERNAME=root
DB_PASSWORD=
CACHE_STORE=file
SESSION_DRIVER=array
WEB_ORIGIN=http://localhost:3100
APP_ENCRYPTION_KEY=$(printf '0%.0s' {1..64})
ADMIN_MFA_REQUIRED=true
RATE_LIMITS=off
# Same folder as the Node.js test run (test/env.ts), so files written by a test are served by the API.
STORAGE_DIR=$(pwd)/storage-test
ENV
( cd ../backend && php artisan cache:clear --env=contract >/dev/null && PHP_CLI_SERVER_WORKERS=4 php artisan serve --env=contract --port=$PORT > "$LOG" 2>&1 ) &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; pkill -f "artisan serve --port=$PORT" 2>/dev/null || true; pkill -f "127.0.0.1:$PORT" 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 0.25; done
API_TARGET_URL="http://127.0.0.1:$PORT" TEST_DATABASE_URL="mysql://root@127.0.0.1:${DBPORT}/${DB}" npx vitest run "$@" || { echo "--- server log"; tail -30 "$LOG"; exit 1; }
