# Changelog

All notable changes to Vein are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.5.0] - 2027-01-01

Pre-alpha release upgrading directly to **Blood `v0.0.30`** (`#76630ce8`, store vintage `#0a10e4f8`), introducing **framework-owned `/healthz` and `/readyz` probes** with opt-in background **`ReadinessCheck`** polling leases, **`vein.http.exit_on_startup`** fail-loud startup error reporting, **`Context.correlation_id()`** & W3C **`ProblemBody.trace_id`** isolation, RFC 9110 **`with_conditional_etag`** (`GET`/`HEAD` `ETag`/`304`) with multi-line `Vary` merging and `HEAD` `bytes_out = 0`, and a **long-lived WAL `sql.sqlite.Open` DB actor** in `examples/tasks-api` (`docs/designs/vein-v050-roadmap.md`, `ADR-027`, Issues `#85`, `#79`, `#81`).

### Added
- **Framework-owned `/healthz` & `/readyz` probes + `ReadinessCheck` (`#79`, `ADR-027`):**
  - `pkg/vein/http/readiness.blood`: `shareable service ReadinessCheck`, `ReadinessOptions`, `poll_readiness_once`, and `ServiceRuntime`-owned background `run_readiness_loop` (Stage-1 `LifecycleHandle.draining_source()` wake, single-snapshot monotonic-clock lease, fail-closed on staleness/clock rollback/draining, throttled scrubbed `vein.readiness` warnings & `readiness.recovered` logs, fail-fast default-sentinel guard when `readiness` is enabled without a custom `ReadinessCheck`).
  - `execute_request_compiled` intercepts `PROBE_HEALTH_ID` / `PROBE_READY_ID` directly before `AuthLayer` and `Dispatcher` with `Cache-Control: no-store`, `vein.readiness.status` span attribute, and `SpanStatus.Error` on `503`; `CompiledRoutes.compile` enforces probe-ID invariants.
  - `vein.test.Harness`: `HarnessConfig.readiness_max_stale_ms`, `Harness.poll_readiness()`, and `LifecycleHandle` threaded through `App` and `TestExchange`.
- **Canonical startup exit helper & `ServiceRuntime.sip_key` (`#81`, `ADR-027`):**
  - `vein.http.exit_on_startup(service_name, res)` (`Stdio`-only) mapping config/input/auth variants to exit `2` and runtime/IO/internal variants to exit `1`, scrubbing output with multi-URL/auth-scheme/CRI `sanitize_diagnostic_detail`.
  - `vein.http.ServiceRuntime.sip_key()` exposing the CSPRNG `SipKey` generated during `ServiceRuntime.init` for `QueryCache.new`, `WsHub.new`, and `SseHub.MemoryWithKey`.
- **Core correlation & RFC 9110 conditional `GET`/`HEAD` `ETag`/`304` (`#81`, `ADR-027`):**
  - `vein.core.Context.correlation_id()` (`trace_id_hex() ?? request_id`) for server-side structured log correlation.
  - `pkg/vein/http/conditional.blood`: `with_conditional_etag(req, move res, etag = .None)` for `200` `GET`/`HEAD` responses (zero-copy `res.body.as_bytes()`, skipping `no-store`, `Set-Cookie`, `Vary: *`, invalid/duplicate `ETag`, and `Body.SizedEmpty`; preserving multi-line RFC 9110 §15.4.5 headers on `304`).
- **Long-lived WAL SQLite DB actor & Postgres guides (`#81`):**
  - `examples/tasks-api`: single long-lived WAL `sql.sqlite.Open` DB actor (`readers: 0u64`, `busy_ms: 1_500u64`, `stmt_cache: .Lru { cap: 64u64 }`, bounded 64-slot `Channel<DbCommand>`, `Channel.close_drain`), `TaskReadiness`, `with_conditional_etag` (`Cache-Control: private, no-cache`), handler-boundary `tasks.store_error` logging (`ctx.correlation_id()`), and hermetic `--export-openapi` testing.
  - `examples/auth-api/app.blood`: handler-boundary `auth.internal_error` logging with `ctx.correlation_id()`.
  - Multi-line `vein guide db` and updated `site/content/{data-sql,http-lanes,quickstart,web}.md` covering SQLite actors, Postgres `sql.pg.Pool` (`pkg/pool`, `tls.Disabled`, `crypto.Unaudited`, `StmtCache.Off`, multi-replica DDL migrations), and scale-to-zero readiness tuning.
