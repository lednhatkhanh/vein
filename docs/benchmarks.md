# Vein `v0.2.0-dev` Cross-Framework Benchmarks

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

**No Vein safety shortcuts:** `benchmarks/vein/` keeps full `ServiceRuntime` (default `enable_otlp: false`), `CompiledRoutes`, `vein.log.Redactor`, CSPRNG `Tracer` (W3C propagation; OTLP batch export opt-in via `enable_otlp: true`), `decode_json<T>`, `path_param<u64>`, `Violations`, duplicate-key/depth/trailing-byte `canonicalize_json`, cross-pod `Xxh64` weak `ETag`, and keyed SipHash `QueryCache.get_or_compute` enabled (`VEIN_LOG=error`).

## Results

| Server | Workload | Requests | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Errors | RSS (KiB / MiB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Vein** | `ping` (`GET /ping`) | 279,487 | **92,585** | **0.133** | **0.400** | **0.572** | 0 | 6,784 / **6.6** |
| Go `net/http` | `ping` (`GET /ping`) | 194,975 | 64,689 | 0.204 | 0.543 | 0.706 | 0 | 23,600 / 23.0 |
| Rust Axum | `ping` (`GET /ping`) | 263,318 | 87,243 | 0.147 | 0.440 | 0.585 | 0 | 9,520 / 9.3 |
| **Vein** | `item` (`POST /items/{id}`) | 174,110 | 57,796 | 0.217 | 0.555 | 0.711 | 0 | 6,784 / **6.6** |
| Go `net/http` | `item` (`POST /items/{id}`) | 165,298 | 54,877 | 0.223 | 0.644 | 0.844 | 0 | 23,600 / 23.0 |
| Rust Axum | `item` (`POST /items/{id}`) | 220,175 | **73,009** | **0.162** | **0.522** | **0.671** | 0 | 9,520 / 9.3 |
| **Vein** | `query-hit` (`QUERY /search`) | 172,883 | 57,394 | 0.220 | **0.565** | **0.726** | 0 | 6,784 / **6.6** |
| Go `net/http` | `query-hit` (`QUERY /search`) | 159,607 | 52,988 | 0.234 | 0.662 | 0.854 | 0 | 23,600 / 23.0 |
| Rust Axum | `query-hit` (`QUERY /search`) | 193,847 | **64,311** | **0.175** | 0.581 | 0.804 | 0 | 9,520 / 9.3 |
| **Vein** | `query-miss` (`QUERY /search`) | 175,954 | 58,414 | 0.222 | 0.548 | 0.693 | 0 | 6,784 / **6.6** |
| Go `net/http` | `query-miss` (`QUERY /search`) | 142,280 | 47,255 | 0.273 | 0.698 | 0.897 | 0 | 23,600 / 23.0 |
| Rust Axum | `query-miss` (`QUERY /search`) | 216,440 | **71,774** | **0.165** | **0.530** | **0.692** | 0 | 9,520 / 9.3 |

*RSS is measured with `ps -o rss= -p <pid>` immediately after completing all 4 workload runs.*

## Internal Microbenchmarks & `@budget` Gates

`pkg/vein/http/bench_tests.blood` enforces zero heap allocations (`@budget(max_heap_allocs: 0)`) on hot pure paths (`vein.trace.validate_request_id`, `vein.http.has_cache_directive`, `vein.http.matches_if_none_match`, `vein.trace.is_probe_span_name`) and runs `std.perf.Bencher` baselines for `validate_request_id`, `has_cache_directive`, `canonicalize_json`, and `CompiledRoutes.compile`. Both tests passed cleanly during the benchmark run.

## Key Observations & Caveats

- **Loopback only:** Server and load generator ran on the same Apple M5 Pro machine over `127.0.0.1` HTTP/1.1 keep-alive without TLS (matching Vein's external proxy architecture). Numbers reflect single-node framework + JSON/cache overhead rather than network saturation.
- **Vein vs. Go `net/http`:** Vein outperformed Go `net/http` across all 4 workloads (`+43%` on `ping`, `+5%` on `item`, `+8%` on `query-hit`, `+24%` on `query-miss`) with lower p50/p95/p99 latencies and **0.29× the RSS** (`6.6 MiB` vs `23.0 MiB`).
- **Vein vs. Rust Axum:** On the zero-offload `Inline` `ping` lane, Vein led (`92.6k` vs `87.2k` RPS, `+6%`). On the `Worker` lane (`item`, `query-hit`, `query-miss`), Vein ran within `11–21%` of Axum's throughput with lower `query-hit` p99 (`0.726 ms` vs `0.804 ms`), matching `query-miss` p99 (`0.693 ms` vs `0.692 ms`), and **29% lower RSS** (`6.6 MiB` vs `9.3 MiB` — reflecting `v0.2.0` opt-in OTLP avoiding eager `SharedBatchProcessor` allocation), while executing `ServiceRuntime`'s redaction/W3C trace propagation pipeline and strict duplicate-key/depth/trailing-byte `canonicalize_json` checks.
- **Baseline differences:** Go `net/http` and Rust Axum baselines do not wire structured logging/redaction/tracing layers or duplicate-key JSON rejection (`serde_json::from_slice` / `encoding/json` accept duplicate keys by default), and Go uses `fnv64a` + `map[string]` while Vein uses keyed `std.SipHash` + bounded `cache.Loading`.
- **Single run:** Published figures are from a single clean `./benchmarks/run.sh` invocation (`c=16`, `warmup=1s`, `duration=3s`). Re-run with longer durations or higher concurrency when tuning specific deployments.

## Reproduce

```sh
./benchmarks/run.sh
# Optional overrides:
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
