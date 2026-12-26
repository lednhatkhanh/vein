# Vein

Agent-first, human-ergonomic backend framework for Blood `v0.0.23`.

This site is a minimal **Vein + htmx** skeleton (`ADR-020`) powered by pure Blood (`vein.http`, `md`, `html`, and `http.serve_file`). Full documentation guides, syntax highlighting, Mermaid SVGs, fuzzy search, and interactive RFC 10008 `QUERY` / SSE demos will land in `P3-15`–`P3-16` before tagging `v0.1.0`.

## Machine-Readable Endpoints

- [Raw Markdown](/index.md) — or send `Accept: text/markdown` to `/`
- [LLM Index (`/llms.txt`)](/llms.txt) — concise index for coding agents
- [Health Check](/healthz) and [Readiness Check](/readyz)

## Dual Hosting Modes

Run live behind Caddy for `hx-boost` fragments, `Accept: text/markdown`, and realtime demos, or export a static bundle with `vein-docs --export-static dist/`.