- **`ADR-026` Tier 1 `crypto.Disabled` allowlist (`#85`):** `vein doctor --strict` adds `crypto.Disabled` to Tier 1 Clean Allowlist, moves `pre_audit_blood_crypto` to stateless per-file `crypto.Unaudited` checks, and removes the `allow_custom_crypto_layer` test exemption.
- **Refreshed `v0.5.0` (`blood 0.0.30`) 2×3 cross-framework benchmarks:** updated `docs/benchmarks.md`, `README.md`, and `site/` (`104,288` RPS `GET /ping` at `0.113 ms` p50 / `0.487 ms` p99, `63,290` / `62,939` RPS `QUERY /search` hit/miss at `0.625` / `0.618 ms` p99, `6.2 MiB` RSS across `882,071` Vein requests with `0` errors and zero safety shortcuts disabled).

### Changed
- **Blood `0.0.30` toolchain upgrade (`#76630ce8`, store vintage `#0a10e4f8`, `#85`):** updated `workspace.blood`, `package.lock`, `.github/actions/setup-blood/action.yml` (verified 3-platform SHA-256s + non-Windows AArch64 Clang `>= 18` / Apple Clang `>= 17` floor), `vein new` scaffolds, and `scripts/check.sh`.
- **Blood `0.0.29`–`0.0.30` API migrations (breaking):** migrated `log.OwnedRecord`/`OwnedField`/`OwnedValue` to `std.log.Record`/`OwnedField`/`Value` across `vein.log` and `vein.test`; migrated `jwt.Validation.require_aud` to `AudiencePolicy.RequireNonEmpty`; handled `http.Duplex.from_detached -> Result<http.Duplex, http.DetachedConn>` in `ws.blood` with explicit `rejected.close()` and WS permit release.
- **`ServiceRuntime.init`, `ServiceInit` & `QueryCache.new` (breaking):** simplified `ServiceInit` to `Run(ServiceRuntime) | Exported`, changed `ServiceRuntime.init` and `QueryCache.new` to `fails { vein.core.Error }` (removing direct `Stdio.eprintln` from `init`; invalid config/readiness/`https://` OTLP now exit `2` via `exit_on_startup`), renamed `server.blood`'s internal `report_startup_error` to `log_and_report_bind_error`, and migrated all workspace callers.
- **`Error.Internal` & `ProblemBody.trace_id` isolation (breaking):** replaced `Error.Internal { trace_id: str }` with `Error.Internal { detail: str = "" }` (`vein.core.internal(detail = "")`); populated `ProblemBody.trace_id` unconditionally from `ctx.trace_id_hex() ?? ""` under all `ProblemPolicy` modes (`Redact` emits `"an unexpected error occurred"`; `IncludeDetails` emits `detail` else `"internal error"`).

### Removed
- **Deleted `vein.http.dispatch_probe` & custom probe-ID parameters on `probe_routes()` (breaking):** `/healthz` and `/readyz` are now framework-owned; removed all `dispatch_probe` boilerplate from `vein new` scaffolds, `site/app.blood`, and all 4 examples.
- Removed `examples/tasks-api`'s per-request `init_db` / `TaskStore.Sqlite` (`Mutex<bool>`) and trailing `trace_id` parameters on `TaskStore`.

### Fixed
- **Zero-allocation RFC 9110 `matches_if_none_match`:** hardened to scan all `If-None-Match` lines with zero heap allocations (`@budget(max_heap_allocs: 0)`), validating target quotes/CTLs/`0x7F` before `*`, enforcing strict uppercase `W/` with zero post-`W/` whitespace, and failing closed on invalid UTF-8 (`obs-text`).
- **Multi-line `Vary` merging & `HEAD` `bytes_out = 0`:** updated `merge_vary_header` and `finalize_response` to collect across all `Vary` header lines; fixed `vein.access` to log `bytes_out = 0` on `HEAD` responses in both `execute_request_compiled` and `finish_early_response`.

## [0.4.0] - 2026-12-31

