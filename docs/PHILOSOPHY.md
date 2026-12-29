# Vein Engineering Philosophy & Pre-Change Checklist

> **Required reading before proposing or making any architectural, API, or behavioral change in Vein.**
>
> Companion docs: [README.md](../README.md) (overview & quick start), [DECISIONS.md](./DECISIONS.md) (settled ADRs), [PLAN.md](../PLAN.md) (architecture reference), [ROADMAP.md](../ROADMAP.md) (official tracker & active toolchain pin), [upstream-blood.md](./upstream-blood.md) (upstream Blood blockers & stopgaps), [AGENTS.md](../AGENTS.md) (agent work-loop & rules).

---

## 1. The Seven Core Principles

1. **Agent-First, Human-Second Ergonomics (Explicit Inside, Low-Ceremony Outside)**
   - **Optimize for coding agents #1, human developers #2 (`ADR-019`):** When trade-offs arise between clever human sugar/DSLs and machine-verifiable clarity, **agent accuracy and context efficiency win every time**.
   - **Explicit inside `pkg/vein/*`, ergonomic for app authors:** Enforce strict explicit-over-implicit discipline inside framework internals (`caps`, lane/body budgets, linear handle teardown, security boundaries), while exposing **low-ceremony, pit-of-success consumer APIs** (`ServiceRuntime`, `ServeConfig.from_runtime`, `Registry.add_probes`, `routes_from_registry`, `decode_json<T>`, `decode_json_bytes<T>`, `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`, `serve_static`, `Violations`, `QueryCache.get_or_compute`, `ProxyAuth`, typed `vein.test` helpers). Eliminating repetitive wiring saves agent tokens, prevents wiring bugs (dropped env keys, unwired `AsyncDrain`, missing handle checks), and keeps Vein ergonomic for humans too.
   - **Never oversimplify via hidden magic:** Every ergonomic helper MUST remain a plain, statically typed Blood function, struct with explicit defaults, or `layer` with inspectable `needs`/`fails` in `blood map --sig 'vein.*'` — never hidden thread-locals, reflection, stringly conventions, or opaque codegen.
   - **One canonical API, zero unnecessary or speculative code (`ADR-019`):** Leave zero dead, duplicate, or "better-implemented-later" code in the workspace. Audit `blood lint --dead`'s `"only tests use it"` report regularly: if a feature requires unbuilt backing infrastructure (e.g., multi-replica `QueryHandleStore`, GraphQL/gRPC seams, unwired context fields), **defer or prune it rather than shipping placeholders** that pollute `blood map --sig`.

2. **Track Latest Blood — Zero Backward Compatibility**
   - Vein tracks only the latest pinned Blood toolchain (see `workspace.blood` and [ROADMAP.md](../ROADMAP.md)) and OpenAPI `3.2.0` (`ADR-001`).
   - Refactor call sites directly when Blood or Vein evolves pre-`1.0`; delete obsolete code rather than adding shims, deprecated aliases, multi-version branches, or speculative struct fields.
   - Keep upstream touchpoints isolated (e.g., `pkg/vein/http/adapter.blood`) so bumps stay mechanical.

3. **Pragmatic Standards-First — Blood Conventions, Normative Wire Specs & Spec-Maturity Balance**
   - Adopt standards where they delete custom code, fix real security/interop bugs, or pass strict validators; adapt 80/20 where full compliance adds low-ROI ceremony; record skipped items in [DECISIONS.md](./DECISIONS.md) (`ADR-015`, `ADR-019`, `ADR-025`).
   - **Blood standards first:** Follow `blood guide style`, `blood guide naming` (`{"lexicon": true}`, `as_*`/`to_*`/`into_*`/`from_*`, explicit visibility, leading-dot variants), `std`, and first-party `pkg/*` before writing custom helpers.
   - **HTTP Spec-Maturity Balance:** Enforce finalized HTTP/1.1 wire RFCs strictly (`400`/`405`/`406`/`413`/`415`/`422`, RFC 9110/9112 framing & header rules, RFC 9457 Problem Details), while pairing emerging or edge-dependent specs with pragmatic escape hatches (e.g., opt-in `compat_post_fallback` alongside RFC 10008 `QUERY`, and Layer 0 reverse-proxy TLS/H2/H3 termination).
   - **Normative wire, schema & telemetry specs:**
     - **HTTP, `QUERY` & Realtime:** RFC 9110/9111/9112, RFC 10008 (`QUERY`), RFC 9651 (`Accept-Query`), RFC 9457 (Problem Details `"about:blank"`), RFC 9745 (`Deprecation: @<epoch>`), RFC 8594 (`Sunset`), RFC 3986 (URI syntax), WHATWG Fetch (CORS), WHATWG SSE (`text/event-stream`), RFC 6455 WebSockets (explicit `Origin` allowlist, masking `1002`, size `1009`, UTF-8 `1007`, `1001` drain).
     - **Schemas & JSON:** OpenAPI `3.2.0` (unique `operationId`, native `query`, extracted `{param}` path parameters, optional `OpDef.output_type` omitting `content` on `204`/bodyless redirects, SSE `itemSchema`, WS `101`, `"default"` problem response), JSON Schema `2020-12`, RFC 8259 / RFC 7493 (I-JSON duplicate/reserved-key guard).
     - **Observability:** W3C Trace Context & Baggage, OTel Tracing SDK (CSPRNG prod IDs, `.Unset` default, `otel.SpanStatus.Error(msg)`, low-cardinality client spans), Kubernetes CRI (`<= 14 KiB` flat single-line JSONL), ECMA-48 CSI/OSC and Unicode bidi control stripping.

