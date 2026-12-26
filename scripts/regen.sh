#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

TMPDIR_BUILD=$(mktemp -d)
trap 'rm -rf "$TMPDIR_BUILD"' EXIT

blood build --dev examples/notes-api -o "$TMPDIR_BUILD/notes-api"
blood build --dev examples/realtime-chat -o "$TMPDIR_BUILD/realtime-chat"
blood build --dev examples/tasks-api -o "$TMPDIR_BUILD/tasks-api"
blood build --dev examples/auth-api -o "$TMPDIR_BUILD/auth-api"
blood build --dev cmd/vein-cli -o "$TMPDIR_BUILD/vein-cli"

"$TMPDIR_BUILD/notes-api" --export-registry > examples/notes-api/registry.json
(cd examples/notes-api && "$TMPDIR_BUILD/vein-cli" openapi --json)

"$TMPDIR_BUILD/realtime-chat" --export-registry > examples/realtime-chat/registry.json
(cd examples/realtime-chat && "$TMPDIR_BUILD/vein-cli" openapi --json)

"$TMPDIR_BUILD/tasks-api" --export-registry > examples/tasks-api/registry.json
(cd examples/tasks-api && "$TMPDIR_BUILD/vein-cli" openapi --json)

"$TMPDIR_BUILD/auth-api" --export-registry > examples/auth-api/registry.json
(cd examples/auth-api && "$TMPDIR_BUILD/vein-cli" openapi --json)

echo "ok: regenerated examples/{notes-api,realtime-chat,tasks-api,auth-api}/{registry.json,openapi.json}"
