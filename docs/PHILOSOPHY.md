# Vein Engineering Philosophy & Pre-Change Checklist

> **Required reading before proposing or making any architectural, API, or behavioral change in Vein.**
>
> Companion docs: [README.md](../README.md) (overview & quick start), [DECISIONS.md](./DECISIONS.md) (settled ADRs `ADR-001`–`ADR-024`), [PLAN.md](../PLAN.md) (architecture reference), [ROADMAP.md](../ROADMAP.md) (official tracker), [AGENTS.md](../AGENTS.md) (agent work-loop & rules).

---

## 1. The Seven Core Principles

1. **Agent-First, Human-Second Ergonomics (Explicit Inside, Low-Ceremony Outside)**
   - **Optimize for coding agents #1, human developers #2 (`ADR-019`):** When trade-offs arise between clever human sugar/DSLs and machine-verifiable clarity, **agent accuracy and context efficiency win every time**.
   - **Explicit inside `pkg/vein/*`, ergonomic for app authors:** Enforce strict explicit-over-implicit discipline inside framework internals (`caps`, lane/body budgets, linear handle teardown, security boundaries), while exposing **low-ceremony, pit-of-success consumer APIs** (`ServiceRuntime`, `ServeConfig.from_runtime`, `Registry.add_probes`, `routes_from_registry`, `decode_json<T>`, `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`, `serve_static`, `Violations`, `QueryCache.get_or_compute`, `ProxyAuth`, typed `vein.test` helpers). Eliminating 90-line repetitive wiring saves agent tokens, prevents agent wiring bugs (dropped env keys, unwired `AsyncDrain`, missing handle owner checks), and makes Vein pleasant for humans too.
   - **Never oversimplify via hidden magic:** Every ergonomic helper MUST remain a plain, statically typed Blood function, struct with explicit defaults, or `layer` with inspectable `needs`/`fails` in `blood map --sig 'vein.*'` — never hidden thread-locals, reflection, stringly conventions, or opaque codegen.
   - **One canonical API, zero unnecessary or speculative code (`ADR-019`):** Leave zero dead, duplicate, or "better-implemented-later" code in `v0.1.0`. Audit `blood lint --dead`'s `"only tests use it"` report regularly: if a feature requires `v0.2+` infrastructure to work in multi-replica production (e.g., stateful `QueryHandleStore` handles needing shared Redis, GraphQL/gRPC fields, `vein db` stubs), **leave it out of `v0.1.0` rather than shipping half-wired placeholders** that pollute `blood map --sig`.

2. **Track Latest Blood — Zero Backward Compatibility**
   - Vein tracks only the latest Blood toolchain (`blood 0.0.23`, `#d1b78d0b`) and OpenAPI `3.2.0` (`ADR-001`).
   - Refactor call sites directly when Blood or Vein evolves pre-`1.0`; delete obsolete code rather than adding shims, deprecated aliases, multi-version branches, or premature `v0.2+` struct fields.
   - Keep upstream touchpoints isolated (e.g., `pkg/vein/http/adapter.blood`) so bumps stay mechanical.

3. **Pragmatic Standards-First — Blood Standards & Normative Open Specifications**
   - Adopt standards where they delete custom code, fix real security/interop bugs, or pass strict validators; adapt 80/20 where full compliance adds low-ROI ceremony; record skipped items in [DECISIONS.md](./DECISIONS.md) (`ADR-015`, `ADR-019`).
   - **Blood standards first:** Follow `blood guide style`, `blood guide naming` (`{"lexicon": true}`, `as_*`/`to_*`/`into_*`/`from_*`), `std`, and first-party `pkg/*` before writing custom helpers.
   - **Normative wire, schema & telemetry specs:**
     - **HTTP, `QUERY` & Realtime:** RFC 9110/9111/9112, RFC 10008 (`QUERY`), RFC 9651 (`Accept-Query`), RFC 9457 (Problem Details `"about:blank"`), RFC 9745 (`Deprecation: @<epoch>`), RFC 8594 (`Sunset`), RFC 3986 (URI syntax), WHATWG Fetch (CORS), WHATWG SSE (`text/event-stream`), RFC 6455 WebSockets (explicit `Origin` allowlist, masking `1002`, size `1009`, UTF-8 `1007`, `1001` drain).
     - **Schemas & JSON:** OpenAPI `3.2.0` (unique `operationId`, native `query`, extracted `{param}` path parameters, SSE `itemSchema`, WS `101`, `"default"` problem response), JSON Schema `2020-12`, RFC 8259 / RFC 7493 (I-JSON duplicate/reserved-key guard).
     - **Observability:** W3C Trace Context & Baggage, OTel Tracing SDK (CSPRNG prod IDs, `.Unset` default, `record_error`, low-cardinality client spans), Kubernetes CRI (`<= 14 KiB` flat single-line JSONL), ECMA-48 CSI boundaries.

