# Vein Architecture Reference (`blood 0.0.23`)

> **Toolchain:** `blood 0.0.23` (`#d1b78d0b`, store vintage `#ce5d0f30`).
>
> **Companion Docs:** [README.md](./README.md) (overview & quick start), [ROADMAP.md](./ROADMAP.md) (official tracker & future milestones), [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) (6 core principles & mandatory 9-point checklist), [docs/DECISIONS.md](./docs/DECISIONS.md) (`ADR-001`–`ADR-017`), [docs/spike-notes.md](./docs/spike-notes.md) (Phase 0 findings), [AGENTS.md](./AGENTS.md) (agent work-loop).

Vein is a thin, explicit backend framework layered directly over Blood `v0.0.23`'s `std` and first-party `pkg/*` primitives. It owns only what Blood lacks: protocol-agnostic `SchemaIR`/operations, complete RFC 10008 HTTP `QUERY` semantics, single-source OpenAPI `3.2.0` export, CRI-safe structured logging and redaction, W3C tracing helpers, built-in 5-stage graceful shutdown, a dual-lane test harness, and an agent-first CLI.

---

## 1. Blood `v0.0.23` Reuse vs. Vein-Owned Gaps

### Reused Directly (Do Not Rebuild)

| Concern | Blood `v0.0.23` Primitive | Nuance |
|---|---|---|
| HTTP verbs | `http.Method` (incl. `.Query`), `http.parse_method`, `http.redirects_to_get` | `parse_method` advances past the trailing space (`after == 6` for `QUERY`); `redirects_to_get` returns `false` on `301`/`302`/`307`/`308` for `.Query`. |
| Routing & lanes | `http.RouterBuilder`, `http.RouteConflict`, `http.BodyPlan`, `http.Exchange`, `http.WorkerPool`, `http.WorkerLane`, `http.OffloadGate` | Worker handlers require `shareable service` on all `needs`. |
| Server & signals | `http.BoundServer` (`bind`, `bind_unix`, `run_on_signals`, `run_unix_on_signals`, `ServerHandle`), `std.sys.Signals.Test` | `std.sys.Unix` is covered by `.Net`; `Signals` by `.Process`. |
| Errors & headers | `http.ProblemDetails` (`from_status`), `http.Response.problem_json`, `http.MethodSet`, `http.CorsConfig`, `http.check_conditions` | `CorsConfig` defaults omit `QUERY`; `vein.http.cors_config_for_routes` overrides `allow_methods`. |
| JSON, URLs & text | `@derive(std.Json)`, `std.json.Writer`, `std.json.Doc`, `std.json.Cursor`, `std.json.format_pretty`, `std.url.encode_component`, `std.url.push_with_query`, `std.enc.hex_str`, `std.text.eq_ignore_ascii_case`, `http.Body.len` | Self-recursive `TypeRef` uses a hand-written depth-checked `impl std.Json`. |
| Logging & tracing | `std.Log`, `std.Redacted<T>`, `pkg/log` (`Filter`, `With`, `Ring`, `own_fields`, `level_at_least`, `push_jsonl`), `pkg/otel` (`Tracer.new`, `Span.record_error`, `Baggage`, `parse_baggage`, `extract_baggage`, `inject_baggage`, `parse_tracestate`, `SharedBatchProcessor`, `OtlpHttpExporter`, `IdGenerator.seeded`) | Convert `otel.SpanContext` -> `Option<std.log.SpanContext>` via non-zero `TraceId.from_u64s`/`SpanId.from_u64`. |
| Hashing & caching | `std.SecureMap.with_key`, `std.crypto.SipKey`, `std.SipHash.sip_hash`, `cache.Loading` | Pre-hash untrusted keys with `SipKey` before passing to `cache.Loading`. |
| CLI & test fakes | `cli.Spec`, `cli.sub`, `cli.arg`, `cli.matches`, `cli.report`, `cli.ErrorStyle.Json`, `cli.complete`, `http.TestServer`, `std.sys.MemFs`, `std.sys.Stdio.Capture`, `Clock.Test`, `Random.Fixed`, `pkg/verify` | `std.os.args()[0]` is the first argument (not program name). |
| Phase 2/3 foundations | `pkg/config` (`.env` + TOML, `@derive(config.Config)`, `Loader`, `Snapshot`, `Origin`, `std.Redacted<str>`), `pkg/grpc`, `pkg/proto`, `http.SseHub` (`claim_reactor`), `http.ws_decode_frame`/`ws_encode_frame` | `@config.Config(env: "...")` reads from the loaded `Snapshot`, so pass env names explicitly via `with_env_keys`/`with_env_prefixed`. `SseHub` wakes cross-task subscribers in `0ms` without `tick_ms`. |