4. **Four-Layer Boundary, Wait-for-Upstream & Value-Adding Wrappers (`ADR-024`, `ADR-025`)**
   - **Four-Layer Assignment Rule (stop at first match):**
     - *Layer 0 (External Edge & Infra):* TLS/HTTP2/HTTP3, WAF, distributed rate limits, edge JWT/`forward_auth`, header stripping, edge body caps, and K8s CRDs.
     - *Layer 1 (Blood `std` & First-Party `pkg/*`):* Query `blood map --sig`, `blood show --docs`, and `blood guide` before writing any helper. Use `pkg/sql`, `pkg/html`, `pkg/md`, `pkg/kv`, `pkg/pool`, `pkg/schedule`, `pkg/metrics`, `std.json`, `std.url`, `std.text`, `std.enc`, and `std.hash.Xxh64` directly. Wrap only when Vein adds unified `vein.core.Error`/RFC 9457 mapping, security invariants, `Context` correlation, or lifecycle orchestration (**Value-Adding Wrapper Rule**).
     - *Layer 2 (Vein Framework — `pkg/vein/*` + `cmd/vein-cli`):* Dual-lane HTTP/1.1 + RFC 10008 `QUERY` + SSE/WS lifecycle, 5-stage shutdown, `SchemaIR`/OpenAPI `3.2.0`, unified decoding, CRI-safe logging & redaction, runtime config wiring, auth seams, dual-lane `vein.test.Harness`, and `.Process`-free `vein-cli`.
     - *Layer 3 (User Application):* Domain routes, `pkg/sql` tables/queries, session storage, login/signup flows, and mutation cache invalidation.
   - **Wait-for-Upstream Binary Rule (`ADR-025`):**
     1. *Defer new missing Layer 1 subsystems & new `(early)` Blood packages* — do not build speculative stopgap subsystems in Vein when upstream Blood owns the primitive. Only narrow ADR-enumerated exceptions are permitted: upstream splits of already-shipped capabilities (`otel.http` under `ADR-025`), quarantined opt-in leaf packages with doctor/startup warnings (`pkg/jwt` under `ADR-023`), or non-library targets (`site/` under `ADR-022`).
     2. *Ship thin Layer 2 guards only for active security bypasses, leaks, or wrong RFC status codes on shipped surfaces* — keep them `priv` unless another `vein.*` package must call them, tag every temporary workaround with `// STOP-GAP(blood): delete when <upstream primitive> lands`, and audit/delete retired tags on every Blood bump via [ROADMAP.md](../ROADMAP.md)'s Upgrade Playbook.

5. **Never Trade Correctness, Security, or Blood Idioms for Speed Shortcuts**
   - Optimize via zero-RC buffers, static dispatch, precompiled `CompiledRoutes`, and `OffloadGate` — never by skipping validation/depth/duplicate-key/trailing-byte checks, omitting `scope_key`, ignoring duplicate/non-UTF-8 headers, hand-concatenating JSON/URLs, or dropping telemetry on early `check_head` rejects.

6. **Explicit Framework Internals & Machine-Checkable Contracts**
   - Declare explicit `caps` ceilings on every `package.blood` (deduplicated transitive `grants` in `workspace.blood`).
   - Keep `Registry` (`SchemaIR`) and `RouteSpec` machine-verified against each other (`routes_from_registry`, 1-to-1 by `op_name`) and drift-checked via `vein openapi --check --json`.
   - Keep `compat_post_fallback` and shared caching strictly opt-in.

