---
name: vein
description: Build, test, inspect, and ship Vein backend services on Blood v0.0.30 with explicit caps, RFC 10008 HTTP QUERY, SSE & RFC 6455 WebSockets, OpenAPI 3.2, framework-owned /healthz & /readyz, CRI-safe logging, and W3C tracing.
---

# Vein (`blood 0.0.30`)

**Agent-first, human-ergonomic** backend framework over Blood `v0.0.30` (`#76630ce8`), `ADR-018`–`ADR-027`.

- **Core rules:** Agent-first ergonomics (explicit inside `pkg/vein/*`, low-ceremony & statically inspectable `needs`/`fails` outside — one canonical API per task, zero hidden magic, zero speculative bloat), track latest Blood (zero back-compat shims, OpenAPI `3.2.0`-only), standards-first (`ADR-015`, `ADR-025`), Wait-for-Upstream & `// STOP-GAP(blood)` discipline, never trade safety/correctness for speed, built-in 5-stage graceful shutdown, zero SQL/Redis deps inside `vein.*`.
- **Contributors:** Read `docs/PHILOSOPHY.md` (10-point checklist), `docs/DECISIONS.md` (`ADR-001`–`ADR-027`), and `ROADMAP.md` before changing framework code.
- **Fast inner loop:**
  1. `./scripts/check.sh fast pkg/vein/<pkg>` (or `blood test`)
  2. `vein openapi --check --json`
  3. `./scripts/check.sh` (fmt, check, lint, dead, test, build, `doctor --strict`, drift, offline `vein new demo`)
- **Inspect live signatures:** `blood map --sig 'vein.*'`, `blood show --docs <symbol>`.

## Packages & Capability Ceilings

| Package | Path | Role |
|---|---|---|
| `vein.core` | `pkg/vein/core/` | `caps: []` — `SchemaIR` (`FieldDef.*`/`TypeDef.*`, `ParamDef`, `HttpBinding`, `OpDef.output_type: Option<str>`, `PROBE_*_PATH`, `Registry.add_probes()`), `Context` (`correlation_id()`), `Error` (13 variants, `Internal { detail }`) + `Violations`, `Registry`, `openapi_json` (`3.2.0`), pure `sanitize_str` (ANSI/ECMA-48/bidi/C0/C1) |
| `vein.config` | `pkg/vein/config/` | `caps: [.Env, .Fs]` — `VEIN_ENV` env/TOML precedence over `pkg/config`, `env_secret`, `DurationMs`, `ByteSize`, `CommaList`, `SampleRatio`, `NonEmptySecret`, `RuntimeConfig`, `enable_otlp`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`, `explain_sources` |
| `vein.log` | `pkg/vein/log/` | CRI-safe JSONL (`<= 14 KiB`, `std.log.Record`/`OwnedField`/`Value`), `Pretty`, priority-drop `AsyncSink`/`AsyncDrain`, `Redactor` (`vein.core.sanitize_str`), `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` (`2xx` probe demotion, `HEAD` `bytes_out = 0`) |
| `vein.trace` | `pkg/vein/trace/` | `caps: [.Clock, .Random, .Env]` — `RequestIdPolicy`, `otel.Baggage`/`parse_tracestate`, `in_span*` (`otel.SpanStatus`), `new_prod_tracer_state()`, `Tracer.Batch` (`BatchOptions`), `build_resource_from_env()`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `otel.http` (`ClientPropagator`, `inject_trace_headers`, `sanitize_url_credentials`, fail-fast `https://` OTLP exit `2`, `.Identity` default), internal `provide { tls.Disabled }` in `ws.blood`, `routes.blood` (`CompiledRoutes` body-limit & probe-ID guards, `routes_from_registry`, `RouteEntry`, `CsrfMode`), framework-owned `/healthz` & `/readyz` (`Cache-Control: no-store`, `ReadinessCheck` + `ReadinessOptions` background lease, Stage-1 `draining`), `ServiceRuntime` (`init -> ServiceInit fails { vein.core.Error }`, `sip_key()`, `exit_on_startup`, `serve()` / `serve_with_otlp()`), `AuthLayer` / `Authenticator` / `ProxyAuth` (all 4 hooks, pre-`.Public` CSRF), `CookiePolicy` / `CsrfPolicy`, `with_conditional_etag` (`GET`/`HEAD` `ETag`/`304`, multi-line `Vary`), unified `400`/`422`/`406` extractors (`decode_json<T>`, `decode_json_bytes<T>`, `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`; call `http.serve_file` directly), `ServerLifecycle`, RFC 10008 `QUERY` + binary `QueryCache` (`fails { vein.core.Error }`), SSE & RFC 6455 WS |
| `vein.auth` | `pkg/vein/auth/` | Opt-in quarantined (`ADR-023`, `ADR-024`, `ADR-026`): pre-audit `JwtAuth`/`sign_jwt`/`verify_jwt` (`needs { crypto.Crypto }`, `JwtSigningKey`/`JwtVerifyKey`, `accepted_audiences`), schema-less `SessionAuth`/`SessionResolver`/linear `SessionToken` (`mint_session_token`), concurrency-capped OWASP `PasswordHasher` (`verify_optional` w/ startup `dummy_phc`, `max_verify_*`, `ctx.trace` parenting; `std.crypto.argon2id`) |
| `vein.test` | `pkg/vein/test/` | `Harness` (`HarnessConfig.{max_body_bytes, ready, readiness_max_stale_ms}`, `poll_readiness`, `logs -> Vec<std.log.Record>`), `Harness.Runtime` (no-op `SseHub`), `StaticAuth`, `with_app`, `TestExchange(config, compiled, lifecycle)`, `{post,put,patch,query}_json_of<T>`, `expect_json<T>`, `with_live_tcp`/`with_live_unix`, `open_sse_*`, `connect_ws_*` |
| `vein-cli` | `cmd/vein-cli/` | `caps: [.Fs, .Env, .Stdio, .Clock]` (`.Process`-free, `std.cli` `--json` envelopes): `new` (`--preset minimal\|production-proxy`), `map`, `openapi`, `doctor`, `guide`, `completion` |