### Owned by Vein

| Gap in Blood `v0.0.23` | Vein Solution |
|---|---|
| No protocol-agnostic `SchemaIR` / error / context model | `vein.core` (`caps: []`, `deps: []`, 6 multi-protocol seams) |
| No RFC 10008 `QUERY` rules beyond verb parsing | `vein.http`: `400`/`415`/`Accept-Query`/`422`/`406`/`OPTIONS`/`HEAD`, CSPRNG `Location`/`Content-Location` handles, `QueryCache`, opt-in `POST` fallback |
| No OpenAPI `3.2.0` / JSON Schema `2020-12` exporter | `vein.core.openapi_json` (re-exported by `vein.http.openapi` and delegated from `vein-cli`) |
| No built-in multi-stage graceful shutdown & readiness service | `vein.http` `ServerLifecycle` + `LifecycleHandle` + 5-stage shutdown |
| No CRI-safe JSONL sink / redactor / `AccessRecord` | `vein.log` (`<= 14 KiB`, RFC 7493 guard, ECMA-48/C1/`U+2028` strip, `QUERY` body exclusion) |
| `http.TestServer` bypasses `http.WorkerHandler` & lacks `.query()` | `vein.test` (`Harness`, `with_app`, dual-lane `TestExchange`, `query()`, non-trapping `expect_*`) |
| No Vein project CLI / drift & unaudited-crypto checks | `vein-cli` (`new`, `map`, `openapi`, `doctor`, `guide`, `completion`, reserved `db` stub) |
| No general cleartext HTTP/2 (`h2c`) `Exchange` server | Terminate TLS + H2/H3 at Caddy/Envoy `v1.40+`/nginx; forward HTTP/1.1 over local TCP or `BoundServer.bind_unix` |
| Closed `http.Method` enum (10 variants) | Use `http.Method` directly; no `.Custom` verb in Phase 1 |

---

## 2. Workspace Layout, DAG & Capability Ceilings

Library packages use dot-separated names under `pkg/vein/<subpkg>/`; apps use kebab-case under `cmd/` and `examples/`. Transitive dependency grants are listed **once** each in `workspace.blood` (`schedule`, `tls`, `tls.io` via `http`).

