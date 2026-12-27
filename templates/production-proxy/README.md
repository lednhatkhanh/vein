# `production-proxy` Blueprint

Vein terminates TLS and HTTP/2/HTTP/3 externally at a reverse proxy and forwards HTTP/1.1 over loopback TCP or a Unix domain socket (`VEIN_UNIX_SOCKET`).

Included reference configs:
- `Caddyfile` — Caddy TLS/H2/H3 edge forwarding `X-Request-Id`, `traceparent`, `tracestate`, and `baggage`, stripping untrusted incoming `X-Auth-*` and `X-Vein-Proxy-Secret` headers, with `flush_interval -1` for SSE, native WebSocket proxying, commented `forward_auth` forwarding `X-Auth-Subject`, `X-Auth-Scopes`, `X-Auth-Tenant`, and `X-Vein-Proxy-Secret` into `AuthLayer` + `ProxyAuth`, and a commented `/login` rate-limit snippet. This is the single file emitted as `deploy/Caddyfile` by `vein new --preset production-proxy`.
- `envoy.yaml` — Envoy `v1.40+` HTTP/1.1 upstream cluster supporting RFC 10008 `QUERY`, WebSocket `upgrade_configs`, unbuffered `/events` + `/ws` streaming routes (`timeout: 0s`), and a commented `envoy.filters.http.jwt_authn` filter snippet.
- `nginx.conf` — nginx edge config with WebSocket `Upgrade`/`Connection` map and SSE `proxy_buffering off` / `X-Accel-Buffering: no` (**note:** nginx versions without native RFC 10008 `QUERY` support may reject/buffer `QUERY`; enable opt-in `compat_post_fallback: true` only when behind older nginx).
- `k8s-deployment.yaml` — optional static Kubernetes `Deployment` with hardened `securityContext` (non-root, read-only rootfs, drop `ALL`), `resources` (`100m/128Mi` requests, `500m/256Mi` limits), `startupProbe` (`GET /healthz`, `periodSeconds: 2`, `failureThreshold: 15`), standard `OTEL_RESOURCE_ATTRIBUTES`, `VEIN_WORKERS`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`, `VEIN_PROXY_SECRET` (required for non-loopback `Production` TCP with `ProxyAuth`), and a 30s `terminationGracePeriodSeconds` shutdown budget (`VEIN_PRE_STOP_MS` 5s + `VEIN_DRAIN_MS` 15s + `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS` 3s + headroom).
- `ci.yml` — GitHub Actions CI caching `BLOOD_DB` (`~/.cache/blood/v1/ws/`).

### Local Development Note

`vein.config.load_runtime_config()` loads `.env`, `.env.<profile>`, `.env.local`, and `.env.<profile>.local` by default (`load_dotenv: true`; `.local` skipped in `Profile.Test`). `vein.config.env_secret(name)` reads `std.sys.Env` directly and bypasses `.env`/TOML — export secrets via your shell, secret manager, or `direnv` (e.g., `export JWT_SIGNING_KEY=...`).
