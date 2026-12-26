---
name: vein
description: Build, test, inspect, and ship Vein backend services on Blood v0.0.23 with explicit caps, RFC 10008 HTTP QUERY, OpenAPI 3.2, CRI-safe logging, and W3C tracing.
---

# Vein (`blood 0.0.23`)

Protocol-agnostic backend framework over Blood `v0.0.23` (`#d1b78d0b`).

- **Core rules:** Track latest Blood (zero back-compat shims, OpenAPI 3.2-only), standards-first (Blood std/pkg/lexicon + IETF/W3C/OpenAPI 3.2/JSON Schema 2020-12/OTel SemConv/CRI specs), maximize Blood power (build only what Blood lacks), never trade correctness/security/idioms for speed, explicit over implicit (`caps`, route lanes, `BodyPlan`, media types, `needs`/`fails`), built-in 5-stage graceful shutdown, zero SQL deps inside `vein.*`.
- **Contributors:** Read `docs/PHILOSOPHY.md` (9-point checklist), `docs/DECISIONS.md` (ADRs), and `ROADMAP.md` (official tracker) before changing framework code.
- **Fast inner loop:**
  1. `blood test` (or `blood test --engine vm pkg/vein/core`)
  2. `vein openapi --check`
  3. `blood --json check && blood lint && blood build`
- **Inspect live signatures:** `blood map --sig 'vein.*'`, `blood show --docs vein.http.openapi`.

## Packages & Capability Ceilings

| Package | Path | Role |
|---|---|---|
| `vein.core` | `pkg/vein/core/` | `caps: []` — `SchemaIR`, `Context`, `Error` (13 variants), `@derive(std.Json)` `Registry`, `describe_json`, canonical `openapi_json` (`3.2`) |
| `vein.config` | `pkg/vein/config/` | `caps: [.Env, .Fs]` — `VEIN_ENV` `.env`/TOML precedence over `pkg/config`, domain `Value` decoders (`DurationMs`, `ByteSize`, `CommaList`, `SampleRatio`, `NonEmptySecret`), composable runtime configs + `*_ENV_KEYS`, `explain_sources` |
| `vein.log` | `pkg/vein/log/` | CRI-safe atomic JSONL (`<= 14 KiB`), `PrettyDev`, non-blocking `AsyncSink`/`AsyncDrain` (priority drop shedding), `Redactor` (CSI/C1/`U+2028`), `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` + `2xx` probe demotion |
| `vein.trace` | `pkg/vein/trace/` | `RequestIdPolicy`, `otel.Baggage`/`parse_tracestate`, `in_span*`, `ClientPropagator`, `new_prod_tracer_state()`, `Tracer.Batch`/`BatchWithProbes`, OTLP env helpers, `flush_traces_and_logs`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `CompiledRoutes` (`http.MethodSet` `Allow`), `AdapterExchangeCompiled`/`AdapterWorkerCompiled`, `ServerLifecycle` + 5-stage graceful shutdown (`serve_*_with_lifecycle` / `serve_*_with_hooks`), `http.ProblemDetails`, RFC 10008 `QUERY`, `QueryHandleStore`, `scope_key`-isolated `QueryCache` |
| `vein.test` | `pkg/vein/test/` | `Harness`, `Harness.Runtime` (incl. `ready` toggle for `ServerLifecycle`), `with_app`, `TestExchange` (both lanes + shared `check_request_head`), `query()`, non-trapping `expect_*` |
| `vein-cli` | `cmd/vein-cli/` | `std.cli` (`cli.matches`/`cli.report`): `new` (`--preset`), `map`, `openapi` (single-source), `doctor`, `guide`, `completion`, reserved `db` stub |

## CLI Quick Reference

- `vein new <name> [--dir <path>] [--preset minimal|production-proxy|<git-url>] [--dry-run] [--diff] [--force] [--json]`
- `vein map [--registry-json <path>] [--filter <text>] [--protocol <proto>] [--json]`
- `vein openapi [--registry-json <path>] [--out <path>] [--check] [--dry-run] [--json]`
- `vein doctor [--root <path>] [--strict] [--json]`
- `vein guide [topic] [--json]` · `vein completion [bash|zsh|fish] [--json]` · `vein db [--json]` (reserved)

## Write This / Not (`blood 0.0.23`)

| Write This | Not |
|---|---|
| `vein.core.Context` (with `cancelled: bool`) | `CallCtx` or storing `CancelToken` in `Context` (not `Portable`) |
| `vein.core.Error` | `AppError` or `*Err` (violates lexicon lint) |
| `http.Method` (incl. `.Query`) | custom `HttpMethod` enum |
| `vein.http.AdapterExchangeCompiled` + `shareable AdapterWorkerCompiled` | blocking I/O inside `http.App` |
| wrapping `layer` on `vein.http.Dispatcher` + plain guard fns | custom `Middleware`/`Interceptor` trait or JSON wrapper codegen |
| `QueryCache.compute_key(route_id, scope_key, ...)` | omitting tenant/principal `scope_key` (cross-principal cache leak) |
| `vein.log.new_sink_state()` | raw `Shared<Mutex<u64>>` for `vein.log.Sink` |
| `vein.http.ServerLifecycle.is_ready()` + `serve_*_with_hooks` | unbounded `MemoryCollector` or missing `on_shutdown` flush in prod |
| `vein.trace.new_tracer_state()` (CSPRNG) for `Tracer.Batch` | `otel.Tracer.seeded` in production (tests only; flagged by `vein doctor`) |
| `vein.config.load_runtime_config()` + `*_ENV_KEYS` | assuming `@config.Config(env: ...)` reads `std.sys.Env` directly (reads `Snapshot`) |
| `vein.log.AsyncSink` + `vein.trace.flush_traces_and_logs` | blocking stdout writes or closing logs before OTLP flush in prod |
| `std.url.push_with_query(mut u, base, "q", q, .Percent)` / `std.url.encode_component` | raw `$q` interpolation in outbound URL query strings |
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
- `compat_post_fallback: true` is strictly opt-in (emits RFC 9745 `Deprecation: @<epoch>` + `Sunset`).
- `Accept-Query` items are validated per RFC 9651 (`q=` rejected); `Vary: Accept` emitted when multiple media types are produced; `If-None-Match` supports weak `W/` + comma lists (`304` on `QUERY`).
- `vein.http.cors_config_for_routes` explicitly includes `QUERY` in `allow_methods` (`pkg/http` default omits it).

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Never ship unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, or cryptographic `std.crypto` primitives (`SipKey`, `Secret`, `SecretBytes` are safe and excluded by `vein doctor`).