```text
vein/
  workspace.blood              // members: ["pkg/vein/*", "cmd/*", "examples/*"] + deduplicated grants
  blood-lint.json              // { "lexicon": true }
  README.md                    // Overview, quick start, package & CLI index
  PLAN.md                      // This document (architecture reference)
  ROADMAP.md                   // Single official roadmap & execution tracker
  AGENTS.md                    // Agent rules, package map, and finish-gate loop
  .agents/
    hooks/                     // guard-generated.py, auto-fmt.py, stop-gate.py
    skills/vein-dev/SKILL.md   // Contributor runbook
  docs/
    PHILOSOPHY.md              // 6 core principles & mandatory 9-point pre-change checklist
    DECISIONS.md               // Settled ADRs (ADR-001–ADR-017)
    spike-notes.md             // Empirical Phase 0 Blood v0.0.23 findings
  scripts/
    check.sh                   // Full finish gate (fmt, check, lint, dead, test, build, doctor, drift)
    fmt-check.sh               // LF, 4-space indent, EOF newline, duplicate-key-free JSON check
    regen.sh                   // Regenerate examples/notes-api/{registry.json,openapi.json}
  skills/vein/SKILL.md         // Compact consumer guide (<= 250 lines)
  pkg/vein/
    core/                      // caps: [], deps: [] (test_deps: [verify])
      schema.blood             // SchemaIR + depth-checked TypeRef std.Json impl
      context.blood            // Context, ProtocolTag, Principal, SelectionMask, LoaderSlot
      error.blood              // 13-variant Error, FieldViolation, ErrorMode
      op.blood                 // OpKind, ExecutionLane, HttpBinding, OpDef, @derive(std.Json) Registry
      openapi.blood            // Canonical OpenAPI 3.2.0 / JSON Schema 2020-12 exporter
      core_tests.blood
    log/                       // deps: [log, vein.core]
      sink.blood               // CRI-safe JSONL (<= 14 KiB), RFC 7493 guard, SinkState, VEIN_LOG/BLOOD_LOG
      redact.blood             // layer Redactor (secrets, ECMA-48 CSI/C1/U+2028, QUERY bodies)
      access.blood             // AccessRecord, emit_access, 2xx probe demotion
      log_tests.blood
    trace/                     // deps: [otel, http, vein.core, vein.log]
      request_id.blood         // RequestIdPolicy, validation (<= 128 ASCII), req_<hex> generator
      context.blood            // W3C traceparent/tracestate, allowlisted otel.Baggage, SpanContext bridge
      spans.blood              // start_server_span, in_span/in_span_result, ClientPropagator, sanitize_url_credentials
      memory.blood             // new_tracer_state() (CSPRNG), Tracer.Batch, Tracer.Memory, MemoryCollector
      trace_tests.blood
    http/                      // deps: [http, cache, vein.core, vein.log, vein.trace]
      adapter.blood            // CompiledRoutes, AdapterExchangeCompiled, AdapterWorkerCompiled, check_request_head
      codec.blood              // Explicit Content-Type & Accept negotiation (no sniffing)
      cors.blood               // QUERY-aware CorsConfig + http.MethodSet Allow header formatter
      handles.blood            // QueryHandleStore.Memory (SecureMap), CSPRNG opaque handle IDs, QueryResult
      lifecycle.blood          // shareable ServerLifecycle + pre-bind LifecycleHandle
      openapi.blood            // Thin delegation to vein.core.openapi_json / check_openapi
      problem.blood            // Error -> RFC 9457 http.ProblemDetails (+ request_id/trace_id)
      query.blood              // RFC 10008 QUERY, RFC 9651 Accept-Query, RFC 9745 Deprecation, weak/list ETag
      query_cache.blood        // scope_key-isolated SipHash QueryCache + hardened canonicalize_json
      server.blood             // BoundServer TCP/Unix + WorkerPool + 5-stage graceful shutdown
      http_tests.blood
    test/                      // test_deps only; deps: [http, log, otel, vein.core, vein.log, vein.trace, vein.http]
      client.blood             // TestExchange, Client, query() helper
      assertions.blood         // Non-trapping expect_* helpers (HTTP, QUERY, logs, spans)
      harness.blood            // Harness, Harness.Runtime (incl. ServerLifecycle), with_app, with_harness
      test_tests.blood
    config/                    // caps: [.Env, .Fs], deps: [config, vein.core]
      env.blood                // Profile (Development, Test, Production) & VEIN_ENV
      values.blood             // CommaList, DurationMs, ByteSize, LogFormat, RequestIdMode, SampleRatio, NonEmptySecret
      loader.blood             // LoadOptions, VEIN_ENV precedence, load_snapshot, load_typed, explain_sources
      runtime.blood            // *_ENV_KEYS, Server/Log/Trace/QueryCacheConfig, RuntimeConfig, validate_runtime_config
      config_tests.blood
  cmd/vein-cli/                // deps: [vein.core]
    main.blood                 // cli.Spec + cli.matches/report + checked_opt fail-closed guard
    envelope.blood             // Versioned std.json.Writer envelope & exit codes
    map.blood                  // vein map
    openapi.blood              // vein openapi (delegates to vein.core.openapi_json)
    scaffold.blood             // vein new (--preset minimal|production-proxy|<git-url>, .env.example, .gitignore)
    doctor.blood               // Caps, lexicon, crypto/TLS, BLAKE3, run_tls*, raw output, seeded tracer, .env/secret/client/CORS hygiene
    guide.blood                // vein guide [topic]
    cli_tests.blood
  examples/notes-api/          // schema.blood, store.blood, app.blood, main.blood, notes_tests.blood, registry.json, openapi.json
```

**Dependency DAG:** `vein.core` -> `vein.log` -> `vein.trace` -> `vein.http` -> `vein.test`. `vein-cli` depends only on `vein.core`. Zero SQL dependencies exist anywhere inside `vein.*`.

