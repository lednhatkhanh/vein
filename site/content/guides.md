Focused, task-oriented guides for **Vein `v0.1.0`** on **Blood `v0.0.23`**. Every guide is also available offline via `vein guide <topic>` and as raw Markdown under `/docs/<slug>.md`.

## Getting Started & Architecture

- [Quickstart](/docs/quickstart) — scaffold with `vein new`, wire `ServiceRuntime`, run `./scripts/check.sh`.
- [Agent Setup & `SKILL.md`](/docs/agent-setup) — `blood map --sig 'vein.*'`, `/llms.txt`, `/llms-full.txt`, agent work-loop.
- [Architecture](/docs/architecture) — 6-package DAG, capability ceilings, `ADR-001`–`ADR-022`.

## Core, Config & Runtime

- [Core (`vein.core`)](/docs/core) — `caps: []`, `SchemaIR`, `Context`, 13-variant `Error`, `Violations`.
- [Config & `.env` (`vein.config`)](/docs/config) — `VEIN_ENV` precedence, `NonEmptySecret`, `explain_sources`.
- [Explicit Lanes & Shutdown](/docs/http-lanes) — `Inline` vs `Worker`, `ServiceRuntime`, 5-stage shutdown.

## HTTP, `QUERY`, Realtime & Contracts

- [RFC 10008 HTTP `QUERY`](/docs/http-query) — `RouteSpec.from_op`, `QueryCache`, header matrix, `POST` fallback.
- [OpenAPI `3.2.0`](/docs/openapi) — auto-extracted `{param}` & `query_params`, `vein openapi --check --json`.
- [Realtime SSE & WebSockets](/docs/realtime) — `SseHub`, RFC 6455 `WsHub`, `Origin` allowlists, `1001` drain.

## Security, Telemetry, Data & Tooling

- [Security Boundary & `ProxyAuth`](/docs/security) — all-4-hook auth, banned crypto/TLS, ASan/UBSan/fuzz.
- [Observability](/docs/observability) — CRI-safe JSONL, `AsyncDrain`, `Redactor`, W3C/OTLP tracing.
- [SQL App Pattern (`pkg/sql`)](/docs/data-sql) — `tasks-api` reference service, zero-SQL boundary in `vein.*`.
- [CLI & Testing](/docs/cli-testing) — `vein-cli`, `Harness`, typed JSON & live SSE/WS tests.
- [Performance & Benchmarks](/benchmarks) — 2×3 Go `net/http` & Rust Axum comparison.
