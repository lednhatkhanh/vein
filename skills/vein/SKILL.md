---
name: vein
description: Build, test, inspect, and ship Vein backend services on Blood v0.0.23 with explicit caps, RFC 10008 HTTP QUERY, SSE & RFC 6455 WebSockets, OpenAPI 3.2, CRI-safe logging, and W3C tracing.
---

# Vein (`blood 0.0.23`)

**Agent-first, human-ergonomic** backend framework over Blood `v0.0.23` (`#d1b78d0b`), targeting **`v0.1.0`** (`ADR-018`, `ADR-019`).

- **Core rules:** Agent-first ergonomics (explicit inside `pkg/vein/*`, low-ceremony & statically inspectable `needs`/`fails` outside — one canonical API per task, zero hidden magic, zero `v0.2+` speculative/test-only bloat), track latest Blood (zero back-compat shims, OpenAPI `3.2.0`-only), standards-first (`ADR-015`), maximize Blood power, never trade safety/correctness for speed, built-in 5-stage graceful shutdown, zero SQL/Redis deps inside `vein.*`.
- **Contributors:** Read `docs/PHILOSOPHY.md` (10-point checklist), `docs/DECISIONS.md` (`ADR-001`–`ADR-023`), and `ROADMAP.md` before changing framework code.
- **Fast inner loop:**
  1. `./scripts/check.sh fast pkg/vein/<pkg>` (or `blood test`)
  2. `vein openapi --check --json`
  3. `./scripts/check.sh` (fmt, check, lint, dead, test, build, `doctor --strict`, drift)
- **Inspect live signatures:** `blood map --sig 'vein.*'`, `blood show --docs <symbol>`.

## Packages & Capability Ceilings

| Package | Path | Role |
|---|---|---|
| `vein.core` | `pkg/vein/core/` | `caps: []` — `SchemaIR` (`FieldDef.*`/`TypeDef.*`, `OpKind.{Query,Mutation,Stream,BidiStream}`), `Context`, `Error` (13 variants) + `Violations`, `@derive(std.Json)` `Registry`, `openapi_json` (`3.2.0` w/ `{param}` & `query_params`) |
| `vein.config` | `pkg/vein/config/` | `caps: [.Env, .Fs]` — `VEIN_ENV` `.env`/TOML precedence over `pkg/config`, domain `Value` decoders (`DurationMs`, `ByteSize`, `CommaList`, `SampleRatio`, `NonEmptySecret`), `RuntimeConfig` + `*_ENV_KEYS`, `explain_sources` |
| `vein.log` | `pkg/vein/log/` | CRI-safe JSONL (`<= 14 KiB`), `Pretty`, priority-drop `AsyncSink`/`AsyncDrain`, `Redactor` (ECMA-48 CSI/C1/`U+2028`), `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` + `2xx` probe demotion |
| `vein.trace` | `pkg/vein/trace/` | `RequestIdPolicy`, `otel.Baggage`/`parse_tracestate`, `in_span*`, `ClientPropagator`, `new_prod_tracer_state()`, `Tracer.Batch`/`BatchWithProbes`, OTLP helpers, `flush_traces_and_logs`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `CompiledRoutes`, `RouteSpec.from_op` / `verify_registry_routes`, `ServiceRuntime` (zero-closure bootstrap), `AuthLayer` / `Authenticator` / `AuthPolicy.from_registry` / `ProxyAuth` (all 4 hooks), `require_tenant`, `CookiePolicy` / `CsrfPolicy` (`check_cookie_csrf`), `cors_allow_credentials`, `decode_json<T>` / `path_*` / `query_*`, `probe_routes`, `ServerLifecycle`, RFC 10008 `QUERY` + `QueryCache.get_or_compute`, SSE & RFC 6455 WS |
| `vein.auth` | `pkg/vein/auth/` | Opt-in quarantined (`ADR-023`): pre-audit `JwtAuth`/`sign_jwt`/`verify_jwt` (`pkg/jwt` HS*/EdDSA), SHA-256 `SessionAuth`/`SessionStore`, concurrency-capped OWASP `PasswordHasher` (`Argon2id`, `503` + `Retry-After`) |
| `vein.test` | `pkg/vein/test/` | `Harness`, `Harness.Runtime` (non-shadowed `SseHub`), `StaticAuth`, `with_app`, `TestExchange` (both lanes), `{post,put,patch,query}_json_of<T>`, `expect_json<T>`, `@inline with_live_tcp`/`with_live_unix`, `open_sse_*`, `connect_ws_*` |
| `vein-cli` | `cmd/vein-cli/` | `std.cli` (`--json` envelopes): `new` (`--preset`, standalone `.Git`), `map`, `openapi`, `doctor`, `guide`, `completion` |

## CLI Quick Reference

- `vein new <name> [--dir <path>] [--preset minimal|production-proxy|<git-url>] [--dry-run] [--diff] [--force] [--json]`
- `vein map [--registry-json <path>] [--filter <text>] [--json]`
- `vein openapi [--registry-json <path>] [--out <path>] [--check] [--dry-run] [--json]`
- `vein doctor [--root <path>] [--strict] [--json]`
- `vein guide [topic] [--json]` (`db`, `realtime` included) · `vein completion [bash|zsh|fish] [--json]` · `vein --version`

## Write This / Not (`blood 0.0.23`)

