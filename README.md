# Vein

Protocol-agnostic backend framework for **Blood `v0.0.23`** (`#d1b78d0b`, store vintage `#ce5d0f30`) with explicit capability ceilings, RFC 10008 HTTP `QUERY`, OpenAPI `3.2.0`, CRI-safe structured logging, W3C tracing, and built-in 5-stage graceful shutdown.

**Status:** Phase 0 (`M0`: `6/6`), Phase 1 (`M1.1`–`M1.8`: `34/34`), and Phase 2 (`M2.1`–`M2.2`: `6/6`) complete · `54/54` tests passing · `0` lint findings · `0` dead definitions · Next: Phase 3 (`M3.1`).

## Key Capabilities

- **Pure, SQL-free core (`vein.core`):** `caps: []`, `deps: []`, 13-variant `Error`, explicit `Context` correlation envelope, and `SchemaIR` seams for future streaming (`SSE`/`WebSocket`) and peer protocols (`vein.grpc`, `vein.gql`).
- **Dual-service HTTP runtime (`vein.http`):** `http.Exchange` inline lane for pure/probe/cache-hit routes + `shareable http.WorkerHandler` worker lane backed by `http.WorkerPool` and `http.OffloadGate` (`503` + `Retry-After` on overload).
- **Built-in 5-stage graceful shutdown:** `shareable service ServerLifecycle` (`/readyz` -> `503`), signal masking before worker spawn, optional `pre_stop_ms`, `BoundServer` drain (`drain_ms`), shared `std.tasks.CancelSource`, Unix socket cleanup, and ordered `on_shutdown` flush hooks.
- **First-class RFC 10008 HTTP `QUERY` & OpenAPI `3.2.0`:** no-sniff `Content-Type` (`400`), RFC 9651 `Accept-Query` (`415`/`OPTIONS`/`HEAD`), `Accept` negotiation (`406`), `Vary: Accept` (multi-media), weak/list `If-None-Match` (`304`), default `Cache-Control: private`, CSPRNG `Location`/`Content-Location` opaque handles, `scope_key`-isolated SipHash `QueryCache`, opt-in `POST` fallback (RFC 9745 `Deprecation: @<epoch>` + `Sunset`), and single-source OpenAPI `3.2.0` / JSON Schema `2020-12`.
- **End-to-end observability (`vein.log`, `vein.trace`):** atomic single-line JSONL (`<= 14 KiB` CRI-safe, RFC 7493 duplicate/reserved-key guard), `Redactor` (secrets, ECMA-48 CSI/C1/`U+2028`, `QUERY` body exclusion), `AccessRecord` with `2xx` probe demotion, `RequestIdPolicy`, W3C `traceparent`/`tracestate`/allowlisted `baggage`, and CSPRNG `Tracer.Batch`.
- **Blood-native composition (`ADR-014`):** wrapping `layer`s on `vein.http.Dispatcher` and domain `service`s + plain guard functions (no middleware framework, no `dyn`).
- **Consumer test harness & agent-first CLI:** `vein.test` (`test_deps` only) provides `Harness`, `with_app`, and dual-lane `TestExchange`; `vein-cli` provides fail-closed `std.cli` parsing with versioned `--json` envelopes.

## Quick Start

### Verify the workspace

```sh
./scripts/check.sh                       # Full gate: fmt, check, lint, dead, test, build, doctor, drift
./scripts/check.sh fast pkg/vein/http    # Inner loop: fmt-check + targeted blood test
```

### Build and run the reference app (`examples/notes-api`)

```sh
blood build --dev examples/notes-api -o /tmp/notes-api

/tmp/notes-api                           # TCP on :8080 (or pass --unix /tmp/notes.sock)
/tmp/notes-api --export-registry         # Emit @derive(std.Json) Registry
/tmp/notes-api --export-openapi          # Emit canonical OpenAPI 3.2.0 JSON
```

### Run `vein-cli`

```sh
blood build --dev cmd/vein-cli -o /tmp/vein

/tmp/vein new my-api --dry-run --json    # Preview minimal runnable HTTP scaffold
/tmp/vein doctor --strict --json         # Audit caps, lexicon, crypto/TLS, seeded prod tracers
/tmp/vein guide list                     # Offline single-screen framework guides
```

## Workspace Packages