Pre-alpha release upgrading directly to **Blood `v0.0.28`** (`#43475fb3`, store vintage `#b6a0044a`), codifying the **`ADR-026` three-tier security boundary** with stateless lexical allowlists and `grants:` auditing in `vein doctor --strict`, absorbing `tls.Disabled` inside `vein.http` so plaintext services stay `tls`-free, threading `needs { crypto.Crypto }` publicly on `vein.auth` JWT APIs, fixing the Blood `0.0.27` `unknown_service` OTel resource regression, retiring the `vein.http.serve_static` dotfile stopgap in favor of native `http.serve_file`, and hardening OTLP startup validation and steady-state retries (`docs/designs/vein-v040-roadmap.md`, Issues `#69`–`#72`, PRs `#73`–`#76`).

### Added
- **`ADR-026` three-tier security boundary & stateless `vein doctor --strict` scanner:**
  - **Tier 1 (Clean Allowlist, exit `0`, zero warnings):** exact `"tls"` dep (`caps: [.Fs]`) with `.blood` source tokens strictly limited to `tls.{Tls,Disabled,Error}`; bare `crypto.Crypto` (in `needs`) / `crypto.Error`; non-FFI transitive `"tls"`, `"tls.io"`, and non-core `"crypto"` `grants:`; and `std.crypto.{SipKey,Secret,SecretBytes,Wipe}`.
  - **Tier 2 (Pre-Audit Advisory, exit `0`, warning):** once-per-manifest `pre_audit_blood_crypto` advisory for non-core exact `Dep { name: "crypto" }` + `provide { crypto.Unaudited }` alongside `pre_audit_vein_auth`.
  - **Tier 3 (Hard-Banned, exit `2` under `--strict`):** `(early)` AWS-LC FFI (`crypto.awslc`, `tls.awslc`, with tailored diagnostics explaining remote `anoma.ly` C archive download and `linux-*-musl` incompatibility), `rename:` aliasing on `tls`/`crypto`/`http`, custom single- and multi-line `layer` implementations of `tls.Tls` or `crypto.Crypto` (exempting `pkg/vein/auth/*_tests.blood` for `: crypto.Crypto`), `allow_ffi: true` crypto/TLS grants across both `workspace.blood` and standalone `package.blood`, core `"crypto"`/`crypto.Unaudited`, and active `pkg/http` TLS hooks.
- **Lockfile hermeticity & OTLP fail-fast startup check:** `scripts/check.sh` enforces zero `awslc` or `allow_ffi` entries in `package.lock`; `ServiceRuntime.init` fails fast (`exit 1`) on case-insensitive `https://` OTLP endpoints with an actionable `tls.Disabled` diagnostic advising a local `http://` collector or Layer 0 proxy.
- **Empirical spike & governance sync:** recorded Blood `0.0.28` Slice 0 Probes 1–6 in `docs/spike-notes.md`, recorded `ADR-026` in `docs/DECISIONS.md` (with cross-links on `ADR-001`/`009`/`023`/`024`/`025`), deduplicated security denylists in `docs/PHILOSOPHY.md` and `AGENTS.md`, and synced `SECURITY.md`, `PLAN.md`, `README.md`, `ROADMAP.md`, `skills/vein/SKILL.md`, `vein guide`, and `site/`.

### Changed
- **Blood `0.0.28` toolchain upgrade (`#43475fb3`, store vintage `#b6a0044a`):** updated `workspace.blood`, `package.lock`, `.github/actions/setup-blood/action.yml` (verified 3-platform SHA-256s), `vein new` scaffolds (`Grant { ..., source: .Blood, ... }`), and `scripts/check.sh` offline demo workspace; widened `sql.sqlite` dep caps/needs with `.Random` across `examples/tasks-api` and `examples/auth-api`.
- **Internal `tls.Disabled` absorption in `vein.http`:** `pkg/vein/http/ws.blood` absorbs `provide { tls.Disabled }` inside `run_ws_session` so plaintext services (`ServiceRuntime.serve()`, `vein new`, `notes-api`, `tasks-api`, `site/`) stay free of production `"tls"` dependencies; `vein.test` WebSocket helpers (`connect_ws_*`, `expect_ws_*`) declare `needs { tls.Tls }` so realtime tests wire `provide { tls.Disabled }` explicitly.
- **Explicit `crypto.Crypto` on `vein.auth` JWT APIs (breaking):** `pkg/vein/auth/jwt.blood` threads `needs { crypto.Crypto }` publicly across `JwtConfig.init`, `sign_jwt`, `verify_jwt`, and `layer JwtAuth` (mapping `jwt.Error.Crypto` without leaking internals), while `password.blood` (`std.crypto.argon2id`) and `session.blood` (`std.crypto.sha256`) remain unchanged; `examples/auth-api` wires `provide { crypto.Unaudited }` at its outer composition root.
- **Steady-state OTLP retries restored:** removed the Blood `0.0.26` `max_retries = 0` clamp from `clamp_otlp_exporter_config`, capping the steady-state background exporter copy at `otlp_shutdown_timeout_ms / 2` while preserving the full `otlp_shutdown_timeout_ms` budget (and `max_retries = 0`) for Stage 5a `flush_traces_bounded`.
- **OTel `parent_locality` migration:** migrated test assertions from removed `parent_is_remote` to Blood `0.0.27+` `parent_locality: otel.Locality` (`.Remote` / `.Local`).