| Write This | Not |
|---|---|
| `vein.core.Context` (with `cancelled: bool`) | storing `CancelToken` in `Context` (not `Portable`) |
| `vein.core.Error` + `vein.core.openapi_json(reg)` | `*Err` names or duplicate OpenAPI renderers |
| `vein.http.ServiceRuntime.{init, Runtime, serve, release}` + `http.Client.Host` | manual 90-line `main.blood` wiring or callback-based runners |
| `vein.http.AuthLayer(policy)` + `Authenticator` (`ProxyAuth`/`SessionAuth`/`JwtAuth`) | wrapping only `inline`/`worker` with `..` on auth layers (bypasses SSE/WS!) |
| `vein.http.CookiePolicy` + `check_cookie_csrf` (`CsrfPolicy.from_cors_origins`) | hand-rolled cookie flags (missing `__Host-`/`Secure` on `SameSite=None`) or skipping CSRF |
| `vein.test.StaticAuth(principal, scheme_name)` in tests | real crypto/JWT setup for route authorization tests |
| `RouteSpec.from_op(id, op)` + `verify_registry_routes` | hand-copying `Registry` fields into `RouteSpec` |
| `decode_json<T>(req)` + `Violations` + `QueryCache.get_or_compute` | raw manual body decoding or omitting `scope_key` (cross-principal cache leak) |
| `RouteSpec { method: .Get \| .Query, sse: .Some(SseOptions {}), .. }` + `dispatch_sse` | logging raw SSE/WS payloads or forgetting `http.SseHub.MemoryWithKey` |
| `RouteSpec { method: .Get, lane: .Inline, ws: .Some(WsOptions { allowed_origins: [...] }), .. }` | `ws` on `.Worker` lane (`501`) or `allowed_origins: ["*"]` (CSWSH) |
| `sender.share()` into `WsHub.join` + `hub.leave_all(info.conn_id)` in `on_ws_close` | leaking linear `WsSender` / `WsHub` / `HttpStream` / `WsConn` handles |
| `vein.http.ServerLifecycle.is_ready()` + `serve_*_with_lifecycle` | unbounded `MemoryCollector` or missing `on_shutdown` flush in prod |
| `vein.trace.new_prod_tracer_state` / `new_tracer_state` (CSPRNG) | `otel.Tracer.seeded` in production (tests only; flagged by `vein doctor`) |
| `vein.config.load_runtime_config()` + `*_ENV_KEYS` + `log.Filter.By(filter)` | assuming `@config.Config(env: ...)` reads `std.sys.Env` without `Snapshot` keys |
| `AsyncSink` with active `AsyncDrain` pump + `flush_traces_and_logs` | providing `AsyncSink` without draining `AsyncDrain` until shutdown |
| `std.url.push_with_query(mut u, base, "q", q, .Percent)` | raw `$q` interpolation in outbound URL query strings |
| `vein.test.Harness` + `with_app` / `@inline with_live_tcp` & `with_live_unix` | nesting `Harness.Runtime` + `SseHub.MemoryWithKey` in the same `provide` block |
| `std.SecureMap.with_key(sip_key)` / `std.SipHash.sip_hash` pre-hash | unseeded `std.Map` / raw untrusted keys in `cache.Loading` |
| `vein.trace.ClientPropagator` / `send_traced` | bare `http.Client` losing `X-Request-Id`/`traceparent` |
| `std.time.millis(25i64)` · `http.FlightId.new(0u64)` · `$$ref` in JSON literals | `millis(25u64)` · `FlightId {}` · unescaped `$ref` · `let mut` · `@derive(Clone)` |
| `TempDir.new_in("/tmp", "vs")` for Unix socket tests on macOS | long `TMPDIR` paths (> 104-byte `sun_path` limit) |

## RFC 10008 `QUERY` & Realtime HTTP Defaults

- **`QUERY`:** No-sniff `Content-Type` (`400` missing/malformed, `415` + RFC 9651 `Accept-Query` unsupported), `Accept` (`406`), `Vary: Accept`, weak/list `If-None-Match` (`304`), `Cache-Control: private` default, `cors_config_for_routes` includes `QUERY`, opt-in `compat_post_fallback` (`classify_route_id` + `Deprecation: @<epoch>` + `Sunset`).
- **SSE (`OpKind.Stream`):** Works on `GET` and `QUERY` (`Accept: text/event-stream`), forwards `Last-Event-ID`, exports OpenAPI `3.2.0` `itemSchema`, auto-runs `SseHub.unsubscribe_all` on close, emits `sse.close` summary without payload bodies.
- **WebSocket (`OpKind.BidiStream`):** Inline `GET` only (`BodyPlan.Discard`), mandatory explicit `WsOptions.allowed_origins`, exports OpenAPI `3.2.0` `101`, enforces client masking (`1002`), max message size (`1009`), UTF-8 (`1007`), bounded `max_ws_connections` (`503` + `Retry-After`), sends `1001 Going Away` on `ServerLifecycle` shutdown, emits `ws.close` summary.

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 (and edge JWT/`forward_auth` in production) externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, and `run_tls*` are banned everywhere. Per `ADR-023`, `pkg/jwt` and cryptographic `std.crypto.*` are quarantined strictly inside opt-in `pkg/vein/auth/` (`pre_audit_vein_auth` advisory warning + `Production` startup `Warn`; `examples/auth-api/`). `SipKey`, `Secret`, `SecretBytes`, and `Wipe` are allowed everywhere. For SQL, keep zero SQL deps in `vein.*` and wrap Blood's `pkg/sql` behind an app-owned `shareable service` (see `examples/tasks-api/` and `vein guide db`). See `SECURITY.md` and `./scripts/security-check.sh`.
