# Vein Architecture Reference (`blood 0.0.30`)

> **Toolchain:** `blood 0.0.30` (`#76630ce8`, store vintage `#0a10e4f8`).
>
> **Companion Docs:** [README.md](./README.md) (quick start, package & CLI reference), [ROADMAP.md](./ROADMAP.md) (official tracker & milestones), [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) (7 core principles & 10-point checklist), [docs/DECISIONS.md](./docs/DECISIONS.md) (`ADR-001`–`ADR-027`), [docs/spike-notes.md](./docs/spike-notes.md) (Blood `0.0.23`–`0.0.30` empirical probes), [docs/upstream-blood.md](./docs/upstream-blood.md) (upstream Blood blockers & stopgaps), [AGENTS.md](./AGENTS.md) (agent work-loop).

Vein is an **agent-first, human-ergonomic** backend framework layered directly over Blood `v0.0.30`'s `std` and first-party `pkg/*` primitives (`ADR-019`, `ADR-024`, `ADR-025`, `ADR-026`, `ADR-027`). Framework internals stay strictly explicit (`caps`, lanes, budgets, linear teardown), while consumer APIs expose **one canonical, statically inspectable (`blood map --sig`), low-ceremony path** per task — zero hidden magic, zero speculative dead seams.

---

## 1. Blood `v0.0.30` Reuse vs. Vein-Owned Gaps

### Reused Directly (Do Not Rebuild)

| Concern | Blood `v0.0.30` Primitive | Nuance |
|---|---|---|
| HTTP verbs & conditions | `http.Method` (incl. `.Query`), `http.parse_method`, `http.redirects_to_get`, `http.ProblemDetails`, `http.Response.problem_json`, `http.MethodSet`, `http.CorsConfig`, `http.check_conditions` | `redirects_to_get` returns `false` on `301`/`302`/`307`/`308` for `.Query`; `CorsConfig` default omits `QUERY` (`cors_config_for_routes` adds it). |
| Routing, lanes & server | `http.RouterBuilder`, `http.RouteConflict`, `http.BodyPlan`, `http.Exchange`, `http.WorkerPool`, `http.WorkerLane`, `http.OffloadGate`, `http.BoundServer` (`bind`/`bind_unix`), `std.sys.Signals.Test` | Worker handlers require `shareable service` on all `needs`. `std.sys.Unix` uses `.Net`; `Signals` uses `.Process`. |
| Realtime SSE & WS | `http.Outcome.{Sse, Upgrade}`, `http.SseConfig`, `http.SseHub`, `http.SseFrame`/`SseParser`, `http.DetachedConn`, `http.Duplex`, `http.websocket_accept_key`, `http.ws_decode_frame`/`ws_encode_frame`, `http.HttpStream.next_sse`, `http.WsConn` | `SseHub` wakes cross-task subscribers in `0ms` without `tick_ms`. `Outcome.Upgrade` is inline-only (`WorkerHandler` returns `501`), and `Exchange.on_close` does not fire on upgrades. |
| Config, JSON & URLs | `pkg/config` (`.env`/TOML, `@derive(config.Config)`, `Loader`, `Snapshot`, `Origin`), `@derive(std.Json)`, `std.json.{Writer, Doc, Cursor, encode_pretty, check_depth_at}`, `std.url.{encode_component, push_with_query}`, `std.Redacted<str>`, `std.text.{ascii_lower, ascii_lower_str, fmt_hex_u64}`, `std.enc.hex_nibble`, `Bytes.{push_u64_be, push_u16_be, consume}`, `std.u64.checked_mul` | `@config.Config(env: "...")` reads from `Snapshot` (load env keys via `*_ENV_KEYS`). Self-recursive `TypeRef` uses a depth-checked `impl std.Json`. |
| Telemetry, caching & CLI | `std.Log` (`std.log.SpanContext`, `SpanContext.child`), `pkg/log` (`Filter`, `With`, `Ring`, `own_fields`, `level_at_least`), `pkg/otel` (`Tracer.new`, `SpanStatus`, `Baggage`, `parse_tracestate`, `SharedBatchProcessor`), `pkg/otel/http` (`otel.http.Exporter`, `.Identity` default), `std.SecureMap.with_key`, `std.crypto.SipKey`, `cache.Loading`, `cli.Spec` | Pre-hash untrusted keys with `SipKey` before `cache.Loading`. `std.os.args()[0]` is the first argument (not program name). |

