> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.30`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Vein `v0.5.0` upgrades directly to **Blood `0.0.30`**, makes `/healthz` and `/readyz` **framework-owned** with opt-in background **`ReadinessCheck`** polling leases, adds canonical **`vein.http.exit_on_startup`** fail-loud boot reporting (`ServiceRuntime.init -> ServiceInit fails { vein.core.Error }`, `ServiceRuntime.sip_key()`), isolates W3C **`ProblemBody.trace_id`** from `Error.Internal.detail`, adds RFC 9110 **`with_conditional_etag`** (`GET`/`HEAD` `ETag`/`304`) with multi-line `Vary` merging and `HEAD` `bytes_out = 0`, and upgrades `examples/tasks-api` to a **long-lived WAL `sql.sqlite.Open` DB actor**.

## What's New in `v0.5.0`

- **Blood `0.0.30` toolchain & `ADR-026` Tier 1 `crypto.Disabled`** — upgrades lockfile, CI (enforcing AArch64 Clang `>= 18` and Apple Clang `>= 17`), and `vein new` scaffolds to `toolchain: "0.0.30"`; migrates `vein.log`/`vein.test` to `std.log.Record`/`OwnedField`/`Value`; allows fail-closed `crypto.Disabled` cleanly in Tier 1; moves `pre_audit_blood_crypto` to stateless per-file `crypto.Unaudited`; and removes custom `crypto.Crypto` layer exemptions.
- **Framework-owned `/healthz` & `/readyz` + `ReadinessCheck`** — intercepts `PROBE_HEALTH_ID` and `PROBE_READY_ID` directly in `execute_request_compiled` before `AuthLayer` and `Dispatcher` with `Cache-Control: no-store` (deleting `dispatch_probe` boilerplate). Opt-in `ServiceOptions.readiness` + `shareable service ReadinessCheck` runs a background polling loop joined before Stage 5 flush, maintaining a single-snapshot monotonic-clock lease on `LifecycleHandle` that fails closed on staleness, clock rollback, or Stage-1 drain.
- **`exit_on_startup`, `ServiceRuntime.sip_key()` & W3C `trace_id` isolation** — `ServiceRuntime.init` and `QueryCache.new` now `fails { vein.core.Error }` (no direct `Stdio.eprintln` in `init`; config/readiness/`https://` OTLP errors exit `2` via `exit_on_startup`, runtime/IO errors exit `1`, scrubbed via `sanitize_diagnostic_detail`). `Error.Internal { detail: str = "" }` replaces `Error.Internal { trace_id }`, `ProblemBody.trace_id` unconditionally emits W3C `ctx.trace_id_hex() ?? ""`, and `Context.correlation_id()` provides server-side log correlation.
- **Conditional `GET`/`HEAD` `ETag`/`304`, multi-line `Vary` & `HEAD` `bytes_out = 0`** — adds `vein.http.with_conditional_etag(req, move res, etag = .None)` (zero-copy `res.body.as_bytes()`, skipping `no-store`/`Set-Cookie`/`Vary: *`/`Body.SizedEmpty`, copying multi-line RFC 9110 §15.4.5 headers on `304`), hardens `matches_if_none_match` as a zero-allocation multi-line scanner, fixes multi-line `Vary` merging across `merge_vary_header` and `finalize_response`, and logs `bytes_out = 0` on `HEAD`.
- **Long-lived WAL SQLite DB actor & Postgres `sql.pg.Pool` guide** — `examples/tasks-api` runs one long-lived WAL `sql.sqlite.Open` DB actor (`readers: 0u64`, `busy_ms: 1_500u64`, `stmt_cache: .Lru { cap: 64u64 }`) behind a bounded 64-slot channel + `TaskReadiness` + `with_conditional_etag`, paired with `sql.pg.Pool` guidance in `vein guide db` and `/docs/data-sql`.

## Breaking Changes: Before & After (`v0.4.0` → `v0.5.0`)

| Area | Before (`v0.4.0`) | Now (`v0.5.0`) |
|---|---|---|
| Toolchain & log records | `toolchain: "0.0.28"`, `log.OwnedRecord` / `log.OwnedField` / `log.OwnedValue` | `toolchain: "0.0.30"`, `std.log.Record` / `std.log.OwnedField` / `std.log.Value` |
| `/healthz` & `/readyz` probes | Manual `vein.http.dispatch_probe(route_id)` in `Dispatcher.dispatch_inline` | Framework-owned before `AuthLayer` & `Dispatcher`; delete `dispatch_probe` calls and unused `needs { vein.http.ServerLifecycle }` |
| `ServiceRuntime.init` & `ServiceInit` | Returned `ServiceInit.Run` \| `ServiceInit.Exit(u8)`, printed directly to `stderr` (`exit 1` on `https://` OTLP) | Returns `ServiceInit.Run` \| `ServiceInit.Exported` with `fails { vein.core.Error }`; wrap `main()` in `vein.http.exit_on_startup(name, try run())` (`exit 2` on config/readiness/`https://` OTLP, `exit 1` on runtime/IO) |
| `QueryCache.new` & `SipKey` | `fails { cache.Error }` + manual `std.crypto.SipKey.random()` | `QueryCache.new(svc.sip_key(), svc.query_cache_config())?` (`fails { vein.core.Error }`) |
| `Error.Internal` & `ProblemBody.trace_id` | `Error.Internal { trace_id: str }` echoed into JSON `"trace_id"` | `Error.Internal { detail: str = "" }`; `ProblemBody.trace_id` emits W3C `ctx.trace_id_hex() ?? ""` only; use `ctx.correlation_id()` for server logs |
| `ServiceRuntime.serve*` `needs` | Did not require `ReadinessCheck` | Includes `ReadinessCheck` (supplied automatically by `ServiceRuntime.Runtime(svc)`; mount custom `ReadinessCheck` in an inner `provide` block) |
| `vein doctor --strict` | Exempted custom `: crypto.Crypto` layers in `pkg/vein/auth/*_tests.blood` | Allows `crypto.Disabled` in Tier 1; hard-bans custom `: crypto.Crypto` layers everywhere; emits per-file `pre_audit_blood_crypto` on `crypto.Unaudited` |

