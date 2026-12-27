Vein follows a strict bottom-up dependency DAG with explicit capability ceilings (`caps`) on every `package.blood` and deduplicated transitive `grants` in `workspace.blood`.

## Bottom-Up DAG (`vein.auth` Opt-In)

```mermaid
flowchart TD
    core["vein.core (caps: [])"]
    config["vein.config (Env, Fs)"]
    log["vein.log (Stdio, Fs, Env, Clock, Scheduler)"]
    trace["vein.trace (W3C + opt-in OTLP)"]
    http["vein.http (routes, lanes, web, QUERY, realtime, AuthLayer)"]
    auth["vein.auth (opt-in quarantined, ADR-023/024)"]
    test["vein.test (test_deps only)"]
    cli["vein-cli (cmd/vein-cli)"]
    docs["vein-docs (site/ — ADR-022)"]

    core --> config
    core --> log
    log --> trace
    trace --> http
    http --> auth
    http --> test
    core --> cli
    http --> docs
```

## `workspace.blood` (Real Manifest)

```blood
Workspace {
    toolchain: "0.0.23"
    members: ["pkg/vein/*", "cmd/*", "examples/*", "benchmarks/vein", "site"]
    grants: [
        Grant { via: ["http", "schedule"], caps: [.Clock] }
        Grant { via: ["http", "tls"], caps: [.Fs] }
        Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }
        Grant { via: ["sql.sqlite", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
    ]
}
```

## Key ADRs (`docs/DECISIONS.md`)

| ADR | Summary |
|---|---|
| `ADR-001`–`002` | Latest Blood, OpenAPI `3.2.0`-only, pure `caps: []` `vein.core`, zero SQL/Redis deps in `vein.*` (enforced by `vein doctor --strict`) |
| `ADR-006` | Built-in 5-stage graceful shutdown & `shareable service ServerLifecycle` |
| `ADR-008` | RFC 10008 HTTP `QUERY` security & `Cache-Control: private` defaults |
| `ADR-009` | External TLS termination & banned unaudited crypto/TLS packages |
| `ADR-015` | Pragmatic standards-first & Blood stdlib alignment |
| `ADR-016` | `vein.config`, cloud-agnostic async CRI logs & OTLP export |
| `ADR-017` | First-class SSE & RFC 6455 WebSockets in `vein.http` |
| `ADR-018`–`019` | `v0.1.0` scope, agent-first ergonomics, `ServiceRuntime`, all-4-hook `ProxyAuth`, zero-bloat pruning |
| `ADR-020` | Superseded by `ADR-022` (original `Vein + htmx` docs site design) |
| `ADR-021` | Framework-owned `OPTIONS` discovery & CORS preflight handling |
| `ADR-022` | Static-first GitHub Pages docs site (`site/`) with `pkg/mermaid` & unified client search |
| `ADR-023` | Pluggable crypto-free core auth seams (`AuthLayer`, `Authenticator`, cookies/CSRF) & quarantined opt-in `vein.auth` |
| `ADR-024` | Framework boundary, opt-in OTLP, pod-local `QueryCache` / cross-pod `Xxh64` `ETag`, standard-web helpers, pre-`.Public` CSRF, and schema-less `vein.auth` |
