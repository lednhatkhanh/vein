# Vein `v0.1.0` Cross-Framework Benchmarks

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
| **Vein** | `ping` (`GET /ping`) | 323,855 | **107,262** | **0.112** | **0.283** | **0.476** | 0 | 11,360 / 11.1 |
| Go `net/http` | `ping` (`GET /ping`) | 204,896 | 67,973 | 0.195 | 0.525 | 0.669 | 0 | 23,936 / 23.4 |
| Rust Axum | `ping` (`GET /ping`) | 271,137 | 89,832 | 0.144 | 0.435 | 0.571 | 0 | 9,984 / **9.8** |
| **Vein** | `item` (`POST /items/{id}`) | 193,872 | 64,342 | 0.198 | 0.511 | **0.615** | 0 | 11,360 / 11.1 |
| Go `net/http` | `item` (`POST /items/{id}`) | 177,833 | 59,027 | 0.212 | 0.587 | 0.740 | 0 | 23,936 / 23.4 |
| Rust Axum | `item` (`POST /items/{id}`) | 231,026 | **76,604** | **0.154** | **0.505** | 0.624 | 0 | 9,984 / **9.8** |
| **Vein** | `query-hit` (`QUERY /search`) | 181,487 | 60,237 | 0.210 | 0.536 | 0.642 | 0 | 11,360 / 11.1 |
| Go `net/http` | `query-hit` (`QUERY /search`) | 170,851 | 56,718 | 0.221 | 0.614 | 0.769 | 0 | 23,936 / 23.4 |
| Rust Axum | `query-hit` (`QUERY /search`) | 235,454 | **78,004** | **0.158** | **0.496** | **0.633** | 0 | 9,984 / **9.8** |
| **Vein** | `query-miss` (`QUERY /search`) | 180,036 | 59,764 | 0.217 | 0.535 | 0.645 | 0 | 11,360 / 11.1 |
| Go `net/http` | `query-miss` (`QUERY /search`) | 146,545 | 48,669 | 0.264 | 0.682 | 0.866 | 0 | 23,936 / 23.4 |
| Rust Axum | `query-miss` (`QUERY /search`) | 223,021 | **73,964** | **0.158** | **0.517** | **0.641** | 0 | 9,984 / **9.8** |

## Fairness & Caveats

- **Zero Vein safety shortcuts:** keeps `ServiceRuntime`, `CompiledRoutes`, `vein.log.Redactor`, `Tracer.BatchWithProbes`, `decode_json<T>`, `path_u64`, `Violations`, duplicate-key/depth/trailing-byte `canonicalize_json`, and keyed SipHash `QueryCache.get_or_compute` enabled.
- **Baseline differences:** Go `net/http` and Rust Axum omit structured logging/redaction/tracing and duplicate-key JSON rejection; Go uses `fnv64a` + `map[string]` vs Vein's keyed `std.SipHash` + `cache.Loading`.
- **Single loopback run:** results come from a single clean `./benchmarks/run.sh` invocation over `127.0.0.1` HTTP/1.1 keep-alive without TLS.

## Reproduce

```sh
./benchmarks/run.sh
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