| Package | `caps` Ceiling | `test_caps` |
|---|---|---|
| `vein.core` | `[]` | `[]` |
| `vein.log` | `[.Stdio, .Fs, .Env, .Clock, .Scheduler]` | `[.Clock, .Env, .Stdio]` |
| `vein.trace` | `[.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler]` | same |
| `vein.http` | `[.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler]` | same |
| `vein.test` | `[.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler]` | same |
| `vein-cli` | `[.Fs, .Env, .Stdio, .Process, .Clock]` | `[.Fs, .Env, .Stdio, .Clock]` |
| `vein.config` | `[.Env, .Fs]` | `[.Env, .Fs]` |

---

## 3. Core Model & Composition (`vein.core`, `ADR-014`)

- **Enums & Errors:** `OpKind` (`Query`, `Mutation`, `Stream`, `BidiStream`), `ProtocolTag` (`Http`, `Grpc`, `Graphql`, `Loopback`), `ErrorMode` (`WholeResponse`, `PartialFields`), `FieldViolation`, and 13-variant `vein.core.Error` (`InvalidInput`, `UnsupportedMediaType`, `Unprocessable`, `NotAcceptable`, `Unauthenticated`, `Forbidden`, `NotFound`, `Conflict`, `PreconditionFailed`, `RateLimited`, `Timeout`, `Unavailable`, `Internal`), each carrying `path: Vec<str> = []`.
- **Correlation Context:** `vein.core.Context` is passed explicitly as `mut ctx` across ingress, middleware, worker lane, child spans, and egress (zero thread-locals). It carries `request_id`, `protocol`, `principal`, `trace: Option<std.log.SpanContext>`, `parent_span_id`, `trace_state`, `baggage`, `deadline_ns`, `cancelled: bool`, `selection`, `max_depth`, `max_cost`, and `loaders: Option<LoaderSlot>`. `std.tasks.CancelToken` is **not** `Portable` (`P0-4`) and never lives in `Context`; share `std.tasks.CancelSource.share()` via `ServerLifecycle.shutdown_source()` instead.

### Six Multi-Protocol Seams Locked in `vein.core`

| Seam | Definition | Prevents Multi-Protocol Rewrite |
|---|---|---|
| `TypeKind` / `TypeRef` | Distinct `InputObject` vs `OutputObject`; 4-way `List` nullability (`item_non_null`, `list_non_null`); hand-written depth-checked `impl std.Json for TypeRef` | GraphQL forbids reusing output types as inputs and distinguishes `[T]`, `[T!]`, `[T]!`, `[T!]!`. |
| `FieldDef` | `doc`, `deprecated`, `args`, `entity_key`, `ScalarKind` (`Id`, `Uuid`, `DateTime`, `Decimal`, `Json`, `Int64`) | Lossless export across OpenAPI `3.2.0`, Proto3, and GraphQL SDL. |
| `OpDef` | `kind: OpKind`, `cost_weight: u32`, `idempotent: bool` | Uniform mapping across HTTP (incl. Phase 3 SSE/WebSocket via `Stream`/`BidiStream`), gRPC, and GraphQL + complexity budgets. |
| `Context` | `protocol`, `deadline_ns`, `cancelled`, `selection`, `max_depth`, `max_cost` | Shared deadlines, projection hints, and budgets across protocols. |
| `Context.loaders` | Opaque `Option<LoaderSlot>` | Reserves DataLoader / future DB tx slot without signature churn. |
| `ErrorMode` + `Error.path` | `WholeResponse` vs `PartialFields`; `path: Vec<str> = []` | Supports HTTP/gRPC whole errors and GraphQL partial field errors. |

### Two-Tier Blood-Native Composition (`ADR-014`)

Because Blood traits are not effect-polymorphic and `execute_request_compiled` / `check_head` already own universal HTTP invariants (request IDs, W3C tracing, root spans, CORS, RFC 9457 errors, `QUERY` checks, wide-event `AccessRecord` logging), Vein uses no middleware framework, `ResponseTransform` trait, or JSON wrapper codegen:

1. **Wrapping `layer`s:** on `shareable service vein.http.Dispatcher` (HTTP cross-cutting concerns across both lanes, forwarding `routes()` with `..`) and on domain `service`s (protocol-agnostic concerns). Stacked left-to-right in `provide { ... }` with LIFO teardown and zero vtable cost.
2. **Plain Blood functions:** per-route guards and typed extractors called directly inside handlers/dispatchers with compile-checked `needs`/`fails`.