### Owned by Vein

- **`vein.core` (`caps: []`, `deps: []`):** lean `SchemaIR` (symmetric `OpDef.output_type: Option<str>`), `Context` (`correlation_id()`), 13-variant `Error` (`Error.Internal { detail }`), `@derive(std.Json)` `Registry`, single-source OpenAPI `3.2.0` / JSON Schema `2020-12` export (`openapi_json`, `check_openapi`, SSE `itemSchema`, WS `101`, `{param}` extraction), and pure `sanitize_str` (ANSI/ECMA-48/bidi/C0/C1).
- **`vein.config` (`caps: [.Env, .Fs]`):** `VEIN_ENV` env/TOML loader, `env_secret`, secret-safe `config.Value` decoders (`DurationMs`, `ByteSize`, `CommaList`, `SampleRatio`, `NonEmptySecret`), composable `RuntimeConfig` + `*_ENV_KEYS`, `enable_otlp`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`, and `explain_sources`.
- **`vein.log` & `vein.trace`:** CRI-safe `<= 14 KiB` JSONL (`std.log.Record`/`OwnedField`/`Value`), `Pretty`, priority-drop `AsyncSink`/`AsyncDrain`, `Redactor` (`vein.core.sanitize_str`), `AccessRecord` (`2xx` probe demotion, `bytes_out = 0` on `HEAD`); 3-cap `vein.trace` (`[.Clock, .Random, .Env]`) owning `RequestIdPolicy`, W3C `traceparent`/`tracestate`/allowlisted `baggage`, `in_span*`, CSPRNG `Tracer.Batch` (`BatchOptions`), and `MemoryCollector`.
- **`vein.http`:** `otel.http` integration (`ClientPropagator`, `inject_trace_headers`, `sanitize_url_credentials`, fail-fast `https://` OTLP exit `2`, steady-state retries capped at `otlp_shutdown_timeout_ms / 2`, private `flush_traces_bounded` with `.Identity` default), internal `provide { tls.Disabled }` absorption inside `ws.blood`, `headers.blood` (`STOP-GAP(blood)` fail-closed multi-value/UTF-8 header inspection), `routes.blood` (`CompiledRoutes` body-limit & probe-ID enforcement, `routes_from_registry`, `RouteEntry`, `CsrfMode`), pre-buffering `413` in `check_request_head`, `readiness.blood` (`ReadinessCheck`, `ReadinessOptions`, `poll_readiness_once`, background lease loop), `conditional.blood` (`with_conditional_etag`, multi-line `Vary`), `realtime.blood` (`RealtimeHandle`), `ws_hub.blood` (`WsHub`, `WsEnqueueOutcome`), zero-closure `ServiceRuntime` (`init -> ServiceInit fails { vein.core.Error }`, `sip_key()`, `exit_on_startup`, opt-in `enable_otlp` / `serve_with_otlp()`), all-4-hook `AuthLayer` (pre-`.Public` CSRF) + `Authenticator` + `ProxyAuth` (`ProxyAuthConfig.init`) + `require_tenant` + `CookiePolicy`/`CsrfPolicy`, `cors_allow_credentials`, unified `400`/`422`/`406` extractors (`decode_json<T>`, `decode_json_bytes<T>`, `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`; static files call Blood's `http.serve_file` with `DotfilePolicy.Forbid` directly), `AdapterExchangeCompiled`/`AdapterWorkerCompiled`, framework-owned `/healthz` & `/readyz` + 5-stage graceful shutdown (`ServerLifecycle`, Stage-1 `draining`), binary RFC 10008 `QUERY` + pod-local `QueryCache` (`application/json` & `*+json`, `invalidate_route`, cross-pod `Xxh64` weak `ETag`), SSE & RFC 6455 WebSockets.
- **`vein.auth` (opt-in quarantined, `ADR-023`, `ADR-024`, `ADR-026`):** Thin pre-audit adapter over `pkg/jwt` (threading `needs { crypto.Crypto }` publicly on `jwt.blood` for `JwtSigningKey`/`JwtVerifyKey`, `accepted_audiences`/`default_audience`, `HS256`/`HS384`/`HS512`/`Ed25519`), schema-less SHA-256 opaque sessions (`shareable service SessionResolver`, linear `SessionToken` / `mint_session_token`, zero SQL deps), and concurrency-capped OWASP `Argon2id` (`PasswordHasher.verify_optional` w/ startup `dummy_phc`, `max_verify_*` caps, `ctx.trace` parenting, `503` + `Retry-After`, on `std.crypto.argon2id`).
- **`vein.test` (`test_deps` only) & `vein-cli`:** `Harness` (`HarnessConfig.max_body_bytes` forwarded to `CompiledRoutes` & `http.TestServer`), `with_app`, `StaticAuth`, dual-lane `TestExchange`, loopback TCP/Unix SSE & WS helpers, and `.Process`-free fail-closed `std.cli` commands (`--json` envelopes, `doctor --strict`).