4. **Maximize Blood Power — Build Only What Blood Lacks**
   - Query `blood map --sig`, `blood show --docs`, and `blood guide` before writing any helper. Reuse `std` and first-party `pkg/*` directly (`@derive(std.Json)`, `std.json.{Writer, Doc, Cursor, format_pretty, check_depth_at}`, `std.url.{encode_component, push_with_query}`, `http.{Method, RouterBuilder, Exchange, WorkerHandler, WorkerPool, OffloadGate, ProblemDetails, MethodSet, CorsConfig, BoundServer, SseHub, ws_decode_frame, ws_encode_frame, HttpStream, WsConn, TestServer}`, `pkg/config`, `pkg/log`, `pkg/otel`, `cache.Loading`, `std.SecureMap.with_key`, `cli.Spec`, `Signals.Test`, `pkg/verify`).
   - Vein owns only what Blood lacks: `SchemaIR`/OpenAPI `3.2.0`, RFC 10008 `QUERY` + `QueryCache`, SSE/WS lifecycle & hubs, CRI-safe logging & redaction, 5-stage graceful shutdown (`ServerLifecycle`), runtime config wiring, `ProxyAuth` & typed handler helpers, dual-lane `vein.test.Harness`, and agent-first `vein-cli`.

5. **Never Trade Correctness, Security, or Blood Idioms for Speed Shortcuts**
   - Optimize via zero-RC buffers, static dispatch, precompiled `CompiledRoutes`, and `OffloadGate` — never by skipping validation/depth/duplicate-key/trailing-byte checks, omitting `scope_key`, skipping handle owner checks, hand-concatenating JSON/URLs, or dropping telemetry on early `check_head` rejects.

6. **Explicit Framework Internals & Machine-Checkable Contracts**
   - Declare explicit `caps` ceilings on every `package.blood` (deduplicated transitive `grants` in `workspace.blood`).
   - Keep `Registry` (`SchemaIR`) and `RouteSpec` machine-verified against each other (`routes_from_registry`, 1-to-1 by `op_name`) and drift-checked via `vein openapi --check --json`.
   - Keep `compat_post_fallback` and shared caching strictly opt-in.

7. **Strong, Extendable, Testable Architecture (With Built-In Graceful Shutdown)**
   - **Graceful shutdown:** `vein.http` owns the 5-stage shutdown lifecycle + `shareable service ServerLifecycle` (draining HTTP, SSE, WebSockets with `1001 Going Away`, OTLP spans, and async logs in deterministic order).
   - **Strong & Right-Sized:** exhaustive enums, `linear` handles, pure `caps: []` `vein.core`, `std.SecureMap`, `shareable` worker checks, and zero speculative `v0.2+` dead weight.
   - **Extendable:** Blood-native `service`/`layer` seams (wrapping `vein.http.Dispatcher` layers across all 4 ingress hooks: inline, worker, SSE, WS upgrade) + plain typed functions — zero `dyn`, zero middleware DSL, zero stored capturing closures.
   - **Testable:** deterministic tests via `Harness` + `with_app`, loopback `with_live_tcp`/`with_live_unix`, `Signals.Test`, `MemFs`, `Clock.Test`, `Stdio.Capture`, and `Random.Fixed`.

---

## 2. Pre-Change Decision Checklist (Mandatory 10-Point Gate)

Run through all 10 points **before** writing code or proposing a design change:

1. **Agent-first & zero-bloat check (`ADR-019`):** Does this make `blood map --sig` cleaner and reduce error-prone app boilerplate without hiding `needs`/`fails`, introducing duplicate aliases, or shipping code better left for `v0.2+`? Does every public symbol have a real consumer use case (not just a self-justifying unit test in `blood lint --dead`)?
2. **Blood-first check:** Does `std` or first-party `pkg/*` already provide this? (`blood map --sig`, `blood show --docs`, `blood guide`.)
3. **Standards conformance check:** Do wire headers, status codes, OpenAPI `3.2.0` schemas (including `{param}` path parameters), logs, and spans conform pragmatically to normative specs (`ADR-015`) and Blood's lexicon without low-ROI bloat?
4. **ADR check:** Does this honor every accepted ADR in [DECISIONS.md](./DECISIONS.md)? Record a new ADR or mark an old one superseded/refined when changing a settled decision.
5. **Roadmap check:** Does this align with [ROADMAP.md](../ROADMAP.md)? Never create shadow `TODO.md` files; update `ROADMAP.md` when starting, scoping, or finishing tracked work.
6. **No speed-over-safety tradeoff:** Does any shortcut weaken validation, auth coverage (across HTTP, SSE, and WS), tenant isolation, telemetry correlation, or Blood idioms?
7. **Boundaries & DAG:** Preserves `vein.core` (`caps: []`, `deps: []`), `vein-cli` depending only on `vein.core`, zero SQL/Redis deps in `vein.*`, and bottom-up DAG (`core -> config/log -> trace -> http -> test`)?
8. **Single source of truth:** Is any template, route policy, parser, or renderer duplicated (e.g., `Registry` vs `RouteSpec`, `templates/production-proxy/` vs `scaffold.blood`, library vs `cmd/vein-cli/`)?
9. **Linear teardown & shutdown:** Is every linear/shared handle released via `defer`/`errdefer` (`Shared.release_mutex_with` when mutex-wrapped), with async drains/exporters actively pumped and flushed in shutdown order?
10. **Meaningful tests & zero false positives:** Do tests verify contracts, failure modes, security boundaries, and regressions — zero `sleep`, zero filler, 0 lint findings, 0 dead definitions, and zero heuristic false positives in `vein doctor --strict`?

