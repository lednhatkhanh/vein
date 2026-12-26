#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

MODE="${1:-full}"

if [[ "$MODE" == "fast" ]]; then
    ./scripts/fmt-check.sh
    shift || true
    blood test "$@"
    exit 0
fi

if [[ "$MODE" != "full" ]]; then
    echo "usage: ./scripts/check.sh [full|fast [test-targets...]]" >&2
    exit 2
fi

./scripts/fmt-check.sh

if ! CHECK_OUT=$(blood --json check 2>&1); then
    echo "$CHECK_OUT" >&2
    exit 1
fi
echo "ok: blood check"

blood lint
blood lint --dead
blood test

TMPDIR_BUILD=$(mktemp -d)
trap 'rm -rf "$TMPDIR_BUILD"' EXIT

blood build --dev cmd/vein-cli -o "$TMPDIR_BUILD/vein-cli"
blood build --dev examples/notes-api -o "$TMPDIR_BUILD/notes-api"
blood build --dev examples/realtime-chat -o "$TMPDIR_BUILD/realtime-chat"

"$TMPDIR_BUILD/vein-cli" doctor --strict --json

"$TMPDIR_BUILD/notes-api" --export-registry | diff -u examples/notes-api/registry.json -
"$TMPDIR_BUILD/notes-api" --export-openapi | diff -u examples/notes-api/openapi.json -
(cd examples/notes-api && "$TMPDIR_BUILD/vein-cli" openapi --check --json)

"$TMPDIR_BUILD/realtime-chat" --export-registry | diff -u examples/realtime-chat/registry.json -
"$TMPDIR_BUILD/realtime-chat" --export-openapi | diff -u examples/realtime-chat/openapi.json -
(cd examples/realtime-chat && "$TMPDIR_BUILD/vein-cli" openapi --check --json)

"$TMPDIR_BUILD/vein-cli" new drift-check --dir "$TMPDIR_BUILD/drift-check" --preset production-proxy --json >/dev/null
diff -u templates/production-proxy/Caddyfile "$TMPDIR_BUILD/drift-check/deploy/Caddyfile"

echo "ok: all vein finish gates passed"