---

## 2. Workspace Layout & Dependency DAG

```text
vein/
  workspace.blood              // members: ["pkg/vein/*", "cmd/*", "examples/*", "benchmarks/vein", "site"] + deduplicated grants
  blood-lint.json              // { "lexicon": true }
  CHANGELOG.md                 // Release notes (v0.1.0–v0.5.0)
  LICENSE                      // MIT License
  SECURITY.md                  // Threat model, boundary & vulnerability reporting
  README.md                    // Overview, quick start, package & CLI reference
  PLAN.md                      // Architecture reference (this file)
  ROADMAP.md                   // Single official roadmap & execution tracker
  AGENTS.md                    // Agent rules & finish-gate work-loop
  .agents/{hooks,skills/vein-dev/}
  benchmarks/                  // Reproducible 2x3 harness (vein, go, rust, loadgen)
  docs/{PHILOSOPHY,DECISIONS,benchmarks,spike-notes}.md
  scripts/{check,fmt-check,regen,security-check}.sh
  skills/vein/SKILL.md         // Compact consumer & agent cheat sheet (<= 250 lines)
  templates/production-proxy/  // Single-source Caddy, Envoy v1.40+, nginx, K8s & CI blueprints
  pkg/vein/
    core/                      // caps: [], deps: [] — schema, context, error, op, openapi, sanitize, core_tests
    config/                    // caps: [.Env, .Fs], deps: [config, vein.core] — env, values, loader, runtime
    log/                       // deps: [log, vein.core] — sink, redact, access, pretty, async
    trace/                     // caps: [.Clock, .Random, .Env], deps: [otel, vein.core] — request_id, context, spans, memory, batch
    http/                      // deps: [http, tls, cache, log, otel, otel.http, vein.core, vein.config, vein.log, vein.trace]
                               //   adapter, auth, client_trace, codec, conditional, cookies, cors, extract, headers, lifecycle,
                               //   otlp, problem, query, query_cache, readiness, realtime, routes, runtime, server, sse, ws, ws_hub
    auth/                      // opt-in quarantined (ADR-023, ADR-026); deps: [crypto, jwt, vein.core, vein.config, vein.log, vein.trace, vein.http]
                               //   jwt, session, password
    test/                      // test_deps only; deps include tls — auth, client, assertions, harness, realtime
  cmd/vein-cli/                // caps: [.Fs, .Env, .Stdio, .Clock], deps: [vein.core] — main, envelope, map, openapi, scaffold, doctor, guide
  examples/
    notes-api/                 // HTTP + RFC 10008 QUERY + QueryCache + trace chain + OpenAPI 3.2 drift check
    realtime-chat/             // SSE (GET + QUERY) + RFC 6455 WebSocket WsHub fan-out + SIGTERM 1001 drain
    tasks-api/                 // Authenticated long-lived WAL sql.sqlite.Open DB actor + TaskReadiness + ETag/304 + ProxyAuth
    auth-api/                  // End-to-end opt-in vein.auth (register/login/logout/me/QUERY) over sql.sqlite (ADR-023)
  site/                        // vein-docs — static-first pure-Blood docs, --export-static, pkg/mermaid & /llms.txt (ADR-022)
```

