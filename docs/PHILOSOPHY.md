# Vein Engineering Philosophy & Pre-Change Checklist

> **Required reading before proposing or making any architectural, API, or behavioral change in Vein.**
>
> Companion docs: [README.md](../README.md) (overview & quick start), [DECISIONS.md](./DECISIONS.md) (settled ADRs), [PLAN.md](../PLAN.md) (architecture reference), [ROADMAP.md](../ROADMAP.md) (official tracker), [AGENTS.md](../AGENTS.md) (agent work-loop & rules).

---

## 1. The Six Core Principles

1. **Track Latest Blood — Zero Backward Compatibility**
   - Vein tracks the latest Blood toolchain (currently `blood 0.0.23`, `#d1b78d0b`).
   - Refactor call sites directly when Blood changes; delete obsolete code rather than adding shims, deprecated aliases, multi-version branches, or legacy spec outputs (OpenAPI `3.2.0` only).
   - Keep upstream touchpoints isolated (e.g., `pkg/vein/http/adapter.blood`) so bumps stay fast and mechanical.

2. **Pragmatic Standards-First — Blood Standards & Normative Open Specifications**
   - Adopt standards fully where they delete custom code, fix bugs/security/interop issues, or unblock real validators; adapt 80/20 where full compliance adds low-ROI bloat; record skipped items explicitly in [DECISIONS.md](./DECISIONS.md) (`ADR-015`).
   - **Blood standards first:** Follow `blood guide style`, `blood guide naming` (`{"lexicon": true}`, `as_*`/`to_*`/`into_*`/`from_*`), `std`, and first-party `pkg/*` before writing custom helpers.
   - **Open specifications on wire, schema & telemetry boundaries:**
     - **HTTP, `QUERY` & Caching:** RFC 9110 (weak/list `If-None-Match`, `Vary: Accept`, opt-in `WWW-Authenticate`), RFC 9111 (token-aware `no-transform`), RFC 9112 (HTTP/1.1), RFC 10008 (HTTP `QUERY`), RFC 9651 (`Accept-Query` List validation & `Deprecation` Date), RFC 9457 (Problem Details defaulting to `"about:blank"`), RFC 9745 (`Deprecation: @<epoch>`), RFC 8594 (`Sunset`), RFC 3986 (URI syntax), WHATWG Fetch (CORS).
     - **Schemas & JSON:** OpenAPI `3.2.0` (unique `operationId`, native `query`, `"default"` problem response), JSON Schema `2020-12` (nullable unions / `anyOf`, `{}` for arbitrary JSON), RFC 8259 (JSON), RFC 7493 (I-JSON duplicate/reserved-key guard).
     - **Observability & Runtime:** W3C Trace Context Level 1 & Baggage, OTel Tracing SDK (CSPRNG prod IDs, `.Unset` default status, `record_error`, low-cardinality client spans, redacted `url.full`), Kubernetes CRI (`<= 14 KiB` flat single-line JSONL), ECMA-48 (CSI boundaries).
     - **Phase 3 Realtime HTTP:** WHATWG Server-Sent Events (`text/event-stream`), RFC 6455 WebSockets (explicit `Origin` allowlist, masking, size/UTF-8 limits, `1001` drain), OpenAPI `3.2.0` `itemSchema`.
     - **Phase 4 Peer Protocols:** Proto3 + gRPC over H2 + `google.rpc.Code`, GraphQL over HTTP (`application/graphql-response+json`) + `graphql-sse` + `graphql-ws` (RFC 6455).

