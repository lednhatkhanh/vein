# Vein

**Agent-first, human-ergonomic** backend framework for **Blood `v0.0.23`** (`#d1b78d0b`, store vintage `#ce5d0f30`) with explicit capability ceilings, RFC 10008 HTTP `QUERY`, first-class Server-Sent Events & RFC 6455 WebSockets, single-source OpenAPI `3.2.0`, CRI-safe structured logging, W3C/OTLP tracing, and built-in 5-stage graceful shutdown.

**Status:** **`v0.1.0` Pre-Release (`M3.6` Docs Site In Progress)** — Phase 0 (`M0`: `6/6`), Phase 1 (`M1.1`–`M1.8`: `34/34`), Phase 2 (`M2.1`–`M2.2`: `6/6`), Phase 3 (`M3.1`–`M3.5`: `13/13`), and `M3.6` `P3-14` (`site/` Vein + htmx skeleton, `ADR-020`) complete · `78/78` tests passing (incl. adversarial security & VM fuzz) · `0` lint findings · `0` dead definitions · Holding `v0.1.0` tag until full docs (`P3-15`–`P3-16`) land; Phase 4 (`vein.grpc`, `vein.gql`) & `marrow.*` / Redis are post-`v0.1.0` (`v0.2+`; see [ROADMAP.md](./ROADMAP.md)).

## Key Capabilities

- **Agent-first, human-second ergonomics (`ADR-019`):** strict explicit-over-implicit internals (`caps`, lane/body budgets, linear handle teardown) paired with one canonical, statically inspectable (`blood map --sig 'vein.*'`), low-ceremony consumer API per task — zero hidden magic, zero reflection, zero speculative `v0.2+` dead weight.
- **Pure, SQL-free core (`vein.core`):** `caps: []`, `deps: []`, 13-variant `Error`, explicit `Context` correlation envelope, and `@derive(std.Json)` `Registry` exporting single-source OpenAPI `3.2.0` / JSON Schema `2020-12`.
- **Dual-service HTTP runtime (`vein.http`):** `http.Exchange` inline lane for pure/probe/realtime routes + `shareable http.WorkerHandler` worker lane backed by `http.WorkerPool` and `http.OffloadGate` (`503` + `Retry-After` on overload).
- **First-class Realtime HTTP — SSE & WebSockets (`vein.http`, `ADR-017`):**
  - **Server-Sent Events (`OpKind.Stream`):** `GET` and RFC 10008 `QUERY` -> `text/event-stream`, `Last-Event-ID`, `SseStart` + `sse_json_frame`, `http.SseHub` pub/sub with automatic `on_close` `unsubscribe_all`, OpenAPI `3.2.0` `itemSchema`, and zero-payload `sse.close` telemetry.
  - **RFC 6455 WebSockets (`OpKind.BidiStream`):** inline `101` upgrade (OpenAPI `3.2.0` `101` export), mandatory non-wildcard `Origin` allowlist, subprotocol negotiation, bounded connection permits, linear `DetachedConn`/`Duplex` frame loop (client masking `1002`, message size `1009`, UTF-8 `1007`, Ping/Pong/idle timeouts), refcounted `WsSender`, HashDoS-safe `WsHub`, and `1001 Going Away` shutdown drain.
- **First-class RFC 10008 HTTP `QUERY`:** no-sniff `Content-Type` (`400`), RFC 9651 `Accept-Query` (`415`/`OPTIONS`/`HEAD`), `Accept` negotiation (`406`), `Vary: Accept`, weak/list `If-None-Match` (`304`), default `Cache-Control: private`, `scope_key`-isolated SipHash `QueryCache.get_or_compute`, `RouteSpec.from_op`/`verify_registry_routes`, and opt-in `POST` fallback (`classify_route_id` + RFC 9745 `Deprecation: @<epoch>` + `Sunset`).
- **Zero-closure `ServiceRuntime` & all-ingress `ProxyAuth`:** `ServiceRuntime.{init, Runtime, serve, release}` collapses `main.blood` to ~20 lines with `--export-registry`/`--export-openapi`, full `.env`/`VEIN_HOST`/CORS/propagation forwarding, active `AsyncDrain` pumping, optional OTLP export, and ordered shutdown flush. `ProxyAuth` guards all 4 `Dispatcher` ingress hooks (`inline`, `worker`, `sse`, `ws_upgrade`) with zero unaudited crypto.
- **Built-in 5-stage graceful shutdown (`ADR-006`):** `shareable service ServerLifecycle` (`/readyz` -> `503`), signal masking before worker spawn, optional `pre_stop_ms`, `BoundServer` HTTP/SSE drain (`drain_ms`), WebSocket `1001 Going Away` drain, safe Unix `.sock` cleanup, and ordered `on_shutdown` OTLP -> async-log flush.
- **Config & end-to-end observability (`vein.config`, `vein.log`, `vein.trace`):** `VEIN_ENV` `.env`/TOML precedence with secret-safe decoders (`NonEmptySecret`, `DurationMs`, `ByteSize`), CRI-safe `<= 14 KiB` JSONL + `PrettyDev`, priority-drop `AsyncSink`/`AsyncDrain`, ECMA-48 CSI/C1/`U+2028` `Redactor`, `AccessRecord` (`2xx` probe demotion), `RequestIdPolicy`, W3C `traceparent`/`tracestate`/allowlisted `baggage`, and CSPRNG `Tracer.BatchWithProbes`.
- **Test harness & agent-first CLI (`vein.test`, `vein-cli`):** socket-free `Harness` + `with_app` (both `Inline` and `Worker` lanes), loopback TCP/Unix SSE & WS test clients (`open_sse_*`, `connect_ws_*`), and fail-closed `std.cli` subcommands with versioned `--json` envelopes.

