#!/usr/bin/env bash
# Dump the deployed database, then have Komodo build and deploy `main` from GitHub as the stack
# `focus`, wait for it, and fail if it fails (ADR 0005). It deploys what is merged, not this
# checkout. The address and API key come from $KOMODO_ENV_FILE; the key is never printed.
set -euo pipefail

env_file="${KOMODO_ENV_FILE:-$HOME/.config/komodo/agent-claude.env}"
if [ ! -r "$env_file" ]; then
	echo "No Komodo key at $env_file: run this on the Komodo host, or set KOMODO_ENV_FILE." >&2
	exit 1
fi
# shellcheck disable=SC1090
. "$env_file"

bash "$(dirname "$0")/backup-db.sh"

# komodo <path> <json>: one API call.
komodo() {
	curl --silent --show-error --fail-with-body --max-time 60 \
		--config <(printf 'header = "x-api-key: %s"\nheader = "x-api-secret: %s"\n' \
			"$KOMODO_API_KEY" "$KOMODO_API_SECRET") \
		--header 'content-type: application/json' --data "$2" "$KOMODO_ADDRESS/$1"
}

update="$(komodo execute/DeployStack '{"stack":"focus"}')"
id="$(jq -er '._id["$oid"]' <<< "$update")"
echo "Deploying focus (Komodo update $id)"

# A failed poll says nothing about the deploy, so it is retried; only a run of them gives up.
failed_polls=0
for _ in $(seq 300); do
	if [ "$(jq -r .status <<< "$update")" = Complete ]; then
		jq -r '.logs[] | (if .success then "ok      " else "FAILED  " end) + .stage' <<< "$update"
		if [ "$(jq -r .success <<< "$update")" = true ]; then
			exit 0
		fi
		jq -r '.logs[] | select(.success | not) | .stdout[-3000:], .stderr[-3000:]' <<< "$update" >&2
		exit 1
	fi
	sleep 2
	if polled="$(komodo read/GetUpdate "{\"id\":\"$id\"}")"; then
		update="$polled"
		failed_polls=0
	else
		failed_polls=$((failed_polls + 1))
		if [ "$failed_polls" -ge 10 ]; then
			echo "Lost contact with Komodo. The deploy may still be running: look at update $id." >&2
			exit 1
		fi
	fi
done
echo "Still running after 10 minutes: look at the stack in Komodo." >&2
exit 1
