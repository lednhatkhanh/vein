---
name: vein
description: Build, test, inspect, and ship Vein backend services on Blood v0.0.23 with explicit caps, RFC 10008 HTTP QUERY, OpenAPI 3.2, CRI-safe logging, and W3C tracing.
---

# Vein (`blood 0.0.23`)

Protocol-agnostic backend framework over Blood `v0.0.23` (`#d1b78d0b`).

- **Core rules:** Track latest Blood (zero back-compat shims), explicit over implicit (`caps`, route lanes, `BodyPlan`, media types, `needs`/`fails`), zero SQL deps inside `vein.*`.
- **Fast inner loop:**
  1. `blood test` (or `blood test --engine vm pkg/vein/core`)
  2. `vein gen --check && vein openapi --check`
  3. `blood --json check && blood lint && blood build`
- **Inspect live signatures:** `blood map --sig 'vein.*'`, `blood show --docs vein.http.openapi`.

## Packages & Capability Ceilings

| Package | Path | Role |
|---|---|---|
| `vein.core` | `pkg/vein/core/` | `caps: []` — `SchemaIR`, `Context`, `Error` (13 variants), `ResponseTransform`, `Registry`, `describe_json` |
| `vein.log` | `pkg/vein/log/` | CRI-safe atomic JSONL (`<= 14 KiB` cap), `Redactor` layer, `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` + `2xx` probe demotion |
| `vein.trace` | `pkg/vein/trace/` | `RequestIdPolicy`, W3C `traceparent`/`tracestate` + allowlisted `baggage`, `in_span`/`in_span_result`, `ClientPropagator`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `AdapterExchange` + `shareable AdapterWorker`, RFC 9457 Problem Details, RFC 10008 `QUERY`, `QueryHandleStore`, `QueryCache`, `openapi` (`3.2`), `serve_tcp_on_signals`/`serve_unix_on_signals` |
| `vein.test` | `pkg/vein/test/` | `Harness`, `Harness.Runtime`, `with_app`, `TestExchange` (runs **both** `Inline` and `Worker` lanes), `query()`, non-trapping `expect_*` assertions |
| `vein-cli` | `cmd/vein-cli/` | `new`, `map`, `gen`, `openapi`, `doctor`, `guide`, `completion`, reserved `db` stub |

## Write This / Not (`blood 0.0.23`)

| Write This | Not |
|---|---|
| `vein.core.Context` (with `cancelled: bool`) | `CallCtx` or storing `CancelToken` in `Context` (not `Portable`) |
| `vein.core.Error` | `AppError` or `*Err` (violates lexicon lint) |
| `http.Method` (incl. `.Query`) | custom `HttpMethod` enum |
| `vein.http.AdapterExchange` + `shareable AdapterWorker` | blocking I/O inside `http.App` |
| `vein.test.Harness` + `Harness.Runtime` + `with_app` | manual `Ring`/`MemoryCollector`/`Tracer`/`TestExchange` wiring or bare `http.TestServer` |
| `std.tasks.CancelSource.share()` across `fork`/`Channel` | moving `CancelToken` across tasks |
| `std.SecureMap.with_key(sip_key)` / `std.SipHash.sip_hash` pre-hash | unseeded `std.Map` / raw keys in `cache.Loading` |
| `vein.log.emit_access` / `std.Log` + `vein.log.Redactor` | raw `print` / `dbg()` in handlers |
| `vein.trace.ClientPropagator` / `send_traced` | bare `http.Client` losing `X-Request-Id`/`traceparent` |
| `std.time.millis(25i64)` | `std.time.millis(25u64)` |
| `http.FlightId.new(0u64)` | `http.FlightId {}` (`raw` is `priv`) |
| `std.bytes.Bytes.clear()` or fresh `""` in pure tests | `str.clear()` (demotes pure tests to `HostEffectful`) |
| `$$ref` in JSON string literals | `$ref` (interpolates variable `ref`) |
| `let x = ...` (auto-derive `Clone` on non-linear types) | `let mut` or `@derive(Clone)` |
| `priv fn` for internal helpers in binaries | bare `fn` (triggers `unwired_export`) |
| `TempDir.new_in("/tmp", "vs")` for Unix socket tests on macOS | long `TMPDIR` paths (> 104-byte `sun_path` limit) |

## RFC 10008 HTTP `QUERY` Defaults

- No-sniff `Content-Type` (`400` if missing/malformed, `415` + `Accept-Query` if unsupported).
- `Accept` negotiation (`406` if unsatisfiable).
- `Cache-Control: private` by default (`no-store` if sensitive; opt into shared caching explicitly).
- `QueryResult.with_equivalent_uri` (`Location` / `303`) vs `.with_snapshot_uri` (`Content-Location`); companion `GET` auto-registered via `RouteSpec.handle_prefix`.
- `compat_post_fallback: true` is strictly opt-in (emits `Deprecation: true` + `Sunset`).
- `vein.http.cors_config_for_routes` explicitly includes `QUERY` in `allow_methods` (`pkg/http` default omits it).

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Never ship unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, or cryptographic `std.crypto` primitives (`SipKey`, `Secret`, `SecretBytes` are safe and excluded by `vein doctor`).
