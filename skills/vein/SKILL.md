---
name: vein
description: Build, test, inspect, and ship Vein backend services on Blood v0.0.23 with explicit caps, RFC 10008 HTTP QUERY, SSE & RFC 6455 WebSockets, OpenAPI 3.2, CRI-safe logging, and W3C tracing.
---

# Vein (`blood 0.0.23`)

**Agent-first, human-ergonomic** backend framework over Blood `v0.0.23` (`#d1b78d0b`), targeting **`v0.2.0`** (`ADR-018`, `ADR-019`, `ADR-024`).

- **Core rules:** Agent-first ergonomics (explicit inside `pkg/vein/*`, low-ceremony & statically inspectable `needs`/`fails` outside — one canonical API per task, zero hidden magic, zero speculative/test-only bloat), track latest Blood (zero back-compat shims, OpenAPI `3.2.0`-only), standards-first (`ADR-015`), maximize Blood power, never trade safety/correctness for speed, built-in 5-stage graceful shutdown, zero SQL/Redis deps inside `vein.*`.
- **Contributors:** Read `docs/PHILOSOPHY.md` (10-point checklist), `docs/DECISIONS.md` (`ADR-001`–`ADR-024`), and `ROADMAP.md` before changing framework code.
- **Fast inner loop:**
  1. `./scripts/check.sh fast pkg/vein/<pkg>` (or `blood test`)
  2. `vein openapi --check --json`
  3. `./scripts/check.sh` (fmt, check, lint, dead, test, build, `doctor --strict`, drift, offline `vein new demo`)
- **Inspect live signatures:** `blood map --sig 'vein.*'`, `blood show --docs <symbol>`.

## Packages & Capability Ceilings

