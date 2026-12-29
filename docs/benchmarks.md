# Vein `v0.3.0` Cross-Framework Benchmarks

Reproducible **2×3** HTTP / RFC 10008 `QUERY` benchmarks comparing **Vein (`blood 0.0.26 --release --opt 3`)** against **Go `net/http` (`go 1.27.5`)** and **Rust Axum (`axum 0.8.9`, `rustc 1.101.0`)** with **zero** safety shortcuts disabled in Vein.

## Environment & Methodology

| Field | Value |
|---|---|
| **Hardware** | Apple M5 Pro, `arm64`, 18 cores, 48 GiB RAM (`51539607552` bytes) |
| **OS** | macOS (`darwin/arm64`) |
| **Vein** | `blood 0.0.26` (`#26b18274`, store vintage `#33f2e756`), `blood build --release --opt 3` |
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

*RSS is measured with `ps -o rss= -p <pid>` immediately after completing all 4 workload runs.*

## Internal Microbenchmarks & `@budget` Gates

`pkg/vein/http/bench_tests.blood` enforces zero heap allocations (`@budget(max_heap_allocs: 0)`) on hot pure paths (`vein.trace.validate_request_id`, `vein.http.has_cache_directive`, `vein.http.matches_if_none_match`, `vein.trace.is_probe_span_name`) and runs `std.perf.Bencher` baselines for `validate_request_id`, `has_cache_directive`, `canonicalize_json`, and `CompiledRoutes.compile`. Both tests passed cleanly during the benchmark run.

## Key Observations & Caveats

- **Loopback only:** Server and load generator ran on the same Apple M5 Pro machine over `127.0.0.1` HTTP/1.1 keep-alive without TLS (matching Vein's external proxy architecture). Numbers reflect single-node framework + JSON/cache overhead rather than network saturation.
- **Vein vs. Go `net/http`:** Vein outperformed Go `net/http` across all 4 workloads (`+57%` on `ping`, `+7%` on `item`, `+4%` on `query-hit`, `+13%` on `query-miss`) with lower p50/p95/p99 latencies and **0.25× the RSS** (`6.2 MiB` vs `24.4 MiB`).
- **Vein vs. Rust Axum:** On the zero-offload `Inline` `ping` lane, Vein led (`103.2k` vs `91.3k` RPS, `+13%`, sub-`0.5 ms` p99 at `0.499 ms` vs `0.564 ms`). On the `Worker` lane (`item`, `query-hit`, `query-miss`), Vein ran within `19–23%` of Axum's throughput with matching `query-miss` p99 (`0.674 ms` vs `0.671 ms`) and **35% lower RSS** (`6.2 MiB` vs `9.6 MiB`), while executing `ServiceRuntime`'s redaction/W3C trace propagation pipeline, fail-closed multi-header & pre-buffering `413` checks, and strict duplicate-key/depth/trailing-byte `canonicalize_json` checks.
- **Baseline differences:** Go `net/http` and Rust Axum baselines do not wire structured logging/redaction/tracing layers or duplicate-key JSON rejection (`serde_json::from_slice` / `encoding/json` accept duplicate keys by default), and Go uses `fnv64a` + `map[string]` while Vein uses keyed `std.SipHash` + bounded `cache.Loading`.
- **Single run:** Published figures are from a single clean `./benchmarks/run.sh` invocation (`c=16`, `warmup=1s`, `duration=3s`, `844,059` Vein requests, `0` errors). Re-run with longer durations or higher concurrency when tuning specific deployments.

## Reproduce

```sh
./benchmarks/run.sh
# Optional overrides:
CONCURRENCY=64 WARMUP=2s DURATION=10s ./benchmarks/run.sh
```
