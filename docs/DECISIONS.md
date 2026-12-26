# Vein Architecture Decision Records (ADRs)

> Authoritative log of settled architectural, runtime, security, and API decisions for Vein (`blood 0.0.23`, `#d1b78d0b`).
>
> Check this file before proposing changes that touch package boundaries, HTTP/QUERY semantics, lifecycle/shutdown, JSON/OpenAPI, CLI behavior, or testing. See [README.md](../README.md) (overview), [PHILOSOPHY.md](./PHILOSOPHY.md) (principles & 9-point pre-change checklist), and [ROADMAP.md](../ROADMAP.md) (official tracker).

---

## Summary Index

| ID | Title | Status |
|---|---|---|
| [ADR-001](#adr-001-track-latest-blood--zero-backward-compatibility) | Track Latest Blood & Zero Backward Compatibility (OpenAPI 3.2-only) | Accepted |
| [ADR-002](#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary) | Zero-Cap Pure `vein.core`, Bottom-Up DAG & SQL-Free Boundary | Accepted |
| [ADR-003](#adr-003-dual-service-http-runtime-httpexchange--workerhandler) | Dual-Service HTTP Runtime (`http.Exchange` + `WorkerHandler`) | Accepted |
| [ADR-004](#adr-004-three-tier-effect-safe-middleware) | Three-Tier Effect-Safe Middleware | Superseded by [ADR-014](#adr-014-two-tier-blood-native-composition-wrapping-layers--plain-functions) |
| [ADR-005](#adr-005-explicit-context-envelope--cancelsource-sharing) | Explicit `Context` Envelope & `CancelSource` Sharing | Accepted |
| [ADR-006](#adr-006-built-in-5-stage-graceful-shutdown--serverlifecycle) | Built-In 5-Stage Graceful Shutdown & `ServerLifecycle` | Accepted |
| [ADR-007](#adr-007-single-source-derivestdjson-registry--pure-veincoreopenapi_json) | Single-Source `@derive(std.Json)` `Registry` & Pure `vein.core.openapi_json` | Accepted |
| [ADR-008](#adr-008-rfc-10008-http-query-security--caching-defaults) | RFC 10008 HTTP `QUERY` Security & Caching Defaults | Accepted |
| [ADR-009](#adr-009-external-tls-termination--surgical-unaudited-crypto-ban) | External TLS Termination & Surgical Unaudited-Crypto Ban | Accepted |
| [ADR-010](#adr-010-direct-reuse-of-blood-v0023-primitives) | Direct Reuse of Blood `v0.0.23` Primitives | Accepted |
| [ADR-011](#adr-011-bounded-production-tracing-with-tracerbatch) | Bounded Production Tracing With `Tracer.Batch` | Accepted |
| [ADR-012](#adr-012-fail-closed-stdcli-parsing--stdjsonwriter-envelopes) | Fail-Closed `std.cli` Parsing & `std.json.Writer` Envelopes | Accepted |
| [ADR-013](#adr-013-consumer-only-veintest-with-harness--dual-lane-testexchange) | Consumer-Only `vein.test` With `Harness` & Dual-Lane `TestExchange` | Accepted |
| [ADR-014](#adr-014-two-tier-blood-native-composition-wrapping-layers--plain-functions) | Two-Tier Blood-Native Composition (Wrapping Layers + Plain Functions) | Accepted |
| [ADR-015](#adr-015-pragmatic-standards-first-governance-blood-stdlib-lexicon--normative-open-specs) | Pragmatic Standards-First Governance (Adopt / Partial / Skip) | Accepted |
| [ADR-016](#adr-016-lean-phase-2--veinconfig-over-pkgconfig-cloud-agnostic-telemetry--deferred-rate-limiting) | Lean Phase 2 — `vein.config` Over `pkg/config`, Cloud-Agnostic Telemetry & Deferred Rate Limiting | Accepted |
| [ADR-017](#adr-017-phase-3-realtime-http-sse--websocket-in-veinhttp--phase-4-peer-protocols) | Phase 3 Realtime HTTP (SSE & WebSocket in `vein.http`) & Phase 4 Peer Protocols | Accepted |

---

## ADR-001: Track Latest Blood & Zero Backward Compatibility
- **Status:** Accepted (`M0`, refined `M1.6` `P1-19`)
- **Decision:** Track only the latest Blood toolchain (`blood 0.0.23`, `#d1b78d0b`) and latest wire specs (OpenAPI `3.2.0` only). Refactor call sites directly with zero backward-compatibility shims, deprecated aliases, `#cfg` version branches, or OpenAPI 3.1 fallback (`x-oai-additionalOperations.QUERY` removed).
- **Why:** Both Blood and Vein are pre-alpha; carrying compat layers slows upgrades, multiplies test surfaces, and obscures idiomatic Blood code.
- **Consequences / Guardrails:** Isolate upstream `pkg/http` touchpoints in `pkg/vein/http/adapter.blood`. After `blood update`, run the Continuous Latest-Blood Upgrade Playbook in [ROADMAP.md](../ROADMAP.md).

## ADR-002: Zero-Cap Pure `vein.core`, Bottom-Up DAG & SQL-Free Boundary
- **Status:** Accepted (`M1.1`)
- **Decision:** Keep `pkg/vein/core/package.blood` strictly at `caps: []`, `test_caps: []`, `deps: []` (`verify` in `test_deps` only). Maintain a strict bottom-up dependency DAG: `vein.core` -> `vein.log` -> `vein.trace` -> `vein.http` -> `vein.test`. Keep zero SQL dependencies across `vein.*` (defer SQL to separate `marrow.*` track; reserve `vein db` stub and opaque `Context.loaders: Option<LoaderSlot>`).
- **Why:** Guarantees pure domain models, predictable capability ceilings, fast testing, and future protocol adapters (`vein.grpc`, `vein.gql`) without dragging transport or database stacks into core types.
- **Consequences / Guardrails:** `vein.log` has zero `pkg/http` or `pkg/otel` deps. `vein-cli` depends only on `vein.core`. Each transitive package in `workspace.blood` `grants` is listed exactly once (duplicates fail `blood check`).

## ADR-003: Dual-Service HTTP Runtime (`http.Exchange` + `WorkerHandler`)
- **Status:** Accepted (`P0-2`, `M1.2`, refined `M1.7` `P1-24`)
- **Decision:** Mount `vein.http` on `http.Exchange` + `shareable service http.WorkerHandler` backed by `http.WorkerPool` + `http.WorkerLane` + `http.OffloadGate`, exposing precompiled `AdapterExchangeCompiled` and `AdapterWorkerCompiled`. Do not mount domain routes on `http.App`.
- **Why:** `http.App.handle` runs synchronously on the single-threaded reactor and stalls all concurrent connections on blocking I/O. Precompiling `CompiledRoutes` validates route ID bounds (`id < FALLBACK_POST_OFFSET`), avoids duplicate IDs, and precomputes `CorsConfig` and per-path `http.MethodSet` (`Allow` + `Accept-Query`) once at startup.
- **Consequences / Guardrails:** Services listed in `Worker` route `needs` must be `shareable`. `check_head` enforces early body/media budgets on both `QUERY` and `compat_post_fallback` `POST` routes, honors `RequestIdPolicy`, and emits correlated root spans + `AccessRecord` on `400`/`415` rejects.

## ADR-004: Three-Tier Effect-Safe Middleware
- **Status:** Superseded by [ADR-014](#adr-014-two-tier-blood-native-composition-wrapping-layers--plain-functions) (`P0-4`, `M1.4`)
- **Decision:** Compose middleware via three Blood-native mechanisms: (1) wrapping `layer`s for service-wide infrastructure (`..` forwarding, LIFO teardown), (2) code-generated shallow static route-group wrapper functions (`vein gen`) for effectful route-scoped middleware, and (3) pure zero-effect `ResponseTransform` trait for header/body transforms.
- **Why:** Blood traits are not effect-polymorphic, so a generic `Interceptor` trait with `before_exec` either cannot hold effects (auth, rate limit, clock, logging) or forces pure middleware to depend on every host service.
- **Consequences / Guardrails:** Never reintroduce a stored-closure or effect-polymorphic `Interceptor` trait. Keep generated wrappers shallow per group and drift-checked with `vein gen --check`.

## ADR-005: Explicit `Context` Envelope & `CancelSource` Sharing
- **Status:** Accepted (`P0-4`, `M1.1`)
- **Decision:** Pass `mut ctx: vein.core.Context` explicitly through ingress, middleware, worker lane, child spans, and outbound egress, carrying `request_id`, `trace`, `parent_span_id`, `trace_state`, `baggage`, budgets, `selection`, `loaders`, and `cancelled: bool`. Never store `std.tasks.CancelToken` inside `Context`; expose `std.tasks.CancelSource.share()` via `ServerLifecycle.shutdown_source()`.
- **Why:** `std.tasks.CancelToken` is neither `Portable` nor owned (it borrows its `CancelSource`), so moving it across `std.sync.Channel` / `WorkerLane` fails compilation. Blood has no hidden thread-local correlation context.
- **Consequences / Guardrails:** `vein.trace.in_span` / `in_span_result` and `child_context_for_span` preserve all `Context` fields and restore the parent context on every exit path.

## ADR-006: Built-In 5-Stage Graceful Shutdown & `ServerLifecycle`
- **Status:** Accepted (`M1.7` `P1-25`)
- **Decision:** Build graceful shutdown directly into `vein.http` as a core runtime contract (not an optional preset), backed by `shareable service ServerLifecycle` and `LifecycleHandle`:
  - `LifecycleHandle.new()` is created **before** `BoundServer.bind` (`attach_server` / `detach_server` using `std.mem.replace` and `Shared.release_mutex_with`) to break circular `provide` dependencies with dispatchers needing `ServerLifecycle`.
  - Open `std.sys.Signals` (`SIGINT`, `SIGTERM`) **before** spawning `WorkerPool` / `PoolTasks` threads (Linux `sigprocmask` invariant).
  - Run 5 stages: (1) `shutdown.begin` log + `set_ready(false)` so `/readyz` returns `503`, (2) optional `pre_stop_ms` wait (`pre_stop_ms: u64 = 0u64` default; opt-in e.g. `5_000u64` for K8s/LB propagation; 2nd signal interrupts), (3) `BoundServer` HTTP/keep-alive/worker drain up to `drain_ms`, (4) `CancelSource.cancel()` + `WorkerPool.close()` + join + Unix `.sock` exit unlink (`cleanup_unix_socket` checks `stat.kind == .Other` and probes `Unix.connect` closing the probe fd), (5) post-HTTP `on_shutdown` flush hooks + `shutdown.complete` log.
  - Entrypoints: `serve_tcp_with_lifecycle`, `serve_tcp_with_hooks`, `serve_unix_with_lifecycle`, `serve_unix_with_hooks`.
- **Why:** Graceful drain and readiness signaling are baseline safety requirements for every server; centralizing them avoids subtle signal-mask races, leaked sockets, and lost tail telemetry.
- **Consequences / Guardrails:** `on_shutdown` runs in `finish_shutdown` inside `serve_*_core` after `run_bound_*` returns (avoiding Blood `v0.0.23` BIR `UseUninit` on closures across `provide`/`scope`). Transfer `SignalWatcher` and `WorkerPool` into `fork` via 1-slot `std.sync.Channel` + `Channel.close_drain`. Test deterministically with `std.sys.Signals.Test`, ephemeral TCP `port: 0`, and `/tmp` Unix sockets (`TempDir.new_in("/tmp", "vs")`).

## ADR-007: Single-Source `@derive(std.Json)` `Registry` & Pure `vein.core.openapi_json`
- **Status:** Accepted (`M1.7` `P1-22`)
- **Decision:** Derive `std.Json` on `vein.core` `SchemaIR` / `Registry` types (`ListNullability`, `ArgDef`, `EntityKeyRef`, `FieldDef`, `TypeKind`, `TypeDef`, `HttpBinding`, `OpDef`, `Registry`) and implement canonical OpenAPI 3.2 export inside pure `pkg/vein/core/openapi.blood` (`openapi_json`, `check_openapi`), using `std.json.Writer` + `std.json.format_pretty` + trailing `\n`. Have `pkg/vein/http/openapi.blood` delegate directly to `vein.core`, and have `cmd/vein-cli/openapi.blood` decode `registry.json` via `Registry.from_json` and call `vein.core.openapi_json`.
- **Why:** Eliminates the duplicate stub renderer that previously emitted `{"type":"object"}` schemas in `examples/notes-api/openapi.json`, while keeping `vein-cli` depending solely on `vein.core` (zero `http` / `.Net` capability creep).
- **Consequences / Guardrails:** Blood `v0.0.23` `@derive(std.Json)` does not support self-recursive enums, so `TypeRef` keeps `std.Box<TypeRef>` with a hand-written `impl std.Json for TypeRef` enforcing `std.json.MAX_DEPTH` via `std.json.check_depth_at`. `vein.core`'s `Registry validation` test hits the 64 MiB `--engine vm` byte cap after switching OpenAPI export to `std.json.Writer` + `format_pretty`, so `6/7` pass on `--engine vm` and `7/7` pass natively under `blood test`. Keep `scripts/fmt-check.sh` enforcing LF + single trailing `\n` + duplicate-key-free JSON.

## ADR-008: RFC 10008 HTTP `QUERY` Security & Caching Defaults
- **Status:** Accepted (`P0-3`, `M1.3`, refined `M1.7` `P1-24` & `P1-27`)
- **Decision:** Enforce strict no-sniff `Content-Type` (`400`), unsupported media type (`415` + `Accept-Query`), validation (`422`), `Accept` negotiation (`406`), auto-registered per-path `OPTIONS` (`Allow` from `http.MethodSet` + `Accept-Query`), default `Cache-Control: private`, and strictly opt-in `compat_post_fallback` (`Deprecation` + `Sunset`). Separate `Location` (re-execute saved query) from `Content-Location` (static snapshot) using CSPRNG handle IDs (`generate_opaque_handle_id()`) with middleware, owner check, and `If-None-Match` (`304`) on companion `GET`. Require explicit `scope_key: str` on `QueryCache.compute_key` (SipHash-keyed over `cache.Loading`) and harden `canonicalize_json` with max depth (`std.json.MAX_DEPTH`), trailing-byte rejection, and duplicate-key rejection. Explicitly include `QUERY` in `CorsConfig.allow_methods`.
- **Why:** Prevents cross-principal cache poisoning, deterministic-hash existence leaks, parser-differential bypasses, HashDoS, and `405` companion URIs while remaining compatible with late-2026 middleboxes.
- **Consequences / Guardrails:** Always percent-encode outbound query parameters via `std.url.encode_component` / `std.url.push_with_query(..., .Percent)`. Reuse `http.redirects_to_get` directly (confirmed in `P0-3` to return `false` for `301`/`302`/`307`/`308` with `.Query`). Per [ADR-015](#adr-015-pragmatic-standards-first-governance-blood-stdlib-lexicon--normative-open-specs), `M1.8` upgraded `Deprecation` to RFC 9745 `@<unix-timestamp>` Structured Field Date and `Accept-Query` to validated RFC 9651 List items.

## ADR-009: External TLS Termination & Surgical Unaudited-Crypto Ban
- **Status:** Accepted (`M0`, refined `M1.7` `P1-26`)
- **Decision:** Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Ban `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, `run_tls*`, and cryptographic `std.crypto.*` primitives in Vein packages and templates. Explicitly allow HashDoS/zeroization primitives: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.
- **Why:** Upstream Blood cryptographic/TLS packages remain unaudited on `v0.0.23`.
- **Consequences / Guardrails:** `vein doctor --strict` scans multi-line `Dep` declarations, `run_tls*`, BLAKE3, and raw `pkg/` prints/`dbg()`, using exact repo-relative self-exclusions (`cmd/vein-cli/doctor.blood`, `cmd/vein-cli/cli_tests.blood`). Note `workspace.blood` `grants` reference `http`'s transitive `tls`/`tls.io` packages, so `doctor` checks direct deps cleanly without false positives.

## ADR-010: Direct Reuse of Blood `v0.0.23` Primitives
- **Status:** Accepted (`M1.7` `P1-23`)
- **Decision:** Refactor hand-rolled Phase 1 helpers directly onto Blood `v0.0.23` stdlib/first-party APIs: `http.ProblemDetails` + `http.Response.problem_json` (with `@std.Json(flatten: true)` extension struct), `http.MethodSet` for `Allow` headers, `otel.parse_baggage` / `otel.extract_baggage` / `otel.inject_baggage` / `otel.Baggage` / `otel.is_valid_baggage_key` / `otel.parse_tracestate`, `std.json.Writer` in `vein.log.Sink` (safe `null` for `NaN`/`Infinity`) and `vein-cli` envelopes, `vein.log.new_sink_state()` (`SinkState` with root/child `SpanId`/`TraceId`), and `std.sys.Signals.Test`.
- **Why:** Eliminates duplicated parsing/formatting bugs, tracks upstream fixes automatically, and keeps Vein concise.
- **Consequences / Guardrails:** `vein.log.Redactor` uses ECMA-48 CSI boundary scanning so unclosed `\x1b[` never swallows multi-byte UTF-8, strips C1 (`U+0080..=U+009F`) and `U+2028`/`U+2029`, and redacts broadened sensitive keys (`proxy-authorization`, `api_key`, `apikey`, `access_token`, `id_token`, `private_key`, `session`, `session_id`, `passwd`, etc.).

## ADR-011: Bounded Production Tracing With `Tracer.Batch`
- **Status:** Accepted (`M1.7` `P1-27`)
- **Decision:** Production servers (`examples/notes-api/main.blood`, `vein new` scaffold) use `vein.trace.Tracer.Batch` backed by `otel.SharedBatchProcessor`, shutting down cleanly inside `on_shutdown` via `processor.shutdown()`. Reserve `vein.trace.MemoryCollector` / `Tracer.Memory` strictly for tests.
- **Why:** `MemoryCollector` accumulates every span in RAM indefinitely, causing an unbounded memory leak under production traffic.
- **Consequences / Guardrails:** Release `processor` and `tracer_state` deterministically via `defer` after `serve_*_with_lifecycle` returns.

## ADR-012: Fail-Closed `std.cli` Parsing & `std.json.Writer` Envelopes
- **Status:** Accepted (`M1.7` `P1-26`)
- **Decision:** Declare all subcommands, flags, and positionals on `cli.Spec` using `cli.arg` + `cli.matches` + `cli.report` + `cli.ErrorStyle.Json`. Guard option-value reads with `is_known_flag` / `checked_opt` so `--root --strict` fails closed with exit `2` instead of consuming `--strict` as `--root`'s value. Encode all `--json` envelopes and command `data` payloads via `std.json.Writer`.
- **Why:** Agents rely on strict exit codes (`0`/`1`/`2`/`3`), valid escaped JSON, accurate `<subcmd> --help`, and complete `bash`/`zsh`/`fish` completions.
- **Consequences / Guardrails:** `cli_tests.blood` covers unknown flags, missing option values, `--flag --other-flag`, `--help`, completion output, and JSON escaping.

## ADR-013: Consumer-Only `vein.test` With `Harness` & Dual-Lane `TestExchange`
- **Status:** Accepted (`P0-2`, `M1.4`, `M1.6` `P1-20`, refined `M1.7` `P1-24`)
- **Decision:** Keep `vein.test` strictly in consumer `test_deps` so it never enters production binaries. Provide `Harness`, `Harness.Runtime` (providing `std.Log`, `vein.trace.Tracer`, and `vein.http.ServerLifecycle` toggled via `HarnessConfig.ready`), `with_app`, `query()`, non-trapping `expect_*` assertions, and `TestExchange` reusing `vein.http.CompiledRoutes`, `check_request_head`, and `execute_request_compiled` across both `Inline` and `Worker` lanes.
- **Why:** `http.TestServer` bypasses `http.WorkerHandler`, so sharing production `CompiledRoutes` / `check_request_head` / `execute_request_compiled` guarantees socket-free tests match production behavior with ~5 lines of app setup.
- **Consequences / Guardrails:** Release `Harness` via `defer h.close()`. Prefer deterministic layers (`Clock.Test`, `Random.Fixed`, `MemFs`, `Stdio.Capture`, `Env.Test`) and never use `sleep`.

---

## ADR-014: Two-Tier Blood-Native Composition (Wrapping Layers + Plain Functions)
- **Status:** Accepted (`M1.7` `P1-29`, supersedes [ADR-004](#adr-004-three-tier-effect-safe-middleware))
- **Decision:** Drop `vein.core.ResponseTransform` / `ResponseEnvelope`, `routes.vein.json`-driven `vein gen` middleware wrappers (`cmd/vein-cli/gen.blood`), and the unused `middleware_group` field on `HttpBinding` / `RouteSpec`. Standardize on the built-in protocol envelope (`execute_request_compiled` / `check_head`) plus two Blood-native mechanisms:
  1. **Wrapping `layer`s** — on `shareable service vein.http.Dispatcher` (for reusable HTTP cross-cutting concerns such as auth, rate limiting, and security headers, using `..` to forward `routes()`) and on domain `service`s (for protocol-agnostic concerns like logging, tracing, audit, and caching).
  2. **Plain Blood functions** — for per-route guards and typed extractors inside handlers/dispatchers.
  Defer `vein gen` until Phase 3 schema-driven codegen (`vein gen proto`, `vein gen sdl`, `vein gen gql`).
- **Why:** ~70% of traditional middleware already lives in `execute_request_compiled`. `ResponseTransform` had zero non-test callers and duplicated `http.Response` with an intermediate `ResponseEnvelope`. `routes.vein.json` wrappers could only pass `(mut ctx, method, path)` (no request headers, no response mutation, no `around` / `defer` control), duplicated `needs` in unchecked JSON, and forced extra drift machinery to guard sequential function calls. `middleware_group` was never enforced by `vein.http` or `vein-cli`.
- **Consequences / Guardrails:** Keep `vein.core` free of HTTP-shaped response envelopes. Demonstrate wrapping `Dispatcher` layers end-to-end in `examples/notes-api` (`RequestGuard`) and `pkg/vein/http/http_tests.blood` (`TestGuardWrapper`). Reintroduce `vein gen` cleanly in Phase 3 for schema-driven codegen only.

## ADR-015: Pragmatic Standards-First Governance (Blood Stdlib, Lexicon & Normative Open Specs)
- **Status:** Accepted (`M1.8`, `P1-30`–`P1-34`)
- **Decision:** Base Vein APIs, wire formats, schema exports, and telemetry on authoritative Blood `v0.0.23+` standards (`std`, first-party `pkg/*`, `blood guide style`/`naming`) and normative open specs — **pragmatically, never blindly**:
  - **Adopt fully:** Blood `std`/`pkg/*` deduplication (`std.url.encode_component`/`push_with_query`, `std.enc.hex_str`, `http.Body.len()`, `http.ProblemDetails.from_status`, `log.own_fields`, `log.level_at_least`, `std.text.eq_ignore_ascii_case`, `http.ws_decode_frame`/`ws_encode_frame`), CSPRNG `vein.trace.new_tracer_state()` (`otel.Tracer.new`) in production + `vein new` `otel` dep + `vein doctor` `seeded_prod_tracer` check, RFC 9745 `Deprecation: @<epoch>`, RFC 7493 reserved/duplicate-key guard in `vein.log.Sink`, and `@derive(std.Json)` in `notes-api` & `vein new`.
  - **Adopt partially (80/20):** OpenAPI `3.2.0` / JSON Schema `2020-12` (unique `${op.name}_post_compat` `operationId`, nullable unions / `anyOf`, `FieldViolation` + `ProblemDetails.errors`, per-op `success_status`, `accepted_media_types`, `{}` for `ScalarKind.Json`, `"default"` problem response without enumerating every 4xx/5xx or auto-emitting handle routes); OTel spans (low-cardinality client names, credential-stripped `url.full`, `.Unset` default status, client `>= 400` `.Error`, `record_error`, keeping concise `AccessRecord` field names); RFC 10008 `Accept-Query` item validation + weak/comma-list `If-None-Match` (`304` on `QUERY`) + `Vary: Accept` (multi-media) + token `has_cache_directive`; RFC 9457 `"about:blank"` default + opt-in `WWW-Authenticate` on `401`.
  - **Explicitly skip (low ROI / YAGNI):**
    1. RFC 8785 (JCS) IEEE-754 float canonicalization in `QueryCache` (in-process perf cache, not signature verification).
    2. Full RFC 9110 `Accept` float `q=` weight & specificity sorting (add only when multi-representation routes require it).
    3. Draft W3C Trace Context Level 2 `traceresponse` header (`X-Request-Id` + opt-in `expose_traceparent` already cover debugging).
    4. RFC 8288 `Link: rel="deprecation"` plumbing (`Deprecation: @<epoch>` + `Sunset` suffice).
    5. Changing `ProtocolTag.as_str` / `ExecutionLane.as_str` from SSO `str` to `view str` (zero heap allocation today, matches `std.log.Level.as_str`).
    6. Nested OpenTelemetry Log Data Model JSON envelope (keep flat CRI-safe single-line JSONL + Phase 2 `Pretty` dev mode).
- **Why:** Captures real bug fixes, security guarantees, validator compatibility, and code deletion without bloating the framework with low-value spec machinery.
- **Consequences / Guardrails:** Enforce the 9-point pre-change checklist in [PHILOSOPHY.md](./PHILOSOPHY.md); `vein doctor` flags non-test `Tracer.seeded(` / `IdGenerator.seeded(`.

## ADR-016: Lean Phase 2 — `vein.config` Over `pkg/config`, Cloud-Agnostic Telemetry & Deferred Rate Limiting
- **Status:** Accepted (Phase 2 scoping)
- **Decision:** Refocus Phase 2 around high-ROI `.env`/environment management and cloud-agnostic production telemetry while deferring rate limiting and vendor/orchestrator-specific runtime bundles:
  1. **Replace monolithic `vein.presets` with focused `pkg/vein/config/` (`vein.config`, `caps: [.Env, .Fs]`, `deps: [config, vein.core]`):** build directly over Blood `v0.0.23`'s non-`(early)` `pkg/config` (`config.dotenv.parse`, layered `config.Loader`, `@derive(config.Config)`, `config.Origin`, `std.Redacted<str>`).
  2. **Explicit `VEIN_ENV` (`Development`, `Test`, `Production`) profile precedence:** struct defaults -> `config.toml` (optional) -> `.env` (optional) -> `.env.<profile>` (optional) -> `.env.local` & `.env.<profile>.local` (optional, skipped in `Test` profile) -> `std.sys.Env` via explicit `with_env_keys` / `with_env_prefixed` (always wins) -> explicit override pairs.
  3. **Domain `config.Value` decoders & composable runtime blocks:** provide secret-safe `config.Value` decoders (never echoing raw values) for `VeinEnv`, `CommaList`, `DurationMs`, `ByteSize`, `LogFormat` (`Pretty`, `Jsonl`), `RequestIdPolicy`, and `NonEmptySecret` (over `std.Redacted<str>`, since `std.crypto.Secret<T>` is `linear` and incompatible with `@derive(config.Config)`); ship composable `@derive(config.Config)` blocks (`ServerConfig`, `LogConfig`, `TraceConfig`, `QueryCacheConfig`) with canonical `*_ENV_KEYS` lists (addressing `pkg/config`'s requirement that `@config.Config(env: "...")` keys be loaded into the `Snapshot` first), cross-field + `Production` validation, and secret-safe provenance reporting (`explain_sources` printing key -> `Origin` without values).
  4. **Cloud-agnostic `vein.log` & `vein.trace` Phase 2 hardening:** keep bounded async log writer + `Pretty`/`Jsonl` format in `vein.log`, and `otel.OtlpHttpExporter.from_env()` (`Protobuf`, `Gzip`) + `otel.resource_from_env()` (covers K8s via standard `OTEL_RESOURCE_ATTRIBUTES`) + `Sampler.parent_based` + probe unsampling + ordered `otel` -> `vein.log` shutdown flush in `vein.trace`. Drop `k8s.blood` / `k8s_resource_from_env()`, `GcpJson`, `SIGHUP` TTL level reload, `SipHash` burst sampling, and the monolithic `vein.presets` (`log.otlp`/`metrics`) bundle. Keep K8s as an optional static `Deployment` YAML blueprint only.
  5. **Defer rate limiting (`pkg/ratelimit` / Redis distributed limiter):** both `pkg/ratelimit` and `pkg/redis` are `(early)` in Blood `v0.0.23`, and edge/multi-replica rate limiting belongs at Caddy/Envoy or a shared Redis store. Keep per-process `http.OffloadGate` (`503` + `Retry-After`) and strict `QUERY`/CORS/body defaults; future rate limiters plug cleanly into `vein.core.Error.RateLimited` (`429` + `Retry-After`) and wrapping `Dispatcher` layers ([ADR-014](#adr-014-two-tier-blood-native-composition-wrapping-layers--plain-functions)).
  6. **CLI/repo hygiene:** `vein new` scaffolds `.env.example` + `.gitignore` rules (`.env`, `.env.local`, `.env.*.local`); `vein doctor --strict` checks for unignored/tracked `.env` files and unredacted secret-named fields in `@derive(config.Config)` structs.
  7. **Defer `vein add` ejectable recipes:** skip embedding small string-template recipes (`health-probes`, `idempotency-store`, `keyset-pagination`, `audit-sink`, `proxy-auth`) in `vein-cli`; string-embedded templates drift silently, overlap with `vein new` or require DB/Redis backing (`marrow.*`), and trigger `unwired_export` lint warnings. Document reverse-proxy auth in `vein guide auth` instead and revisit recipes only for substantial multi-file patterns later.
- **Why:** Vein already delegates TLS/edge traffic to Caddy/Envoy/nginx ([ADR-009](#adr-009-external-tls-termination--surgical-unaudited-crypto-ban)), making in-process rate limiting both premature and insufficient for multi-replica deployments. Standard `OTEL_RESOURCE_ATTRIBUTES` and collector processors handle K8s metadata without framework runtime code. Meanwhile, typed `.env`/env/TOML management over mature `pkg/config` delivers immediate everyday value while keeping secrets out of diagnostics and logs.
- **Consequences / Guardrails:** Because `@config.Config(env: "PORT")` reads from the already-loaded `Snapshot` (not directly from `std.sys.Env`), every composable config struct must expose its canonical `*_ENV_KEYS` list so callers pass them to `Loader.with_env_keys` / `with_env_prefixed`. Config tests run deterministically over `std.sys.Env.Test` + `std.sys.MemFs`. Do not reintroduce monolithic preset bundles or `(early)` rate-limiter dependencies into core Phase 2 packages.

## ADR-017: Phase 3 Realtime HTTP (SSE & WebSocket in `vein.http`) & Phase 4 Peer Protocols
- **Status:** Accepted (Roadmap reprioritization)
- **Decision:**
  1. Keep Phase 2 ([ADR-016](#adr-016-lean-phase-2--veinconfig-over-pkgconfig-cloud-agnostic-telemetry--deferred-rate-limiting): `vein.config`, async `vein.log`, OTLP `vein.trace`, `production-proxy`, strict `doctor`) ahead of Phase 3 so realtime features inherit typed config knobs, non-blocking logging, and proxy blueprints.
  2. Make **Phase 3** first-class **Realtime HTTP** (Server-Sent Events + RFC 6455 WebSockets) directly inside **`pkg/vein/http/` (`vein.http`)** rather than creating a separate `vein.ws` package, preserving the bottom-up DAG (`vein.core -> vein.log -> vein.trace -> vein.http -> vein.test`) and zero new `(early)` Blood dependencies.
  3. Build directly on Blood `v0.0.23`'s `pkg/http` primitives (`http.Outcome.Sse`, `http.SseConfig`, `http.SseHub`, `http.SseFrame`/`SseWriter`/`SseParser`, `http.Exchange.on_close`, `http.Outcome.Upgrade`, `http.Exchange.on_upgrade`, linear `http.DetachedConn`, `http.Duplex`, `http.websocket_accept_key`, `http.ws_decode_frame`/`ws_encode_frame`, and test clients `http.HttpStream.next_sse` / `http.WsConn`) and `vein.core`'s existing `OpKind.Stream` and `OpKind.BidiStream`.
  4. Respect Blood `v0.0.23` runtime constraints: `Outcome.Upgrade` is inline-only (`WorkerHandler` rejects it with `501`), and `Exchange.on_close` does not fire on upgrades — so WS handshake validation (including mandatory explicit `Origin` allowlist against CSWSH) runs in inline `Exchange.handle` (`BodyPlan.Discard`), while `Exchange.on_upgrade` claims linear `DetachedConn`, enforces bounded connection concurrency, guarantees `defer` fd cleanup, and registers with `ServerLifecycle.shutdown_source()` to emit `1001 Going Away` before Stage 5 `on_shutdown` hooks run.
  5. Support `GET` and RFC 10008 `QUERY` returning `text/event-stream`, OpenAPI `3.2.0` `itemSchema` for streaming responses, and loopback SSE/WS helpers in `vein.test` (since `http.TestServer` does not drive live SSE or `on_upgrade`).
  6. Shift **`vein.grpc`**, **`vein.gql`**, and schema-driven **`vein gen`** (`proto`/`sdl`/`gql`, deferred in [ADR-014](#adr-014-two-tier-blood-native-composition-wrapping-layers--plain-functions)) to **Phase 4**; Phase 4 `vein.gql` subscriptions (`graphql-sse`, `graphql-ws`) will layer directly over `vein.http`'s Phase 3 SSE/WS engine.
- **Why:** SSE and WebSockets cover immediate HTTP backend workloads (streaming responses, live feeds, collaborative apps), reuse mature Blood `v0.0.23` `pkg/http` primitives without adding `(early)` dependencies or circular package seams with `AdapterExchangeCompiled`, and de-risk future `vein.gql` subscriptions.
- **Consequences / Guardrails:** Keep `vein.core` at `caps: []` and `deps: []`. Enforce explicit `Origin` allowlists, client-to-server frame masking (`1002`), max message size (`1009`), UTF-8 validation (`1007`), bounded SSE queues, and zero raw payload logging by default. Update `templates/production-proxy/` in Phase 3 for WebSocket `Upgrade`/`Connection` and SSE `X-Accel-Buffering: no`.

---

## How to Add or Supersede an ADR

1. Append the next sequential `ADR-NNN` entry with **Status**, **Decision**, **Why**, and **Consequences / Guardrails**.
2. Add a row to the Summary Index table at the top.
3. If reversing an existing decision, mark the old ADR `Superseded by ADR-NNN` (do not silently rewrite history) and update [PLAN.md](../PLAN.md), [ROADMAP.md](../ROADMAP.md), and [AGENTS.md](../AGENTS.md) as needed.