## CLI Quick Reference

- `vein new <name> [--dir <path>] [--preset minimal|production-proxy] [--dry-run] [--diff] [--force] [--json]`
- `vein map [--registry-json <path>] [--filter <text>] [--json]`
- `vein openapi [--registry-json <path>] [--out <path>] [--check] [--dry-run] [--json]`
- `vein doctor [--root <path>] [--strict] [--json]`
- `vein guide [topic] [--json]` (`db`, `auth`, `realtime` included) · `vein completion [bash|zsh|fish] [--json]` · `vein --version`

## Write This / Not (`blood 0.0.30`)

| Write This | Not |
|---|---|
| `vein.http.exit_on_startup("svc", try run())` + `ServiceRuntime.init(...)?` (`Run` \| `Exported`) | `match ServiceRuntime.init(...) { .Exit(c) => ... }` or silent `return 1u8` |
| `QueryCache.new(svc.sip_key(), svc.query_cache_config())?` | manual `SipKey.random()` or catching `cache.Error` |
| `reg.add_probes()` + optional `ReadinessCheck` in inner `provide` inside `ServiceRuntime.Runtime(svc)` | deleted `vein.http.dispatch_probe` or sibling `ReadinessCheck` (hits `ambiguous_provider`) |
| `vein.core.internal("op_reason")` + `std.Log.error(..., [.Str("correlation_id", ctx.correlation_id())])` | passing `trace_id` into `vein.core.internal` (`ProblemBody.trace_id` is W3C-only) |
| `vein.http.with_conditional_etag(req, move res)` + `.with_header("Cache-Control", "private, no-cache")` | hand-rolled `If-None-Match` / `304` or omitting `private` on authenticated `GET` |
| `std.log.Record` / `std.log.OwnedField` / `std.log.Value` | removed `log.OwnedRecord` / `log.OwnedField` / `log.OwnedValue` (`0.0.29+`) |
| `provide { crypto.Disabled }` in fail-closed tests; `provide { tls.Disabled }` for outbound/test/DB | `tls.awslc` / `crypto.awslc` / `tls.Unaudited` / any custom `tls.Tls` or `crypto.Crypto` layer (exit `2`) |
| `http.serve_file(std.path.OsPath.from_str(dir), file, req, http.FileOptions { .. })` | deleted `vein.http.serve_static` (`http.serve_file` defaults to `DotfilePolicy.Forbid`) |
| single long-lived WAL `sql.sqlite.Open` actor (`readers: 0u64`, `busy_ms: 1_500u64`, `stmt_cache: .Lru { cap: 64u64 }`) | per-request `sql.sqlite.Open` (0% `stmt_cache` hit rate) or omitting `.Random` on `sql.sqlite` |
| `sql.pg.Pool` + `provide { tls.Disabled, crypto.Unaudited }` + Layer 0 DB proxy (`StmtCache.Off` on PgBouncer) | `tls.awslc` / `crypto.awslc` or `rename:` on `tls`/`crypto`/`http` |
| `Grant { via: [...], source: .Blood, caps: [...] }` | `Grant` without `source:` or duplicating a direct `Dep` |
| spell out `Context`/`Config`/`Options`/`Error` even on `priv` items | `priv` `Ctx`/`Cfg`/`Opts`/`Err`/`Ctrl` (`banned_knob_name`) |
| `span.parent_locality == .Remote` / `.Local` | removed `span.parent_is_remote` |
| `vein.http.decode_json_bytes<T>(raw_body)?` inside `QueryCache` / SSE `QUERY` | manual `std.json.decode_bytes` catches returning opaque errors |
| plain `Violations` paths (`"title"`, `"q"`) & `OpDef { output_type: .Some("Out") \| .None }` | JSONPath `"$.title"` or placeholder `EmptyOutput` structs |
| `{ CONST: CONST }` or `if x == CONST` in patterns (`#7118`) | `{ CONST }` in struct patterns (binds a new variable!) |
| `svc.serve()` (no `tls`/`http.Client.Host`) or `enable_otlp: true` + `svc.serve_with_otlp()` | `https://` OTLP endpoints (fail fast exit `2`) or ambient OTLP spawning |
| `AuthLayer(policy)` + `RouteEntry { csrf_mode: .RequireBrowserOrigin }` on `/login` | manual `check_cookie_csrf` on `.Public` routes or skipping CSRF |
| `SessionResolver` + `mint_session_token()` + `PasswordHasher.verify_optional` + `vein.config.env_secret` | `Secret<str>` (`str` is not `Wipe`) or `.for_tests()` in prod |
| `RouteSpec { method: .Get, lane: .Inline, ws: .Some(WsOptions { allowed_origins: [...] }), .. }` | `ws` on `.Worker` lane (`501`) or `allowed_origins: ["*"]` (CSWSH) |
| `vein.trace.new_prod_tracer_state` (CSPRNG), `std.SecureMap.with_key(sip_key)`, `TempDir.new_in("/tmp", "vs")` | `otel.Tracer.seeded` in prod, unseeded `std.Map`, or long macOS socket paths |

