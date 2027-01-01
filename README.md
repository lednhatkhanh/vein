<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo/vein-lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo/vein-lockup-light.svg" />
    <img alt="Vein — Agent-first backend framework for Blood" src="./docs/assets/logo/vein-lockup-dark.svg" width="220" />
  </picture>

  <p><strong>Agent-first, human-ergonomic backend framework for Blood <code>v0.0.30</code>.</strong><br />
  Explicit capability ceilings · RFC 10008 HTTP <code>QUERY</code> · SSE &amp; RFC 6455 WebSockets · OpenAPI <code>3.2.0</code> · framework-owned <code>/healthz</code> &amp; <code>/readyz</code> · 5-stage graceful shutdown.</p>

  <p>
    <img alt="Release" src="https://img.shields.io/github/v/release/lednhatkhanh/vein?include_prereleases&style=flat-square&labelColor=111111&color=C81932" />
    <img alt="Status pre-alpha" src="https://img.shields.io/badge/status-pre--alpha-C81932?style=flat-square&labelColor=111111" />
    <img alt="Blood v0.0.30" src="https://img.shields.io/badge/blood-0.0.30-EDEBE7?style=flat-square&labelColor=111111" />
    <img alt="Tests passing" src="https://img.shields.io/badge/tests-passing-2B6A40?style=flat-square&labelColor=111111" />
    <img alt="Lint 0 findings" src="https://img.shields.io/badge/lint%20%26%20dead-0-2B6A40?style=flat-square&labelColor=111111" />
    <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-5A5752?style=flat-square&labelColor=111111" />
  </p>

  <p>
    <a href="https://lednhatkhanh.github.io/vein/">Docs Site</a> ·
    <a href="https://lednhatkhanh.github.io/vein/benchmarks/">Benchmarks</a> ·
    <a href="#quick-taste">Quick Taste</a> ·
    <a href="#reference-apps--docs-site">Examples</a> ·
    <a href="#security-boundary">Security</a> ·
    <a href="#packages--cli">Packages &amp; CLI</a> ·
    <a href="./ROADMAP.md">Roadmap</a> ·
    <a href="./skills/vein/SKILL.md">SKILL.md</a>
  </p>
</div>

---

