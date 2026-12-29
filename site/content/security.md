> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.26`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Vein keeps your production attack surface small by terminating **TLS, HTTP/2, HTTP/3, and edge auth** at a battle-tested reverse proxy (**Caddy**, **Envoy `v1.40+`**, or **nginx**), while hardening cookies, CSRF, CORS, redirects, static files, and logs inside your app.

Looking for `AuthLayer`, `ProxyAuth`, cookie sessions, passwords, or JWTs? Head to [Auth, Sessions & JWTs](/docs/auth).

## 1. Reverse Proxy Blueprint (Caddy, nginx & Envoy)

When you scaffold with `vein new my-api --preset production-proxy`, Vein generates a ready-to-edit `deploy/Caddyfile` that caps request bodies at `1MiB` (matching Vein's default Layer 2 cap), strips untrusted identity headers, enables SSE streaming (`flush_interval -1`), forwards trace headers, and probes `/readyz`:

```caddyfile
api.example.com {
    # Enforce Layer 0 1 MiB request body cap aligned with Vein's default Layer 2 cap.
    request_body {
        max_size 1MiB
    }
    # Always strip client-supplied identity headers before forward_auth.
    request_header -X-Auth-Subject
    request_header -X-Auth-Scopes
    request_header -X-Auth-Tenant
    request_header -X-Vein-Proxy-Secret
    # forward_auth auth.internal:9000 {
    #     uri /verify
    #     copy_headers X-Auth-Subject X-Auth-Scopes X-Auth-Tenant
    # }
    reverse_proxy unix//run/vein/app.sock {
        flush_interval -1
        header_up X-Request-Id {http.request.header.X-Request-Id}
        header_up traceparent {http.request.header.traceparent}
        header_up tracestate {http.request.header.tracestate}
        header_up baggage {http.request.header.baggage}
        # header_up X-Vein-Proxy-Secret {env.VEIN_PROXY_SECRET}
        health_uri /readyz
        health_interval 5s
    }
}
```

The repository also ships hardened `nginx.conf` (`client_max_body_size 1m;` + repeated `proxy_set_header ... "";` clears inside every `location` block so nginx header inheritance cannot silently drop stripping) and `envoy.yaml` (`envoy.filters.http.header_mutation` ordered first with no `buffer` filter so SSE/WS stay streaming) under `templates/production-proxy/`.

## 2. Hardened Kubernetes Defaults

The `production-proxy` preset also includes a hardened Deployment template covering:
- **Non-root `securityContext`** with dropped capabilities and read-only root filesystem where possible
- **Explicit CPU & memory `resources`** matching your `VEIN_WORKERS` pool
- **`startupProbe` + `readinessProbe` (`/readyz`) + `livenessProbe` (`/healthz`)**
- **`terminationGracePeriodSeconds: 30`** so Vein's 5-stage shutdown finishes draining HTTP, SSE, WebSockets (`1001`), and telemetry before `SIGKILL`

## 3. Built-In Web Defenses

| Threat | Vein Defense |
|---|---|
| Cross-site request forgery (CSRF) | `AuthLayer` enforces `CsrfMode` (`.Auto`, `.RequireBrowserOrigin`, `.Exempt`) before `.Public` short-circuiting |
| Insecure session cookies | `CookiePolicy` enforces `__Host-` prefix + `HttpOnly; Secure; SameSite=Lax; Path=/` in `Production` |
| Open redirects | `vein.http.redirect` allows only single-leading-slash relative paths without control bytes |
| Dotfile leaks | `vein.http.serve_static` runs 2-pass decode checks and returns `404` for `.env` / `%2eenv` / `%252eenv` |
| MIME sniffing | Unconditional `X-Content-Type-Options: nosniff` on every response (including SSE `200` and WS `101`) |
| Cross-site WebSocket hijacking | `WsOptions.allowed_origins` must list exact origins (never `"*"`) |
| Oversized request bodies | Pre-buffering `413 Content Too Large` (aligned with Layer 0 `1MiB` proxy caps) + zero-body/WS route caps |
| Log injection, bidi spoofing & secret leaks | `vein.core.sanitize_str` strips terminal escapes, bare `ESC`, and Unicode bidi controls; `vein.log.Redactor` redacts secret keys; bodies and raw header values are never logged or echoed |

## 4. Why Unaudited TLS & Crypto Packages Are Blocked

While Blood's built-in TLS, QUIC, and low-level crypto packages await formal external audit, Vein refuses them in production apps:
- **Blocked everywhere:** `crypto`/`crypto.*` (including `pkg/crypto.openssl`), `tls`/`tls.*` (including `tls.io`, `tls.openssl`), `http.tls`, `http.h3`, `quic`/`quic.*`, `bls`, `kzg`, `merkle`, `secp256k1` in both `deps` and `test_deps`; `std.hash.blake3`/`std.hash.Blake3`; `std.crypto.Secret.ed25519_*`; and native `pkg/http` TLS hooks (`run_tls*`, `http.accept_tls(`, `http.Client.ReactorWithTls`, `http.ClientTls`, `http.ReactorTls`, `http.H2Socket`, `http.sse_request_tls(`, `http.request_text_tls(`, `http.Socket.from_tls(`, `http.HttpStream.open_tls`, `http.Duplex.from_tls(`, `http.Tls.connect`).
- **Safe everywhere:** `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`, and `std.Redacted<T>` (verified to serialize as `"<REDACTED>"` under `std.json.encode` on Blood `v0.0.26`).
- **Opt-in & quarantined:** `vein.auth` (cookies, passwords, JWTs) is opt-in and emits an advisory warning while awaiting formal external audit — see [Auth, Sessions & JWTs](/docs/auth).

## 5. Run `vein doctor --strict` in CI

Catch security misconfigurations — wildcard CORS, seeded test tracers in production, missing secrets, or banned crypto/TLS/QUIC packages — before deploying:

```sh
vein doctor --strict --json
```

`vein doctor --strict` exits `0` when clean and `2` when a strict security rule fails.

## 6. Supported Platforms & Security Gate

| Target | OS Floor | CPU Floor (Blood `v0.0.26`) | Notes |
|---|---|---|---|
| `linux-x86_64` | Ubuntu 24.04+ (`glibc 2.39+`) | `x86-64-v3` | Full CI + release CLI + deep VM `--fuzz` |
| `linux-arm64` | Ubuntu 24.04+ (`glibc 2.39+`) | `Armv8.2+dotprod` | Release CLI built with `BLOOD_CPU=generic` |
| `macos-arm64` | macOS 15+ (Apple Silicon) | Apple Silicon | Full CI + release CLI |

Windows and `macos-x86_64` are **not supported**.

```sh
./scripts/security-check.sh pr     # ASan, UBSan, and fast VM fuzz (http, log, auth, config, trace)
./scripts/security-check.sh deep   # adds TSan, --release tests, and 15s/target VM fuzz
```
