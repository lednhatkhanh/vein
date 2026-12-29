# Vein `v0.3.0` Cross-Framework Benchmarks

Reproducible **2×3** HTTP / RFC 10008 `QUERY` benchmarks comparing **Vein (`blood 0.0.26 --release --opt 3`)** against **Go `net/http` (`go 1.27.5`)** and **Rust Axum (`axum 0.8.9`, `rustc 1.101.0`)** with **zero** safety shortcuts disabled in Vein.

## Environment

- **Hardware:** Apple M5 Pro, `arm64`, 18 cores, 48 GiB RAM
- **OS:** macOS (`darwin/arm64`)
- **Vein:** `blood 0.0.26` (`#26b18274`, store vintage `#33f2e756`), `blood build --release --opt 3`
- **Go baseline:** `go version go1.27.5 darwin/arm64` (stdlib `net/http` only)
- **Rust baseline:** `rustc 1.101.0 (4fe83d837 2026-12-22)` (`axum 0.8.9`, `tokio 1.55.0`, `cargo build --release`)
- **Load profile:** `c=16` concurrent keep-alive clients, `warmup=1s`, `duration=3s`, `errors=0`, `127.0.0.1` loopback (no TLS), `VEIN_LOG=error`

## Complete 12-Row Results Matrix

| Server | Workload | Requests | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Errors | RSS (KiB / MiB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Vein** | `ping` (`GET /ping`) | 311,570 | **103,229** | **0.117** | **0.320** | **0.499** | 0 | 6,368 / **6.2** |
| Go `net/http` | `ping` (`GET /ping`) | 198,420 | 65,802 | 0.199 | 0.540 | 0.709 | 0 | 24,992 / 24.4 |
| Rust Axum | `ping` (`GET /ping`) | 275,554 | 91,309 | 0.141 | 0.427 | 0.564 | 0 | 9,824 / 9.6 |
| **Vein** | `item` (`POST /items/{id}`) | 181,455 | 60,230 | 0.211 | 0.534 | 0.651 | 0 | 6,368 / **6.2** |
| Go `net/http` | `item` (`POST /items/{id}`) | 169,846 | 56,378 | 0.217 | 0.624 | 0.802 | 0 | 24,992 / 24.4 |
| Rust Axum | `item` (`POST /items/{id}`) | 236,829 | **78,530** | **0.151** | **0.497** | **0.626** | 0 | 9,824 / 9.6 |
| **Vein** | `query-hit` (`QUERY /search`) | 178,110 | 59,125 | 0.218 | 0.541 | 0.661 | 0 | 6,368 / **6.2** |
| Go `net/http` | `query-hit` (`QUERY /search`) | 170,612 | 56,639 | 0.223 | 0.616 | 0.784 | 0 | 24,992 / 24.4 |
| Rust Axum | `query-hit` (`QUERY /search`) | 221,433 | **73,433** | **0.163** | **0.517** | **0.643** | 0 | 9,824 / 9.6 |
| **Vein** | `query-miss` (`QUERY /search`) | 172,924 | 57,409 | 0.228 | 0.545 | 0.674 | 0 | 6,368 / **6.2** |
| Go `net/http` | `query-miss` (`QUERY /search`) | 152,678 | 50,696 | 0.254 | 0.664 | 0.848 | 0 | 24,992 / 24.4 |
| Rust Axum | `query-miss` (`QUERY /search`) | 217,667 | **72,198** | **0.160** | **0.531** | **0.671** | 0 | 9,824 / 9.6 |

## Fairness & Caveats

- **Zero Vein safety shortcuts:** keeps `ServiceRuntime` (default `enable_otlp: false`), `CompiledRoutes`, `vein.core.sanitize_str` + `vein.log.Redactor`, CSPRNG `Tracer`, fail-closed `headers.blood` & pre-buffering `413` checks, `decode_json<T>`, `path_param<u64>`, `Violations`, duplicate-key/depth/trailing-byte `canonicalize_json`, cross-pod `Xxh64` weak `ETag`, and keyed SipHash `QueryCache.get_or_compute` enabled.
- **Baseline differences:** Go `net/http` and Rust Axum omit structured logging, redaction, tracing, and duplicate-key JSON rejection; Go uses `fnv64a` + `map[string]` instead of Vein's keyed `std.SipHash` + bounded cache.
- **Single loopback run:** numbers come from a single clean `./benchmarks/run.sh` run over `127.0.0.1` HTTP/1.1 keep-alive without TLS (`844,059` Vein requests, `0` errors).

## Reproduce

```sh
./benchmarks/run.sh
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
