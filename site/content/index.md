# Vein

> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.23`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Build fast, explicit backend services in **Blood `v0.0.23`** without hidden globals, silent magic, or guesswork.

Vein gives you **RFC 10008 HTTP `QUERY`** with multi-pod caching, everyday **forms / params / static files**, **Server-Sent Events & WebSockets**, **OpenAPI `3.2.0`**, **all-ingress Auth & CSRF**, **redacted structured logs**, **opt-in OTLP tracing**, and **5-stage graceful shutdown** — all under explicit Blood capability ceilings.

**Current release:** `v0.2.0` · MIT License · terminate TLS & edge JWT externally (Caddy, Envoy `v1.40+`, nginx).

## Start Here

- [Quickstart](/docs/quickstart) — build and run a Vein `v0.2.0` API in five minutes
- [What's New & Upgrading](/docs/upgrading) — `v0.2.0` highlights and Before/After migration guide
- [How Vein Works](/docs/architecture) — request lifecycle, packages, and explicit capabilities
- [AI Agents & `SKILL.md`](/docs/agent-setup) — give coding agents live Vein signatures and `/llms.txt`

## Core Guides

- [Forms, Params & Static Files](/docs/web) · [RFC 10008 HTTP `QUERY`](/docs/http-query) · [OpenAPI `3.2.0`](/docs/openapi)
- [SSE & WebSockets](/docs/realtime) · [Auth, Sessions & JWTs](/docs/auth) · [Production Security & Proxies](/docs/security)
- [Logging & OTLP Tracing](/docs/observability) · [Databases (`pkg/sql`)](/docs/data-sql) · [Testing & `vein-cli`](/docs/cli-testing)
- [All Guides](/guides) · [Packages](/packages) · [Benchmarks](/benchmarks) · [Raw Markdown](/index.md) · [`/llms.txt`](/llms.txt) · [`/llms-full.txt`](/llms-full.txt)

## Performance Snapshot (`v0.2.0-dev` baseline)

Apple M5 Pro (`arm64`, 18 cores, 48 GiB, `c=16`, loopback HTTP/1.1 keep-alive, `VEIN_LOG=error`, zero safety shortcuts disabled):

- **`GET /ping` (Inline):** `92,585` RPS (`0.133 ms` p50, `0.572 ms` p99) vs Go `net/http` `64,689` / Rust Axum `87,243`
- **`POST /items/{id}`:** `57,796` RPS (`0.711 ms` p99) vs Go `54,877` / Axum `73,009`
- **`QUERY /search` hit / miss:** `57,394` / `58,414` RPS vs Go `52,988` / `47,255` / Axum `64,311` / `71,774`
- **RSS:** `6.6 MiB` (vs Go `23.0 MiB`, Axum `9.3 MiB`)

See the full 12-row matrix and methodology at [Benchmarks](/benchmarks).