### Removed
- **Retired `vein.http.serve_static` & dotfile stopgap (breaking):** deleted `segments_have_dotfile`, `has_dotfile_segment`, and `vein.http.serve_static` from `pkg/vein/http/extract.blood` now that Blood `0.0.28`'s `http.serve_file` enforces `http.DotfilePolicy.Forbid` by default (eliminating the JSON-vs-plain `404` oracle and unblocking opt-in `http.FileOptions { dotfiles: .WellKnown }`); `site/app.blood` calls `http.serve_file` directly.
- Removed 7 replaced/dead Blood `0.0.26` OpenSSL/TLS substring patterns from `cmd/vein-cli/doctor.blood`.

### Fixed
- **Fixed silent `unknown_service` OTel regression (`vein.trace`):** updated `build_resource_from_env` to replace Blood `0.0.27`'s default `service.name="unknown_service"` (and missing/whitespace values) with `fallback_service_name` in place without duplicating `service.name` while preserving `telemetry.sdk.*` attributes.

## [0.3.0] - 2026-12-29

Pre-alpha release upgrading directly to **Blood `v0.0.26`** (`#26b18274`, store vintage `#33f2e756`), splitting `otel`/`otel.http` to narrow `vein.trace` to 3 capabilities, hardening header checks and unified `400`/`422`/`406` decoding, adding pre-buffering `413 Content Too Large`, making `OpDef.output_type` optional, hardening Layer 0 proxy templates, pruning pre-alpha dead weight, and recording **`ADR-025`** (`docs/designs/vein-v030-roadmap.md`, Issues `#53`–`#58`).

### Added
- **Blood `0.0.26` `otel`/`otel.http` split & observability fields:** `vein.http.{ClientPropagator, inject_trace_headers, sanitize_url_credentials}` over `otel.http`, `vein.core.sanitize_str` (ANSI/ECMA-48/bidi/C0/C1), `vein.error.code` on `4xx`/`5xx` root spans (`SpanStatus.Unset` on `4xx`), structured OTLP export/flush failure fields (`error_kind`, `http_status`, `retryable`, `dropped`, `export_errors`, sanitized `error_detail`), `ctx.trace` + `request_id` on `argon2_phc_rejected`, and TOML `#6562` array-replacement test coverage.
- **Fail-closed header checks & unified `400`/`422`/`406` decoding:** `pkg/vein/http/headers.blood` (`// STOP-GAP(blood)`) wired across `traceparent`/`tracestate`/`baggage` (`otel.Baggage.Parser`), CORS `apply_cors_to_head`, WebSocket upgrade validation, `JwtAuth`, `ProxyAuth`, `Content-Type`, and RFC 9110 §5.3 multi-`Accept` combination; `vein.http.decode_json_bytes<T>` with O(1) `> 256B` reject and `<= 64B` UTF-8-safe `sanitize_field_path`; `*+json` canonicalization in `QueryCache`; and `@tag("fuzz")` target covering `decode_json_bytes` & `sanitize_field_path`.
- **Pre-buffering `413` & `HarnessConfig.max_body_bytes`:** `CompiledRoutes.default_max_body` and `resolve_route_max_body` normalizing zero-body/WS limits and rejecting conflicts; pre-buffering RFC 9457 `413 payload_too_large` in `check_request_head` (`bytes_in == 0`, clamped `vein.http.max_body_bytes`/`http.request.body.size`/`vein.error.code` span attributes); `HarnessConfig.max_body_bytes` threaded through `with_app` into `CompiledRoutes.compile` and `http.TestServer`.
- **Symmetric `OpDef.output_type: Option<str> = .None`:** full `Registry.validate` matrix (`missing_output_type`, `unexpected_output_type`, `unexpected_produced_media_types` on `204`, bodyless vs. body-bearing redirects, `BidiStream`, non-HTTP ops); OpenAPI `3.2.0` omits response `content` on `.None`; removed `EmptyOutput` from `examples/auth-api`.
- **Layer 0 proxy hardening & expanded `vein doctor --strict`:** `request_body { max_size 1MiB }` in `templates/production-proxy/Caddyfile` (byte-identical with `vein new --preset production-proxy`), `client_max_body_size 1m;` + repeated per-`location` auth-header clearing in `nginx.conf`, `envoy.filters.http.header_mutation` first in `envoy.yaml` (without `buffer`), and expanded `vein doctor --strict` bans across `deps` & `test_deps` for `crypto*`/`tls*`/`http.tls`/`http.h3`/`quic*`/`jwt`/`bls`/`kzg`/`merkle`/`secp256k1`, native `pkg/http` TLS hooks, `std.hash.Blake3`, and `Secret.ed25519_*`.
- **Governance & docs site:** version-independent `docs/PHILOSOPHY.md` with binary Wait-for-Upstream & `// STOP-GAP(blood)` rules, `ADR-025`, `STOP-GAP(blood)` audit step in `ROADMAP.md`, refreshed `v0.3.0` (`blood 0.0.26`) cross-framework benchmarks (`103,229` RPS `GET /ping`, `6.2 MiB` RSS), and the 26s `vein.mp4` overview reel showcase on the docs site (`site/`).