> [!WARNING]
> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.30`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

## Why Vein

Strict **explicit-over-implicit** internals inside `pkg/vein/*` (`caps`, lane budgets, linear handle teardown) paired with **one canonical, low-ceremony, statically inspectable API** (`blood map --sig 'vein.*'`) for coding agents and humans — zero hidden magic, zero reflection, zero SQL/Redis dependencies inside `vein.*`.

| Pillar | What ships on Blood `0.0.30` (`ADR-025`, `ADR-026`, `ADR-027`) |
|---|---|
| **Dual-lane HTTP, Probes & Shutdown** | `Inline` + `Worker` lanes (`WorkerPool`, `OffloadGate`), framework-owned `/healthz` & `/readyz` (`Cache-Control: no-store`, opt-in background `ReadinessCheck` monotonic lease), pre-buffering `413 Content Too Large`, zero-closure `ServiceRuntime` + `exit_on_startup` + `svc.sip_key()` (zero `tls` boilerplate on plaintext services via internal `tls.Disabled` WS seal; opt-in `enable_otlp` / `serve_with_otlp()` with fail-fast `https://` exit `2`), and built-in 5-stage graceful shutdown (`ServerLifecycle`, Stage-1 `/readyz → 503 draining`, `1001 Going Away`, bounded Stage 5a OTLP → Stage 5b async-log flush). |
| **Unified Decoding, `ETag`/`304`, `QUERY` & OpenAPI `3.2.0`** | Unified `400`/`422`/`406` decoding (`decode_json<T>`, `decode_json_bytes<T>`, `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`; direct Blood `http.serve_file` with default `DotfilePolicy.Forbid`), RFC 9110 `with_conditional_etag` (`GET`/`HEAD` `ETag`/`304`, multi-line `Vary`, `HEAD` `bytes_out = 0`), fail-closed header inspection (`headers.blood`), symmetric `OpDef.output_type: Option<str>`, `routes_from_registry` 1-to-1 parity, `Registry.add_probes()`, typed `ParamDef` OpenAPI `3.2.0`, binary `QUERY`, pod-local `QueryCache` (`application/json` & `*+json`, `invalidate_route`), and cross-pod deterministic `Xxh64` weak `ETag`. |
| **Realtime HTTP (SSE & WS)** | `OpKind.Stream` SSE on `GET` & `QUERY` (`Last-Event-ID`, `SseHub`, `on_close` cleanup, `nosniff`, OpenAPI `itemSchema`) + inline RFC 6455 WebSockets (`RealtimeHandle`, explicit `Origin` allowlist, masking `1002`, size `1009`, UTF-8 `1007`, `WsHub` + `WsEnqueueOutcome`). |
| **Config, Telemetry & Security** | `vein.config` (`env_secret`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`, `NonEmptySecret`), `Context.correlation_id()`, W3C `ProblemBody.trace_id` isolation, pure `vein.core.sanitize_str` (ANSI/ECMA-48/bidi), CRI-safe `<= 14 KiB` JSONL (`std.log.Record`) + `AsyncDrain` + `Redactor`, 3-cap `vein.trace` (`Clock/Random/Env`) + `vein.http.{ClientPropagator, inject_trace_headers}`, all-4-hook `AuthLayer` (pre-`.Public` CSRF), `ProxyAuthConfig.init`, schema-less `vein.auth` (`crypto.Crypto` on `jwt.blood`), hardened Layer 0 proxy blueprints, and `ADR-026`/`ADR-027` three-tier `vein doctor --strict` gates (allowing `crypto.Disabled`, hard-banning `crypto.awslc`/`tls.awslc` and custom `crypto.Crypto` layers). |

---

## Quick Taste

A complete production service wired in ~25 lines with `ServiceRuntime` + `exit_on_startup` (no `http.Client.Host` required unless opting into `enable_otlp: true` + `svc.serve_with_otlp()`):

```blood
namespace notes_api

priv fn run() -> u8 needs { std.sys.Clock, std.sys.Random, std.sys.Env, std.sys.Net, std.sys.Unix, std.sys.Fs, std.sys.Poll, std.sys.Signals, std.sys.Stdio, std.tasks.Tasks } fails { vein.core.Error } {
    let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
        name: "notes-api",
        registry: .Some(notes_registry()),
    })? {
        .Run(s) => s,
        .Exported => return 0u8,
    }
    defer svc.release()
    let search_route = vein.http.RouteSpec.from_op(ROUTE_SEARCH, notes_search_op())
    let query_cache = vein.http.QueryCache.new(svc.sip_key(), svc.query_cache_config())?
    defer { query_cache.close(); query_cache.release() }
    provide {
        vein.http.ServiceRuntime.Runtime(svc),
        http.SseHub.None,
        NotesDispatcher(query_cache, search_route),
    } {
        svc.serve()
    }
}

pub fn main() -> u8 {
    provide { std.sys.Host, std.tasks.PoolTasks } {
        vein.http.exit_on_startup("notes-api", try run())
    }
}
```

### Run locally in 3 commands

```sh
./scripts/check.sh                               # Full gate: fmt, check, lint, dead, test, builds, doctor, drift
blood build --dev cmd/vein-cli -o /tmp/vein
/tmp/vein new my-api --preset production-proxy --dry-run --json
```

---

## Performance

Measured on **Apple M5 Pro** (`arm64`, 18 cores, 48 GiB, `c=16`, loopback HTTP/1.1 keep-alive, `VEIN_LOG=error`) with **zero Vein safety shortcuts disabled** (`ServiceRuntime`, `CompiledRoutes`, `Redactor`, `Tracer`, duplicate-key `canonicalize_json`, and keyed SipHash `QueryCache`).

| Workload | Vein (`--release --opt 3`) | Go `net/http` (`1.27.5`) | Rust Axum (`0.8.9`) |
|---|---:|---:|---:|
| `GET /ping` (Inline RPS) | **103,229** (`0.117 ms` p50) | 65,802 (`0.199 ms` p50) | 91,309 (`0.141 ms` p50) |
| `POST /items/{id}` (RPS) | 60,230 (`0.651 ms` p99) | 56,378 (`0.802 ms` p99) | **78,530** (`0.626 ms` p99) |
| `QUERY /search` hit (RPS) | 59,125 (`0.661 ms` p99) | 56,639 (`0.784 ms` p99) | **73,433** (`0.643 ms` p99) |
| `QUERY /search` miss (RPS) | 57,409 (`0.674 ms` p99) | 50,696 (`0.848 ms` p99) | **72,198** (`0.671 ms` p99) |
| Resident Memory RSS | **6.2 MiB** | 24.4 MiB | 9.6 MiB |

> Full 12-row matrix, methodology, fairness caveats, `@budget(max_heap_allocs: 0)` microbenchmarks, and reproduction script (`./benchmarks/run.sh`): **[docs/benchmarks.md](./docs/benchmarks.md)**.

---

## Reference Apps & Docs Site

Four end-to-end applications plus the dogfooded **`site/`** (`vein-docs`) documentation site are continuously built, tested, and drift-checked in `./scripts/check.sh`:

| App | Focus | Run |
|---|---|---|
| [`examples/notes-api`](./examples/notes-api) | HTTP + RFC 10008 `QUERY` + `QueryCache` + trace chain | `blood build --dev examples/notes-api -o /tmp/notes-api && /tmp/notes-api` |
| [`examples/realtime-chat`](./examples/realtime-chat) | SSE (`GET` + `QUERY`) + WebSocket `WsHub` + `SIGTERM` `1001` drain | `blood build --dev examples/realtime-chat -o /tmp/realtime-chat && /tmp/realtime-chat` |
| [`examples/tasks-api`](./examples/tasks-api) | Authenticated long-lived WAL `sql.sqlite.Open` DB actor CRUD + `TaskReadiness` (`/readyz`) + conditional `ETag`/`304` + `AuthLayer`/`ProxyAuth` + scopes | `blood build --dev examples/tasks-api -o /tmp/tasks-api && TASKS_DB_PATH=/tmp/tasks.db /tmp/tasks-api` |
| [`examples/auth-api`](./examples/auth-api) | Opt-in schema-less `vein.auth` (`ADR-023`, `ADR-024`): JSON & `POST /login/form` (`303`), `RequireBrowserOrigin`, `SessionResolver`, `verify_optional`, JWT `QUERY` + `sql.sqlite` | `blood build --dev examples/auth-api -o /tmp/auth-api && JWT_SIGNING_KEY=... /tmp/auth-api` |
| [`site/`](./site) (`vein-docs`) | Static-first pure-Blood docs & benchmarks site (`--export-static`, `pkg/mermaid`, `/llms.txt`, `/llms-full.txt`) | `blood build --dev site -o /tmp/vein-docs && /tmp/vein-docs --export-static /tmp/vein-dist` |

Pass `--export-openapi` to any example binary to emit canonical OpenAPI `3.2.0` JSON.

---

## Supported Platforms

| Target | OS Floor | CPU Floor (Blood `v0.0.30`) | Notes |
|---|---|---|---|
| `linux-x86_64` | Ubuntu 24.04+ (`glibc 2.39+`) | `x86-64-v3` | CI + release CLI + deep VM `--fuzz` |
| `linux-arm64` | Ubuntu 24.04+ (`glibc 2.39+`, Clang `>= 18`) | `Armv8.2+dotprod` | Release CLI built with `BLOOD_CPU=generic` |
| `macos-arm64` | macOS 15+ (Apple Silicon, Apple Clang `>= 17`) | Apple Silicon | CI + release CLI |

Windows and `macos-x86_64` are **not supported**. Unix socket paths (`server.unix_socket` / `--unix`) are capped at **103 UTF-8 bytes** uniformly across Linux and macOS (matching macOS `sun_path`).

---

## Security Boundary

Vein runs behind a trusted TLS-terminating reverse proxy (**Caddy**, **Envoy `v1.40+`**, or **nginx**) forwarding HTTP/1.1 over local TCP or `BoundServer.bind_unix`. `pkg/vein/http/ws.blood` absorbs `provide { tls.Disabled }` internally so plaintext apps stay free of production `tls` dependencies (`ADR-026`). Edge JWT/OIDC/`forward_auth` is recommended for production; **`vein.http.AuthLayer`** + **`Authenticator`** (`ProxyAuth`, `SessionAuth`, `JwtAuth`) guard all 4 `Dispatcher` ingress hooks (`inline`, `worker`, `sse`, `ws_upgrade`), and `vein.http` includes crypto-free `CookiePolicy`/`CsrfPolicy`.

Under **`ADR-026`** (refined in `ADR-027`), `vein doctor --strict` enforces a three-tier boundary: Tier 1 cleanly allows fail-closed `tls.{Tls,Disabled,Error}`, bare `crypto.Crypto`/`crypto.Disabled`/`crypto.Error`, and `std.crypto.{SipKey,Secret,SecretBytes,Wipe}`; Tier 2 emits stateless per-file `pre_audit_blood_crypto` (`crypto.Unaudited`) and manifest `pre_audit_vein_auth` advisories (exit `0`) for opt-in non-core consumers (`pkg/vein/auth/jwt.blood` threads `needs { crypto.Crypto }`); Tier 3 hard-bans (exit `2`) `(early)` AWS-LC FFI (`crypto.awslc`, `tls.awslc`), `rename:` aliasing on `tls`/`crypto`/`http`, all custom `tls.Tls`/`crypto.Crypto` layers, active `pkg/http` TLS hooks, `allow_ffi: true` crypto/TLS grants, `http.tls`/`http.h3`/`quic*`/`bls`/`kzg`/`merkle`/`secp256k1`, core `"crypto"`/`crypto.Unaudited`, `Secret.ed25519_*`, and `std.hash.Blake3`. Enforced by `vein doctor --strict`, `package.lock` checks in `./scripts/check.sh`, and `./scripts/security-check.sh [pr|deep]` (`--asan`, `--ubsan`, `--tsan`, `--release`, VM `--fuzz` across `http`, `log`, `auth`, `config`, `trace`). Full threat model: **[SECURITY.md](./SECURITY.md)**.

---

## Packages & CLI

<details>
<summary><strong>Workspace packages &amp; capability ceilings (6 core packages + CLI + docs site)</strong></summary>

| Package | Path | `caps` Ceiling | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | Pure `SchemaIR` (`ParamDef`, `HttpBinding`, `OpDef.output_type: Option<str>`, `add_probes`), `Context`, 13-variant `Error` + `Violations`, `Registry`, `openapi_json` (`3.2.0`), pure `sanitize_str` |
| `vein.config` | `pkg/vein/config/` | `Env, Fs` | `VEIN_ENV` env/TOML precedence, `env_secret`, secret-safe decoders (`NonEmptySecret`, `DurationMs`, `ByteSize`), `RuntimeConfig`, `enable_otlp` |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe JSONL (`<= 14 KiB`), `Pretty`, priority-drop `AsyncSink`/`AsyncDrain`, `Redactor` (`vein.core.sanitize_str`), `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env` | `RequestIdPolicy`, W3C `traceparent`/`tracestate`/`baggage`, `in_span*` (`otel.SpanStatus`), CSPRNG `new_prod_tracer_state()`, `Tracer.Batch` (`BatchOptions`), `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `otel.http` (`ClientPropagator`, `inject_trace_headers`, `.Identity` OTLP default), `headers.blood` (`STOP-GAP`), `routes.blood` (pre-buffering `413`), `realtime.blood`, `ws_hub.blood`, `ServiceRuntime`, `ServerLifecycle`, `AuthLayer` (pre-`.Public` CSRF), `ProxyAuth`, `CookiePolicy`/`CsrfPolicy`, unified `400`/`422`/`406` extractors (`decode_json_bytes<T>`), binary `QUERY` + pod-local `QueryCache` (`application/json` & `*+json`, `Xxh64` `ETag`), SSE & WS |
| `vein.auth` | `pkg/vein/auth/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` (opt-in quarantined, `ADR-023`, `ADR-024`) | Pre-audit `JwtAuth` (`JwtSigningKey`/`JwtVerifyKey`, `accepted_audiences`), schema-less `SessionAuth`/`SessionResolver`/linear `SessionToken`, concurrency-capped OWASP `PasswordHasher` (`verify_optional` w/ startup `dummy_phc`, `max_verify_*`) |
| `vein.test` | `pkg/vein/test/` | full (`test_deps` only) | `Harness` (`HarnessConfig.max_body_bytes`), `with_app` (both lanes), `StaticAuth`, `{post,put,patch,query}_json_of<T>`, `expect_json<T>`, `with_live_tcp`/`unix`, SSE/WS clients |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Clock` | `.Process`-free agent-first CLI (`deps: [vein.core]`) |
| `vein-docs` | `site/` | full app ceiling | Static-first pure-Blood documentation & benchmarks site (`ADR-022`, `md`/`html`/`syntax`/`mermaid`/`color` outside `pkg/vein/*`) |

</details>

<details>
<summary><strong>CLI reference (<code>vein-cli</code> — all commands support <code>--json</code>)</strong></summary>

| Command | Key Flags | Purpose |
|---|---|---|
| `vein new <name>` | `--dir`, `--preset minimal\|production-proxy`, `--dry-run`, `--diff`, `--force`, `--json` | Scaffold standalone `.Git` Vein app (`toolchain: "0.0.30"`, `ServiceRuntime`, `exit_on_startup`, `add_probes`, `routes_from_registry`) |
| `vein map` | `--registry-json`, `--filter`, `--json` | Inspect routes, `SchemaIR`, and execution lanes from `registry.json` |
| `vein openapi` | `--registry-json`, `--out`, `--check`, `--dry-run`, `--json` | Export or drift-check OpenAPI `3.2.0` |
| `vein doctor` | `--root`, `--strict`, `--json` | Audit `caps`, lexicon, banned crypto/TLS/QUIC, seeded prod tracers, `.env` hygiene, wildcard origins |
| `vein guide [topic]` | `list`, `core`, `config`, `auth`, `db`, `http-query`, `realtime`, `logging`, `tracing`, `testing`, `deploy`, `traps` | Concise offline single-screen guides |
| `vein completion [shell]` | `bash`, `zsh`, `fish`, `--json` | Shell completion scripts |
| `vein --version` | — | Print CLI version (`0.5.0`) |

Exit codes: `0` ok / zero drift · `1` runtime error · `2` usage / drift / `--strict` failure · `3` refused without `--force`.

</details>

<details>
<summary><strong>Post-<code>v0.5.0</code> roadmap (future extensions)</strong></summary>

Tracked canonically in [ROADMAP.md](./ROADMAP.md) and [GitHub Milestones](https://github.com/lednhatkhanh/vein/milestones):
- **`v0.6.0` — Outbound HTTP Safety & BFF Client Ergonomics:** Thin `decode_client_json<T>`, response-byte caps, and safe-default BFF error translation over `http.Client` & `ClientPropagator` (`#80`).
- **`v0.7.0` — Background Workers, Scheduled Jobs & Shared Runtime:** Graceful cron/interval workers over `pkg/schedule` wired into 5-stage `SIGTERM` drain (`#78`).
- **Backlog — Future Tracks:** `vein.grpc` (`#2`), code-first `vein.gql` (`#5`), and optional multi-replica Redis (`#10`; SQL apps use Blood's `pkg/sql` directly).

</details>

---

## Documentation

| For Humans | For Coding Agents | Deep Dives |
|---|---|---|
| [ROADMAP.md](./ROADMAP.md) — Official tracker | [AGENTS.md](./AGENTS.md) — Rules & work-loop | [docs/DECISIONS.md](./docs/DECISIONS.md) — `ADR-001`–`ADR-027` |
| [PLAN.md](./PLAN.md) — Architecture & risks | [skills/vein/SKILL.md](./skills/vein/SKILL.md) — Cheat sheet | [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) — 7 principles & checklist |
| [docs/benchmarks.md](./docs/benchmarks.md) — 2×3 benchmarks | [.agents/skills/vein-dev/SKILL.md](./.agents/skills/vein-dev/SKILL.md) — Contributor runbook | [docs/spike-notes.md](./docs/spike-notes.md) — Blood `v0.0.23`–`v0.0.30` mechanics |
| [SECURITY.md](./SECURITY.md) · [CHANGELOG.md](./CHANGELOG.md) | `blood map --sig 'vein.*'` | [docs/upstream-blood.md](./docs/upstream-blood.md) — Upstream Blood blockers & stopgaps · [LICENSE](./LICENSE) (MIT) |
