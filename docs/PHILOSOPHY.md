# Vein Engineering Philosophy & Pre-Change Checklist

> **Required reading before proposing or making any architectural, API, or behavioral change in Vein.**
>
> Companion docs: [DECISIONS.md](./DECISIONS.md) (settled ADRs), [PLAN.md](../PLAN.md) (validated architecture), [ROADMAP.md](../ROADMAP.md) (official roadmap & execution tracker), [AGENTS.md](../AGENTS.md) (agent work-loop & rules).

---

## 1. The Six Core Principles

1. **Track Latest Blood — Zero Backward Compatibility**
   - Vein tracks the latest Blood toolchain (currently `blood 0.0.23`, `#d1b78d0b`).
   - Refactor call sites directly when Blood changes; delete obsolete code rather than adding shims, deprecated aliases, multi-version branches, or legacy spec outputs (e.g., OpenAPI `3.2` only).
   - Keep upstream touchpoints isolated (e.g., `pkg/vein/http/adapter.blood`) so bumps stay fast and mechanical.

2. **Pragmatic Standards-First — Blood Standards & Normative Open Specifications**
   - Adopt standards fully where they delete custom code, fix bugs/security/interop issues, or unblock real validators; adapt 80/20 pragmatically where full spec compliance adds bloat with low ROI; explicitly record skipped items in [DECISIONS.md](./DECISIONS.md) (`ADR-015`).
   - **Blood standards first:** Follow `blood guide style`, `blood guide naming` (`{"lexicon": true}`, borrowing `as_*` vs owning `to_*` vs consuming `into_*`), `std` (`std.json`, `std.url`, `std.enc`, `std.text`, `std.Log`, `std.SecureMap`, `std.SipHash`, `std.cli`, `std.sys.Signals`), and first-party `pkg/*` (`pkg/http`, `pkg/otel`, `pkg/log`, `pkg/cache`, `pkg/config`, `pkg/ratelimit`, `pkg/metrics`, `pkg/grpc`, `pkg/proto`, `pkg/verify`) before writing any custom helper.
   - **Open specifications on every wire, schema & telemetry boundary:** Follow normative IETF, W3C, OpenAPI, JSON Schema, OpenTelemetry, WHATWG, ECMA, and Kubernetes CRI specs rather than inventing ad-hoc headers, status codes, formats, or conventions:
     - **HTTP, `QUERY` & Caching:** RFC 9110 (HTTP Semantics: weak/list `If-None-Match`, `Vary: Accept` when multi-media, opt-in `WWW-Authenticate`), RFC 9111 (token-aware `no-transform`), RFC 9112 (HTTP/1.1), RFC 10008 (HTTP `QUERY`), RFC 9651 (Structured Field `Accept-Query` List validation & `Deprecation` Date), RFC 9457 (Problem Details defaulting to `"about:blank"`), RFC 9745 (`Deprecation: @<epoch>`), RFC 8594 (`Sunset` `IMF-fixdate`), RFC 3986 (URI Generic Syntax), WHATWG Fetch (CORS).
     - **Schemas & JSON:** OpenAPI `3.2.0` (unique `operationId`, native `query`, `"default"` problem response), JSON Schema `2020-12` (explicit `null` type unions / `anyOf`, `{}` for arbitrary JSON), RFC 8259 (JSON), RFC 7493 (I-JSON: UTF-8, duplicate/reserved-key guard in `vein.log.Sink`).
     - **Observability & Runtime:** W3C Trace Context Level 1 & W3C Baggage, OpenTelemetry Tracing SDK (CSPRNG `vein.trace.new_tracer_state()` in prod, `.Unset` default status, `record_error`, low-cardinality client span names, credential-redacted `url.full`), Kubernetes CRI Log Format (`<= 14 KiB` flat single-line JSONL), ECMA-48 (CSI sequences).
     - **Future Peer Protocols (Phase 3):** Proto3 + gRPC over HTTP/2 + `google.rpc.Code`, GraphQL over HTTP (`application/graphql-response+json`) + GraphQL-SSE + GraphQL-WS (RFC 6455 via `http.ws_decode_frame`/`http.ws_encode_frame`).

