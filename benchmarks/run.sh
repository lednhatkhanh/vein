#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
BIN_DIR="$PWD/benchmarks/bin"
mkdir -p "$BIN_DIR"

CONCURRENCY="${CONCURRENCY:-16}"
WARMUP="${WARMUP:-1s}"
DURATION="${DURATION:-3s}"

echo "==> building loadgen (go)"
(cd benchmarks/loadgen && go build -o "$BIN_DIR/loadgen" .)

echo "==> building bench-go (go net/http)"
(cd benchmarks/go && go build -o "$BIN_DIR/bench-go" .)

echo "==> building bench-rust (rust axum)"
(cd benchmarks/rust && cargo build --release && cp target/release/bench-rust "$BIN_DIR/bench-rust")

echo "==> building bench-vein (blood --release --opt 3)"
blood build --release --opt 3 benchmarks/vein -o "$BIN_DIR/bench-vein"

echo "==> vein internal microbenchmarks (std.perf.Bencher)"
blood test -k 'std.perf.Bencher' pkg/vein/http/bench_tests.blood --show-output

run_server_suite() {
    local label="$1"
    local port="$2"
    shift 2
    local cmd=("$@")

    echo ""
    echo "### Server: $label (port $port)"
    VEIN_PORT="$port" PORT="$port" VEIN_LOG="error" "${cmd[@]}" >/dev/null 2>&1 &
    local pid=$!
    trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' RETURN

    local ready=0
    for _ in $(seq 1 100); do
        if curl -sf "http://127.0.0.1:${port}/ping" >/dev/null 2>&1; then
            ready=1
            break
        fi
        sleep 0.05
    done
    if [[ "$ready" -ne 1 ]]; then
        echo "error: $label failed to become ready on port $port" >&2
        return 1
    fi

    for wl in ping item query-hit query-miss; do
        "$BIN_DIR/loadgen" -url "http://127.0.0.1:${port}" -workload "$wl" -c "$CONCURRENCY" -w "$WARMUP" -d "$DURATION"
    done
    local rss_kb
    rss_kb=$(ps -o rss= -p "$pid" | tr -d ' ')
    echo "{\"server\":\"$label\",\"rss_kb\":${rss_kb:-0}}"
}

echo ""
echo "==> hardware & toolchains"
echo "arch: $(uname -m)"
echo "cpu: $(sysctl -n machdep.cpu.brand_string 2>/dev/null || echo unknown)"
echo "cpus: $(sysctl -n hw.ncpu 2>/dev/null || nproc)"
echo "mem_bytes: $(sysctl -n hw.memsize 2>/dev/null || echo unknown)"
echo "blood: $(blood --version)"
echo "go: $(go version)"
echo "rustc: $(rustc --version)"
echo "load: c=$CONCURRENCY warmup=$WARMUP duration=$DURATION"

run_server_suite "vein" 18090 "$BIN_DIR/bench-vein"
run_server_suite "go-nethttp" 18091 "$BIN_DIR/bench-go"
run_server_suite "rust-axum" 18092 "$BIN_DIR/bench-rust"

echo "ok: benchmarks complete"
