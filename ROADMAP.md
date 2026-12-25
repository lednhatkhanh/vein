# Vein Official Roadmap & Execution Tracker

> **Single Official Tracker:** Authoritative roadmap, status dashboard, and task checklist for Vein. Do not create shadow `TODO.md` files.
>
> **Companion Docs:** [README.md](./README.md) (overview & quick start), [PLAN.md](./PLAN.md) (architecture reference), [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) (principles & 9-point pre-change checklist), [docs/DECISIONS.md](./docs/DECISIONS.md) (`ADR-001`–`ADR-015`), [AGENTS.md](./AGENTS.md) (rules & work-loop).

## Current Status

| Field | Value |
|---|---|
| **Toolchain** | `blood 0.0.23` (`#d1b78d0b`, store vintage `#ce5d0f30`) |
| **Last Completed Milestone** | **`M1.8`** — Phase 0 (`6/6`), Phase 1 (`34/34`) complete |
| **Next Milestone** | **`M2.1`** — `P2-1` (Config preset over `pkg/config`) |
| **Finish Gate** | `./scripts/check.sh` — passing (`0` lint findings, `0` dead defs, `42/42` tests, `doctor --strict` ok, `0` drift) |

**Tracker Rules:** `[ ]` pending · `[~]` in progress · `[x]` done (**only** after `./scripts/check.sh` passes). Every item uses a stable `P<phase>-<n>` ID. Update `## Current Status`, the `Milestone Summary` table, and the task checkbox whenever starting, adding, scoping, or finishing work. Follow the engineering rules in [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) and [AGENTS.md](./AGENTS.md).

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
    M15 --> M16["M1.6: OpenAPI 3.2-only, Harness & Lint"]
    M16 --> M17["M1.7: Hardening & Graceful Shutdown"]
    M17 --> M18["M1.8: Standards & Blood-Stdlib Alignment"]
    M18 --> M21["M2.1: K8s Log/Trace & Presets"]
    M21 --> M22["M2.2: Recipes & Hardening"]
    M22 --> M31["M3.1: vein.grpc"]
    M22 --> M32["M3.2: vein.gql"]
    M15 -.-> DEFERRED["Deferred: marrow.* SQL Stack"]