---

## 4. HTTP Runtime & Built-In Graceful Shutdown (`vein.http`)

```text
External Proxy (Caddy / Envoy v1.40+ / nginx)
  --[TLS + H2/H3 terminated; HTTP/1.1 over TCP or std.sys.Unix socket]-->
http.BoundServer
  --> AdapterExchangeCompiled (http.Exchange)
      |-- check_request_head: early body budget, Content-Type, CORS preflight, RequestIdPolicy + AccessRecord
      |-- inline lane (BodyPlan.Buffer/Discard): probes, OPTIONS/HEAD discovery, QueryCache hits
      '-- worker lane (BodyPlan.Worker) --> http.OffloadGate (503 + Retry-After on overload)
            --> AdapterWorkerCompiled (shareable http.WorkerHandler)
                  --> Dispatcher layer stack + CompiledRoutes (shareable needs only)
                        --> vein.core.Error -> RFC 9457 http.ProblemDetails (+ request_id/trace_id)
```

- **Precompile once:** `CompiledRoutes.compile` validates `id < FALLBACK_POST_OFFSET` and unique IDs, precomputes `CorsConfig` (including `QUERY`), builds per-path `http.MethodSet` (`Allow` + validated RFC 9651 `Accept-Query`), and auto-registers `OPTIONS` discovery/preflight routes.
- **Early-reject parity:** `check_request_head` honors `RequestIdPolicy.AlwaysGenerate` and emits correlated root spans + `AccessRecord` even on early `400`/`415` rejects (for both `QUERY` and `compat_post_fallback` `POST`).
- **HashDoS defense:** route/handle maps use `std.SecureMap.with_key(sip_key)`; `QueryCache` pre-hashes untrusted keys with `std.SipHash.sip_hash(..., sip_key)`.
- **Adapter isolation:** direct `pkg/http` conversions stay concentrated in `pkg/vein/http/adapter.blood`. No `std.Unsafe` or C FFI inside `pkg/vein/*`.

### Built-In 5-Stage Graceful Shutdown (`ADR-006`)

Entrypoints: `serve_tcp_with_lifecycle`, `serve_tcp_with_hooks`, `serve_unix_with_lifecycle`, `serve_unix_with_hooks`.

- **Pre-bind `LifecycleHandle.new()`** attaches/detaches `http.ServerHandle` via `std.mem.replace` + `Shared.release_mutex_with` so dispatchers needing `shareable service ServerLifecycle` (`is_ready`, `is_shutting_down`, `listen_port`, `request_shutdown`, `shutdown_source`) have zero circular `provide` dependency.
- **Signal mask invariant:** `std.sys.Signals` (`SIGINT`, `SIGTERM`) opens *before* spawning `WorkerPool` / `PoolTasks` threads. Linear `SignalWatcher` and `WorkerPool` move into `fork` via 1-slot `std.sync.Channel` + `Channel.close_drain`.
- **Stages:**
  1. Log `shutdown.begin` and call `ServerHandle.set_ready(false)` (`/readyz` -> `503`).
  2. Optional `pre_stop_ms` wait (default `0u64`; interruptible by second signal).
  3. `ServerHandle.shutdown()` drains HTTP keep-alives and in-flight `Inline` + `Worker` responses up to `drain_ms`.
  4. Cancel shared `CancelSource`, close/join `WorkerPool`, and unlink Unix `.sock` (`cleanup_unix_socket` checks `stat.kind == .Other` and probes `Unix.connect`, closing the probe fd).
  5. Run post-HTTP `on_shutdown` flush hooks (e.g., `processor.shutdown()`) in `finish_shutdown` and log `shutdown.complete`.

---

## 5. RFC 10008 HTTP `QUERY` & Single-Source OpenAPI `3.2.0`

### RFC 10008 & Related HTTP Conformance (`ADR-008`, `ADR-015`)