### Changed
- Upgraded workspace, CI (`setup-blood`), and `vein new` scaffolds to **Blood `0.0.26`** (`#26b18274`, store vintage `#33f2e756`); migrated to unified `std.log.SpanContext`, `SpanContext.child`, `Option<otel.TraceContext>`, `otel.SpanStatus`, Blood `0.0.26`'s `.Identity` OTLP default, and 9 Blood `0.0.26` stdlib primitives (`Bytes.push_u64_be`, `Bytes.push_u16_be`, `Bytes.consume`, `std.text.fmt_hex_u64`, `std.text.ascii_lower`, `std.text.ascii_lower_str`, `std.enc.hex_nibble`, `std.u64.checked_mul`, `std.json.encode_pretty`) plus automated `blood rewrite --pass` & `blood lint --fix`.
- Narrowed `pkg/vein/trace` to `caps: [.Clock, .Random, .Env]` (dropping `http` and `vein.log` deps) and narrowed `cmd/vein-cli` to `caps: [.Fs, .Env, .Stdio, .Clock]` (`.Process`-free).
- Aligned `Violations` paths across examples, benchmarks, and tests from `"$.<field>"` to plain `"<field>"`, removed raw header/key/field-value echo from `codec.blood`, `extract.blood`, and `query_cache.blood`, and removed `"in v0.2.0"` from `.Spool`/`.Pipe` route errors.

### Removed
- Deleted `vein.log.sanitize_str` (moved to `vein.core.sanitize_str`), `vein.http.ascii_lower_byte` (replaced by `std.text.ascii_lower`), `vein.trace.dropped_spans_total` (use `proc.stats().dropped`), `vein.trace.{to_log_span_context, to_log_span_id, from_log_span_context}` shims, `Context.deadline_ns`, `examples/auth-api` `EmptyOutput`, `vein new --preset <git-url>` cloning, and superseded draft specs `docs/designs/vein-v030-{blood-024-decoding,web-files}.md`.

### Fixed
- Fixed `vein.core.sanitize_str` bare-`ESC` slicing before multi-byte UTF-8 (`\x1bé -> "é"`), blocked `\x1b\x1b[...` escape smuggling, and stripped all 12 Unicode bidi controls (`U+061C`, `U+200E..=U+200F`, `U+202A..=U+202E`, `U+2066..=U+2069`) without replacement bytes.
- Fixed `register_compiled_routes` to pass `max_bytes: .None` on default-capped routes so `Exchange.check_head` emits RFC 9457 `413 payload_too_large` + telemetry before Layer 1's bare `413`, while `http.Config.max_body` enforces the identical cap on chunked bodies.

## [0.2.0] - 2026-12-27

