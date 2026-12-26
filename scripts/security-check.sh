#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> blood test --asan (native tests)"
blood test --asan --skip-tag fuzz

echo "==> blood test --ubsan (native tests)"
blood test --ubsan --skip-tag fuzz

echo "==> blood test --fuzz 100 (VM tape tests)"
blood test --fuzz 100 --tag fuzz pkg/vein/http pkg/vein/log pkg/vein/auth

echo "ok: security-check passed"
