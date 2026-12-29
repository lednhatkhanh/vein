Most frameworks hide routing tables, thread pools, logging, and auth inside global singletons. Vein does the opposite: every piece sits in a small, explicit package you wire together with Blood's `provide` blocks.

## Request Pipeline at a Glance

```mermaid
flowchart LR
    proxy["Reverse Proxy (TLS)"] --> srv["ServiceRuntime"]
    srv --> routes["CompiledRoutes (.Inline / .Worker)"]
    routes --> auth["AuthLayer + CSRF"]
    auth --> handler["Your Dispatcher"]
    handler --> res["Response (nosniff, trace, RFC 9457)"]
```

1. **External reverse proxy** (Caddy, Envoy, or nginx) terminates TLS, HTTP/2, and HTTP/3, forwarding HTTP/1.1 to Vein over loopback TCP or a Unix socket.
2. **`ServiceRuntime`** loads config, installs signal handling, exposes `/healthz` and `/readyz`, and manages 5-stage graceful shutdown.
3. **`CompiledRoutes`** routes fast non-blocking requests to the `.Inline` lane (probes, SSE, WebSockets) and blocking work to a bounded `.Worker` pool with `503 + Retry-After` backpressure.
4. **`AuthLayer`** checks CSRF (even on `.Public` routes) and authenticates requests across **all four** ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`).
5. **Your `Dispatcher`** runs typed extractors, validation, caching, and business logic — returning normal HTTP responses or typed `vein.core.Error` values mapped automatically to RFC 9457 JSON.

## How Vein Packages Fit Together

```mermaid
flowchart TD
    core["vein.core (caps: [])"]
    config["vein.config (Env, Fs)"]
    log["vein.log (Stdio, Fs, Env, Clock, Scheduler)"]
    trace["vein.trace (Clock, Random, Env)"]
    http["vein.http (web, lanes, QUERY, realtime, OTLP, AuthLayer)"]
    auth["vein.auth (opt-in sessions & JWTs)"]
    test["vein.test (test_deps only)"]
    cli["vein-cli (Fs, Env, Stdio, Clock)"]

    core --> config
    core --> log
    core --> trace
    log --> http
    trace --> http
    http --> auth
    http --> test
    core --> cli
```

## Why Explicit Capabilities Matter

Blood tracks side effects in every package manifest (`package.blood`). In practice, that gives your team real guardrails:

- **`vein.core` has `caps: []`.** Your schema definitions, error types, and OpenAPI exporter can never read files, touch the network, or leak environment variables.
- **No database lock-in.** Vein ships zero SQL or Redis dependencies. Wire Blood's `pkg/sql` (`sql.sqlite` or `sql.pg`) — or any client you prefer — behind your own `shareable service`.
- **Opt-in heavy pieces.** Don't need in-app passwords or JWTs? Don't depend on `vein.auth`. Don't export OTLP traces? `svc.serve()` doesn't ask for `http.Client.Host` or spawn a background exporter.
- **Inspectable by humans and AI agents.** Because there are no hidden middleware registries or reflection magic, `blood map --sig 'vein.*'` shows the exact capabilities and error types of every function.

## What Vein Intentionally Leaves Outside

| Responsibility | Where It Lives |
|---|---|
| TLS, HTTP/2, HTTP/3, edge rate limiting | Reverse proxy (Caddy, Envoy, nginx) |
| SQL schemas, migrations, ORM/querying | Your app via Blood's `pkg/sql` (see [Databases](/docs/data-sql)) |
| Session & user database tables | Your app behind the 1-method `vein.auth.SessionResolver` |
| Secrets storage | Environment / secret manager read via `vein.config.env_secret` |

## Related Guides

- [Packages](/packages) — choose which Vein packages to add to `package.blood`
- [Routing, Lanes & Shutdown](/docs/http-lanes) — deeper dive into `.Inline`, `.Worker`, and draining
- [Production Security & Proxies](/docs/security) — reverse proxy setup and deployment defaults
