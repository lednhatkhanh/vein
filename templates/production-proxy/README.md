# `production-proxy` Blueprint

Vein terminates TLS and HTTP/2/HTTP/3 externally at a reverse proxy and forwards HTTP/1.1 over loopback TCP or a Unix domain socket (`VEIN_UNIX_SOCKET`).

Included reference configs:
- `Caddyfile` — Caddy TLS/H2/H3 edge forwarding `X-Request-Id`, `traceparent`, `tracestate`, and `baggage`, stripping untrusted incoming `X-Auth-*` and `X-Vein-Proxy-Secret` headers, with `flush_interval -1` for SSE, native WebSocket proxying, commented `forward_auth` forwarding `X-Auth-Subject`, `X-Auth-Scopes`, `X-Auth-Tenant`, and `X-Vein-Proxy-Secret` into `AuthLayer` + `ProxyAuth`, and a commented `/login` rate-limit snippet. This is the single file emitted as `deploy/Caddyfile` by `vein new --preset production-proxy`.
- `envoy.yaml` — Envoy `v1.40+` HTTP/1.1 upstream cluster supporting RFC 10008 `QUERY`, WebSocket `upgrade_configs`, unbuffered `/events` + `/ws` streaming routes (`timeout: 0s`), and a commented `envoy.filters.http.jwt_authn` filter snippet.
- `nginx.conf` — nginx edge config with WebSocket `Upgrade`/`Connection` map and SSE `proxy_buffering off` / `X-Accel-Buffering: no` (**note:** nginx versions without native RFC 10008 `QUERY` support may reject/buffer `QUERY`; enable opt-in `compat_post_fallback: true` only when behind older nginx).
- `k8s-deployment.yaml` — optional static Kubernetes `Deployment` using standard `OTEL_RESOURCE_ATTRIBUTES`, `/healthz`, `/readyz`, and `terminationGracePeriodSeconds: 30`.
- `ci.yml` — GitHub Actions CI caching `BLOOD_DB` (`~/.cache/blood/v1/ws/`).
