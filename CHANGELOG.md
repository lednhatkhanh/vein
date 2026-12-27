# Changelog

All notable changes to Vein are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
