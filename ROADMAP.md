# Vein Roadmap, Phases & Task Checklist

> **Architecture Reference:** [PLAN.md](./PLAN.md)
>
> **Operating Rules:**
> - **Latest Blood, zero backward compatibility:** Always bump via `blood update` (currently `blood 0.0.23`, `#d1b78d0b`) and refactor directly — no compat shims, deprecated aliases, or multi-version branches.
> - **Explicit over implicit:** Every `package.blood` sets an explicit `caps` ceiling (and transitive `grants` live in `workspace.blood`). Every route declares method, path, execution lane (`Inline` vs `Worker`), `BodyPlan`/budget, accepted media types, middleware group, and `SchemaIR`. Every handler declares `needs`/`fails`. Generated code is readable, committed `.blood` verified by `--check`.
> - **Blood folder conventions (`blood guide style`):** Library packages live under `pkg/vein/<subpkg>/` (`Package { name: "vein.<subpkg>" }`), and app/binary packages use kebab-case folders (`cmd/vein-cli/`, `examples/notes-api/`).
> - **Deferred scope:** SQL schema DSL, SQL query builder, SQL migrations, and Testcontainers (`marrow.*`) are deferred to a separate track.

---

## High-Level Roadmap Overview

```mermaid
flowchart LR
    P0["Phase 0: Spike (M0)"] --> M11["M1.1: vein.core"]
    M11 --> M12["M1.2: vein.log -> vein.trace -> vein.http"]
    M12 --> M13["M1.3: RFC 10008 QUERY & OpenAPI"]
    M12 --> M14["M1.4: vein.test, CLI & SKILL.md"]
    M13 --> M14
    M14 --> M15["M1.5: notes-api Slice"]
    M15 --> M16["M1.6: OpenAPI 3.2-only, vein.test Harness & Lint"]
    M16 --> M21["M2.1: K8s Log/Trace & Presets"]
    M21 --> M22["M2.2: Recipes & Hardening"]
    M22 --> M31["M3.1: vein.grpc"]
    M22 --> M32["M3.2: vein.gql"]
    M15 -.-> DEFERRED["Deferred: marrow.* SQL Stack"]
```

### Milestone Summary

| Phase | Milestone | Primary Deliverable | Depends On | Exit Gate |
|---|---|---|---|---|
| **Phase 0** | **M0** | Feasibility spike verifying 5 load-bearing Blood `v0.0.23` mechanics (incl. `Exchange`+`WorkerHandler`, `caps`/`grants`, `std.Log`/`pkg/otel`) + `docs/spike-notes.md` | — | All 5 checks pass or recorded as constraints; spike code removed |
| **Phase 1** | **M1.1** | `vein.core` (`pkg/vein/core/`, `caps: []`, full `Context` correlation envelope, `Error`, `SchemaIR` + 6 Phase 3 seams) | M0 | `blood test --engine vm` + `pkg/verify` pass |
| **Phase 1** | **M1.2** | Strictly bottom-up `vein.log` -> `vein.trace` -> `vein.http` (`Exchange` + `shareable WorkerHandler` + `BoundServer`) | M1.1 | Socket-free + Unix-socket + redaction/wide-event/span-chain tests pass |
| **Phase 1** | **M1.3** | RFC 10008 HTTP `QUERY`, `QueryHandleStore`, `SipHash`-keyed `QueryCache`, pure library OpenAPI 3.2 exporter | M1.1, M1.2 | Full RFC 10008 status/header matrix + `--check` pass |
| **Phase 1** | **M1.4** | `vein.test` (consumer-facing `TestExchange` + `log.Ring`/`MemoryCollector` assertions), `cmd/vein-cli`, `skills/vein/SKILL.md` | M1.2, M1.3 | `MemFs`/`Stdio.Capture` CLI tests + `vein gen --check` pass |
| **Phase 1** | **M1.5** | `examples/notes-api` end-to-end vertical slice (full `request_id`/trace chain) | M1.4 | `blood test` + `blood check` + `blood lint` + `blood build` + live proxy `curl` |
| **Phase 1** | **M1.6** | Pre-Phase 2 refinement: OpenAPI 3.2-only simplification, consumer `vein.test` ergonomic harness, zero-warning `blood lint` | M1.5 | `vein.http.openapi(reg)` 3.2-only, ~5-line consumer test setup, `blood lint` exits `0` with 0 warnings |
| **Phase 2** | **M2.1** | `vein.log` & `vein.trace` K8s hardening (async writer, `SharedBatchProcessor`, `OtlpHttpExporter`, Downward API, `GcpJson`, probe unsampling, ordered `SIGTERM` drain) + `vein.presets` | M1.6 | Backpressure/drop, `SIGTERM` ordered flush, Downward API, OTLP/metrics tests pass |
| **Phase 2** | **M2.2** | `vein add` recipes, `production-proxy` + K8s `Deployment` blueprint (`OTEL_*`, proxy trace headers), surgical `doctor --strict`, `@budget` guards | M2.1 | Clean scaffold smoke test + zero-alloc hot-path budget test pass |
| **Phase 3** | **M3.1** | `vein.grpc` (`pkg/vein/grpc/`) over `pkg/grpc` + `pkg/proto` (incl. `grpc.Metadata` trace propagation) | M2.2 | `vein gen proto --check` + dual HTTP/gRPC trace-chain example pass |
| **Phase 3** | **M3.2** | Code-first `vein.gql` (`pkg/vein/gql/`), `BatchFetcher` child spans, `graphql-sse`, opt-in `graphql-ws`, `std.meta` migration | M2.2 | `vein gen sdl --check` + N+1/span/subscription tests pass |
| **Later** | **SQL** | Separate `marrow.*` plan (`schema`, `query`, `migrate`, `test`) | M1.5 | Separate roadmap & plan |

---

## Phase 0 — Blood `v0.0.23` Feasibility Spike (M0)

*Goal: prove every load-bearing Blood `v0.0.23` mechanic with tiny runnable tests before locking public APIs.*

- [x] **`P0-1` — Repo, manifest `caps`/`grants` & lint bootstrap**
  - **Deps:** none
  - **Targets:** `workspace.blood`, `blood-lint.json`, `cmd/spike/package.blood`
  - **Scope:** Create `Workspace { members: ["pkg/vein/*", "cmd/*", "examples/*"] }`, enable `{"lexicon": true}` in `blood-lint.json`, verify explicit `caps` ceilings + transitive `grants` in `workspace.blood` (including which `caps` tokens cover `std.sys.Unix` and `std.sys.Signals`), and configure a temporary scratch `cmd/spike` package.
  - **Done when:** `blood check` succeeds inside the workspace with explicit `caps` ceilings.

