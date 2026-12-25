# Vein: Validated Architecture & Implementation Plan (Blood v0.0.23)

> **Scope:** Backend framework plan (`vein.*`) validated directly against the local **`blood 0.0.23` (`#d1b78d0b`, store vintage `#ce5d0f30`)** toolchain, `std.sig`, `pkg.sig`, `UPGRADE.md`, and official `blood guide` / `references/*.md` docs.
>
> **Execution Tracker:** [ROADMAP.md](./ROADMAP.md) (phases, milestones, task IDs, dependencies, and exit gates).
>
> **Deferred:** SQL schema DSL, SQL query builder, SQL migrations, and Testcontainers (`marrow.*`) are intentionally **deferred for a separate plan**. Only the minimal database-agnostic boundary is documented here so `vein` never couples to a SQL layer.

---

## Executive Verdict

The original Gemini Deep Research blueprint (*"Vein and Marrow"*) gets the big architectural instincts right:
1. **Protocol-agnostic core** (`vein.core` with zero HTTP/gRPC/GraphQL/SQL dependencies).
2. **Closed static dispatch instead of `dyn`/stored closures** (matching Blood's type system).
3. **Two-tier context split** (infrastructure services wired once at `main`/`test` via `needs`/`provide`; per-request state passed explicitly via `mut ctx`).
4. **First-class RFC 10008 HTTP `QUERY` + OpenAPI 3.2 (latest only)** with realistic late-2026 middlebox defaults (`Cache-Control: private`, opaque `Location`/`Content-Location` handles, optional `POST` fallback).
5. **Agent-first CLI contracts** (non-interactive, `--json`, `--dry-run`, `--check`, deterministic exit codes, compact `SKILL.md`).
6. **Mandatory external TLS termination** while first-party crypto/TLS packages (`std.crypto`, `pkg/tls`, `pkg/jwt`, etc.) remain unaudited.

However, validating the proposal against live **`blood 0.0.23`** exposes **four material problems** that would cause wasted work, compile failures, runtime stalls, or lint violations if implemented as originally written:
1. **It proposes rebuilding large parts of `pkg/http`, `pkg/cache`, `pkg/config`, `pkg/log`, and `cli`.** On `v0.0.23`, `http.Method.Query`, `http.RouterBuilder`, `http.Exchange`, `http.WorkerPool`/`OffloadGate`, `http.BoundServer.bind_unix`, `http.ProblemDetails`, `http.CorsConfig`, `http.TraceContext`, `http.TestServer`, `cache.Loading`, `cli.sub`, and `std.sys.Unix` **already exist**.
2. **Several core Blood designs fail to compile or stall the reactor:** a pure `Interceptor` trait cannot hold effects (Blood traits are not effect-polymorphic); mounting `vein.http` on `http.App` blocks the single-threaded reactor during I/O; and the `BatchFetcher` trait snippet uses invalid `self` syntax, wrong map trait bounds (`Hash` instead of `SipHash`), and hardcodes a SQL driver.
3. **Naming violates the Blood Lexicon (`blood-lint.json` `{"lexicon": true}`):** `CallCtx` should be `Context`, `AppError` should be `Error`, and `HttpMethod` stutters.
4. **`v0.0.22` assumptions are already stale on `v0.0.23`:** `std.sys.Unix` exists, workspace caches moved out of `.blood/`, `OLDEST_CHECKOUT_PIN` is `0.0.23`, `pkg/core` is actually `blood_core`, and `http.SseHub` now has `claim_reactor(..., move wake: OffloadWake)`.

**Revised strategy:** Build a **thin, composable framework layer over Blood `v0.0.23`'s real primitives** (`http.Exchange` + `http.WorkerPool` + `http.RouterBuilder` + `cache.Loading` + `cli.Spec`), owning only what first-party packages do not provide: protocol-agnostic `SchemaIR`/operations, effect-safe middleware composition, complete RFC 10008 `QUERY` semantics, OpenAPI 3.2 generation, agent-first CLI/scaffolding, and future peer protocol codegen (`vein.grpc`, `vein.gql`).

---

## Core Design Principles

These three non-negotiable engineering principles govern every API, code generator, CLI contract, and upgrade decision in `vein`:

1. **Track Latest Blood — Zero Backward Compatibility:**
   - Both Blood and `vein` are pre-alpha. We **always bump directly to the latest Blood release (`blood update`)** and refactor cleanly with **no backward-compatibility shims, multi-version branches, deprecated aliases, or legacy fallbacks**.
   - When Blood introduces a better idiom or breaks an API, migrate straight to it and delete the old code. Keep upstream touchpoints isolated (e.g., `pkg/vein/http/adapter.blood`) so bumps stay fast and mechanical.
2. **Explicit Over Implicit:**
   - No magic route discovery, no hidden global state, no silent content-type sniffing, no implicit `POST` fallback, no implicit public caching, no hidden reactor-vs-worker thread switching, and no opaque macro magic.
   - Every route explicitly declares its `http.Method`, path, execution lane (`Inline` vs `Worker`), `BodyPlan` / body budget, accepted media types, middleware group, and `SchemaIR` contract.
   - Every handler explicitly declares its `needs { ... }` and `fails { ... }`.
   - Generated code (`vein gen`) is explicit, readable, committed `.blood` source drift-checked via `--check`.
3. **Strong, Extendable, Testable Architecture:**
   - **Strong:** Lean on Blood's type, effect, and ownership system for compile-time invariants — exhaustive enums, `linear` handles, compile-time `RouteConflict` checks, zero-cap `vein.core`, `std.SecureMap` for untrusted keys, `.check(...)` validation at wire boundaries, and `@budget` guards on hot paths.
   - **Extendable:** Provide open Blood-native extension seams without `dyn` or inheritance — protocol adapters over `vein.core` (`http`, future `grpc`, `gql`), open `service`/`layer` seams (`QueryHandleStore`, auth, cache, metrics, future DBs), explicit codec/media-type registry, explicit per-route middleware pipelines, and opt-in `vein.presets` / ejectable `vein add` recipes.
   - **Testable:** Fast, deterministic in-process tests at every tier — pure VM-compatible `vein.core` tests (plus `pkg/verify` property/model tests), socket-free `vein.http` tests via `http.TestServer` + `vein.test` + `Clock.Test`/`QueryHandleStore.Memory`, in-process `vein-cli` tests via `MemFs` + `Stdio.Capture`, and real `BoundServer` (TCP + `std.sys.Unix`) integration gates.

---

## 1. Validation Scorecard (Original Proposal vs. Live Blood v0.0.23)

### 1.1 Validated Strengths (Keep)

| Decision | Verification Status | Why It Holds on Blood v0.0.23 |
|---|---|---|
| Dual independent roots (`vein.*` now, `marrow.*` later) | **Keep** | Zero collision with existing packages (`blood_core`, `http`, `sql`, `pg`, `bsqlite`, `grpc`, `proto`, `graph`, `config`, `log`, `pool`, `cache`, `otel`, `metrics`, `verify`, `kv`, `jwt`, `mcp`, `ratelimit`, `schedule`, `time`) and starter `app`. Short dot paths save agent context tokens. |
| Zero-capability `vein.core` (`caps: []`) | **Keep** | Matches `blood guide packages` capability isolation guidance; keeps domain logic pure and VM-testable. |
| Static dispatch + no stored capturing closures | **Keep** | Confirmed: no `dyn`, no associated types, no generic trait methods; storing capturing closures fails `second_class_closure` / `unsupported:closure` (only non-capturing, needs-free, fails-free `fn(T) -> R` can be stored). |
| Root-bound `provide` + explicit per-request context | **Keep** | Confirmed: helpers cannot conjure host capabilities (`service_wiring`); `layer` cannot capture `mut` borrows (`layer_captures_borrow`). |
| RFC 10008 `QUERY` caching/proxy defaults | **Keep** | External proxies/CDNs still lack reliable body-keyed shared caching; defaulting to `Cache-Control: private`, in-process canonical caching, opaque `Location`/`Content-Location` handles, and optional `POST` fallback is sound. |
| External TLS termination boundary | **Keep** | Confirmed in `v0.0.23` `UPGRADE.md` and `SKILL.md`: `std.crypto`, BLAKE3, `pkg/bls`, `pkg/jwt`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `pkg/tls`, `pkg/tls/io`, and `pkg/http/tls` remain unaudited and **not for production**. |
| Shallow per-type generated dispatchers for future GraphQL | **Keep** | Avoids deep flat-function resolve limits and preserves store-backed incremental per-definition caching. |
| `std.SecureMap` for untrusted network keys | **Keep** | Confirmed: `std.Map`, `std.Set`, and `std.OrderedMap` are unseeded and vulnerable to HashDoS; `std.SecureMap<K, V>` uses keyed SipHash-1-3. |

### 1.2 Already Provided by Blood v0.0.23 (Reuse, Do Not Rebuild)

| Proposed in Report | Already Exists in Blood v0.0.23 | Evidence & Nuance |
|---|---|---|
| Custom `HttpMethod` enum because `pkg/http` `QUERY` was unverified | `enum http.Method { Get, Head, Post, Put, Delete, Patch, Options, Connect, Trace, Query }` | Also has `trait http.query`, `http.Method.is_idempotent`, `http.redirects_to_get`, and `http.parse_method`. |
| Custom router / host router | `http.RouterBuilder`, `http.Router`, `http.HostRouterBuilder`, `http.RouteConflict`, `http.RoutePolicy`, `http.BodyPlan` | Compiled radix-trie router with conflict/backtrack checks and per-route `BodyPlan` (`Discard`, `Buffer`, `Spool`, `Pipe`, `Worker`). |
| Loopback test harness | `http.TestServer`, `http.TestReq`, `http.TestRes`, `http.call_req`, `http.call_exchange`, `http.Call.Loopback` | Note: `TestReq` has `.get`/`.post`/`.put`/`.patch`/`.delete`/`.head`/`.options` — no `.query()` helper yet; wrap `TestReq.new(.Query, target)`. |
| RFC 9457 Problem Details | `http.ProblemDetails`, `http.Problem`, `http.ProblemPolicy.{Redact, IncludeDetails}`, `http.PROBLEM_MEDIA_TYPE` | Reuse directly; wrap with `vein.core.Error` mapping and `extensions` support if needed. |
| CORS helpers | `http.CorsConfig`, `http.cors_preflight`, `http.apply_cors` | **Caveat:** default `allow_methods` is `"GET, POST, PUT, PATCH, DELETE, OPTIONS"` — **omits `QUERY`**. `vein.http` must override it explicitly. |
| Tracing / OTLP / structured logs | `pkg/otel` (`SharedBatchProcessor`, `OtlpHttpExporter`, W3C `traceparent`/`tracestate`/`Baggage`, `Sampler`), `http.TraceContext`, `pkg/log`, `pkg/log.otlp` | `pkg/otel` ships full W3C propagation, sampling, and `Protobuf`+`Gzip` batch export; `log.otlp` exports logs+spans with `std.Redacted<str>` headers. |
| Config loading | `pkg/config` (`@derive(config.Config)`, TOML + `.env` + env + origins + redaction) | Use in `vein.presets` rather than reinventing. |
| In-process `QueryCache` | `pkg/cache` (`cache.Cache<K, V>` & `cache.Loading<K, V, E>`) | `cache.Loading` is already `Shared`, thread-safe, request-coalescing, with TTL, stale-while-revalidate, negative caching, and background refresh. |
| Signal shutdown, Unix sockets, `io_uring` | `http.BoundServer` (`bind`, `bind_unix`, `run_on_signals`, `run_unix_on_signals`, `ServerHandle`), `http.try_serve_router_uring` | `std.sys.Unix` (`listen`, `connect`, `accept`, `pair`, `peer`) is already inside `std.sys.Host`. |
| Conditional requests | `http.check_conditions`, `http.file_etag`, `http.parse_byte_range` | Reuse for `ETag` / `If-None-Match` / `If-Modified-Since` -> `304 Not Modified`. |
| CLI subcommands, JSON errors, completions | `cli.Spec`, `cli.sub`, `cli.sub_aliased`, `cli.default_sub`, `cli.ErrorStyle.Json`, `cli.complete` | Supports `Bash`, `Zsh`, `Fish` completions and structured JSON error rendering out of the box. |

### 1.3 Real Gaps in Blood v0.0.23 (`vein` Must Own These)

| Gap in `pkg/http` / `std` | Impact on `vein` | Plan |
|---|---|---|
| `http.Method` is closed (10 variants); `http.parse_method` fails `http.Rejected` on unknown verbs | `HttpMethod.Custom { verb: str }` **cannot run on `pkg/http`**. | Drop arbitrary `.Custom` verbs in Phase 1; use `http.Method` directly. Revisit only if upstream `pkg/http` adds an extension variant. |
| No general cleartext HTTP/2 (`h2c`) `Exchange` server | `BoundServer` / `Reactor` serves HTTP/1.1 (+ Linux `io_uring`); `H2Socket` is used by `accept_tls` and `pkg/grpc`. `http.h3.Server` exists over QUIC. | Terminate TLS + HTTP/2/HTTP/3 at Caddy/Envoy/nginx and forward HTTP/1.1 over local TCP or `std.sys.Unix` socket to `vein.http`. |
| No server-side WebSocket frame codec | `pkg/http` has `WsClient`/`WsConn` only; server exposes `RouteKind.Upgrade` -> `UpgradeDetach` -> linear `DetachedConn`. | Relevant only for future `graphql-ws`; `graphql-sse` works natively without it. |
| No RFC 10008 `QUERY` semantics beyond verb parsing | No `Accept-Query` `415`/`OPTIONS`/`HEAD`, no strict `Content-Type` no-sniff `400`, no `Location` vs `Content-Location` handle store + companion `GET`, no canonical query cache, no `POST` fallback with `Deprecation`/`Sunset`. | **Core differentiator of `vein.http`.** |
| Basic OpenAPI only | `http.ApiContract.openapi()` / `http.openapi()` do not target OpenAPI 3.2 `paths.<p>.query`, RFC 9457 error schemas, or GraphQL-compatible `SchemaIR`. | Build `vein.http.openapi` exporter directly from `vein.core.SchemaIR` (OpenAPI 3.2 only). |
| `http.TestReq` has no `.query()` helper | Minor friction in tests. | Add `vein.test.query(target)` wrapper over `http.TestReq.new(.Query, target)`. |
| `http.SseHub` wakeup bug (`#4078` in `v0.0.22`) | In `v0.0.23`, `SseHub.claim_reactor(_reactor_id, move wake: OffloadWake)` exists (supporting `Waker` and `UringWake`). | Verify cross-task wakeup behavior directly in a targeted test before relying on `SseHub` for `vein.gql` subscriptions. |

### 1.4 Compile-Breaking / Runtime-Hazard Flaws Fixed from Original Report

1. **Pure `Interceptor` trait fails for real middleware:** Blood traits are **not effect-polymorphic**. A trait `before_exec(mut ctx: Context) fails { Error }` with no `needs` cannot perform auth lookups, rate limiting, clock timing, logging, or tracing — and hardcoding `needs` forces every pure middleware to require every service.
   - **Fix:** Split middleware into three Blood-native mechanisms (Section 2.3): (a) wrapping `layer`s for service-wide concerns, (b) code-generated per-route-group static wrappers inheriting the exact `needs` union for effectful route middleware, and (c) pure `Transform` traits for header/body/schema-only logic.
2. **Mounting `vein.http` on `http.App` stalls the reactor:** `http.App.handle` executes synchronously on the single-threaded reactor loop. Any DB query, file read, or outbound HTTP call stalls every concurrent connection.
   - **Fix:** Mount `vein.http` on **`service http.Exchange`** with explicit `BodyPlan` routing — fast/pure handlers run inline (`BodyPlan.Buffer`), while blocking/I/O handlers run on **`http.WorkerPool` + `http.WorkerLane` + `http.OffloadGate`** (shedding overload with `503` + `Retry-After`).
3. **`BatchFetcher<K, V>` snippet had 3 Blood compile errors:**
   - Bare `self` parameter is invalid in Blood (`fetcher: Self` is required).
   - Hardcoded `needs { marrow.driver.SqlDriver }` locks out Redis/HTTP/gRPC/in-memory batchers and couples `vein.gql` to SQL.
   - `std.SecureMap` requires `K: Eq + std.SipHash` (not `Hash`), and `std.SecureMap.new()` `needs { std.sys.Random } fails { std.sys.IoError }`. Use `std.SecureMap.with_key(key)` with a request/app `std.crypto.SipKey` (or fall back to returning `Vec<(K, V)>` if key-plumbing is unwanted in pure signatures).
4. **Lexicon violations (`blood guide naming`):**
   - `CallCtx` -> **`vein.core.Context`** (rule: spell out `Context`, `Options`, `Config`).
   - `AppError` -> **`vein.core.Error`** (rule: package errors stay bare; never `*Err` or `AppError` inside `vein.core`).
   - `HttpMethod` -> reuse **`http.Method`** directly (no stutter).
5. **Blood `v0.0.23` operational updates:**
   - Workspace caches live at `<cache>/v1/ws/<key>/f36/` (not `<repo>/.blood/`); CI must cache `BLOOD_DB` outside the checkout if needed.
   - `OLDEST_CHECKOUT_PIN` is `0.0.23`.
   - Uncaught `main` failures print only the error type name (not payload fields), so `vein`'s root entry helper must always catch and format structured diagnostics.
   - `str.clear()` demotes `Pure` tests to `HostEffectful` (uncacheable); reuse `std.bytes.Bytes` (`b.clear()`) or start fresh `let buf: str = ""` (SSO `<= 23B`).
   - `blood lint` flags bare `fn` helpers in binaries only reached by tests with `unwired_export`; mark internal test helpers `priv fn`.
   - `std.meta` derive APIs exist (`config.derive_config`, `http.derive_api`, `sql.derive_table`, etc.) and `config.derive_config` / `ui.derive_choice` fail `std.meta.Refused`, confirming user-land derives should stay **optional future sugar** over explicit descriptors + CLI codegen.

---

## 2. Revised Framework Architecture (`vein.*`)

### 2.1 Workspace & Package Boundaries

Follow `blood guide style` and `blood guide packages`: library folders match dot-separated package names (`pkg/vein/core` -> `Package { name: "vein.core" }` -> `namespace vein.core`), binary/app folders use kebab-case matching their package names (`cmd/vein-cli` -> `Package { name: "vein-cli" }`), child manifests appear only at capability/optional-dependency boundaries, and **every** `package.blood` sets an explicit `caps` ceiling (because omitting `caps` in a Blood workspace permits all host capabilities; transitive `grants` live in `workspace.blood`):

```text
vein/
  workspace.blood              // Workspace { members: ["pkg/vein/*", "cmd/*", "examples/*"], grants: [...] }
  blood-lint.json              // { "lexicon": true }
  PLAN.md
  ROADMAP.md
  skills/
    vein/
      SKILL.md                 // compact agent reference (<= ~250 lines)
  pkg/
    vein/
      core/                    // Package { name: "vein.core" }, caps: [], test_caps: []
        schema.blood           // SchemaIR + Phase 1 GraphQL/gRPC seams
        context.blood          // Context, ProtocolTag, SelectionMask, Budgets
        error.blood            // Error, FieldViolation, ErrorMode
        op.blood               // OpKind, OpDef, Registry descriptor
        transform.blood        // Pure header/input/output Transform helpers
        core_tests.blood
      log/                     // Package { name: "vein.log" }, deps: [log, vein.core]
        sink.blood             // CRI-safe atomic single-line Stdout/Stderr JSONL sink (<= 14 KiB cap)
        redact.blood           // layer vein.log.Redactor + control/ANSI strip + QUERY body privacy
        access.blood           // Protocol-agnostic AccessRecord + emit_access + 2xx probe demotion
        k8s.blood              // Phase 2: async bounded writer, Downward API, SchemaProfile, burst sampling, dynamic level
        log_tests.blood
      trace/                   // Package { name: "vein.trace" }, deps: [otel, http, vein.core, vein.log]
        request_id.blood       // RequestIdPolicy, validation (<= 128 ASCII), echo on every response
        context.blood          // W3C traceparent/tracestate + allowlisted baggage + non-zero SpanContext bridge
        spans.blood            // Root Server span, in_span child helper, ClientPropagator layer
        memory.blood             // MemoryCollector + IdGenerator.seeded deterministic test harness
        k8s.blood              // Phase 2: SharedBatchProcessor, OtlpHttpExporter, probe unsampling, SIGTERM flush
        trace_tests.blood
      http/                    // Package { name: "vein.http" }, deps: [http, cache, vein.core, vein.log, vein.trace]
        adapter.blood          // Isolated shim over http.Exchange + shareable http.WorkerHandler + RouterBuilder
        query.blood            // RFC 10008 QUERY rules, Accept-Query, Content-Type, Location handles
        query_cache.blood      // Canonicalized SipHash-keyed QueryCache over cache.Loading
        problem.blood          // Error -> RFC 9457 http.ProblemDetails (+ request_id/trace_id)
        cors.blood             // CorsConfig defaults including QUERY + preflight rules
        openapi.blood          // Pure library OpenAPI 3.2 exporter (latest only) from SchemaIR
        server.blood           // BoundServer (TCP + Unix socket) + WorkerPool bootstrap
        http_tests.blood
      test/                    // Package { name: "vein.test" }, deps: [http, log, otel, vein.core, vein.log, vein.trace, vein.http]
        client.blood           // TestServer wrapper + .query() + RFC 10008 assertions
        assertions.blood       // Non-trapping expect_* + log.Ring + MemoryCollector span-tree assertions
        test_tests.blood
      presets/                 // Phase 2: Package { name: "vein.presets" } (optional)
        config.blood           // @derive(config.Config) server settings
        observability.blood    // vein.log + vein.trace + pkg/log.otlp + pkg/metrics
        resilience.blood       // OffloadGate, SipHash-keyed ratelimit, ordered graceful shutdown helpers
  cmd/
    vein-cli/                  // App package { name: "vein-cli", entry: "vein.cli.main" }
      main.blood               // cli.Spec + cli.sub + ErrorStyle.Json + --dry-run/--json
      map.blood                // vein map (delegates to pure Registry / blood --json map --sig)
      gen.blood                // vein gen (static route-group wrappers, future SDL/proto)
      scaffold.blood           // vein new / vein add (--dry-run, --diff)
      doctor.blood             // vein doctor (drift, lexicon, surgical unaudited TLS/JWT/crypto checks)
      guide.blood              // vein guide [topic]
      cli_tests.blood
  examples/
    notes-api/                 // Vertical slice proving Exchange + WorkerHandler + QUERY + OpenAPI + TestServer + Unix proxy
```

#### Explicit Package Capability Ceilings (`package.blood` `caps`)

| Package | `caps` Ceiling | `test_caps` | Rationale |
|---|---|---|---|
| `vein.core` | `[]` | `[]` | Pure domain, `SchemaIR`, `Context`, `Error` — 100% VM-runnable |
| `vein.log` | `[.Stdio, .Fs, .Env, .Clock, .Scheduler]` | `[.Clock, .Env]` | JSONL stdout/stderr/file sinks, `VEIN_LOG`, Phase 2 async writer |
| `vein.trace` | `[.Clock, .Random, .Env, .Net, .Scheduler]` | `[.Clock, .Random, .Env]` | Request/trace IDs, `OTEL_*` env, Phase 2 OTLP HTTP batch export |
| `vein.http` | `[.Net, .Clock, .Random, .Fs, .Scheduler]` *(verify `.Unix`/`.Signals` mapping in `P0-1`)* | `[.Clock, .Random]` | `BoundServer` (TCP + Unix), `WorkerPool`, `SipKey` init, spooled bodies |
| `vein.test` | `[]` | `[.Clock, .Random, .Env, .Stdio]` | Pure in-memory test client & assertions |
| `vein.presets` | `[.Fs, .Net, .Env, .Stdio, .Clock, .Random, .Scheduler]` | `[.Clock, .Env]` | Full production wiring bundles (`pkg/config`, OTLP, metrics, drain) |
| `vein-cli` | `[.Fs, .Env, .Stdio, .Process, .Clock]` | `[.Clock, .Env]` | Scaffolding, `blood` subprocess invocation, drift checks |

> **Note:** `vein.core` declares **zero** dependencies on `http`, `grpc`, `gql`, `sql`, `pg`, `bsqlite`, `otel`, `presets`, or host capabilities (`caps: []`). Dependency DAG is strictly bottom-up: `vein.core` -> `vein.log` -> `vein.trace` -> `vein.http` -> `vein.test`.

### 2.2 Core Model (`vein.core`) — Valid Blood v0.0.23 Shapes

```blood
namespace vein.core

@derive(Copy, Eq, Show, std.Json)
pub enum OpKind {
    Query
    Mutation
    Stream
    BidiStream
}

@derive(Copy, Eq, Show, std.Json)
pub enum ProtocolTag {
    Http
    Grpc
    Graphql
    Loopback
}

@derive(Copy, Eq, Show)
pub enum ErrorMode {
    WholeResponse
    PartialFields
}

@derive(Eq, Show, std.Json)
pub struct FieldViolation {
    pub path: str
    pub code: str
    pub message: str
}

@derive(Eq, Show, std.Json)
pub enum Error {
    InvalidInput { code: str, message: str, fields: Vec<FieldViolation>, path: Vec<str> = [] }
    UnsupportedMediaType { message: str, accepted: Vec<str>, path: Vec<str> = [] }
    Unprocessable { code: str, message: str, fields: Vec<FieldViolation>, path: Vec<str> = [] }
    NotAcceptable { message: str, path: Vec<str> = [] }
    Unauthenticated { message: str, path: Vec<str> = [] }
    Forbidden { message: str, path: Vec<str> = [] }
    NotFound { resource: str, id: str, path: Vec<str> = [] }
    Conflict { code: str, message: str, path: Vec<str> = [] }
    PreconditionFailed { message: str, path: Vec<str> = [] }
    RateLimited { retry_after_secs: u64, path: Vec<str> = [] }
    Timeout { message: str, path: Vec<str> = [] }
    Unavailable { message: str, path: Vec<str> = [] }
    Internal { trace_id: str, path: Vec<str> = [] }
}
```

> **Note on `path: Vec<str>`:** Defaulting to `[]` keeps Phase 1 HTTP/gRPC call sites clean while reserving field-path attribution for Phase 3 GraphQL partial errors without breaking `vein.core.Error`.

```blood
namespace vein.core

pub struct Principal {
    pub subject: str
    pub scopes: Vec<str>
}

pub struct SelectionMask {
    pub fields: Vec<str>
}

/// Opaque per-request extension slot (reserved for request DataLoaders or a future DB tx handle).
/// Kept SQL-free so vein.core has zero database dependencies.
pub struct LoaderSlot {
    pub tag: u64 = 0u64
}

/// Per-request execution context passed explicitly as `mut ctx: vein.core.Context`.
/// Carries the full correlation envelope (request_id, trace, parent_span_id, trace_state, allowlisted baggage)
/// across Reactor -> Middleware -> WorkerLane -> child spans -> outbound calls with zero thread-local loss.
/// Application-wide infrastructure (clock, tracer, caches, DB pools) stays in `needs { ... }`.
pub struct Context {
    pub request_id: str
    pub protocol: ProtocolTag
    pub principal: Option<Principal> = .None
    pub trace: Option<std.log.SpanContext> = .None
    pub parent_span_id: Option<std.log.SpanId> = .None
    pub trace_state: str = ""
    pub baggage: Vec<(str, str)> = []
    pub deadline_ns: u64 = 0u64
    pub cancelled: bool = false
    pub selection: Option<SelectionMask> = .None
    pub max_depth: u16 = 0u16
    pub max_cost: u32 = 0u32
    pub loaders: Option<LoaderSlot> = .None
}
```

*(Note: verify in the Phase 0 spike whether `std.tasks.CancelToken` is allowed inside a plain struct or must be passed alongside `Context` as a separate parameter when entering `WorkerLane` tasks, since `CancelToken` portability/ownership rules may restrict storing it in `Context`.)*

### 2.3 Effect-Safe Middleware Architecture (No Broken `Interceptor` Trait)

Because Blood traits cannot be polymorphic over `needs { ... }`, `vein.core` uses **three distinct, compile-checked layers**:

1. **Service-Wide Infrastructure — Blood Wrapping `layer`s (Primary):**
   - Tracing, metrics, rate limiting, audit logging, clock, outbound clients, and future DB pools are ordinary `service`s.
   - Cross-cutting decorators use Blood's built-in forwarding layers (`layer S.Observed: S needs { S, std.Log, std.sys.Clock } { ... .. }`), stacked left-to-right in a single `provide { ... }` block at `main` / `test` with LIFO teardown and zero vtable overhead.
2. **Route-Scoped Effectful Middleware — Code-Generated Static Wrappers:**
   - Route groups declare scopes (`Local`, `Scoped`, `Global` — inspired by Elysia) and lifecycle phases (`OnRequest`, `PreValidation`, `PreHandler`, `PreSerialization`, `OnError` — inspired by Fastify) in a route manifest.
   - `vein gen` emits **one shallow wrapper function per route group** that calls each middleware step directly in order, so the compiler computes the **exact `needs` and `fails` union** for that group with zero trait gymnastics, zero closures, and zero runtime dispatch tables.
   - Because groups are compiled as separate shallow functions, sibling route groups cannot leak scoped middleware and never hit deep single-function nesting ceilings.
3. **Pure Transforms — Plain Blood Functions / Traits (Optional):**
   - Zero-effect transforms (normalizing headers, redacting response fields, injecting security headers) can use a pure trait with empty `needs`:
     ```blood
     pub trait ResponseTransform {
         fn apply(t: Self, mut res: ResponseEnvelope)
     }
     ```
   - Never pretend this trait supports auth DB queries, rate limiters, or clocks.

### 2.4 `vein.http` Dual-Service Execution Model (`http.Exchange` + `http.WorkerHandler`)

Rather than wrapping `http.App` (single-threaded reactor blocking risk), `vein.http` layers directly onto `pkg/http`'s dual-service server contract — **`service http.Exchange`** (routes, `check_head`, and `Inline` routes) paired with **`shareable service http.WorkerHandler`** (`BodyPlan.Worker` routes executed on `http.WorkerPool` via `http.WorkerLane` + `http.OffloadGate`):

```text
External Proxy (Caddy / Envoy 1.40+ / nginx)
  --[TLS + HTTP/2/3 terminated; HTTP/1.1 over TCP or std.sys.Unix socket]-->
http.BoundServer (bind / bind_unix, run_on_signals / run_unix_on_signals)
  --> http.Exchange
      |-- check_head: early body budget, Content-Type (for QUERY), CORS preflight
      |-- inline lane (http.Exchange.handle — BodyPlan.Buffer/Discard, pure/fast/cached routes):
      |     - OPTIONS / HEAD advertisement (Allow + Accept-Query)
      |     - QueryCache hit (cache.Loading)
      |     - Health / readiness probes
      '-- worker lane (shareable http.WorkerHandler.handle — BodyPlan.Worker, I/O & domain handlers):
            - http.OffloadGate (bounded in-flight; 503 + Retry-After on overload)
            - vein.http generated route-group dispatcher (static match; worker `needs` must be `shareable` services)
            - vein.core.Error -> RFC 9457 http.ProblemDetails (+ request_id/trace_id)
```

Key implementation rules for `vein.http`:
- **Explicit route declarations (no magic):** Every route explicitly specifies `http.Method`, path, execution lane (`Inline` vs `Worker`), `BodyPlan` + `max_body` budget, accepted `Content-Type`s, middleware group, and `SchemaIR` contract. Nothing switches threads, sniffs media types, or falls back across verbs implicitly.
- **`shareable service` invariant on `Worker` routes:** Because `http.WorkerHandler` is a `shareable service` executing across `WorkerPool` OS threads, services listed in a `Worker` handler's `needs { ... }` must be `shareable` (`std.Log`, `http.Client`, `http.SseHub`, or `shareable service` repositories/stores).
- **Strict body budgets before buffering:** enforce `max_body` identically for `QUERY` and any opt-in `compat_post_fallback` `POST` route inside `check_head` / `RoutePolicy`.
- **HashDoS safety across maps, caches & rate limiters:** route params, headers, query keys, and dynamic `Location` lookup tables use `std.SecureMap` (with a `std.crypto.SipKey` initialized once at startup) or `http.Router`'s compiled slot table — never unseeded `std.Map`. Furthermore, because `pkg/cache` (`cache.Loading<K: Eq + Hash, ...>`) and `pkg/ratelimit` (`ratelimit.KeyedLimiter<K: Eq + Hash>`) use unseeded `Hash`, **all untrusted keys passed to them are pre-hashed with `std.SipHash.sip_hash(..., app_sip_key)`** first.
- **No `std.Unsafe` or C FFI** in `vein.core`, `vein.log`, `vein.trace`, `vein.http`, or `vein.test`.
- **Thin adapter isolation:** keep all direct `pkg/http` struct/enum conversions inside `pkg/vein/http/adapter.blood` so bumping to the latest Blood release stays fast and localized.
- **Root error formatting:** `vein.http.run` / starter `main` catches every startup/runtime failure and prints structured context (since `v0.0.23` prints only the error type name for uncaught `main` failures).

### 2.5 Extension Seams & Testability Matrix

`vein` stays extendable without `dyn`, inheritance, or hidden registries by exposing **explicit Blood-native seams**:
- **Protocol adapters:** `vein.http`, future `vein.grpc`, and future `vein.gql` all project inward from `vein.core.SchemaIR` and `vein.core.Context`.
- **Open `service` / `layer` contracts:** `QueryHandleStore`, auth extractors, caches, metrics, and future DB repositories plug in via `needs { ... }` and root `provide { ... }`.
- **Explicit codec / media-type registry:** Handlers declare accepted/produced media types explicitly; custom formats plug in without sniffing or global mutable registries.
- **Explicit middleware pipelines:** Service-wide via wrapping `layer`s; route-scoped via named, code-generated static group wrappers (visible in `vein gen` output and `vein map`).
- **Opt-in presets & recipes:** `vein.presets.*` and ejectable `vein add` recipes keep opinions completely outside `vein.core`.

| Layer / Package | Primary Test Mode | Key Fakes / Harnesses | What It Verifies |
|---|---|---|---|
| `vein.core` | `blood test --engine vm` | Pure functions + `pkg/verify` property/model tests | `SchemaIR` invariants, `Error` mapping, `Context` budgets, pure `ResponseTransform`, zero host capabilities |
| `vein.log` | `blood test` (in-memory) | `log.Ring` + `Clock.Test` + `Env.Test` | JSONL escaping, 14 KiB CRI truncation, key redaction, ANSI/control stripping, probe demotion, priority drop under backpressure, Downward API mapping |
| `vein.trace` | `blood test` (in-memory) | `vein.trace.MemoryCollector` + `otel.IdGenerator.seeded` | `RequestIdPolicy`, `X-Request-Id` echo, W3C `traceparent`/`tracestate`/allowlisted `baggage`, child-span parent links, outbound `http.Client` propagation, probe unsampling |
| `vein.http` | `blood test` (socket-free) | `http.TestServer` + `vein.test` + `Clock.Test` + `QueryHandleStore.Memory` + `log.Ring` + `MemoryCollector` | Routing, `RouteConflict`, RFC 10008 `QUERY` status/header rules, `Location` vs `Content-Location`, `QueryCache`, CORS, Problem Details, wide-event access logs, end-to-end `request_id`/trace chain, OpenAPI 3.2 output |
| `vein-cli` | `blood test` (in-process) | `provide { std.sys.MemFs, std.sys.Stdio.Capture }` | Arg parsing, `--json` envelopes, `--dry-run` diffs, exit codes `0/1/2/3`, `doctor` diagnostics |
| Integration / Finish Gate | `blood build` + live run | `BoundServer` (TCP loopback + `std.sys.Unix` socket) + Caddy/Envoy | Real worker offloading, `OffloadGate` `503` shedding, signal shutdown, ordered drain (`http` -> `vein.trace` -> `vein.log`), proxy `X-Request-Id`/`traceparent`/`QUERY` forwarding |

#### Why Consumer Apps Need `vein.test` (`test_deps` Only)

`vein.test` exists specifically **to help consumer apps test their own handlers and routes** — never compiled into production binaries (added under `test_deps` only):
- **`http.TestServer` bypasses `http.WorkerHandler` (Phase 0 `P0-2`):** Without `vein.test.TestExchange`, consumer apps cannot run `BodyPlan.Worker` routes socket-free and would have to spin up live TCP sockets + `WorkerPool` + `Channel` handoffs in every handler test or copy-paste a custom dual-lane test `Exchange`.
- **RFC 10008 `QUERY` helpers:** `pkg/http`'s `TestReq` has no `.query()` helper; `vein.test` supplies `query()`, `client.query_json()`, `expect_problem()`, `expect_accept_query()`, `expect_private_cache()`, and `expect_location_roundtrip()`.
- **App-level safety & observability regression checks:** Consumers verify their own handlers don't leak secrets (`expect_redacted`) or break correlation/span propagation (`expect_request_id_chain`, `expect_span_tree`).
- **Ergonomic single-call harness (planned `M1.6` refinement):** Add `vein.test.Harness` / `with_app(...)` encapsulating `Clock.Test`, `log.Ring`, `vein.log.Redactor`, `MemoryCollector`, seeded `Tracer`, `TestExchange`, and deterministic linear handle teardown so consumer tests shrink from ~35 lines of boilerplate down to ~5 lines.

### 2.6 Kubernetes-Grade Structured Logging & End-to-End Tracing (`vein.log` & `vein.trace`)

Blood `v0.0.23` already provides strong zero-alloc foundations:
- **Logging:** `shareable service std.Log` (borrowed `std.log.Field`, `TraceId`/`SpanId`/`SpanContext`, `linear struct std.log.Span`, `std.Redacted<T>`), plus `pkg/log` (`log.Stderr`, `log.File`, `log.Filter`/`Filter.Spec.from_env("BLOOD_LOG")`, `log.With`, `log.Ring`, `log.push_jsonl`, and `log.otlp`).
- **Tracing:** `pkg/otel` (W3C `traceparent`/`tracestate`/`Baggage`, `extract_trace_context`/`inject_trace_context`, `Sampler.{always_on, trace_id_ratio, parent_based}`, `Span`/`SpanData`/`SpanKind`/`SpanLimits`, `Resource`/`resource_from_env()`, `IdGenerator.{from_random, seeded}`, `SharedBatchProcessor`, and `OtlpHttpExporter` supporting `Protobuf` + `Gzip` + retries/backoff) plus `http.TraceContext`.

**`vein.log` and `vein.trace` stay cleanly split** (`vein.log` has zero `pkg/otel` dependency; `vein.trace` isolates `pkg/otel`) and share one unified correlation envelope on `vein.core.Context` (`request_id`, `trace`, `parent_span_id`, `trace_state`, `baggage`).

#### Start-to-Finish Request Chain (`vein.trace`)
```text
Client / Proxy (X-Request-Id, traceparent, tracestate, baggage)
  -> Ingress (vein.http, later vein.grpc / vein.gql):
       * RequestIdPolicy: TrustIncoming (strict ASCII, <= 128 chars) | AlwaysGenerate
       * Extract traceparent/tracestate + allowlisted baggage keys ONLY
       * Open root SpanKind.Server span ("{method} {route_pattern}")
       * Sync request_id + SpanContext + parent_span_id onto vein.core.Context
  -> Middleware & WorkerLane (explicit mut ctx passing — zero thread-local loss)
  -> Child Spans: vein.trace.in_span(mut ctx, name, kind) { mut child => ... }
       * Preserves request_id + trace_id; links parent_span_id; restores parent on return/?/fail
  -> Outbound Egress (ClientPropagator / inject_http, later grpc.Metadata):
       * Opens SpanKind.Client child span; injects X-Request-Id, traceparent, tracestate, allowlisted baggage
  -> Response & Wide-Event Log:
       * Echoes X-Request-Id on EVERY response (incl. 400/415/422/500/503 Problem Details & QUERY)
       * Optional traceparent response echo (expose_trace_id: true)
       * Problem Details embeds request_id + trace_id for instant user->log->trace lookup
```

**Phase 1 — Foundation (`pkg/vein/log/` & `pkg/vein/trace/`):**
- **CRI-safe atomic `Stdout`/`Stderr` JSONL sink (`vein.log`):** Single-write line emission (no interleaved output across `WorkerPool` threads), strict single-line JSON escaping (no raw `\n`), configurable max line cap (**`<= 14 KiB` default** safely under Kubernetes CRI's 16 KiB line-splitting limit) with explicit `"truncated": true`, and explicit format selector (`OtelJson`, `PrettyDev`, `Auto`).
- **Redaction & log-injection defense (`layer vein.log.Redactor: std.Log needs { std.Log }`):** Scrubs sensitive keys (`authorization`, `cookie`, `set-cookie`, `x-api-key`, `password`, `token`, `secret`, `refresh_token`, `client_secret`) to `"[REDACTED]"`, strips ANSI/control chars from untrusted strings, and enforces RFC 10008 `QUERY` privacy (never logs raw `QUERY` request bodies by default).
- **Protocol-agnostic wide-event access log (`vein.log.AccessRecord`):** Transport-free record constructed by `vein.http` (and later `vein.grpc` / `vein.gql`) so `vein.log` has zero `pkg/http` dependency. Emits one structured JSON event per completed request (`protocol`, `method`, `route`, `status`, `duration_ms`, `lane`, **`request_id`, `trace_id`, `span_id`, `parent_span_id`, `trace_sampled`**, `principal`, `query_cache`, `error_code`, `bytes_in`, `bytes_out`), demoting `2xx` Kubernetes probe/scrape paths (`/healthz`, `/readyz`, `/metrics`) to `Debug`/`Trace` and logging non-`2xx` probes at `Warn`/`Error`.
- **Env-driven filtering:** Explicit `log.Filter.Spec.from_env` wiring (`VEIN_LOG` / `BLOOD_LOG`, default `Info` in prod JSON mode).
- **Request ID & Trace Core (`vein.trace`):** Explicit `RequestIdPolicy`, collision-resistant `req_<hex>` ID generator, W3C `traceparent`/`tracestate`/allowlisted `baggage` extraction & injection, **safe non-zero conversion bridge (`otel.SpanContext` -> `Option<std.log.SpanContext>` via `TraceId.from_u64s` / `SpanId.from_u64` per `v0.0.23` `#4001`)**, root `Server` span, `in_span` child helper, `layer vein.trace.ClientPropagator: http.Client needs { http.Client }`, and `MemoryCollector` + `otel.IdGenerator.seeded` test support.

**Phase 2 — Kubernetes Production Hardening (`pkg/vein/log/k8s.blood` & `pkg/vein/trace/k8s.blood`):**
- **Non-blocking bounded async log writer:** Background task draining a bounded `std.sync.Channel` so a stalled containerd/kubelet log pipe **never blocks HTTP worker threads**; priority drop policy (`Trace`/`Debug` shed first, `Warn`/`Error` preserved), `vein_log_dropped_total` metric, and bounded flush on `SIGTERM`.
- **Non-blocking trace batch export:** `otel.SharedBatchProcessor` + `otel.OtlpHttpExporter` (`Protobuf` + `Gzip`, `otel.OtlpHttpConfig.from_env()`), `vein_trace_dropped_spans_total` metric, `otel.Sampler.parent_based`, and explicit probe unsampling (`/healthz`, `/readyz`, `/metrics` skipped unless error or debug override).
- **Ordered `SIGTERM` graceful drain:** Stop accepting HTTP -> drain in-flight workers -> **`otel.OtlpHttpExporter.flush_shared_all`** -> **flush `vein.log` async writer** (prevents lost tail spans and logs during pod rollouts).
- **Downward API & Resource Attributes:** Explicit `k8s_resource_from_env()` merged with `otel.resource_from_env()` (`POD_NAME`, `POD_NAMESPACE`, `NODE_NAME`, `CONTAINER_NAME`, `service.name`, `service.version`, `deployment.environment`).
- **Explicit `SchemaProfile`:** `OtelJson` (default), **`GcpJson`** (`severity`, `message`, `logging.googleapis.com/trace`, `logging.googleapis.com/spanId`, `logging.googleapis.com/trace_sampled` for clickable GKE Cloud Logging -> Cloud Trace deep links), `PrettyDev` (local TTY).
- **Burst sampling & dynamic level reload:** Per-`(target, msg)` burst rate limiter emitting `suppressed_count` summaries; explicit runtime `Atomic<u8>` level override (`SIGHUP` or explicit admin hook with optional auto-TTL revert).

> **Testability:** Tests `provide { log.Ring(buf) }` + `vein.trace.MemoryCollector` + `otel.IdGenerator.seeded(seed)` to assert the complete chain — inbound header → `request_id` → `trace_id` → parent/child spans → outbound `http.Client` headers → response `X-Request-Id` → redacted wide-event log — with zero stdout/network noise.

---

## 3. First-Class RFC 10008 HTTP `QUERY` & OpenAPI 3.2

`vein.http` reuses `http.Method.Query` directly and adds the **missing RFC 10008 protocol semantics**:

### 3.1 Normative Method & Media-Type Handling
- **No sniffing:** A `QUERY` request missing `Content-Type`, or whose body does not match the declared media type, returns `400 Bad Request` (`application/problem+json`).
- **Unsupported media type:** Returns `415 Unsupported Media Type` with Structured Field `Accept-Query` header (e.g., `Accept-Query: application/json`).
- **Validation failure:** Syntactically valid payloads failing domain checks return `422 Unprocessable Content`.
- **Negotiation failure:** Unsatisfiable `Accept` header returns `406 Not Acceptable`.
- **Discovery:** `OPTIONS` and `HEAD` automatically emit `Allow` (including `QUERY` where bound) and `Accept-Query`.
- **CORS:** Override `http.CorsConfig.allow_methods` to include `QUERY` explicitly (since `pkg/http`'s default omits `QUERY` and `QUERY` is not CORS-safelisted).
- **Redirects:** Reuse `http.redirects_to_get(status, .Query)` (verify in Phase 0 that `301`/`302`/`307`/`308` preserve `QUERY` and its body instead of rewriting to `GET`).
- **Conditional requests:** Reuse `http.check_conditions` for `If-None-Match` / `If-Modified-Since` -> `304 Not Modified`.

### 3.2 Type-Separated `Location` vs. `Content-Location` Handles
Prevent the two common RFC 10008 bugs (conflating saved query vs. snapshot, and returning URIs that answer `405 Method Not Allowed`):
- **`QueryResult.with_equivalent_uri(opaque_id)`** -> sets `Location` ("the question, saved": companion `GET` re-executes the stored query input for fresh results) or `303 See Other` with empty body.
- **`QueryResult.with_snapshot_uri(opaque_id)`** -> sets `Content-Location` ("the answer you got": companion `GET` returns the stored static snapshot).
- **Privacy invariant:** Handle IDs are opaque (random/HMAC tokens, never encoded filters), so sensitive query bodies do not leak back into reverse-proxy access logs.
- **Auto-registered companion `GET` route:** Binding a handle store on a `QUERY` operation automatically registers the matching `GET` route on `http.RouterBuilder`.
- **Pluggable store:** Define `service QueryHandleStore` with an in-memory bounded layer (`QueryHandleStore.Memory`, TTL + size cap, `std.SecureMap.with_key`) in Phase 1. External/DB-backed stores plug in later with zero change to route handlers.

### 3.3 Safe Caching & Progressive Enhancement Defaults
- **Default header:** `Cache-Control: private` (or `no-store` when flagged sensitive). Operators must opt into `trust_body_keyed_shared_cache: true` explicitly after auditing their proxy/CDN chain.
- **In-process `QueryCache` (powered by `cache.Loading` + keyed `SipHash`):**
  - Key: `(route_id, siphash_digest)` where `(content_type, accept, canonical_input)` is hashed with a startup `std.crypto.SipKey` (`std.SipHash.sip_hash`) so `cache.Loading`'s unseeded `Eq + Hash` table is immune to HashDoS.
  - Computed **after typed Blood parsing** (canonicalized representation) — or over raw bytes when `Cache-Control: no-transform` is present — eliminating cache-vs-origin normalization skew.
  - Coalesces concurrent identical queries and supports TTL / stale-while-revalidate directly via `pkg/cache`.
- **Opt-in `compat_post_fallback: true` (default `false`, never implicit):**
  - When explicitly enabled per route, binds the identical `OpKind.Query` handler on both `QUERY` and `POST`.
  - Emits `Deprecation` and `Sunset` headers on `POST` responses.
  - Shares identical `max_body`, JSON parser limits, validation, and CSRF/auth middleware across both verbs so WAF/CSRF rules cannot be bypassed on `QUERY`.

### 3.4 OpenAPI 3.2 Export (Latest Only)
Generated directly from `vein.core.SchemaIR` (zero manual annotation drift):
- **Single target — OpenAPI `3.2.0`:** emits native `paths.<path>.query`, `Accept-Query`, `Location`, `Content-Location`, `X-Request-Id` response header, RFC 9457 `application/problem+json` error schemas, and `deprecated: true` `post` entry only if `compat_post_fallback` is explicitly enabled.
- **No OpenAPI 3.1 branch:** Consistent with Vein's *"Track Latest — Zero Backward Compatibility"* principle, OpenAPI 3.1 (`--spec 3.1` / `x-oai-additionalOperations.QUERY`) is dropped (planned cleanup in `M1.6` / `P1-19`) to remove dual-spec branching and drift surface across `vein.http` and `vein-cli`.
- **Simplified API & CLI:** `vein.http.openapi(reg)` / `vein.http.check_openapi(reg, committed)` and `vein openapi [--out] [--check] [--json]`.
- **`--check` mode:** exits `2` on drift in CI.

### 3.5 Production Deployment Boundary
- Ship reference reverse-proxy templates (Caddy, Envoy `v1.40+`, nginx) terminating TLS + HTTP/2/HTTP/3 in front of `vein.http` bound on a local TCP loopback or **`std.sys.Unix` socket** (`BoundServer.bind_unix`).
- Explicitly document nginx caveats (`proxy_cache_methods` rejects `QUERY`, `limit_except` rejects `QUERY`) and Envoy `< v1.40` rejection (`400`).

---

## 4. Agent-First CLI (`vein-cli`) & `SKILL.md`

Build `vein-cli` directly on Blood `v0.0.23`'s **`cli.Spec` + `cli.sub` / `cli.sub_aliased` + `cli.ErrorStyle.Json` + `cli.complete`** (with `@derive(cli.Command)` structs for individual subcommand payloads where convenient).

### 4.1 Non-Negotiable CLI Contracts
1. **Non-interactive by default:** Never prompt on stdin; missing required disambiguation exits `2` with a structured hint naming the exact flag to pass.
2. **`--json` on every command, `--dry-run` on every mutating command:** Versioned envelope:
   `{ "schema_version": 1, "ok": bool, "command": str, "dry_run": bool, "plan": [...], "artifacts": [...], "diagnostics": [...] }`.
3. **Deterministic exit codes (matching Blood):**
   - `0` — success / zero drift.
   - `1` — runtime / I/O / unexpected error.
   - `2` — usage error, schema/codegen drift (`--check`), or zero matched targets.
   - `3` — refused destructive/unsafe action without `--force` / `--allow-destructive`.
4. **In-process testable:** Root command runners declare `needs { std.sys.Stdio, std.sys.Fs, ... }` and are tested under `provide { std.sys.MemFs, std.sys.Stdio.Capture }`.
5. **Note `std.os.args()[0]`:** Starts at the first argument (not program name).

### 4.2 Command Surface & Library-First Introspection

> **No custom Blood AST parser in `vein-cli`:** `OpenAPI` export (`vein.http.openapi(reg)`) and route/schema introspection (`vein.core.describe_json(reg)`) are **pure Blood library functions** on `vein.core.Registry`. Users can assert zero drift directly inside sub-100ms `blood test` (`vein.http.check_openapi(...)`), and `vein-cli` (`vein map`, `vein openapi`) invokes the workspace's pure registry export entry + `blood --json map --sig` rather than maintaining a fragile duplicate parser.

| Command | Purpose | Key Flags |
|---|---|---|
| `vein new <name>` | Scaffold a workspace (`minimal`, `production-proxy`, git-URL blueprint) + `blood-lint.json` (`{"lexicon": true}`) + `SKILL.md` + Caddy/Envoy configs | `--preset`, `--dry-run`, `--diff`, `--json` |
| `vein add <recipe>` | Eject owned `.blood` recipe + sibling `*_tests.blood` into repo | `--dry-run`, `--diff`, `--force`, `--json` |
| `vein map` | Dump routes (including `QUERY`, `Accept-Query`, `ExecutionLane`, `BodyPlan`), `SchemaIR`, route-group middleware, and `needs` graph | `--filter`, `--protocol`, `--json` |
| `vein gen` | Generate explicit, readable static route-group wrappers (and future `vein.gql` dispatchers/SDL, `vein.grpc` stubs) | `--check`, `--dry-run`, `--json` |
| `vein openapi` | Export or drift-check OpenAPI 3.2 spec from `SchemaIR` | `--out`, `--check`, `--json` |
| `vein doctor` | Verify generated-code checksums, lexicon lint compliance, `QUERY` CORS/fallback hygiene, and **surgically** flag unaudited TLS/JWT/signing/encryption (`pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, and `std.crypto` primitives *excluding* HashDoS `SipKey` & zeroization `Secret`/`SecretBytes`) | `--strict`, `--json` |
| `vein guide [topic]` | Offline single-screen cards (`core`, `http-query`, `logging`, `tracing`, `middleware`, `testing`, `deploy`, `traps`) matching `blood guide` | `list`, `--json` |
| `vein db ...` *(reserved)* | Future delegation slot that will embed `marrow.migrate.cli` when the SQL stack lands | *(deferred)* |

### 4.3 `skills/vein/SKILL.md`
Keep compact (`<= ~250` lines), updated in lockstep with the latest Blood release (currently `0.0.23`), containing:
- A **"Write This / Not"** table (`vein.core.Context` not `CallCtx`, `vein.core.Error` not `AppError`, `std.SecureMap.with_key` / `SipKey` pre-hash not unseeded `Map` for untrusted keys, `http.Exchange` + `shareable http.WorkerHandler` not blocking `http.App`, `std.Log`/`vein.log` not raw prints/`dbg()`, `vein.trace.ClientPropagator` not bare `http.Client`, `std.bytes.Bytes.clear()` not `str.clear()` in pure tests, `priv fn` for test-only helpers).
- The **fast agent inner loop**:
  1. Edit code -> `blood test` (in-process `http.TestServer`, skip `check`/`lint` per edit).
  2. Codegen / contract gate -> `vein gen --check && vein openapi --check`.
  3. Finish gate -> `blood --json check && blood lint && blood build`.
- Instruction to inspect exact live signatures via `blood map --sig 'vein.*'` and `blood show --docs`.

---

## 5. Future Peer Protocols (`vein.grpc` & Code-First `vein.gql`)

### 5.1 Six Phase 1 Seams Locked in `vein.core` Today
Keep these six seams in `vein.core` from Day 1 so Phase 3 peer protocols attach without refactoring domain handlers:

| Seam | Phase 1 Definition | Prevents Phase 3 Rewrite |
|---|---|---|
| `SchemaIR.TypeKind` | Distinct `InputObject` vs `OutputObject`; explicit list + element nullability (`List { item: Box<TypeRef>, item_non_null: bool, list_non_null: bool }`). | OpenAPI reuses output types as inputs; GraphQL forbids that and distinguishes `[T]`, `[T!]`, `[T]!`, `[T!]!`. |
| `SchemaIR.FieldDef` | `doc: str`, `deprecated: Option<str>`, `args: Vec<ArgDef>`, `entity_key: Option<EntityKeyRef>`, `ScalarKind` (`Id`, `Uuid`, `DateTime`, `Decimal`, `Json`, `Int64`). | Lossless projection across OpenAPI 3.2, Proto3, and GraphQL SDL (`@deprecated(reason:)`, descriptions, custom scalars). |
| `SchemaIR.OpDef` | `kind: OpKind` (`Query`, `Mutation`, `Stream`, `BidiStream`), `cost_weight: u32`, `idempotent: bool`. | Maps cleanly to HTTP `GET`/`QUERY`/`POST`/SSE, gRPC unary/streaming, and GraphQL queries/mutations/subscriptions + cost budgets. |
| `Context` | `protocol: ProtocolTag`, `deadline_ns: u64`, `cancelled: bool`, `selection: Option<SelectionMask>`, `max_depth: u16`, `max_cost: u32`. | Shared deadlines, cancellation, projection hints, and query-complexity limits across all protocols. |
| `Context.loaders` | `Option<LoaderSlot>` opaque per-request handle. | Reserves request-scoped DataLoader state without churning handler signatures later. |
| `ErrorMode` + `Error.path` | Adapter declares `WholeResponse` vs `PartialFields`; `Error` variants carry `path: Vec<str> = []`. | Supports whole-response HTTP/gRPC errors and partial-data field-path GraphQL errors uniformly. |

### 5.2 Corrected `vein.gql` Design (Phase 3)
- **Code-first generation (`vein gen gql`):** emits closed `@derive(Copy, Eq)` `GqlTypeId`/`GqlFieldId` enums, per-type `std.SecureMap<str, GqlFieldId>` field lookup tables (seeded with `std.crypto.SipKey`), shallow per-type `dispatch_<Type>_field(...)` functions (avoiding resolve-depth limits and keeping incremental caching), and deterministic `schema.graphql` SDL export (`--check`).
- **Corrected closure-free, effect-clean DataLoader (`BatchFetcher`):**
  ```blood
  namespace vein.gql

  // Note: Blood requires explicit `fetcher: Self` (no bare `self`),
  // `K: Eq + std.SipHash` for `std.SecureMap`, and NO hardcoded SQL driver.
  // Each concrete fetcher declares its own `needs` via generated wrapper or
  // scoped service adapter rather than forcing SQL on every batcher.
  pub trait BatchFetcher<K: Eq + std.SipHash, V> {
      fn fetch_batch(
          fetcher: Self,
          keys: [K],
          key: std.crypto.SipKey,
          mut ctx: vein.core.Context
      ) -> std.SecureMap<K, V> fails { vein.core.Error }
  }
  ```
  - **Default mode — Breadth-First Level Batching:** collect all missing keys at tree depth `d`, issue one `fetch_batch`, cache in request-scoped `std.SecureMap`, align results to parent order. Zero timers/threads; fully deterministic under `blood test --engine vm`.
  - **Optional mode — Scoped Linear Channel-Actor Batching:** inside `scope { ... }` with `std.sync.Channel<LoadMsg<K, V>>`, releasing the input `Sink` in `defer` before scope exit.
- **Subscriptions:**
  - **`graphql-sse` first:** multiplexed over HTTP/2 at the reverse proxy, standard HTTP/cookie auth, built-in `EventSource` reconnection, backed by `http.SseHub` (after verifying `claim_reactor` wakeup in Phase 0/3).
  - **`graphql-ws` second (opt-in):** explicitly budget building a **server-side WebSocket frame codec** over `http.DetachedConn` (since `pkg/http` only provides `WsClient`/`WsConn` today).

### 5.3 `vein.grpc` Design (Phase 3)
- Thin projection onto first-party `pkg/grpc` (`grpc.serve_reactor` / `grpc.serve_unary_reactor`, `grpc.ServerHandler` / `grpc.FastUnaryHandler`, `grpc.Metadata`, `grpc.EnvelopeLimits`) and `pkg/proto`.
- Maps `vein.core.Error` variants 1:1 onto gRPC canonical status codes (`INVALID_ARGUMENT`, `UNAUTHENTICATED`, `PERMISSION_DENIED`, `NOT_FOUND`, `ALREADY_EXISTS`, `RESOURCE_EXHAUSTED`, `DEADLINE_EXCEEDED`, `UNAVAILABLE`, `INTERNAL`).
- Note: `pkg/grpc` runs its own H2 `ServerConnection` reactor; share domain operations and `needs` services directly with `vein.http` inside one `main` or deploy separately.

---

## 6. Optional Opinionated Layer (Phase 2 — Never Pollutes `vein.core`)

| Tier | Package / Entry | Built On (Blood v0.0.23) | Contents |
|---|---|---|---|
| **Tier A: Preset Bundles** | `vein.presets.*` | `pkg/config`, `vein.log`, `vein.trace`, `pkg/log`, `pkg/log.otlp`, `pkg/otel`, `pkg/metrics`, `pkg/ratelimit`, `http.OffloadGate`, `http.BoundServer` | One-line `provide` wiring for env/TOML config, K8s-hardened async JSONL/OTLP logs+traces (`request_id`, W3C `traceparent`, `SchemaProfile` incl. `GcpJson`, Downward API, burst sampling, dynamic level reload, probe unsampling), Prometheus metrics, `SipHash`-keyed token-bucket rate limiting, overload shedding, RFC 10008 CORS, and ordered `SIGTERM` drain. |
| **Tier B: Ejectable Recipes** | `vein add <recipe> [--dry-run] [--diff]` | Plain `.blood` files + sibling `*_tests.blood` + `@budget` guards | Keyset pagination helpers, idempotency-key store (storage-agnostic trait), audit-event sink, health/readiness probes, reverse-proxy trusted-header auth extractor (with explicit warning against unaudited `pkg/jwt`). |
| **Tier C: Blueprints** | `vein new <app> --preset <name\|git-url>` | `vein-cli` templates | `minimal`, `production-proxy` (with Caddy/Envoy configs & Unix socket wiring), plus private Git blueprint support. |

---

## 7. Deferred Scope: SQL Stack Boundary

SQL schema DSL, SQL query building, SQL migrations, and Testcontainers (`marrow.*`) are **deferred to a separate plan**. To ensure `vein` never blocks or entangles that future work, `vein` enforces only **four tiny boundary rules**:
1. Zero dependencies on `sql`, `pg`, `bsqlite`, or `marrow.*` in `vein.core`, `vein.log`, `vein.trace`, `vein.http`, `vein.test`, or `vein-cli`.
2. Any database/repository dependency is an ordinary Blood `service` passed via `needs { ... }` and wired once at `main`/`test` via `provide { ... }`.
3. `vein.core.Context.loaders: Option<LoaderSlot>` stays opaque (reserved for future request-scoped DataLoaders / transaction handles).
4. `vein-cli` reserves the `db` subcommand slot so a future standalone `marrow-cli` library can plug straight into `vein db ...` without flag drift.

---

## 8. Phased Implementation Plan & Verification Gates

### Phase 0 — Blood `v0.0.23` Feasibility Spike (1–2 days, throwaway tests)
Before locking public APIs, write minimal runnable tests in a scratch package to verify the **5 load-bearing mechanics**:
1. **`http.Exchange` + `shareable http.WorkerHandler` + `http.WorkerPool` + `http.TestServer`:** Confirm a `BodyPlan.Worker` route executes off-reactor through `WorkerLane` + `WorkerHandler` + `OffloadGate` (verifying `shareable service` requirements on worker `needs` and `TestServer` behavior on `BodyPlan.Worker` routes) and returns cleanly via `TestServer` and `BoundServer.bind_unix`.
2. **`http.Method.Query` wire semantics:** Verify `http.parse_method`, `TestReq.new(.Query, ...)`, `http.redirects_to_get(301/302/307/308, .Query)`, and `CorsConfig` with `QUERY`.
3. **Wrapping `layer`s + generated group wrappers:** Confirm multi-layer `provide` ordering, `..` forwarding, LIFO cleanup, and exact `needs`/`fails` propagation on a generated per-group wrapper.
4. **`cache.Loading` + `std.SecureMap.with_key`:** Verify `Portable`/`Shareable` constraints for cached `QueryCache` entries and `SipHash` key setup without allocating per request.
5. **`cli.Spec` + `cli.sub` + `cli.ErrorStyle.Json` + `std.Log`/`pkg/log` + `pkg/otel` + `SseHub.claim_reactor`:** Verify structured JSON CLI errors under `Stdio.Capture`, verify `log.Filter` + `log.With` + `log.Ring` + `linear struct std.log.Span` layer stacking, verify `otel.{extract_trace_context, inject_trace_context, SharedBatchProcessor, IdGenerator.seeded}`, and verify whether `SseHub.publish` from a `fork` wakes the server promptly on `v0.0.23` (`#4078` status check).

*Exit criteria:* All 5 checks pass under `blood test` (or any quirk is recorded as a concrete constraint before Phase 1 starts).

### Phase 1 — Core Vertical Slice (`vein.core`, `vein.log`, `vein.trace`, `vein.http`, `vein.test`, `vein-cli`)
- Deliver:
  - `vein.core`: `Context` (full correlation envelope), `Error`, `ErrorMode`, `OpKind`, `ProtocolTag`, `SchemaIR` (all 6 seams), pure `ResponseTransform`.
  - `vein.log` (foundation): CRI-safe atomic single-line JSONL sink (`<= 14 KiB` cap + `truncated: true`), `layer vein.log.Redactor` (sensitive keys + ANSI/control strip + `QUERY` body privacy), `VEIN_LOG`/`BLOOD_LOG` filter wiring, wide-event HTTP access log with `request_id`/`trace_id`/`span_id`/`parent_span_id` correlation and `2xx` health-probe demotion.
  - `vein.trace` (foundation): explicit `RequestIdPolicy`, `X-Request-Id` echo on every response + Problem Details, W3C `traceparent`/`tracestate`/allowlisted `baggage` extraction, root `Server` span, `in_span` child helper, outbound `ClientPropagator` / `inject_http`, `MemoryCollector` + `otel.IdGenerator.seeded` test harness.
  - `vein.http`: `http.Exchange` adapter, `BodyPlan.Worker` dispatch, RFC 9457 `ProblemDetails` mapping, `CorsConfig` with `QUERY`, full RFC 10008 `QUERY` enforcement (`400`/`415`/`Accept-Query`/`422`/`406`/`OPTIONS`/`HEAD`, `Location`/`Content-Location` opaque handle store + companion `GET`, `Cache-Control: private` default, `cache.Loading`-backed `QueryCache`, `compat_post_fallback` with `Deprecation`/`Sunset`), `BoundServer` TCP + Unix socket runner, OpenAPI 3.2 exporter.
  - `vein.test`: consumer-facing `test_deps` package with `TestExchange` (runs both `Inline` and `Worker` lanes), `.query(target)`, RFC 10008 assertion helpers, non-trapping `expect_*` helpers, `log.Ring` + `MemoryCollector` span-tree assertions, and ergonomic single-call `Harness` / `with_app(...)` (`M1.6`).
  - `vein-cli`: `new` (minimal), `map`, `openapi`, `gen`, `doctor` (initial drift + unaudited crypto/TLS checks), `guide`.
  - `skills/vein/SKILL.md` + `blood-lint.json` (`{"lexicon": true}`).
  - `examples/notes-api`: realistic API exercising `GET`, `POST`, `QUERY` (with `Location` + `Content-Location` + `QueryCache` + `compat_post_fallback`), worker offloading, end-to-end `X-Request-Id` + `traceparent` -> child span -> outbound call -> correlated `vein.log` wide-event access log, OpenAPI 3.2 export, `vein.test` suite, and live curl test through Caddy/local Unix socket.
- *Pre-Phase 2 refinement (`M1.6`):* OpenAPI 3.2-only simplification (`P1-19`), consumer `vein.test` single-call harness (`P1-20`), and zero-warning `blood lint` cleanup (`P1-21`).
- *Verification gates:*
  ```sh
  blood test                                   # fast inner loop (all packages + examples)
  vein gen --check && vein openapi --check     # zero codegen/spec drift
  blood --json check && blood lint             # zero type/ownership/lexicon errors
  blood build                                  # native vein-cli + notes-api binaries
  ```

### Phase 2 — Production Ergonomics, K8s Hardening & Presets
- Deliver `vein.log` K8s hardening (non-blocking bounded async writer, priority drop + `vein_log_dropped_total`, Downward API `k8s_resource_from_env()`, `SchemaProfile` incl. `GcpJson` Cloud Trace links, burst sampling with `suppressed_count`, dynamic level reload, dual `pkg/log.otlp` wiring), `vein.trace` K8s hardening (`otel.SharedBatchProcessor`, `otel.OtlpHttpExporter` `Protobuf`+`Gzip`, `otel.Sampler.parent_based` + probe unsampling, `vein_trace_dropped_spans_total`, ordered `SIGTERM` drain `http` -> `vein.trace` -> `vein.log`), `vein.presets.*` (`config`, `observability`, `resilience`), `vein add` ejectable recipes (`--dry-run`, `--diff`), full `vein new --preset` blueprints (Caddy/Envoy `X-Request-Id`/`traceparent` configs + reference K8s `Deployment` with `OTEL_*` & Downward API env vars), `vein doctor --strict` (raw print/`dbg()`/`Redactor`/async-sink/outbound trace-propagation checks), and `@budget(max_heap_allocs: 0)` / `blood bench` checks on hot routing/header paths.
- *Verification gates:* Clean scaffold smoke test (`vein new` -> `blood test` -> `blood check && blood lint`), plus zero-allocation regression test on hot pure dispatch paths.

### Phase 3 — Peer Protocols (`vein.grpc`, `vein.gql`)
- Deliver `vein.grpc` over `pkg/grpc` + `pkg/proto` with canonical 17-code error mapping and `grpc.Metadata` propagation (`x-request-id`, `traceparent`, `tracestate`, allowlisted `baggage`).
- Deliver `vein.gql` codegen (shallow per-type dispatchers, `SipKey`-seeded `SecureMap` field tables, deterministic SDL `--check`, per-operation & `BatchFetcher` child spans, breadth-first + linear channel-actor `BatchFetcher`, `graphql-sse` first, optional `graphql-ws` with server WS frame codec over `http.DetachedConn`).
- Adopt `std.meta` `@derive` directly (replacing any superseded descriptor boilerplate cleanly, with zero back-compat shims) once upstream `std.meta` stabilizes.

### Later — Standalone SQL Stack (`marrow.*`)
- Design separately once `vein` Phase 1 is proven: schema DSL, dialect-aware query builder, migration runner/CLI (embedded into `vein db`), and Testcontainers harness.

---

## 9. Pre-Alpha Blood Risk Register

| Risk | Mitigation |
|---|---|
| Breaking compiler/stdlib changes before Blood `1.0` | **Track latest Blood, zero back-compat:** always bump via `blood update` with no compat shims, multi-version branches, or deprecated aliases. Keep `pkg/http` isolated in `pkg/vein/http/adapter.blood` so upgrades are fast and localized; refactor immediately and validate with `blood test && blood --json check && blood lint`. |
| Unaudited Blood crypto/TLS accidentally shipped to prod | Mandatory external TLS termination in docs + templates; `vein doctor --strict` surgically fails if `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, or cryptographic `std.crypto` primitives (excluding HashDoS `SipKey` & zeroization `Secret`/`SecretBytes`) appear in production dependency graphs. |
| Blocking I/O stalling `http.Exchange` reactor | Default domain routes to `BodyPlan.Worker` via `shareable http.WorkerHandler` + `http.WorkerPool` + `http.OffloadGate`; reserve inline `Exchange.handle` execution strictly for pure/probe/cache-hit paths. |
| K8s CRI 16 KiB line splitting & stalled stdout/stderr pipes blocking workers | `vein.log` enforces atomic single-line JSONL capped at `<= 14 KiB` (`truncated: true`), plus a Phase 2 bounded async writer task with priority drop (`Trace`/`Debug` first), `vein_log_dropped_total` metric, and bounded `SIGTERM` flush. |
| Broken `request_id` / trace chain across workers or outbound calls | Explicit correlation envelope on `vein.core.Context` (no thread-locals), safe non-zero `otel.SpanContext` -> `Option<std.log.SpanContext>` bridge, `RequestIdPolicy` validation (`<= 128` ASCII), `ClientPropagator` layer for outbound HTTP (and `grpc.Metadata` in Phase 3), allowlisted `baggage`, ordered `SIGTERM` drain (`http` -> `vein.trace` -> `vein.log`), and `MemoryCollector` chain tests. |
| `v0.0.23` cache path change breaks CI | Document caching `BLOOD_DB` (or `<cache>/v1/ws/`) instead of `<repo>/.blood/` in templates and `SKILL.md`. |
| `std.SecureMap` / `pkg/cache` / `pkg/ratelimit` HashDoS misuse | Use `std.SecureMap.with_key` for untrusted maps, pre-hash untrusted keys with `std.SipHash.sip_hash(..., app_sip_key)` before `cache.Loading` or `ratelimit.KeyedLimiter`, and check via `vein doctor`. |
| Deep generated match blocks hitting resolve-depth limits | Partition `vein gen` output into shallow per-group / per-type functions. |
| Reactor/test traps skipping `defer` | Use non-trapping `vein.test.expect_*?` helpers in resource-holding tests; reserve raw `assert` for pure unit tests. |
| `str.clear()` demoting pure tests to uncacheable | Use `std.bytes.Bytes.clear()` or fresh `let buf: str = ""` in pure code. |
