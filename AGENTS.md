# AGENTS.md — Vein Framework

Vein is a protocol-agnostic backend framework on Blood `v0.0.23` (`#d1b78d0b`) with explicit capabilities, RFC 10008 HTTP `QUERY`, OpenAPI 3.2, CRI-safe structured logging, and W3C tracing.

## Core Laws

1. **Track latest Blood** — zero back-compat shims; fix call sites directly.
2. **Explicit over implicit** — declare `caps`, route lanes (`Inline`/`Worker`), `BodyPlan`, media types, and `needs`/`fails` explicitly.
3. **Zero SQL deps in `vein.*`** — database stacks live outside this repo (future `marrow.*`; `vein db` is a reserved stub).
4. **Pure core ceiling** — `pkg/vein/core/package.blood` MUST remain `caps: []` and `deps: []` (`verify` in `test_deps` only).

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Never depend on unaudited `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, or cryptographic `std.crypto.*` primitives. Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.

## Package Map & Dependency DAG

| Package | Path | `caps` | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | `SchemaIR`, `Context`, 13-variant `Error`, `ResponseTransform`, `Registry`, `describe_json` |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe atomic JSONL (`<= 14 KiB`), `Redactor`, `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `RequestIdPolicy`, W3C trace/baggage allowlist, `in_span*`, `ClientPropagator`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `AdapterExchange`/`AdapterWorker`, RFC 9457, RFC 10008 `QUERY`, `QueryHandleStore`, `QueryCache`, OpenAPI 3.2 |
| `vein.test` | `pkg/vein/test/` | full test ceiling (`test_deps` only) | `Harness`, `Harness.Runtime`, `with_app`, `TestExchange` (runs both lanes), `expect_*` |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Process, Clock` | `new`, `map`, `gen`, `openapi`, `doctor`, `guide`, `db`, `completion` |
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
4. **Regenerate artifacts** — after editing `examples/notes-api/schema.blood`, `examples/notes-api/routes.vein.json`, or `cmd/vein-cli/`:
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
- `examples/notes-api/generated_wrappers.blood`
- `examples/notes-api/openapi.json`

A `PreToolUse` hook denies direct edits to these files. Change their sources and run `./scripts/regen.sh`.

## Meaningful Testing Policy

- Test **contracts, invariants, failure modes, security boundaries, and bug regressions**. Do not write filler tests for trivial getters or struct literals just to inflate counts.
- Prefer `verify.property` for pure round-trip/algebraic invariants (`vein.core`), deterministic layers (`MemFs`, `Clock.Test`, `Stdio.Capture`, `Env.Test`, `Random.Fixed`), and `vein.test.Harness` + `with_app` for HTTP app tests.
- Never use `sleep`; on macOS keep Unix socket test paths short under `/tmp` (`TempDir.new_in("/tmp", "vs")`).
- Keep `blood lint --dead` at **0 dead definitions** — every public API should have a real caller or meaningful contract test.

## Docs Sync

When adding/changing public APIs, CLI flags, or completing roadmap items, update `ROADMAP.md` and `skills/vein/SKILL.md` (keep `skills/vein/SKILL.md <= 250` lines).