3. **Maximize Blood Power — Build Only What Blood Lacks**
   - Inspect `std` and `pkg/*` via `blood map --sig`, `blood show --docs`, and `blood guide` before writing any helper. Reuse directly:
     - **JSON, URLs & text:** `@derive(std.Json)`, `std.json.{Writer, Doc, Cursor, format_pretty, check_depth_at, MAX_DEPTH}`, `std.url.{encode_component, push_with_query}`, `std.enc.hex_str`, `std.text.eq_ignore_ascii_case`.
     - **HTTP & routing:** `http.Method` (incl. `.Query`), `http.RouterBuilder`, `http.Exchange`, `shareable http.WorkerHandler`, `http.WorkerPool`, `http.OffloadGate`, `http.Body.len`, `http.ProblemDetails` (`from_status`) + `http.Response.problem_json`, `http.MethodSet`, `http.CorsConfig`, `http.BoundServer` (`bind`/`bind_unix`), `http.redirects_to_get`, `http.check_conditions`, `http.ws_decode_frame`/`ws_encode_frame`, `http.TestServer`.
     - **Observability:** `std.Log`, `std.Redacted<T>`, `pkg/log` (`Filter`, `With`, `Ring`, `own_fields`, `level_at_least`, `push_jsonl`), `pkg/otel` (`Tracer.new`, `Span.record_error`, `Baggage`, `parse_baggage`, `extract_baggage`, `inject_baggage`, `parse_tracestate`, `SharedBatchProcessor`, `OtlpHttpExporter`, `IdGenerator.seeded`).
     - **Caching, CLI & tests:** `cache.Loading`, `std.SecureMap.with_key`, `std.SipHash.sip_hash`, `cli.{Spec, arg, matches, report, ErrorStyle.Json}`, `std.sys.{Signals.Test, MemFs, Clock.Test, Stdio.Capture, Random.Fixed}`, `pkg/verify`.
   - Vein owns only what Blood lacks: protocol-agnostic `SchemaIR`/operations, RFC 10008 `QUERY` semantics, single-source OpenAPI `3.2.0` export, CRI-safe logging & redaction, built-in 5-stage graceful shutdown (`ServerLifecycle`), ergonomic `vein.test.Harness`, and `vein-cli`.

4. **Never Trade Correctness, Security, or Blood Idioms for Speed Shortcuts**
   - Optimize via zero-RC buffers, static dispatch, precompiled `CompiledRoutes`, and `OffloadGate` — never by skipping validation/depth/duplicate-key/trailing-byte checks, omitting `scope_key`, using predictable handles, hand-concatenating JSON/URLs, or skipping `RequestIdPolicy`/spans/`AccessRecord` on `check_head` early rejects.

5. **Explicit Over Implicit**
   - Declare explicit `caps` ceilings on every `package.blood` (deduplicated transitive `grants` in `workspace.blood`).
   - Declare `http.Method`, path, `ExecutionLane`, `BodyPlan`/budget, accepted media types, and `SchemaIR` op ref on every route; declare `needs`/`fails` on every handler.
   - Keep `compat_post_fallback` and shared caching strictly opt-in. Drift-check committed specs (`vein openapi --check`) and future Phase 4 codegen (`vein gen proto|sdl|gql`).

6. **Strong, Extendable, Testable Architecture (With Built-In Graceful Shutdown)**
   - **Graceful shutdown:** `vein.http` owns the 5-stage shutdown lifecycle + `shareable service ServerLifecycle` as a core runtime contract.
   - **Strong:** exhaustive enums, `linear` handles, compile-time `RouteConflict`, pure `caps: []` `vein.core`, `std.SecureMap`, and `shareable` worker checks.
   - **Extendable:** Blood-native `service`/`layer` seams (wrapping `vein.http.Dispatcher` layers), protocol adapters over `SchemaIR`, explicit codecs, and plain guard functions — zero `dyn`, zero middleware framework, zero stored capturing closures.
   - **Testable:** deterministic in-process tests via `Harness` + `with_app`, `Signals.Test`, `MemFs`, `Clock.Test`, `Stdio.Capture`, and `Random.Fixed`.

---

## 2. Pre-Change Decision Checklist (Mandatory 9-Point Gate)

Run through all 9 points **before** writing code or proposing a design change:

