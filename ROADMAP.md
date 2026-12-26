# Vein Official Roadmap & Execution Tracker

> **Single Official Tracker:** Authoritative roadmap, status dashboard, and task checklist for Vein. Do not create shadow `TODO.md` files.
>
> **Companion Docs:** [README.md](./README.md) (overview & quick start), [PLAN.md](./PLAN.md) (architecture reference), [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) (principles & 9-point pre-change checklist), [docs/DECISIONS.md](./docs/DECISIONS.md) (`ADR-001`–`ADR-017`), [AGENTS.md](./AGENTS.md) (rules & work-loop).

## Current Status

| Field | Value |
|---|---|
| **Toolchain** | `blood 0.0.23` (`#d1b78d0b`, store vintage `#ce5d0f30`) |
| **Last Completed Milestone** | **`M2.2`** — Phase 0 (`6/6`), Phase 1 (`34/34`), Phase 2 (`6/6`) complete |
| **Next Milestone** | **`M3.1`** — `P3-1` (First-class SSE in `vein.http`) |
| **Finish Gate** | `./scripts/check.sh` — passing (`0` lint findings, `0` dead defs, `54/54` tests, `doctor --strict` ok, `0` drift) |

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
    M18 --> M21["M2.1: vein.config & Prod Telemetry"]
    M21 --> M22["M2.2: Recipes & Hardening"]
    M22 --> M31["M3.1: SSE in vein.http"]
    M31 --> M32["M3.2: WebSocket in vein.http"]
    M32 --> M33["M3.3: Realtime Testing & Proxies"]
    M22 --> M41["M4.1: vein.grpc"]
    M32 --> M42["M4.2: vein.gql"]
    M15 -.-> DEFERRED["Deferred: marrow.* SQL Stack"]