- **Strict validation:** missing/malformed `Content-Type` -> `400` (no sniffing); unsupported media type -> `415` + validated RFC 9651 `Accept-Query` (`q=` rejected); domain failure -> `422`; unsatisfiable `Accept` -> `406`.
- **Discovery & negotiation:** `OPTIONS`/`HEAD` return `Allow` (`http.MethodSet`, incl. `QUERY`) + `Accept-Query`; `Vary: Accept` emitted when `produced_media_types.len() > 1`; `cors_config_for_routes` explicitly includes `QUERY`.
- **Conditional requests & caching:** `check_query_conditions` / `matches_if_none_match` support weak `W/`/`w/` and comma-separated ETags (`304` on `QUERY`). Default header is `Cache-Control: private` (no implicit public caching). Token-aware `has_cache_directive` detects `no-transform`.
- **Problem Details (RFC 9457):** mapped through `http.ProblemDetails` + `http.Response.problem_json` (`request_id`, `trace_id`, `type` defaults to `"about:blank"` unless `ServerOptions.problem_type_base_uri` is set; `WWW-Authenticate` on `401` only when `ServerOptions.www_authenticate` is set).
- **Opt-in `POST` fallback:** `compat_post_fallback: true` (default `false`) shares identical body/validation/auth rules and emits RFC 9745 `Deprecation: @<epoch>` + `Sunset`.
- **Type-separated opaque handles:** `QueryResult.with_equivalent_uri` (`Location` / `303`, re-executes query) vs `.with_snapshot_uri` (`Content-Location`, static snapshot). IDs are minted via CSPRNG (`generate_opaque_handle_id()`); companion `GET` routes auto-register on `RouteSpec.handle_prefix` and run through `Dispatcher` layers, scope checks, and `If-None-Match` (`304`).
- **Canonicalized `QueryCache`:** wraps `cache.Loading` with `(route_id, siphash(scope_key, content_type, accept, canonical_input))` — explicit `scope_key` prevents cross-principal leaks. `canonicalize_json` enforces `std.json.MAX_DEPTH`, trailing-byte rejection, and duplicate-key rejection (bypassed when `no-transform` is present).

### Single-Source OpenAPI `3.2.0` (`ADR-007`, `ADR-015`)

`vein.core.Registry` derives `std.Json`; canonical export lives once in `pkg/vein/core/openapi.blood` (`openapi_json`, `check_openapi`), formatted with `std.json.format_pretty` + trailing `\n`. `vein.http.openapi` re-exports it and `vein-cli openapi` decodes `registry.json` and delegates directly — zero duplicate renderer, zero OpenAPI `3.1` fallback. Exports native `paths.<p>.query`, unique `"${op.name}_post_compat"` `operationId` on opt-in `POST`, JSON Schema `2020-12` nullability unions / `anyOf`, `{}` for `ScalarKind.Json`, `FieldViolation` + `ProblemDetails.errors`, per-op `success_status` / `accepted_media_types`, and `"default"` problem response.

---

## 6. Observability (`vein.log` & `vein.trace`)

```text
Client / Proxy (X-Request-Id, traceparent, tracestate, baggage)
  -> Ingress: RequestIdPolicy (TrustIncoming <=128 ASCII | AlwaysGenerate), extract W3C + allowlisted baggage
  -> Root SpanKind.Server span ("{method} {route_pattern}") -> synced onto mut ctx
  -> Dispatcher layers & WorkerLane (explicit mut ctx, zero thread-locals)
  -> Child spans: vein.trace.in_span / in_span_result (restores parent on return / ? / fail)
  -> Outbound egress: ClientPropagator / send_traced (SpanKind.Client, injects headers)
  -> Response & log: echoes X-Request-Id (+ optional traceparent), emits redacted AccessRecord
```

