#!/usr/bin/env bash
# Nightly backup: database dump + uploaded files (local storage only). Run from cron on the server, e.g.
#   15 2 * * *  /opt/fermeditech/deploy/backup.sh /var/backups/fermeditech >> /var/log/fermeditech-backup.log 2>&1
# Copy the backup folder off the server (another region or provider): a backup on the same disk is not a backup.
set -euo pipefail
DEST="${1:?usage: backup.sh <backup-folder> [days-to-keep]}"
KEEP_DAYS="${2:-14}"
cd "$(dirname "$0")"
COMPOSE=(docker compose -f compose.yml --env-file .env)
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$DEST"

# --single-transaction: a consistent snapshot without locking the website out.
"${COMPOSE[@]}" exec -T db sh -c 'exec mysqldump -u fermeditech -p"$MYSQL_PASSWORD" --single-transaction --no-tablespaces --default-character-set=utf8mb4 fermeditech' \
  | gzip > "$DEST/db-$STAMP.sql.gz"
# Files: with STORAGE_DRIVER=s3 use the provider's versioning/replication instead; this archive is then empty.
"${COMPOSE[@]}" exec -T api tar -C /data -czf - storage > "$DEST/storage-$STAMP.tar.gz"

find "$DEST" -name 'db-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
find "$DEST" -name 'storage-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "[backup] $STAMP done: $(du -h "$DEST/db-$STAMP.sql.gz" | cut -f1) database, $(du -h "$DEST/storage-$STAMP.tar.gz" | cut -f1) files"