Pre-alpha release consolidating `v0.1.1` work (`pkg/vein/auth`, `site/`), framework boundary cleanup, multi-pod caching, standard-web ergonomics (`ADR-024`, `docs/designs/vein-v020-boundary.md`), POSIX platform matrix, CI/test hardening, and runtime fixes (`docs/designs/vein-v020-stabilization.md`).

### Added
- **Opt-in quarantined `pkg/vein/auth/` (`ADR-023`, rolled in from untagged `0.1.1`):** pre-audit `pkg/jwt` wrappers, opaque cookie sessions, concurrency-capped OWASP `Argon2id`, `examples/auth-api`, and `pre_audit_vein_auth` advisory warnings.
- **Documentation site polish (`site/`, `ADR-022`, rolled in from untagged `0.1.1`):** Mermaid SVGs, subsequence search, native heading IDs, and `v0.2.0` user docs overhaul.
- **`vein.config`:** `vein.config.env_secret(name)`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`, `VEIN_MAX_BODY_BYTES`, and explicit `enable_otlp` gating (zero ambient OTLP spawning).
- **`vein.http`:** decomposed `routes.blood` (`RouteEntry`, `CsrfMode`, `routes_from_registry` 1-to-1 by `op_name`, `require_route`), `realtime.blood` (`RealtimeHandle`), and `ws_hub.blood` (`WsHub`, `WsEnqueueOutcome`); standard-web helpers (`path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`, `serve_static` with 2-pass dotfile `404` guard); pre-`.Public` `AuthLayer` CSRF (`CsrfMode.RequireBrowserOrigin`); unconditional `X-Content-Type-Options: nosniff` (including SSE `200` and WS `101`); `merge_vary_header`; pod-local `QueryCache.invalidate_route`; cross-pod deterministic `std.hash.Xxh64` weak `ETag`s; binary `QUERY` payloads via `http.Body.Bytes`; `apply_deprecation_headers` on `200` and `304`.
- **`vein.auth`:** schema-less 1-method `shareable service SessionResolver`, linear `SessionToken` (`std.crypto.Secret<Vec<u8>>`, `mint_session_token`, `hash_session_token`), `PasswordHasher.verify_optional` (startup `dummy_phc`, `ctx.trace` parenting, `max_verify_*` + `checked_mul` caps), and split `JwtSigningKey`/`JwtVerifyKey` (`Ed25519Seed` derivation, strict 32-byte base64url-no-pad, multi-audience `accepted_audiences`/`default_audience`, duplicate `Authorization` `401`).
- **`examples/auth-api`:** `POST /login/form` (`303`, `RequireBrowserOrigin`, `decode_form`, `redirect`), app-owned SQLite `SessionResolver`, and `vein.config.env_secret("JWT_SIGNING_KEY")`.
- **`vein-cli` & CI:** `ADR-002` SQL/Redis dependency ban in `vein doctor --strict` (exit `2` in `pkg/vein/*/package.blood` and `cmd/vein-cli/package.blood`), hardened offline `vein new` smoke test (`grants` assertion, `diff -rq -x deploy` parity, package-scoped `check`/`lint`/`lint --dead`/`test`/`build`), `$HOME/.cache/blood/v1/pkgs` caching, 3-target POSIX CI & release matrix (`linux-x86_64`, `linux-arm64` compiled with `BLOOD_CPU=generic`, `macos-arm64` on `macos-15`), parameterized `scripts/security-check.sh [pr|deep]` (with `--tsan` and `--release` in `deep`), and hardened `templates/production-proxy/k8s-deployment.yaml` (`securityContext`, `resources`, `startupProbe`, 30s shutdown budget).
- **Expanded bug-finding tests:** VM-safe `@tag("fuzz")` targets across `http`, `log`, `auth` (`parse_phc` only), `config`, and `trace`; `verify.property` tests for `config` and `http`; deepened `pkg/vein/auth` and `examples/auth-api` failure-mode tests; zero-`sleep` concurrency tests (`QueryCache` + `invalidate_route`, `WsHub` stress, `PasswordHasher` stress, concurrent WebSocket connect/disconnect bursts); and Stage 5a→5b OTLP `503` failure drain test.

### Changed
- Opt-in OTLP (`svc.serve()` compiles without `http.Client.Host`; `svc.serve_with_otlp()` when `enable_otlp: true`) with bounded Stage 5a trace flush before Stage 5b `AsyncDrain` shutdown.
- `QueryCache.new(sip_key, vein.config.QueryCacheConfig)` replaces `(sip_key, max_entries, ttl_ns, stale_ns)`; rejects `max_bytes == 0` / `u64::MAX` and bypasses non-`200` / oversized `200` cleanly.
- `vein.core`: `Registry.add_probes()`, `PROBE_*_PATH`, `ParamDef`, 13-field `HttpBinding`, typed scalar `path_params` in OpenAPI `3.2.0`.
- `vein.test`: `TestExchange(config, compiled)` compiles routes once per `with_app`.
- `.github/workflows/release.yml` parses `VEIN_VERSION` in Python, pins `ubuntu-24.04` runners, runs `./scripts/security-check.sh deep`, and marks `v0.*` and hyphenated tags as `--prerelease` on both `gh release create` and `gh release edit`.
- `SECURITY.md` retires `0.1.x` as unsupported and documents the POSIX-only platform matrix.
- Removed `RouteSpec.from_op`, `verify_registry_routes`, `StoredSession`/`SessionStore`/`SessionStoreError`/`CreatedSession`/`create_session`/`rotate_session`/`revoke_session`, `PasswordHasher.verify_password`, `JwtKey` (64-hex Ed25519 decoding), and `Tracer.BatchWithProbes`.

### Fixed
- `vein.config.validate_runtime_config` and `vein.http.ServiceRuntime.init` enforce the portable 103-byte UTF-8 `server.unix_socket` limit across Linux and macOS, reject embedded NUL bytes, route CLI `--unix` through `LoadOptions.overrides`, and trim socket paths consistently.
- `vein.http.redirect` rejects non-ASCII and C1 control bytes (`b < 0x21u8 || b >= 0x7fu8`) so `http.Response.with_header` cannot silently drop `Location`.
- `reap_finished_ws` replaces per-completion vector copies with in-place `swap_remove` (zero per-completion vector reallocations), and `serve_unix_core` adds a 103-byte `sun_path` hint when `bind_unix` fails on over-length paths.
- Fixed `.github/workflows/release.yml` version extraction after `VEIN_VERSION` moved to a constant in `cmd/vein-cli/main.blood`.

## [0.1.0] - 2026-12-26

First public pre-alpha release targeting **Blood `v0.0.23`** (`#d1b78d0b`, store vintage `#ce5d0f30`), including the pure-Blood documentation & benchmarks site published at https://lednhatkhanh.github.io/vein/.

### Added
- **`vein.core` (`caps: []`, `deps: []`):** pure `SchemaIR` with concise `FieldDef.*` / `TypeDef.*` builders, `Context` correlation envelope, 13-variant `Error` + `Violations` accumulator, `@derive(std.Json)` `Registry`, and single-source OpenAPI `3.2.0` / JSON Schema `2020-12` export (`openapi_json`) with auto-extracted `{param}` path parameters, `query_params`, SSE `itemSchema`, and WebSocket `101` responses.
- **`vein.config` (`caps: [.Env, .Fs]`):** layered `.env` / TOML / `VEIN_ENV` (`Development`, `Test`, `Production`) configuration loader over `pkg/config`, secret-safe `Value` decoders (`NonEmptySecret`, `DurationMs`, `ByteSize`, `CommaList`, `SampleRatio`), canonical `*_ENV_KEYS`, `validate_runtime_config`, and `explain_sources`.
- **`vein.log`:** CRI-safe flat JSONL (`<= 14 KiB`) and `Pretty` formatters, priority-drop `AsyncSink`/`AsyncDrain`, `Redactor` (ECMA-48 CSI/OSC without swallowing trailing UTF-8, C0/C1, `U+2028`/`U+2029`, secret keys, default omission of `QUERY`/SSE/WS bodies), RFC 7493 reserved-key guard, `VEIN_LOG`/`BLOOD_LOG` filter, and `AccessRecord` with `2xx` probe demotion.
- **`vein.trace`:** `RequestIdPolicy`, W3C `traceparent`/`tracestate` and allowlisted `baggage`, `in_span`/`in_span_result`, `ClientPropagator`/`send_traced`, CSPRNG `new_prod_tracer_state()`, `Tracer.Batch`/`BatchWithProbes`, OTLP HTTP helpers, ordered `flush_traces_and_logs`, and `MemoryCollector`.
- **`vein.http`:**
  - Dual-lane HTTP runtime (`CompiledRoutes`, `AdapterExchangeCompiled`, `shareable AdapterWorkerCompiled`, `WorkerPool`, `OffloadGate`, TCP & `BoundServer.bind_unix`).
  - Built-in 5-stage graceful shutdown (`shareable service ServerLifecycle`, signal masking, optional `pre_stop_ms`, HTTP/SSE/WS `1001` drain, Unix socket cleanup, ordered OTLP -> async log flush).
  - Zero-closure `ServiceRuntime.{init, Runtime, serve, serve_with_port_notify, release}` and `ServeConfig.from_runtime` with `--export-registry`/`--export-openapi`, `.env` forwarding, active `AsyncDrain` pumping, and optional OTLP export.
  - First-class RFC 10008 HTTP `QUERY` (`400`/`415` + RFC 9651 `Accept-Query`, `406`, `Vary: Accept`, weak/list `If-None-Match` `304`, `Cache-Control: private` default, SipHash `scope_key`-isolated `QueryCache.get_or_compute`, opt-in `compat_post_fallback` with RFC 9745 `Deprecation` + `Sunset`).
  - First-class SSE (`OpKind.Stream` on `GET`/`QUERY`, `Last-Event-ID`, `SseHub` fan-out, automatic `on_close` `unsubscribe_all`, zero-payload `sse.close` telemetry).
  - First-class RFC 6455 WebSockets (`OpKind.BidiStream`, inline-only `BodyPlan.Discard`, mandatory explicit `Origin` allowlist, masking `1002`, size cap `1009`, UTF-8 `1007`, Ping/Pong/idle timeouts, `WsSender`, HashDoS-safe `WsHub`, `1001 Going Away` drain).
  - Crypto-free `ProxyAuth` wrapping all 4 `Dispatcher` ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`), `require_principal`/`require_scope`/`require_any_scope`, `RouteSpec.from_op`/`verify_registry_routes`, `classify_route_id`, `probe_routes`/`dispatch_probe`, `decode_json<T>`, and typed `path_*`/`query_*` extractors.
- **`vein.test`:** socket-free `Harness`/`Harness.Runtime`/`with_app` (both `Inline` and `Worker` lanes), typed `{post,put,patch,query}_json_of<T>`/`expect_json<T>`, and loopback TCP/Unix realtime helpers (`with_live_tcp`/`with_live_unix`, `open_sse_*`, `connect_ws_*`).
- **`vein-cli`:** fail-closed `std.cli` commands (`new` with standalone `.Git` packaging and `--preset`, `map`, `openapi`, `doctor --strict`, `guide` including `db`/`auth`/`realtime`, `completion`, `--version`) with versioned `--json` envelopes.
- **Examples:** `examples/notes-api` (HTTP + `QUERY` + `QueryCache` + trace chain), `examples/realtime-chat` (SSE + WebSocket `WsHub` + `SIGTERM` `1001` drain), and `examples/tasks-api` (authenticated `pkg/sql` + `sql.sqlite` CRUD + `ProxyAuth` + scopes + OpenAPI `{id}` & `query_params`).
- **`vein-docs` (`site/`, `ADR-022`):** dogfooded dual-theme (Obsidian Ink & Archival Paper) Vein + htmx documentation & benchmarks site (`md`, `html`, `http.Response.html`, `http.serve_file`, `HX-Request` partial swaps, `Accept: text/markdown`, `/llms.txt`, `/llms-full.txt`, branded `404.html`, `.nojekyll`, `--export-static <dir> --base-path <prefix>`, and `.github/workflows/pages.yml` GitHub Pages deployment).
- **Security & Benchmarks:** `SECURITY.md`, adversarial HTTP/WS/SSE/`QUERY`/log security tests, `scripts/security-check.sh` (`--asan`, `--ubsan`, VM `--fuzz`), and reproducible 2×3 cross-framework benchmarks (`benchmarks/`, `docs/benchmarks.md`) comparing Vein against Go `net/http` and Rust Axum.

### Fixed
- Fixed `vein.http.dispatch_probe` double-encoding JSON probe strings via `http.Response.json<str>`.

### Deferred to `v0.2+`
- `vein.grpc`, code-first `vein.gql`, schema-driven `vein gen`, standalone `marrow.*` SQL stack, multi-replica stateful `QueryHandleStore` handles, and optional Redis backing.