- **Phase 1 implemented (`vein.log`, zero `http`/`otel` deps):** atomic single-line JSONL via `std.json.Writer` (`<= 14 KiB` CRI cap + `"truncated": true`), safe `null` for `NaN`/`Infinity`, RFC 7493 reserved-key guard & user-key deduplication, `SinkState` root/child spans, `VEIN_LOG`/`BLOOD_LOG` filter, `layer Redactor` (secrets, ECMA-48 CSI boundary safe for multi-byte UTF-8, C1/`U+2028`/`U+2029`, `QUERY` body exclusion), and `AccessRecord` demoting `2xx` probes to `Debug`.
- **Phase 1 implemented (`vein.trace`):** `otel.Baggage`/`parse_tracestate` reuse, non-zero `SpanContext` bridge, CSPRNG `new_tracer_state()` + `Tracer.Batch` (bounded `otel.SharedBatchProcessor`, flushed in `on_shutdown`; `MemoryCollector` for tests only), `.Unset` default span status, client `>= 400` `.Error`, `otel.Span.record_error` + `error.type`, low-cardinality client span names (`GET`), and `sanitize_url_credentials` before `url.full`.
- **Phase 2 implemented (`ADR-016`, cloud-agnostic):** `vein.log` adds `PrettyDev` (`format_for_env`, `format_pretty_record`) and non-blocking bounded `AsyncSink`/`AsyncDrain` (priority drop shedding `Trace`/`Debug` first, `AsyncStats.dropped_total`, `shutdown_and_flush`); `vein.trace` adds `ExportConfig`, `build_otlp_config_from_env()` (default `.Gzip`), `build_resource_from_env()` (K8s via standard `OTEL_RESOURCE_ATTRIBUTES`), `new_prod_tracer_state()` (`Sampler.parent_based`), `Tracer.BatchWithProbes` (drops healthy probe spans, keeps error spans), `dropped_spans_total`, and ordered `flush_traces_and_logs` (`otel` -> `vein.log`).

---

## 7. Testing (`vein.test`) & Agent-First CLI (`vein-cli`)