---

## 3. Security & Correctness Non-Negotiables

- **External TLS termination & quarantined `vein.auth` (`ADR-023`):** Terminate TLS + HTTP/2/HTTP/3 externally at Caddy, Envoy `v1.40+`, or nginx; forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Keep `vein.core`/`vein.http` crypto-free (`AuthLayer` + `Authenticator` + `ProxyAuth` + `CookiePolicy`/`CsrfPolicy`). Only Vein's opt-in quarantined `pkg/vein/auth/` package may import `pkg/jwt` or cryptographic `std.crypto.*`, and it emits advisory `pre_audit_vein_auth` warnings (`vein doctor --strict`, exit `0`) plus a `Production` startup `Warn`.
- **Banned unaudited crypto/TLS:** Never depend on `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, or `run_tls*` anywhere, or on `pkg/jwt` / cryptographic `std.crypto.*` outside `pkg/vein/auth/`. Allowed exceptions everywhere: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.
- **All-ingress auth & spoofing defense:** `AuthLayer` (wrapping `Authenticator` stacks such as `ProxyAuth`, `SessionAuth`, `JwtAuth`) MUST guard all four `Dispatcher` ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`), clear pre-existing `ctx.principal`, fail closed on malformed credentials, strip untrusted identity headers, and optionally verify a constant-time `NonEmptySecret` proxy header on TCP hops.
- **Realtime safety:** WebSocket routes are inline-only (`BodyPlan.Discard`), require an explicit non-wildcard `Origin` allowlist, enforce client masking (`1002`), message size (`1009`), UTF-8 (`1007`), bounded connection permits, `defer` fd cleanup, and `1001 Going Away` drain. SSE routes enforce bounded queues and automatic `unsubscribe_all` on close.
- **HashDoS & `QUERY` cache isolation:** Use `std.SecureMap.with_key(sip_key)` and SipHash pre-hashing; require explicit `scope_key` on `QueryCache` (`QueryHandleStore` stateful handles are deferred post-`v0.1.0` until shared multi-replica backing exists).
- **Safe encoding, CRI logs & bounded prod telemetry:** Percent-encode outbound query strings (`std.url.push_with_query(..., .Percent)`). Cap single-line JSONL at `<= 14 KiB` (`std.json.Writer`, RFC 7493 guard, ECMA-48 CSI/C1/`U+2028` redaction, zero raw `QUERY`/WS/SSE payload logging). Use CSPRNG `Tracer.Batch` with opt-in `enable_otlp` + `serve_with_otlp()` in production (never `MemoryCollector` or `Tracer.seeded`).

---

## 4. Blood-First Composition Rules

- **Composition (`ADR-014`, `ADR-019`):** Use wrapping `layer`s on `vein.http.Dispatcher` (wrapping `dispatch_inline`, `dispatch_worker`, `dispatch_sse`, and `on_ws_upgrade`, forwarding remaining methods via `..`) and on domain `service`s, plus plain typed Blood functions for route guards/extractors.
- **HTTP runtime:** Mount on `AdapterExchangeCompiled` + `shareable AdapterWorkerCompiled` with `WorkerPool` + `OffloadGate` (never blocking I/O on `http.App`).
- **Correlation & cancellation:** Pass `mut ctx: vein.core.Context` explicitly (zero thread-locals); keep `cancelled: bool` on `Context` (`CancelToken` is not `Portable`) and share `ServerLifecycle.shutdown_source()`.
- **Linear handles into `fork`:** Transfer linear handles (`WorkerPool`, `SignalWatcher`, `WsHandover`) via bounded `std.sync.Channel` and drain with `Channel.close_drain`.
