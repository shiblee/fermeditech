#!/usr/bin/env bash
# Builds the upload package for shared hosting (cPanel): a ZIP with the Laravel app, its PHP libraries
# (without development tools) and the built browser scripts. No .env, no uploaded files, no tests.
#   apps/backend/tools/package.sh            → dist/fermeditech-YYYYMMDD-HHMM.zip (in the repository root)
# Needs PHP + Composer and Node.js on this machine; the server needs only PHP 8.2+ and MySQL/MariaDB.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
APP="$ROOT/apps/backend"
STAMP="$(date +%Y%m%d-%H%M)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "1/4 Building the browser scripts"
node "$APP/tools/build-js.mjs" >/dev/null

echo "2/4 Copying the application"
rsync -a "$APP/" "$STAGE/fermeditech/" \
  --exclude vendor --exclude node_modules --exclude tests --exclude tools --exclude 'phpunit.xml' \
  --exclude '.env' --exclude '.env.*' --include '.env.example' \
  --exclude 'storage/logs/*.log' --exclude 'storage/framework/cache/data/*' --exclude 'storage/framework/sessions/*' \
  --exclude 'storage/framework/views/*' --exclude 'storage/framework/testing' --exclude 'storage/files' \
  --exclude 'bootstrap/cache/*.php' --exclude 'resources/js' --exclude 'database/database.sqlite'
cp "$APP/.env.example" "$STAGE/fermeditech/.env.example"

echo "3/4 Installing the PHP libraries (no development tools)"
(cd "$STAGE/fermeditech" && composer install --no-dev --optimize-autoloader --no-interaction --quiet)

echo "4/4 Creating the ZIP"
mkdir -p "$ROOT/dist"
(cd "$STAGE" && zip -qr "$ROOT/dist/fermeditech-$STAMP.zip" fermeditech)
echo "Done: dist/fermeditech-$STAMP.zip ($(du -h "$ROOT/dist/fermeditech-$STAMP.zip" | cut -f1))"