1. **Blood-first check:** Does `std` or first-party `pkg/*` already provide this? (`blood map --sig`, `blood show --docs`, `blood guide`.)
2. **Standards conformance check:** Do wire headers, status codes, JSON/OpenAPI schemas, logs, and spans conform pragmatically to normative specs (`ADR-015`) and Blood's lexicon without low-ROI bloat?
3. **ADR check:** Does this honor every accepted ADR in [DECISIONS.md](./DECISIONS.md)? Record a new ADR or mark an old one superseded when changing a settled decision.
4. **Roadmap check:** Does this align with [ROADMAP.md](../ROADMAP.md)? Never create shadow `TODO.md` files; update `ROADMAP.md` when starting, adding, or finishing tracked work.
5. **No speed-over-safety tradeoff:** Does any shortcut weaken validation, security, tenant isolation, telemetry correlation, error reporting, or Blood idioms?
6. **Boundaries & DAG:** Preserves `vein.core` (`caps: []`, `deps: []`), `vein-cli` depending only on `vein.core`, zero SQL deps in `vein.*`, and bottom-up DAG (`core -> log -> trace -> http -> test`)?
7. **Single source of truth:** Is any parser, encoder, or renderer duplicated between library code and `cmd/vein-cli/`? Keep one canonical implementation (e.g., `vein.core.openapi_json`).
8. **Linear teardown & shutdown:** Is every linear/shared handle released via `defer`/`errdefer` (`Shared.release_mutex_with` when mutex-wrapped)? Is graceful shutdown ordering preserved?
9. **Meaningful tests & hygiene:** Do tests verify contracts, invariants, failures, security boundaries, and regressions — zero `sleep`, zero filler, 0 lint findings, 0 dead definitions?

---

## 3. Security & Correctness Non-Negotiables

- **External TLS termination:** Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx); forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`.
- **Banned unaudited crypto/TLS:** Never depend on `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, `run_tls*`, or cryptographic `std.crypto.*` primitives. Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.
- **HashDoS defense:** Use `std.SecureMap.with_key(sip_key)` for untrusted maps; pre-hash untrusted keys with `std.SipHash.sip_hash(..., app_sip_key)` before passing them to `cache.Loading` or keyed caches/limiters.
- **Tenant/principal isolation:** Always pass explicit `scope_key: str` into `QueryCache.compute_key`.
- **Opaque handle privacy:** Mint `Location`/`Content-Location` IDs with CSPRNG (`vein.http.generate_opaque_handle_id()`); enforce middleware, scope check, and `If-None-Match` (`304`) on companion `GET` routes.
- **Safe encoding & canonicalization:** Encode query components via `std.url.encode_component` / `std.url.push_with_query(..., .Percent)`. Enforce `std.json.MAX_DEPTH`, trailing-byte rejection, and duplicate-key rejection in `canonicalize_json` and `TypeRef` decoding.
- **CRI-safe logs & redaction:** Atomic single-line JSONL via `std.json.Writer`, capped at `<= 14 KiB` (`truncated: true`), RFC 7493 reserved/duplicate-key guard. Strip ECMA-48 CSI safely (preserve multi-byte UTF-8), C1 (`U+0080..=U+009F`), and `U+2028`/`U+2029`. Never log raw `QUERY` bodies, `dbg()`, or raw stdout prints inside `pkg/vein/*`.
- **Bounded production telemetry:** Never run `MemoryCollector` / `Tracer.Memory` or deterministic `Tracer.seeded` / `IdGenerator.seeded` in production; use `vein.trace.Tracer.Batch` over `otel.SharedBatchProcessor` with CSPRNG `vein.trace.new_tracer_state()` and call `processor.shutdown()` in `on_shutdown`.

---

## 4. Blood-First Composition Rules

- **Composition (`ADR-014`):** Use wrapping `layer`s on `vein.http.Dispatcher` (HTTP cross-cutting, `..` forwarding) and domain `service`s (protocol-agnostic), plus plain Blood functions for per-route guards/extractors. Never invent an effect-polymorphic `Interceptor` trait, parallel `ResponseEnvelope`, or JSON wrapper codegen.
- **HTTP runtime:** Mount on `http.Exchange` + `shareable http.WorkerHandler` (`AdapterExchangeCompiled` + `AdapterWorkerCompiled`) with `WorkerPool` + `OffloadGate`. Never run blocking I/O on `http.App`.
- **Correlation context:** Pass `mut ctx: vein.core.Context` explicitly — zero thread-locals.
- **Cross-task cancellation:** `CancelToken` is not `Portable`; keep `cancelled: bool` on `Context` and share `std.tasks.CancelSource.share()` via `ServerLifecycle.shutdown_source()`.
- **Linear handles into `fork`:** Transfer linear handles (`WorkerPool`, `SignalWatcher`) via a 1-slot `std.sync.Channel` and drain with `Channel.close_drain`.
