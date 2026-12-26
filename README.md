<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo/vein-lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo/vein-lockup-light.svg" />
    <img alt="Vein — Agent-first backend framework for Blood" src="./docs/assets/logo/vein-lockup-dark.svg" width="220" />
  </picture>

  <p><strong>Agent-first, human-ergonomic backend framework for Blood <code>v0.0.23</code>.</strong><br />
  Explicit capability ceilings · RFC 10008 HTTP <code>QUERY</code> · SSE &amp; RFC 6455 WebSockets · OpenAPI <code>3.2.0</code> · 5-stage graceful shutdown.</p>

  <p>
    <img alt="Release v0.1.0" src="https://img.shields.io/badge/release-v0.1.0-C81932?style=flat-square&labelColor=111111" />
    <img alt="Blood v0.0.23" src="https://img.shields.io/badge/blood-0.0.23-EDEBE7?style=flat-square&labelColor=111111" />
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

## Why Vein

Strict **explicit-over-implicit** internals inside `pkg/vein/*` (`caps`, lane budgets, linear handle teardown) paired with **one canonical, low-ceremony, statically inspectable API** (`blood map --sig 'vein.*'`) for coding agents and humans — zero hidden magic, zero reflection, zero SQL/Redis dependencies inside `vein.*`.

| Pillar | What ships in `v0.1.0` |
|---|---|
| **Dual-lane HTTP & Shutdown** | `Inline` + `Worker` lanes (`WorkerPool`, `OffloadGate`), zero-closure `ServiceRuntime`, and built-in 5-stage graceful shutdown (`ServerLifecycle`, `/readyz → 503`, `1001 Going Away` drain, ordered OTLP → async-log flush). |
| **RFC 10008 `QUERY` & OpenAPI `3.2.0`** | No-sniff `400`/`415` + RFC 9651 `Accept-Query`, `Vary: Accept`, weak `If-None-Match` (`304`), `scope_key`-isolated SipHash `QueryCache.get_or_compute`, `RouteSpec.from_op` drift guard, auto-extracted `{param}` path & query schemas. |
| **Realtime HTTP (SSE & WS)** | `OpKind.Stream` SSE on `GET` & `QUERY` (`Last-Event-ID`, `SseHub`, `on_close` cleanup, OpenAPI `itemSchema`) + inline RFC 6455 WebSockets (`OpKind.BidiStream`, explicit `Origin` allowlist, masking `1002`, size `1009`, UTF-8 `1007`, `WsHub`). |
| **Config, Telemetry & Security** | `vein.config` (`.env`/TOML, `NonEmptySecret`), CRI-safe `<= 14 KiB` JSONL + `AsyncDrain` + ECMA-48 `Redactor`, W3C `traceparent`/`baggage` + CSPRNG `Tracer.BatchWithProbes`, all-4-hook crypto-free `ProxyAuth`, zero unaudited crypto/TLS. |

---

## Quick Taste

A complete production service wired in ~25 lines with `ServiceRuntime` (built-in `.env`, `--export-openapi`, `AsyncDrain`, optional OTLP export, and ordered 5-stage shutdown):

