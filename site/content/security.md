> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.23`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Vein keeps your production attack surface small by terminating **TLS, HTTP/2, HTTP/3, and edge auth** at a battle-tested reverse proxy (**Caddy**, **Envoy `v1.40+`**, or **nginx**), while hardening cookies, CSRF, CORS, redirects, static files, and logs inside your app.

Looking for `AuthLayer`, `ProxyAuth`, cookie sessions, passwords, or JWTs? Head to [Auth, Sessions & JWTs](/docs/auth).

## 1. Reverse Proxy Blueprint (Caddy)

When you scaffold with `vein new my-api --preset production-proxy`, Vein generates a ready-to-edit `deploy/Caddyfile` that strips untrusted identity headers, enables SSE streaming (`flush_interval -1`), forwards trace headers, and probes `/readyz`:

```caddyfile
api.example.com {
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
| Log injection & secret leaks | `vein.log.Redactor` strips terminal escape sequences and redacts secret keys; bodies are never logged |

## 4. Why Unaudited TLS & Crypto Packages Are Blocked

While Blood's built-in TLS and low-level crypto packages await formal external audit, Vein refuses them in production apps:
- **Blocked everywhere:** `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, and `run_tls*`.
- **Safe everywhere:** `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, and `std.crypto.Wipe`.
- **Opt-in & quarantined:** `vein.auth` (cookies, passwords, JWTs) is opt-in and emits an advisory warning while awaiting formal external audit — see [Auth, Sessions & JWTs](/docs/auth).

## 5. Run `vein doctor --strict` in CI

Catch security misconfigurations — wildcard CORS, seeded test tracers in production, missing secrets, or banned packages — before deploying:

```sh
vein doctor --strict --json
```

`vein doctor --strict` exits `0` when clean and `2` when a strict security rule fails.

## 6. Supported Platforms & Security Gate

| Target | OS Floor | CPU Floor (Blood `v0.0.23`) | Notes |
|---|---|---|---|
| `linux-x86_64` | Ubuntu 24.04+ (`glibc 2.39+`) | `x86-64-v3` | Full CI + release CLI + deep VM `--fuzz` |
| `linux-arm64` | Ubuntu 24.04+ (`glibc 2.39+`) | `Armv8.2+dotprod` | Release CLI built with `BLOOD_CPU=generic` |
| `macos-arm64` | macOS 15+ (Apple Silicon) | Apple Silicon | Full CI + release CLI |

Windows and `macos-x86_64` are **not supported**.

```sh
./scripts/security-check.sh pr     # ASan, UBSan, and fast VM fuzz (http, log, auth, config, trace)
./scripts/security-check.sh deep   # adds TSan, --release tests, and 15s/target VM fuzz
```