## Quick Start

### Verify the workspace

```sh
./scripts/check.sh                       # Full gate: fmt, check, lint, dead, test, build, doctor, drift
./scripts/check.sh fast pkg/vein/http    # Inner loop: fmt-check + targeted blood test
```

### Build and run the reference apps (`examples/`)

```sh
# 1. HTTP + RFC 10008 QUERY + QueryCache + trace chain reference app
blood build --dev examples/notes-api -o /tmp/notes-api
/tmp/notes-api                           # TCP on :8080 (or pass --unix /tmp/notes.sock)
/tmp/notes-api --export-openapi          # Emit canonical OpenAPI 3.2.0 JSON

# 2. Realtime SSE (GET + QUERY) + RFC 6455 WebSocket WsHub reference app
blood build --dev examples/realtime-chat -o /tmp/realtime-chat
/tmp/realtime-chat                       # TCP on :8081 (or pass --unix /tmp/chat.sock)
/tmp/realtime-chat --export-openapi      # Emit OpenAPI 3.2.0 with SSE itemSchema & WS 101

# 3. Authenticated pkg/sql (sql.sqlite) CRUD + ProxyAuth + scopes + OpenAPI {id} reference app
blood build --dev examples/tasks-api -o /tmp/tasks-api
TASKS_DB_PATH=/tmp/tasks.db /tmp/tasks-api
/tmp/tasks-api --export-openapi          # Emit OpenAPI 3.2.0 with {id} path & query params
```

### Run `vein-cli`

```sh
blood build --dev cmd/vein-cli -o /tmp/vein

/tmp/vein new my-api --dry-run --json    # Preview runnable HTTP scaffold
/tmp/vein doctor --strict --json         # Audit caps, lexicon, crypto/TLS, seeded prod tracers, origins
/tmp/vein guide list                     # Offline single-screen framework guides
```

## Workspace Packages

| Package | Path | `caps` Ceiling | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | `SchemaIR`, `Context`, 13-variant `Error`, `@derive(std.Json)` `Registry`, `describe_json`, `openapi_json` (`3.2.0`) |
| `vein.config` | `pkg/vein/config/` | `Env, Fs` | `VEIN_ENV` `.env`/TOML precedence over `pkg/config`, domain `Value` decoders, `RuntimeConfig` & validation |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe JSONL (`<= 14 KiB`), `PrettyDev`, `AsyncSink`/`AsyncDrain`, `SinkState`, `Redactor`, `VEIN_LOG`/`BLOOD_LOG`, `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `RequestIdPolicy`, `otel.Baggage`/`parse_tracestate`, `in_span*`, `ClientPropagator`, `new_prod_tracer_state()`, `Tracer.Batch*`, OTLP helpers, `flush_traces_and_logs` |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `CompiledRoutes`, `AdapterExchangeCompiled`/`AdapterWorkerCompiled`, `ServerLifecycle` + 5-stage shutdown, `ProblemDetails`, RFC 10008 `QUERY` + `QueryCache`, SSE (`SseStart`, `RealtimeHandle`) & RFC 6455 WebSockets (`WsOptions`, `WsSender`, `WsHub`) |
| `vein.test` | `pkg/vein/test/` | full (`test_deps` only) | `Harness`, `Harness.Runtime`, `with_app`, `TestExchange`, `query()`, loopback SSE/WS (`open_sse_*`, `connect_ws_*`), non-trapping `expect_*` |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Process, Clock` | Agent-first CLI (`deps: [vein.core]`) |
| `notes-api` | `examples/notes-api/` | full app ceiling | HTTP + RFC 10008 `QUERY` reference app & drift-checked `registry.json`/`openapi.json` |
| `realtime-chat` | `examples/realtime-chat/` | full app ceiling | SSE (`GET` + `QUERY`) + WebSocket `WsHub` fan-out & `SIGTERM` `1001` drain reference app |
| `tasks-api` | `examples/tasks-api/` | full app ceiling | Authenticated `pkg/sql` (`sql.sqlite`) CRUD + `ProxyAuth` + scopes + `QueryCache` + OpenAPI `{id}`/`query_params` reference app |
| `vein-docs` | `site/` | full app ceiling | Dogfooded Vein + htmx docs site skeleton (`md`, `html`, `Accept: text/markdown`, `/llms.txt`, `--export-static`) |

