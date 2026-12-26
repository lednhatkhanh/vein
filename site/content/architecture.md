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

## Architectural Boundaries

1. **Zero-cap pure core (`ADR-002`):** `vein.core` declares `caps: []` and `deps: []` (`verify` in `test_deps` only). Zero SQL or Redis dependencies exist anywhere inside `vein.*`.
2. **Track latest Blood (`ADR-001`):** Zero backward-compatibility shims; refactor call sites directly; OpenAPI `3.2.0`-only.
3. **Pragmatic standards-first (`ADR-015`):** Follow Blood `std` and first-party `pkg/*` first, adopting RFC 9110/9111/10008/9457/9651/9745/7493/6455, WHATWG SSE, OpenAPI `3.2.0`, W3C Trace Context/Baggage, OTel SDK, and CRI.
4. **Never trade correctness for speed:** Optimize via zero-RC buffers, static dispatch, `CompiledRoutes`, and `OffloadGate` — never by disabling validation, `scope_key`, `Origin` allowlists, or telemetry.
5. **External TLS & edge auth (`ADR-009`):** Terminate TLS + HTTP/2/HTTP/3 and JWT/`forward_auth` at Caddy, Envoy `v1.40+`, or nginx.
6. **Built-in 5-stage graceful shutdown (`ADR-006`, `ADR-017`):** Owned by `vein.http.ServerLifecycle`.
7. **Dogfooded docs outside `pkg/vein/*` (`ADR-020`):** `site/` depends on `md` and `html` without adding any docs bloat to framework packages.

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