```

### Milestone Summary

| Phase | Milestone | Status | Progress | Primary Deliverable | Depends On | Exit Gate |
|---|---|---|---|---|---|---|
| **Phase 0** | **M0** | **Done** | `6/6` | Feasibility spike on Blood `v0.0.23` mechanics + `docs/spike-notes.md` | — | All checks proven or recorded; `cmd/spike/` deleted |
| **Phase 1** | **M1.1** | **Done** | `4/4` | `vein.core` (`caps: []`, `Context`, `Error`, `SchemaIR` + 6 multi-protocol seams) | M0 | `6/7` VM, `7/7` native + `pkg/verify` pass |
| **Phase 1** | **M1.2** | **Done** | `5/5` | `vein.log` -> `vein.trace` -> `vein.http` (`Exchange` + `WorkerHandler` + `BoundServer`) | M1.1 | Socket-free, Unix-socket, redaction & span-chain tests pass |
| **Phase 1** | **M1.3** | **Done** | `4/4` | RFC 10008 `QUERY`, `QueryHandleStore`, `QueryCache`, OpenAPI `3.2.0` | M1.1, M1.2 | Full status/header matrix + `--check` pass |
| **Phase 1** | **M1.4** | **Done** | `4/4` | `vein.test`, `cmd/vein-cli`, `skills/vein/SKILL.md` | M1.2, M1.3 | `MemFs`/`Stdio.Capture` tests + `vein openapi --check` pass |
| **Phase 1** | **M1.5** | **Done** | `1/1` | `examples/notes-api` end-to-end vertical slice | M1.4 | Full check, lint, build & live proxy `curl` pass |
| **Phase 1** | **M1.6** | **Done** | `3/3` | OpenAPI `3.2`-only, `vein.test.Harness`, zero-warning lint | M1.5 | Single-call harness & `blood lint` exits `0` |
| **Phase 1** | **M1.7** | **Done** | `8/8` | Blood-native alignment, security fixes, `ServerLifecycle` shutdown, `ADR-014` | M1.6 | Single-source OpenAPI `3.2`, `Signals.Test`, `doctor --strict`, 0 drift |
| **Phase 1** | **M1.8** | **Done** | `5/5` | Pragmatic standards-first & Blood-stdlib alignment (`ADR-015`) | M1.7 | RFC/OpenAPI/OTel tests + `./scripts/check.sh` pass |
| **Phase 2** | **M2.1** | **Done** | `4/4` | `vein.config` (`.env`/profiles) + cloud-agnostic async `vein.log` & OTLP `vein.trace` (`ADR-016`) | M1.8 | Precedence/redaction, backpressure/drop, `SIGTERM` ordered flush & OTLP tests pass |
| **Phase 2** | **M2.2** | **Done** | `2/2` | `production-proxy` + `.env.example`, strict `doctor`, `@budget` (`vein add` deferred per `ADR-016`) | M2.1 | Scaffold smoke test, `.env` hygiene & zero-alloc hot-path budget pass |
| **Phase 3** | **M3.1** | **Next** | `0/2` | First-class SSE in `vein.http` (`Outcome.Sse`, `SseHub`, `QUERY` + SSE, OpenAPI `3.2.0` `itemSchema`, drain) | M2.2 | `SseHub` fan-out, `QUERY` SSE, `on_close` cleanup, OpenAPI `itemSchema` & drain tests pass |
| **Phase 3** | **M3.2** | Planned | `0/2` | First-class WebSocket in `vein.http` (RFC 6455 inline upgrade, `Origin` allowlist, `DetachedConn`/`Duplex`, `1001` drain) | M3.1 | Handshake/`Origin`/masking/size/UTF-8, ping/pong & `1001` drain tests pass |
| **Phase 3** | **M3.3** | Planned | `0/1` | `vein.test` loopback SSE/WS helpers, proxy blueprints & realtime example slice | M3.2 | Loopback TCP + Unix SSE/WS tests, proxy configs & `doctor --strict` pass |
| **Phase 4** | **M4.1** | Planned | `0/3` | `vein.grpc` over `pkg/grpc` + `pkg/proto` | M2.2 | `vein gen proto --check` + dual HTTP/gRPC trace-chain pass |
| **Phase 4** | **M4.2** | Planned | `0/5` | Code-first `vein.gql`, `BatchFetcher`, `graphql-sse`/`graphql-ws` (over Phase 3 SSE/WS), `std.meta` | M3.2 | `vein gen sdl --check` + N+1/span/subscription tests pass |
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
- [x] **`P1-3`** `SchemaIR`, `OpDef`, and `Registry` introspection with all 6 multi-protocol seams.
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

## Phase 2 — Config / `.env` Management, Lean Prod Telemetry & Hardening (`ADR-016`)

### M2.1 — `vein.config` (`.env`/Env Management) & Cloud-Agnostic Prod Telemetry

- [x] **`P2-1` — `vein.config`: `.env`, `VEIN_ENV` profiles & domain `config.Value` decoders over `pkg/config`**
  - **Deps:** `P1-34` · **Targets:** `pkg/vein/config/{package,env,values,loader,config_tests}.blood`
  - **Scope:** Focused `vein.config` package (`caps: [.Env, .Fs]`, `deps: [config, vein.core]`) over Blood `v0.0.23`'s `pkg/config`; explicit `VEIN_ENV` (`Development`, `Test`, `Production`) precedence (struct defaults -> optional `config.toml` -> optional `.env` -> optional `.env.<profile>` -> optional `.env.local`/`.env.<profile>.local` skipped in `Test` -> `std.sys.Env` via explicit `with_env_keys`/`with_env_prefixed` -> override pairs); secret-safe `config.Value` decoders (`VeinEnv`, `CommaList`, `DurationMs`, `ByteSize`, `LogFormat` [`Pretty`, `Jsonl`], `RequestIdPolicy`, `std.crypto.Secret`) never echoing raw values; secret-safe provenance helper `explain_sources` (key -> `Origin` without values).
  - **Done when:** Deterministic `std.sys.Env.Test` + `std.sys.MemFs` tests verify profile precedence, missing-file no-op, all-errors-at-once parsing, secret redaction, and `explain_sources`.

- [x] **`P2-2` — Composable Vein runtime config blocks & validation**
  - **Deps:** `P2-1` · **Targets:** `pkg/vein/config/{runtime,config_tests}.blood`
  - **Scope:** Composable `@derive(config.Config)` blocks (`ServerConfig`, `LogConfig`, `TraceConfig`, `QueryCacheConfig`) with canonical `*_ENV_KEYS` lists (solving `pkg/config`'s explicit `Snapshot` key-list requirement), cross-field validation, and `Production`-mode checks (refusing insecure dev defaults).
  - **Done when:** Tests verify embedding in an app `@derive(config.Config)` struct, env overrides via `*_ENV_KEYS`, cross-field rejections, and `Production` guardrails.

- [x] **`P2-3` — `vein.log` production hardening: async sink & `Pretty` dev format**
  - **Deps:** `P2-2`, `P1-5` · **Targets:** `pkg/vein/log/{async,pretty,log_tests}.blood`
  - **Scope:** Non-blocking bounded async writer (`std.sync.Channel`, priority drop shedding `Trace`/`Debug` first, `vein_log_dropped_total`, bounded `on_shutdown` flush); `LogFormat` switch between CRI-safe `Jsonl` and `Pretty` dev console output (no vendor-specific `GcpJson`, `k8s_resource_from_env()`, `SIGHUP` TTL reload, or burst sampling).
  - **Done when:** Tests verify stalled-sink priority drops, `SIGTERM` drain flush, and `Pretty` vs. `Jsonl` output parity with redaction intact.

- [x] **`P2-4` — `vein.trace` OTLP export, probe unsampling & ordered shutdown flush**
  - **Deps:** `P2-2`, `P1-6`, `P2-3` · **Targets:** `pkg/vein/trace/{otlp,trace_tests}.blood`
  - **Scope:** `otel.SharedBatchProcessor` + `otel.OtlpHttpExporter` (`Protobuf`, `Gzip`, `from_env()`); `otel.resource_from_env()` (covers K8s via standard `OTEL_RESOURCE_ATTRIBUTES`); `otel.Sampler.parent_based` + probe unsampling (`/healthz`, `/readyz`, `/metrics` unless error/debug); `vein_trace_dropped_spans_total`; ordered `on_shutdown` flush (`otel.OtlpHttpExporter.flush_shared_all` -> `vein.log` async writer).
  - **Done when:** Tests verify probe unsampling, parent-based sampling, drop counter increments, `OTEL_RESOURCE_ATTRIBUTES` merging, and ordered flush.

*(Deferred beyond Phase 2 per `ADR-016`: in-process `pkg/ratelimit` and Redis distributed rate limiting, monolithic `vein.presets` bundle, K8s runtime modules, `GcpJson`, `SIGHUP` TTL level reload, and burst sampling. Local overload protection stays on `http.OffloadGate` -> `503` + `Retry-After`.)*

### M2.2 — Ejectable Recipes, Proxy/Deploy Blueprints & Hardening

*(Deferred: `P2-5` `vein add` ejectable recipes dropped per `ADR-016`; reverse-proxy auth guidance lives in `vein guide auth`.)*

- [x] **`P2-6` — `production-proxy` blueprint, `.env.example` scaffold & git-URL templates**
  - **Deps:** `P2-5` · **Targets:** `templates/production-proxy/`, `cmd/vein-cli/scaffold.blood`
  - **Scope:** `vein new <app>` emits `.env.example` + `.gitignore` rules (`.env`, `.env.local`, `.env.*.local`); `--preset production-proxy` and `--preset <git-url>`; Caddy, Envoy `v1.40+`, nginx configs (forwarding `X-Request-Id`/`traceparent`, documenting nginx `QUERY` limits); Unix-socket wiring; optional static K8s `Deployment` YAML snippet (`OTEL_RESOURCE_ATTRIBUTES`, `terminationGracePeriodSeconds`, `/healthz`/`/readyz` probes); CI template caching `BLOOD_DB`.
  - **Done when:** Fresh scaffold passes `blood test && blood check && blood lint && blood build` and includes `.env.example` + `.gitignore` hygiene.

- [x] **`P2-7` — `vein doctor --strict` (`.env`/security hygiene) & hot-path `@budget` / `blood bench` gates**
  - **Deps:** `P2-6` · **Targets:** `cmd/vein-cli/doctor.blood`, `pkg/vein/http/bench_tests.blood`
  - **Scope:** Fail `--strict` on missing explicit `caps`, unaudited crypto/TLS/BLAKE3 deps, unseeded `std.Map` / unhashed `cache.Loading`, unignored/tracked `.env` files, unredacted secret-named fields in `@derive(config.Config)` structs, raw prints/`dbg()`, missing `Redactor`, outbound `http.Client` without `ClientPropagator`, missing `QUERY` CORS allowlist, or spec drift. Add `@budget(max_heap_allocs: 0)` and `blood bench` baselines for hot pure paths.
  - **Done when:** Negative fixtures trigger expected failures (zero `SipKey` false positives) and hot-path budgets pass.

**Phase 2 Exit Gate:** Fresh `vein new --preset production-proxy` smoke test passes tests, `.env` hygiene, `vein doctor --strict`, check/lint/build, ordered `SIGTERM` flush, and `@budget` checks.

---

## Phase 3 — Realtime HTTP: SSE & WebSockets in `vein.http` (`ADR-017`)

### M3.1 — First-Class Server-Sent Events (`pkg/vein/http/`)

- [ ] **`P3-1` — Typed SSE routes, `QUERY` -> `text/event-stream` & OpenAPI `3.2.0` `itemSchema`**
  - **Deps:** `P2-7` · **Targets:** `pkg/vein/http/{sse,adapter,openapi}.blood`, `pkg/vein/core/openapi.blood`
  - **Scope:** Map `OpKind.Stream` HTTP bindings over `http.Outcome.Sse` and `http.SseConfig` (`max_queue_bytes`, `heartbeat_ms`, `write_timeout_ms`); support both `GET` and RFC 10008 `QUERY` returning `text/event-stream`; pass `Last-Event-ID` cleanly; export OpenAPI `3.2.0` `itemSchema` for `text/event-stream` responses.
  - **Done when:** `GET`/`QUERY` SSE streaming, `Last-Event-ID` echo/resume wiring, and OpenAPI `3.2.0` `itemSchema` snapshot tests pass.

- [ ] **`P3-2` — `SseHub` fan-out lifecycle, `on_close` cleanup, shutdown drain & telemetry**
  - **Deps:** `P3-1` · **Targets:** `pkg/vein/http/{sse,lifecycle,sse_tests}.blood`
  - **Scope:** Integrate `http.SseHub` pub/sub with automatic `unsubscribe_all` in `Exchange.on_close`; enforce bounded per-stream queues and heartbeats; drain active SSE streams cleanly during `ServerLifecycle` shutdown; emit request open span + stream-close summary record (duration, frames sent, close reason — never logging payload bodies).
  - **Done when:** Concurrent `SseHub` fan-out, slow-client queue caps, disconnect `unsubscribe_all`, zero-payload-log, and `Signals.Test` shutdown drain tests pass.

### M3.2 — First-Class WebSockets (RFC 6455 in `pkg/vein/http/`)

- [ ] **`P3-3` — Inline RFC 6455 upgrade handshake & mandatory `Origin` allowlist**
  - **Deps:** `P3-2` · **Targets:** `pkg/vein/http/{ws,adapter}.blood`
  - **Scope:** Map `OpKind.BidiStream` HTTP bindings on the inline `Exchange.handle` lane (`BodyPlan.Discard`; `WorkerHandler` rejects `Outcome.Upgrade` with `501`); validate RFC 6455 headers/version/key (`http.websocket_accept_key`), negotiate `Sec-WebSocket-Protocol`, enforce mandatory explicit `Origin` allowlist against CSWSH, and hand off linear `http.DetachedConn` (with preserved pipelined `buffered` bytes) in `Exchange.on_upgrade` behind a bounded connection permit.
  - **Done when:** Valid upgrades succeed, missing/disallowed `Origin` and malformed upgrade headers fail cleanly, worker-lane upgrades remain blocked, and connection caps shed excess upgrades.

- [ ] **`P3-4` — `DetachedConn` / `Duplex` session loop, RFC 6455 safety, `1001` drain & telemetry**
  - **Deps:** `P3-3` · **Targets:** `pkg/vein/http/{ws,lifecycle,ws_tests}.blood`
  - **Scope:** Frame loop over linear `DetachedConn` / `Duplex` reusing `http.ws_decode_frame`/`ws_encode_frame`; enforce client-to-server masking (`1002`), fragment reassembly with max message size cap (`1009`), UTF-8 validation (`1007`), Ping/Pong + idle timeouts, and guaranteed `defer` fd cleanup; hook into `ServerLifecycle.shutdown_source()` to send `1001 Going Away` before Stage 5 `on_shutdown` hooks run; emit upgrade `AccessRecord`, root span, and disconnect summary (`duration_ms`, frames/bytes in/out, close code — no payload bodies).
  - **Done when:** Text/binary/fragmented round-trips, unmasked `1002`, oversized `1009`, invalid UTF-8 `1007`, ping/pong/idle close, `1001` shutdown drain, and zero-fd-leak tests pass.

### M3.3 — Realtime Testing, Proxy Blueprints & Example

- [ ] **`P3-5` — `vein.test` loopback SSE/WS helpers, proxy snippets & realtime slice**
  - **Deps:** `P3-4` · **Targets:** `pkg/vein/test/{realtime,test_tests}.blood`, `templates/production-proxy/`, `examples/`
  - **Scope:** Add loopback TCP/`/tmp` Unix SSE and WS test helpers in `vein.test` backed by `http.HttpStream.next_sse` and `http.WsConn` (since `http.TestServer` does not drive live `Outcome.Sse` or `Exchange.on_upgrade`); update Caddy, Envoy `v1.40+`, and nginx blueprints with WebSocket `Upgrade`/`Connection` and SSE `X-Accel-Buffering: no`; add an end-to-end realtime feed/chat example slice.
  - **Done when:** Loopback TCP and `/tmp` Unix SSE/WS helper tests, proxy config checks, realtime example tests, and `vein doctor --strict` pass.

**Phase 3 Exit Gate:** Loopback TCP + `/tmp` Unix SSE/WS tests, `Origin`/masking/size/UTF-8 security checks, `Signals.Test` `1001`/SSE drain, OpenAPI `3.2.0` `--check`, and `./scripts/check.sh` pass.

---

## Phase 4 — Peer Protocols (`vein.grpc` & Code-First `vein.gql`)

### M4.1 — `vein.grpc` (`pkg/vein/grpc/`)

- [ ] **`P4-1` — Proto3 generator & 17-code error mapping**
  - **Deps:** `P2-7` · **Targets:** `pkg/vein/grpc/{package,errors}.blood`, `cmd/vein-cli/gen_proto.blood`
  - **Scope:** Deterministic `vein gen proto --check` from `SchemaIR` and exhaustive `vein.core.Error` -> gRPC canonical status code mapping.
  - **Done when:** Proto snapshots are deterministic and all 13 error variants map exhaustively.

- [ ] **`P4-2` — `pkg/grpc` server adapter & metadata trace propagation**
  - **Deps:** `P4-1` · **Targets:** `pkg/vein/grpc/{adapter,grpc_tests}.blood`
  - **Scope:** Adapt onto `grpc.serve_reactor`/`serve_unary_reactor`, `grpc.Metadata`, and `grpc.EnvelopeLimits`; propagate `x-request-id`, `traceparent`, `tracestate`, and allowlisted `baggage`; emit correlated `AccessRecord`s.
  - **Done when:** Unary, streaming, deadline, error-status, and trace-metadata round-trip tests pass.

- [ ] **`P4-3` — Dual HTTP + gRPC example**
  - **Deps:** `P4-2` · **Targets:** `examples/dual-protocol/`
  - **Scope:** Serve identical domain ops/services over `vein.http` (incl. `QUERY`) and `vein.grpc` with HTTP -> gRPC call preserving one `request_id` + `trace_id`.
  - **Done when:** Both transports return consistent data, mapped errors, logs, and connected span trees.

### M4.2 — Code-First `vein.gql` (`pkg/vein/gql/`)

- [ ] **`P4-4` — Deterministic SDL export & query depth/cost budgets**
  - **Deps:** `P2-7` · **Targets:** `pkg/vein/gql/{package,sdl,budget}.blood`, `cmd/vein-cli/gen_gql.blood`
  - **Scope:** Export `schema.graphql` (`vein gen sdl --check`) honoring `InputObject`/`OutputObject`, nullability, `doc`, `deprecated`, and custom scalars; serve `application/graphql-response+json`; enforce `max_depth`/`max_cost`.
  - **Done when:** SDL snapshots are deterministic and over-budget queries fail cleanly.

- [ ] **`P4-5` — Static per-type enum dispatchers & `PartialFields` errors**
  - **Deps:** `P4-4` · **Targets:** `pkg/vein/gql/dispatch.blood`, `cmd/vein-cli/gen_gql.blood`
  - **Scope:** Generate closed `GqlTypeId`/`GqlFieldId` enums, `SipKey`-seeded `SecureMap` field tables, shallow `dispatch_<Type>_field` functions, per-op spans/`AccessRecord`s, and `PartialFields` errors using `Error.path`.
  - **Done when:** Nested queries emit spans and preserve valid sibling fields on partial errors.

- [ ] **`P4-6` — Closure-free, effect-clean `BatchFetcher` DataLoaders**
  - **Deps:** `P4-5` · **Targets:** `pkg/vein/gql/{loader,loader_tests}.blood`
  - **Scope:** `BatchFetcher<K: Eq + std.SipHash, V>` (`fetcher: Self`, no SQL driver) with breadth-first level batching (default, VM-deterministic) and optional scoped linear channel-actor batching; emit child span per `fetch_batch`.
  - **Done when:** 50 parents trigger exactly 1 `fetch_batch` call with aligned results and 1 correlated span.

- [ ] **`P4-7` — Subscriptions (`graphql-sse` first, opt-in `graphql-ws`)**
  - **Deps:** `P4-5`, `P3-2`, `P3-4` · **Targets:** `pkg/vein/gql/{sse,ws}.blood`
  - **Scope:** Layer `graphql-sse` and optional `graphql-ws` directly over `vein.http`'s Phase 3 SSE (`http.SseHub`) and RFC 6455 WebSocket (`DetachedConn`/`Duplex`) engine.
  - **Done when:** Concurrent publish/disconnect tests pass with zero leaked handles.

- [ ] **`P4-8` — Direct `std.meta` `@derive` migration**
  - **Deps:** `P4-5` · **Targets:** `pkg/vein/{core,gql,http}/`
  - **Scope:** Adopt native `std.meta` `@derive` once upstream stabilizes and delete superseded boilerplate (zero back-compat shims).
  - **Done when:** All examples and tests pass with reduced boilerplate.

**Phase 4 Exit Gate:** Dual HTTP + gRPC + GraphQL example passes `blood test`, `vein openapi --check`, `vein gen proto --check`, `vein gen sdl --check`, check/lint, and build.

---

## Deferred Track — Standalone SQL Stack (`marrow.*`)

Out of scope until designed separately (`marrow.{schema,query,migrate,driver,sqlite,pg,test}` + `marrow-cli`). Handoff points reserved in Vein: `vein db` stub, opaque `Context.loaders: Option<LoaderSlot>`, and zero SQL deps inside `vein.*`.

---

## Continuous Latest-Blood Upgrade Playbook

1. **Bump:** `blood update`, then read `~/.blood/toolchains/<new>/share/migrations/UPGRADE.md` and `api-diff.txt`.
2. **Refactor directly:** update `pkg/vein/http/adapter.blood` and affected callers with zero shims or `#cfg` branches.
3. **Sync docs:** update `## Current Status` here plus `README.md`, `PLAN.md`, `docs/DECISIONS.md`, `AGENTS.md`, `skills/vein/SKILL.md`, and `vein guide`.
4. **Verify:** `./scripts/regen.sh && ./scripts/check.sh`.
