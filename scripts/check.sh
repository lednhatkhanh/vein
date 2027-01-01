#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

MODE="${1:-full}"

if [[ "$MODE" != "full" && "$MODE" != "fast" ]]; then
    echo "usage: ./scripts/check.sh [full|fast [test-targets...]]" >&2
    exit 2
fi

./scripts/fmt-check.sh

if grep -Eq 'awslc|allow_ffi' package.lock; then
    echo "error: package.lock contains banned awslc or allow_ffi entry (ADR-026)" >&2
    exit 1
fi

if [[ "$MODE" == "fast" ]]; then
    shift || true
    blood test "$@"
    exit 0
fi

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
blood build --dev examples/tasks-api -o "$TMPDIR_BUILD/tasks-api"
blood build --dev examples/auth-api -o "$TMPDIR_BUILD/auth-api"
blood build --dev site -o "$TMPDIR_BUILD/vein-docs"

"$TMPDIR_BUILD/vein-docs" --export-static "$TMPDIR_BUILD/site-dist" >/dev/null
test -s "$TMPDIR_BUILD/site-dist/index.html"
test -s "$TMPDIR_BUILD/site-dist/benchmarks/index.html"
test -s "$TMPDIR_BUILD/site-dist/docs/http-query/index.html"
test -s "$TMPDIR_BUILD/site-dist/llms.txt"
test -s "$TMPDIR_BUILD/site-dist/llms-full.txt"
test -s "$TMPDIR_BUILD/site-dist/404.html"
test -f "$TMPDIR_BUILD/site-dist/.nojekyll"
test -s "$TMPDIR_BUILD/site-dist/static/site.css"
test -s "$TMPDIR_BUILD/site-dist/static/site.js"
test -s "$TMPDIR_BUILD/site-dist/static/dither-anim.js"
test -s "$TMPDIR_BUILD/site-dist/static/vein.mp4"
test -s "$TMPDIR_BUILD/site-dist/static/logo/vein-favicon.svg"
for slug in architecture http-lanes http-query realtime; do
    grep -q '<figure class="mermaid-diagram">' "$TMPDIR_BUILD/site-dist/docs/$slug/index.html"
    ! grep -q 'prose-code-lang">mermaid<' "$TMPDIR_BUILD/site-dist/docs/$slug/index.html"
done
grep -q '<h2 id="' "$TMPDIR_BUILD/site-dist/docs/http-query/index.html"
grep -q '"kind":"section"' "$TMPDIR_BUILD/site-dist/docs/http-query/index.html"
! grep -q 'hx-boost' "$TMPDIR_BUILD/site-dist/index.html"
grep -q '```mermaid' "$TMPDIR_BUILD/site-dist/docs/architecture.md"

"$TMPDIR_BUILD/vein-cli" doctor --strict --json

"$TMPDIR_BUILD/notes-api" --export-registry | diff -u examples/notes-api/registry.json -
"$TMPDIR_BUILD/notes-api" --export-openapi | diff -u examples/notes-api/openapi.json -
(cd examples/notes-api && "$TMPDIR_BUILD/vein-cli" openapi --check --json)

"$TMPDIR_BUILD/realtime-chat" --export-registry | diff -u examples/realtime-chat/registry.json -
"$TMPDIR_BUILD/realtime-chat" --export-openapi | diff -u examples/realtime-chat/openapi.json -
(cd examples/realtime-chat && "$TMPDIR_BUILD/vein-cli" openapi --check --json)

"$TMPDIR_BUILD/tasks-api" --export-registry | diff -u examples/tasks-api/registry.json -
"$TMPDIR_BUILD/tasks-api" --export-openapi | diff -u examples/tasks-api/openapi.json -
(cd examples/tasks-api && "$TMPDIR_BUILD/vein-cli" openapi --check --json)

"$TMPDIR_BUILD/auth-api" --export-registry | diff -u examples/auth-api/registry.json -
"$TMPDIR_BUILD/auth-api" --export-openapi | diff -u examples/auth-api/openapi.json -
(cd examples/auth-api && "$TMPDIR_BUILD/vein-cli" openapi --check --json)

"$TMPDIR_BUILD/vein-cli" new demo --dir "$TMPDIR_BUILD/demo-minimal" --preset minimal --json >/dev/null
"$TMPDIR_BUILD/vein-cli" new demo --dir "$TMPDIR_BUILD/demo-proxy-orig" --preset production-proxy --json >/dev/null
test ! -e "$TMPDIR_BUILD/demo-minimal/deploy"
diff -u templates/production-proxy/Caddyfile "$TMPDIR_BUILD/demo-proxy-orig/deploy/Caddyfile"
diff -rq -x deploy "$TMPDIR_BUILD/demo-minimal" "$TMPDIR_BUILD/demo-proxy-orig"

REPO_ROOT="$(pwd)"
mkdir -p "$TMPDIR_BUILD/demo-ws"
cp -R "$REPO_ROOT/pkg" "$TMPDIR_BUILD/demo-ws/pkg"
cp -R "$TMPDIR_BUILD/demo-proxy-orig" "$TMPDIR_BUILD/demo-ws/demo"
cat > "$TMPDIR_BUILD/demo-ws/workspace.blood" <<'EOF'
Workspace {
    toolchain: "0.0.30"
    members: ["pkg/vein/*", "demo"]
    grants: [
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    ]
}
EOF
python3 - "$TMPDIR_BUILD/demo-ws/demo/package.blood" <<'PY'
import re, sys
pkg_path = sys.argv[1]
with open(pkg_path, "r", encoding="utf-8") as f:
    src = f.read()
expected_grants = [
    'Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }',
    'Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }',
    'Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }',
    'Grant { via: ["vein.config", "config"], source: .Blood, caps: [.Env, .Fs] }',
    'Grant { via: ["vein.http", "otel.http"], source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }',
]
missing = [g for g in expected_grants if g not in src]
if missing:
    print(f"Generated demo/package.blood missing expected grants: {missing}", file=sys.stderr)
    sys.exit(1)
src = re.sub(
    r'\.Git \{ url: "[^"]+", tag: "[^"]+", path: "([^"]+)" \}',
    lambda m: f'.Path {{ path: "../{m.group(1)}" }}',
    src,
)
src = re.sub(r'^\s*toolchain: "[^"]+"\n', "", src, flags=re.M)
src = re.sub(r'\n    grants: \[.*?\n    \]', "", src, flags=re.S)
with open(pkg_path, "w", encoding="utf-8") as f:
    f.write(src)
PY
(
    cd "$TMPDIR_BUILD/demo-ws"
    blood pkg lock --offline
    blood check demo
    blood lint demo
    blood lint --dead demo
    blood test demo
    blood build --dev demo -o "$TMPDIR_BUILD/demo-proxy"
    (cd demo && "$TMPDIR_BUILD/vein-cli" doctor --strict --json >/dev/null)
)

echo "ok: all vein finish gates passed"
