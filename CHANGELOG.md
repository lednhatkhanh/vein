# Changelog

All notable changes to Vein are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
- **`vein-docs` (`site/`, `ADR-020`):** dogfooded dual-theme (Obsidian Ink & Archival Paper) Vein + htmx documentation & benchmarks site (`md`, `html`, `http.Response.html`, `http.serve_file`, `HX-Request` partial swaps, `Accept: text/markdown`, `/llms.txt`, `/llms-full.txt`, branded `404.html`, `.nojekyll`, `--export-static <dir> --base-path <prefix>`, and `.github/workflows/pages.yml` GitHub Pages deployment).
- **Security & Benchmarks:** `SECURITY.md`, adversarial HTTP/WS/SSE/`QUERY`/log security tests, `scripts/security-check.sh` (`--asan`, `--ubsan`, VM `--fuzz`), and reproducible 2×3 cross-framework benchmarks (`benchmarks/`, `docs/benchmarks.md`) comparing Vein against Go `net/http` and Rust Axum.

### Fixed
- Fixed `vein.http.dispatch_probe` double-encoding JSON probe strings via `http.Response.json<str>`.

### Deferred to `v0.2+`
- `vein.grpc`, code-first `vein.gql`, schema-driven `vein gen`, standalone `marrow.*` SQL stack, multi-replica stateful `QueryHandleStore` handles, and optional Redis backing.