```

### Milestone Summary

| Phase | Milestone | Status | Progress | Primary Deliverable | Depends On | Exit Gate |
|---|---|---|---|---|---|---|
| **Phase 0** | **M0** | **Done** | `6/6` | Feasibility spike on Blood `v0.0.23` mechanics + `docs/spike-notes.md` | — | All checks proven or recorded; `cmd/spike/` deleted |
| **Phase 1** | **M1.1** | **Done** | `4/4` | `vein.core` (`caps: []`, `Context`, `Error`, `SchemaIR` + 6 Phase 3 seams) | M0 | `6/7` VM, `7/7` native + `pkg/verify` pass |
| **Phase 1** | **M1.2** | **Done** | `5/5` | `vein.log` -> `vein.trace` -> `vein.http` (`Exchange` + `WorkerHandler` + `BoundServer`) | M1.1 | Socket-free, Unix-socket, redaction & span-chain tests pass |
| **Phase 1** | **M1.3** | **Done** | `4/4` | RFC 10008 `QUERY`, `QueryHandleStore`, `QueryCache`, OpenAPI `3.2.0` | M1.1, M1.2 | Full status/header matrix + `--check` pass |
| **Phase 1** | **M1.4** | **Done** | `4/4` | `vein.test`, `cmd/vein-cli`, `skills/vein/SKILL.md` | M1.2, M1.3 | `MemFs`/`Stdio.Capture` tests + `vein openapi --check` pass |
| **Phase 1** | **M1.5** | **Done** | `1/1` | `examples/notes-api` end-to-end vertical slice | M1.4 | Full check, lint, build & live proxy `curl` pass |
| **Phase 1** | **M1.6** | **Done** | `3/3` | OpenAPI `3.2`-only, `vein.test.Harness`, zero-warning lint | M1.5 | Single-call harness & `blood lint` exits `0` |
| **Phase 1** | **M1.7** | **Done** | `8/8` | Blood-native alignment, security fixes, `ServerLifecycle` shutdown, `ADR-014` | M1.6 | Single-source OpenAPI `3.2`, `Signals.Test`, `doctor --strict`, 0 drift |
| **Phase 1** | **M1.8** | **Done** | `5/5` | Pragmatic standards-first & Blood-stdlib alignment (`ADR-015`) | M1.7 | RFC/OpenAPI/OTel tests + `./scripts/check.sh` pass |
| **Phase 2** | **M2.1** | **Next** | `0/5` | K8s log/trace hardening + `vein.presets` | M1.8 | Backpressure/drop, `SIGTERM` flush, Downward API, OTLP tests pass |
| **Phase 2** | **M2.2** | Planned | `0/3` | `vein add` recipes, `production-proxy` + K8s blueprint, strict `doctor`, `@budget` | M2.1 | Scaffold smoke test + zero-alloc hot-path budget pass |
| **Phase 3** | **M3.1** | Planned | `0/3` | `vein.grpc` over `pkg/grpc` + `pkg/proto` | M2.2 | `vein gen proto --check` + dual HTTP/gRPC trace-chain pass |
| **Phase 3** | **M3.2** | Planned | `0/5` | Code-first `vein.gql`, `BatchFetcher`, `graphql-sse`, opt-in `graphql-ws`, `std.meta` | M2.2 | `vein gen sdl --check` + N+1/span/subscription tests pass |
| **Later** | **SQL** | Deferred | — | Separate `marrow.*` plan (`schema`, `query`, `migrate`, `test`) | M1.5 | Separate roadmap & plan |

---

## Completed Phases (Phase 0 & Phase 1)

### Phase 0 — Blood `v0.0.23` Feasibility Spike (M0)

- [x] **`P0-1`** Repo, manifest `caps`/`grants`, and `{"lexicon": true}` lint bootstrap (`workspace.blood`, `blood-lint.json`).
- [x] **`P0-2`** `http.Exchange` + `shareable http.WorkerHandler` + `TestServer` + `BoundServer.bind_unix` spike.
- [x] **`P0-3`** `http.Method.Query` wire semantics (`parse_method`, `redirects_to_get`, `CorsConfig`) spike.
- [x] **`P0-4`** Wrapping `layer`s, static wrapper `needs`/`fails`, and `CancelToken` portability spike.
- [x] **`P0-5`** `cache.Loading` + `SipHash`, `std.SecureMap.with_key`, `cli.Spec`, `std.Log`/`pkg/otel`, and `SseHub` wakeup spike.
- [x] **`P0-6`** Recorded empirical findings in [docs/spike-notes.md](./docs/spike-notes.md) and deleted `cmd/spike/`.

### Phase 1 — Core Vertical Slice, Hardening & Standards Alignment (`M1.1`–`M1.8`)

**M1.1 — `vein.core` (`caps: []`, `deps: []`)**
- [x] **`P1-1`** Core manifest, `OpKind`/`ProtocolTag`/`ErrorMode`, `FieldViolation`, and 13-variant `Error`.
- [x] **`P1-2`** `Context` correlation envelope (`cancelled: bool`, no `CancelToken`). *(Pure `ResponseTransform` dropped in `P1-29`/`ADR-014`.)*
- [x] **`P1-3`** `SchemaIR`, `OpDef`, and `Registry` introspection with all 6 Phase 3 seams.
- [x] **`P1-4`** `vein.core` unit & `verify.property` tests (`6/7` on `--engine vm`, `7/7` native after `P1-22` & `P1-29`; `Registry validation` hits Blood `v0.0.23`'s 64 MiB VM byte cap).

**M1.2 — Bottom-Up `vein.log` -> `vein.trace` -> `vein.http`**
- [x] **`P1-5`** `vein.log`: CRI-safe JSONL (`<= 14 KiB`), `Redactor`, `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` + `2xx` probe demotion.
- [x] **`P1-6`** `vein.trace`: `RequestIdPolicy`, W3C extraction, non-zero `SpanContext` bridge, `in_span*`, `ClientPropagator`, `MemoryCollector`.
- [x] **`P1-7`** Isolated `http.Exchange` + `shareable http.WorkerHandler` adapter (`pkg/vein/http/adapter.blood`).
- [x] **`P1-8`** RFC 9457 `ProblemDetails` mapping, explicit codecs (no sniffing), and `QUERY`-aware `CorsConfig`.
- [x] **`P1-9`** `BoundServer` TCP + Unix socket runner with structured root error reporting.

**M1.3 — RFC 10008 HTTP `QUERY` & OpenAPI `3.2.0`**
- [x] **`P1-10`** RFC 10008 `QUERY` rules (`400`/`415`/`Accept-Query`/`422`/`406`/`OPTIONS`/`HEAD`, `Cache-Control: private`, opt-in `POST` fallback).
- [x] **`P1-11`** Type-separated `Location` / `Content-Location` handles (`QueryHandleStore.Memory`, auto-registered companion `GET`).
- [x] **`P1-12`** Canonicalized `SipHash`-keyed `QueryCache` over `cache.Loading`.
- [x] **`P1-13`** Pure library OpenAPI exporter. *(Simplified to OpenAPI `3.2.0`-only in `P1-19`.)*

**M1.4 — `vein.test`, `cmd/vein-cli` & `SKILL.md`**
- [x] **`P1-14`** `vein.test` harness (`TestExchange`, `query()`, non-trapping `expect_*`, `log.Ring` & `MemoryCollector` assertions).
- [x] **`P1-15`** `vein-cli` core on `cli.Spec`/`cli.ErrorStyle.Json`, versioned `--json` envelope, exit codes `0/1/2/3`, `MemFs`/`Stdio.Capture` tests.
- [x] **`P1-16`** `vein-cli` commands (`new`, `map`, `openapi`, `doctor`, `guide`, `completion`, reserved `db` stub). *(Middleware wrapper `gen` dropped in `P1-29`/`ADR-014`.)*
- [x] **`P1-17`** Compact `skills/vein/SKILL.md` (`<= 250` lines).

**M1.5 — Vertical Slice**
- [x] **`P1-18`** `examples/notes-api` end-to-end app (`GET`, `POST`, `QUERY`, handles, cache, `POST` fallback, trace chain, OpenAPI `3.2.0`, Unix socket).

**M1.6 — Pre-Phase 2 Refinement**
- [x] **`P1-19`** OpenAPI `3.2.0`-only simplification (`vein.http.openapi(reg)`, removed `3.1` branch).
- [x] **`P1-20`** Single-call `vein.test.Harness` / `with_app` (reduced `notes-api` test setup boilerplate).
- [x] **`P1-21`** Zero-warning `blood lint` cleanup across workspace.

**M1.7 — Hardening, Blood-Native Alignment & Built-In Graceful Shutdown**
- [x] **`P1-22`** Lossless `@derive(std.Json)` `Registry` & single-source `vein.core.openapi_json` (removed stub CLI renderer).
- [x] **`P1-23`** Blood-native `http.ProblemDetails`, `otel.Baggage`/`parse_tracestate`, `vein.log.Sink` span/float fixes, stricter `Redactor` (ECMA-48 CSI/C1/`U+2028`).
- [x] **`P1-24`** `CompiledRoutes` (`http.MethodSet`), `check_request_head` policy/telemetry parity, `QueryCache` `scope_key`, hardened `canonicalize_json`, percent-encoding.
- [x] **`P1-25`** Built-in 5-stage graceful shutdown & `shareable service ServerLifecycle` (`serve_*_with_lifecycle`, `serve_*_with_hooks`, `Signals.Test`).
- [x] **`P1-26`** Fail-closed `std.cli` parsing (`checked_opt`), `std.json.Writer` envelopes, hardened `vein doctor`, runnable `vein new` scaffold.
- [x] **`P1-27`** `notes-api` security & leak fixes: bounded `Tracer.Batch`, `/readyz`, CSPRNG handles + `304`, `QueryCache` `scope_key`, percent-encoded outbound URL.
- [x] **`P1-28`** Docs sync (`PHILOSOPHY.md`, `DECISIONS.md`, `ROADMAP.md`, `PLAN.md`, `AGENTS.md`, `SKILL.md`, `vein-dev`, `vein guide`).
- [x] **`P1-29`** Dropped `ResponseTransform`, `routes.vein.json` wrapper codegen, and `middleware_group` (`ADR-014`).

**M1.8 — Pragmatic Standards-First & Blood-Stdlib Alignment (`ADR-015`)**
- [x] **`P1-30`** Blood `v0.0.23` `std`/`pkg/*` deduplication (`std.url.encode_component`/`push_with_query`, `std.enc.hex_str`, `http.Body.len`, `ProblemDetails.from_status`, `log.own_fields`/`level_at_least`, `eq_ignore_ascii_case`).
- [x] **`P1-31`** HTTP/`QUERY` RFC conformance: RFC 9745 `Deprecation: @<epoch>`, RFC 9651 `Accept-Query` validation, weak/list `If-None-Match` (`304` on `QUERY`), `Vary: Accept`, token `has_cache_directive`, `"about:blank"` Problem Details, opt-in `WWW-Authenticate`.
- [x] **`P1-32`** OpenAPI `3.2.0` / JSON Schema `2020-12`: unique `${op.name}_post_compat` `operationId`, nullable unions/`anyOf`, `FieldViolation` + `ProblemDetails.errors`, `success_status`/`accepted_media_types`, `{}` for `ScalarKind.Json`, `"default"` problem response.
- [x] **`P1-33`** CSPRNG `vein.trace.new_tracer_state()` in prod + `vein new` `otel` dep + `doctor` `seeded_prod_tracer`; OTel `.Unset`/`.Error`/`record_error`/low-cardinality client spans/`sanitize_url_credentials`; RFC 7493 `vein.log.Sink` duplicate/reserved-key guard.
- [x] **`P1-34`** `@derive(std.Json)` in `notes-api` & `vein new` scaffold + docs sync + regenerated artifacts.

**Phase 1 Exit Gate:** `./scripts/check.sh` (fmt-check, `blood check`, `blood lint`, `blood lint --dead`, `blood test`, build, `vein doctor --strict`, zero drift).

---

## Phase 2 — Production Ergonomics, K8s Hardening & Presets

### M2.1 — K8s Production Logging/Tracing Hardening & `vein.presets`

- [ ] **`P2-1` — Config preset over `pkg/config`**
  - **Deps:** `P1-34` · **Targets:** `pkg/vein/presets/{package,config}.blood`
  - **Scope:** `@derive(config.Config)` server settings (listen TCP/Unix, workers, offload cap, body budgets, CORS origins, `QueryCache` TTL, logger profile/level/CRI cap/queue size, `RequestIdPolicy`, baggage allowlist, OTLP sampler/endpoint, redaction, origin tracking).
  - **Done when:** Unit tests verify TOML + `.env` + env override precedence and secret redaction.

- [ ] **`P2-2` — `vein.log` K8s production hardening**
  - **Deps:** `P2-1`, `P1-5` · **Targets:** `pkg/vein/log/{k8s,async,sampler,log_tests}.blood`
  - **Scope:** Non-blocking bounded async writer (`std.sync.Channel`, priority drop shedding `Trace`/`Debug` first, `vein_log_dropped_total`, bounded `on_shutdown` flush); `k8s_resource_from_env()` mapping Downward API (`POD_NAME`, `POD_NAMESPACE`, `NODE_NAME`, `CONTAINER_NAME`) + service attrs via `log.With`; `SchemaProfile` (`OtelJson`, `GcpJson` Cloud Trace deep links, `PrettyDev`); `SipHash`-keyed burst sampling (`suppressed_count`); dynamic `Atomic<u8>` level reload (`SIGHUP`/admin hook, optional TTL revert); dual `pkg/log.otlp` stacking.
  - **Done when:** Tests verify stalled-sink priority drops, `SIGTERM` drain flush, Downward API mapping, `GcpJson` fields, burst `suppressed_count`, and dynamic level revert.

- [ ] **`P2-3` — `vein.trace` K8s production hardening**
  - **Deps:** `P2-1`, `P1-6`, `P2-2` · **Targets:** `pkg/vein/trace/{k8s,trace_tests}.blood`
  - **Scope:** `otel.SharedBatchProcessor` + `otel.OtlpHttpExporter` (`Protobuf`, `Gzip`, `from_env()`); merged Downward API + `otel.resource_from_env()` SemConv attrs; `otel.Sampler.parent_based` + probe unsampling (`/healthz`, `/readyz`, `/metrics` unless error/debug); `vein_trace_dropped_spans_total` via `pkg/metrics`; ordered `on_shutdown` flush (`otel.OtlpHttpExporter.flush_shared_all` -> `vein.log` async writer).
  - **Done when:** Tests verify probe unsampling, parent-based sampling, drop counter increments, and ordered flush.

- [ ] **`P2-4` — Observability preset bundle**
  - **Deps:** `P2-2`, `P2-3` · **Targets:** `pkg/vein/presets/observability.blood`
  - **Scope:** Root `provide` bundle combining `vein.log` K8s sink + `Redactor`, `vein.trace` batch exporter + `ClientPropagator`, `pkg/log.otlp`, and `pkg/metrics`.
  - **Done when:** Loopback test captures correlated JSONL log, span tree, and incremented metrics.

- [ ] **`P2-5` — Resilience & security preset bundle**
  - **Deps:** `P2-1` · **Targets:** `pkg/vein/presets/resilience.blood`
  - **Scope:** Composable `provide` bundle wiring `SipHash`-keyed `pkg/ratelimit.KeyedLimiter`, `http.OffloadGate` defaults, ordered `on_shutdown` flush hooks, and strict RFC 10008 `QUERY` CORS/body defaults.
  - **Done when:** Tests verify `429` + `Retry-After`, overload `503`, and clean ordered drain.

### M2.2 — Ejectable Recipes, Blueprints & Hardening

- [ ] **`P2-6` — `vein add` recipe engine + core recipes**
  - **Deps:** `P2-5` · **Targets:** `cmd/vein-cli/scaffold.blood`, `recipes/`
  - **Scope:** `vein add <recipe> [--dry-run] [--diff] [--force] [--json]` shipping owned `.blood` + `*_tests.blood`: `health-probes`, `idempotency-store` (`Idempotency-Key` draft), `keyset-pagination`, `audit-sink`, `proxy-auth` (warns against unaudited `pkg/jwt`).
  - **Done when:** Each recipe ejects cleanly, passes `--dry-run`/`--diff`, and passes its own `blood test`.

- [ ] **`P2-7` — `production-proxy` + K8s `Deployment` blueprint & git-URL templates**
  - **Deps:** `P2-6`, `P2-4` · **Targets:** `templates/production-proxy/`, `cmd/vein-cli/scaffold.blood`
  - **Scope:** `vein new <app> --preset production-proxy` and `--preset <git-url>`; Caddy, Envoy `v1.40+`, nginx configs (forwarding `X-Request-Id`/`traceparent`, documenting nginx `QUERY` limits); Unix-socket wiring; K8s `Deployment` snippet (Downward API, `OTEL_*`, `terminationGracePeriodSeconds`, probes); CI template caching `BLOOD_DB`.
  - **Done when:** Fresh scaffold passes `blood test && blood check && blood lint && blood build`.

- [ ] **`P2-8` — `vein doctor --strict` & hot-path `@budget` / `blood bench` gates**
  - **Deps:** `P2-7` · **Targets:** `cmd/vein-cli/doctor.blood`, `pkg/vein/http/bench_tests.blood`
  - **Scope:** Fail `--strict` on missing explicit `caps`, unaudited crypto/TLS/BLAKE3 deps, unseeded `std.Map` / unhashed `cache.Loading` or `ratelimit.KeyedLimiter`, raw prints/`dbg()`, missing `Redactor`/async sink in prod presets, outbound `http.Client` without `ClientPropagator`, missing `QUERY` CORS allowlist, or spec drift. Add `@budget(max_heap_allocs: 0)` and `blood bench` baselines for hot pure paths.
  - **Done when:** Negative fixtures trigger expected failures (zero `SipKey` false positives) and hot-path budgets pass.

**Phase 2 Exit Gate:** Fresh `vein new --preset production-proxy` + `vein add` smoke test passes tests, `vein doctor --strict`, check/lint/build, ordered `SIGTERM` flush, and `@budget` checks.

---

## Phase 3 — Peer Protocols (`vein.grpc` & Code-First `vein.gql`)

### M3.1 — `vein.grpc` (`pkg/vein/grpc/`)

- [ ] **`P3-1` — Proto3 generator & 17-code error mapping**
  - **Deps:** `P2-8` · **Targets:** `pkg/vein/grpc/{package,errors}.blood`, `cmd/vein-cli/gen_proto.blood`
  - **Scope:** Deterministic `vein gen proto --check` from `SchemaIR` and exhaustive `vein.core.Error` -> gRPC canonical status code mapping.
  - **Done when:** Proto snapshots are deterministic and all 13 error variants map exhaustively.

- [ ] **`P3-2` — `pkg/grpc` server adapter & metadata trace propagation**
  - **Deps:** `P3-1` · **Targets:** `pkg/vein/grpc/{adapter,grpc_tests}.blood`
  - **Scope:** Adapt onto `grpc.serve_reactor`/`serve_unary_reactor`, `grpc.Metadata`, and `grpc.EnvelopeLimits`; propagate `x-request-id`, `traceparent`, `tracestate`, and allowlisted `baggage`; emit correlated `AccessRecord`s.
  - **Done when:** Unary, streaming, deadline, error-status, and trace-metadata round-trip tests pass.

- [ ] **`P3-3` — Dual HTTP + gRPC example**
  - **Deps:** `P3-2` · **Targets:** `examples/dual-protocol/`
  - **Scope:** Serve identical domain ops/services over `vein.http` (incl. `QUERY`) and `vein.grpc` with HTTP -> gRPC call preserving one `request_id` + `trace_id`.
  - **Done when:** Both transports return consistent data, mapped errors, logs, and connected span trees.

### M3.2 — Code-First `vein.gql` (`pkg/vein/gql/`)

- [ ] **`P3-4` — Deterministic SDL export & query depth/cost budgets**
  - **Deps:** `P2-8` · **Targets:** `pkg/vein/gql/{package,sdl,budget}.blood`, `cmd/vein-cli/gen_gql.blood`
  - **Scope:** Export `schema.graphql` (`vein gen sdl --check`) honoring `InputObject`/`OutputObject`, nullability, `doc`, `deprecated`, and custom scalars; serve `application/graphql-response+json`; enforce `max_depth`/`max_cost`.
  - **Done when:** SDL snapshots are deterministic and over-budget queries fail cleanly.

- [ ] **`P3-5` — Static per-type enum dispatchers & `PartialFields` errors**
  - **Deps:** `P3-4` · **Targets:** `pkg/vein/gql/dispatch.blood`, `cmd/vein-cli/gen_gql.blood`
  - **Scope:** Generate closed `GqlTypeId`/`GqlFieldId` enums, `SipKey`-seeded `SecureMap` field tables, shallow `dispatch_<Type>_field` functions, per-op spans/`AccessRecord`s, and `PartialFields` errors using `Error.path`.
  - **Done when:** Nested queries emit spans and preserve valid sibling fields on partial errors.

- [ ] **`P3-6` — Closure-free, effect-clean `BatchFetcher` DataLoaders**
  - **Deps:** `P3-5` · **Targets:** `pkg/vein/gql/{loader,loader_tests}.blood`
  - **Scope:** `BatchFetcher<K: Eq + std.SipHash, V>` (`fetcher: Self`, no SQL driver) with breadth-first level batching (default, VM-deterministic) and optional scoped linear channel-actor batching; emit child span per `fetch_batch`.
  - **Done when:** 50 parents trigger exactly 1 `fetch_batch` call with aligned results and 1 correlated span.

- [ ] **`P3-7` — Subscriptions (`graphql-sse` first, opt-in `graphql-ws`)**
  - **Deps:** `P3-5`, `P0-5` · **Targets:** `pkg/vein/gql/{sse,ws}.blood`
  - **Scope:** `graphql-sse` over `http.SseHub` (`claim_reactor`); optional `graphql-ws` reusing `http.ws_decode_frame`/`ws_encode_frame` over `http.DetachedConn`.
  - **Done when:** Concurrent publish/disconnect tests pass with zero leaked handles.

- [ ] **`P3-8` — Direct `std.meta` `@derive` migration**
  - **Deps:** `P3-5` · **Targets:** `pkg/vein/{core,gql,http}/`
  - **Scope:** Adopt native `std.meta` `@derive` once upstream stabilizes and delete superseded boilerplate (zero back-compat shims).
  - **Done when:** All examples and tests pass with reduced boilerplate.

**Phase 3 Exit Gate:** Dual HTTP + gRPC + GraphQL example passes `blood test`, `vein openapi --check`, `vein gen proto --check`, `vein gen sdl --check`, check/lint, and build.

---

## Deferred Track — Standalone SQL Stack (`marrow.*`)

Out of scope until designed separately (`marrow.{schema,query,migrate,driver,sqlite,pg,test}` + `marrow-cli`). Handoff points reserved in Vein: `vein db` stub, opaque `Context.loaders: Option<LoaderSlot>`, and zero SQL deps inside `vein.*`.

---

## Continuous Latest-Blood Upgrade Playbook

1. **Bump:** `blood update`, then read `~/.blood/toolchains/<new>/share/migrations/UPGRADE.md` and `api-diff.txt`.
2. **Refactor directly:** update `pkg/vein/http/adapter.blood` and affected callers with zero shims or `#cfg` branches.
3. **Sync docs:** update `## Current Status` here plus `README.md`, `PLAN.md`, `docs/DECISIONS.md`, `AGENTS.md`, `skills/vein/SKILL.md`, and `vein guide`.
4. **Verify:** `./scripts/regen.sh && ./scripts/check.sh`.
