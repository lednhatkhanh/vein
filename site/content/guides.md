Focused, task-oriented guides for **Vein `v0.4.0`** on **Blood `v0.0.28`**. Every guide is also available as raw Markdown under `/docs/<slug>.md`, and core topics are mirrored offline via `vein guide <topic>`.

## Getting Started

- [Quickstart](/docs/quickstart) — scaffold a service with `vein new`, wire `ServiceRuntime`, and run it in five minutes
- [What's New & Upgrading](/docs/upgrading) — `v0.4.0` highlights and Before/After migration checklist
- [How Vein Works](/docs/architecture) — request pipeline, packages, and why explicit Blood capabilities matter
- [AI Agents & `SKILL.md`](/docs/agent-setup) — live signatures, `/llms.txt`, and deterministic agent workflows

## Core & Configuration

- [Schemas, Errors & Context](/docs/core) — `Registry`, `add_probes`, `Violations`, and RFC 9457 errors
- [Config & Secrets](/docs/config) — `.env` / TOML / env precedence, `env_secret`, and built-in decoders

## HTTP, Web & `QUERY`

- [Routing, Lanes & Shutdown](/docs/http-lanes) — `.Inline` vs `.Worker`, `routes_from_registry`, and 5-stage shutdown
- [Forms, Params & Static Files](/docs/web) — `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`, and `http.serve_file`
- [RFC 10008 HTTP `QUERY`](/docs/http-query) — multi-pod `Xxh64` `ETag`s, pod-local `QueryCache`, binary bodies, and `POST` fallback
- [OpenAPI `3.2.0`](/docs/openapi) — typed `ParamDef` params, `QUERY`, forms, SSE, WebSockets, and CI drift checks

## Realtime

- [SSE & WebSockets](/docs/realtime) — SSE on `GET`/`QUERY`, `SseHub`, `WsHub`, `Origin` allowlists, and `1001` drain

## Security & Auth

- [Auth, Sessions & JWTs](/docs/auth) — `AuthLayer`, `ProxyAuth`, schema-less `SessionResolver`, passwords, CSRF, and JWTs
- [Production Security & Proxies](/docs/security) — Caddy TLS termination, Kubernetes defaults, and `vein doctor --strict`

## Observability, Data & Tooling

- [Logging & OTLP Tracing](/docs/observability) — redacted JSONL logs, `in_span`, `ClientPropagator`, and opt-in OTLP
- [Databases (`pkg/sql`)](/docs/data-sql) — SQLite & PostgreSQL behind an app-owned `shareable service`
- [Testing & `vein-cli`](/docs/cli-testing) — zero-sleep `Harness`, `StaticAuth`, live SSE/WS tests, and CLI reference
- [Performance & Benchmarks](/benchmarks) — 2×3 comparison against Go `net/http` and Rust Axum