| Package | Path | Role |
|---|---|---|
| `vein.core` | `pkg/vein/core/` | `caps: []` — `SchemaIR` (`FieldDef.*`/`TypeDef.*`, `ParamDef`, `HttpBinding`, `PROBE_*_PATH`, `Registry.add_probes()`), `Context`, `Error` (13 variants) + `Violations`, `Registry`, `openapi_json` (`3.2.0`) |
| `vein.config` | `pkg/vein/config/` | `caps: [.Env, .Fs]` — `VEIN_ENV` env/TOML precedence over `pkg/config`, `env_secret`, `DurationMs`, `ByteSize`, `CommaList`, `SampleRatio`, `NonEmptySecret`, `RuntimeConfig`, `enable_otlp`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`, `explain_sources` |
| `vein.log` | `pkg/vein/log/` | CRI-safe JSONL (`<= 14 KiB`), `Pretty`, priority-drop `AsyncSink`/`AsyncDrain`, `Redactor` (ECMA-48 CSI/C1/`U+2028`), `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` + `2xx` probe demotion |
| `vein.trace` | `pkg/vein/trace/` | `RequestIdPolicy`, `otel.Baggage`/`parse_tracestate`, `in_span*`, `ClientPropagator`, `new_prod_tracer_state()`, `Tracer.Batch`, OTLP helpers, bounded `flush_traces_bounded`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `routes.blood` (`CompiledRoutes`, `routes_from_registry`, `RouteEntry`, `CsrfMode`), `realtime.blood` (`RealtimeHandle`), `ws_hub.blood` (`WsHub`, `WsEnqueueOutcome`), `ServiceRuntime` (`serve()` / opt-in `serve_with_otlp()`), `AuthLayer` / `Authenticator` / `AuthPolicy.from_registry` / `ProxyAuth` (all 4 hooks, pre-`.Public` CSRF), `CookiePolicy` / `CsrfPolicy`, `decode_json<T>` / `path_param<T>` / `decode_query<Q>` / `decode_form<Q>` / `redirect` / `serve_static`, `ServerLifecycle`, RFC 10008 `QUERY` + binary `QueryCache.get_or_compute` / `Xxh64` weak `ETag` / `invalidate_route`, SSE & RFC 6455 WS |
| `vein.auth` | `pkg/vein/auth/` | Opt-in quarantined (`ADR-023`, `ADR-024`): pre-audit `JwtAuth`/`sign_jwt`/`verify_jwt` (`JwtSigningKey`/`JwtVerifyKey`, `accepted_audiences`), schema-less `SessionAuth`/`SessionResolver`/linear `SessionToken` (`mint_session_token`), concurrency-capped OWASP `PasswordHasher` (`verify_optional` w/ startup `dummy_phc`, `max_verify_*`) |
| `vein.test` | `pkg/vein/test/` | `Harness`, `Harness.Runtime` (no-op `SseHub` — never nest `SseHub.MemoryWithKey` in the same `provide`), `StaticAuth`, `with_app`, `TestExchange(config, compiled)`, `{post,put,patch,query}_json_of<T>`, `expect_json<T>`, `with_live_tcp`/`with_live_unix`, `open_sse_*`, `connect_ws_*` |
| `vein-cli` | `cmd/vein-cli/` | `std.cli` (`--json` envelopes): `new` (`--preset`, standalone `.Git`), `map`, `openapi`, `doctor` (`ADR-002` dep ban), `guide`, `completion` |

## CLI Quick Reference

- `vein new <name> [--dir <path>] [--preset minimal|production-proxy|<git-url>] [--dry-run] [--diff] [--force] [--json]`
- `vein map [--registry-json <path>] [--filter <text>] [--json]`
- `vein openapi [--registry-json <path>] [--out <path>] [--check] [--dry-run] [--json]`
- `vein doctor [--root <path>] [--strict] [--json]`
- `vein guide [topic] [--json]` (`db`, `auth`, `realtime` included) · `vein completion [bash|zsh|fish] [--json]` · `vein --version`

## Write This / Not (`blood 0.0.23`)

| Write This | Not |
|---|---|
| `reg.add_probes()` + `routes_from_registry(reg, [RouteEntry { .. }])?` + `require_route` | `RouteSpec.from_op` / `verify_registry_routes` (deleted in `v0.2.0`) / duplicate `SEARCH_ROUTE` |
| `svc.serve()` (no `http.Client.Host`) or `enable_otlp: true` + `svc.serve_with_otlp()` | ambient OTLP spawning or passing `http.Client.Host` unconditionally |
| `path_param<T>` / `decode_query<Q>` / `decode_form<Q>` / `redirect` / `serve_static` | `path_u64`/`path_str` or bare `http.serve_file` (serves dotfiles!) |
| `QueryCache.new(sip_key, svc.query_cache_config())` **after** `ServiceRuntime.init` | calling `QueryCache.new` with raw `(max_entries, ttl_ns, stale_ns)` |
| `AuthLayer(policy)` + `RouteEntry { csrf_mode: .RequireBrowserOrigin }` on `/login` | manual `check_cookie_csrf` on `.Public` routes or skipping CSRF |
| `SessionResolver` (1 method) + `mint_session_token()` + `SessionToken.into_raw`/`release` | deleted `SessionStore`/`StoredSession` or `Secret<str>` (`str` is not `Wipe`) |
| `PasswordHasher.verify_optional(hasher, ctx, pw, stored_opt)` | deleted `verify_password` or ignoring `ctx.trace` parenting |
| `JwtSigningKey` / `JwtVerifyKey` (32-byte base64url-no-pad) + `accepted_audiences` | deleted `JwtKey`, 64-hex Ed25519 keys, or single `audience` string |
| `vein.config.env_secret("JWT_SIGNING_KEY")` | manual `Env.var` + `NonEmptySecret.from_config` boilerplate |
| `vein.http.CookiePolicy` + `CsrfPolicy.from_cors_origins` | hand-rolled cookie flags (missing `__Host-` / `Secure` on `SameSite=None`) |
| `vein.test.StaticAuth(principal, scheme_name)` in tests | real crypto/JWT setup for route authorization tests |
| `decode_json<T>(req)` + `Violations` + `QueryCache.get_or_compute` | raw manual body decoding or omitting `scope_key` |
| `RouteSpec { method: .Get \| .Query, sse: .Some(SseOptions {}), .. }` + `dispatch_sse` | logging raw SSE/WS payloads or forgetting `http.SseHub.MemoryWithKey` |
| `RouteSpec { method: .Get, lane: .Inline, ws: .Some(WsOptions { allowed_origins: [...] }), .. }` | `ws` on `.Worker` lane (`501`) or `allowed_origins: ["*"]` (CSWSH) |
| `sender.share()` into `WsHub.join` + `hub.leave_all(info.conn_id)` in `on_ws_close` | leaking linear `WsSender` / `WsHub` / `HttpStream` / `WsConn` handles |
| `vein.trace.new_prod_tracer_state` / `new_tracer_state` (CSPRNG) | `otel.Tracer.seeded` in production (flagged by `vein doctor`) |
| `std.SecureMap.with_key(sip_key)` / `std.SipHash.sip_hash` pre-hash | unseeded `std.Map` / raw untrusted keys in `cache.Loading` |
| `vein.trace.ClientPropagator` | bare `http.Client` losing `X-Request-Id`/`traceparent` |
| `TempDir.new_in("/tmp", "vs")` for Unix socket tests on macOS | long `TMPDIR` paths (> 104-byte `sun_path` limit) |

## RFC 10008 `QUERY` & Realtime HTTP Defaults

- **`QUERY`:** No-sniff `Content-Type` (`400`/`415` + RFC 9651 `Accept-Query`), `Accept` (`406`), merged `Vary: Accept` (when multiple `produced_media_types`), binary `http.Body.Bytes`, cross-pod `Xxh64` weak `ETag` (`304` parity), `Cache-Control: private` default (`public` only when `trust_body_keyed_shared_cache && scope_key == "public"`), pod-local `invalidate_route`, opt-in `compat_post_fallback` (`Deprecation`/`Sunset`).
- **SSE (`OpKind.Stream`):** `GET`/`QUERY` (`Accept: text/event-stream`), `Last-Event-ID`, OpenAPI `3.2.0` `itemSchema`, `SseHub.unsubscribe_all` on close, `nosniff`, zero-payload `sse.close`.
- **WebSocket (`OpKind.BidiStream`):** Inline `GET` only (`BodyPlan.Discard`), explicit `WsOptions.allowed_origins`, OpenAPI `3.2.0` `101`, masking (`1002`), size cap (`1009`), UTF-8 (`1007`), `max_ws_connections` (`503` + `Retry-After`), `1001 Going Away` drain, `ws.close`.

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 (and edge JWT/`forward_auth` in production) externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. **Supported platforms:** POSIX only (`linux-x86_64`, `linux-arm64`, `macos-arm64` on `macOS 15+`; Windows and `macos-x86_64` unsupported; `unix_socket` capped at **103 UTF-8 bytes** uniformly). Unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, and `run_tls*` are banned everywhere. Per `ADR-023`, `pkg/jwt` and cryptographic `std.crypto.*` are quarantined strictly inside opt-in `pkg/vein/auth/` (`pre_audit_vein_auth` advisory warning + `Production` startup `Warn`; `examples/auth-api/`). `SipKey`, `Secret`, `SecretBytes`, and `Wipe` are allowed everywhere. Keep zero SQL/Redis deps in `vein.*` (`vein doctor --strict` exit `2`); wrap Blood's `pkg/sql` behind an app-owned `shareable service` (see `examples/tasks-api/` and `vein guide db`). See `SECURITY.md` and `./scripts/security-check.sh [pr|deep]`.
