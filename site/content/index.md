# Vein

**Agent-first, human-ergonomic** backend framework for **Blood `v0.0.23`** (`#d1b78d0b`, store vintage `#ce5d0f30`) with explicit capability ceilings, RFC 10008 HTTP `QUERY`, first-class Server-Sent Events & RFC 6455 WebSockets, OpenAPI `3.2.0`, CRI-safe structured logging, W3C tracing with opt-in OTLP, and built-in 5-stage graceful shutdown.

**Status:** `v0.2.0` (Unreleased) · MIT License · terminate TLS & edge JWT externally (Caddy, Envoy `v1.40+`, nginx).

## Navigation

- [Quickstart](/docs/quickstart) · [Agent Setup & SKILL.md](/docs/agent-setup) · [Architecture](/docs/architecture)
- [RFC 10008 HTTP `QUERY`](/docs/http-query) · [Realtime SSE & WebSockets](/docs/realtime) · [OpenAPI `3.2.0`](/docs/openapi)
- [Security Boundary & `ProxyAuth`](/docs/security) · [Observability](/docs/observability) · [Performance & Benchmarks](/benchmarks)
- [Guides](/guides) · [Packages](/packages) · [Raw Markdown](/index.md) · [`/llms.txt`](/llms.txt) · [`/llms-full.txt`](/llms-full.txt)

## Performance Snapshot (`v0.2.0-dev` baseline)

Apple M5 Pro (`arm64`, 18 cores, 48 GiB, `c=16`, loopback HTTP/1.1 keep-alive, `VEIN_LOG=error`, zero safety shortcuts disabled):

- **`GET /ping` (Inline):** `92,585` RPS (`0.133 ms` p50, `0.572 ms` p99) vs Go `net/http` `64,689` / Rust Axum `87,243`
- **`POST /items/{id}`:** `57,796` RPS (`0.711 ms` p99) vs Go `54,877` / Axum `73,009`
- **`QUERY /search` hit / miss:** `57,394` / `58,414` RPS vs Go `52,988` / `47,255` / Axum `64,311` / `71,774`
- **RSS:** `6.6 MiB` (vs Go `23.0 MiB`, Axum `9.3 MiB`)

See full methodology and 12-row matrix at [Benchmarks](/benchmarks).
