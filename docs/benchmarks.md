# Vein `v0.5.0` Cross-Framework Benchmarks

Reproducible **2×3** HTTP / RFC 10008 `QUERY` benchmarks comparing **Vein (`blood 0.0.30 --release --opt 3`)** against **Go `net/http` (`go 1.27.5`)** and **Rust Axum (`axum 0.8.9`, `rustc 1.101.0`)** with **zero** safety shortcuts disabled in Vein.

## Environment & Methodology

| Field | Value |
|---|---|
| **Hardware** | Apple M5 Pro, `arm64`, 18 cores, 48 GiB RAM (`51539607552` bytes) |
| **OS** | macOS (`darwin/arm64`) |
| **Vein** | `blood 0.0.30` (`#76630ce8`, store vintage `#0a10e4f8`), `blood build --release --opt 3` |
| **Go baseline** | `go version go1.27.5 darwin/arm64` (`benchmarks/go/`, stdlib `net/http` only) |
| **Rust baseline** | `rustc 1.101.0 (4fe83d837 2026-12-22)` (`benchmarks/rust/`, `axum 0.8.9`, `tokio 1.55.0`, `cargo build --release`) |
| **Load generator** | Zero-dependency Go HTTP/1.1 keep-alive client (`benchmarks/loadgen/`) |
| **Load profile** | `c=16` concurrent keep-alive clients, `warmup=1s`, `duration=3s`, `errors=0` required |

### Workloads

All three servers implement the exact same three endpoints:

1. **`GET /ping`** — returns `200 application/json` `{"status":"ok"}` (Vein runs on the `Inline` lane with probe trace unsampling).
2. **`POST /items/{id}`** — parses `id: u64`, requires `Content-Type: application/json`, decodes `{"name": str, "count": i64}`, validates `name` non-empty & `<= 128` bytes and `count >= 0` (`422` otherwise), returns `200 application/json`.
3. **`QUERY /search`** (measured as **`query-hit`** and **`query-miss`**) — requires `Content-Type: application/json`, canonicalizes JSON body `{"q": str}` (alternating key order & whitespace for `query-hit`), keys cache by `X-Tenant` `scope_key` + canonicalized body, sets `Cache-Control: private` & `ETag`, returns `200 application/json`.

**No Vein safety shortcuts:** `benchmarks/vein/` keeps full `ServiceRuntime` (default `enable_otlp: false`), `CompiledRoutes`, `vein.core.sanitize_str` + `vein.log.Redactor`, CSPRNG `Tracer` (W3C propagation; OTLP batch export opt-in via `enable_otlp: true`), fail-closed `headers.blood` & pre-buffering `413` checks, `decode_json<T>`, `path_param<u64>`, `Violations`, duplicate-key/depth/trailing-byte `canonicalize_json`, cross-pod `Xxh64` weak `ETag`, and keyed SipHash `QueryCache.get_or_compute` enabled (`VEIN_LOG=error`).

## Results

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

*RSS is measured with `ps -o rss= -p <pid>` immediately after completing all 4 workload runs.*

## Internal Microbenchmarks & `@budget` Gates

`pkg/vein/http/bench_tests.blood` enforces zero heap allocations (`@budget(max_heap_allocs: 0)`) on hot pure paths (`vein.trace.validate_request_id`, `vein.http.has_cache_directive`, `vein.http.matches_if_none_match`, `vein.trace.is_probe_span_name`) and runs `std.perf.Bencher` baselines for `validate_request_id`, `has_cache_directive`, `canonicalize_json`, and `CompiledRoutes.compile`. Both tests passed cleanly during the benchmark run.

## Key Observations & Caveats

- **Loopback only:** Server and load generator ran on the same Apple M5 Pro machine over `127.0.0.1` HTTP/1.1 keep-alive without TLS (matching Vein's external proxy architecture). Numbers reflect single-node framework + JSON/cache overhead rather than network saturation.
- **Vein vs. Go `net/http`:** Vein outperformed Go `net/http` across all 4 workloads (`+51%` on `ping`, `+5%` on `item`, `+9%` on `query-hit`, `+26%` on `query-miss`) with lower p50/p95/p99 latencies and **0.27× the RSS** (`6.2 MiB` vs `22.9 MiB`).
- **Vein vs. Rust Axum:** On the zero-offload `Inline` `ping` lane, Vein led (`104.3k` vs `93.0k` RPS, `+12%`, sub-`0.5 ms` p99 at `0.487 ms` vs `0.555 ms`). On the `Worker` lane (`item`, `query-hit`, `query-miss`), Vein achieved lower p99 latency than Axum on both `query-hit` (`0.625 ms` vs `0.632 ms`) and `query-miss` (`0.618 ms` vs `0.638 ms`, plus lower p95 at `0.511 ms` vs `0.516 ms`), ran within `15–27%` of Axum's throughput, and used **33% lower RSS** (`6.2 MiB` vs `9.2 MiB`), while executing `ServiceRuntime`'s redaction/W3C trace propagation pipeline, fail-closed multi-header & pre-buffering `413` checks, and strict duplicate-key/depth/trailing-byte `canonicalize_json` checks.
- **Baseline differences:** Go `net/http` and Rust Axum baselines do not wire structured logging/redaction/tracing layers or duplicate-key JSON rejection (`serde_json::from_slice` / `encoding/json` accept duplicate keys by default), and Go uses `fnv64a` + `map[string]` while Vein uses keyed `std.SipHash` + bounded `cache.Loading`.
- **Single run:** Published figures are from a single clean `./benchmarks/run.sh` invocation (`c=16`, `warmup=1s`, `duration=3s`, `882,071` Vein requests, `0` errors). Re-run with longer durations or higher concurrency when tuning specific deployments.

## Reproduce

```sh
./benchmarks/run.sh
# Optional overrides:
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
