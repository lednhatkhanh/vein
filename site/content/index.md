# Vein

> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.30`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Build fast, explicit backend services in **Blood `v0.0.30`** without hidden globals, silent magic, or guesswork.

Vein gives you **RFC 10008 HTTP `QUERY`** with multi-pod caching, everyday **forms / params / conditional `ETag`/`304` / static files**, **framework-owned `/healthz` & `/readyz` probes**, **Server-Sent Events & WebSockets**, **OpenAPI `3.2.0`**, **all-ingress Auth & CSRF**, **redacted structured logs**, **opt-in OTLP tracing**, and **5-stage graceful shutdown** — all under explicit Blood capability ceilings.

**Current release:** `v0.5.0` · MIT License · terminate TLS & edge JWT externally (Caddy, Envoy `v1.40+`, nginx).

## Start Here

- [Quickstart](/docs/quickstart) — build and run a Vein `v0.5.0` API in five minutes
- [What's New & Upgrading](/docs/upgrading) — `v0.5.0` highlights and Before/After migration guide
- [How Vein Works](/docs/architecture) — request lifecycle, packages, and explicit capabilities
- [AI Agents & `SKILL.md`](/docs/agent-setup) — give coding agents live Vein signatures and `/llms.txt`

## Core Guides

- [Forms, Params & Static Files](/docs/web) · [RFC 10008 HTTP `QUERY`](/docs/http-query) · [OpenAPI `3.2.0`](/docs/openapi)
- [SSE & WebSockets](/docs/realtime) · [Auth, Sessions & JWTs](/docs/auth) · [Production Security & Proxies](/docs/security)
- [Logging & OTLP Tracing](/docs/observability) · [Databases (`pkg/sql`)](/docs/data-sql) · [Testing & `vein-cli`](/docs/cli-testing)
- [All Guides](/guides) · [Packages](/packages) · [Benchmarks](/benchmarks) · [Raw Markdown](/index.md) · [`/llms.txt`](/llms.txt) · [`/llms-full.txt`](/llms-full.txt)

## Performance Snapshot (`v0.3.0` · Blood `0.0.26`)

Apple M5 Pro (`arm64`, 18 cores, 48 GiB, `c=16`, loopback HTTP/1.1 keep-alive, `VEIN_LOG=error`, zero safety shortcuts disabled):

- **`GET /ping` (Inline):** `103,229` RPS (`0.117 ms` p50, `0.499 ms` p99) vs Go `net/http` `65,802` / Rust Axum `91,309`
- **`POST /items/{id}`:** `60,230` RPS (`0.651 ms` p99) vs Go `56,378` / Axum `78,530`
- **`QUERY /search` hit / miss:** `59,125` / `57,409` RPS vs Go `56,639` / `50,696` / Axum `73,433` / `72,198`
- **RSS:** `6.2 MiB` (vs Go `24.4 MiB`, Axum `9.6 MiB`)

See the full 12-row matrix and methodology at [Benchmarks](/benchmarks).