| Layer | Mode | Harness / Fakes |
|---|---|---|
| `vein.core` | `blood test` (`6/7` on `--engine vm`, `7/7` native) | Pure tests + `verify.property` (`Registry validation` hits Blood `v0.0.23`'s 64 MiB VM byte cap) |
| `vein.log` | In-memory | `Clock.Fixed`, `new_sink_state()`, `log.Ring`, `Stdio.Capture` |
| `vein.trace` | In-memory | `Clock.Test`, `Tracer.Memory`, `MemoryCollector`, `IdGenerator.seeded`, `http.Client.Stub` |
| `vein.http` | Socket-free + live loopback | `CompiledRoutes`, `AdapterExchangeCompiled`, `Signals.Test`, ephemeral TCP `port: 0`, `/tmp` Unix sockets (zero `sleep`) |
| `vein.test` | `test_deps` consumer harness | `Harness`, `Harness.Runtime` (incl. `ready` toggle), `with_app`, dual-lane `TestExchange`, non-trapping `expect_*` |
| `vein-cli` | In-process | `MemFs`, `Stdio.Capture`, `Env.Test`, `Clock.Fixed` |

**`vein-cli` contract (`ADR-012`):** built on `cli.Spec` + `cli.arg` + `cli.matches` + `cli.report` + `cli.ErrorStyle.Json` + `cli.complete`. Non-interactive by default; `checked_opt` / `is_known_flag` reject `--flag --other-flag` (`exit 2`); all `--json` envelopes use `std.json.Writer` (`schema_version: 1`, `ok`, `command`, `dry_run`, `plan`, `artifacts`, `diagnostics`, optional `data`). Exit codes: `0` ok, `1` runtime/I/O, `2` usage/drift/`--strict`, `3` refused without `--force`. See [README.md](./README.md#cli-reference-vein-cli) for exact subcommand flags; `--preset` landed in Phase 2 and `vein gen` (`proto`/`sdl`/`gql`) lands in Phase 4.

---

## 8. Future Architecture (Summary)

Milestone status, dependencies, and exit gates live in [ROADMAP.md](./ROADMAP.md).

- **Phase 2 complete (`ADR-016`):** `vein.config`, `vein.log` async/pretty hardening, `vein.trace` OTLP/probe-unsampling/ordered-flush, `production-proxy` blueprint (`templates/production-proxy/`), `.env.example`/`.gitignore` scaffold, strict `vein doctor` hygiene checks, and `@budget(max_heap_allocs: 0)` / `std.perf.Bencher` gates (`pkg/vein/http/bench_tests.blood`). Rate limiting (`pkg/ratelimit` / Redis) and `vein add` ejectable recipes remain deferred beyond Phase 2 per `ADR-016`; local overload protection stays on `http.OffloadGate`.
- **Phase 3 (`vein.http` Realtime: SSE & WebSocket — `ADR-017`):** First-class SSE (`OpKind.Stream`, `GET` and RFC 10008 `QUERY` -> `text/event-stream`, `http.Outcome.Sse` + `SseHub` with automatic `on_close` `unsubscribe_all`, OpenAPI `3.2.0` `itemSchema`, `Last-Event-ID`, bounded queues/heartbeats, graceful drain) and RFC 6455 WebSocket (`OpKind.BidiStream`, inline-only `http.Outcome.Upgrade`, mandatory explicit `Origin` allowlist, linear `DetachedConn`/`Duplex` session loop reusing `http.ws_decode_frame`/`ws_encode_frame`, masking `1002`/size `1009`/UTF-8 `1007` checks, `defer` fd cleanup, `ServerLifecycle` `1001 Going Away` drain), all inside `vein.http` with zero new `(early)` deps. Includes `vein.test` loopback TCP/`/tmp` Unix helpers (`HttpStream.next_sse`, `WsConn`) and Caddy/Envoy/nginx proxy blueprints.
- **Phase 4 (`vein.grpc`, `vein.gql`):** `vein.grpc` projects `SchemaIR` onto `pkg/grpc` + `pkg/proto` with 17-code error mapping and `grpc.Metadata` trace propagation. Code-first `vein.gql` emits deterministic SDL, closed `GqlTypeId`/`GqlFieldId` enums, shallow per-type dispatchers, closure-free `BatchFetcher<K: Eq + std.SipHash, V>` (`fetcher: Self`, no SQL driver), `graphql-sse` and opt-in `graphql-ws` layered over Phase 3's `vein.http` SSE/WS engine, and direct `std.meta` `@derive` once upstream stabilizes.
- **Deferred SQL boundary (`marrow.*`):** (1) zero SQL deps in `vein.*`, (2) DB/repo deps injected as ordinary `service`s via `needs`/`provide`, (3) `Context.loaders: Option<LoaderSlot>` stays opaque, (4) `vein db` subcommand slot stays reserved.

---

## 9. Risk Register

| Risk | Mitigation |
|---|---|
| Breaking pre-`1.0` Blood changes | Track latest Blood with zero back-compat shims (`ADR-001`); isolate `pkg/http` in `adapter.blood`; follow upgrade playbook in `ROADMAP.md`. |
| Unaudited crypto/TLS shipped to prod | Mandatory external TLS termination; `vein doctor --strict` scans manifests, `std.crypto.*`, BLAKE3, and `run_tls*` (excluding `SipKey`/`Secret`/`SecretBytes`/`Wipe`). |
| Blocking I/O stalling reactor | Default domain routes to `BodyPlan.Worker` + `OffloadGate`; reserve `Inline` for pure/probe/cache-hit paths. |
| CRI 16 KiB line splitting / stalled log pipe | Phase 1 caps JSONL at `<= 14 KiB` (`truncated: true`); Phase 2 adds bounded async writer with priority drop + `SIGTERM` flush. |
| Broken trace/request ID chain or prod memory leak | Explicit `Context` envelope, `ClientPropagator`, CSPRNG `Tracer.Batch` flushed in `on_shutdown` (`MemoryCollector` test-only), `vein doctor` `seeded_prod_tracer` check. |
| HashDoS, cache poisoning & predictable handles | `std.SecureMap.with_key`, SipHash pre-hashing, explicit `QueryCache` `scope_key`, CSPRNG `generate_opaque_handle_id()`, hardened `canonicalize_json`. |
| Deep generated code or `str.clear()` in pure tests | Keep Phase 4 `vein gen` partitioned per type; use `std.bytes.Bytes.clear()` or fresh `""` in pure tests. |
| WebSocket CSWSH or detached fd leaks | Mandatory explicit `Origin` allowlist, inline-only `Outcome.Upgrade` (`BodyPlan.Discard`), bounded connection permits, `defer` fd cleanup, and `ServerLifecycle` `1001 Going Away` drain. |
| `defer` skipped on test traps / macOS `sun_path` limit | Use non-trapping `vein.test.expect_*?`; keep Unix socket test paths under `/tmp` (`TempDir.new_in("/tmp", "vs")`). |
| `BLOOD_DB` cache location in CI | Cache `BLOOD_DB` (`<cache>/v1/ws/`) instead of `<repo>/.blood/`. |
| `std.cli` option swallowing next flag | Guard option reads with `is_known_flag` / `checked_opt` (tested in `cli_tests.blood`). |