| Package | Path | `caps` Ceiling | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | `SchemaIR`, `Context`, 13-variant `Error`, `@derive(std.Json)` `Registry`, `describe_json`, canonical `openapi_json` (`3.2.0`) |
| `vein.config` | `pkg/vein/config/` | `Env, Fs` | `VEIN_ENV` `.env`/TOML precedence over `pkg/config`, domain `Value` decoders, runtime configs & validation |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe JSONL (`<= 14 KiB`), `PrettyDev`, `AsyncSink`/`AsyncDrain`, `SinkState`, `Redactor`, `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `RequestIdPolicy`, `otel.Baggage`/`parse_tracestate`, `in_span*`, `ClientPropagator`, `new_tracer_state()`, `Tracer.Batch`/`BatchWithProbes`, OTLP helpers, `flush_traces_and_logs`, `MemoryCollector` |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `CompiledRoutes`, `AdapterExchangeCompiled`/`AdapterWorkerCompiled`, `ServerLifecycle` + 5-stage shutdown, `ProblemDetails`, RFC 10008 `QUERY`, `QueryHandleStore`, `QueryCache` |
| `vein.test` | `pkg/vein/test/` | full (`test_deps` only) | `Harness`, `Harness.Runtime`, `with_app`, `TestExchange`, `query()`, non-trapping `expect_*` |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Process, Clock` | Agent-first CLI (`deps: [vein.core]`) |
| `notes-api` | `examples/notes-api/` | full app ceiling | End-to-end reference app & drift-checked `registry.json`/`openapi.json` |

## CLI Reference (`vein-cli`)

All commands support `--json` (versioned `std.json.Writer` envelope) and are non-interactive by default.

| Command | Flags | Purpose |
|---|---|---|
| `vein new <name>` | `--dir <path>`, `--preset minimal\|production-proxy\|<git-url>`, `--dry-run`, `--diff`, `--force`, `--json` | Scaffold a runnable Vein HTTP workspace (`.env.example`, `.gitignore`, `vein.config`, `/healthz`, `/readyz`, `ServerLifecycle`, optional proxy/K8s/CI blueprints) |
| `vein map` | `--registry-json <path>`, `--filter <text>`, `--protocol <proto>`, `--json` | Dump routes, `SchemaIR`, and execution lanes from `registry.json` |
| `vein openapi` | `--registry-json <path>`, `--out <path>`, `--check`, `--dry-run`, `--json` | Export or drift-check OpenAPI `3.2.0` via `vein.core.openapi_json` |
| `vein doctor` | `--root <path>`, `--strict`, `--json` | Audit `blood-lint.json`, explicit `caps`, unaudited crypto/TLS/BLAKE3, `run_tls*`, raw `pkg/` output, seeded prod tracers, `.env` gitignore hygiene, unredacted config secrets, untraced `http.Client`, and wildcard CORS |
| `vein guide [topic]` | `list`, `core`, `config`, `auth`, `http-query`, `logging`, `tracing`, `middleware`, `testing`, `deploy`, `traps`, `--json` | Print concise offline guide cards |
| `vein completion [shell]` | `bash`, `zsh`, `fish`, `--json` | Generate shell completions |
| `vein db` | `--json` | Reserved stub for deferred `marrow.*` SQL stack |

Exit codes: `0` success / zero drift · `1` runtime / I/O error · `2` usage / drift / `--strict` failure · `3` refused without `--force`.

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 externally (Caddy, Envoy `v1.40+`, nginx) and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Do not depend on unaudited Blood crypto/TLS packages (`pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, or cryptographic `std.crypto.*` primitives). Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`. Enforced by `vein doctor --strict`.

## Documentation

| Document | Purpose |
|---|---|
| [PLAN.md](./PLAN.md) | Current architecture, module layout, runtime contracts, and risk register |
| [ROADMAP.md](./ROADMAP.md) | Official roadmap, milestone tracker, and exit gates |
| [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) | Core engineering principles & mandatory 9-point pre-change checklist |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | Settled Architecture Decision Records (`ADR-001`–`ADR-017`) |
| [docs/spike-notes.md](./docs/spike-notes.md) | Empirical Phase 0 Blood `v0.0.23` mechanics & constraints |
| [AGENTS.md](./AGENTS.md) | Contributor agent rules, package map, and finish-gate loop |
| [skills/vein/SKILL.md](./skills/vein/SKILL.md) | Compact consumer guide & "Write This / Not" cheat sheet |
| [.agents/skills/vein-dev/SKILL.md](./.agents/skills/vein-dev/SKILL.md) | Contributor runbook for modifying Vein itself |