7. **Strong, Extendable, Testable Architecture (With Built-In Graceful Shutdown)**
   - **Graceful shutdown:** `vein.http` owns the 5-stage shutdown lifecycle + `shareable service ServerLifecycle` (draining HTTP, SSE, WebSockets with `1001 Going Away`, bounded Stage 5a OTLP spans, and Stage 5b async logs in deterministic order).
   - **Strong & Right-Sized:** exhaustive enums, `linear` handles, pure `caps: []` `vein.core`, `std.SecureMap`, `shareable` worker checks, and zero speculative dead weight.
   - **Extendable:** Blood-native `service`/`layer` seams (wrapping `vein.http.Dispatcher` layers across all 4 ingress hooks: inline, worker, SSE, WS upgrade) + plain typed functions — zero `dyn`, zero middleware DSL, zero stored capturing closures.
   - **Testable:** deterministic tests via `Harness` + `with_app`, loopback `with_live_tcp`/`with_live_unix`, `Signals.Test`, `MemFs`, `Clock.Test`, `Stdio.Capture`, and `Random.Fixed`.

---

## 2. Pre-Change Decision Checklist (Mandatory 10-Point Gate)

Run through all 10 points **before** writing code or proposing a design change:

1. **Agent-first & zero-bloat check (`ADR-019`):** Does this make `blood map --sig` cleaner and reduce error-prone app boilerplate without hiding `needs`/`fails`, introducing duplicate aliases, or shipping speculative placeholders? Does every public symbol have a real consumer use case (not just a self-justifying unit test in `blood lint --dead`)?
2. **Four-Layer, Blood-first & Wait-for-Upstream check (`ADR-024`, `ADR-025`):** Does Layer 0 or Blood's `std` / first-party `pkg/*` already own this (`blood map --sig`, `blood show --docs`, `blood guide`)? If missing upstream, should we wait rather than build a stopgap subsystem? Any temporary Layer 2 security/RFC guard must be tagged `// STOP-GAP(blood): ...`.
3. **Standards conformance check:** Do wire headers, status codes, OpenAPI `3.2.0` schemas (including `{param}` path parameters and optional `output_type`), logs, and spans conform pragmatically to normative specs (`ADR-015`, `ADR-025`) and Blood's lexicon without low-ROI bloat?
4. **ADR check:** Does this honor every accepted ADR in [DECISIONS.md](./DECISIONS.md)? Record a new ADR or mark an old one superseded/refined when changing a settled decision.
5. **Tracker & Roadmap check:** Does this align with active [GitHub Issues & Milestones](https://github.com/lednhatkhanh/vein/milestones) and [ROADMAP.md](../ROADMAP.md)? Never create shadow `TODO.md` files; link PRs with `Closes #<n>`.
6. **No speed-over-safety tradeoff:** Does any shortcut weaken validation, fail-closed header checks, auth coverage (across HTTP, SSE, and WS), tenant isolation, telemetry correlation, or Blood idioms?
7. **Boundaries & DAG:** Preserves `vein.core` (`caps: []`, `deps: []`), bottom-up DAG `core -> {config, log, trace [Clock/Random/Env]} -> http [otel.http] -> {auth (opt-in), test}`, `core -> vein-cli [.Fs, .Env, .Stdio, .Clock]`, and zero SQL/Redis deps in `vein.*` / `cmd/vein-cli`?
8. **Single source of truth:** Is any template, route policy, parser, or renderer duplicated (e.g., `Registry` vs `RouteSpec`, `templates/production-proxy/` vs `scaffold.blood`, library vs `cmd/vein-cli/`)?
9. **Linear teardown & shutdown:** Is every linear/shared handle released via `defer`/`errdefer` (`Shared.release_mutex_with` when mutex-wrapped), with async drains/exporters actively pumped and flushed in shutdown order?
10. **Meaningful tests & zero false positives:** Do tests verify contracts, failure modes, security boundaries, and regressions — zero `sleep`, zero filler, 0 lint findings, 0 dead definitions, and zero heuristic false positives in `vein doctor --strict`?

---

## 3. Security & Correctness Non-Negotiables

- **External TLS termination & quarantined `vein.auth` (`ADR-023`):** Terminate TLS + HTTP/2/HTTP/3 externally at Caddy, Envoy `v1.40+`, or nginx; forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Keep `vein.core`/`vein.http` crypto-free (`AuthLayer` + `Authenticator` + `ProxyAuth` + `CookiePolicy`/`CsrfPolicy`). Only Vein's opt-in quarantined `pkg/vein/auth/` package may import `pkg/jwt` or cryptographic `std.crypto.*`, and it emits advisory `pre_audit_vein_auth` warnings (`vein doctor --strict`, exit `0`) plus a `Production` startup `Warn`.
- **Banned unaudited crypto/TLS/QUIC (`ADR-009`, `ADR-025`):** Never depend on `crypto` / `crypto.*`, `tls` / `tls.*`, `http.tls`, `http.h3`, `quic` / `quic.*`, `bls`, `kzg`, `merkle`, or `secp256k1` (in `deps` or `test_deps`), never call native `pkg/http` TLS hooks (`run_tls*`, `http.accept_tls(`, `http.Client.ReactorWithTls`, `http.ClientTls`, `http.ReactorTls`, `http.H2Socket`, `http.sse_request_tls(`, `http.request_text_tls(`, `http.Socket.from_tls(`, `http.Socket.handshake(`, `http.HttpStream.open_tls`, `http.Duplex.from_tls(`, `http.Tls.connect`, `http.tls.Live`, `tls.Unaudited*`, `tls.openssl.Live`, `crypto.Unaudited`, `crypto.openssl.Live`), never use `std.hash.blake3` / `std.hash.Blake3` or `Secret.ed25519_*`, and never use `pkg/jwt` or cryptographic `std.crypto.*` outside `pkg/vein/auth/`. Allowed exceptions everywhere: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.
- **All-ingress auth & fail-closed headers:** `AuthLayer` (wrapping `Authenticator` stacks such as `ProxyAuth`, `SessionAuth`, `JwtAuth`) MUST guard all four `Dispatcher` ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`), clear pre-existing `ctx.principal`, fail closed on duplicate/non-UTF-8/malformed credentials and headers, strip untrusted identity headers at Layer 0 proxies, and enforce a constant-time `NonEmptySecret` proxy header on non-loopback `Production` TCP hops.
- **Realtime safety:** WebSocket routes are inline-only (`BodyPlan.Discard`, `max_body == 0`), require an explicit non-wildcard `Origin` allowlist, enforce client masking (`1002`), message size (`1009`), UTF-8 (`1007`), bounded connection permits, `defer` fd cleanup, and `1001 Going Away` drain. SSE routes enforce bounded queues and automatic `unsubscribe_all` on close.
- **HashDoS & `QUERY` cache isolation:** Use `std.SecureMap.with_key(sip_key)` and SipHash pre-hashing; require explicit `scope_key` on `QueryCache` (canonicalizing `application/json` and `*+json`).
- **Safe encoding, CRI logs & bounded prod telemetry:** Percent-encode outbound query strings (`std.url.push_with_query(..., .Percent)`). Sanitize untrusted log strings and RFC 9457 `FieldViolation.path` values via `vein.core.sanitize_str` (deleting ANSI/ECMA-48 escapes and all 12 Unicode bidi controls without replacement bytes, preserving non-ASCII UTF-8 after bare `ESC`, replacing C0/C1/DEL/`U+2028`/`U+2029` with `' '`), cap single-line JSONL at `<= 14 KiB` (`std.json.Writer`, RFC 7493 guard, zero raw `QUERY`/WS/SSE payload logging), and use CSPRNG `Tracer.Batch` with opt-in `enable_otlp` + `serve_with_otlp()` in production (never `MemoryCollector` or `Tracer.seeded`).

---

## 4. Blood-First Composition Rules

- **Composition (`ADR-014`, `ADR-019`):** Use wrapping `layer`s on `vein.http.Dispatcher` (wrapping `dispatch_inline`, `dispatch_worker`, `dispatch_sse`, and `on_ws_upgrade`, forwarding remaining methods via `..`) and on domain `service`s, plus plain typed Blood functions for route guards/extractors.
- **HTTP runtime:** Mount on `AdapterExchangeCompiled` + `shareable AdapterWorkerCompiled` with `WorkerPool` + `OffloadGate` (never blocking I/O on `http.App`).
- **Correlation & cancellation:** Pass `mut ctx: vein.core.Context` explicitly (zero thread-locals); keep `cancelled: bool` on `Context` (`CancelToken` is not `Portable`) and share `ServerLifecycle.shutdown_source()`.
- **Linear handles into `fork`:** Transfer linear handles (`WorkerPool`, `SignalWatcher`, `WsHandover`) via bounded `std.sync.Channel` and drain with `Channel.close_drain`.
- **Blood pattern & byte idioms:** In struct patterns, never rely on `{ CONST }` shorthand to compare against a constant (write `{ CONST: CONST }` or an `if` guard because bare uppercase identifiers in struct patterns bind variables). Prefer `Vec<u8>` and `std.bytes.Bytes` over removed legacy byte writers, and prefer Blood stdlib primitives (`Bytes.push_u64_be`, `Bytes.push_u16_be`, `Bytes.consume`, `std.text.fmt_hex_u64`, `std.text.ascii_lower`, `std.text.ascii_lower_str`, `std.enc.hex_nibble`, `std.u64.checked_mul`, `std.json.encode_pretty`) over hand-rolled loops.