3. **Maximize Blood Power — Build Only What Blood Lacks**
   - Before writing any helper, check `std` and first-party `pkg/*` via `blood map --sig`, `blood show --docs`, and `blood guide`.
   - Reuse Blood primitives directly:
     - Serialization & JSON: `@derive(std.Json)`, `std.json.Writer`, `std.json.Doc`, `std.json.Cursor`, `std.json.format_pretty`, `std.json.check_depth_at` / `std.json.MAX_DEPTH`, `std.url.encode_component` / `std.url.push_with_query`, `std.enc.hex_str`, `std.text.eq_ignore_ascii_case`
     - HTTP & routing: `http.Method` (incl. `.Query`), `http.RouterBuilder`, `http.Exchange` + `shareable http.WorkerHandler` + `http.WorkerPool` + `http.OffloadGate`, `http.Body.len`, `http.ProblemDetails` (`ProblemDetails.from_status`) + `http.Response.problem_json`, `http.MethodSet`, `http.CorsConfig`, `http.BoundServer` (`bind`, `bind_unix`), `http.redirects_to_get`, `http.check_conditions`, `http.ws_decode_frame` / `http.ws_encode_frame`, `http.TestServer`
     - Observability: `std.Log`, `std.Redacted<T>`, `pkg/log` (`Filter`, `With`, `Ring`, `own_fields`, `level_at_least`, `push_jsonl`), `pkg/otel` (`Tracer.new`, `Span.record_error`, `Baggage`, `parse_baggage`, `extract_baggage`, `inject_baggage`, `parse_tracestate`, `SharedBatchProcessor`, `OtlpHttpExporter`, `IdGenerator.seeded`)
     - Caching, CLI & testing: `cache.Loading`, `std.SecureMap.with_key` / `std.SipHash.sip_hash`, `cli.Spec` / `cli.arg` / `cli.matches` / `cli.report` / `cli.ErrorStyle.Json`, `std.sys.Signals.Test`, `std.sys.MemFs`, `std.sys.Clock.Test`, `std.sys.Stdio.Capture`, `std.sys.Random.Fixed`, `pkg/verify`
   - Vein owns only what Blood does not provide: protocol-agnostic `SchemaIR`/operations, complete RFC 10008 HTTP `QUERY` semantics, single-source OpenAPI 3.2 export, CRI-safe logging & redaction, built-in 5-stage graceful shutdown (`ServerLifecycle`), ergonomic consumer test harness (`vein.test`), and agent-first `vein-cli`.

4. **Never Trade Correctness, Security, or Blood Idioms for Speed Shortcuts**
   - Speed comes from Blood's zero-RC buffers, static dispatch, precompiled `CompiledRoutes`, and `OffloadGate` — never from:
     - Skipping input validation, depth limits, trailing-byte checks, or duplicate-key checks.
     - Omitting tenant/principal `scope_key` in caches or using predictable/digest-based handle IDs.
     - Hand-concatenating JSON payloads, Problem Details, CLI envelopes, or URL query strings.
     - Skipping `RequestIdPolicy`, root spans, or `AccessRecord` logging on `check_head` early rejects.
     - Cutting corners around ownership, linear teardown, or `shareable` service invariants.

5. **Explicit Over Implicit**
   - Every `package.blood` declares an explicit `caps` ceiling (deduplicated transitive `grants` live in `workspace.blood`).
   - Every route explicitly declares `http.Method`, path, `ExecutionLane` (`Inline` vs `Worker`), `BodyPlan` / body budget, accepted media types, and `SchemaIR` operation ref.
   - Every handler explicitly declares `needs { ... }` and `fails { ... }`.
   - `compat_post_fallback` and shared caching are strictly opt-in — never implicit.
   - Generated specs (`vein openapi`) and future Phase 3 schema-driven codegen (`vein gen proto|sdl|gql`) are explicit, readable, committed artifacts drift-checked via `--check`.

6. **Strong, Extendable, Testable Architecture (With Built-In Graceful Shutdown)**
   - **Built-in graceful shutdown:** `vein.http` owns a deterministic 5-stage shutdown lifecycle + `shareable service ServerLifecycle` out of the box (not an optional preset).
   - **Strong:** Lean on Blood's exhaustive enums, `linear` handles, `RouteConflict` compile checks, pure `caps: []` `vein.core`, `std.SecureMap`, and `shareable` worker checks.
   - **Extendable:** Compose through Blood-native seams — `service`/`layer` (incl. wrapping `vein.http.Dispatcher` layers), protocol adapters over `vein.core.SchemaIR`, explicit codecs, and plain Blood functions — with zero `dyn`, zero middleware framework, and zero stored capturing closures.
   - **Testable:** Keep tests fast and deterministic at every tier (`blood test`, `Harness` + `with_app`, `Signals.Test`, `MemFs`, `Clock.Test`, `Stdio.Capture`, `Random.Fixed`).

---

## 2. Pre-Change Decision Checklist (Mandatory 9-Point Gate)

Run through all 9 points **before** writing code or proposing a design change:

