#!/bin/bash
set -e

ENV_FILE=/www/wwwroot/dazzling-star/backend/.env
DB_PASS=$(grep '^DB_PASSWORD=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' | tr -d "'")
DB_USER=$(grep '^DB_USER=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' | tr -d "'")
DB_NAME=$(grep '^DB_NAME=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' | tr -d "'")
DB_HOST=$(grep '^DB_HOST=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' | tr -d "'")
DB_PORT=$(grep '^DB_PORT=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' | tr -d "'")

echo "=== DB Info ==="
echo "Host: $DB_HOST:$DB_PORT, DB: $DB_NAME, User: $DB_USER"

export PGPASSWORD="$DB_PASS"

echo ""
echo "=== [1] Pre-migration check ==="
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c \
"SELECT column_name FROM information_schema.columns WHERE table_name='storyboard_grids' AND column_name IN ('beat_id','beat_index','segments_count','is_per_beat','source_segments_json') ORDER BY column_name;"

echo ""
echo "=== [2] Run migration 004 ==="
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f /tmp/004_storyboard_grid_per_beat.sql

echo ""
echo "=== [3] Post-migration verify ==="
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c \
"SELECT column_name, data_type, column_default FROM information_schema.columns WHERE table_name='storyboard_grids' AND column_name IN ('beat_id','beat_index','segments_count','is_per_beat','source_segments_json') ORDER BY column_name;"

echo ""
echo "=== [4] Index verify ==="
psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c \
"SELECT indexname FROM pg_indexes WHERE tablename='storyboard_grids' AND indexname LIKE '%per_beat%';"

unset PGPASSWORD
echo ""
echo "Migration 004 completed."