```blood
namespace notes_api

pub fn main() -> u8 {
    provide { http.Client.Host } {
        let sip_key = match try std.crypto.SipKey.random() {
            .Ok(k) => k,
            .Err(_) => return 1u8,
        }
        let query_cache = match try vein.http.QueryCache.new(sip_key, 512u64, 30_000_000_000u64) {
            .Ok(qc) => qc,
            .Err(_) => return 1u8,
        }
        defer { query_cache.close(); query_cache.release() }
        let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
            name: "notes-api",
            registry: .Some(notes_registry()),
        }) {
            .Run(s) => s,
            .Exit(code) => return code,
        }
        defer svc.release()
        provide {
            vein.http.ServiceRuntime.Runtime(svc),
            http.SseHub.None,
            NotesDispatcher(query_cache),
        } {
            svc.serve()
        }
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

Measured on **Apple M5 Pro** (`arm64`, 18 cores, 48 GiB, `c=16`, loopback HTTP/1.1 keep-alive, `VEIN_LOG=error`) with **zero Vein safety shortcuts disabled** (`ServiceRuntime`, `CompiledRoutes`, `Redactor`, `Tracer.BatchWithProbes`, duplicate-key `canonicalize_json`, and keyed SipHash `QueryCache`).

| Workload | Vein (`--release --opt 3`) | Go `net/http` (`1.27.5`) | Rust Axum (`0.8.9`) |
|---|---:|---:|---:|
| `GET /ping` (Inline RPS) | **107,262** (`0.112 ms` p50) | 67,973 (`0.195 ms` p50) | 89,832 (`0.144 ms` p50) |
| `POST /items/{id}` (RPS) | 64,342 (`0.615 ms` p99) | 59,027 (`0.740 ms` p99) | **76,604** (`0.624 ms` p99) |
| `QUERY /search` hit (RPS) | 60,237 (`0.642 ms` p99) | 56,718 (`0.769 ms` p99) | **78,004** (`0.633 ms` p99) |
| `QUERY /search` miss (RPS) | 59,764 (`0.645 ms` p99) | 48,669 (`0.866 ms` p99) | **73,964** (`0.641 ms` p99) |
| Resident Memory RSS | 11.1 MiB | 23.4 MiB | **9.8 MiB** |

> Full 12-row matrix, methodology, fairness caveats, `@budget(max_heap_allocs: 0)` microbenchmarks, and reproduction script (`./benchmarks/run.sh`): **[docs/benchmarks.md](./docs/benchmarks.md)**.

---

## Reference Apps & Docs Site

Three end-to-end applications plus the dogfooded **`site/`** (`vein-docs`) documentation site are continuously built, tested, and drift-checked in `./scripts/check.sh`:

| App | Focus | Run |
|---|---|---|
| [`examples/notes-api`](./examples/notes-api) | HTTP + RFC 10008 `QUERY` + `QueryCache` + trace chain | `blood build --dev examples/notes-api -o /tmp/notes-api && /tmp/notes-api` |
| [`examples/realtime-chat`](./examples/realtime-chat) | SSE (`GET` + `QUERY`) + WebSocket `WsHub` + `SIGTERM` `1001` drain | `blood build --dev examples/realtime-chat -o /tmp/realtime-chat && /tmp/realtime-chat` |
| [`examples/tasks-api`](./examples/tasks-api) | Authenticated `pkg/sql` (`sql.sqlite`) CRUD + `AuthLayer`/`ProxyAuth` + scopes + OpenAPI `{id}` | `blood build --dev examples/tasks-api -o /tmp/tasks-api && TASKS_DB_PATH=/tmp/tasks.db /tmp/tasks-api` |
| [`examples/auth-api`](./examples/auth-api) | Opt-in `vein.auth` (`ADR-023`): register, login, CSRF-guarded logout, JWT `QUERY` + `sql.sqlite` | `blood build --dev examples/auth-api -o /tmp/auth-api && JWT_SIGNING_KEY=... /tmp/auth-api` |
| [`site/`](./site) (`vein-docs`) | Static-first pure-Blood docs & benchmarks site (`--export-static`, `pkg/mermaid`, `/llms.txt`, `/llms-full.txt`) | `blood build --dev site -o /tmp/vein-docs && /tmp/vein-docs --export-static /tmp/vein-dist` |

Pass `--export-openapi` to any example binary to emit canonical OpenAPI `3.2.0` JSON.

---

## Security Boundary

Vein runs behind a trusted TLS-terminating reverse proxy (**Caddy**, **Envoy `v1.40+`**, or **nginx**) forwarding HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Edge JWT/OIDC/`forward_auth` is recommended for production; **`vein.http.AuthLayer`** + **`Authenticator`** (`ProxyAuth`, `SessionAuth`, `JwtAuth`) guard all 4 `Dispatcher` ingress hooks (`inline`, `worker`, `sse`, `ws_upgrade`), and `vein.http` includes crypto-free `CookiePolicy`/`CsrfPolicy`.

Unaudited Blood TLS/crypto packages (`pkg/tls*`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, `run_tls*`) are prohibited everywhere. `pkg/jwt` and cryptographic `std.crypto.*` are quarantined strictly inside opt-in **`pkg/vein/auth/`** (`ADR-023`, emitting an advisory `pre_audit_vein_auth` warning in `vein doctor --strict` and a `Production` startup `Warn`). `SipKey`, `Secret`, `SecretBytes`, and `Wipe` are allowed everywhere. Enforced by `vein doctor --strict` and `./scripts/security-check.sh` (`--asan`, `--ubsan`, VM `--fuzz`). Full threat model: **[SECURITY.md](./SECURITY.md)**.

---

## Packages & CLI

<details>
<summary><strong>Workspace packages &amp; capability ceilings (6 core packages + CLI + docs site)</strong></summary>

| Package | Path | `caps` Ceiling | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | Pure `SchemaIR`, `Context`, 13-variant `Error` + `Violations`, `@derive(std.Json)` `Registry`, `openapi_json` (`3.2.0`) |
| `vein.config` | `pkg/vein/config/` | `Env, Fs` | `VEIN_ENV` `.env`/TOML precedence, secret-safe decoders (`NonEmptySecret`, `DurationMs`, `ByteSize`), `RuntimeConfig` |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe JSONL (`<= 14 KiB`), `PrettyDev`, priority-drop `AsyncSink`/`AsyncDrain`, ECMA-48 `Redactor`, `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `RequestIdPolicy`, W3C `traceparent`/`tracestate`/`baggage`, CSPRNG `new_prod_tracer_state()`, `Tracer.BatchWithProbes`, OTLP |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `CompiledRoutes`, `ServiceRuntime`, `ServerLifecycle`, `AuthLayer`, `ProxyAuth`, `CookiePolicy`/`CsrfPolicy`, RFC 10008 `QUERY` + `QueryCache`, SSE & RFC 6455 WS |
| `vein.auth` | `pkg/vein/auth/` | `Clock, Random, Env, Fs, Process, Stdio, Scheduler` (opt-in quarantined, `ADR-023`) | Pre-audit `JwtAuth`/`sign_jwt`/`verify_jwt` (`pkg/jwt`), SHA-256 `SessionAuth`/`SessionStore`, concurrency-capped OWASP `PasswordHasher` (`Argon2id`) |
| `vein.test` | `pkg/vein/test/` | full (`test_deps` only) | `Harness`, `with_app` (both lanes), `StaticAuth`, `{post,put,patch,query}_json_of<T>`, `expect_json<T>`, `with_live_tcp`/`unix`, SSE/WS clients |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Process, Clock` | Agent-first CLI (`deps: [vein.core]`) |
| `vein-docs` | `site/` | full app ceiling | Static-first pure-Blood documentation & benchmarks site (`ADR-022`, `md`/`html`/`syntax`/`mermaid`/`color` outside `pkg/vein/*`) |

</details>

<details>
<summary><strong>CLI reference (<code>vein-cli</code> — all commands support <code>--json</code>)</strong></summary>

| Command | Key Flags | Purpose |
|---|---|---|
| `vein new <name>` | `--dir`, `--preset minimal\|production-proxy\|<git-url>`, `--dry-run`, `--diff`, `--force`, `--json` | Scaffold standalone `.Git` Vein app (`toolchain: "0.0.23"`, `ServiceRuntime`, `RouteSpec.from_op`) |
| `vein map` | `--registry-json`, `--filter`, `--json` | Inspect routes, `SchemaIR`, and execution lanes from `registry.json` |
| `vein openapi` | `--registry-json`, `--out`, `--check`, `--dry-run`, `--json` | Export or drift-check OpenAPI `3.2.0` |
| `vein doctor` | `--root`, `--strict`, `--json` | Audit `caps`, lexicon, banned crypto/TLS, seeded prod tracers, `.env` hygiene, wildcard origins |
| `vein guide [topic]` | `list`, `core`, `config`, `auth`, `db`, `http-query`, `realtime`, `logging`, `tracing`, `testing`, `deploy`, `traps` | Concise offline single-screen guides |
| `vein completion [shell]` | `bash`, `zsh`, `fish`, `--json` | Shell completion scripts |
| `vein --version` | — | Print CLI version (`0.1.0`) |

Exit codes: `0` ok / zero drift · `1` runtime error · `2` usage / drift / `--strict` failure · `3` refused without `--force`.

</details>

<details>
<summary><strong>Post-<code>v0.1.0</code> roadmap (<code>v0.2+</code> extensions)</strong></summary>

Tracked canonically in [ROADMAP.md](./ROADMAP.md):
- **Phase 4 · `M4.1` `vein.grpc`:** Proto3 generation & dual HTTP/gRPC trace propagation over `pkg/grpc`.
- **Phase 4 · `M4.2` `vein.gql`:** Code-first GraphQL, `BatchFetcher`, `graphql-sse`/`graphql-ws`, and `std.meta` migration.
- **Optional Multi-Replica Redis Track:** Optional Redis backing for `QueryHandleStore` and distributed rate limiting (SQL apps use Blood's `pkg/sql` directly; `.sql`-file codegen is deferred outside Vein).

</details>

---

## Documentation

| For Humans | For Coding Agents | Deep Dives |
|---|---|---|
| [ROADMAP.md](./ROADMAP.md) — Official tracker | [AGENTS.md](./AGENTS.md) — Rules & work-loop | [docs/DECISIONS.md](./docs/DECISIONS.md) — `ADR-001`–`ADR-023` |
| [PLAN.md](./PLAN.md) — Architecture & risks | [skills/vein/SKILL.md](./skills/vein/SKILL.md) — Cheat sheet | [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) — 7 principles & checklist |
| [docs/benchmarks.md](./docs/benchmarks.md) — 2×3 benchmarks | [.agents/skills/vein-dev/SKILL.md](./.agents/skills/vein-dev/SKILL.md) — Contributor runbook | [docs/spike-notes.md](./docs/spike-notes.md) — Blood `v0.0.23` mechanics |
| [SECURITY.md](./SECURITY.md) · [CHANGELOG.md](./CHANGELOG.md) | `blood map --sig 'vein.*'` | [LICENSE](./LICENSE) (MIT) |
