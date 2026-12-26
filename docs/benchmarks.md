# Vein `v0.1.0` Cross-Framework Benchmarks

Reproducible **2×3** HTTP / RFC 10008 `QUERY` benchmarks comparing **Vein (`blood 0.0.23 --release --opt 3`)** against **Go `net/http` (`go 1.27.5`)** and **Rust Axum (`axum 0.8.9`, `rustc 1.101.0`)** with **zero** safety shortcuts disabled in Vein.

## Environment & Methodology

| Field | Value |
|---|---|
| **Hardware** | Apple M5 Pro, `arm64`, 18 cores, 48 GiB RAM (`51539607552` bytes) |
| **OS** | macOS (`darwin/arm64`) |
| **Vein** | `blood 0.0.23` (`#d1b78d0b`, store vintage `#ce5d0f30`), `blood build --release --opt 3` |
| **Go baseline** | `go version go1.27.5 darwin/arm64` (`benchmarks/go/`, stdlib `net/http` only) |
| **Rust baseline** | `rustc 1.101.0 (4fe83d837 2026-12-22)` (`benchmarks/rust/`, `axum 0.8.9`, `tokio 1.55.0`, `cargo build --release`) |
| **Load generator** | Zero-dependency Go HTTP/1.1 keep-alive client (`benchmarks/loadgen/`) |
| **Load profile** | `c=16` concurrent keep-alive clients, `warmup=1s`, `duration=3s`, `errors=0` required |

### Workloads

All three servers implement the exact same three endpoints:

1. **`GET /ping`** — returns `200 application/json` `{"status":"ok"}` (Vein runs on the `Inline` lane with probe trace unsampling).
2. **`POST /items/{id}`** — parses `id: u64`, requires `Content-Type: application/json`, decodes `{"name": str, "count": i64}`, validates `name` non-empty & `<= 128` bytes and `count >= 0` (`422` otherwise), returns `200 application/json`.
3. **`QUERY /search`** (measured as **`query-hit`** and **`query-miss`**) — requires `Content-Type: application/json`, canonicalizes JSON body `{"q": str}` (alternating key order & whitespace for `query-hit`), keys cache by `X-Tenant` `scope_key` + canonicalized body, sets `Cache-Control: private` & `ETag`, returns `200 application/json`.

**No Vein safety shortcuts:** `benchmarks/vein/` keeps full `ServiceRuntime`, `CompiledRoutes`, `vein.log.Redactor`, `Tracer.BatchWithProbes`, `decode_json<T>`, `path_u64`, `Violations`, duplicate-key/depth/trailing-byte `canonicalize_json`, and keyed SipHash `QueryCache.get_or_compute` enabled (`VEIN_LOG=error`).

## Results

| Server | Workload | Requests | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Errors | RSS (KiB / MiB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Vein** | `ping` (`GET /ping`) | 323,855 | **107,262** | **0.112** | **0.283** | **0.476** | 0 | 11,360 / **11.1** |
| Go `net/http` | `ping` (`GET /ping`) | 204,896 | 67,973 | 0.195 | 0.525 | 0.669 | 0 | 23,936 / 23.4 |
| Rust Axum | `ping` (`GET /ping`) | 271,137 | 89,832 | 0.144 | 0.435 | 0.571 | 0 | 9,984 / **9.8** |
| **Vein** | `item` (`POST /items/{id}`) | 193,872 | **64,342** | 0.198 | 0.511 | **0.615** | 0 | 11,360 / 11.1 |
| Go `net/http` | `item` (`POST /items/{id}`) | 177,833 | 59,027 | 0.212 | 0.587 | 0.740 | 0 | 23,936 / 23.4 |
| Rust Axum | `item` (`POST /items/{id}`) | 231,026 | **76,604** | **0.154** | **0.505** | 0.624 | 0 | 9,984 / 9.8 |
| **Vein** | `query-hit` (`QUERY /search`) | 181,487 | **60,237** | 0.210 | 0.536 | 0.642 | 0 | 11,360 / 11.1 |
| Go `net/http` | `query-hit` (`QUERY /search`) | 170,851 | 56,718 | 0.221 | 0.614 | 0.769 | 0 | 23,936 / 23.4 |
| Rust Axum | `query-hit` (`QUERY /search`) | 235,454 | **78,004** | **0.158** | **0.496** | **0.633** | 0 | 9,984 / 9.8 |
| **Vein** | `query-miss` (`QUERY /search`) | 180,036 | **59,764** | 0.217 | 0.535 | 0.645 | 0 | 11,360 / 11.1 |
| Go `net/http` | `query-miss` (`QUERY /search`) | 146,545 | 48,669 | 0.264 | 0.682 | 0.866 | 0 | 23,936 / 23.4 |
| Rust Axum | `query-miss` (`QUERY /search`) | 223,021 | **73,964** | **0.158** | **0.517** | **0.641** | 0 | 9,984 / 9.8 |

*RSS is measured with `ps -o rss= -p <pid>` immediately after completing all 4 workload runs.*

## Internal Microbenchmarks & `@budget` Gates

`pkg/vein/http/bench_tests.blood` enforces zero heap allocations (`@budget(max_heap_allocs: 0)`) on hot pure paths (`vein.trace.validate_request_id`, `vein.http.has_cache_directive`, `vein.http.matches_if_none_match`, `vein.trace.is_probe_span_name`) and runs `std.perf.Bencher` baselines for `validate_request_id`, `has_cache_directive`, `canonicalize_json`, and `CompiledRoutes.compile`. Both tests passed cleanly during the benchmark run.

## Key Observations & Caveats

- **Loopback only:** Server and load generator ran on the same Apple M5 Pro machine over `127.0.0.1` HTTP/1.1 keep-alive without TLS (matching Vein's external proxy architecture). Numbers reflect single-node framework + JSON/cache overhead rather than network saturation.
- **Vein vs. Go `net/http`:** Vein outperformed Go `net/http` across all 4 workloads (`+58%` on `ping`, `+9%` on `item`, `+6%` on `query-hit`, `+23%` on `query-miss`) with lower p50/p95/p99 latencies and **less than half the RSS** (`11.1 MiB` vs `23.4 MiB`).
- **Vein vs. Rust Axum:** On the zero-offload `Inline` `ping` lane, Vein led (`107k` vs `90k` RPS). On the `Worker` lane (`item`, `query-hit`, `query-miss`), Vein ran within `16–23%` of Axum's throughput with matching p99 latency (`0.615–0.645 ms` vs `0.624–0.641 ms`) and similar memory footprint (`11.1 MiB` vs `9.8 MiB`), while additionally executing `ServiceRuntime`'s tracing/redaction pipeline and strict duplicate-key/depth/trailing-byte `canonicalize_json` checks.
- **Baseline differences:** Go `net/http` and Rust Axum baselines do not wire structured logging/redaction/tracing layers or duplicate-key JSON rejection (`serde_json::from_slice` / `encoding/json` accept duplicate keys by default), and Go uses `fnv64a` + `map[string]` while Vein uses keyed `std.SipHash` + bounded `cache.Loading`.
- **Single run:** Published figures are from a single clean `./benchmarks/run.sh` invocation (`c=16`, `warmup=1s`, `duration=3s`). Re-run with longer durations or higher concurrency when tuning specific deployments.

## Reproduce

```sh
./benchmarks/run.sh
# Optional overrides:
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
