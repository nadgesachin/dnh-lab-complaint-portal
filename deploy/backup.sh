#!/usr/bin/env bash
# Daily backup of MongoDB + uploaded photos, keeps last 14 days.
# cron:  30 2 * * * /opt/dnh-lab-portal/deploy/backup.sh >> /var/log/dnh-lab-backup.log 2>&1
set -euo pipefail
MONGO_URI="${MONGO_URI:-mongodb://127.0.0.1:27017/dnh_lab_complaints}"
UPLOAD_DIR="${UPLOAD_DIR:-/var/lib/dnh-lab/uploads}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/dnh-lab}"
STAMP=$(date +%F_%H%M)
mkdir -p "$BACKUP_DIR"
mongodump --uri="$MONGO_URI" --archive="$BACKUP_DIR/db_$STAMP.archive.gz" --gzip
tar -czf "$BACKUP_DIR/uploads_$STAMP.tar.gz" -C "$(dirname "$UPLOAD_DIR")" "$(basename "$UPLOAD_DIR")"
find "$BACKUP_DIR" -type f -mtime +14 -delete
echo "$(date -Is) backup ok: $STAMP"
# Restore: mongorestore --uri="$MONGO_URI" --archive=db_<stamp>.archive.gz --gzip --drop