- [x] **`P0-2` — `http.Exchange` + `shareable http.WorkerHandler` + `TestServer` + `BoundServer.bind_unix` spike**
  - **Deps:** `P0-1`
  - **Targets:** `cmd/spike/exchange_spike_tests.blood`
  - **Scope:** Mount one `BodyPlan.Buffer` route (handled inline by `http.Exchange.handle`) and one `BodyPlan.Worker` route (offloaded via `http.WorkerPool` + `http.WorkerLane` + `http.OffloadGate` to **`shareable service http.WorkerHandler`**). Verify `shareable service` requirements on worker `needs`, how `http.TestServer` dispatches `BodyPlan.Worker` routes, `503` + `Retry-After` overload response, and `BoundServer.bind_unix` listener startup/shutdown.
  - **Done when:** `blood test` passes and exact `Exchange` + `WorkerHandler` + `TestServer` interaction is confirmed.

- [x] **`P0-3` — `http.Method.Query` wire semantics spike**
  - **Deps:** `P0-1`
  - **Targets:** `cmd/spike/query_spike_tests.blood`
  - **Scope:** Verify `http.parse_method` on `QUERY`, `http.TestReq.new(.Query, ...)`, `http.redirects_to_get(301/302/307/308, .Query)`, and `http.CorsConfig` with `allow_methods` explicitly including `QUERY`.
  - **Done when:** Confirm whether `redirects_to_get` preserves `QUERY` across all four redirect codes (recording any gap to handle in `vein.http`).

- [x] **`P0-4` — Wrapping `layer`s, generated wrapper `needs`/`fails`, and `CancelToken` spike**
  - **Deps:** `P0-1`
  - **Targets:** `cmd/spike/effects_spike_tests.blood`
  - **Scope:** Verify left-to-right wrapping `layer` ordering with `..` forwarding and LIFO teardown, verify a per-route-group static wrapper propagates exact `needs`/`fails` unions (including `shareable` bounds for worker routes), and verify whether `std.tasks.CancelToken` can live inside a struct passed across `WorkerLane` or must travel as a separate parameter.
  - **Done when:** Compiler confirms exact `Context` field layout and middleware wrapper pattern.

- [x] **`P0-5` — `cache.Loading` + `SipHash`, `std.SecureMap.with_key`, `cli.Spec`, `std.Log`/`pkg/log`, `pkg/otel`, and `SseHub` wakeup spike**
  - **Deps:** `P0-1`
  - **Targets:** `cmd/spike/infra_spike_tests.blood`
  - **Scope:** Test `cache.Loading<K, V, E>` `Portable`/`Shareable` bounds using a `std.SipHash.sip_hash(..., key)` pre-hashed key + `std.SecureMap.with_key`, test `cli.Spec` + `cli.sub` + `cli.ErrorStyle.Json` under `provide { std.sys.Stdio.Capture }`, verify `log.Filter` + `log.With` + `log.Ring` + `linear struct std.log.Span` layer stacking, verify `otel.{extract_trace_context, inject_trace_context, SharedBatchProcessor, IdGenerator.seeded}` + non-zero `std.log.SpanContext` conversion, and check whether `http.SseHub.publish` from a `fork` wakes the server promptly via `claim_reactor(..., move wake: OffloadWake)` (`#4078` status check).
  - **Done when:** All six sub-checks pass or produce concrete workaround notes.

- [x] **`P0-6` — Record findings & clean up**
  - **Deps:** `P0-2`, `P0-3`, `P0-4`, `P0-5`
  - **Targets:** `docs/spike-notes.md`, delete `cmd/spike/`
  - **Scope:** Write concise findings (including `Exchange`/`WorkerHandler`/`TestServer` mechanics, `caps` token mappings, `CancelToken` placement, `redirects_to_get` behavior, `std.Log`/`pkg/otel` layer composition, `SseHub` wakeup status) and remove throwaway spike code.
  - **Done when:** `docs/spike-notes.md` exists, `cmd/spike/` is gone, and Phase 1 API shapes are locked.

**Phase 0 Exit Gate:** All 5 mechanics proven or constrained in `docs/spike-notes.md`; clean workspace ready for `vein.core`.

---

## Phase 1 — Core Vertical Slice (MVP Framework)

*Goal: ship a minimal, explicit, strong, testable backend framework built strictly bottom-up (`vein.core` -> `vein.log` -> `vein.trace` -> `vein.http` -> `vein.test` / `vein-cli`) with CRI-safe structured logging, start-to-finish `request_id` + W3C tracing, first-class RFC 10008 HTTP `QUERY`, OpenAPI 3.2, and a working end-to-end sample API.*

### M1.1 — `vein.core` (`pkg/vein/core/`, `caps: []`)

- [x] **`P1-1` — Core manifest, enums & canonical error model**
  - **Deps:** `P0-6`
  - **Targets:** `pkg/vein/core/package.blood`, `pkg/vein/core/op.blood`, `pkg/vein/core/error.blood`
  - **Scope:** Create zero-capability `vein.core` manifest (`caps: []`, `test_caps: []`, zero deps on `http`/`grpc`/`gql`/`sql`/`otel`/`presets`). Define `OpKind`, `ProtocolTag`, `ErrorMode` (`WholeResponse`, `PartialFields`), `FieldViolation`, and `vein.core.Error` (with `path: Vec<str> = []`).
  - **Done when:** `blood check` passes with `caps: []` and zero lexicon lint warnings.

- [x] **`P1-2` — `Context` correlation envelope & pure `ResponseTransform`**
  - **Deps:** `P1-1`, `P0-4`
  - **Targets:** `pkg/vein/core/context.blood`, `pkg/vein/core/transform.blood`
  - **Scope:** Implement `Principal`, `SelectionMask`, opaque `LoaderSlot`, and `vein.core.Context` carrying the full explicit correlation envelope (`request_id`, `trace`, `parent_span_id`, `trace_state`, `baggage`) plus `P0-4` decision on `CancelToken`. Add pure zero-effect `ResponseTransform` trait and helper builders (never claiming effectful middleware).
  - **Done when:** Types compile cleanly with zero host capabilities.