## RFC 10008 `QUERY`, Conditional `GET` & Realtime HTTP Defaults

- **Decoding & Head Validation:** Fail-closed single-header checks (`400` on duplicate/non-UTF-8 `Content-Type` & non-UTF-8 `Accept`), RFC 9110 §5.3 multi-`Accept` combination (`406`), pre-buffering `413 Content Too Large` (`bytes_in == 0`), unified `400`/`422` JSON/query/form decoding with sanitized `<= 64B` plain `FieldViolation.path`, `HEAD` `bytes_out = 0`, and multi-line `Vary` merging.
- **Conditional `GET`/`HEAD` & `QUERY`:** `with_conditional_etag` (`200` `GET`/`HEAD`, zero-alloc RFC 9110 `matches_if_none_match`, skips `no-store`/`Set-Cookie`/`Vary: *`/`Body.SizedEmpty`, copies multi-line RFC 9110 §15.4.5 headers on `304`); `QUERY` no-sniff `Content-Type` (`400`/`415` + RFC 9651 `Accept-Query`), `application/json` & `*+json` canonicalization, cross-pod `Xxh64` weak `ETag`, `Cache-Control: private` default, pod-local `invalidate_route`, opt-in `compat_post_fallback`.
- **SSE (`OpKind.Stream`) & WebSocket (`OpKind.BidiStream`):** SSE on `GET`/`QUERY` (`Last-Event-ID`, `SseHub`, `on_close`, `nosniff`, `itemSchema`); WS inline `GET` only (`BodyPlan.Discard`, explicit `allowed_origins`, masking `1002`, size `1009`, UTF-8 `1007`, `1001 Going Away` drain).

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 (and edge JWT/`forward_auth` in production) externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. **Supported platforms:** POSIX only (`linux-x86_64`, `linux-arm64` Clang `>= 18`, `macos-arm64` macOS 15+ Apple Clang `>= 17`; `unix_socket` capped at **103 UTF-8 bytes**). Under **`ADR-026`/`ADR-027`**, `vein doctor --strict` enforces three tiers: **Tier 1** cleanly allows exact `"tls"` with `tls.{Tls,Disabled,Error}` only (`ws.blood` absorbs `tls.Disabled`), bare `crypto.Crypto`/`crypto.Disabled`/`crypto.Error`, and `std.crypto.{SipKey,Secret,SecretBytes,Wipe}`; **Tier 2** emits stateless per-file `pre_audit_blood_crypto` (`crypto.Unaudited`) and manifest `pre_audit_vein_auth` advisories (exit `0`) for opt-in non-core consumers; **Tier 3** hard-bans (exit `2`) `(early)` `crypto.awslc`/`tls.awslc`, `rename:` on `tls`/`crypto`/`http`, all custom `tls.Tls`/`crypto.Crypto` layers, `allow_ffi: true` crypto/TLS grants, `http.tls`/`http.h3`/`quic*`/`bls`/`kzg`/`merkle`/`secp256k1`, core `"crypto"`/`crypto.Unaudited`, active `pkg/http` TLS hooks, `Secret.ed25519_*`, and `std.hash.Blake3`. Keep zero SQL/Redis deps in `vein.*` (`vein doctor --strict` exit `2`); wrap Blood's `pkg/sql` behind an app-owned `shareable service` (see `examples/tasks-api/` and `vein guide db`). See `SECURITY.md` and `./scripts/security-check.sh [pr|deep]`.
