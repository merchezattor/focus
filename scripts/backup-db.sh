#!/usr/bin/env bash
# Dump the deployed database to $FOCUS_BACKUP_DIR (default ~/backups/focus), verified.
# Finds the container by label, so it needs no .env and works from any checkout.
set -euo pipefail
umask 077

db="$(docker ps -q --filter label=com.docker.compose.project=focus --filter label=com.docker.compose.service=db)"
if [ -z "$db" ]; then
	echo "The deployed database is not running, so it cannot be backed up." >&2
	exit 1
fi
dir="${FOCUS_BACKUP_DIR:-$HOME/backups/focus}"
mkdir -p "$dir"
file="$dir/focus-$(date -u +%Y%m%dT%H%M%SZ).dump"
# shellcheck disable=SC2016 # expanded inside the container
docker exec "$db" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$file.partial"
docker exec -i "$db" pg_restore -l < "$file.partial" > /dev/null
mv "$file.partial" "$file"
(cd "$dir" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
echo "Backed up to $file"