- [x] **`P1-3` — `SchemaIR`, `OpDef` & pure `Registry` introspection with all 6 Phase 3 seams**
  - **Deps:** `P1-1`
  - **Targets:** `pkg/vein/core/schema.blood`, `pkg/vein/core/op.blood`
  - **Scope:** Implement `SchemaIR` with: (1) distinct `InputObject` vs `OutputObject` and explicit list/element nullability (`item_non_null`, `list_non_null`), (2) `doc`, `deprecated`, `args`, `entity_key`, `ScalarKind`, (3) `OpDef` (`kind`, `cost_weight`, `idempotent`), (4) `Context` deadlines/budgets/selection, (5) `Context.loaders`, (6) `ErrorMode` + `Error.path`. Include explicit route/operation `Registry` builders and pure `vein.core.describe_json(reg)` (so `vein map` needs no custom AST parser).
  - **Done when:** Representative REST + QUERY + streaming + nested GraphQL-style schemas construct and serialize cleanly in pure Blood.

- [x] **`P1-4` — `vein.core` VM & property tests**
  - **Deps:** `P1-2`, `P1-3`
  - **Targets:** `pkg/vein/core/core_tests.blood`
  - **Scope:** Unit tests covering error constructors, `Context` correlation/budget defaults, `SchemaIR` validation, `describe_json` output, and `pkg/verify` property tests for invariants (e.g., list nullability combinations, round-trip JSON encoding of `Error`).
  - **Done when:** `blood test --engine vm pkg/vein/core` passes cleanly with zero `HostEffectful` test demotions.

### M1.2 — Bottom-Up `vein.log` -> `vein.trace` -> `vein.http` Core