1. **Blood-first check:** Does Blood `std` or a first-party `pkg/*` already provide this? (Inspect with `blood map --sig`, `blood show --docs`, and `blood guide` first.)
2. **Standards conformance check:** Does every wire header, status code, JSON/OpenAPI schema, log record, and span attribute conform pragmatically to its normative spec (`ADR-015`) and Blood's `blood guide style`/`naming` lexicon without adding low-ROI bloat?
3. **ADR check:** Does this honor every accepted ADR in [DECISIONS.md](./DECISIONS.md)? If you need to change a settled decision, record a new ADR or explicitly mark the old one superseded.
4. **Roadmap check:** Does this match the official tracker in [ROADMAP.md](../ROADMAP.md)? Check `## Current Status` and the active task ID. Never create shadow `TODO.md` files; update `ROADMAP.md` when adding, starting, or finishing tracked work.
5. **No speed-over-safety tradeoff:** Does any shortcut weaken validation, security, tenant isolation, telemetry correlation, error reporting, or Blood idioms?
6. **Boundaries & DAG:** Does it preserve `vein.core` (`caps: []`, `deps: []`), `vein-cli` depending only on `vein.core` (no `http`/`.Net` caps), zero SQL deps in `vein.*`, and the bottom-up DAG (`core -> log -> trace -> http -> test`)?
7. **Single source of truth:** Is any parser, encoder, or schema renderer duplicated between library code and `cmd/vein-cli/`? Keep one canonical implementation (e.g., `vein.core.openapi_json`).
8. **Linear teardown & shutdown:** Is every linear/shared handle released via `defer` or `errdefer` (using `Shared.release_mutex_with` when a mutex wraps linear payloads)? Does graceful shutdown ordering remain intact?
9. **Meaningful tests & hygiene:** Do tests verify contracts, invariants, failure modes, security boundaries, and regressions — with zero `sleep`, zero filler tests, 0 lint findings, and 0 dead definitions?

---

## 3. Security & Correctness Non-Negotiables

- **External TLS termination:** Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`.
- **Banned unaudited crypto/TLS:** Never depend on `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, or cryptographic `std.crypto.*` primitives. Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.
- **HashDoS defense:** Use `std.SecureMap.with_key(sip_key)` for untrusted maps; pre-hash untrusted keys via `std.SipHash.sip_hash(..., app_sip_key)` before passing them to `cache.Loading` or `ratelimit.KeyedLimiter`. Never use unseeded `std.Map` on untrusted keys.
- **Tenant/principal isolation:** Always pass explicit `scope_key: str` into `QueryCache.compute_key` so authenticated/multi-tenant `QUERY` caches cannot leak across principals.
- **Opaque handle privacy:** Mint RFC 10008 `Location` / `Content-Location` handle IDs with CSPRNG (`vein.http.generate_opaque_handle_id()`), never deterministic query digests. Enforce middleware, owner/scope check, and `If-None-Match` (`304`) on companion `GET` routes.
- **Safe encoding & canonicalization:** Always percent-encode outbound query components via `std.url.encode_component` / `std.url.push_with_query(..., .Percent)` (or `vein.http.percent_encode_query_component`). Enforce `std.json.MAX_DEPTH`, trailing-byte rejection, and duplicate-key rejection in `canonicalize_json` and `TypeRef` decoding.
- **CRI-safe logs & redaction:** Keep `vein.log` lines atomic, single-line JSONL via `std.json.Writer`, capped at `<= 14 KiB` (`truncated: true`). Strip ECMA-48 CSI sequences safely (never swallowing multi-byte UTF-8), C1 (`U+0080..=U+009F`), and `U+2028`/`U+2029`. Never log raw `QUERY` request bodies, `dbg()`, or raw stdout prints inside `pkg/vein/*`.
- **Bounded production telemetry:** Never run unbounded `MemoryCollector` / `Tracer.Memory` or deterministic `otel.Tracer.seeded` / `otel.IdGenerator.seeded` in production servers; use `vein.trace.Tracer.Batch` over `otel.SharedBatchProcessor` with CSPRNG `vein.trace.new_tracer_state()` and call `processor.shutdown()` inside `on_shutdown`.

---

## 4. Blood-First Composition Rules

- **Composition (no middleware framework — ADR-014):** Beyond the built-in protocol envelope (`execute_request_compiled` / `check_head`), use wrapping `layer`s on `vein.http.Dispatcher` (HTTP cross-cutting concerns with `..` forwarding) and domain `service`s (protocol-agnostic concerns), plus plain Blood functions for per-route guards and typed extractors. Never invent an effect-polymorphic `Interceptor` trait, parallel `ResponseEnvelope`, or JSON wrapper codegen.
- **HTTP runtime:** Mount on `http.Exchange` + `shareable http.WorkerHandler` (`AdapterExchangeCompiled` + `AdapterWorkerCompiled`) with `WorkerPool` + `OffloadGate`. Never run blocking I/O on `http.App`.
- **Correlation context:** Pass `mut ctx: vein.core.Context` explicitly across reactor -> middleware -> worker lane -> child spans -> outbound calls. Never rely on thread-locals.
- **Cancellation across tasks:** `std.tasks.CancelToken` is not `Portable`. Keep `cancelled: bool` on `vein.core.Context` and share `std.tasks.CancelSource.share()` via `ServerLifecycle.shutdown_source()`.
- **Linear handles into `fork`:** Transfer linear handles (`WorkerPool`, `SignalWatcher`) via a 1-slot `std.sync.Channel` and drain with `Channel.close_drain`.