## Step-by-Step Migration Checklist (`v0.4.0` → `v0.5.0`)

### 1. Upgrade to Blood `0.0.30` & Update `package.blood`

Pin `toolchain: "0.0.30"` and update Vein tags to `v0.5.0`. If you inspect `vein.test.Harness.logs()` or `vein.log` records, switch `log.OwnedRecord`/`OwnedField`/`OwnedValue` to `std.log.Record`/`OwnedField`/`Value`.

### 2. Remove `dispatch_probe` & Wire Optional `ReadinessCheck`

Delete `match vein.http.dispatch_probe(route_id)` from `Dispatcher.dispatch_inline` (and remove unused `vein.http.ServerLifecycle` from `needs`). If your service checks a DB or dependency, implement `vein.http.ReadinessCheck`, set `readiness: .Some(ReadinessOptions { interval_ms: 2_000u64, max_stale_ms: 6_000u64 })` on `ServiceOptions`, and mount your `ReadinessCheck` layer in an inner `provide` block inside `ServiceRuntime.Runtime(svc)`.

### 3. Adopt `exit_on_startup` & `svc.sip_key()`

```blood
priv fn run() -> u8 needs { std.sys.Clock, std.sys.Random, std.sys.Env, std.sys.Net, std.sys.Unix, std.sys.Fs, std.sys.Poll, std.sys.Signals, std.sys.Stdio, std.tasks.Tasks } fails { vein.core.Error } {
    let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
        name: "my-api",
        registry: .Some(api_registry()),
    })? {
        .Run(s) => s,
        .Exported => return 0u8,
    }
    defer svc.release()
    let qc = vein.http.QueryCache.new(svc.sip_key(), svc.query_cache_config())?
    defer { qc.close(); qc.release() }
    provide {
        vein.http.ServiceRuntime.Runtime(svc),
        http.SseHub.None,
        ApiDispatcher(qc),
    } {
        svc.serve()
    }
}

pub fn main() -> u8 {
    provide { std.sys.Host, std.tasks.PoolTasks } {
        vein.http.exit_on_startup("my-api", try run())
    }
}
```

### 4. Update `Error.Internal` Callers & Optional Conditional `GET`

- Stop passing `trace_id` into `vein.core.internal(...)`; pass an internal diagnostic tag (or omit it) and log failures at handler boundaries with `ctx.correlation_id()`.
- On cacheable `GET`/`HEAD` endpoints, set `.with_header("Cache-Control", "private, no-cache")` (for authenticated routes) and wrap the response with `vein.http.with_conditional_etag(req, move res)`.

### 5. Verify Your Upgrade

```sh
blood check && blood lint && blood test
vein openapi --check --json
vein doctor --strict --json
```

---

## Previous Release Highlights (`v0.4.0`, `v0.3.0` & `v0.2.0`)

- **Upgrading from `v0.3.x`?** Also apply `v0.4.0`'s changes: mandatory `Grant.source: .Blood`, native `http.serve_file` (replacing `vein.http.serve_static`), `needs { crypto.Crypto }` + `provide { crypto.Unaudited }` on `vein.auth` JWTs, `.Random` on `sql.sqlite`, `provide { tls.Disabled }` in WS tests, and `span.parent_locality`.
- **Upgrading from `v0.2.x`?** Also apply `v0.3.0`'s changes: narrow `vein.trace` to `[.Clock, .Env, .Random]`, switch `vein.log.sanitize_str` → `vein.core.sanitize_str` and `vein.trace.ClientPropagator` → `vein.http.ClientPropagator`, wrap `OpDef.output_type` in `.Some(...)`/`.None`, use plain `Violations` paths, and use `vein.http.decode_json_bytes<T>`.
- **Upgrading from `v0.1.x`?** Also adopt `v0.2.0`'s standard-web extractors, `routes_from_registry` + `Registry.add_probes()`, `QueryCache`, opt-in `svc.serve_with_otlp()`, `vein.config.env_secret`, and schema-less `vein.auth`.
