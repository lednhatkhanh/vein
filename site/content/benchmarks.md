# Vein `v0.2.0-dev` Cross-Framework Benchmarks

Reproducible **2×3** HTTP / RFC 10008 `QUERY` benchmarks comparing **Vein (`blood 0.0.23 --release --opt 3`)** against **Go `net/http` (`go 1.27.5`)** and **Rust Axum (`axum 0.8.9`, `rustc 1.101.0`)** with **zero** safety shortcuts disabled in Vein.

## Environment

- **Hardware:** Apple M5 Pro, `arm64`, 18 cores, 48 GiB RAM (`51539607552` bytes)
- **OS:** macOS (`darwin/arm64`)
- **Vein:** `blood 0.0.23` (`#d1b78d0b`, store vintage `#ce5d0f30`), `blood build --release --opt 3`
- **Go baseline:** `go version go1.27.5 darwin/arm64` (`benchmarks/go/`, stdlib `net/http` only)
- **Rust baseline:** `rustc 1.101.0 (4fe83d837 2026-12-22)` (`benchmarks/rust/`, `axum 0.8.9`, `tokio 1.55.0`, `cargo build --release`)
- **Load profile:** `c=16` concurrent keep-alive clients, `warmup=1s`, `duration=3s`, `errors=0`, `127.0.0.1` loopback (no TLS), `VEIN_LOG=error`

## Complete 12-Row Results Matrix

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

## Fairness & Caveats

- **Zero Vein safety shortcuts:** keeps `ServiceRuntime` (default `enable_otlp: false`), `CompiledRoutes`, `vein.log.Redactor`, CSPRNG `Tracer` (W3C propagation; OTLP batch export opt-in via `enable_otlp: true`), `decode_json<T>`, `path_param<u64>`, `Violations`, duplicate-key/depth/trailing-byte `canonicalize_json`, cross-pod `Xxh64` weak `ETag`, and keyed SipHash `QueryCache.get_or_compute` enabled.
- **Baseline differences:** Go `net/http` and Rust Axum omit structured logging/redaction/tracing and duplicate-key JSON rejection; Go uses `fnv64a` + `map[string]` vs Vein's keyed `std.SipHash` + `cache.Loading`.
- **Single loopback run:** results come from a single clean `./benchmarks/run.sh` invocation over `127.0.0.1` HTTP/1.1 keep-alive without TLS.

## Reproduce

```sh
./benchmarks/run.sh
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
