# AGENTS.md — Vein Framework

Vein is a protocol-agnostic backend framework on Blood `v0.0.23` (`#d1b78d0b`) with explicit capabilities, RFC 10008 HTTP `QUERY`, OpenAPI 3.2, CRI-safe structured logging, and W3C tracing.

## Core Laws

1. **Track latest Blood** — zero back-compat shims; fix call sites directly; keep OpenAPI `3.2` only.
2. **Pragmatic standards-first (Blood standards & open specs — `ADR-015`)** — follow Blood's `std`, first-party `pkg/*`, and `blood guide style`/`naming` lexicon first; adopt normative open specs fully/partially where they delete code or fix real bugs/interop (RFC 9110/9111/10008/9457/9651/9745/7493, OpenAPI 3.2.0 / JSON Schema 2020-12, W3C Trace Context/Baggage, OTel SDK, CRI) and skip low-ROI spec bloat.
3. **Maximize Blood power** — build only what Blood lacks; reuse `std` and first-party `pkg/*` (`@derive(std.Json)`, `std.json.Writer`, `http.ProblemDetails`, `http.MethodSet`, `otel.Baggage`, `cli.Spec`, `Signals.Test`, `SecureMap`).
4. **Never trade correctness, security, or Blood idioms for speed** — optimize via zero-RC buffers, static dispatch, `CompiledRoutes`, and `OffloadGate`, never by skipping validation, `scope_key`, encoding, or telemetry.
5. **Explicit over implicit** — declare `caps`, route lanes (`Inline`/`Worker`), `BodyPlan`, media types, `needs`/`fails`, and opt-in `compat_post_fallback` explicitly.
6. **Built-in graceful shutdown** — `vein.http` owns the 5-stage shutdown lifecycle + `shareable service ServerLifecycle` (`serve_*_with_lifecycle` / `serve_*_with_hooks`).
7. **Pure core & zero SQL deps** — `pkg/vein/core/package.blood` MUST remain `caps: []` and `deps: []` (`verify` in `test_deps` only); zero SQL deps inside `vein.*` (`marrow.*` deferred; `vein db` is a reserved stub).

## Required Reading & Official Tracker

Before designing or changing APIs, architecture, or behavior, consult these sources:

| Document | Purpose |
|---|---|
| [README.md](file:///Users/klausle/workspace/vein/README.md) | Project overview, quick start, package/CLI index |
| [docs/PHILOSOPHY.md](file:///Users/klausle/workspace/vein/docs/PHILOSOPHY.md) | Engineering principles & **mandatory 9-point pre-change checklist** |
| [docs/DECISIONS.md](file:///Users/klausle/workspace/vein/docs/DECISIONS.md) | Settled Architecture Decision Records (`ADR-001`–`ADR-017`) |
| [ROADMAP.md](file:///Users/klausle/workspace/vein/ROADMAP.md) | **Official roadmap & execution tracker** — check `## Current Status` first; never create shadow `TODO.md` files |
| [PLAN.md](file:///Users/klausle/workspace/vein/PLAN.md) | Validated architecture plan & risk register |
| [docs/spike-notes.md](file:///Users/klausle/workspace/vein/docs/spike-notes.md) | Empirical Blood `v0.0.23` mechanics & pitfalls |
| [.agents/skills/vein-dev/SKILL.md](file:///Users/klausle/workspace/vein/.agents/skills/vein-dev/SKILL.md) | Contributor runbook (adding APIs, fixing bugs, testing matrix) |
| [skills/vein/SKILL.md](file:///Users/klausle/workspace/vein/skills/vein/SKILL.md) | Consumer guide & "Write This / Not" cheat sheet (`<= 250` lines) |

Record any new or reversed architectural decision in [docs/DECISIONS.md](file:///Users/klausle/workspace/vein/docs/DECISIONS.md).

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Never depend on unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, or cryptographic `std.crypto.*` primitives. Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.

## Package Map & Dependency DAG

| Package | Path | `caps` | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | `SchemaIR`, `Context`, 13-variant `Error`, `@derive(std.Json)` `Registry`, `describe_json`, `openapi_json` |
| `vein.config` | `pkg/vein/config/` | `Env, Fs` | `VEIN_ENV` `.env`/TOML precedence over `pkg/config`, domain `Value` decoders, runtime configs & validation |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe atomic JSONL (`std.json.Writer`, `<= 14 KiB`), `PrettyDev`, `AsyncSink`/`AsyncDrain`, `SinkState`, `Redactor`, `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `RequestIdPolicy`, `otel.Baggage`/`parse_tracestate`, `in_span*`, `ClientPropagator`, `new_tracer_state()` (CSPRNG), `Tracer.Batch`/`BatchWithProbes`, OTLP helpers, `flush_traces_and_logs`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `CompiledRoutes`, `AdapterExchangeCompiled`/`AdapterWorkerCompiled`, `ServerLifecycle` + 5-stage graceful shutdown (`serve_*_with_lifecycle`/`serve_*_with_hooks`), `http.ProblemDetails`, RFC 10008 `QUERY`, `QueryHandleStore`, `scope_key`-isolated `QueryCache` |
| `vein.test` | `pkg/vein/test/` | full test ceiling (`test_deps` only) | `Harness`, `Harness.Runtime` (incl. `ServerLifecycle`), `with_app`, `TestExchange` (runs both lanes), `expect_*` |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Process, Clock` | `new` (`--preset`), `map`, `openapi`, `doctor`, `guide`, `db`, `completion` |
| `notes-api` | `examples/notes-api/` | full app ceiling | End-to-end reference app & drift-checked generated artifacts |

## Agent Work-Loop

1. **Inspect before editing** — prefer signature queries over reading whole files:
   - `blood map --sig 'vein.*'`
   - `blood show --docs <symbol>`
   - `blood guide <topic>` (`std`, `language`, `ownership`, `effects`, `testing`, `naming`, `traps`)
2. **Fast inner loop** — after editing a package:
   - `./scripts/check.sh fast pkg/vein/<pkg>` (runs `fmt-check.sh` + targeted `blood test`)
3. **Formatting & hygiene** (`blood fmt` is not yet implemented in Blood `0.0.23`):
   - `./scripts/fmt-check.sh [--fix]` (enforces LF, 4-space indent, no trailing whitespace, single EOF newline, no `/* */` comments, and duplicate-key-free JSON)
4. **Regenerate artifacts** — after editing `examples/notes-api/schema.blood` or `cmd/vein-cli/`:
   - `./scripts/regen.sh`
5. **Finish gate (mandatory before completing any task)**:
   - `./scripts/check.sh` (runs `fmt-check`, `blood check`, `blood lint`, `blood lint --dead`, `blood test`, builds `vein-cli` & `notes-api`, runs `vein doctor --strict`, and checks zero drift on `examples/notes-api`)

## Code & Style Rules

- **Lexicon lint (`blood-lint.json`: `{"lexicon": true}`)**: no package stutter, name errors `Error` (never `*Err`), spell out `Options`/`Config`/`Context`, follow `as_`/`to_`/`into_`/`from_*`.
- **Visibility**: mark exported items/fields `pub`, internal helpers/fields `priv`.
- **Logging**: never use `dbg()` or raw prints inside `pkg/vein/*`; use `std.Log` + `vein.log.Redactor`.
- **Linear teardown**: release every linear/shared handle (`Harness`, `QueryCache`, `MemoryCollector`, `Shared<Mutex<T>>`, `SharedBatchProcessor`, `log.Ring.Buffer`, `WorkerPool`, `BoundServer`, `TempDir`) via `defer` or `errdefer`.
- **Untrusted keys**: use `std.SecureMap.with_key` or `std.SipHash.sip_hash` pre-hash (never unseeded `std.Map`).
- **Workspace grants**: list each transitive dependency package once in `workspace.blood` `grants`.
- **Blood `v0.0.23` pitfalls**: see `skills/vein/SKILL.md` and `blood guide traps` (no `let mut`, no `@derive(Clone)`, `std.time.millis` takes `i64`, `CancelToken` is not `Portable`, `http.FlightId.new(0u64)`, avoid `str.clear()` in pure tests, `$$ref` in JSON string literals).

## Generated Files (Do Not Hand-Edit)

- `examples/notes-api/registry.json`
- `examples/notes-api/openapi.json`

A `PreToolUse` hook denies direct edits to these files. Change their sources and run `./scripts/regen.sh`.

## Meaningful Testing Policy

- Test **contracts, invariants, failure modes, security boundaries, and bug regressions**. Do not write filler tests for trivial getters or struct literals just to inflate counts.
- Prefer `verify.property` for pure round-trip/algebraic invariants (`vein.core`), deterministic layers (`MemFs`, `Clock.Test`, `Stdio.Capture`, `Env.Test`, `Random.Fixed`), and `vein.test.Harness` + `with_app` for HTTP app tests.
- Never use `sleep`; on macOS keep Unix socket test paths short under `/tmp` (`TempDir.new_in("/tmp", "vs")`).
- Keep `blood lint --dead` at **0 dead definitions** — every public API should have a real caller or meaningful contract test.

## Docs Sync

When adding/changing public APIs, CLI flags, architecture, or roadmap items:
- Update [README.md](file:///Users/klausle/workspace/vein/README.md) when user-facing packages, CLI flags, or quick-start commands change.
- Update [ROADMAP.md](file:///Users/klausle/workspace/vein/ROADMAP.md) (`## Current Status`, Milestone Summary table, and task checkboxes — mark `[x]` only after `./scripts/check.sh` passes).
- Update [docs/DECISIONS.md](file:///Users/klausle/workspace/vein/docs/DECISIONS.md) for any new or superseded architectural decision.
- Update [PLAN.md](file:///Users/klausle/workspace/vein/PLAN.md) for architecture/risk changes and [docs/PHILOSOPHY.md](file:///Users/klausle/workspace/vein/docs/PHILOSOPHY.md) if core principles change.
- Update [skills/vein/SKILL.md](file:///Users/klausle/workspace/vein/skills/vein/SKILL.md) (keep `<= 250` lines).
