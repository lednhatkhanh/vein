# Vein Official Roadmap & Execution Tracker

> **Strategic Roadmap & Milestone Index:** Authoritative high-level roadmap and completed `v0.1.0` archive. **Post-`v0.1.0` live task tracking lives in [GitHub Issues](https://github.com/lednhatkhanh/vein/issues) and [Milestones](https://github.com/lednhatkhanh/vein/milestones)** (see [.agents/workflow.md](./.agents/workflow.md)). Do not create shadow `TODO.md` files.
>
> **Companion Docs:** [README.md](./README.md) (overview & quick start), [PLAN.md](./PLAN.md) (architecture reference), [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) (7 principles & 10-point pre-change checklist), [docs/DECISIONS.md](./docs/DECISIONS.md) (`ADR-001`–`ADR-026`), [docs/designs/README.md](./docs/designs/README.md) (EGM design specs), [docs/upstream-blood.md](./docs/upstream-blood.md) (upstream Blood blockers & `STOP-GAP` tracker), [AGENTS.md](./AGENTS.md) (rules & work-loop).

## Current Status

| Field | Value |
|---|---|
| **Toolchain** | `blood 0.0.28` (`#43475fb3`, store vintage `#b6a0044a`) |
| **Latest Release** | **`v0.4.0`** — latest tagged pre-alpha release ([CHANGELOG.md](./CHANGELOG.md), docs at [lednhatkhanh.github.io/vein](https://lednhatkhanh.github.io/vein/)); Blood `0.0.28`, `ADR-026` three-tier security boundary, and stopgap retirement (`#69`–`#72`) |
| **Live Task Tracker** | [GitHub Issues & Milestones](https://github.com/lednhatkhanh/vein/milestones) (`v0.1.1`–`v0.4.0` shipped; `v0.5.0`, `v0.6.0`, `v0.7.0`, `Backlog — Future Tracks`) |
| **Next Up (Planned)** | **`v0.5.0`** Everyday HTTP, Startup DX & `/readyz` Checks ([`#79`](https://github.com/lednhatkhanh/vein/issues/79), [`#81`](https://github.com/lednhatkhanh/vein/issues/81)) -> **`v0.6.0`** Outbound HTTP Safety & BFF Client Ergonomics ([`#80`](https://github.com/lednhatkhanh/vein/issues/80)) -> **`v0.7.0`** Background Workers, Scheduled Jobs & Shared Runtime ([`#78`](https://github.com/lednhatkhanh/vein/issues/78)) |
| **Backlog** | **`Backlog — Future Tracks`**: `vein.grpc` ([`#2`](https://github.com/lednhatkhanh/vein/issues/2)–[`#4`](https://github.com/lednhatkhanh/vein/issues/4)), `vein.gql` / `std.meta` ([`#5`](https://github.com/lednhatkhanh/vein/issues/5)–[`#9`](https://github.com/lednhatkhanh/vein/issues/9)), optional Redis ([`#10`](https://github.com/lednhatkhanh/vein/issues/10)) |
| **Finish Gate** | `./scripts/check.sh` & `./scripts/security-check.sh [pr|deep]` — enforced in GitHub Actions CI across `linux-x86_64`, `linux-arm64`, and `macos-arm64` |

**Tracker Rules:** All new post-`v0.1.0` work is tracked as **GitHub Issues** with `Closes #<n>` PRs (no duplicate live checkboxes here). Features marked `needs-spec` go through the **Elephant-Goldfish Model (EGM)** in `docs/designs/` before implementation. Follow the engineering rules in [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) and [AGENTS.md](./AGENTS.md).

---

## High-Level Roadmap Overview

```mermaid
flowchart LR
    P0["Phase 0: Spike (M0)"] --> P1["Phase 1: Core, HTTP/QUERY, OpenAPI 3.2 & Shutdown (M1.1-M1.8)"]
    P1 --> P2["Phase 2: vein.config, Async Log/OTLP & Doctor (M2.1-M2.2)"]
    P2 --> M31["M3.1: SSE in vein.http"]
    M31 --> M32["M3.2: WebSocket in vein.http"]
    M32 --> M33["M3.3: Realtime Testing & Chat Slice"]
    M33 --> M34["M3.4: Agent-First Simplification, Runtime, Auth & Packaging"]
    M34 --> M35["M3.5: Security, 2x3 Benchmarks, SQL Example & v0.1.0"]
    M35 --> M36["M3.6: Static-First Docs Site & /llms.txt"]
    M36 --> R010(("v0.1.0–v0.4.0 Shipped"))
    R010 --> V050["v0.5.0: Everyday HTTP, Startup DX & /readyz Checks"]
    V050 --> V060["v0.6.0: Outbound HTTP Safety & BFF Client"]
    V060 --> V070["v0.7.0: Background Workers, pkg/schedule & Shared Runtime"]
    V070 -.-> M41["Backlog: vein.grpc"]
    V070 -.-> M42["Backlog: vein.gql"]
    V070 -.-> DEFERRED["Backlog: Optional Redis"]
```

### Milestone Summary

| Phase | Milestone | Status | Progress | Primary Deliverable | Depends On | Exit Gate |
|---|---|---|---|---|---|---|
| **Phase 0** | **M0** | **Done** | `6/6` | Feasibility spike on Blood `v0.0.23` mechanics + `docs/spike-notes.md` | — | All checks proven or recorded; `cmd/spike/` deleted |
| **Phase 1** | **M1.1** | **Done** | `4/4` | `vein.core` (`caps: []`, `Context`, `Error`, `SchemaIR`) | M0 | `6/7` VM, `7/7` native + `pkg/verify` pass |
| **Phase 1** | **M1.2** | **Done** | `5/5` | `vein.log` -> `vein.trace` -> `vein.http` (`Exchange` + `WorkerHandler` + `BoundServer`) | M1.1 | Socket-free, Unix-socket, redaction & span-chain tests pass |
| **Phase 1** | **M1.3** | **Done** | `4/4` | RFC 10008 `QUERY`, `QueryHandleStore`, `QueryCache`, OpenAPI `3.2.0` | M1.1, M1.2 | Full status/header matrix + `--check` pass |
| **Phase 1** | **M1.4** | **Done** | `4/4` | `vein.test`, `cmd/vein-cli`, `skills/vein/SKILL.md` | M1.2, M1.3 | `MemFs`/`Stdio.Capture` tests + `vein openapi --check` pass |
| **Phase 1** | **M1.5** | **Done** | `1/1` | `examples/notes-api` end-to-end vertical slice | M1.4 | Full check, lint, build & live proxy `curl` pass |
| **Phase 1** | **M1.6** | **Done** | `3/3` | OpenAPI `3.2`-only, `vein.test.Harness`, zero-warning lint | M1.5 | Single-call harness & `blood lint` exits `0` |
| **Phase 1** | **M1.7** | **Done** | `8/8` | Blood-native alignment, security fixes, `ServerLifecycle` shutdown, `ADR-014` | M1.6 | Single-source OpenAPI `3.2`, `Signals.Test`, `doctor --strict`, 0 drift |
| **Phase 1** | **M1.8** | **Done** | `5/5` | Pragmatic standards-first & Blood-stdlib alignment (`ADR-015`) | M1.7 | RFC/OpenAPI/OTel tests + `./scripts/check.sh` pass |
| **Phase 2** | **M2.1** | **Done** | `4/4` | `vein.config` (`.env`/profiles) + cloud-agnostic async `vein.log` & OTLP `vein.trace` (`ADR-016`) | M1.8 | Precedence/redaction, backpressure/drop, `SIGTERM` ordered flush & OTLP tests pass |
| **Phase 2** | **M2.2** | **Done** | `2/2` | `production-proxy` + `.env.example`, strict `doctor`, `@budget` (`vein add` deferred per `ADR-016`) | M2.1 | Scaffold smoke test, `.env` hygiene & zero-alloc hot-path budget pass |
| **Phase 3** | **M3.1** | **Done** | `2/2` | First-class SSE in `vein.http` (`Outcome.Sse`, `SseHub`, `QUERY` + SSE, OpenAPI `3.2.0` `itemSchema`, drain) | M2.2 | `SseHub` fan-out, `QUERY` SSE, `on_close` cleanup, OpenAPI `itemSchema` & drain tests pass |
| **Phase 3** | **M3.2** | **Done** | `2/2` | First-class WebSocket in `vein.http` (RFC 6455 inline upgrade, `Origin` allowlist, `DetachedConn`/`Duplex`, `WsHub`, `1001` drain) | M3.1 | Handshake/`Origin`/masking/size/UTF-8, ping/pong & `1001` drain tests pass |
| **Phase 3** | **M3.3** | **Done** | `1/1` | `vein.test` loopback SSE/WS helpers, proxy blueprints & `examples/realtime-chat` slice | M3.2 | Loopback TCP + Unix SSE/WS tests, proxy configs & `doctor --strict` pass (`63/63` tests) |
| **Phase 3** | **M3.4** | **Done** | `4/4` | **Agent-first ergonomics & simplification (`ADR-018`, `ADR-019`):** pruned `v0.2+` dead seams/duplicates, OpenAPI `{param}` & `RouteSpec.from_op`, zero-closure `ServiceRuntime` (`.env`/`AsyncDrain`/OTLP), all-4-hook `ProxyAuth`, typed handler/test helpers & standalone `.Git` packaging | M3.3 | `67/67` tests, `0` dead, `.env`/`AsyncDrain`/OTLP e2e, all-hook auth/helper tests, zero-FP `doctor` & out-of-repo `vein new` pass |
| **Phase 3** | **M3.5** | **Done** | `4/4` | **`v0.1.0` Release Gate (`ADR-018`, `ADR-019`):** adversarial security suite, right-sized 2×3 benchmarks (Go `net/http` + Rust Axum), authenticated `pkg/sql` CRUD example (`tasks-api`) & release hygiene | M3.4 | Security/ASan/UBSan/fuzz suite, reproducible 2×3 benchmarks (`docs/benchmarks.md`), all 3 examples, `LICENSE`/`SECURITY.md`/`CHANGELOG.md`/`--version`, out-of-repo `vein new` & `./scripts/check.sh` pass |
| **Phase 3** | **M3.6** | **Done** | `3/3` | Static-first pure-Blood docs & benchmarks site (`site/`), `--export-static --base-path`, `pkg/mermaid`, `/llms.txt`, `/llms-full.txt` & GitHub Pages (`ADR-022`, superseding `ADR-020`) | M3.5 | Live at GitHub Pages; `P3-16` completed in [`#1`](https://github.com/lednhatkhanh/vein/issues/1) |
| **Post-`v0.4.0`** | **`v0.5.0`** | Planned | `0/2` | Everyday HTTP, Startup DX & `/readyz` Checks (`ReadinessCheck`, fail-loud boot errors, `Context` helpers, GET `ETag`/`304`, pooled `pkg/pool` + `pkg/sql` recipe) | `v0.4.0` | [`#79`](https://github.com/lednhatkhanh/vein/issues/79), [`#81`](https://github.com/lednhatkhanh/vein/issues/81) (`needs-spec`) |
| **Post-`v0.4.0`** | **`v0.6.0`** | Planned | `0/1` | Outbound HTTP Safety & BFF Client Ergonomics (`decode_client_json<T>`, response byte caps, safe BFF error mapping over `http.Client`) | `v0.5.0` | [`#80`](https://github.com/lednhatkhanh/vein/issues/80) (`needs-spec`) |
| **Post-`v0.4.0`** | **`v0.7.0`** | Planned | `0/1` | Background Workers, Scheduled Jobs & Shared Runtime (`pkg/schedule` cron/interval workers, `SIGTERM` drain, lean transport-neutral runtime seam) | `v0.6.0` | [`#78`](https://github.com/lednhatkhanh/vein/issues/78) (`needs-spec`) |
| **Backlog** | **M4.1** | Backlog | `0/3` | `vein.grpc` over `pkg/grpc` + `pkg/proto` | `v0.7.0` | [`#2`](https://github.com/lednhatkhanh/vein/issues/2)–[`#4`](https://github.com/lednhatkhanh/vein/issues/4) (`Backlog — Future Tracks`, `needs-spec`) |
| **Backlog** | **M4.2** | Backlog | `0/5` | Code-first `vein.gql`, `BatchFetcher`, `graphql-sse`/`graphql-ws`, `std.meta` | `v0.7.0` | [`#5`](https://github.com/lednhatkhanh/vein/issues/5)–[`#9`](https://github.com/lednhatkhanh/vein/issues/9) (`Backlog — Future Tracks`, `needs-spec` / `blocked`) |
| **Later** | **Redis** | Backlog | — | Optional multi-replica Redis store (`QueryHandleStore`, rate limiting); SQL uses Blood `pkg/sql` directly | `v0.7.0` | [`#10`](https://github.com/lednhatkhanh/vein/issues/10) (`Backlog — Future Tracks`) |

---

## Completed `v0.1.0` Phases (Phase 0 – Phase 3 `M3.5`)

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
- [x] **`P1-3`** `SchemaIR`, `OpDef`, and `Registry` introspection. *(Speculative `v0.2+` GraphQL/Federation fields slated for pruning in `P3-6`/`ADR-019`.)*
- [x] **`P1-4`** `vein.core` unit & `verify.property` tests (`6/7` on `--engine vm`, `7/7` native).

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
- [x] **`P1-13`** Pure library OpenAPI `3.2.0` exporter.

**M1.4 — `vein.test`, `cmd/vein-cli` & `SKILL.md`**
- [x] **`P1-14`** `vein.test` harness (`TestExchange`, `query()`, non-trapping `expect_*`, `log.Ring` & `MemoryCollector` assertions).
- [x] **`P1-15`** `vein-cli` core on `cli.Spec`/`cli.ErrorStyle.Json`, versioned `--json` envelope, exit codes `0/1/2/3`, `MemFs`/`Stdio.Capture` tests.
- [x] **`P1-16`** `vein-cli` commands (`new`, `map`, `openapi`, `doctor`, `guide`, `completion`). *(Middleware `gen` dropped in `ADR-014`; dead `db` stub slated for removal in `P3-6`/`ADR-019`.)*
- [x] **`P1-17`** Compact `skills/vein/SKILL.md` (`<= 250` lines).

**M1.5–M1.8 — Vertical Slice, Hardening, Shutdown & Standards Alignment**
- [x] **`P1-18`** `examples/notes-api` end-to-end app (`GET`, `POST`, `QUERY`, handles, cache, `POST` fallback, trace chain, OpenAPI `3.2.0`, Unix socket).
- [x] **`P1-19`** OpenAPI `3.2.0`-only simplification (removed `3.1` branch).
- [x] **`P1-20`** Single-call `vein.test.Harness` / `with_app`.
- [x] **`P1-21`** Zero-warning `blood lint` cleanup across workspace.
- [x] **`P1-22`** Lossless `@derive(std.Json)` `Registry` & single-source `vein.core.openapi_json`.
- [x] **`P1-23`** Blood-native `http.ProblemDetails`, `otel.Baggage`/`parse_tracestate`, `vein.log.Sink` span/float fixes, ECMA-48 CSI/C1/`U+2028` `Redactor`.
- [x] **`P1-24`** `CompiledRoutes` (`http.MethodSet`), `check_request_head` parity, `QueryCache` `scope_key`, hardened `canonicalize_json`, percent-encoding.
- [x] **`P1-25`** Built-in 5-stage graceful shutdown & `shareable service ServerLifecycle` (`Signals.Test`).
- [x] **`P1-26`** Fail-closed `std.cli` parsing (`checked_opt`), `std.json.Writer` envelopes, hardened `vein doctor`, runnable `vein new` scaffold.
- [x] **`P1-27`** `notes-api` security & leak fixes (bounded `Tracer.Batch`, `/readyz`, CSPRNG handles + `304`, `scope_key`, percent-encoded URLs).
- [x] **`P1-28`** Docs sync (`PHILOSOPHY.md`, `DECISIONS.md`, `ROADMAP.md`, `PLAN.md`, `AGENTS.md`, `SKILL.md`, `vein-dev`, `vein guide`).
- [x] **`P1-29`** Dropped `ResponseTransform`, `routes.vein.json` wrapper codegen, and `middleware_group` (`ADR-014`).
- [x] **`P1-30`** Blood `v0.0.23` `std`/`pkg/*` deduplication (`std.url.encode_component`/`push_with_query`, `std.enc.hex_str`, `http.Body.len`, `ProblemDetails.from_status`, `log.own_fields`/`level_at_least`).
- [x] **`P1-31`** HTTP/`QUERY` RFC conformance: RFC 9745 `Deprecation: @<epoch>`, RFC 9651 `Accept-Query`, weak/list `If-None-Match` (`304`), `Vary: Accept`, token `has_cache_directive`, `"about:blank"`, opt-in `WWW-Authenticate`.
- [x] **`P1-32`** OpenAPI `3.2.0` / JSON Schema `2020-12`: `${op.name}_post_compat` `operationId`, nullable unions/`anyOf`, `FieldViolation`, `success_status`/`accepted_media_types`, `{}` for `ScalarKind.Json`, `"default"` problem response.
- [x] **`P1-33`** CSPRNG `vein.trace.new_tracer_state()` + `doctor` `seeded_prod_tracer`; OTel `.Unset`/`.Error`/`record_error`/`sanitize_url_credentials`; RFC 7493 `vein.log.Sink` key guard.
- [x] **`P1-34`** `@derive(std.Json)` in `notes-api` & `vein new` scaffold + regenerated artifacts.

### Phase 2 — Config / `.env` Management, Lean Prod Telemetry & Hardening (`ADR-016`)

**M2.1 — `vein.config` & Cloud-Agnostic Prod Telemetry**
- [x] **`P2-1`** `vein.config`: `.env`, `VEIN_ENV` profiles (`Development`, `Test`, `Production`) & secret-safe `config.Value` decoders over `pkg/config` + `explain_sources`.
- [x] **`P2-2`** Composable runtime config blocks (`ServerConfig`, `LogConfig`, `TraceConfig`, `QueryCacheConfig`), `*_ENV_KEYS`, and `validate_runtime_config`.
- [x] **`P2-3`** `vein.log` production hardening: bounded `AsyncSink`/`AsyncDrain` (priority drop) & `PrettyDev` console format.
- [x] **`P2-4`** `vein.trace` OTLP export helpers, `Sampler.parent_based`, `Tracer.BatchWithProbes`, and ordered `flush_traces_and_logs`.

**M2.2 — Proxy Blueprints & Strict Hygiene**
- [x] **`P2-6`** `production-proxy` blueprint, `.env.example`/`.gitignore` scaffold & git-URL templates. *(`P2-5` `vein add` dropped per `ADR-016`.)*
- [x] **`P2-7`** `vein doctor --strict` (`.env`/secret/client/CORS hygiene) & hot-path `@budget` / `blood bench` gates.

### Phase 3 (`M3.1`–`M3.3`) — Realtime HTTP: SSE & WebSockets in `vein.http` (`ADR-017`)

**M3.1 — First-Class Server-Sent Events (`pkg/vein/http/sse.blood`)**
- [x] **`P3-1`** Typed SSE routes (`OpKind.Stream`), `GET` & RFC 10008 `QUERY` -> `text/event-stream`, `Last-Event-ID`, `SseStart`/`sse_json_frame`, and OpenAPI `3.2.0` `itemSchema`.
- [x] **`P3-2`** `SseHub` fan-out lifecycle, `RealtimeHandle` stream accounting, automatic `on_close` `unsubscribe_all`, shutdown drain, and zero-payload `sse.close` summary telemetry.

**M3.2 — First-Class WebSockets (`pkg/vein/http/ws.blood`)**
- [x] **`P3-3`** Inline RFC 6455 upgrade handshake (`OpKind.BidiStream`, `BodyPlan.Discard`; worker lane `501`), mandatory non-wildcard `Origin` allowlist, subprotocol negotiation, bounded connection permits, and OpenAPI `3.2.0` `101` response export.
- [x] **`P3-4`** `DetachedConn`/`Duplex` session loop (`http.ws_decode_frame`/`ws_encode_frame`), client masking (`1002`), fragment size cap (`1009`), UTF-8 (`1007`), Ping/Pong/idle timeouts, `WsSender` + HashDoS-safe `WsHub`, `ServerLifecycle` `1001 Going Away` drain, and zero-payload `ws.close` telemetry.

**M3.3 — Realtime Testing, Proxy Blueprints & Chat Slice**
- [x] **`P3-5`** Loopback TCP & `/tmp` Unix SSE/WS helpers in `pkg/vein/test/realtime.blood` (`open_sse_*`, `expect_sse_event`, `connect_ws_*`, `expect_ws_*`), SSE/WS proxy configs in `templates/production-proxy/`, and `examples/realtime-chat` end-to-end slice (`63/63` tests passing).

### Phase 3 (`M3.4`–`M3.5`) — Agent-First Simplification & `v0.1.0` Release Gate (`ADR-018`, `ADR-019`)

**M3.4 — Agent-First Simplification, Runtime Bootstrap, Crypto-Free Auth & Standalone Packaging (`ADR-018`, `ADR-019`)**

- [x] **`P3-6` — Zero-bloat `v0.1.0` pruning/deferral, OpenAPI `{param}` conformance & single-source `RouteSpec.from_op`**
  - **Deps:** `P3-5` · **Targets:** `pkg/vein/core/{context,error,schema,op,openapi}.blood`, `pkg/vein/log/{sink,pretty,async}.blood`, `pkg/vein/trace/{context,request_id,spans,otlp}.blood`, `pkg/vein/http/{adapter,codec,handles,openapi,query,server,sse}.blood`, `pkg/vein/test/{assertions,harness}.blood`, `cmd/vein-cli/{main,map}.blood`, `examples/notes-api/`
  - **Scope:**
    1. **Defer `v0.2+` seams & stateful single-node features:** remove `SelectionMask`, `LoaderSlot`, `Context.{selection,max_depth,max_cost,loaders}`, `ProtocolTag.{Grpc,Graphql}`, `ErrorMode.PartialFields`, `Error.path`/`with_path`, `TypeRef.format_sdl`, `ArgDef`, `EntityKeyRef`, `OpDef.{cost_weight,error_mode,needs_tags}`, and `HttpBinding.{supports_equivalent_uri,supports_snapshot_uri}` from `vein.core`; defer `pkg/vein/http/handles.blood` (`QueryHandleStore`, `HANDLE_GET_OFFSET`, `RouteSpec.handle_prefix`, `QueryResult` handle URIs, `expect_location_roundtrip`) to `v0.2+` until shared multi-replica Redis/`marrow.*` backing exists; remove `vein db` stub and `vein map --protocol` flag from `vein-cli`.
    2. **Delete duplicate, leftover & unreachable test-only code (audited via `blood lint --dead`):** delete uncompiled `AdapterExchange`, `execute_request`, and `register_routes`; unused `CodecRegistry`; duplicate `pkg/vein/http/openapi.blood`; leftover `percent_encode_query_component` and `check_query_conditions`; unreachable `publish_sse_tracked`, `push_sse_tracked`, and `RealtimeHandle.record_sse_*`; `serve_*_with_hooks` (unify `run_bound_tcp` / `run_bound_unix` ~200-line duplicate loops); `vein.log.format_for_env` (deduplicating `Sink`/`AsyncSink` record formatting); unused `vein.trace.{resolve_request_id,resolve_request_id_seeded,extract_baggage_allowlisted,format_baggage_header}` + dead `ExportConfig.{probe_paths,unsample_probes,batch}` fields + duplicate `send_traced`/`ClientPropagator` span logic; merge `QueryPolicy` into `RouteSpec` (`produced_media_types`).
    3. **OpenAPI `3.2.0` `{param}` + concise `SchemaIR` + `RouteSpec.from_op`:** auto-extract `{param}` path parameters (and optional query parameter defs on `HttpBinding`) in `vein.core.openapi_json` so CRUD routes pass OpenAPI `3.2.0` validators; add pure `FieldDef.{str,opt_str,id,int64,bool,list_of}` and `TypeDef.{input,output}` builders; add `RouteSpec.from_op(id, op)` and `vein.http.verify_registry_routes(reg, routes)` eliminating `Registry`-vs-`RouteSpec` drift.
  - **Done when:** All deferred/test-only bloat is removed, `blood map --sig 'vein.*'` exposes one canonical API per task, OpenAPI `3.2.0` exports valid `in: "path"`/`"query"` parameters, `verify_registry_routes` catches mismatches, `notes-api` is streamlined, and `./scripts/check.sh` passes with `0` dead defs.

- [x] **`P3-7` — Zero-closure runtime bootstrapper (`ServiceRuntime`) & fix `.env` / `AsyncDrain` / OTLP wiring**
  - **Deps:** `P3-6` · **Targets:** `pkg/vein/http/{package,server,runtime,http_tests}.blood`, `examples/{notes-api,realtime-chat}/main.blood`
  - **Scope:** Add `vein.config` to `pkg/vein/http/package.blood` (`0` new `caps`: `vein.http` already declares `.Env` and `.Fs`); add `ServeConfig.from_runtime(config)` forwarding *all* `RuntimeConfig` knobs (`VEIN_HOST` IPv4 parsing, `VEIN_CORS_ORIGINS`, `VEIN_RETRY_AFTER_SECS`, `VEIN_REQUEST_ID_POLICY`, `VEIN_BAGGAGE_ALLOWLIST`, `VEIN_EXPOSE_TRACEPARENT`); add zero-closure `vein.http.ServiceRuntime.{init, Runtime, serve, serve_with_port_notify, release}` (refined from callback-based `run_service` per Blood `v0.0.23` closure scoping rules, `ADR-019`) collapsing 95-line `main.blood` boilerplate to ~20 lines (built-in `--export-registry`/`--export-openapi`, TCP vs `VEIN_UNIX_SOCKET`, actively spawned `AsyncDrain` background pump + OTLP export loop when `OTEL_EXPORTER_OTLP_ENDPOINT` is configured, `log.Filter.By`, ordered `flush_traces_and_logs` on shutdown, and deterministic handle teardown) while preserving `serve_tcp_with_lifecycle` / `serve_unix_with_lifecycle`.
  - **Done when:** `.env` overrides (`VEIN_HOST`, `VEIN_CORS_ORIGINS`, `VEIN_LOG`), live `AsyncSink` draining during active requests, and OTLP stub export + shutdown flush are verified in tests, and `examples/{notes-api,realtime-chat}/main.blood` adopt `ServiceRuntime`.

- [x] **`P3-8` — All-ingress crypto-free `ProxyAuth`, typed handler/validation/`QUERY` helpers & `vein.test` ergonomics**
  - **Deps:** `P3-7` · **Targets:** `pkg/vein/core/error.blood`, `pkg/vein/http/{auth,extract,query_cache,adapter,http_tests}.blood`, `pkg/vein/test/{client,harness,assertions,realtime,test_tests}.blood`
  - **Scope:**
    1. **Crypto-free `ProxyAuth` across all 4 ingress hooks:** keep `pkg/jwt` banned (`ADR-009`) and skip any in-framework RFC 7662 HTTP client (`ADR-019`). Ship wrapping `Dispatcher` layer `ProxyAuth` guarding **`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, AND `on_ws_upgrade`** (preventing SSE/WS auth bypass), stripping untrusted identity headers, supporting optional constant-time `NonEmptySecret` proxy-header verification, plus `require_principal` / `require_scope` / `require_any_scope` (`401` + `WWW-Authenticate` / `403`).
    2. **Agent-optimal handler helpers:** add default `not_found` bodies on `Dispatcher.{dispatch_inline,dispatch_worker}`; add `classify_route_id` (`Primary`/`PostFallback`, replacing raw `+ FALLBACK_POST_OFFSET` math); add opt-in `probe_routes` / `dispatch_probe`; enforce `Content-Type` on `POST`/`PUT`/`PATCH` and add `decode_json<T>(req)`, typed `path_str`/`path_u64`/`query_str`/`query_u64`/`query_bool`, accumulating `vein.core.Violations` (`422`), and 1-call `QueryCache.get_or_compute`.
    3. **`vein.test` ergonomics:** add `put_json`/`patch_json`/`delete`, `post_json_of<T>`/`put_json_of<T>`/`patch_json_of<T>`/`query_json_of<T>`, and non-trapping `expect_json<T>(res, status)` on `vein.test.App`; stop shadowing outer `http.SseHub` in `TestExchange` (move default `http.SseHub.None` to `Harness.Runtime`); add `@inline` `with_live_tcp` and `with_live_unix` collapsing 45-line realtime server test setup to ~5 lines.
  - **Done when:** Auth tests cover HTTP + SSE + WS + header-spoofing rejection, typed extractor/validation/cache tests pass, and `vein.test` typed JSON + `with_live_tcp`/`with_live_unix` tests pass.

- [x] **`P3-9` — Standalone external `.Git` packaging, single-source `vein new` & zero-false-positive `vein doctor`**
  - **Deps:** `P3-8` · **Targets:** `workspace.blood`, `cmd/vein-cli/{scaffold,doctor,guide,cli_tests}.blood`, `templates/production-proxy/`, `scripts/{check,regen}.sh`
  - **Scope:** Pin `toolchain: "0.0.23"` in `workspace.blood` and scaffolds; ensure `pkg/vein/*` resolve cleanly via external `.Git { url, tag, path }`; update `vein new` to emit standalone `.Git` deps + `grants` + `schema.blood` (`RouteSpec.from_op`) + `ServiceRuntime` (so `vein map` and `vein openapi --check` work on day one) and emit a concise single-proxy default (`deploy/Caddyfile`, with Caddy `forward_auth` & Envoy `jwt_authn` snippets single-sourced in `templates/production-proxy/` and drift-checked in `scripts/check.sh`); add `vein guide realtime`; add `examples/realtime-chat` OpenAPI drift check to `scripts/{regen,check}.sh`; refine `vein doctor` so `--strict` fails only on deterministic security rules while keeping `untraced_http_client`, broad `*token*` field names (ignoring `page_token`/`next_token`/`cursor_token`/`continuation_token`) as advisory warnings, and allowlisting `runtime.blood` `Stdio.write_out` for `--export-*`.
  - **Done when:** Out-of-repo `vein new demo` in `/tmp` passes `blood pkg lock && blood check && blood lint && blood lint --dead && blood test && blood build` + `vein openapi --check` + `vein doctor --strict`, `vein doctor --strict` has zero false positives on `page_token` / helper-wrapped `http.Client`, and template drift checks pass.

**M3.5 — Pre-`v0.1.0` Security Suite, Right-Sized 2×3 Benchmarks, `pkg/sql` Example & Release (`ADR-018`, `ADR-019`)**

- [x] **`P3-10` — Adversarial security test suite, sanitizer/fuzz runs & `SECURITY.md`**
  - **Deps:** `P3-9` · **Targets:** `pkg/vein/http/security_tests.blood`, `pkg/vein/log/log_tests.blood`, `SECURITY.md`, `scripts/`
  - **Scope:** Dedicated adversarial security tests covering HTTP header/CRLF injection, `QUERY` parser differentials (duplicate JSON keys, deep nesting, trailing bytes, content-type sniffing, `scope_key` cross-tenant isolation), WebSocket CSWSH (`Origin` bypass, unmasked `1002`, oversized `1009`, invalid UTF-8 `1007`, connection cap/fd exhaustion), SSE slow-client backpressure, `ProxyAuth` untrusted-header spoofing across HTTP/SSE/WS, CRI/ECMA-48/C1/`U+2028` log injection & config/error secret redaction, HashDoS (`SecureMap` + `SipKey`), Blood sanitizer/fuzz runs (`blood test --asan`/`--ubsan`/`--fuzz` where supported), and `SECURITY.md`.
  - **Done when:** All adversarial security tests, sanitizer/fuzz checks, and `vein doctor --strict` negative fixtures pass cleanly.

- [x] **`P3-11` — Right-sized reproducible 2×3 cross-framework benchmarks (Go `net/http` & Rust Axum)**
  - **Deps:** `P3-9` · **Targets:** `benchmarks/`, `docs/benchmarks.md`
  - **Scope:** Compare `blood build --opt` Vein against **2 lean reference baselines** (**Go `net/http`** and **Rust Axum**) across **3 identical HTTP/`QUERY` workloads**: (1) JSON response ping, (2) path-param + validated `POST` JSON decode, and (3) `QUERY` search with canonicalized `QueryCache` hit & miss — alongside Vein's internal `blood bench` / `@budget` microbenchmarks. Report RPS, p50/p95/p99 latency, and RSS memory with full hardware/compiler/load-generator disclosure and **zero** shortcuts disabling validation, redaction, `scope_key`, or telemetry (`PHILOSOPHY.md` Principle 5).
  - **Done when:** Benchmark harness runs reproducibly end-to-end and `docs/benchmarks.md` publishes verified numbers, methodology, and caveats.

- [x] **`P3-12` — Authenticated `pkg/sql` CRUD reference example & `vein guide db`**
  - **Deps:** `P3-9` · **Targets:** `examples/tasks-api/`, `cmd/vein-cli/guide.blood`
  - **Scope:** Add a realistic authenticated CRUD service backed by Blood `v0.0.23`'s non-`(early)` `pkg/sql` (`sql.sqlite` / `sql.pg`) wired as an ordinary `shareable service` (preserving zero SQL deps inside `vein.*` per `ADR-002`) — showcasing ~20-line `ServiceRuntime`, `vein.config`, `ProxyAuth` + scope guards, `RouteSpec.from_op`, OpenAPI `{param}` drift checks, `decode_json<T>` + `Violations`, `vein.trace.in_span`, and typed `vein.test.Harness` tests — plus `vein guide db`.
  - **Done when:** Every example in `examples/` builds and passes `blood test`, `vein openapi --check`, and `vein doctor --strict`.

- [x] **`P3-13` — `v0.1.0` release hygiene (`LICENSE`, `CHANGELOG.md`, `vein --version` test, `README.md`)**
  - **Deps:** `P3-10`, `P3-11`, `P3-12` · **Targets:** `LICENSE`, `CHANGELOG.md`, `README.md`, `cmd/vein-cli/cli_tests.blood`, `skills/vein/SKILL.md`
  - **Scope:** Add `LICENSE` and `CHANGELOG.md`, verify `vein --version` (`cli.with_version`) in `cli_tests.blood`, and finalize `README.md` (`v0.1.0` scope, Blood `0.0.23` pin, security boundary, benchmark summary linking `docs/benchmarks.md`, examples index, and `v0.2+` roadmap).
  - **Done when:** `vein --version` tests pass, docs are synced, and the full `v0.1.0` release exit gate passes cleanly.

**M3.6 — Official Static-First Documentation Site & Agent Reference (`ADR-022` superseding `ADR-020`, Done)**

Uses pure-Blood **`site/`** (`vein-docs`) built on `md`/`html`/`syntax`/`mermaid`/`color` (zero docs deps in `pkg/vein/*`).

- [x] **`P3-14` — Settle `ADR-020` (Option A: Vein + htmx + `--export-static` + `/llms.txt`) & scaffold `site/` skeleton**
  - **Deps:** `P3-13` · **Targets:** `docs/DECISIONS.md`, `site/{package,pages,app,main,site_tests}.blood`, `site/content/index.md`, `site/static/site.css`, `workspace.blood`, `scripts/check.sh`
  - **Done when:** `ADR-020` recorded, `site/` builds & passes `vein-docs` HTML/htmx/`Accept: text/markdown`/`/llms.txt`/static/XSS/`--export-static` tests, and `./scripts/check.sh` passes (`0` lint, `0` dead defs).
- [x] **`P3-15` — Full documentation content, benchmarks page, dual-theme Stitch design, README redesign, GitHub Pages & machine-readable bundle (`/llms.txt`, `/llms-full.txt`)**
  - Dual-theme Obsidian Ink & Archival Paper docs + `/benchmarks` site (17 Markdown docs, 18 exported HTML pages, 6 SVG logos, 10 dithered PNG illustrations, `⌘K` search, `--base-path`, `404.html`, `.nojekyll`, TOC anchors), `/llms.txt`, `/llms-full.txt`, raw `.md` mirrors, redesigned `README.md`, and `.github/workflows/pages.yml` deployed to GitHub Pages.
- [x] **`P3-16`** — Static-first docs polish (`pkg/syntax` highlighting, `pkg/mermaid` SVGs, unified client subsequence search, static `curl` recipes & mobile polish) -> completed in **GitHub Issue [`#1`](https://github.com/lednhatkhanh/vein/issues/1)** (`v0.1.1 — Docs Polish & Post-Launch`).
- **`v0.1.1` Auth (`ADR-023`)** — Blood `v0.0.23` auth/crypto spike (`#17`), crypto-free core seams (`AuthLayer`, `Authenticator`, OpenAPI `3.2.0` security, `cors_allow_credentials`, `#18`), and cookies/CSRF + quarantined opt-in `pkg/vein/auth/` + `examples/auth-api` (`#19`).

**`v0.1.0` Release Status:** Tagged and published at [`v0.1.0`](https://github.com/lednhatkhanh/vein/releases/tag/v0.1.0).

---

## Planned Post-`v0.4.0` Milestones (`v0.5.0`–`v0.7.0`)

Focused on everyday backend capabilities built strictly on non-`(early)` Blood `0.0.28` primitives (`pkg/schedule`, `pkg/pool`, `pkg/http`, `pkg/sql`, per `ADR-025`) before taking on multi-protocol transports. Live tracking lives in [GitHub Milestones](https://github.com/lednhatkhanh/vein/milestones):

- **`v0.5.0` — Everyday HTTP, Startup DX & `/readyz` Checks:** Pluggable `/readyz` dependency health checks (`ReadinessCheck`, [`#79`](https://github.com/lednhatkhanh/vein/issues/79)) plus fail-loud startup error reporting, `Context.correlation_id()` / `internal_error()`, reusable GET `ETag`/`304`, and a pooled `pkg/pool` + `pkg/sql` migration recipe ([`#81`](https://github.com/lednhatkhanh/vein/issues/81), preserving `ADR-002`'s zero-SQL-deps boundary inside `vein.*`).
- **`v0.6.0` — Outbound HTTP Safety & BFF Client Ergonomics:** Thin `decode_client_json<T>`, explicit response-byte caps, and safe-default BFF error mapping over `http.Client` & `ClientPropagator` ([`#80`](https://github.com/lednhatkhanh/vein/issues/80), without duplicating Blood's `Retry`/`Decompress`/`Redirects`/`BaseUrl` layers per `ADR-024`).
- **`v0.7.0` — Background Workers, Scheduled Jobs & Shared Runtime:** Graceful cron/interval background workers over `pkg/schedule` wired into 5-stage `SIGTERM` drain, plus evaluating a lean transport-neutral runtime seam ahead of future transports ([`#78`](https://github.com/lednhatkhanh/vein/issues/78)).

---

## Backlog — Future Tracks (`vein.grpc` & Code-First `vein.gql`)

Live execution tracking lives in the [`Backlog — Future Tracks` Milestone](https://github.com/lednhatkhanh/vein/milestones) (`#2`–`#10`):

### M4.1 — `vein.grpc` (`pkg/vein/grpc/`)

- **`P4-1`** Proto3 generator (`vein gen proto --check`) & 13-variant `Error` -> gRPC status mapping — [`#2`](https://github.com/lednhatkhanh/vein/issues/2)
- **`P4-2`** `pkg/grpc` server adapter & `grpc.Metadata` W3C/`x-request-id` trace propagation — [`#3`](https://github.com/lednhatkhanh/vein/issues/3)
- **`P4-3`** Dual HTTP + gRPC example preserving one `request_id` + `trace_id` — [`#4`](https://github.com/lednhatkhanh/vein/issues/4)

### M4.2 — Code-First `vein.gql` (`pkg/vein/gql/`)

- **`P4-4`** GraphQL `SchemaIR` extensions, deterministic SDL export (`vein gen sdl --check`) & depth/cost budgets — [`#5`](https://github.com/lednhatkhanh/vein/issues/5)
- **`P4-5`** Static per-type enum dispatchers & partial field errors — [`#6`](https://github.com/lednhatkhanh/vein/issues/6)
- **`P4-6`** Closure-free `BatchFetcher` DataLoaders with child spans — [`#7`](https://github.com/lednhatkhanh/vein/issues/7)
- **`P4-7`** Subscriptions (`graphql-sse` first, opt-in `graphql-ws`) over `vein.http` realtime engine — [`#8`](https://github.com/lednhatkhanh/vein/issues/8)
- **`P4-8`** Direct `std.meta` `@derive` migration once upstream Blood stabilizes — [`#9`](https://github.com/lednhatkhanh/vein/issues/9)

---

## Post-`v0.1.0` Deferred Track — Optional Multi-Replica Redis

Tracked in [`#10`](https://github.com/lednhatkhanh/vein/issues/10) (`Backlog — Future Tracks`). Out of scope for `v0.1.0` until designed separately (optional Redis backing for distributed rate limiting / multi-replica `QUERY` handles). The broad `marrow.{schema,query,migrate,driver,sqlite,pg,test}` + `marrow-cli` SQL stack is retired: SQL apps wire Blood's non-`(early)` `pkg/sql` directly as an ordinary `shareable service` (see `examples/tasks-api` and `/docs/data-sql`, zero SQL/Redis deps inside `vein.*`).

---

## Continuous Latest-Blood Upgrade Playbook

1. **Bump:** `blood update`, then read `~/.blood/toolchains/<new>/share/migrations/UPGRADE.md` and `api-diff.txt`.
2. **Audit `STOP-GAP(blood)` workarounds & blockers:** run `grep -rn 'STOP-GAP(blood)' pkg/ cmd/ scripts/` and review [docs/upstream-blood.md](./docs/upstream-blood.md) to delete every temporary Layer 2 workaround whose upstream Blood primitive has landed (`ADR-025`) and check newly unblocked Layer 1 subsystems.
3. **Refactor directly:** update `pkg/vein/http/adapter.blood`, `blood rewrite --pass`, `blood lint --fix`, and affected callers with zero shims or `#cfg` branches.
4. **Sync docs:** update `## Current Status` here plus `README.md`, `PLAN.md`, `docs/DECISIONS.md`, `docs/upstream-blood.md`, `AGENTS.md`, `skills/vein/SKILL.md`, `site/`, and `vein guide`.
5. **Verify:** `./scripts/regen.sh && ./scripts/check.sh && ./scripts/security-check.sh pr`.