**Dependency DAG:** `vein.core` -> `{vein.config, vein.log}` -> `vein.trace` -> `vein.http` -> `{vein.auth (opt-in), vein.test}`. `vein-cli` depends solely on `vein.core`. Zero SQL/Redis dependencies exist inside `vein.*` (`ADR-002`). See [README.md](./README.md#workspace-packages) for package `caps` ceilings and CLI flags.

---

## 3. Core Model & Blood-Native Composition (`ADR-014`, `ADR-019`)

- **Right-sized `vein.core` for `v0.1.0` (`ADR-019` / `P3-6`):**
  - `OpKind` (`Query`, `Mutation`, `Stream`, `BidiStream`), `ExecutionLane` (`Inline`, `Worker`), `FieldViolation`, and 13-variant `vein.core.Error`.
  - Explicit `mut ctx: vein.core.Context` (`request_id`, `protocol`, `principal`, `trace`, `parent_span_id`, `trace_state`, `baggage`, `cancelled: bool` — never non-`Portable` `CancelToken`).
  - Speculative `v0.2+` GraphQL/Federation placeholders (`SelectionMask`, `LoaderSlot`, `Error.path`, `ErrorMode.PartialFields`, `TypeRef.format_sdl`, `ArgDef`, `EntityKeyRef`, `OpDef.{cost_weight,error_mode,needs_tags}`) were pruned in `P3-6` so `blood map --sig 'vein.core.*'` stays high-signal for coding agents.
- **Two-tier Blood-native composition (`ADR-014`, `ADR-019`):**
  1. **Wrapping `layer`s** on `shareable service vein.http.Dispatcher` (wrapping **all four ingress hooks**: `dispatch_inline`, `dispatch_worker`, `dispatch_sse`, and `on_ws_upgrade`, forwarding remaining hooks via `..`) and on domain `service`s.
  2. **Plain typed Blood functions** for route guards (`require_principal`, `require_scope`) and request helpers (`decode_json<T>`, `path_*`, `query_*`, `Violations`) with visible `needs`/`fails`.

---

## 4. HTTP, `QUERY` & Realtime Runtime (`vein.http`)

```text
External Proxy (Caddy / Envoy v1.40+ / nginx)
  --[TLS + H2/H3 (+ edge JWT/forward_auth) terminated; HTTP/1.1 over TCP or Unix socket]-->
http.BoundServer
  --> AdapterExchangeCompiled (http.Exchange)
      |-- check_request_head: body budget, Content-Type, CORS preflight, RequestIdPolicy + AccessRecord
      |-- inline HTTP lane (BodyPlan.Buffer/Discard): probes (/healthz, /readyz), OPTIONS/HEAD
      |-- SSE lane (OpKind.Stream, GET or QUERY -> Outcome.Sse): SseHub subscribe + on_close unsubscribe_all
      |-- WS upgrade lane (OpKind.BidiStream, inline GET -> Outcome.Upgrade): RFC 6455 + mandatory Origin
      |     allowlist -> bounded permit -> WsHandover -> run_ws_supervisor (Duplex loop, WsHub, 1001 drain)
      '-- worker HTTP lane (BodyPlan.Worker) --> http.OffloadGate (503 + Retry-After on overload)
            --> AdapterWorkerCompiled (shareable http.WorkerHandler)
                  --> Dispatcher layer stack (ProxyAuth, etc.) + CompiledRoutes
                        --> vein.core.Error -> RFC 9457 http.ProblemDetails (+ request_id/trace_id)
```

- **5-stage graceful shutdown (`ADR-006`, `ADR-017`):**
  1. Open `Signals` (`SIGINT`, `SIGTERM`) *before* spawning worker/pool threads; on signal, log `shutdown.begin` and flip `ServerLifecycle` (`/readyz` -> `503`).
  2. Optional `pre_stop_ms` propagation wait (2nd signal interrupts).
  3. `BoundServer` drains in-flight HTTP & SSE streams up to `drain_ms`.
  4. Cancel `ServerLifecycle.shutdown_source()`, wake active WebSockets to send RFC 6455 `1001 Going Away` and join `run_ws_supervisor`, close/join `WorkerPool`, and safely unlink Unix `.sock` (`stat.kind == .Other`).
  5. Run ordered `on_shutdown` flush (Stage 5a bounded `flush_traces_bounded` -> Stage 5b `AsyncDrain` stop/join) and log `shutdown.complete`.
- **RFC 10008 `QUERY` & single-source OpenAPI `3.2.0` (`ADR-007`, `ADR-008`, `ADR-019`):**
  - Strict no-sniff `Content-Type` (`400`/`415` + RFC 9651 `Accept-Query`), `Accept` (`406`), `Vary: Accept`, weak/list `If-None-Match` (`304`), `Cache-Control: private` default, `scope_key`-isolated SipHash `QueryCache` (`canonicalize_json` depth/trailing-byte/duplicate-key checks), and opt-in `compat_post_fallback` (RFC 9745 `Deprecation: @<epoch>` + `Sunset`). Stateful `QueryHandleStore` (`handles.blood`) was deferred to `v0.2+` in `P3-6` (`ADR-019`) so `v0.1.0` ships zero single-replica-only stateful traps.
  - `vein.core.openapi_json` is the single canonical OpenAPI `3.2.0` exporter (native `paths.<p>.query`, SSE `text/event-stream` `itemSchema`, WS `101`, typed scalar `path_params`/`query_params`, and `routes_from_registry` 1-to-1 parity verification).

---

## 5. Observability, Testing & Agent-First CLI

- **Observability (`vein.log`, `vein.trace`):** atomic CRI-safe `<= 14 KiB` JSONL (`std.json.Writer`, RFC 7493 guard) + `PrettyDev`, priority-drop `AsyncSink`/`AsyncDrain`, ECMA-48 CSI/C1/`U+2028`/secret `Redactor` (never logging `QUERY`/SSE/WS bodies), `RequestIdPolicy`, W3C `traceparent`/`tracestate`/allowlisted `baggage`, `ClientPropagator`, CSPRNG `new_prod_tracer_state()`, `Tracer.Batch`, opt-in `enable_otlp` / `serve_with_otlp()`, and bounded `flush_traces_bounded` (Stage 5a before Stage 5b `AsyncDrain`).
- **Testing (`vein.test`):** socket-free `Harness` + `Harness.Runtime` + `with_app` (driving both `Inline` and `Worker` lanes via `TestExchange`) + loopback TCP/`/tmp` Unix SSE & WS clients (`open_sse_*`, `connect_ws_*`, `expect_sse_event`, `expect_ws_*`, plus `M3.4` `with_live_tcp`/`with_live_unix` and typed `expect_json<T>`).
- **Agent-first CLI (`vein-cli`, `ADR-012`, `ADR-019`):** non-interactive `cli.Spec` + `checked_opt` fail-closed parsing + `std.json.Writer` envelopes (`schema_version: 1`, exit codes `0`/`1`/`2`/`3`). `M3.4` removed the dead `vein db` stub, single-sourced `vein new` templates with `schema.blood` + `ServiceRuntime`, and tuned `vein doctor --strict` for zero heuristic false positives.

---

## 6. `v0.1.0` Release Baseline & Post-`v0.1.0` Tracks

Exact tasks and exit criteria live in [ROADMAP.md](./ROADMAP.md):
- **`M3.4` (Done, `ADR-018` & `ADR-019`):** pruned `v0.2+` seams, `handles.blood`/`openapi.blood`, and test-only/duplicate helpers; added OpenAPI `{param}` export + `RouteSpec.from_op`/`verify_registry_routes`, zero-closure `ServiceRuntime` + `ServeConfig.from_runtime`, all-4-hook `ProxyAuth`, typed extractors/`Violations`/`QueryCache.get_or_compute`, `vein.test` typed JSON + `@inline with_live_tcp`/`with_live_unix`, standalone `.Git` `vein new`, `vein guide realtime`, and zero-FP `vein doctor`.
- **`M3.5` (Done, `v0.1.0` Release Gate):** adversarial security & ASan/UBSan/VM-fuzz suite (`pkg/vein/http/security_tests.blood`, `scripts/security-check.sh`, `SECURITY.md`), reproducible 2×3 benchmarks (Vein `--release --opt 3` vs. Go `net/http` & Rust Axum in `benchmarks/` + `docs/benchmarks.md`), authenticated `pkg/sql` (`sql.sqlite`) CRUD example (`examples/tasks-api`, `vein guide db`), and `LICENSE`/`CHANGELOG.md`/`vein --version`.
- **`M3.6` (Shipped in `v0.1.0`, polish in `v0.1.1`, `ADR-022` superseding `ADR-020`):** static-first pure-Blood documentation site in `site/` (`vein-docs`) using Blood `md`/`html`/`syntax`/`mermaid`/`color` + `http.Response.html` + `http.serve_file` (`.Worker`), `SiteSnapshot`, unified client-side subsequence search (`#vein-search-index`), `Accept: text/markdown` in local preview (`Vary: Accept`), `/llms.txt`, `/llms-full.txt`, and `--export-static <dir>` on GitHub Pages.
- **Post-`v0.5.0` Planned Milestones (`v0.6.0`–`v0.7.0`) & Backlog:** `v0.5.0` shipped Blood `0.0.30` (`#85`), framework-owned `/healthz` & `/readyz` + `ReadinessCheck` (`#79`), `exit_on_startup`, W3C `ProblemBody.trace_id` isolation, `with_conditional_etag`, and the WAL SQLite DB actor (`#81`, `ADR-027`). Next up: `v0.6.0` thin outbound HTTP JSON/BFF error helpers (`#80`), and `v0.7.0` graceful `pkg/schedule` background workers & shared runtime seam (`#78`), followed by Backlog tracks (`vein.grpc` `#2`, code-first `vein.gql` `#5`, and optional multi-replica Redis `#10`; SQL apps use Blood `pkg/sql` directly).

---

## 7. Risk Register

| Risk | Mitigation |
|---|---|
| Agent hallucination or context bloat from noisy APIs | Keep one canonical API per task; prune `v0.2+` placeholders and duplicate aliases (`ADR-019`); keep `needs`/`fails` inspectable in `blood map --sig 'vein.*'`. |
| `.env` settings dropped or `AsyncDrain`/OTLP unpumped | `ServeConfig.from_runtime(cfg)` + `vein.http.ServiceRuntime` (`P3-7`) wire all `RuntimeConfig` knobs, pump `AsyncDrain`/OTLP, and flush in shutdown order. |
| Auth bypass on SSE/WebSocket or TCP header spoofing | `AuthLayer` + `ProxyAuth` (`P3-8`, `ADR-023`) wrap all 4 `Dispatcher` ingress hooks (`inline`, `worker`, `sse`, `ws_upgrade`), clear `ctx.principal`, fail closed on malformed credentials, strip untrusted headers, and support `NonEmptySecret` proxy verification. |
| Invalid OpenAPI `3.2.0` on CRUD routes or route drift | Declare typed `ParamDef` `path_params` in `vein.core.openapi_json` and verify `Registry` against `Dispatcher.routes()` via `routes_from_registry` (1-to-1 by `op_name`). |
| Unaudited crypto/TLS/QUIC or AWS-LC FFI shipped to prod | External TLS mandatory (`ADR-009`, `ADR-026`); `ws.blood` seals plaintext WS with `tls.Disabled`; `vein doctor --strict` enforces stateless lexical allowlists (`tls.{Tls,Disabled,Error}` only), target-based `grants:` checks across `workspace.blood` & `package.blood`, `rename:` bans on `tls`/`crypto`/`http`, custom `tls.Tls`/`crypto.Crypto` layer bans, hard-bans on `crypto.awslc`/`tls.awslc`, `http.tls`/`http.h3`/`quic*`/`bls`/`kzg`/`merkle`/`secp256k1`, core `"crypto"`/`crypto.Unaudited`, active `pkg/http` TLS hooks, `Secret.ed25519_*`, and `std.hash.Blake3`, while emitting `pre_audit_blood_crypto` / `pre_audit_vein_auth` advisories (exit `0`) for opt-in non-core `crypto`/`vein.auth` consumers; `scripts/check.sh` guards `package.lock` against `awslc`/`allow_ffi`. |
| WebSocket CSWSH, fd leaks, or blocking reactor | Mandatory non-wildcard `Origin` allowlist, inline-only `Outcome.Upgrade`, bounded permits, infallible `Duplex` return + close, `1001` drain, and `OffloadGate` worker lane. |
| HashDoS or cross-principal `QUERY` cache poisoning | `SecureMap.with_key`, SipHash pre-hashing, mandatory `QueryCache` `scope_key`, hardened `canonicalize_json` (stateful `QueryHandleStore` deferred to `v0.2+` shared store). |
| Breaking pre-`1.0` Blood bumps or `defer` skipped in tests | Isolate `pkg/http` in `adapter.blood` (`ADR-001`); use non-trapping `vein.test.expect_*?` and `/tmp` short Unix socket paths on macOS. |