## CLI Reference (`vein-cli`)

All commands support `--json` (versioned `std.json.Writer` envelope) and are non-interactive by default.

| Command | Flags | Purpose |
|---|---|---|
| `vein new <name>` | `--dir <path>`, `--preset minimal\|production-proxy\|<git-url>`, `--dry-run`, `--diff`, `--force`, `--json` | Scaffold a standalone `.Git` Vein HTTP app (`toolchain: "0.0.23"`, `schema.blood` + `RouteSpec.from_op`, `ServiceRuntime`, `.env.example`, `.gitignore`, optional `deploy/Caddyfile` drift-checked against `templates/production-proxy/Caddyfile`) |
| `vein map` | `--registry-json <path>`, `--filter <text>`, `--json` | Dump routes, `SchemaIR`, and execution lanes from `registry.json` |
| `vein openapi` | `--registry-json <path>`, `--out <path>`, `--check`, `--dry-run`, `--json` | Export or drift-check OpenAPI `3.2.0` via `vein.core.openapi_json` |
| `vein doctor` | `--root <path>`, `--strict`, `--json` | Audit `blood-lint.json`, explicit `caps`, unaudited crypto/TLS/BLAKE3, `run_tls*`, raw `pkg/` output, seeded prod tracers, `.env` gitignore hygiene, unredacted definite secrets, and wildcard CORS/WS origins (`untraced_http_client` & broad `*token*` emit warnings) |
| `vein guide [topic]` | `list`, `core`, `config`, `auth`, `db`, `http-query`, `realtime`, `logging`, `tracing`, `middleware`, `testing`, `deploy`, `traps`, `--json` | Print concise offline guide cards |
| `vein completion [shell]` | `bash`, `zsh`, `fish`, `--json` | Generate shell completions |
| `vein --version` | — | Print CLI version (`0.1.0`) |

Exit codes: `0` success / zero drift · `1` runtime / I/O error · `2` usage / drift / `--strict` failure · `3` refused without `--force`.

## Performance Highlights (`v0.1.0`)

Measured on Apple M5 Pro (`arm64`, 18 cores, 48 GiB, `c=16`, loopback HTTP/1.1 keep-alive, zero Vein safety shortcuts disabled; full methodology and caveats in [docs/benchmarks.md](./docs/benchmarks.md)):

| Workload | Vein (`--release --opt 3`) | Go `net/http` (`1.27.5`) | Rust Axum (`0.8.9`) |
|---|---:|---:|---:|
| `GET /ping` (RPS) | **107,262** | 67,973 | 89,832 |
| `POST /items/{id}` (RPS) | 64,342 | 59,027 | **76,604** |
| `QUERY /search` hit (RPS) | 60,237 | 56,718 | **78,004** |
| `QUERY /search` miss (RPS) | 59,764 | 48,669 | **73,964** |
| RSS (MiB) | 11.1 | 23.4 | **9.8** |

## Security Boundary

Terminate TLS + HTTP/2/HTTP/3 (and edge JWT/`forward_auth`) externally at Caddy, Envoy `v1.40+`, or nginx, and forward HTTP/1.1 over local TCP or `BoundServer.bind_unix`. Do not depend on unaudited Blood crypto/TLS packages (`pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, or cryptographic `std.crypto.*` primitives). Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`. Enforced by `vein doctor --strict` and verified by `./scripts/security-check.sh` (see [SECURITY.md](./SECURITY.md)).

## Documentation

| Document | Purpose |
|---|---|
| [ROADMAP.md](./ROADMAP.md) | Official roadmap, milestone tracker, and `v0.1.0` exit gates |
| [PLAN.md](./PLAN.md) | Architecture reference, runtime dataflow, and risk register |
| [SECURITY.md](./SECURITY.md) | Security boundary, threat model, mitigations, and reporting |
| [docs/benchmarks.md](./docs/benchmarks.md) | Reproducible 2×3 cross-framework benchmarks & methodology |
| [CHANGELOG.md](./CHANGELOG.md) | Release notes for `v0.1.0` |
| [LICENSE](./LICENSE) | MIT License |
| [docs/PHILOSOPHY.md](./docs/PHILOSOPHY.md) | 7 core engineering principles & mandatory 10-point pre-change checklist |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | Settled Architecture Decision Records (`ADR-001`–`ADR-020`) |
| [docs/spike-notes.md](./docs/spike-notes.md) | Empirical Phase 0 Blood `v0.0.23` mechanics & constraints |
| [AGENTS.md](./AGENTS.md) | Contributor agent rules and finish-gate work-loop |
| [skills/vein/SKILL.md](./skills/vein/SKILL.md) | Compact agent/consumer guide & "Write This / Not" cheat sheet |
| [.agents/skills/vein-dev/SKILL.md](./.agents/skills/vein-dev/SKILL.md) | Contributor runbook for modifying Vein itself |
