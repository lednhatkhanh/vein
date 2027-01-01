# Vein `v0.5.0` Cross-Framework Benchmarks

Reproducible **2×3** HTTP / RFC 10008 `QUERY` benchmarks comparing **Vein (`blood 0.0.30 --release --opt 3`)** against **Go `net/http` (`go 1.27.5`)** and **Rust Axum (`axum 0.8.9`, `rustc 1.101.0`)** with **zero** safety shortcuts disabled in Vein.

## Environment

- **Hardware:** Apple M5 Pro, `arm64`, 18 cores, 48 GiB RAM
- **OS:** macOS (`darwin/arm64`)
- **Vein:** `blood 0.0.30` (`#76630ce8`, store vintage `#0a10e4f8`), `blood build --release --opt 3`
- **Go baseline:** `go version go1.27.5 darwin/arm64` (stdlib `net/http` only)
- **Rust baseline:** `rustc 1.101.0 (4fe83d837 2026-12-22)` (`axum 0.8.9`, `tokio 1.55.0`, `cargo build --release`)
- **Load profile:** `c=16` concurrent keep-alive clients, `warmup=1s`, `duration=3s`, `errors=0`, `127.0.0.1` loopback (no TLS), `VEIN_LOG=error`

## Complete 12-Row Results Matrix

| Server | Workload | Requests | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Errors | RSS (KiB / MiB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Vein** | `ping` (`GET /ping`) | 314,815 | **104,288** | **0.113** | **0.306** | **0.487** | 0 | 6,320 / **6.2** |
| Go `net/http` | `ping` (`GET /ping`) | 207,732 | 68,916 | 0.192 | 0.514 | 0.660 | 0 | 23,440 / 22.9 |
| Rust Axum | `ping` (`GET /ping`) | 280,625 | 92,986 | 0.139 | 0.423 | 0.555 | 0 | 9,472 / 9.2 |
| **Vein** | `item` (`POST /items/{id}`) | 186,955 | 62,056 | 0.203 | 0.524 | 0.634 | 0 | 6,320 / **6.2** |
| Go `net/http` | `item` (`POST /items/{id}`) | 177,985 | 59,074 | 0.210 | 0.588 | 0.731 | 0 | 23,440 / 22.9 |
| Rust Axum | `item` (`POST /items/{id}`) | 255,030 | **84,540** | **0.147** | **0.462** | **0.599** | 0 | 9,472 / 9.2 |
| **Vein** | `query-hit` (`QUERY /search`) | 190,680 | 63,290 | 0.203 | 0.519 | **0.625** | 0 | 6,320 / **6.2** |
| Go `net/http` | `query-hit` (`QUERY /search`) | 174,427 | 57,908 | 0.214 | 0.607 | 0.765 | 0 | 23,440 / 22.9 |
| Rust Axum | `query-hit` (`QUERY /search`) | 232,105 | **76,965** | **0.154** | **0.508** | 0.632 | 0 | 9,472 / 9.2 |
| **Vein** | `query-miss` (`QUERY /search`) | 189,621 | 62,939 | 0.213 | **0.511** | **0.618** | 0 | 6,320 / **6.2** |
| Go `net/http` | `query-miss` (`QUERY /search`) | 150,795 | 50,077 | 0.260 | 0.655 | 0.831 | 0 | 23,440 / 22.9 |
| Rust Axum | `query-miss` (`QUERY /search`) | 223,609 | **74,165** | **0.158** | 0.516 | 0.638 | 0 | 9,472 / 9.2 |

## Fairness & Caveats

- **Zero Vein safety shortcuts:** keeps `ServiceRuntime` (default `enable_otlp: false`), `CompiledRoutes`, `vein.core.sanitize_str` + `vein.log.Redactor`, CSPRNG `Tracer`, fail-closed `headers.blood` & pre-buffering `413` checks, `decode_json<T>`, `path_param<u64>`, `Violations`, duplicate-key/depth/trailing-byte `canonicalize_json`, cross-pod `Xxh64` weak `ETag`, and keyed SipHash `QueryCache.get_or_compute` enabled.
- **Baseline differences:** Go `net/http` and Rust Axum omit structured logging, redaction, tracing, and duplicate-key JSON rejection; Go uses `fnv64a` + `map[string]` instead of Vein's keyed `std.SipHash` + bounded cache.
- **Single loopback run:** numbers come from a single clean `./benchmarks/run.sh` run over `127.0.0.1` HTTP/1.1 keep-alive without TLS (`882,071` Vein requests, `0` errors).

## Reproduce

```sh
./benchmarks/run.sh
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
