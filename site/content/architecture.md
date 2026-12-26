Vein follows a strict bottom-up dependency DAG with explicit capability ceilings (`caps`) on every `package.blood` and deduplicated transitive `grants` in `workspace.blood`.

## 6-Package Bottom-Up DAG

```text
vein.core [caps: [], deps: []]
   ├── vein.config [caps: Env, Fs]
   └── vein.log    [caps: Stdio, Fs, Env, Clock, Scheduler]
          └── vein.trace [caps: Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler]
                 └── vein.http  [caps: Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler]
                        └── vein.test [test_deps only]

vein-cli  [deps: vein.core]
vein-docs [site/ — dogfooded Vein + htmx + md + html, ADR-020]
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
| `ADR-001`–`002` | Latest Blood, OpenAPI `3.2.0`-only, pure `caps: []` `vein.core`, zero SQL deps in `vein.*` |
| `ADR-006` | Built-in 5-stage graceful shutdown & `shareable service ServerLifecycle` |
| `ADR-008` | RFC 10008 HTTP `QUERY` security & `Cache-Control: private` defaults |
| `ADR-009` | External TLS termination & banned unaudited crypto/TLS packages |
| `ADR-015` | Pragmatic standards-first & Blood stdlib alignment |
| `ADR-016` | `vein.config`, cloud-agnostic async CRI logs & OTLP export |
| `ADR-017` | First-class SSE & RFC 6455 WebSockets in `vein.http` |
| `ADR-018`–`019` | `v0.1.0` scope, agent-first ergonomics, `ServiceRuntime`, all-4-hook `ProxyAuth`, zero-bloat pruning |
| `ADR-020` | Pure-Blood Vein + htmx docs site (`site/`) with `--export-static` & `/llms.txt` |