- [x] **`P1-5` — `vein.log` foundation (transport-free CRI-safe JSONL, Redactor & `AccessRecord`)**
  - **Deps:** `P1-2`, `P1-3`, `P0-5`
  - **Targets:** `pkg/vein/log/package.blood`, `pkg/vein/log/sink.blood`, `pkg/vein/log/redact.blood`, `pkg/vein/log/access.blood`, `pkg/vein/log/log_tests.blood`
  - **Scope:** Build cleanly over `std.Log`, `pkg/log` (`log.Filter.Spec.from_env`, `log.With`, `log.push_jsonl`, `log.Ring`), and `std.Redacted<T>` with explicit `caps: [.Stdio, .Fs, .Env, .Clock, .Scheduler]` and **zero `pkg/http` or `pkg/otel` dependency**:
    - Atomic single-line `Stdout`/`Stderr` JSONL sink (no interleaved lines across `WorkerPool` threads), strict single-line escaping, explicit `OtelJson`/`PrettyDev`/`Auto` format selector, and CRI-safe max line cap (`<= 14 KiB` default, emitting `"truncated": true` safely under K8s CRI's 16 KiB limit).
    - `layer vein.log.Redactor: std.Log needs { std.Log }`: scrubs sensitive keys (`authorization`, `cookie`, `set-cookie`, `x-api-key`, `password`, `token`, `secret`, `refresh_token`, `client_secret`) to `"[REDACTED]"`, strips ANSI/control chars (log-injection defense), and enforces RFC 10008 `QUERY` privacy (never logs raw `QUERY` bodies by default).
    - Explicit env filtering (`VEIN_LOG` / `BLOOD_LOG`).
    - Protocol-agnostic `AccessRecord` + `emit_access(ctx, rec)` (`protocol`, `method`, `route`, `status`, `duration_ms`, `lane`, `request_id`, `trace_id`, `span_id`, `parent_span_id`, `trace_sampled`, `principal`, `query_cache`, `error_code`, `bytes_in`, `bytes_out`), demoting `2xx` probes (`is_probe: true`) to `Debug`/`Trace` and logging non-`2xx` probes at `Warn`/`Error`.
  - **Done when:** `log.Ring` tests prove single-line escaping, 14 KiB truncation, redaction, ANSI stripping, `QUERY` body exclusion, full `request_id`/`trace_id`/`span_id`/`parent_span_id` correlation, and probe demotion.

- [x] **`P1-6` — `vein.trace` foundation (start-to-finish `request_id`, W3C tracing & propagation)**
  - **Deps:** `P1-2`, `P1-5`, `P0-5`
  - **Targets:** `pkg/vein/trace/package.blood`, `pkg/vein/trace/request_id.blood`, `pkg/vein/trace/context.blood`, `pkg/vein/trace/spans.blood`, `pkg/vein/trace/memory.blood`, `pkg/vein/trace/trace_tests.blood`
  - **Scope:** Build cleanly over `pkg/otel` (`extract_trace_context`, `inject_trace_context`, `Span`, `SpanKind`, `IdGenerator`) with explicit `caps: [.Clock, .Random, .Env, .Net, .Scheduler]`:
    - Explicit `RequestIdPolicy` (`TrustIncoming` with strict ASCII & `<= 128`-char validation vs `AlwaysGenerate` for untrusted edges) + collision-resistant `req_<hex>` ID generator (seeded in tests).
    - Extract W3C `traceparent`/`tracestate` + **allowlisted `baggage` keys only**; safe non-zero conversion bridge (`otel.SpanContext` -> `Option<std.log.SpanContext>` via `TraceId.from_u64s` / `SpanId.from_u64` per `v0.0.23` `#4001`); open root `SpanKind.Server` span (`{method} {route_pattern}`) and sync onto `Context`.
    - `vein.trace.in_span(mut ctx, name, kind) { mut child_ctx => ... }` creating linked child spans and restoring parent context on normal exit and `?`/`fail`.
    - `vein.trace.inject_http` / `layer vein.trace.ClientPropagator: http.Client needs { http.Client }` opening `SpanKind.Client` child spans and injecting `X-Request-Id`, `traceparent`, `tracestate`, and allowlisted `baggage` on outgoing HTTP calls.
    - `MemoryCollector` + `otel.IdGenerator.seeded` deterministic test harness.
  - **Done when:** Tests prove unbroken `request_id` + `trace_id` + parent-child span hierarchy, safe handling of zero/invalid trace IDs, rejection of invalid incoming IDs/disallowed baggage, and outbound `http.Client` header injection.

- [x] **`P1-7` — Isolated `http.Exchange` + `shareable http.WorkerHandler` adapter**
  - **Deps:** `P1-5`, `P1-6`, `P0-2`
  - **Targets:** `pkg/vein/http/package.blood`, `pkg/vein/http/adapter.blood`
  - **Scope:** Keep all direct `pkg/http` struct/enum conversions inside `adapter.blood` with explicit `caps`. Define explicit route declaration records (`http.Method`, path, `ExecutionLane`: `Inline` vs `Worker`, `BodyPlan`, `max_body`, accepted media types, middleware group name, `SchemaIR` op ref, `is_probe: bool`). Compile routes via `http.RouterBuilder` with fail-fast `RouteConflict` checks; dispatch `Inline` routes in `http.Exchange.handle` and `Worker` routes via `http.WorkerPool` + `http.WorkerLane` + `http.OffloadGate` -> `shareable service http.WorkerHandler`. Echo `X-Request-Id` (and optional `traceparent`) on every response and emit `vein.log.AccessRecord`.
  - **Done when:** Inline routes never touch `WorkerLane`, blocking `Worker` routes offload cleanly with `shareable` services, every response echoes `X-Request-Id`, and overload returns `503` + `Retry-After`.

- [x] **`P1-8` — RFC 9457 Problem Details, explicit codecs & `QUERY`-aware CORS**
  - **Deps:** `P1-7`
  - **Targets:** `pkg/vein/http/problem.blood`, `pkg/vein/http/codec.blood`, `pkg/vein/http/cors.blood`
  - **Scope:** Map every `vein.core.Error` variant to HTTP status + `http.ProblemDetails` (`application/problem+json`) respecting `http.ProblemPolicy` and embedding `request_id` + `trace_id`. Add explicit media-type codec registry (zero content sniffing). Wrap `http.CorsConfig` with `QUERY` explicitly enabled where routes bind `QUERY` (never relying on `pkg/http`'s default `allow_methods`).
  - **Done when:** All 13 `vein.core.Error` variants map exhaustively and preflight `OPTIONS` includes `QUERY` in `Access-Control-Allow-Methods`.

- [x] **`P1-9` — `BoundServer` TCP + Unix socket runner & structured root errors**
  - **Deps:** `P1-7`, `P1-8`
  - **Targets:** `pkg/vein/http/server.blood`
  - **Scope:** Expose explicit `serve_tcp` and `serve_unix` (`BoundServer.bind_unix` + `run_unix_on_signals`) builders wired to `WorkerPool`, `vein.log`, `vein.trace`, and graceful drain. Always catch startup/runtime failures and emit structured diagnostics (since `v0.0.23` prints only error type names on uncaught `main` failures).
  - **Done when:** Server starts, emits structured startup/request/shutdown logs, echoes `X-Request-Id`, handles `SIGINT`/`SIGTERM` drain, and formats startup failures clearly.

### M1.3 — RFC 10008 HTTP `QUERY` & OpenAPI 3.2

- [x] **`P1-10` — RFC 10008 `QUERY` protocol rules & opt-in `POST` fallback**
  - **Deps:** `P1-8`, `P0-3`
  - **Targets:** `pkg/vein/http/query.blood`
  - **Scope:** Enforce no-sniff `Content-Type` (`400`), unsupported media type (`415` + Structured Field `Accept-Query`), validation errors (`422`), unsatisfiable `Accept` (`406`), `OPTIONS`/`HEAD` advertisement (`Allow` + `Accept-Query`), conditional requests via `http.check_conditions` (`304`), redirect handling respecting `P0-3`, default `Cache-Control: private` (no implicit public caching), and **strictly opt-in** `compat_post_fallback: true` (default `false`) sharing identical body budgets/validation/auth and emitting `Deprecation` + `Sunset`.
  - **Done when:** Every RFC 10008 status/header rule passes table-driven unit tests.

- [x] **`P1-11` — Type-separated `Location` / `Content-Location` opaque handles**
  - **Deps:** `P1-10`
  - **Targets:** `pkg/vein/http/handles.blood`
  - **Scope:** Define `shareable service QueryHandleStore` + bounded `QueryHandleStore.Memory` (`std.SecureMap.with_key`, TTL + max entries). Add `QueryResult.with_equivalent_uri(opaque_id)` (`Location` / `303 See Other`, re-executes query) and `QueryResult.with_snapshot_uri(opaque_id)` (`Content-Location`, static snapshot). Auto-register companion `GET` routes on `http.RouterBuilder` so advertised URIs never return `405`.
  - **Done when:** Opaque IDs never leak raw query filters, expired handles return `404`/`410`, and both companion `GET` flows pass tests.

- [x] **`P1-12` — Canonicalized `SipHash`-keyed `QueryCache` over `cache.Loading`**
  - **Deps:** `P1-10`, `P0-5`
  - **Targets:** `pkg/vein/http/query_cache.blood`
  - **Scope:** Wrap `cache.Loading<K, V, E>` with key `(route_id, siphash_digest)` where `(content_type, accept, canonical_input)` is pre-hashed via `std.SipHash.sip_hash(..., app_sip_key)` after typed parsing (or over raw bytes when `Cache-Control: no-transform` is present) so `cache.Loading`'s unseeded `Eq + Hash` table is immune to HashDoS. Support request coalescing, TTL, and opt-in stale-while-revalidate.
  - **Done when:** Identical queries with different JSON whitespace/key order hit the same cache entry, `no-transform` bypasses canonicalization, HashDoS key pre-hashing is verified, and concurrent requests coalesce.

- [x] **`P1-13` — Pure library OpenAPI 3.2 (primary) & 3.1 exporter** *(superseded by `P1-19`: OpenAPI 3.2-only)*
  - **Deps:** `P1-3`, `P1-10`
  - **Targets:** `pkg/vein/http/openapi.blood`, `pkg/vein/http/http_tests.blood`
  - **Scope:** Implement pure library function `vein.http.openapi(reg, spec)` (plus `check_openapi` helper callable directly inside `<80ms` `blood test` with zero custom AST parser): `--spec 3.2` (default: native `paths.<p>.query`, `Accept-Query`, `Location`, `Content-Location`, RFC 9457 error schemas, `X-Request-Id` response header, deprecated `post` only if opted in) and `--spec 3.1` (explicit flag for external 3.1 tooling: `x-oai-additionalOperations.QUERY`). Output must be deterministic for `--check`.
  - **Done when:** Byte-stable snapshot tests pass for both `3.2` and `3.1` outputs directly inside `blood test`.

### M1.4 — `vein.test`, `cmd/vein-cli` & `SKILL.md`

- [x] **`P1-14` — `vein.test` harness (`log.Ring` & `MemoryCollector` assertions)**
  - **Deps:** `P1-7`, `P1-10`, `P1-11`
  - **Targets:** `pkg/vein/test/package.blood`, `pkg/vein/test/client.blood`, `pkg/vein/test/assertions.blood`, `pkg/vein/test/test_tests.blood`
  - **Scope:** Wrap `http.TestServer` (plus `WorkerHandler` test wiring confirmed in `P0-2`) with `.query(target)` helper (`TestReq.new(.Query, target)`), RFC 10008 assertions (`expect_accept_query`, `expect_problem`, `expect_private_cache`, `expect_location_roundtrip`), `log.Ring` log assertions (`expect_log`, `expect_redacted`), `MemoryCollector` trace assertions (`expect_request_id_chain`, `expect_span_tree`), and non-trapping typed `expect_*?` helpers (`fails { TestFail }`) so resource cleanup `defer`s always run.
  - **Done when:** Tests run socket-free under `blood test` using `Clock.Test`, `QueryHandleStore.Memory`, `log.Ring`, `MemoryCollector`, and `otel.IdGenerator.seeded`.

- [x] **`P1-15` — `vein-cli` core framework & JSON/exit-code contract**
  - **Deps:** `P0-5`, `P1-1`
  - **Targets:** `cmd/vein-cli/package.blood`, `cmd/vein-cli/main.blood`, `cmd/vein-cli/envelope.blood`, `cmd/vein-cli/cli_tests.blood`
  - **Scope:** Build kebab-case app package `vein-cli` (`caps: [.Fs, .Env, .Stdio, .Process, .Clock]`) on `cli.Spec` + `cli.sub`/`cli.sub_aliased` + `cli.ErrorStyle.Json` + `cli.complete`. Enforce non-interactive defaults, versioned `--json` envelope (`schema_version`, `ok`, `command`, `dry_run`, `plan`, `artifacts`, `diagnostics`), `--dry-run` on all mutating commands, exit codes `0/1/2/3`, and account for `std.os.args()[0]` omitting program name. Test in-process under `provide { std.sys.MemFs, std.sys.Stdio.Capture }`.
  - **Done when:** Exit codes, JSON envelopes, and shell completions are all verified by unit tests.

- [x] **`P1-16` — Core `vein-cli` subcommands (library-delegating, zero custom AST parser)**
  - **Deps:** `P1-13`, `P1-15`
  - **Targets:** `cmd/vein-cli/map.blood`, `cmd/vein-cli/gen.blood`, `cmd/vein-cli/openapi.blood`, `cmd/vein-cli/scaffold.blood`, `cmd/vein-cli/doctor.blood`, `cmd/vein-cli/guide.blood`
  - **Scope:** Implement:
    - `vein map` & `vein openapi` (`--spec 3.2|3.1`, `--out`, `--check`): delegate to the workspace's pure `Registry` export entry + `blood --json map --sig`.
    - `vein gen` (explicit, readable, shallow per-route-group static wrapper `.blood` files + `--check` / `--dry-run`).
    - `vein new <name>` (minimal workspace scaffold with explicit `caps`, `blood-lint.json`, `SKILL.md`, `--dry-run`, `--diff`).
    - `vein doctor` (codegen/spec drift, lexicon compliance, `QUERY` CORS hygiene, and **surgical** warnings on unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, or cryptographic `std.crypto` primitives *excluding* `SipKey` & `Secret`/`SecretBytes`).
    - `vein guide [topic]` (`core`, `http-query`, `logging`, `tracing`, `middleware`, `testing`, `deploy`, `traps`).
    - Reserved `vein db` stub printing clear message that SQL stack is deferred.
  - **Done when:** Every command passes `MemFs`/`Stdio.Capture` tests with `--json`, `SipKey` causes zero false positives in `doctor`, and drift `--check` exits `2`.

- [x] **`P1-17` — Compact `skills/vein/SKILL.md`**
  - **Deps:** `P1-16`
  - **Targets:** `skills/vein/SKILL.md`
  - **Scope:** Write `<= ~250`-line agent skill synced to latest Blood (`0.0.23`), including "Write This / Not" table (`std.Log`/`vein.log` instead of raw prints/`dbg()`, `vein.trace.ClientPropagator` instead of bare `http.Client`, `SipHash` pre-hash for `cache.Loading`/`ratelimit.KeyedLimiter`, explicit `caps` on every `package.blood`), fast inner loop (`blood test` -> `vein gen --check && vein openapi --check` -> `blood --json check && blood lint && blood build`), and `blood map --sig 'vein.*'` guidance.
  - **Done when:** File is `<= 250` lines and matches every implemented Phase 1 symbol verbatim.

### M1.5 — End-to-End Vertical Slice

- [x] **`P1-18` — `examples/notes-api` vertical slice**
  - **Deps:** `P1-14`, `P1-16`, `P1-17`
  - **Targets:** `examples/notes-api/`
  - **Scope:** Build a realistic in-memory notes API exercising `GET`, `POST`, `QUERY` (with `Location` + `Content-Location` + `QueryCache` + opt-in `compat_post_fallback`), explicit `Inline` health probe + `Worker` domain routes (`shareable` store service), a **full end-to-end correlation chain** (inbound `X-Request-Id`/`traceparent` -> `WorkerLane` -> `in_span` child span -> outbound mock `http.Client` via `ClientPropagator` -> echoed `X-Request-Id` -> redacted `vein.log` wide-event access log + `MemoryCollector` span tree), generated route-group auth/logging middleware, OpenAPI 3.2/3.1 export, and live `curl -X QUERY` test over `BoundServer.bind_unix` behind Caddy (or local Unix proxy).
  - **Done when:** Full integration run passes with zero warnings, verified end-to-end `request_id`/trace chain, and zero drift.

### M1.6 — Phase 1 Refinement (Pre-Phase 2)

*Goal: simplify to OpenAPI 3.2-only, reduce consumer app test boilerplate via a single-call `vein.test` harness, and clear remaining Phase 1 lint findings before starting Phase 2.*

- [x] **`P1-19` — OpenAPI 3.2-only simplification**
  - **Deps:** `P1-18`
  - **Targets:** `pkg/vein/http/openapi.blood`, `pkg/vein/http/http_tests.blood`, `cmd/vein-cli/openapi.blood`, `cmd/vein-cli/cli_tests.blood`, `examples/notes-api/main.blood`, `examples/notes-api/notes_tests.blood`, `skills/vein/SKILL.md`
  - **Scope:** Remove `OpenApiSpec.V3_1`, `--spec 3.1`, and `x-oai-additionalOperations.QUERY` branching (aligned with latest-only / zero back-compat). Simplify library API to `vein.http.openapi(reg)` and `vein.http.check_openapi(reg, committed)`, and CLI to `vein openapi [--out] [--check] [--dry-run] [--json]`.
  - **Done when:** All tests, `vein openapi --check`, and `blood check` pass with zero OpenAPI 3.1 code left.

- [x] **`P1-20` — Consumer `vein.test` ergonomic harness (`Harness` / `with_app`)**
  - **Deps:** `P1-14`, `P1-18`
  - **Targets:** `pkg/vein/test/harness.blood`, `pkg/vein/test/test_tests.blood`, `examples/notes-api/notes_tests.blood`, `skills/vein/SKILL.md`
  - **Scope:** Encapsulate `Clock.Test`, `log.Ring`, `vein.log.Redactor`, `MemoryCollector`, seeded `Tracer`, `TestExchange`, and deterministic linear handle teardown into a single consumer-facing harness (`vein.test.with_app(...)` / `Harness`), keeping `vein.test` strictly in `test_deps`. Refactor `examples/notes-api/notes_tests.blood` to use it and drop the ~35-line manual setup/teardown boilerplate down to ~5 lines.
  - **Done when:** `vein.test` self-tests and `examples/notes-api` tests pass with concise consumer setup and zero leaked linear handles.

- [x] **`P1-21` — Zero-warning `blood lint` cleanup**
  - **Deps:** `P1-19`, `P1-20`
  - **Targets:** `pkg/vein/*`, `cmd/vein-cli/`, `examples/notes-api/`
  - **Scope:** Resolve remaining Phase 1 `empty_catch_swallow`, `silent_try_discard`, `unused_needs`, `conditional_assert`, and `needless_clone` lint warnings/advices.
  - **Done when:** `blood lint` exits `0` cleanly across the entire workspace with zero warnings.

**Phase 1 Exit Gate:**
```sh
blood test                                   # all packages + examples pass
vein gen --check && vein openapi --check     # zero codegen/spec drift
blood --json check && blood lint             # zero type/ownership/lexicon errors
blood build                                  # vein-cli + notes-api binaries build
```

---

## Phase 2 — Production Ergonomics, K8s Hardening & Presets

*Goal: harden `vein.log` and `vein.trace` for real Kubernetes deployments and add optional, zero-pollution production batteries, ejectable recipes, proxy/K8s blueprints, strict checks, and performance guardrails.*

### M2.1 — K8s Production Logging/Tracing Hardening & `vein.presets`

- [ ] **`P2-1` — Config preset over `pkg/config`**
  - **Deps:** `P1-21`
  - **Targets:** `pkg/vein/presets/package.blood`, `pkg/vein/presets/config.blood`
  - **Scope:** Typed `@derive(config.Config)` server settings with explicit `caps` (listen TCP/Unix path, worker count, offload cap, body budgets, CORS origins, `QueryCache` TTL, logger profile/level/CRI cap/queue size, `RequestIdPolicy`, baggage allowlist, OTLP sampler/endpoint, redaction, origin tracking).
  - **Done when:** Unit tests verify TOML + `.env` + env override precedence and secret redaction.

- [ ] **`P2-2` — `vein.log` K8s production hardening**
  - **Deps:** `P2-1`, `P1-5`
  - **Targets:** `pkg/vein/log/k8s.blood`, `pkg/vein/log/async.blood`, `pkg/vein/log/sampler.blood`, `pkg/vein/log/log_tests.blood`
  - **Scope:** Implement the full K8s-grade logging layer over `std.Log` + `pkg/log`:
    - **Non-blocking bounded async writer** over a bounded `std.sync.Channel` so a stalled containerd/kubelet log pipe never blocks HTTP workers. Priority drop policy sheds `Trace`/`Debug` first while preserving `Warn`/`Error`, emits `vein_log_dropped_total` metric, and performs a bounded flush during `SIGTERM` graceful drain.
    - **Explicit Downward API enrichment** (`vein.log.k8s_resource_from_env()`): maps `POD_NAME`, `POD_NAMESPACE`, `NODE_NAME`, `CONTAINER_NAME`, `service.name`, `service.version`, and `deployment.environment` via `log.With(...)`.
    - **Explicit `SchemaProfile`:** `OtelJson` (default), `GcpJson` (`severity`, `message`, `logging.googleapis.com/trace`, `logging.googleapis.com/spanId`, `logging.googleapis.com/trace_sampled` for GKE Cloud Logging -> Cloud Trace deep links), `PrettyDev`.
    - **Burst sampling:** per-`(target, msg)` (`SipHash`-keyed) rate limiter emitting `suppressed_count` summaries during error storms.
    - **Dynamic runtime level reload:** `Atomic<u8>` override (via `SIGHUP` or explicit admin hook) with optional automatic TTL revert.
    - **Dual-sink OTLP composition:** clean `provide` stacking with `pkg/log.otlp`.
  - **Done when:** Tests verify stalled-sink non-blocking priority drops, `SIGTERM` drain flush, Downward API field mapping, `GcpJson` Cloud Trace fields, burst `suppressed_count`, and dynamic level revert.

- [ ] **`P2-3` — `vein.trace` K8s production hardening**
  - **Deps:** `P2-1`, `P1-6`, `P2-2`
  - **Targets:** `pkg/vein/trace/k8s.blood`, `pkg/vein/trace/trace_tests.blood`
  - **Scope:** Build K8s-ready distributed tracing over `pkg/otel`:
    - Non-blocking `otel.SharedBatchProcessor` + `otel.OtlpHttpExporter` (`OtlpProtocol.Protobuf`, `Compression.Gzip`, `otel.OtlpHttpConfig.from_env()`).
    - Merged K8s Downward API + `otel.resource_from_env()` resource attributes.
    - `otel.Sampler.parent_based` + explicit K8s probe unsampling (`/healthz`, `/readyz`, `/metrics` skipped unless error or debug override).
    - `vein_trace_dropped_spans_total` metric via `pkg/metrics`.
    - **Ordered `SIGTERM` graceful drain:** stop accepting HTTP -> drain in-flight workers -> `otel.OtlpHttpExporter.flush_shared_all` -> flush `vein.log` async writer.
  - **Done when:** Tests verify probe unsampling, parent-based sampling, dropped-span counter increments, and ordered flush ensuring zero lost tail spans/logs on shutdown.

- [ ] **`P2-4` — Observability preset bundle**
  - **Deps:** `P2-2`, `P2-3`
  - **Targets:** `pkg/vein/presets/observability.blood`
  - **Scope:** Root-wired `provide` bundle combining `vein.log` (K8s async sink + `Redactor` + Downward API + `SchemaProfile`), `vein.trace` (`SharedBatchProcessor` + `OtlpHttpExporter` + `ClientPropagator` + probe unsampling), `pkg/log.otlp`, and `pkg/metrics` (request/latency/overload/`vein_log_dropped_total`/`vein_trace_dropped_spans_total`).
  - **Done when:** Loopback test captures correlated JSONL wide-event log + trace span tree + incremented metrics.

- [ ] **`P2-5` — Resilience & security preset bundle (`SipHash`-keyed rate limiting)**
  - **Deps:** `P2-1`
  - **Targets:** `pkg/vein/presets/resilience.blood`
  - **Scope:** Composable `provide` bundle wiring `pkg/ratelimit` (pre-hashing untrusted client keys via `std.SipHash.sip_hash(..., app_sip_key)` before `ratelimit.KeyedLimiter` to prevent HashDoS), `http.OffloadGate` defaults, signal-driven ordered graceful drain (HTTP drain -> `vein.trace` flush -> `vein.log` flush), and strict RFC 10008 `QUERY` CORS/body-budget defaults.
  - **Done when:** Tests verify `SipHash`-keyed rate limiting (`429` + `Retry-After`), overload shedding (`503`), and clean ordered drain.

### M2.2 — Ejectable Recipes, Blueprints & Hardening

- [ ] **`P2-6` — `vein add` recipe engine + core recipes**
  - **Deps:** `P2-5`
  - **Targets:** `cmd/vein-cli/scaffold.blood`, `recipes/`
  - **Scope:** Implement `vein add <recipe> [--dry-run] [--diff] [--force] [--json]`. Ship owned `.blood` recipes with sibling `*_tests.blood`:
    - `health-probes` (`/healthz`, `/readyz` wired to `ServerHandle.is_ready`, probe-demoted & unsampled)
    - `idempotency-store` (storage-agnostic `shareable service` + in-memory layer)
    - `keyset-pagination` (cursor encode/decode helpers)
    - `audit-sink` (structured audit event `shareable service` + layer carrying `request_id`/`trace_id`)
    - `proxy-auth` (trusted reverse-proxy header extractor, explicitly warning against unaudited `pkg/jwt`)
  - **Done when:** Each recipe ejects cleanly, passes `--diff`/`--dry-run` checks, and passes its own `blood test`.

- [ ] **`P2-7` — `production-proxy` + K8s `Deployment` blueprint & git-URL templates**
  - **Deps:** `P2-6`, `P2-4`
  - **Targets:** `templates/production-proxy/`, `cmd/vein-cli/scaffold.blood`
  - **Scope:** Add `vein new <app> --preset production-proxy` and `--preset <git-url>` support. Include explicit `caps`/`grants`, Caddy, Envoy `v1.40+`, and nginx reference configs (forwarding `X-Request-Id` & `traceparent`, explicitly documenting nginx `proxy_cache_methods`/`limit_except` `QUERY` limits), Unix-socket wiring, a reference **Kubernetes `Deployment` manifest snippet** (Downward API + `OTEL_*` env vars, `terminationGracePeriodSeconds`, liveness/readiness probes, ordered drain), and CI template caching `BLOOD_DB` (not `.blood/`).
  - **Done when:** Fresh scaffolded project passes `blood test && blood check && blood lint && blood build`.

- [ ] **`P2-8` — `vein doctor --strict` & hot-path `@budget` / `blood bench` gates**
  - **Deps:** `P2-7`
  - **Targets:** `cmd/vein-cli/doctor.blood`, `pkg/vein/http/bench_tests.blood`
  - **Scope:** Make `--strict` fail on: missing explicit `caps` in any workspace `package.blood`; unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, or cryptographic `std.crypto` primitives (*excluding* `SipKey` & `Secret`/`SecretBytes`) in production deps; unseeded `std.Map` or unhashed `cache.Loading`/`ratelimit.KeyedLimiter` on untrusted keys; raw `std.os.print`/`Stdio.write_out` or `dbg()` in server handlers; missing `vein.log.Redactor` or non-blocking K8s sink in production presets; outbound `http.Client` calls missing `ClientPropagator`; missing `QUERY` CORS allowlist; or codegen/spec drift. Add `@budget(max_heap_allocs: 0)` wrapper tests and `blood bench` baselines for hot pure routing/header paths.
  - **Done when:** `vein doctor --strict` catches seeded negative cases (with zero `SipKey` false positives) and hot-path allocation budgets pass.

**Phase 2 Exit Gate:** Fresh `vein new --preset production-proxy` + `vein add` smoke test passes `blood test`, `vein doctor --strict`, `blood check && blood lint`, `blood build`, ordered `SIGTERM` trace+log flush verification, and `@budget` regression tests.

---

## Phase 3 — Peer Protocols (`vein.grpc` & Code-First `vein.gql`)

*Goal: prove `vein.core`'s protocol-agnostic architecture by attaching gRPC and code-first GraphQL with zero changes to domain handlers and unbroken `request_id`/trace chains.*

### M3.1 — `vein.grpc` (`pkg/vein/grpc/`)

- [ ] **`P3-1` — Proto3 generator & 17-code error mapping**
  - **Deps:** `P2-8`
  - **Targets:** `pkg/vein/grpc/package.blood`, `pkg/vein/grpc/errors.blood`, `cmd/vein-cli/gen_proto.blood`
  - **Scope:** Project `vein.core.SchemaIR` to Proto3 (`vein gen proto --check`) and map `vein.core.Error` variants 1:1 onto gRPC canonical status codes.
  - **Done when:** Proto output is deterministic and all error variants map exhaustively.

- [ ] **`P3-2` — `pkg/grpc` server adapter & metadata trace propagation**
  - **Deps:** `P3-1`
  - **Targets:** `pkg/vein/grpc/adapter.blood`, `pkg/vein/grpc/grpc_tests.blood`
  - **Scope:** Adapt `vein.core` ops/middleware onto `grpc.serve_reactor` / `grpc.serve_unary_reactor`, `grpc.Metadata`, and `grpc.EnvelopeLimits`. Extract/inject `x-request-id`, `traceparent`, `tracestate`, and allowlisted `baggage` over `grpc.Metadata`, and emit correlated `vein.log.AccessRecord` logs.
  - **Done when:** Loopback/client tests pass unary + streaming + deadline + error-status + trace-metadata round-trips.

- [ ] **`P3-3` — Dual HTTP + gRPC example**
  - **Deps:** `P3-2`
  - **Targets:** `examples/dual-protocol/`
  - **Scope:** Run the exact same domain ops & `needs` services simultaneously over `vein.http` (including `QUERY`) and `vein.grpc`, plus an HTTP -> gRPC call verifying one unbroken `request_id` + `trace_id` across both services.
  - **Done when:** Both transports return consistent data, mapped errors, correlated logs, and connected span trees.

### M3.2 — Code-First `vein.gql` (`pkg/vein/gql/`)

- [ ] **`P3-4` — Deterministic SDL export & query depth/cost budgets**
  - **Deps:** `P2-8`
  - **Targets:** `pkg/vein/gql/package.blood`, `pkg/vein/gql/sdl.blood`, `pkg/vein/gql/budget.blood`, `cmd/vein-cli/gen_gql.blood`
  - **Scope:** Export `schema.graphql` from `SchemaIR` (`vein gen sdl --check`) honoring `InputObject`/`OutputObject`, list/element nullability, `doc`, `deprecated`, and custom scalars. Enforce `max_depth` and `max_cost` limits before execution.
  - **Done when:** SDL snapshots are deterministic and over-budget queries fail cleanly with `vein.core.Error`.

- [ ] **`P3-5` — Static per-type enum dispatchers & `PartialFields` errors**
  - **Deps:** `P3-4`
  - **Targets:** `pkg/vein/gql/dispatch.blood`, `cmd/vein-cli/gen_gql.blood`
  - **Scope:** Generate closed `@derive(Copy, Eq)` `GqlTypeId`/`GqlFieldId` enums, `std.crypto.SipKey`-seeded `std.SecureMap<str, GqlFieldId>` field lookup tables, shallow per-type `dispatch_<Type>_field(...)` functions, per-operation `vein.trace` spans + `vein.log.AccessRecord`, and `PartialFields` error formatting using `Error.path` + `request_id`/`trace_id`.
  - **Done when:** Multi-type nested queries resolve with partial errors preserving valid sibling fields and emitting operation spans.

- [ ] **`P3-6` — Closure-free, effect-clean `BatchFetcher` DataLoaders**
  - **Deps:** `P3-5`
  - **Targets:** `pkg/vein/gql/loader.blood`, `pkg/vein/gql/loader_tests.blood`
  - **Scope:** Implement `BatchFetcher<K: Eq + std.SipHash, V>` (`fetcher: Self`, no hardcoded SQL driver) with **breadth-first level batching** (default, deterministic under `--engine vm`) and optional **scoped linear channel-actor batching** (`scope` + `std.sync.Channel` + `defer` `Sink` release). Emit a `vein.trace` child span per `fetch_batch` call linked to the request's `request_id` and `trace_id`.
  - **Done when:** N+1 regression test verifies 50 parents trigger exactly 1 `fetch_batch` call with aligned results and 1 correlated batch child span.

- [ ] **`P3-7` — Subscriptions (`graphql-sse` first, opt-in `graphql-ws`)**
  - **Deps:** `P3-5`, `P0-5`
  - **Targets:** `pkg/vein/gql/sse.blood`, `pkg/vein/gql/ws.blood`
  - **Scope:** Ship `graphql-sse` over `http.SseHub` (verifying prompt cross-task wakeup via `claim_reactor`). Optionally add `graphql-ws` by building a minimal server-side WebSocket frame codec over `http.DetachedConn` (since `pkg/http` only ships `WsClient`/`WsConn`).
  - **Done when:** Concurrent subscription publish/disconnect tests pass cleanly without leaking handles.

- [ ] **`P3-8` — Direct `std.meta` `@derive` migration (when upstream stabilizes)**
  - **Deps:** `P3-5`
  - **Targets:** `pkg/vein/core/`, `pkg/vein/gql/`, `pkg/vein/http/`
  - **Scope:** Adopt native `std.meta` `@derive` directly and delete superseded descriptor boilerplate with **zero back-compat shims**.
  - **Done when:** All examples and tests pass on the latest Blood release with reduced boilerplate.

**Phase 3 Exit Gate:** Dual HTTP + gRPC + GraphQL example passes `blood test`, `vein gen --check`, `vein openapi --check`, `vein gen proto --check`, `vein gen sdl --check`, `blood check && blood lint`, and `blood build`.

---

## Deferred Track — Standalone SQL Stack (`marrow.*`)

Intentionally **out of scope** for this roadmap. Track separately once **Phase 1 (M1.5)** is proven:
- `marrow.schema`, `marrow.query`, `marrow.migrate` (+ standalone `marrow-cli`), `marrow.driver`, `marrow.sqlite`, `marrow.pg`, `marrow.test` (Testcontainers), future `marrow.mysql`.
- **Integration handoff points already reserved in `vein`:**
  1. `vein db ...` subcommand slot in `vein-cli` (embeds `marrow.migrate.cli`).
  2. `vein.core.Context.loaders: Option<LoaderSlot>` (request-scoped DataLoader / tx handle).
  3. Zero SQL deps inside `vein.core`, `vein.log`, `vein.trace`, `vein.http`, `vein.test`, `vein-cli`.

---

## Continuous Latest-Blood Upgrade Playbook

Because Blood and `vein` are pre-alpha with **zero backward compatibility**, run this 4-step loop whenever a new Blood release lands:

1. **Bump:** Run `blood update` and read `~/.blood/toolchains/<new>/share/migrations/UPGRADE.md` and `api-diff.txt`.
2. **Refactor directly:** Update `pkg/vein/http/adapter.blood` and any affected callers cleanly — delete obsolete code rather than adding shims or `#cfg` branches.
3. **Sync docs:** Update `skills/vein/SKILL.md` and `vein guide` cards for any changed Blood idioms or signatures.
4. **Verify:**
   ```sh
   blood test && vein gen --check && vein openapi --check && blood --json check && blood lint && blood build
   ```
