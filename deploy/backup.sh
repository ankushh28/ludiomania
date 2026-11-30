#!/usr/bin/env bash
# Daily database backup. Run from anywhere:  bash /home/ubuntu/ludomania/deploy/backup.sh
# - writes a compressed dump to ./backups (kept 14 days)
# - if S3_BACKUP_BUCKET is set in .env AND the server has an IAM role that allows it, also copies the dump to S3
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
mkdir -p backups
FILE="backups/ludo-$(date +%F-%H%M).gz"
$COMPOSE exec -T mongo mongodump --db ludo --archive --gzip > "$FILE"
[ -s "$FILE" ] || { echo "backup is empty, something is wrong" >&2; rm -f "$FILE"; exit 1; }
find backups -name 'ludo-*.gz' -mtime +14 -delete
BUCKET=$(grep -E '^S3_BACKUP_BUCKET=' .env 2>/dev/null | cut -d= -f2- || true)
if [ -n "${BUCKET:-}" ]; then
  command -v aws >/dev/null || { echo "aws cli not installed, skipping S3 copy" >&2; exit 0; }
  aws s3 cp "$FILE" "s3://$BUCKET/$(basename "$FILE")"
fi
echo "backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
