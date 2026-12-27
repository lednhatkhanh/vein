#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if (( $# > 1 )); then
    echo "usage: ./scripts/security-check.sh [pr|deep]" >&2
    exit 2
fi

MODE="${1:-pr}"
VEIN_SKIP_FUZZ="${VEIN_SKIP_FUZZ:-0}"

if [[ "$MODE" != "pr" && "$MODE" != "deep" ]]; then
    echo "usage: ./scripts/security-check.sh [pr|deep]" >&2
    exit 2
fi

if [[ "$VEIN_SKIP_FUZZ" != "0" && "$VEIN_SKIP_FUZZ" != "1" ]]; then
    echo "VEIN_SKIP_FUZZ must be 0 or 1 (got '$VEIN_SKIP_FUZZ')" >&2
    exit 2
fi

FUZZ_PKGS=(pkg/vein/http pkg/vein/log pkg/vein/auth pkg/vein/config pkg/vein/trace)

echo "==> blood test --asan (native tests)"
blood test --asan --skip-tag fuzz

echo "==> blood test --ubsan (native tests)"
blood test --ubsan --skip-tag fuzz

if [[ "$MODE" == "pr" ]]; then
    if [[ "$VEIN_SKIP_FUZZ" == "0" ]]; then
        echo "==> blood test --fuzz 200 (VM tape tests)"
        blood test --fuzz 200 --tag fuzz "${FUZZ_PKGS[@]}"
    else
        echo "==> skipping VM fuzz (VEIN_SKIP_FUZZ=1)"
    fi
else
    echo "==> blood test --tsan (native tests)"
    blood test --tsan --skip-tag fuzz

    echo "==> blood test --release (native tests)"
    blood test --release --skip-tag fuzz

    if [[ "$VEIN_SKIP_FUZZ" == "0" ]]; then
        echo "==> blood test --fuzz 15s (VM tape tests)"
        blood test --fuzz 15s --tag fuzz "${FUZZ_PKGS[@]}"
    else
        echo "==> skipping VM fuzz (VEIN_SKIP_FUZZ=1)"
    fi
fi

echo "ok: security-check ($MODE) passed"
