# Vein v0.5.0 — Blood 0.0.30 Upgrade, Pluggable `/readyz` Readiness Checks & Everyday HTTP/SQL Ergonomics

*   **Author:** Khanh Le (@lednhatkhanh)
*   **Status:** Implemented (`v0.5.0`)
*   **Date:** 2027-01-01
*   **Linked Milestone / Issues:** `v0.5.0 — Everyday HTTP, Startup Ergonomics & /readyz Checks` ([`#85`](https://github.com/lednhatkhanh/vein/issues/85), [`#79`](https://github.com/lednhatkhanh/vein/issues/79), [`#81`](https://github.com/lednhatkhanh/vein/issues/81))

---

## Overview

Vein `v0.4.0` is pinned to Blood `0.0.28` (`#43475fb3`, store vintage — the compiler's internal binary store format hash — `#b6a0044a`) across 7 library packages (`vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `vein.test`), `cmd/vein-cli`, 4 reference examples, `benchmarks/vein`, and `site/`. Blood `0.0.29` and `0.0.30` (`#76630ce8`, store vintage `#0a10e4f8`) raise `OLDEST_CHECKOUT_PIN` (Blood's minimum auto-dispatched manifest toolchain pin) to `0.0.30`, move `log.OwnedRecord`/`log.OwnedField` into `std.log`, return `Result<Duplex, DetachedConn>` from `http.Duplex.from_detached`, replace `jwt.Validation.{audience,require_aud}` with `AudiencePolicy`, add first-party `layer crypto.Disabled: Crypto` alongside 9 new `crypto.Crypto` operations, and require Clang 18+ or Apple Clang 17+ on non-Windows AArch64 hosts.

Vein `v0.5.0` delivers four feature workstreams plus release prep across **6 sequential slices (`Slice 0`, `1`, `2`, `3a`, `3b`, `4`) shipped in 5 PRs**:

1.  **Blood `0.0.30` upgrade & `ADR-026` refinement (`Slice 0`–`1`, PR 1, [`ADR-001`](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility), [`ADR-026`](../DECISIONS.md#adr-026-blood-0028-upgrade-tlsdisabled--cryptocrypto-security-boundary-aws-lc-hard-ban--stopgap-retirement)):** Run pre-merge empirical probes, then pin Blood `0.0.30` across manifests, CI (enforcing AArch64 Clang 18+ / Apple Clang 17+), scaffolds, and docs, allowlisting `crypto.Disabled` in `ADR-026` Tier 1 and auditing active `STOP-GAP(blood)` guards.
2.  **Framework-owned probes & opt-in `ReadinessCheck` (`Slice 2`, PR 2, [`#79`](https://github.com/lednhatkhanh/vein/issues/79)):** Move canonical `/healthz` and `/readyz` handling into the framework adapter with `Cache-Control: no-store` and back `/readyz` with an opt-in `ServiceRuntime`-owned background readiness loop so dependency checks never block the reactor, `WorkerPool`, or `/readyz` transitioning to `503 {"status":"draining"}` on `SIGTERM` (while short driver timeouts keep Stage 5b join bounded).
3.  **Everyday startup, error-correlation & conditional-GET helpers (`Slice 3a`, PR 3, [`#81`](https://github.com/lednhatkhanh/vein/issues/81)):** Replace silent startup exits with a `Stdio`-only `Result`-based startup exit helper (`exit_on_startup`), replace `Error.Internal.trace_id` with `detail: str = ""` alongside `Context.correlation_id()`, fix RFC 9110 bugs in `matches_if_none_match` and multi-line `Vary` merging, and add a `with_conditional_etag` helper for `GET`/`HEAD` `304` responses.
4.  **Long-lived SQLite WAL actor & Postgres guidance (`Slice 3b`, PR 4, [`#81`](https://github.com/lednhatkhanh/vein/issues/81)):** Refactor `examples/tasks-api` to a single long-lived `sql.sqlite.Open` WAL actor with `sql.migrate(...)` and `/readyz` DB probing, while documenting `sql.pg.Pool` for production PostgreSQL in `vein guide db` and `site/content/data-sql.md` with zero SQL or `pkg/pool` dependencies inside `pkg/vein/*` or `cmd/vein-cli` ([`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary)).
5.  **Release prep & deep security gate (`Slice 4`, PR 5 + tag `v0.5.0`):** Bump `VEIN_VERSION`, sync governance docs/ADRs/site guides, and run `./scripts/security-check.sh deep`.

### Domain & Runtime Terms

| Term | Status | Definition |
| --- | --- | --- |
| `std.log.Record` / `std.log.OwnedField` | changed (Blood `0.0.29`) | Canonical owned log record and field types moved from `pkg/log` (`log.OwnedRecord`, `log.OwnedField`, `log.OwnedValue`, `log.own_fields`) into `std.log`. |
| `crypto.Disabled` / `crypto.Unaudited` | changed (Blood `0.0.29`) | `crypto.Disabled` is Blood's first-party fail-closed `layer crypto.Disabled: crypto.Crypto` (mirroring `tls.Disabled`). `crypto.Unaudited` is Blood's pure-Blood pre-audit crypto layer, triggering `ADR-026` Tier 2 warnings in non-core packages and Tier 3 errors in core packages. |
| `vein doctor` | existing (`cmd/vein-cli`) | Vein's static boundary auditor enforcing `ADR-002` (SQL-free framework) and `ADR-026` (three-tier TLS/crypto allowlist, advisory, and hard-ban rules). |
| `jwt.Validation.AudiencePolicy` | changed (Blood `0.0.29`) | Enum (`Absent`, `Contains(str)`, `RequireNonEmpty`, `Any`) replacing `audience: Option<str>` and `require_aud: bool`. Default `.Absent` rejects any present `aud` claim per RFC 7519 §4.1.3. |
| `http.Duplex.from_detached` | changed (Blood `0.0.29`) | Returns `Result<Duplex, DetachedConn>` instead of `Duplex`; `.Err(detached)` returns the linear `DetachedConn` for caller cleanup. |
| `shareable service` / `fork` `service_wiring` | existing (Blood `0.0.27+`) | Blood's `shareable service` layers can cross worker threads (`PoolTasks`); ordinary `service` layers (such as `sql.Db`) are task-local and cannot be shared across `WorkerPool` threads. Blood `0.0.27+` `service_wiring` also rejects `fork` calls referencing stateful/cleanup-bearing layers provided inside the same `scope`. |
| `ServerLifecycle` / `LifecycleHandle` | existing (`vein.http`) | `ServerLifecycle` is the ambient read-only service exposing `is_ready()` / `is_shutting_down()` / `shutdown_source()`; `LifecycleHandle` is the underlying refcounted handle owning `LifecycleState`, the `http.ServerHandle` slot, and shutdown `CancelSource`s. |
| `5-stage shutdown` (`Stage 1`–`Stage 5b`), `pre_stop_ms`, `AsyncDrain` | existing (`vein.http`, `vein.log`) | Vein's built-in `SIGTERM` lifecycle (`ADR-006`): Stage 1 marks shutting down and waits `pre_stop_ms` (Kubernetes endpoint propagation delay while `/readyz` returns `503 {"status":"draining"}`); Stage 2 stops accepting connections; Stage 3 drains in-flight HTTP/SSE/WS (`drain_ms`); Stage 4 cancels workers (`LifecycleHandle.cancel`); Stage 5a flushes OTLP spans; Stage 5b closes and joins `AsyncDrain` (Vein's background non-blocking log writer task). |
| `AdapterExchangeCompiled` / `TestExchange` | existing (`vein.http`, `vein.test`) | Vein's production and socket-free test `http.Exchange` adapters that run `check_request_head` and `execute_request_compiled` before invoking user `Dispatcher` hooks. `vein.test.with_app` compiles routes once into a test `App` client whose 11 `App.*` request helpers dispatch through `TestExchange`. |
| `OffloadGate` | existing (`pkg/http`) | `http.WorkerPool`'s bounded in-flight request gate (`max_in_flight`); sheds excess `.Worker`-lane traffic with `503` + `Retry-After`. |
| `QueryCache` | existing (`vein.http`) | Vein's per-process `SipHash`-keyed cache over `cache.Loading` for RFC 10008 HTTP `QUERY` responses (seeded via `std.crypto.SipKey`, unrelated to SQL). |
| `ProblemBody` | existing (`vein.http`) | Vein's RFC 9457 Problem Details JSON response struct (`type`, `title`, `status`, `detail`, `request_id`, `trace_id`). |
| `ServiceInit` | changed (`#81`) | Return enum of `ServiceRuntime.init`: `Run(ServiceRuntime)` to start serving, or `Exported` after handling `--export-registry` / `--export-openapi`. |
| `ReadinessCheck` / `ReadinessOptions` | proposed (`#79`) | Opt-in `pub shareable service ReadinessCheck` (`fn check_name() -> str`, `fn check() -> Result<(), str>`) polled by `ServiceRuntime` when `ServiceOptions.readiness` is configured. |
| Monotonic readiness lease | proposed (`#79`) | Dependency readiness state stored in `@derive(Copy) LifecycleState` on `LifecycleHandle`, updated off the request path by `ServiceRuntime` (or `Harness.poll_readiness()` / `poll_readiness_once` in `Clock.Test` tests) and read O(1) inline by `/readyz`. |
| `exit_on_startup` | proposed (`#81`) | `Stdio`-only `Result`-based startup exit helper in `vein.http` that scrubs Container Runtime Interface (CRI) control bytes, URL credentials/queries/fragments, and `Bearer`/`Basic` tokens before printing one bounded line to `stderr` and returning exit code `1` or `2`. |
| `with_conditional_etag` | proposed (`#81`) | Pure `vein.http` helper adding `ETag` and RFC 9110 §15.4.5 `304 Not Modified` handling to `200` `GET`/`HEAD` responses while skipping `Cache-Control: no-store`, `Set-Cookie`, `Vary: *`, and `Body.SizedEmpty(_)` (a bodyless `pkg/http` response carrying `Content-Length` without payload bytes). |
| `sql.sqlite.OpenOptions` / `bsqlite` | existing (Blood `0.0.30`) | Layer 1 SQLite configuration (`readers`, `busy_ms`, `stmt_cache`) built over Blood's low-level `bsqlite` SQLite 3 driver; `sql.sqlite` does not export a standalone `Conn` type for `pkg/pool`. |

## The Problem

Vein `v0.4.0` faces six toolchain, operational, and ergonomic defects:

1.  **Broken build, test, and CI on Blood `0.0.30`:** Blood `0.0.30` rejects checkout pins older than `0.0.30`. Upgrading breaks `vein.log` and `vein.test` (`log.OwnedRecord`/`OwnedField` moved to `std.log`), `pkg/vein/http/ws.blood` (`http.Duplex.from_detached` returns `Result`), `pkg/vein/auth/jwt.blood` (`jwt.Validation.require_aud` removed and `audience` defaults to `.Absent`), and `pkg/vein/auth/auth_tests.blood` (`FailingCrypto` missing 9 new `crypto.Crypto` ops). Simultaneously, `cmd/vein-cli/doctor.blood` currently hard-bans Blood `0.0.30`'s new first-party `crypto.Disabled` with exit `2`, and `.github/actions/setup-blood/action.yml` pins `0.0.28` without checking Blood `0.0.30`'s Clang 18+ / Apple Clang 17+ requirement on non-Windows AArch64 (`ubuntu-24.04-arm`, `macos-26`).
2.  **`/readyz` ignores configured dependency health and repeats manual probe boilerplate (`#79`):** `vein.http.dispatch_probe` returns `200 {"status":"ready"}` whenever `ServerLifecycle.is_ready()` is `true`, even if the app's database is unreachable, and omits `Cache-Control: no-store`. Every service (`vein new`, `site/`, and all 4 examples) repeats identical `dispatch_probe(route_id)` boilerplate inside `dispatch_inline`. Moving `/readyz` directly onto `Dispatcher.dispatch_worker` with synchronous DB checks fails under Blood's runtime: it breaks existing dispatchers with silent `404`s, routes probes through user worker middleware (`RequestGuard`), lets `WorkerPool` load spikes trigger Kubernetes eviction cascades, stalls `503 {"status":"draining"}` during `pre_stop_ms`, and cannot preempt a blocked OS/DB syscall because `std.tasks.Task.join_ok` has no timeout parameter.
3.  **Silent startup failures and non-hermetic `--export-openapi` (`#81`):** `examples/tasks-api/main.blood` has 8 silent `return 1u8`/`2u8` boot exits (and `examples/notes-api/main.blood` has 4), producing opaque Kubernetes `CrashLoopBackOff` pods. Because `ServiceRuntime.init` does not start `AsyncDrain` until `svc.serve()` (and `std.Log` is not yet provided during `main()` setup), startup errors cannot rely on `std.Log`. In addition, `examples/tasks-api/main.blood` validates `VEIN_PROXY_SECRET` and seeds `SipKey` before calling `ServiceRuntime.init`, causing `--export-openapi` to exit `2` whenever `VEIN_PROXY_SECRET` is set to an empty or whitespace string.
4.  **`ProblemBody.trace_id` leaks internal labels and forces `trace_id` plumbing (`#81`):** `pkg/vein/http/problem.blood` copies any non-empty `Error.Internal.trace_id` directly into the wire JSON `"trace_id"` field. Today `examples/auth-api/store.blood` and `examples/auth-api/app.blood` pass static labels like `vein.core.internal("user_insert")`, leaking `"trace_id": "user_insert"` to external clients even under `ProblemPolicy.Redact`. Meanwhile, `examples/tasks-api/app.blood` repeats 4-line `ctx.trace` extraction and threads `trace_id` through all 6 `TaskStore` methods only because `vein.core.internal` requires a `trace_id` argument.
5.  **Conditional `GET`/`HEAD` `ETag`/`304` is missing and `matches_if_none_match` / `merge_vary_header` have RFC 9110 bugs (`#81`):** `compute_weak_etag` and `matches_if_none_match` exist in `vein.http`, but standard `GET`/`HEAD` handlers have no helper to attach `ETag` and emit RFC 9110 §15.4.5 `304 Not Modified` responses. Existing `matches_if_none_match` reads only the first `If-None-Match` header line (violating RFC 9110 §5.3), accepts lowercase `w/` and whitespace after `W/` (violating RFC 9110 §8.8.3), and does not validate enclosing `"..."` quotes. In addition, `pkg/vein/http/adapter.blood`'s `merge_vary_header` (used by `finalize_response`, `build_query_response`, and `QueryCache.get_or_compute`) drops lines 2..N of multi-line `Vary` headers, and `vein.access` logs non-zero `bytes_out` on `HEAD` responses in both `execute_request_compiled` and `finish_early_response`.
6.  **`examples/tasks-api` re-opens SQLite per request and `vein guide db` is a single unformatted line (`#81`):** `examples/tasks-api/store.blood` runs `provide { sql.sqlite.Open(db_path, ...) }` on every request behind `Shared<Mutex<bool>>`, yielding 0% `stmt_cache` hit rate and repeated file open/close overhead. Meanwhile, Blood `0.0.30`'s `sql.sqlite` does not export a `Conn` struct for `pkg/pool` (whereas `sql.pg` wraps `pkg/pool` as `sql.pg.Pool`), and `cmd/vein-cli/guide.blood` emits the entire `db` guide as one ~700-character line.

## Goals

*   **`Slice 0` — Empirical Blood `0.0.30` spike:** Run Probes 1–6 against Blood `0.0.30` and record verified results in [`docs/spike-notes.md`](../spike-notes.md) before locking Slices 1–3.
*   **`Slice 1` (Dedicated Blood `0.0.30` Upgrade Issue + PR 1) — Atomic Blood `0.0.30` baseline, `ADR-026` Tier 1 `crypto.Disabled` & CI parity:**
    *   Upgrade workspace manifests, lockfile, CI (with AArch64 Clang 18+ / Apple Clang 17+ enforcement), scaffolds, and docs-site version strings to Blood `0.0.30`, passing `./scripts/check.sh` on `main` before new features land.
    *   Migrate `vein.log`/`vein.test` to `std.log.Record`/`OwnedField`, handle `http.Duplex.from_detached` `Result` in `vein.http`, and migrate `vein.auth` JWT validation to `AudiencePolicy.RequireNonEmpty`.
    *   Allowlist `crypto.Disabled` in `ADR-026` Tier 1, move Tier 2 `pre_audit_blood_crypto` to stateless per-file `crypto.Unaudited` source checks, replace `FailingCrypto` with `crypto.Disabled`, ban custom `crypto.Crypto` layers everywhere, and audit active `STOP-GAP(blood)` guards in [`docs/upstream-blood.md`](../upstream-blood.md).
*   **`Slice 2` (`#79` + PR 2) — Framework-owned probes & `ServiceRuntime`-owned `ReadinessCheck`:**
    *   Intercept canonical `/healthz` and `/readyz` inside the framework adapter with `Cache-Control: no-store` before `AuthLayer`/`Dispatcher`, delete `vein.http.dispatch_probe` and custom-ID args on `probe_routes()`, and remove manual probe boilerplate from `vein new`, `site/`, and all 4 examples while keeping `ServerLifecycle` and downstream `needs` unchanged.
    *   Add opt-in `ReadinessCheck` / `ReadinessOptions`, a Stage-1-cancelled `ServiceRuntime`-owned background readiness loop updating a `@derive(Copy)` monotonic lease on `LifecycleHandle`, a fail-fast guard against miswired default checks, and deterministic `Clock.Test` harness testing (`HarnessConfig.readiness_max_stale_ms` + `Harness.poll_readiness()`).
*   **`Slice 3a` (`#81` Part 1 + PR 3) — Core error hygiene, startup exit helper & conditional `GET`/`HEAD` `ETag`/`304`:**
    *   Replace `Error.Internal.trace_id` with `detail: str = ""`, populate `ProblemBody.trace_id` unconditionally from W3C `ctx.trace_id_hex()`, and add `Context.correlation_id()` in pure `vein.core`.
    *   Export `vein.http.exit_on_startup`, make `ServiceRuntime.init` return `ServiceInit fails { vein.core.Error }` (`Run` | `Exported`), make `QueryCache.new` fail `vein.core.Error` alongside `ServiceRuntime.sip_key()`, and migrate all workspace callers so PR 3 compiles and passes `./scripts/check.sh`.
    *   Fix RFC 9110 bugs in `matches_if_none_match` and `merge_vary_header`, add `vein.http.with_conditional_etag`, and log `bytes_out = 0` on `HEAD` responses across both normal and early error paths.
*   **`Slice 3b` (`#81` Part 2 + PR 4) — Long-lived WAL SQLite actor, `/readyz` DB probe & docs:**
    *   Refactor `examples/tasks-api` to one long-lived `sql.sqlite.Open` WAL actor (`sql.migrate(...)` once at boot, bounded `try_send` backpressure, `/readyz` DB probing, `with_conditional_etag`, and handler-boundary `std.Log.error` with `ctx.correlation_id()`), and add handler-boundary error logging in `examples/auth-api/app.blood`.
    *   Reformat `vein guide db` into multi-line sections and update docs-site guides with both the SQLite WAL actor and production Postgres `sql.pg.Pool` recipes.
*   **`Slice 4` (Release-prep PR 5 + tag `v0.5.0`) — Version bump, governance docs & deep security gate:**
    *   Bump `VEIN_VERSION` to `"0.5.0"`, sync `CHANGELOG.md`, `ROADMAP.md`, `docs/DECISIONS.md` (`ADR-026` refinement + `ADR-027`), `SECURITY.md`, `skills/vein/SKILL.md` (`<= 250` lines), `cmd/vein-cli/guide.blood`, and `site/`, and pass `./scripts/check.sh` + `./scripts/security-check.sh deep` before tagging `v0.5.0`.

## Non-Goals

*   **Adding a SQL preset to `vein new`:** Presets remain `minimal` and `production-proxy`; `cmd/vein-cli` keeps zero SQL/`pool` dependencies (`ADR-002`).
*   **Adding `pkg/sql` or `pkg/pool` to `pkg/vein/*`:** Database drivers and pooling stay in Layer 3 application code (`ADR-002`, `ADR-024`).
*   **Write-side conditional requests (`If-Match` / `412`), `If-Modified-Since` HTTP-date parsing, or implicit ETag hashing / implicit `Cache-Control` synthesis in `finalize_response` or `with_conditional_etag`:** Out of scope per `ADR-015` and `ADR-019` to avoid hidden header mutation, hashing overhead, or size oracles on dynamic/sensitive responses.
*   **Adopting `(early)` Blood `0.0.30` packages:** `pkg/mcp*`, `pkg/metrics`, `pkg/ratelimit`, `pkg/redis`, `pkg/crypto.awslc`, `pkg/tls.awslc`, `pkg/http.h3`, and `otel.http.LogSink` remain deferred under `ADR-025`.
*   **Rewriting `examples/auth-api`'s storage layer:** `examples/auth-api/store.blood` stays untouched; only `examples/auth-api/main.blood` (Slice 3a startup/`QueryCache` wiring) and `examples/auth-api/app.blood` (Slice 3b handler-boundary error logging) are updated.
*   **Adding `Context.internal_error()` or redesigning `Tracer.Batch` `unsample_probes`:** `Context.internal_error()` is redundant once `Error.Internal { detail: str = "" }` defaults to `""` and `problem.blood` derives `ProblemBody.trace_id` from W3C context; `unsample_probes` keeps its current behavior (production alerting uses `vein.readiness` `std.Log.warn` + `vein.access` `error_code`).

## Open Questions

Six empirical Blood `0.0.30` probes run in **Slice 0** (recorded in [`docs/spike-notes.md`](../spike-notes.md)) before finalizing Slices 1–3:

*   **Probe 1 (Blood `0.0.30` toolchain, CI AArch64 Clang & `check`/`lint` sweep):**
    *   Fetch verified Blood `0.0.30` archive SHA-256 checksums for `linux-x86_64`, `linux-arm64`, and `macos-arm64`.
    *   Confirm the default Clang version on GitHub Actions `ubuntu-24.04-arm` (`clang >= 18` vs installing `clang-18`/`clang-19` and setting `BLOOD_CC` in `.github/actions/setup-blood/action.yml`) and confirm `macos-26` ships Apple Clang `>= 17`.
    *   Run `BLOOD_TOOLCHAIN=local blood pkg update` + `blood check` + `blood lint` + `blood lint --dead` across the workspace to capture every `0.0.29`/`0.0.30` `view_escapes` (error for rebinding a lent local while an inline slot borrow is live), `pub impl`/`priv impl` (Blood `0.0.30` visibility syntax on impl blocks), `std.log.Record`, `sql.where_all` parentheses (Blood `0.0.30` SQL builder grouping change), and `package.lock` (`awslc`/`allow_ffi`) delta.
*   **Probe 2 (`crypto.Disabled`, `jwt.Validation.AudiencePolicy` & `http.Duplex.from_detached`):**
    *   Confirm `provide { crypto.Disabled }` replaces `priv layer FailingCrypto: crypto.Crypto` in `pkg/vein/auth/auth_tests.blood` (failing HMAC/Ed25519 signing/verification as `VerifyJwtFailure.Invalid`) and confirm `vein.auth` test suite passes `--engine vm` fuzzing.
    *   Confirm `jwt.Validation.AudiencePolicy.RequireNonEmpty` accepts both single-string and array `aud` claims and rejects missing/empty `aud` with an error mapped to opaque `"invalid token"`.
    *   Confirm `http.Duplex.from_detached(move detached)` `.Err(rejected)` closes via `rejected.close()` with zero fd/memory leaks under ASan.
*   **Probe 3 (`STOP-GAP(blood)` retirement check on `0.0.30`):**
    *   Test whether Blood `0.0.30`'s `otel.http.Config.from_env(.Traces)` still defaults explicitly set `""` / `"   "` `OTEL_EXPORTER_OTLP[_TRACES]_ENDPOINT` to `http://127.0.0.1:4318` (if fixed upstream, delete `pkg/vein/http/otlp.blood`'s guard; otherwise retain it).
    *   Confirm all `std.log.Value` variants (`Str`, `Int`, `Uint`, `Float`, `Bool`) so `vein.log.Redactor`, `write_record_json`, and `format_pretty_record` cover every variant.
*   **Probe 4 (`pkg/http` `HEAD` body-stripping & `http.Response` `304` wire framing):**
    *   Verify how Blood `0.0.30`'s `pkg/http` routes `HEAD` against registered `.Get` routes and strips the wire body on `200` `HEAD` responses while keeping `Content-Length` / `ETag`.
    *   Verify `http.Response.empty(304u16)` with preserved `ETag`/`Cache-Control`/`Vary` emits zero `Content-Type` header and zero body bytes on the wire.
*   **Probe 5 (Long-lived `sql.sqlite.Open` DB actor linearity, `readers: 0u64` / `PRAGMA` scope, `--tsan` & Linux `sigprocmask`):**
    *   Check whether Blood `0.0.30` allows `sql.sqlite.Open` to be shared across worker threads directly and confirm `sql.sqlite` exports no `Conn` type.
        *   *Branch 5a (directly shareable):* Drop the actor task in Slice 3b and share `sql.sqlite.Open` directly across `examples/tasks-api` worker threads.
        *   *Branch 5b (non-`shareable`, expected):* Verify running one long-lived `provide { sql.sqlite.Open(path, OpenOptions { readers: 0u64, busy_ms: 1_500u64, stmt_cache: .Lru { cap: 64u64 } }) }` (checking whether `readers: 0u64` is accepted or `readers: 1u64` is the floor, and whether per-connection `PRAGMA foreign_keys = ON` applies to any internal reader connection) inside a dedicated `fork` actor task compiles under `fork` `service_wiring`, drains pending oneshot reply channels cleanly via `Channel.close_drain`, and passes `--asan` + `--tsan`.
    *   Verify on Linux whether spawning `PoolTasks` background tasks (`AsyncDrain`, OTLP, `run_readiness_loop`, or `run_task_db_actor`) before `Signals.open([.Int, .Term])` breaks `SIGTERM` `sigprocmask` inheritance (`ADR-006`):
        *   *Layer 2 contingency (Slice 2):* If pre-`Signals.open` forks miss blocked `SIGTERM`, hoist `Signals.open([.Int, .Term])` to the top of `ServiceRuntime.serve*` (before forking `AsyncDrain`, OTLP, and `run_readiness_loop`) and pass `SignalWatcher` into `run_service_transport` / `serve_*_core`.
        *   *Layer 3 contingency (Slice 3b):* If pre-`svc.serve()` user forks break Linux `SIGTERM` and `sql.sqlite.Open` is non-shareable, do **not** invent a premature cross-layer `SignalWatcher` handoff API ahead of `v0.7.0` (`#78`); fall back to Wait-for-Upstream (`docs/upstream-blood.md` §1.4) and defer the `tasks-api` actor until `#78` owns shared background tasks.
*   **Probe 6 (`ServiceRuntime` readiness loop shutdown, `Clock.now()` monotonicity & `vein.test` determinism):**
    *   Verify `fork { run_readiness_loop(...) }` inside `ServiceRuntime.serve*`'s `scope` compiles under Blood `0.0.30` `service_wiring`, wakes immediately when `LifecycleHandle.mark_shutting_down()` cancels `draining` (`CancelToken.wait_timeout` with `needs { std.tasks.Tasks }`), and joins before Stage 5b closes `AsyncDrain`.
    *   Verify whether `std.sys.Clock.now()` is monotonic on Blood `0.0.30` (supporting the `now_ns < last_ok_ns` fail-closed guard) and confirm `Harness.poll_readiness()` / `poll_readiness_once` runs deterministically in `vein.test.with_app` under `Clock.Test` with zero `PoolTasks` requirement.

## Critical User Journeys (CUJs)

### CUJ 1: Plaintext & Auth Services Upgrade to Blood `0.0.30` Under `ADR-026`

*   **Given:** The Vein workspace and a standalone `vein new demo` project pinned to Blood `0.0.30` across `linux-x86_64`, `linux-arm64`, and `macos-arm64`.
*   **When:** A developer or CI runs `./scripts/check.sh` and `./scripts/security-check.sh pr`, including `vein doctor --strict` on a non-core package using `crypto.Disabled` only (Tier 1), `examples/auth-api` using `crypto.Unaudited` (Tier 2), and negative fixtures declaring custom `layer BadCrypto: crypto.Crypto` or `crypto.awslc` (Tier 3).
*   **Then:** All packages, examples, `site/`, and `vein new demo` build and pass with `0` lint warnings and `0` dead definitions; `vein.log` and `vein.test` expose `std.log.Record` / `std.log.OwnedField`; `vein doctor --strict` exits `0` with zero warnings on `crypto.Disabled`-only packages, exits `0` with only expected Tier 2 advisories on `examples/auth-api` (at most one per non-core file, exempting `pkg/vein/auth/*`), and exits `2` on any custom `crypto.Crypto` layer anywhere in the repo (including tests).

### CUJ 2: Minimal vs. Database-Backed Services Serve `/healthz` and `/readyz` Safely Under Load and Outages (`#79`)

*   **Given:**
    *   (a) A minimal `vein new` service that calls `reg.add_probes()` (which delegates to `probe_routes()`) with `ServiceOptions.readiness: .None`.
    *   (b) `examples/tasks-api` with `ServiceOptions.readiness: .Some(ReadinessOptions { interval_ms: 2_000u64, max_stale_ms: 6_000u64 })` and `TaskReadiness(db)` mounted after `ServiceRuntime.Runtime(svc)` polling `TaskStore.ping()` (`SELECT 1`).
*   **When:**
    *   (1) Clients request `GET /healthz` and `GET /readyz` while healthy (including while `WorkerPool` is saturated).
    *   (2) The database fails or hangs past `max_stale_ms`.
    *   (3) The process receives `SIGTERM` with `pre_stop_ms > 0`, OR `svc.serve()` fails early on bind (port in use), OR a developer configures `readiness: .Some(...)` without mounting a custom `ReadinessCheck` after `ServiceRuntime.Runtime(svc)`.
*   **Then:**
    *   In (a), the service writes zero `dispatch_probe` or `ReadinessCheck` boilerplate and returns `200 {"status":"ok"}` / `200 {"status":"ready"}` with `Cache-Control: no-store`.
    *   In (b)(1), `/healthz` and `/readyz` answer O(1) inline before `AuthLayer`/`Dispatcher` regardless of `WorkerPool` load, and DB probe load stays capped at `1 check per interval_ms`.
    *   In (b)(2), `/healthz` stays `200 {"status":"ok"}`, `/readyz` returns opaque `503 {"status":"not_ready"}` (`Cache-Control: no-store`, zero DB details on the wire), `vein.access` records `error_code: "readiness_failed"` or `"readiness_stale"`, and the background prober emits throttled/transition `vein.readiness` `std.Log.warn` (`readiness.check_failed`) with scrubbed detail (and `readiness.recovered` `Info` on recovery).
    *   In (b)(3), `SIGTERM` cancels `LifecycleHandle.draining` at Stage 1 (flipping `/readyz` to `503 {"status":"draining"}` unconditionally and waking `run_readiness_loop` immediately so it joins before Stage 5b closes `AsyncDrain`), early bind failures cancel `draining` and exit `1` without deadlocking, and miswired default `ReadinessCheck` fails startup immediately with exit `1` and an actionable `stderr` message.

### CUJ 3: Operator Diagnoses Startup Misconfiguration Without Opaque Crash Loops or Broken `--export-openapi` (`#81`)

*   **Given:** `examples/tasks-api` started with (a) `--export-openapi` while `VEIN_PROXY_SECRET="   "` (empty/whitespace), (b) an invalid `VEIN_PORT` or `VEIN_PROXY_SECRET`, or (c) an unwritable `TASKS_DB_PATH` whose failure detail contains URL credentials or a `Bearer` token.
*   **When:** The binary runs `main() -> vein.http.exit_on_startup("tasks-api", try run())`.
*   **Then:** Case (a) writes valid OpenAPI `3.2.0` JSON to `stdout` and exits `0` without evaluating runtime secrets. Cases (b) and (c) exit `2` and `1` respectively after printing one CRI-sanitized, secret-scrubbed diagnostic line to `stderr` (independent of `AsyncDrain` / `std.Log`, with zero double-printing).

### CUJ 4: Clients Revalidate Dynamic `GET`/`HEAD` Resources and Receive W3C-Clean `500` Responses (`#81`)

*   **Given:** An authenticated `GET /tasks/{id}` endpoint returning `200` JSON with `Cache-Control: private, no-cache` wrapped in `vein.http.with_conditional_etag(req, res)`, plus an internal database failure on an untraced request (`ctx.trace == .None`).
*   **When:**
    *   (1) A client fetches `GET /tasks/{id}`, receives `ETag: W/"..."`, and re-sends `GET` (and `HEAD`) with multi-line `If-None-Match` matching that weak ETag (with CORS enabled).
    *   (2) A route sets `Cache-Control: no-store`, `Set-Cookie`, or `Vary: *`.
    *   (3) A store operation fails on an untraced request (`ctx.trace == .None`) and the handler logs with `ctx.correlation_id()` before returning `vein.core.internal(...)`.
*   **Then:**
    *   (1) Revalidation returns `304 Not Modified` with empty body, zero `Content-Type`, and preserved multi-line `ETag`/`Cache-Control`/`Vary`; `HEAD` `200` and early `HEAD` error responses log `bytes_out = 0` in `vein.access`.
    *   (2) `with_conditional_etag` leaves `no-store`, `Set-Cookie`, and `Vary: *` responses unmodified without attaching an `ETag` or returning `304`.
    *   (3) The server log records `correlation_id` (= `request_id`) and the internal cause, while the `500` `application/problem+json` response emits `"request_id": "<id>"` and omits `"trace_id"` (never leaking internal `detail` into `ProblemBody.trace_id` or into `detail` under `ProblemPolicy.Redact`).

### CUJ 5: Developer Builds a Persistent SQLite Service and Adapts It to Production Postgres (`#81`)

*   **Given:** A developer studying `examples/tasks-api`, `vein guide db`, and `site/content/data-sql.md`.
*   **When:** They run `examples/tasks-api`'s concurrent HTTP test suite against a `TempDir` SQLite database and inspect `vein guide db --json`.
*   **Then:** `tasks-api` serves requests through one long-lived `sql.sqlite.Open` WAL actor (`busy_ms: 1_500`, `stmt_cache: .Lru { cap: 64 }`, `sql.migrate(...)` once at boot, `try_send` `503` backpressure, `/readyz` DB check), passes `--asan`/`--tsan` with orderly actor teardown after `svc.serve()`, and `vein guide db` renders multi-line sections covering both SQLite and `sql.pg.Pool` (`pkg/pool`, `tls.Disabled`, Tier 2 `crypto.Unaudited`, PgBouncer `StmtCache.Off`, pre-deploy migration jobs) while `vein doctor --strict` confirms zero SQL/`pool` deps inside `pkg/vein/*` or `cmd/vein-cli`.

## Technical Plan (Architecture)

Vein `v0.5.0` preserves the four-layer boundary ([`ADR-024`](../DECISIONS.md#adr-024-v020-four-layer-boundary-value-adding-wrapper-rule--opt-in-otlp): Layer 0 external edge proxy, Layer 1 Blood `std`/`pkg/*`, Layer 2 Vein framework, Layer 3 user app), `vein.core` purity (`caps: []`, `deps: []`), `vein.trace`'s 3-capability ceiling (`[.Clock, .Random, .Env]`), `vein-cli`'s `.Process`-free 4-capability ceiling (`[.Fs, .Env, .Stdio, .Clock]`), and zero SQL or `pkg/pool` dependencies inside `pkg/vein/*` or `cmd/vein-cli` ([`ADR-002`](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary)).

### Capability Ceilings & DAG Delta

| Package / Manifest | `caps` / `test_caps` / `toolchain` Delta | `deps` / `grants` / DAG Delta |
| --- | --- | --- |
| `vein.core` | Unchanged (`[]` / `[]`) | Unchanged (`[]`); adds `Context.correlation_id()` and replaces `Error.Internal { trace_id: str }` with `Error.Internal { detail: str = "" }` |
| `vein.config` | Unchanged (`[.Env, .Fs]`) | Unchanged |
| `vein.log` | Unchanged (`[.Stdio, .Fs, .Env, .Clock, .Scheduler]`) | Migrates public record/field types to `std.log.Record` / `std.log.OwnedField` / `std.log.Value` / `std.log.own_fields` (`pkg/log` retained for `log.Filter`, `log.level_at_least`, `log.Ring`) |
| `vein.trace` | Unchanged (`[.Clock, .Random, .Env]`) | Unchanged |
| `vein.http` | Unchanged (8 caps) | Zero new deps (`sql`/`pool` stay forbidden); passes borrowed `lifecycle: Option<LifecycleHandle> = .None` to `execute_request_compiled` / `AdapterExchangeCompiled` (leaving `ServerLifecycle`, `AdapterWorkerCompiled`, and downstream `needs` untouched); adds `ReadinessCheck` to `ServiceRuntime.serve`/`serve_with_otlp` `needs`, `ReadinessOptions`, Stage-1 `LifecycleHandle.draining`, framework-owned `/healthz`/`/readyz`, `exit_on_startup`/`ServiceInit.Exported`/`ServiceRuntime.sip_key`/`QueryCache.new fails { vein.core.Error }`, `with_conditional_etag`, RFC 9110 `matches_if_none_match` + structural `merge_vary_header` + `HEAD` `bytes_out` fixes, W3C `problem.blood` fix, and `ws.blood` `Duplex.from_detached` `Result` handling |
| `vein.auth` | Unchanged | Migrates `jwt.Validation` to `AudiencePolicy.RequireNonEmpty`; replaces `FailingCrypto` test layer with first-party `crypto.Disabled` |
| `vein.test` | Unchanged (8 caps) | Migrates `Harness.logs`/`drain_logs` and assertions to `std.log.Record`; adds `HarnessConfig.readiness_max_stale_ms` + `Harness.poll_readiness()` over private `Harness.lifecycle` borrowed by `App`/`TestExchange` (keeping `with_app` and all 11 `App.*` `needs` unchanged) |
| `cmd/vein-cli` | Unchanged (`[.Fs, .Env, .Stdio, .Clock]`) | Unchanged (`[vein.core]`); `doctor.blood` adds `crypto.Disabled` to Tier 1, moves Tier 2 `pre_audit_blood_crypto` to stateless per-file `crypto.Unaudited` source checks (`!is_core_src && !is_vein_auth_src`, deduplicated per file), and removes `allow_custom_crypto_layer`; `scaffold.blood` pins `0.0.30`, removes `dispatch_probe`, and adopts `exit_on_startup`; `guide.blood` reformats `db` and updates `0.0.30` traps |
| `examples/tasks-api` | Unchanged | Keeps `sql`/`sql.sqlite` (zero `pkg/pool` dep); replaces per-request `sql.sqlite.Open` + `Mutex<bool>` with one long-lived `sql.sqlite.Open` WAL DB actor + `ReadinessCheck` + `with_conditional_etag` + `exit_on_startup` + `svc.sip_key()` |
| `examples/{notes-api,auth-api,realtime-chat}`, `site/`, `benchmarks/vein` | Unchanged | Drops `dispatch_probe` boilerplate; migrates `ServiceRuntime.init` to `exit_on_startup` and adopts `svc.sip_key()`; updates `site/` docs and tests |
| `workspace.blood`, `.github/actions/setup-blood/action.yml`, `scripts/check.sh` | `toolchain: "0.0.30"` | Verified 3-platform SHA-256s; Clang 18+ / Apple Clang 17+ verification on non-Windows AArch64; zero `awslc`/`allow_ffi` in `package.lock` |

---

### 1. Blood `0.0.28 -> 0.0.30` Upgrade & `ADR-026` Tier 1 `crypto.Disabled` Refinement (Slice 1)

Blood `0.0.29` and `0.0.30` require five targeted updates with zero backward-compatibility shims (`ADR-001`):

1.  **Log record migration (`pkg/vein/log/`, `pkg/vein/test/`):** Replace all references to `log.OwnedRecord`, `log.OwnedField`, `log.OwnedValue`, `log.Record.Kind`, and `log.own_fields` with `std.log.Record`, `std.log.OwnedField`, `std.log.Value`, `std.log.Record.Kind`, and `std.log.own_fields`. Verify `vein.log.Redactor` (`std.log.Field`), `write_record_json` (`std.log.Value`), and `format_pretty_record` (`std.log.Value`) redact and sanitize all 5 variants.
2.  **WebSocket linear cleanup (`pkg/vein/http/ws.blood`):** `http.Duplex.from_detached(move detached)` now returns `Result<http.Duplex, http.DetachedConn>`. On `.Err(rejected)`, close `rejected` via `rejected.close()`, emit a sanitized error log (without calling `on_ws_close` since `on_ws_open` has not run), and release the WS permit unconditionally via `defer`.
3.  **JWT audience validation (`pkg/vein/auth/jwt.blood`):** Replace removed `val.require_aud = true; val.audience = .None` with `val.audience = .RequireNonEmpty` (never default `.Absent`, which rejects any present `aud` claim). Keep Vein's existing post-verify allowlist loop checking `config.accepted_audiences` (any-of match, opaque `"invalid token"` error on mismatch).
4.  **`ADR-026` Tier 1 `crypto.Disabled` & stateless Tier 2 (`cmd/vein-cli/doctor.blood`, `pkg/vein/auth/auth_tests.blood`):**
    *   Move first-party `crypto.Disabled` into `ADR-026` Tier 1 Clean Allowlist parallel to `tls.Disabled`.
    *   Keep `doctor.blood` stateless by moving Tier 2 advisory `pre_audit_blood_crypto` from manifest dep scanning to the per-file source scanner on non-core `crypto.Unaudited` references (`!is_core_src && !is_vein_auth_src`, emitting at most once per file). Non-core packages using only `crypto.Disabled` exit `0` with zero warnings, while `crypto.Unaudited` stays Tier 2 advisory in non-core packages and Tier 3 hard-banned in core `pkg/vein/*` (except `pkg/vein/auth`) and `cmd/vein-cli`.
    *   Delete `priv layer FailingCrypto: crypto.Crypto` from `pkg/vein/auth/auth_tests.blood` (replacing it with `provide { crypto.Disabled }`) and delete the `allow_custom_crypto_layer` test-file exemption in `cmd/vein-cli/doctor.blood` so custom `crypto.Crypto` layers fail with exit `2` everywhere.
5.  **CI AArch64 toolchain floor (`.github/actions/setup-blood/action.yml`):** Add a pre-check step on non-Windows AArch64 (`Linux-ARM64`, `macOS-ARM64`) verifying Clang `>= 18` / Apple Clang `>= 17` (installing `clang-18`/`lld-18` or `clang-19`/`lld-19` and exporting `BLOOD_CC` on `ubuntu-24.04-arm` when default `clang < 18`). Update `workspace.blood`, `scaffold.blood`, `scripts/check.sh`, `cli_tests.blood`, and `site/{home_view,layout,pages,site_tests}.blood` in lockstep. Record `STOP-GAP(blood)` results (`headers.blood` retained; `otlp.blood` verified in Probe 3) in `docs/upstream-blood.md`.

---

### 2. Framework-Owned Probes & `ServiceRuntime`-Owned `ReadinessCheck` Lease (`#79`, Slice 2)

```text
  [HTTP Client / Kubelet]
       │
       │ GET /healthz or GET /readyz (lane: .Inline, intercepted before AuthLayer & Dispatcher)
       ▼
  execute_request_compiled (borrowed lifecycle: Option<LifecycleHandle> = .None)
       ├── PROBE_HEALTH_ID (r.is_probe) ──► 200 {"status":"ok"} + Cache-Control: no-store
       └── PROBE_READY_ID  (r.is_probe) ──► match lifecycle
                                              ├── .None                ──► 503 {"status":"not_ready"}
                                              └── .Some(lc) -> pure read-only snapshot at start_ns:
                                                    ├── !is_ready()    ──► 503 {"status":"draining"}   (error_code: readiness_draining)
                                                    ├── !dep_required  ──► 200 {"status":"ready"}
                                                    ├── dep_ok && in lease ──► 200 {"status":"ready"}
                                                    ├── dep_ok && stale    ──► 503 {"status":"not_ready"} (error_code: readiness_stale)
                                                    └── else               ──► 503 {"status":"not_ready"} (error_code: readiness_failed)
                                                  (all responses carry Cache-Control: no-store)

  [Inside ServiceRuntime.serve* scope — spawned only when ServiceOptions.readiness is .Some]
  fork { run_readiness_loop(lc_ready, opts) }
       │  needs { ReadinessCheck, std.Log, std.sys.Clock, std.tasks.Tasks }
       ├── starts after AsyncDrain is live; polls immediately before first wait_timeout
       ├── waits on lc_ready.draining_source().token() (cancelled immediately at Stage 1
       │   SIGTERM and on early bind failures via LifecycleHandle.mark_shutting_down())
       ├── explicitly cancelled + joined via Task.join_ok before Stage 5b closes AsyncDrain
       └── calls ReadinessCheck.check() (no mutex held during I/O); updates LifecycleHandle lease;
           emits throttled (30s) vein.readiness Warn (readiness.check_failed) & recovery Info
```

#### 2.1 `ReadinessCheck`, `LifecycleHandle` Lease & `ServiceRuntime` Wiring (`readiness.blood`, `lifecycle.blood`, `runtime.blood`)

*   **`LifecycleHandle` ownership & Stage-1 cancellation (`lifecycle.blood`):**
    *   Add a Stage-1 `draining: std.tasks.CancelSource` (cloned in `share()`, closed in `release()`, accessed via `draining_source(lc)`) cancelled inside `LifecycleHandle.mark_shutting_down()` alongside existing Stage-4 `cancel` (`cancel_workers()`).
    *   Add `pub fn LifecycleHandle.new(ready: bool = false) -> LifecycleHandle` and `pub fn LifecycleHandle.release_opt(move opt: Option<LifecycleHandle>)` so `ServerRuntime` and `vein.test.Harness` can initialize and release handles cleanly without `--asan` leaks.
    *   Extend `@derive(Copy) LifecycleState` with monotonic lease fields (`dep_required`, `dep_ok`, `has_ok`, `last_ok_ns`, `max_stale_ns`). Keep lease evaluation strictly **read-only** (no mutex write on the inline `/readyz` hot path) and keep internal `ReadinessStatus` / `readiness_status` / `record_readiness` `priv` inside `vein.http`:
        1.  If `!lc.is_ready()` -> `.Draining` unconditionally.
        2.  If `!dep_required` -> `.Ready`.
        3.  If `dep_ok && has_ok && now_ns >= last_ok_ns && now_ns - last_ok_ns <= max_stale_ns` -> `.Ready`; else `.NotReadyStale` when `dep_ok && has_ok` expired (or clock stepped backward), else `.NotReadyFailed`.
    *   Expose `LifecycleHandle.require_readiness(lc, max_stale_ms: u64) fails { vein.core.Error }` (rejecting `0`) for `ServiceRuntime` and `vein.test.Harness`. Leave `ServerLifecycle` unchanged.
*   **`ReadinessCheck`, `ReadinessOptions` & `ServiceRuntime` wiring (`readiness.blood`, `runtime.blood`):**
    ```blood
    pub shareable service ReadinessCheck {
        fn check_name() -> str
        fn check() -> Result<(), str>
    }

    pub struct ReadinessOptions {
        pub interval_ms: u64 = 2_000u64
        pub max_stale_ms: u64 = 6_000u64
    }

    /// Executes one synchronous readiness check and updates `lc` using `std.sys.Clock.now()`.
    /// Used by `vein.test.Harness.poll_readiness` and deterministic `Clock.Test` unit tests.
    pub fn poll_readiness_once(lc: LifecycleHandle) -> bool
        needs { ReadinessCheck, std.Log, std.sys.Clock }
    ```
    *   `ServiceOptions` adds `pub readiness: Option<ReadinessOptions> = .None`. `ServiceRuntime.init` validates `interval_ms > 0 && max_stale_ms > interval_ms` once up front (returning `.Exit(1u8)` with `Stdio.eprintln` in Slice 2, migrated to `fail vein.core.invalid_input(...)` in Slice 3a) and enables `lc.require_readiness(opts.max_stale_ms)`.
    *   `ServiceRuntime.Runtime(rt)` provides a default always-ready `ReadinessCheck` carrying internal sentinel name `"__vein_default"`, so minimal apps (`readiness: .None`) add zero boilerplate. Dependency-backed apps mount their custom `ReadinessCheck` layer *after* `ServiceRuntime.Runtime(rt)` in `provide { ... }`.
    *   `ServiceRuntime.serve()` and `serve_with_otlp()` add `ReadinessCheck` to `needs` (satisfied automatically by `ServiceRuntime.Runtime(rt)`):
        *   **Fail-fast miswiring guard:** If `rt.readiness.is_some()` and `ReadinessCheck.check_name() == "__vein_default"`, print an actionable error to `stderr` ("mount a custom ReadinessCheck layer after ServiceRuntime.Runtime(rt)") and return exit `1u8`.
        *   **Lifecycle & join ordering:** When `rt.readiness` is `.Some(opts)`, spawn `run_readiness_loop` inside `serve_plain_core`/`serve_otlp_core`'s `scope` after `AsyncDrain` starts. `run_readiness_loop` waits on `lc_ready.draining_source().token()`, which wakes immediately at Stage 1 `SIGTERM` (via `run_pre_stop_watcher` -> `lc.mark_shutting_down()`) and on early bind failures (`serve_tcp_core`/`serve_unix_core` `defer`). Immediately after `run_service_transport` returns (matching `otlp_stop`, never via a scope-exit `defer` that would deadlock `join_ok`), explicitly call `rt.lifecycle.mark_shutting_down()`, join `Task.join_ok(move ready_task)` before Stage 5b closes `AsyncDrain`, and release `lc_ready` after `scope`.
        *   **Log schema (`target: "vein.readiness"`):** On failure, emit throttled (30s) `std.Log.warn("readiness.check_failed", [.Str("check", ...), .Uint("duration_ms", ...), .Str("detail", ...)])`; on fail -> ok recovery, emit `std.Log.info("readiness.recovered", [.Str("check", ...), .Uint("duration_ms", ...)])`.

#### 2.2 Diagnostic Scrubber, Framework-Owned Probes & `vein.test` Integration (`runtime.blood`, `adapter.blood`, `routes.blood`, `server.blood`, `vein.test`)

*   **Shared diagnostic scrubber (`pkg/vein/http/runtime.blood`):** Generalize existing `bound_otlp_error_detail` into a single package-internal `sanitize_diagnostic_detail(raw: str) -> str` reused by `readiness.blood`, `otlp.blood`, and Slice 3a `exit_on_startup`. Extends `sanitize_url_credentials` to strip URL `?query` and `#fragment` alongside `://userinfo@`, applies `vein.core.sanitize_str` (CRI control bytes), redacts `Bearer`/`Basic` tokens, and truncates on a UTF-8 character boundary (`<= 512` bytes) — without fragile free-text `=`-delimited tokenization.
*   **Framework-owned probe interception (`adapter.blood`, `routes.blood`, `server.blood`):**
    *   `CompiledRoutes.compile` enforces that any `RouteSpec` using `PROBE_HEALTH_ID` (`90_001`) or `PROBE_READY_ID` (`90_002`) satisfies `r.is_probe && r.method == .Get && r.lane == .Inline && r.body_plan == .Discard` (rejecting manual route-ID collisions).
    *   Pass borrowed `lifecycle: Option<LifecycleHandle> = .None` to `execute_request_compiled` and `AdapterExchangeCompiled` (stored as `lc_ex_opt` on `ServerRuntime` and released via `LifecycleHandle.release_opt` in `release_server_runtime`). Do **not** thread `lifecycle` through `AdapterWorkerCompiled` (pass `.None`; probes never execute on the worker lane).
    *   Guarded on `r.is_probe`, intercept `PROBE_HEALTH_ID` (`200 {"status":"ok"}`) and `PROBE_READY_ID` (`200 {"status":"ready"}`, `503 {"status":"draining"}`, or `503 {"status":"not_ready"}`; fail-closed `503 {"status":"not_ready"}` when `lifecycle == .None`) **before `AuthLayer` and `Dispatcher`** (alongside framework-owned `OPTIONS`), attaching `Cache-Control: no-store`, root span attribute `vein.readiness.status`, `SpanStatus.Error` on `503`, and `vein.access` `error_code` (`"readiness_draining"`, `"readiness_failed"`, or `"readiness_stale"`).
    *   Delete `vein.http.dispatch_probe` and custom `health_id`/`ready_id` parameters on `probe_routes() -> Vec<RouteSpec>` (`ADR-001`/`ADR-019`). Remove `dispatch_probe` calls from `scaffold.blood`, `site/app.blood`, and all 4 examples. Ensure `serve_tcp_core`/`serve_unix_core` call `lc.mark_shutting_down(); lc.cancel_workers()` via `defer` on all exit paths.
*   **`vein.test.Harness` integration (`pkg/vein/test/harness.blood`, `client.blood`):**
    *   Keep `lifecycle: vein.http.LifecycleHandle` private inside `Harness` (initialized with `LifecycleHandle.new(config.ready)`; when `!config.ready`, call `mark_shutting_down()` and `cancel_workers()` so existing `ready: false` tests keep `is_shutting_down() == true` and cancelled `shutdown_source()`; released in `Harness.close()`).
    *   Add `HarnessConfig.readiness_max_stale_ms: Option<u64> = .None` (enabling `require_readiness` on `h.lifecycle` during `Harness.new`) and `pub fn Harness.poll_readiness(h: Harness) -> bool needs { ReadinessCheck, std.Log, std.sys.Clock }` delegating to `vein.http.poll_readiness_once`.
    *   In `with_app`, share one `lc_app = .Some(h.lifecycle.share())`, release it via `defer vein.http.LifecycleHandle.release_opt(move lc_app)`, and store a borrowed reference on `App` passed to `TestExchange` across `with_app` and all 11 `App.*` methods (zero per-request `.share()` leaks under `--asan`, keeping `with_app` and all 11 `App.*` `needs` unchanged).

---

### 3. Startup Exit Helper, W3C `ProblemBody.trace_id` & Conditional `GET`/`HEAD` `ETag`/`304` (`#81`, Slice 3a)

#### 3.1 `Stdio`-Only `Result`-Based Startup Exit Helper (`pkg/vein/http/runtime.blood`, `server.blood`, `query_cache.blood`)

```text
  main() -> u8
    └─ provide { std.sys.Host, std.tasks.PoolTasks } {
           vein.http.exit_on_startup("tasks-api", try run())
       }
          │
          ├─ .Ok(code) ──► returns code (0 from serve() or ServiceInit.Exported)
          └─ .Err(err) ──► priv report_startup_error -> sanitize_diagnostic_detail
                           prints "$clean_service: startup error [$code]: $clean_detail\n" to stderr
                           maps config/input/auth variants -> 2u8, runtime/internal/IO -> 1u8
```

*   **One canonical public helper (`ADR-019`):** Export only `pub fn exit_on_startup(service_name: str, res: Result<u8, vein.core.Error>) -> u8 needs { std.sys.Stdio }`. Keep `report_startup_error` package-internal (rename `server.blood`'s existing internal helper to `log_and_report_bind_error`).
*   **Exact exit-code mapping & stderr format:**
    *   Exit `2u8` (config/input/auth misconfiguration): `.InvalidInput`, `.Unprocessable`, `.UnsupportedMediaType`, `.NotAcceptable`, `.Conflict`, `.Unauthenticated`, `.Forbidden`.
    *   Exit `1u8` (runtime/IO/internal): `.Internal`, `.Unavailable`, `.Timeout`, `.NotFound`, `.PreconditionFailed`, `.RateLimited`.
    *   Stderr line format: `"${clean_service}: startup error [${err.code()}]: ${clean_detail}\n"` (for `.Internal { detail }`, uses `detail` when non-empty else `"internal error"`).
*   **`ServiceRuntime.init`, `ServiceInit`, `ServiceRuntime.sip_key` & `QueryCache.new`:**
    *   Simplify `ServiceInit` to `Run(ServiceRuntime)` | `Exported`.
    *   Change `ServiceRuntime.init` to return `ServiceInit fails { vein.core.Error }` and delete all direct `Stdio.eprintln` calls inside `init` (preventing double-printing): config, readiness-option, and OTLP validation errors (including `https://` OTLP endpoints) fail `.InvalidInput` (exit `2`), while CSPRNG / stdout write failures fail `.Internal` (exit `1`).
    *   Fix `QueryCache.new` (`pkg/vein/http/query_cache.blood`) to `fails { vein.core.Error }` directly (mapping `.InvalidConfig` to `vein.core.invalid_input("invalid_query_cache", ...)`) and expose `pub fn ServiceRuntime.sip_key(rt: ServiceRuntime) -> std.crypto.SipKey` returning the CSPRNG key generated during `ServiceRuntime.init`. This keeps one canonical `QueryCache.new(svc.sip_key(), svc.query_cache_config())?` constructor (`ADR-019`), keeps `ServiceRuntime.query_cache_config()` live, and removes duplicate `SipKey.random()` setup across `examples/{notes-api,tasks-api,auth-api,realtime-chat}/main.blood` and `benchmarks/vein/main.blood`.

#### 3.2 `vein.core` Correlation & `problem.blood` W3C `trace_id` Isolation

*   **`pkg/vein/core/context.blood` (`caps: []`, `deps: []`):** Add `pub fn Context.correlation_id(ctx: Context) -> str`, returning `ctx.trace_id_hex() ?? ctx.request_id.clone()`. Document that this returns the W3C trace ID when traced or `request_id` otherwise (not an `X-Correlation-Id` header) for server-side structured logs.
*   **`pkg/vein/core/error.blood` (`ADR-001`):** Replace `Error.Internal { trace_id: str }` with `Error.Internal { detail: str = "" }` (`pub fn internal(detail: str = "") -> Error`).
*   **`pkg/vein/http/problem.blood`:** Populate `ProblemBody.trace_id` unconditionally from `ctx.trace_id_hex() ?? ""` under all `ProblemPolicy` modes (never echoing `Error.Internal.detail` into JSON `"trace_id"`). Under `ProblemPolicy.Redact`, emit `"an unexpected error occurred"` as `detail`; under `ProblemPolicy.IncludeDetails`, emit `detail` if non-empty else `"internal error"`. This closes the existing `examples/auth-api` `"user_insert"` wire leak and gives `exit_on_startup` internal boot diagnostics.

#### 3.3 RFC 9110 `matches_if_none_match` Fixes, Structural `merge_vary_header` & `with_conditional_etag` (`pkg/vein/http/conditional.blood`)

1.  **Fix `matches_if_none_match(req: http.Request, etag: Option<str>) -> bool` (`pkg/vein/http/query.blood`):**
    *   Validate the target `etag` first: strip optional case-sensitive uppercase `W/` prefix with **zero intervening whitespace** before `"` (RFC 9110 §8.8.3) and require a well-formed quoted string (`"..."` with `len >= 2` and no embedded `"`, `< 0x20` CTLs, or `0x7F` DEL). Fail closed (`false`) on invalid target tags even against `If-None-Match: *`.
    *   Collect **all** `If-None-Match` header lines via `collect_header_values(req, "if-none-match")` (RFC 9110 §5.3); fail closed (`false`) on invalid UTF-8 (`obs-text`).
    *   Parse each header line independently (so an unclosed quote on line 1 cannot swallow line 2), accepting RFC 9110 wildcard `*` or valid quoted entity-tags (uppercase `W/` immediately followed by `"`, rejecting lowercase `w/` and `W/ "..."`).
2.  **Add `pub fn with_conditional_etag(req: http.Request, move res: http.Response, etag: Option<str> = .None) -> http.Response` (`pkg/vein/http/conditional.blood`):**
    *   Pass `res` through untouched unless `(req.method() == .Get || req.method() == .Head) && res.status == 200u16`.
    *   Scan **every** line of `res.headers` using a shared package-internal response-header line scanner: pass `res` through untouched if any `Cache-Control` line matches `vein.http.has_cache_directive(..., "no-store")`, if any `Set-Cookie` header is present, or if any `Vary` header contains the comma-separated trimmed token `"*"`. Do **not** implicitly synthesize `Cache-Control`.
    *   Resolve entity-tag:
        *   If `etag` is `.Some(t)`: validate `t`; if invalid, return `res` untouched; if valid, use `t` (replacing any pre-existing `ETag` header on `res` on a miss).
        *   Otherwise (`etag == .None`), if `res.headers` already carries any `ETag` header line(s): if exactly one valid `ETag` exists, use it; if duplicate or malformed, return `res` untouched (do not overwrite a handler's broken `ETag` with a computed hash).
        *   Otherwise, compute `compute_weak_etag(res.status, res.content_type, body_bytes)` for `Body.Text`, `Body.Bytes`, and `Body.Empty` — and return `res` untouched for `Body.SizedEmpty(_)` (never hash 0 bytes for `HEAD`).
    *   If `matches_if_none_match(req, .Some(tag))` is `true`, return `http.Response.empty(304u16)` copying all multi-line RFC 9110 §15.4.5 headers from `res.headers` (`Cache-Control`, `Vary`, `Expires`, `Date`, `Content-Location`, `Deprecation`, `Sunset`) via `with_added_header` plus `ETag: <tag>` (zero `Content-Type`, zero body).
    *   On miss, set `ETag: <tag>` and return `res`.
3.  **Structural multi-line `Vary` & `HEAD` access-log fixes (`pkg/vein/http/adapter.blood`):**
    *   Fix `pub fn merge_vary_header` itself using the shared response-header line scanner so **all** callers (`finalize_response`, `build_query_response`, and `QueryCache.get_or_compute`) collect and merge tokens across every `Vary` line instead of reading only the first `res.header("vary")`.
    *   Log `bytes_out = 0u64` in `vein.access` when `req.method() == .Head` in **both** `execute_request_compiled` and `finish_early_response`.

---

### 4. Long-Lived WAL `sql.sqlite.Open` DB Actor & Production Postgres Guidance (`#81`, Slice 3b)

Unless Probe 5 confirms Blood `0.0.30` allows direct sharing of `sql.sqlite.Open` across worker threads (or triggers the Linux `sigprocmask` Wait-for-Upstream contingency), `examples/tasks-api/store.blood` replaces per-request `sql.sqlite.Open` + `Mutex<bool>` with **one** long-lived Layer 3 DB actor:

```text
  [HTTP WorkerPool threads]           [ServiceRuntime Readiness Loop]
        │ TaskStore.{list,get,...}          │ TaskReadiness.check() -> ping()
        ▼                                   ▼
   std.sync.Channel<DbCommand> (bounded capacity: 64, non-blocking try_send -> 503 on .Full/.Closed)
        │
        ▼
  [Single Dedicated DB Actor Task — 1 long-lived provide scope]
   provide { sql.sqlite.Open(db_path, OpenOptions {
       readers: 0u64 /* or 1u64 per Probe 5 */, busy_ms: 1_500u64, stmt_cache: .Lru { cap: 64u64 }
   }) } {
       PRAGMA journal_mode = WAL;
       PRAGMA foreign_keys = ON;
       PRAGMA synchronous = NORMAL;
       sql.migrate(migrations);   // Layer 1 schema_migrations (once at boot)
       signal startup_ack -> Result<(), vein.core.Error>
       loop recv DbCommand -> reply on oneshot Channel<Result<..., vein.core.Error>>
       defer close_drain pending oneshot reply channels
   }
```

*   **Actor Handle & Boot/Teardown Ordering (`examples/tasks-api/{store,main}.blood`):**
    1.  Extract `priv fn run(args: Option<Vec<str>> = .None) -> u8 ... fails { vein.core.Error }` in `main.blood` (forwarding `args` into `ServiceOptions.args` so `tasks_tests.blood` can test `--export-openapi` hermetically under `Env.Test` + `Stdio.Capture`). Run `ServiceRuntime.init` **first** (with `readiness: .Some(ReadinessOptions { interval_ms: 2_000u64, max_stale_ms: 6_000u64 })`) so `--export-registry` / `--export-openapi` return `ServiceInit.Exported` and exit `0` without evaluating `VEIN_PROXY_SECRET` or opening SQLite.
    2.  Create the `TaskDb` client handle (`cmd_ch: Channel<DbCommand>` cap 64 + `startup_ch: Channel<Result<(), vein.core.Error>>` cap 1), enter `scope`, spawn `fork { run_task_db_actor(db_path, cmd_ch, startup_ch) }`, and await `startup_ch.recv()?` (on failure, close/drain `cmd_ch`, join the actor, and propagate `vein.core.Error` via `?` into `exit_on_startup`).
    3.  Provide `{ ServiceRuntime.Runtime(svc), TaskReadiness(db), http.SseHub.None, TaskStore.Actor(db), ... }` and call `svc.serve()`. `ServiceRuntime.serve()` owns the readiness loop lifecycle internally and joins it before returning.
    4.  After `svc.serve()` completes its 5-stage drain, call `db.close()` (closing `cmd_ch` and draining any pending oneshot reply channels via `Channel.close_drain` + `Sink.release()`) so the DB actor exits cleanly with zero `--asan` leaks before `scope` finishes.
*   **Overload & Error Hygiene (`examples/tasks-api/{store,app}.blood`):**
    *   `TaskStore` drops the trailing `trace_id` parameter across all 6 methods (`list`, `get`, `create`, `update`, `delete`, `search`), uses non-blocking `try_send` on `cmd_ch` (releasing the unsent oneshot reply channel on error), maps `.Full` to `vein.core.unavailable("database busy")` and `.Closed` (or closed reply channel) to `vein.core.unavailable("database unavailable")` (`TaskReadiness.check()` maps `.Full` -> `.Err("database busy")` and `.Closed` -> `.Err("database unavailable")`).
    *   Unexpected `sql.Error` variants map to `vein.core.internal("sql_<op>_<sanitized_class>")` (redacted on the wire under `ProblemPolicy.Redact`, preserving root-cause class for server logs), and `TasksDispatcher` (`app.blood`, adding `std.Log` to `needs`) logs structured `std.Log.error("tasks.store_error", [.Str("op", ...), .Str("detail", ...), .Str("correlation_id", ctx.correlation_id())])` at the handler boundary.
*   **Conditional GET showcase (`examples/tasks-api/app.blood`):** Wrap `GET /tasks` and `GET /tasks/{id}` responses with `.with_header("Cache-Control", "private, no-cache")` and `vein.http.with_conditional_etag(req, res)`.
*   **Postgres & SQLite Guide (`cmd/vein-cli/guide.blood`, `site/content/data-sql.md`):** Reformat `vein guide db` into multi-line sections (valid JSON under `--json`) documenting: (1) SQLite long-lived `sql.sqlite.Open` WAL actor (`busy_ms: 1_500`, `stmt_cache`, `sql.migrate`, `/readyz` `ReadinessCheck`), (2) Postgres `sql.pg.Pool` (`pkg/pool`, `tls.Disabled` behind local Cloud SQL Auth Proxy / PgBouncer / WireGuard, Tier 2 `crypto.Unaudited`, `StmtCache.Off` under PgBouncer transaction pooling, `pool.release_if_healthy` / idle eviction, pre-deploy migration Job or `pg_advisory_lock` for multi-replica DDL safety), and (3) scale-to-zero serverless DB heartbeat tuning for `ReadinessOptions.interval_ms`.

## Alternatives Considered

### Alternative A: Synchronous `.Worker`-Lane `/readyz` With Per-Request Single-Flight/TTL Cache (`#79`)

*   **Pros:** Runs `ReadinessCheck` only when `/readyz` is requested (zero idle background queries against scale-to-zero serverless databases); mirrors standard HTTP worker dispatch.
*   **Cons:** Queues `/readyz` behind `http.WorkerPool` / `OffloadGate` saturation (causing Kubernetes to mark healthy-but-busy pods unready and triggering cascading cluster overload); delays `503 {"status":"draining"}` during `SIGTERM` `pre_stop_ms` when workers are busy; cannot preempt a blocked synchronous DB syscall because Blood's `std.tasks.Task.join_ok` / `scope` has no timeout abort (4 hung probes wedge the default 4-worker pool); TTL caching races with `Clock.Test` and drain state; and manual `dispatch_probe` in `dispatch_worker` silently 404s every existing `Dispatcher` while routing probes through user worker middleware (`RequestGuard`).
*   **Reason for Rejection:** Rejected by author: synchronous `.Worker` execution trades reactor blocking for worker-pool cascading eviction, pre-stop blindness, and unenforceable timeouts; framework-owned inline probes backed by an opt-in `ServiceRuntime`-owned background readiness lease eliminate all three failure modes and keep minimal apps at zero boilerplate.

### Alternative B: Raw `bsqlite.Database` + `pkg/pool` WAL Split Pools in `examples/tasks-api` (`#81`)

*   **Pros:** Demonstrates `pkg/pool` directly inside an executable workspace example (`read_pool` of `N` read-only handles + `write_pool` of `1` RW handle) without needing a DB actor task.
*   **Cons:** Per Blood `0.0.30`'s `sql.sqlite` signature (to be logged in Slice 0 Probe 5), `sql.sqlite` does not export a `Conn` type (`OpenOptions.readers` manages pooling internally), so pooling SQLite via `pkg/pool` forces `examples/tasks-api` off Layer 1 `pkg/sql` (`sql"..."`, `@derive(sql.Row)`, `sql.migrate(...)`) onto raw `bsqlite` SQL strings and hand-rolled migrations, contradicting Vein's idiomatic `pkg/sql` guidance and `ADR-024`. Likewise, building a `1 writer + K readers + 1 probe` multi-actor pool over `sql.sqlite.Open` in Layer 3 turns a 6-endpoint reference example into a custom Layer 3 connection pool.
*   **Reason for Rejection:** Rejected by author: regressing `examples/tasks-api` off typed `pkg/sql` and `sql.migrate` (or hand-rolling a `K+1`-actor SQLite pool) bypasses Layer 1 `pkg/sql`; Section 4's single long-lived WAL DB actor keeps `tasks-api` on `pkg/sql` + `sql.migrate` (persistent `stmt_cache`) and documents `sql.pg.Pool` (`pkg/pool`) for multi-reader production PostgreSQL in `vein guide db` and `site/content/data-sql.md`.

### Alternative C: Adding `Context.internal_error()` Calling `vein.core.internal(ctx.correlation_id())` (`#81`)

*   **Pros:** Collapses `ctx.trace` extraction and `vein.core.internal(...)` construction to a single method call in handlers that already hold `ctx`.
*   **Cons:** `pkg/vein/http/problem.blood` copied non-empty `Error.Internal.trace_id` into JSON `"trace_id"`; when `ctx.trace` is `.None`, `ctx.correlation_id()` falls back to `ctx.request_id`, polluting the W3C 32-hex `"trace_id"` field with a request ID already emitted in `"request_id"`. Furthermore, because `vein.core` is `caps: []`, `Context.internal_error()` cannot log the cause, encouraging unlogged `500` responses while still forcing `ctx` plumbing into domain stores.
*   **Reason for Rejection:** Rejected by author: replacing `Error.Internal.trace_id` with `detail: str = ""` (`ADR-001`) and populating `ProblemBody.trace_id` unconditionally from `ctx.trace_id_hex() ?? ""` solves the root cause directly, closes the existing `examples/auth-api` `"user_insert"` wire leak, gives `exit_on_startup` internal failure details, and keeps `Context.correlation_id()` scoped to server-side log correlation.

### Alternative D: Standalone `std.Log`-Dependent `report_startup_error` Without `exit_on_startup` (`#81`)

*   **Pros:** Avoids changing `ServiceRuntime.init` to `fails { vein.core.Error }` and avoids splitting `main.blood` into `main()` + `run()`.
*   **Cons:** `ServiceRuntime.init` does not start `AsyncDrain` until `svc.serve()` and `std.Log` is not in scope during `main()` setup, so any `std.Log`-backed startup reporter silently drops logs or cannot be called before `ServiceRuntime.Runtime`. Without `exit_on_startup`, writing a verbose reporting call remains longer than writing a silent `.Err(_) => return 1u8`.
*   **Reason for Rejection:** Rejected by author: `Stdio`-only `exit_on_startup(name, try run())` (with package-internal `report_startup_error`) paired with `ServiceRuntime.init` failing `vein.core.Error` makes fail-loud boot propagation a one-line `?` without depending on an unstarted `AsyncDrain` or exporting duplicate startup APIs (`ADR-019`).

### Alternative E: Adding a SQL Preset to `vein new` (`#81`)

*   **Pros:** Gives developers a one-command starter template wired with `sql.sqlite` and migrations.
*   **Cons:** Couples `cmd/vein-cli` (`scaffold.blood`) and `scripts/check.sh`'s offline `vein new demo` smoke test to database package manifests, lockfile entries, and driver choices (`sql.sqlite` vs `sql.pg` + `tls.Disabled` + `crypto.Unaudited`), expanding CLI maintenance surface near `ADR-002`'s SQL-free boundary.
*   **Reason for Rejection:** Rejected by author: keeping `vein new` focused on transport/deployment presets (`minimal`, `production-proxy`) while delivering the runnable SQLite actor in `examples/tasks-api` and both SQLite + `sql.pg.Pool` recipes in `vein guide db` and `site/content/data-sql.md` avoids template/lockfile churn inside `vein-cli`.

### Alternative F: Bundling Blood `0.0.30` Upgrade, `#79`, and `#81` Into a Single PR

*   **Pros:** Fewer PR review cycles for a solo maintainer.
*   **Cons:** Entangles compiler/lockfile/CI AArch64 Clang 18+ changes and `ADR-026` `doctor.blood` updates with new runtime lifecycle and HTTP caching APIs, masking toolchain regressions behind feature changes and inflating `vein-reviewer` diff size.
*   **Reason for Rejection:** Rejected by author: landing Blood `0.0.30` + `ADR-026` `crypto.Disabled` + CI green on `main` as Slice 1 before opening Slice 2 (`#79`) and Slice 3a/3b (`#81`) isolates toolchain risk and keeps every PR small and reviewable.

---

## Non-Functional Requirements

*   **Security & Privacy:**
    *   `ADR-026` Tier 1 allowlist adds `crypto.Disabled` (zero warnings on `crypto.Disabled`-only non-core packages via per-file `crypto.Unaudited` Tier 2 checks) while Tier 3 tightens by removing `allow_custom_crypto_layer` (zero custom `crypto.Crypto` or `tls.Tls` layers permitted anywhere in the repo).
    *   `/readyz` HTTP responses never include check names, SQL errors, hostnames, or credentials (always opaque `{"status":"ready"}`, `{"status":"draining"}`, or `{"status":"not_ready"}` with `Cache-Control: no-store`).
    *   `exit_on_startup`, `vein.readiness`, and OTLP failure logs share `sanitize_diagnostic_detail` (`pkg/vein/http/runtime.blood`) to scrub CRI control bytes, URL userinfo/query/fragment, and `Bearer`/`Basic` tokens before emitting bounded output (`<= 512` bytes).
    *   `ProblemBody.trace_id` unconditionally emits `ctx.trace_id_hex() ?? ""` under all `ProblemPolicy` modes and never leaks `Error.Internal.detail` under `ProblemPolicy.Redact`.
    *   `with_conditional_etag` never attaches `ETag` or serves `304` on `Cache-Control: no-store`, `Set-Cookie`, or `Vary: *` responses, and `matches_if_none_match` fails closed on non-UTF-8 `If-None-Match` headers and malformed tags.
*   **Performance & Latency:**
    *   `/healthz` and `/readyz` execute O(1) inline (single short read-only copy of `@derive(Copy) LifecycleState`, zero allocations on steady-state lease check, zero `WorkerPool` slots consumed).
    *   Background readiness probing caps DB probe load at `1 check per interval_ms` regardless of `/readyz` request rate.
    *   `examples/tasks-api` eliminates per-request SQLite file open/close overhead and gains WAL persistence plus LRU prepared-statement caching (`stmt_cache: .Lru { cap: 64 }`).
*   **Observability & SRE Debuggability:**
    *   `vein.readiness` emits throttled (30s) `std.Log.warn("readiness.check_failed", ...)` on dependency errors and `std.Log.info("readiness.recovered", ...)` on fail -> ok recovery; `/readyz` spans carry `vein.readiness.status` and `SpanStatus.Error` on `503` (visible in `vein.test` and when `unsample_probes: false`); `vein.access` emits `is_probe: true` and `error_code` (`"readiness_draining"`, `"readiness_failed"`, or `"readiness_stale"`).
    *   `vein.access` logs `bytes_out = 0` on `HEAD` responses across both `execute_request_compiled` and `finish_early_response`.
*   **Rollout & Compatibility:**
    *   Pre-1.0 clean breaks per `ADR-001` (zero backward-compatibility shims): `std.log.Record`/`OwnedField` replaces `log.OwnedRecord`/`OwnedField`, framework-owned probes replace `dispatch_probe` and remove custom-ID args on `probe_routes()`, `ServiceRuntime.serve`/`serve_with_otlp` add `ReadinessCheck` to `needs` (satisfied by `ServiceRuntime.Runtime`), `ServiceRuntime.init` returns `ServiceInit fails { vein.core.Error }` (`ServiceInit.Run` | `ServiceInit.Exported`), invalid config and invalid/`https://` OTLP endpoints change exit code from `1` to `2` (superseding `ADR-026`'s `.Exit(1u8)` for `https://` OTLP), `QueryCache.new` fails `vein.core.Error` instead of `cache.Error`, and `Error.Internal { detail: str = "" }` replaces `Error.Internal { trace_id: str }`.
    *   Sequenced PR delivery ensures Blood `0.0.30` + CI passes `./scripts/check.sh` across `linux-x86_64`, `linux-arm64`, and `macos-arm64` before `#79` and `#81` PRs open.

---

## Risks & Limits

*   **Linux `SIGTERM` `sigprocmask` inheritance for pre-`Signals.open` tasks (`ADR-006`):** If `PoolTasks` OS threads spawned before `Signals.open([.Int, .Term])` (`AsyncDrain`, OTLP, `run_readiness_loop`, or `run_task_db_actor`) do not inherit blocked `SIGTERM` on Linux, Kubernetes `SIGTERM` could terminate the process immediately instead of running 5-stage drain. *Mitigation:* Probe 5 verifies Linux `sigprocmask` inheritance explicitly; if pre-`Signals.open` forks break `SIGTERM`, Slice 2 hoists `Signals.open` to the top of `ServiceRuntime.serve*` (passing `SignalWatcher` into `serve_*_core`), and Slice 3b falls back to Wait-for-Upstream (`docs/upstream-blood.md` §1.4) rather than spawning pre-`serve()` Layer 3 tasks ahead of `v0.7.0` (`#78`).
*   **Hung non-preemptible DB syscalls on `SIGTERM` or bind failure (`#79`):** While the monotonic readiness lease flips `/readyz` to `503 {"status":"not_ready"}` once `max_stale_ms` elapses even during a blocked syscall, Blood's `std.tasks.Task.join_ok` / `scope` cannot forcibly abort an OS-blocked syscall during `SIGTERM` teardown or an early bind failure if the initial check is still running. *Mitigation:* `ReadinessCheck` implementations must configure short driver/socket timeouts (`busy_ms`, `connect_timeout`, `statement_timeout` `<= 1_000`–`2_000ms`), bounded well inside Kubernetes `terminationGracePeriodSeconds`.
*   **`Clock.now()` monotonicity & NTP jumps (`#79`):** If `std.sys.Clock.now()` can step backward on a host (verified in Probe 6), naive `saturating_sub` would fail open (`age == 0`). *Mitigation:* `readiness_status` treats `now_ns < last_ok_ns` as fail-closed `NotReadyStale` until the next successful poll refreshes `last_ok_ns`.
*   **Idle background queries on scale-to-zero serverless DBs (`#79`):** Fixed-interval probing issues `1 check per interval_ms` even when no traffic arrives, which can prevent auto-suspend on serverless Postgres tiers. *Mitigation:* `ServiceOptions.readiness` defaults to `.None` (opt-in), and `vein guide db` / `site/content/data-sql.md` document tuning `interval_ms` or leaving active polling disabled on scale-to-zero tiers.
*   **Single-actor SQLite throughput & shared-queue ceiling (`#81`):** Because `service sql.Db` is non-`shareable`, `examples/tasks-api`'s single long-lived DB actor serializes queries on one task (eliminating per-request opens and enabling `stmt_cache`, but not multi-reader concurrency) and shares its 64-slot command channel with `TaskReadiness.check()` (shedding excess traffic with `503` and flipping `/readyz` unready under sustained queue saturation). *Mitigation:* Document this ceiling in `vein guide db` and `site/content/data-sql.md`, keep `busy_ms: 1_500u64`, and direct multi-reader production workloads to `sql.pg.Pool` (`pkg/pool`).
*   **Lexical secret-scrubber defense-in-depth limits (`#81`):** `sanitize_diagnostic_detail` scrubs CRI bytes, URL userinfo/queries/fragments, and `Bearer`/`Basic` tokens, but cannot recognize arbitrary unlabelled raw secret strings interpolated into error messages. *Mitigation:* Document that lexical scrubbing is defense-in-depth; apps must keep secrets in `vein.config.NonEmptySecret` / `std.Redacted` and never interpolate raw secrets into error strings.
*   **Authenticated `GET` proxy-cache safety (`#81`):** `with_conditional_etag` does not synthesize `Cache-Control: private` automatically, so adding `ETag` to an authenticated `GET` route without `Cache-Control: private, no-cache` can permit shared proxy caching. *Mitigation:* Document and demonstrate explicit `Cache-Control: private, no-cache` on authenticated `GET` routes in `examples/tasks-api` and `site/content/web.md`.

---

## Additional Resources

*   [GitHub Issue #85](https://github.com/lednhatkhanh/vein/issues/85) — Upgrade workspace, `ADR-026` `crypto.Disabled` allowlist & CI to Blood `0.0.30`
*   [GitHub Issue #79](https://github.com/lednhatkhanh/vein/issues/79) — Pluggable `/readyz` dependency health checks (`ReadinessCheck`)
*   [GitHub Issue #81](https://github.com/lednhatkhanh/vein/issues/81) — Everyday startup error reporting, `Context` helpers, GET `ETag`/`304` & pooled SQL recipe
*   [`docs/DECISIONS.md`](../DECISIONS.md) — `ADR-001`, `ADR-002`, `ADR-006`, `ADR-009`, `ADR-015`, `ADR-019`, `ADR-021`, `ADR-023`, `ADR-024`, `ADR-025`, `ADR-026`
*   [`docs/PHILOSOPHY.md`](../PHILOSOPHY.md) — 7 core principles and mandatory 10-point pre-change checklist
*   [`docs/upstream-blood.md`](../upstream-blood.md) — Upstream Blood blockers, active `STOP-GAP(blood)` workarounds, and retired shims
*   [`docs/designs/vein-v040-roadmap.md`](./vein-v040-roadmap.md) — Prior Blood `0.0.28` upgrade specification and `ADR-026` baseline

## Future Improvements

*   **Outbound HTTP Safety & BFF Client Ergonomics (`v0.6.0`, [`#80`](https://github.com/lednhatkhanh/vein/issues/80)):** `decode_client_json<T>`, explicit response-byte caps, and safe-default BFF error mapping over `http.Client` & `ClientPropagator`.
*   **Background Workers, `pkg/schedule` & Shared Runtime (`v0.7.0`, [`#78`](https://github.com/lednhatkhanh/vein/issues/78)):** Cron/interval background workers wired into 5-stage `SIGTERM` drain, reusing the `LifecycleHandle.draining` Stage-1 cancellation seam established here.
*   **Write-side Conditional Requests (`If-Match` / `412`) & Multi-Dependency Readiness Aggregator:** Revisit if consumers need strong-ETag optimistic concurrency helpers or multi-check readiness combinators beyond composing checks inside a single Layer 3 `ReadinessCheck` layer.
*   **Retiring Remaining `STOP-GAP(blood)` Guards:** Delete `pkg/vein/http/headers.blood` raw header scanning once upstream Blood `http.Request` exposes multi-value/checked header lookup, and replace `scripts/fmt-check.sh` once `blood fmt --check` ships.

---

## Detailed Implementation Plan

Work executes in **6 sequential slices delivered across 5 PRs**: `Slice 0` (pre-merge empirical spike) -> `Slice 1` (PR 1, dedicated Blood `0.0.30` upgrade issue) -> `Slice 2` (PR 2, `#79`) -> `Slice 3a` (PR 3, `#81` core/HTTP helpers) -> `Slice 3b` (PR 4, `#81` SQLite actor & docs) -> `Slice 4` (PR 5, `v0.5.0` release prep). Generated files (`examples/*/registry.json`, `examples/*/openapi.json`) are never hand-edited; run `./scripts/regen.sh` followed by `git diff --exit-code` whenever schemas or CLI generators change.

### Slice 0 — Empirical Blood `0.0.30` Probes (Spike, Before Slice 1 Code Merge)

#### 1. `docs/spike-notes.md` (Modify)

*   **Type / Scope:** Empirical Blood compatibility notes.
*   **Proposed Changes:**
    *   Record verified 3-platform Blood `0.0.30` archive SHA-256 sums, `ubuntu-24.04-arm` Clang (`>= 18`), `macos-26` Apple Clang (`>= 17`), and workspace `blood check` / `blood lint` diagnostics (`view_escapes`, `pub impl`/`priv impl`, `std.log.Value` variants, `sql.where_all` parentheses, zero `awslc`/`allow_ffi` in `package.lock`).
    *   Record Probe 2–4 results for `crypto.Disabled`, `jwt.Validation.AudiencePolicy.RequireNonEmpty`, `http.Duplex.from_detached` `.Err(rejected)` ASan cleanup, `otel.http.Config.from_env(.Traces)` empty-endpoint behavior, and `pkg/http` `HEAD` / `304` wire framing.
    *   Record Probe 5–6 results for `sql.sqlite.Open` sharing vs. single DB actor (`readers: 0u64` vs `1u64`, `PRAGMA` scope, `--asan`/`--tsan`), Linux `Signals.open` / `PoolTasks` `sigprocmask` inheritance (selecting the Layer 2 / Layer 3 branch), `ServiceRuntime` readiness loop `service_wiring`, and `std.sys.Clock.now()` monotonicity.

---

### Slice 1 — Blood `0.0.28 -> 0.0.30` Upgrade, `ADR-026` Tier 1 `crypto.Disabled` & CI Parity (Dedicated GitHub Issue + PR 1)

#### 2. `workspace.blood`, `package.lock`, `.github/actions/setup-blood/action.yml`, `scripts/check.sh`, `scripts/fmt-check.sh` (Modify)

*   **Type / Scope:** Workspace manifest, lockfile, CI toolchain setup, finish-gate script.
*   **Proposed Changes:**
    *   Update `toolchain: "0.0.30"` in `workspace.blood`, regenerate `package.lock` via `BLOOD_TOOLCHAIN=local blood pkg update`, and verify zero `awslc`/`allow_ffi` entries.
    *   Update `.github/actions/setup-blood/action.yml` to pin `"0.0.30"` with verified `Linux-X64`, `Linux-ARM64`, and `macOS-ARM64` SHA-256 checksums, plus a non-Windows AArch64 pre-check ensuring Clang `>= 18` on `ubuntu-24.04-arm` (installing `clang-18`/`lld-18` or `clang-19`/`lld-19` and exporting `BLOOD_CC` when default `clang < 18`) and verifying Apple Clang `>= 17` on `macos-26`.
    *   Update `scripts/check.sh` (`demo-ws/workspace.blood` `toolchain: "0.0.30"` and transitive grants if changed) and update the `blood fmt` version comment in `scripts/fmt-check.sh`.

#### 3. `pkg/vein/log/{sink,async,pretty,redact,log_tests}.blood`, `pkg/vein/test/{harness,assertions,test_tests}.blood` (Modify)

*   **Type / Scope:** Core logging and test log capture/assertion types.
*   **Proposed Changes:**
    *   Migrate all public and internal uses of `log.OwnedRecord`, `log.OwnedField`, `log.OwnedValue`, `log.Record.Kind`, and `log.own_fields` to `std.log.Record`, `std.log.OwnedField`, `std.log.Value`, `std.log.Record.Kind`, and `std.log.own_fields`.
    *   Verify `vein.log.Redactor` (`redact.blood`, matching `std.log.Field`), `write_record_json` (`sink.blood`, matching `std.log.Value`), and `format_pretty_record` (`pretty.blood`, matching `std.log.Value`) redact and sanitize all 5 variants (`Str`, `Int`, `Uint`, `Float`, `Bool`).

#### 4. `pkg/vein/http/{ws,otlp,http_tests}.blood` (Modify)

*   **Type / Scope:** WebSocket session handoff, OTLP stopgap audit, and WS permit regression test.
*   **Proposed Changes:**
    *   In `pkg/vein/http/ws.blood` (`run_ws_session`), match `Result<http.Duplex, http.DetachedConn>` returned by `http.Duplex.from_detached(move detached)`: on `.Err(rejected)`, close `rejected` via `rejected.close()`, emit a sanitized error log (without calling `on_ws_close` since `on_ws_open` did not run), and release the WS permit on all exit paths. Add a regression test in `pkg/vein/http/http_tests.blood` verifying no WS permit leaks on detach failure.
    *   In `pkg/vein/http/otlp.blood`, delete `priv build_otlp_config_from_env` if Probe 3 confirms upstream `otel.http.Config.from_env(.Traces)` rejects explicitly set `""`/`"   "` endpoints; otherwise retain the `STOP-GAP(blood)` guard and note re-verification on `0.0.30`.

#### 5. `pkg/vein/auth/{jwt,auth_tests}.blood`, `cmd/vein-cli/{doctor,scaffold,cli_tests}.blood`, `site/{home_view,layout,pages,site_tests}.blood`, `docs/upstream-blood.md` (Modify)

*   **Type / Scope:** Opt-in auth package, `vein doctor` security boundary, CLI scaffold/tests, docs-site Blood version strings, and upstream tracker.
*   **Proposed Changes:**
    *   In `pkg/vein/auth/jwt.blood` (`verify_jwt_inner`), replace removed `val.require_aud = true; val.audience = .None` with `val.audience = .RequireNonEmpty` while retaining the `config.accepted_audiences` any-of allowlist check and opaque `"invalid token"` error mapping.
    *   In `pkg/vein/auth/auth_tests.blood`, delete `priv layer FailingCrypto: crypto.Crypto` and replace it with first-party `provide { crypto.Disabled }`.
    *   In `cmd/vein-cli/doctor.blood`:
        *   Add `crypto.Disabled` to `ADR-026` Tier 1 Clean Allowlist in `has_disallowed_crypto`.
        *   Move Tier 2 `pre_audit_blood_crypto` from `scan_manifest_deps` (`Dep { name: "crypto" }`) to stateless per-file source checks in `scan_unaudited_crypto`: emit at most once per file (`saw_unaudited: bool`) when `!is_core_src && !is_vein_auth_src` (keeping `crypto.Unaudited` Tier 3 hard-banned in core packages), and delete the now-unused `saw_crypto` flag from `scan_dep_blocks`.
        *   Delete the `allow_custom_crypto_layer` test-file exemption so custom `crypto.Crypto` layers fail with exit `2` everywhere.
    *   Update `cmd/vein-cli/scaffold.blood` (`toolchain: "0.0.30"`), `cmd/vein-cli/cli_tests.blood` (`toolchain: "0.0.30"`, flip `FailingCrypto` assertion from `0` diagnostics to `1` Tier 3 error, add Tier 1 `crypto.Disabled` zero-warning test and per-file `crypto.Unaudited` dedup test), `site/{home_view,layout,pages}.blood` (`"0.0.28"` -> `"0.0.30"`), `site/site_tests.blood` (`"Blood v0.0.30"` assertion), and `docs/upstream-blood.md`.

---

### Slice 2 — Framework-Owned Probes & `ServiceRuntime`-Owned `ReadinessCheck` (`#79`, PR 2)

#### 6. `pkg/vein/http/lifecycle.blood` (Modify) & `pkg/vein/http/readiness.blood` (Create)

*   **Type / Scope:** Lifecycle handle, monotonic readiness lease, and opt-in dependency readiness service.
*   **Proposed Changes:**
    *   In `lifecycle.blood`:
        *   Add `priv draining: std.tasks.CancelSource` to `LifecycleHandle` (cloned in `share()`, closed in `release()`, exposed via `pub fn LifecycleHandle.draining_source(lc: LifecycleHandle) -> std.tasks.CancelSource`), cancelled inside `LifecycleHandle.mark_shutting_down()`.
        *   Add `pub fn LifecycleHandle.new(ready: bool = false) -> LifecycleHandle` and `pub fn LifecycleHandle.release_opt(move opt: Option<LifecycleHandle>)`.
        *   Extend `@derive(Copy) LifecycleState` with `dep_required: bool`, `dep_ok: bool`, `has_ok: bool`, `last_ok_ns: u64`, and `max_stale_ns: u64`.
        *   Add `pub fn LifecycleHandle.require_readiness(lc: LifecycleHandle, max_stale_ms: u64) fails { vein.core.Error }` (rejecting `0u64`), `priv enum ReadinessStatus { Ready, Draining, NotReadyFailed, NotReadyStale }`, read-only `priv fn LifecycleHandle.readiness_status(lc: LifecycleHandle, now_ns: u64) -> ReadinessStatus` (enforcing unconditional `.Draining` when `!lc.is_ready()`, fail-closed `.NotReadyStale` on `now_ns < last_ok_ns` or `now_ns - last_ok_ns > max_stale_ns`, and `.NotReadyFailed` otherwise), and `priv fn LifecycleHandle.record_readiness(...)`. Leave `ServerLifecycle` unchanged.
    *   In `readiness.blood`:
        *   Define `pub shareable service ReadinessCheck { fn check_name() -> str; fn check() -> Result<(), str> }` and `pub struct ReadinessOptions { pub interval_ms: u64 = 2_000u64; pub max_stale_ms: u64 = 6_000u64 }`.
        *   Define `pub fn poll_readiness_once(lc: LifecycleHandle) -> bool needs { ReadinessCheck, std.Log, std.sys.Clock }` (used by `vein.test.Harness.poll_readiness` and `Clock.Test` unit tests).
        *   Define `priv fn run_readiness_loop(lc: LifecycleHandle, opts: ReadinessOptions) needs { ReadinessCheck, std.Log, std.sys.Clock, std.tasks.Tasks }`: polls immediately before first `lc.draining_source().token().wait_timeout(interval_ns)`, exits on `draining` cancellation or `lc.is_shutting_down()`, emits throttled (30s) `std.Log.warn("readiness.check_failed", [.Str("check", ...), .Uint("duration_ms", ...), .Str("detail", ...)])` (scrubbed via `runtime.blood`'s `sanitize_diagnostic_detail`), and emits `std.Log.info("readiness.recovered", [.Str("check", ...), .Uint("duration_ms", ...)])` on fail -> ok recovery.

#### 7. `pkg/vein/http/{adapter,routes,runtime,server,http_tests,security_tests}.blood` (Modify)

*   **Type / Scope:** Request adapter, probe routes, runtime/server lifecycle, diagnostic scrubber, and tests.
*   **Proposed Changes:**
    *   In `routes.blood`: delete `vein.http.dispatch_probe`; remove custom `health_id`/`ready_id` parameters from `probe_routes() -> Vec<RouteSpec>`; enforce in `CompiledRoutes.compile` that any `RouteSpec` using `PROBE_HEALTH_ID` or `PROBE_READY_ID` satisfies `r.is_probe && r.method == .Get && r.lane == .Inline && r.body_plan == .Discard`.
    *   In `adapter.blood`:
        *   Add borrowed `lifecycle: Option<LifecycleHandle> = .None` to `execute_request_compiled` and `AdapterExchangeCompiled` (leaving `AdapterWorkerCompiled` passing `.None`, and leaving `ServerLifecycle` and all downstream `needs` unchanged).
        *   Guarded on `r.is_probe`, intercept `PROBE_HEALTH_ID` (`200 {"status":"ok"}`) and `PROBE_READY_ID` (`200 {"status":"ready"}`, `503 {"status":"draining"}`, or `503 {"status":"not_ready"}`; fail-closed `503 {"status":"not_ready"}` when `lifecycle == .None`) before `AuthLayer` and `Dispatcher`. Attach `Cache-Control: no-store`, root span attribute `vein.readiness.status`, `SpanStatus.Error` on `503`, and `vein.access` `error_code` (`"readiness_draining"`, `"readiness_failed"`, or `"readiness_stale"`).
    *   In `server.blood`: store `lc_ex_opt: Option<LifecycleHandle>` on `ServerRuntime` (initialized via `.Some(lc.share())`, borrowed by `AdapterExchangeCompiled`, released via `LifecycleHandle.release_opt` in `release_server_runtime`); ensure `serve_tcp_core` and `serve_unix_core` call `lc.mark_shutting_down(); lc.cancel_workers()` via `defer` on all exit paths. *(If Probe 5 triggers Layer 2 `Signals.open` hoisting, accept an opened `SignalWatcher` from `runtime.blood`.)*
    *   In `runtime.blood`:
        *   Generalize `bound_otlp_error_detail` into `priv fn sanitize_diagnostic_detail(raw: str) -> str` (extending `sanitize_url_credentials` to strip URL `?query`/`#fragment` alongside `://userinfo@`, scrubbing CRI control bytes and `Bearer`/`Basic` tokens, truncated on a UTF-8 char boundary `<= 512` bytes), reused by `readiness.blood` and `otlp.blood`.
        *   Add `ServiceOptions.readiness: Option<ReadinessOptions> = .None`, validated once in `init` (`interval_ms > 0 && max_stale_ms > interval_ms`, returning `.Exit(1u8)` + `Stdio.eprintln` in Slice 2 before Slice 3a migrates `init` to `fails { vein.core.Error }`).
        *   Provide default always-ready `ReadinessCheck` (`check_name() -> "__vein_default"`) in `ServiceRuntime.Runtime`.
        *   Add `ReadinessCheck` to `ServiceRuntime.serve` and `ServiceRuntime.serve_with_otlp` `needs`; fail fast with exit `1u8` + `stderr` message if `rt.readiness.is_some()` and `ReadinessCheck.check_name() == "__vein_default"`.
        *   When `rt.readiness` is `.Some(opts)`, spawn `run_readiness_loop` inside `serve_plain_core` / `serve_otlp_core` after `AsyncDrain` starts; immediately after `run_service_transport` returns, explicitly call `rt.lifecycle.mark_shutting_down()` and `Task.join_ok(move ready_task)` before Stage 5b closes `AsyncDrain`, releasing `lc_ready` after `scope`.
    *   In `http_tests.blood` and `security_tests.blood`:
        *   Update `SecurityTestDispatcher` (move custom principal route off `PROBE_HEALTH_ID`), add a non-probe `.Public` inline route to `AuthProbeDispatcher` and `Phase1AuthDispatcher` for their direct `Dispatcher.dispatch_inline` `AuthLayer` tests, and remove `dispatch_probe` calls.
        *   Add tests for framework-owned `/healthz`/`/readyz` (including `lifecycle == .None` fail-closed `503`), `CompiledRoutes.compile` probe-ID collision rejection, `Cache-Control: no-store`, unconditional `draining` precedence on `SIGTERM` (Stage-1 `draining` wake), default-sentinel miswiring exit `1`, early bind-failure exit (no deadlock), `poll_readiness_once` pass/fail/recovery transitions, `Clock.Test` staleness expiration + rollback fail-closed (`error_code: "readiness_stale"`), and scrubbed `vein.readiness` logs.

#### 8. `pkg/vein/test/{harness,client,test_tests}.blood`, `cmd/vein-cli/{scaffold,cli_tests}.blood`, `examples/{notes-api,realtime-chat,tasks-api,auth-api}/app.blood`, `site/app.blood` (Modify)

*   **Type / Scope:** Test harness, CLI scaffold/tests, all 4 examples, and docs site.
*   **Proposed Changes:**
    *   In `pkg/vein/test/harness.blood`:
        *   Add `pub readiness_max_stale_ms: Option<u64> = .None` to `HarnessConfig` and store `priv lifecycle: vein.http.LifecycleHandle` inside `Harness` (initialized with `LifecycleHandle.new(config.ready)`; when `!config.ready`, call `mark_shutting_down()` + `cancel_workers()`; if `readiness_max_stale_ms` is `.Some(ms)`, call `require_readiness(ms)`; released in `Harness.close()`).
        *   Delegate `Harness.Runtime`'s `ServerLifecycle` ops to `h.lifecycle`, add `pub fn Harness.poll_readiness(h: Harness) -> bool needs { ReadinessCheck, std.Log, std.sys.Clock }`, and store `priv lifecycle: Option<vein.http.LifecycleHandle>` on `App` (initialized once in `with_app` from `.Some(h.lifecycle.share())`, borrowed across `with_app` and all 11 `App.*` methods, and released via `defer vein.http.LifecycleHandle.release_opt(move ...)` before `with_app` returns).
    *   In `pkg/vein/test/client.blood`, accept borrowed `lifecycle: Option<vein.http.LifecycleHandle> = .None` on `TestExchange` and forward it to `execute_request_compiled`.
    *   Delete manual `dispatch_probe` calls (and unused `needs { vein.http.ServerLifecycle }` on minimal `Dispatcher`s) from `cmd/vein-cli/scaffold.blood`, `examples/{notes-api,realtime-chat,tasks-api,auth-api}/app.blood`, `site/app.blood`, and `pkg/vein/test/test_tests.blood`; update `cmd/vein-cli/cli_tests.blood` (`!main_src.contains("dispatch_probe")`); run `./scripts/regen.sh` followed by `git diff --exit-code`.

---

### Slice 3a — Core Error Hygiene, Startup Exit Helper & Conditional `GET`/`HEAD` `ETag`/`304` (`#81` Part 1, PR 3)

#### 9. `pkg/vein/core/{context,error,core_tests}.blood`, `pkg/vein/http/{problem,http_tests}.blood`, `examples/tasks-api/tasks_tests.blood` (Modify)

*   **Type / Scope:** Pure core (`caps: []`, `deps: []`), RFC 9457 error serialization, and workspace compilation parity.
*   **Proposed Changes:**
    *   In `pkg/vein/core/context.blood`, add `pub fn Context.correlation_id(ctx: Context) -> str` returning `ctx.trace_id_hex() ?? ctx.request_id.clone()`.
    *   In `pkg/vein/core/error.blood`, replace `Error.Internal { trace_id: str }` with `Error.Internal { detail: str = "" }` (`pub fn internal(detail: str = "") -> Error`).
    *   In `pkg/vein/http/problem.blood`, populate `ProblemBody.trace_id` from `ctx.trace_id_hex() ?? ""` under all `ProblemPolicy` modes (`Redact` emits `"an unexpected error occurred"` as `detail`; `IncludeDetails` emits `detail` if non-empty else `"internal error"`). Update existing `IncludeDetails` test and add regression tests in `core_tests.blood` and `http_tests.blood`.
    *   In `examples/tasks-api/tasks_tests.blood` (lines 356 and 381), update `.Err(.Internal { trace_id })` pattern matches to `.Err(.Internal { detail })` so PR 3 compiles and passes `./scripts/check.sh` independently of Slice 3b.

#### 10. `pkg/vein/http/{runtime,server,query_cache,http_tests,security_tests}.blood`, `cmd/vein-cli/{scaffold,cli_tests}.blood`, `examples/{tasks-api,notes-api,auth-api,realtime-chat}/main.blood`, `site/main.blood`, `benchmarks/vein/main.blood` (Modify)

*   **Type / Scope:** `Stdio`-only `Result`-based startup exit helper (`exit_on_startup`), `QueryCache.new` error alignment, `ServiceRuntime.sip_key`, and full workspace caller migration.
*   **Proposed Changes:**
    *   In `pkg/vein/http/query_cache.blood`, change `QueryCache.new` to `fails { vein.core.Error }` (mapping `.InvalidConfig` to `vein.core.invalid_input("invalid_query_cache", ...)`).
    *   In `pkg/vein/http/runtime.blood`:
        *   Simplify `ServiceInit` to `Run(ServiceRuntime)` | `Exported`, change `ServiceRuntime.init` to return `ServiceInit fails { vein.core.Error }` (deleting all direct `Stdio.eprintln` calls inside `init`, migrating invalid `ReadinessOptions`, config, and `https://` OTLP errors to `.InvalidInput`), store `priv sip_key: std.crypto.SipKey`, and add `pub fn ServiceRuntime.sip_key(rt: ServiceRuntime) -> std.crypto.SipKey`.
        *   Add `priv fn report_startup_error` (reusing `sanitize_diagnostic_detail` and emitting `"${clean_service}: startup error [${code}]: ${clean_detail}\n"` to `stderr`) and export `pub fn exit_on_startup(service_name: str, res: Result<u8, vein.core.Error>) -> u8 needs { std.sys.Stdio }` mapping config/input/auth variants to `2u8` and runtime/IO/internal variants to `1u8`.
    *   In `pkg/vein/http/server.blood`, rename existing `priv fn report_startup_error` (all 17 internal call sites) to `priv fn log_and_report_bind_error`, preserving `std.Log.error` and delegating `stderr` output to `runtime.blood`'s internal `report_startup_error`.
    *   Migrate **all** workspace `ServiceRuntime.init` callers to `exit_on_startup` in this slice: update `cmd/vein-cli/scaffold.blood` (plus `cli_tests.blood`), `examples/{tasks-api,notes-api,auth-api}/main.blood` & `benchmarks/vein/main.blood` (using `QueryCache.new(svc.sip_key(), svc.query_cache_config())?`, and running `ServiceRuntime.init` first in `tasks-api`), `examples/realtime-chat/main.blood` (passing `svc.sip_key()` to `WsHub.new` and `http.SseHub.MemoryWithKey`), `site/main.blood`, and existing `ServiceRuntime.init` tests in `pkg/vein/http/{http_tests,security_tests}.blood` (updating `.Exit(0u8)` -> `.Exported`, `.Exit(1u8)` -> `.InvalidInput` / exit `2u8`, plus new scrubber and exit-code tests).

#### 11. `pkg/vein/http/conditional.blood` (Create) & `pkg/vein/http/{query,adapter,http_tests,security_tests}.blood` (Modify)

*   **Type / Scope:** RFC 9110 `If-None-Match` fixes, conditional `GET`/`HEAD` helper, structural multi-line `Vary` merging, and `HEAD` access-log fix.
*   **Proposed Changes:**
    *   In `pkg/vein/http/query.blood`: fix `matches_if_none_match` to validate target `etag` quotes (forbidding whitespace between `W/` and `"`, embedded `"`, `< 0x20` CTLs, and `0x7F` DEL) before checking `*`; collect all `If-None-Match` header lines via `collect_header_values` (fail-closed on invalid UTF-8); parse each line independently; and enforce strict uppercase `W/` while preserving RFC 9110 wildcard `*`.
    *   In `pkg/vein/http/conditional.blood`:
        *   Add a shared package-internal `http.Response.headers` multi-line scanner used by both `conditional.blood` and `adapter.blood`.
        *   Add `pub fn with_conditional_etag(req: http.Request, move res: http.Response, etag: Option<str> = .None) -> http.Response` restricted to `200` `GET`/`HEAD` responses: skip when any `Cache-Control` line matches `has_cache_directive(..., "no-store")`, any `Set-Cookie` header is present, or any `Vary` header contains comma-token `"*"`; return `res` untouched on invalid explicit `.Some(etag)`, on duplicate/malformed pre-existing `ETag` when `etag == .None`, or on `Body.SizedEmpty(_)` when no `ETag` is set; replace existing `ETag` on valid explicit `.Some(etag)`; and copy all multi-line RFC 9110 §15.4.5 headers on `304 Not Modified` (`Body.Empty`, `content_type: ""`).
    *   In `pkg/vein/http/adapter.blood`: update `pub fn merge_vary_header` using the shared response-header scanner so `finalize_response`, `build_query_response`, and `QueryCache.get_or_compute` preserve all `Vary` lines; log `bytes_out = 0u64` in `vein.access` when `req.method() == .Head` in both `execute_request_compiled` and `finish_early_response`.
    *   Add unit and security tests in `pkg/vein/http/{http_tests,security_tests}.blood` covering multi-line `If-None-Match`, lowercase `w/` and `W/ "abc"` rejection, malformed/embedded-quote/`0x7F` target rejection against `*`, non-UTF-8 fail-closed behavior, `no-store`/`Set-Cookie`/`Vary: *` bypass, malformed/duplicate pre-existing `ETag` pass-through, `Body.SizedEmpty` pass-through, multi-line `Vary` preservation across `merge_vary_header`/CORS/`304`, and `HEAD` `bytes_out == 0` on both `200` and early error responses.

---

### Slice 3b — Long-Lived WAL SQLite Actor, `/readyz` DB Check & Docs (`#81` Part 2, PR 4)

#### 12. `examples/tasks-api/{store,app,main,tasks_tests}.blood` (Modify)

*   **Type / Scope:** Layer 3 reference SQL service (zero SQL deps inside `pkg/vein/*`).
*   **Proposed Changes:**
    *   In `store.blood`:
        *   Delete `init_db` and replace `TaskStore.Sqlite` (`Mutex<bool>`) with one long-lived DB actor (`TaskDb` client handle + `run_task_db_actor` + `close()`) hosting `provide { sql.sqlite.Open(db_path, sql.sqlite.OpenOptions { readers: 0u64 /* or 1u64 per Probe 5 */, busy_ms: 1_500u64, stmt_cache: .Lru { cap: 64u64 } }) }` (`PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA synchronous = NORMAL`, Layer 1 `sql.migrate(...)` once at boot, signaling `startup_ch` with `Result<(), vein.core.Error>`, draining pending oneshot reply channels via `Channel.close_drain` + `Sink.release()` on exit).
        *   Drop the trailing `trace_id` parameter from all 6 `TaskStore` methods, add `ping() -> Result<(), str>` and `TaskReadiness: vein.http.ReadinessCheck`, use non-blocking `try_send` on the 64-slot command channel (mapping `.Full` -> `unavailable("database busy")`, `.Closed`/closed reply -> `unavailable("database unavailable")`, releasing unsent oneshot channels on error), and map unexpected `sql.Error` to `vein.core.internal("sql_<op>_<sanitized_class>")`.
    *   In `app.blood`: add `std.Log` to `TasksDispatcher`'s `needs`, wrap `GET /tasks` and `GET /tasks/{id}` with `Cache-Control: private, no-cache` + `vein.http.with_conditional_etag(req, res)`, and log unexpected `TaskStore` internal errors via `std.Log.error` with `ctx.correlation_id()` at the handler boundary.
    *   In `main.blood`: extract `priv fn run(args: Option<Vec<str>> = .None) -> u8 ... fails { vein.core.Error }`, pass `readiness: .Some(ReadinessOptions { interval_ms: 2_000u64, max_stale_ms: 6_000u64 })` to `ServiceRuntime.init`, spawn the DB actor inside `scope`, await `startup_ch` via `?`, mount `TaskReadiness(db)` after `ServiceRuntime.Runtime(svc)`, run `svc.serve()`, and call `db.close()` after `svc.serve()` returns.
    *   In `tasks_tests.blood`: add `std.tasks.PoolTasks` and `std.Log` to test `provide` blocks, migrate existing tests 1–2 off `init_db` / `TaskStore.Sqlite`, test concurrent HTTP requests against a `TempDir` WAL SQLite file (`--asan` + `--tsan`), verify `/readyz` `200` -> `503 {"status":"not_ready"}` + scrubbed log when DB fails, verify `GET /tasks/{id}` `ETag`/`304`, and verify hermetic `--export-openapi` via `run(.Some(["--export-openapi"]))` when `VEIN_PROXY_SECRET="   "`.

#### 13. `examples/auth-api/app.blood` (Modify)

*   **Type / Scope:** Auth example handler-boundary error logging (`examples/auth-api/store.blood` stays untouched).
*   **Proposed Changes:**
    *   Add `std.Log` to `AuthDispatcher`'s `needs` in `examples/auth-api/app.blood`, and log unexpected internal errors (`UserStore` failures and `make_user_id` `"user_id_csprng_failed"` failures) via `std.Log.error` with `ctx.correlation_id()` at handler boundaries while retaining existing `vein.core.internal("...")` detail strings (never echoed into `ProblemBody.trace_id` after Slice 3a).
    *   Run `./scripts/regen.sh` followed by `git diff --exit-code` to verify zero OpenAPI/registry drift.

#### 14. `cmd/vein-cli/guide.blood`, `site/content/{data-sql,http-lanes,quickstart,web}.md` (Modify)

*   **Type / Scope:** CLI guides and static documentation site.
*   **Proposed Changes:**
    *   Reformat `vein guide db` in `cmd/vein-cli/guide.blood` into multi-line sections covering: (1) SQLite long-lived `sql.sqlite.Open` WAL actor (`busy_ms: 1_500`, `stmt_cache`, `sql.migrate`, `/readyz` `ReadinessCheck`, single-actor ceiling), (2) Postgres `sql.pg.Pool` (`pkg/pool`, `tls.Disabled` + Layer 0 proxy/PgBouncer, Tier 2 `crypto.Unaudited`, `StmtCache.Off` under transaction pooling, pre-deploy migration jobs / `pg_advisory_lock`), and (3) scale-to-zero serverless DB readiness interval tuning.
    *   Update `site/content/data-sql.md` (SQLite WAL actor, `sql.pg.Pool`, and readiness-interval tuning), `site/content/http-lanes.md` (remove `dispatch_probe`, document framework-owned probes + `ReadinessCheck`), `site/content/quickstart.md` (`exit_on_startup`, `svc.sip_key()`, framework-owned probes), and `site/content/web.md` (`with_conditional_etag` vs `QueryCache` vs `http.serve_file` decision table, `std.log.Record`).

---

### Slice 4 — `v0.5.0` Release Prep, Governance Sync & Deep Security Gate (PR 5 + Tag `v0.5.0`)

#### 15. `cmd/vein-cli/{main,guide,cli_tests}.blood`, `CHANGELOG.md`, `ROADMAP.md`, `docs/{DECISIONS,upstream-blood}.md`, `SECURITY.md`, `README.md`, `PLAN.md`, `AGENTS.md`, `skills/vein/SKILL.md`, `.github/ISSUE_TEMPLATE/bug.yml`, `site/{layout,pages,home_view,site_tests}.blood`, `site/content/{agent-setup,auth,cli-testing,config,core,data-sql,guides,index,observability,packages,quickstart,security,upgrading,web}.md` (Modify)

*   **Type / Scope:** Release metadata, ADRs, governance docs, CLI guides, agent skill, and docs site.
*   **Proposed Changes:**
    *   Bump `VEIN_VERSION` to `"0.5.0"` (`cmd/vein-cli/main.blood`), update `cmd/vein-cli/guide.blood` (`0.0.28 -> 0.0.30` in `middleware`/`traps` and `exit_on_startup`/`ReadinessOptions` in `deploy`), update version assertions (`cli_tests.blood`), add `v0.5.0` entry to `CHANGELOG.md`, and update `ROADMAP.md` Current Status (`blood 0.0.30`, `v0.5.0` shipped).
    *   Refine `ADR-026` in `docs/DECISIONS.md` and `SECURITY.md` (`crypto.Disabled` in Tier 1, per-file `crypto.Unaudited` Tier 2 advisory, removal of `allow_custom_crypto_layer`, and `https://` OTLP exit code `1 -> 2`) and record `ADR-027` capturing `v0.5.0`'s framework-owned probes and `ServiceRuntime`-owned readiness lease, `exit_on_startup`, `Error.Internal.detail`, `QueryCache.new` / `ServiceRuntime.sip_key`, and `with_conditional_etag`.
    *   Sync Blood `0.0.30` and `v0.5.0` references across `README.md`, `PLAN.md`, `AGENTS.md`, `docs/upstream-blood.md`, `.github/ISSUE_TEMPLATE/bug.yml`, `skills/vein/SKILL.md` (`<= 250` lines), `site/{layout,pages,home_view,site_tests}.blood`, and all 14 `site/content/` Markdown files listed in the heading (including replacing the manual `Stdio.eprintln` startup snippet in `site/content/config.md` with `exit_on_startup`).

---

### Verification Plan

*   **Formatting & Hygiene:** `./scripts/fmt-check.sh` (LF, 4-space indent, no trailing whitespace, single EOF newline, no `/* */`, duplicate-key-free JSON).
*   **Generated Artifact Drift:** `./scripts/regen.sh` followed by `git diff --exit-code` on all `examples/*/{registry,openapi}.json`.
*   **Full Workspace Finish Gate (every PR):** `./scripts/check.sh`. Verifies `blood check`, `blood lint`, `blood lint --dead` (`0` dead definitions), full `blood test`, and builds of `vein-cli`, all 4 examples, and `vein-docs` (`--export-static` smoke check). Also verifies `vein doctor --strict` exit `0`, zero OpenAPI/registry/Caddyfile drift, and the offline `vein new demo` smoke test on Blood `0.0.30`. Separately, manually audit `blood lint --dead`'s `"only tests use it"` output before opening each PR.
*   **Security, Sanitizers & Fuzzing:**
    *   Every PR: `./scripts/security-check.sh pr` (`--asan`, `--ubsan`, VM `--fuzz` on `pkg/vein/{http,log,auth,config,trace}`).
    *   Slice 2 (`ReadinessCheck` lease), Slice 3b (`tasks-api` DB actor), and Slice 4 (release prep): `./scripts/security-check.sh deep` (adds `--tsan` and `--release`).
*   **CI Matrix Parity:** Passing GitHub Actions CI runs across `ubuntu-24.04` (`linux-x86_64`), `ubuntu-24.04-arm` (`linux-arm64`, Clang `>= 18`), and `macos-26` (`macos-arm64`, Apple Clang `>= 17`).
*   **Pre-PR Fresh-Context Review:** Run the read-only `vein-reviewer` subagent on `git diff main...HEAD` before requesting merge on each PR.

---

*Drafted with EGM*
