# Security Policy

## Supported Versions

| Version | Blood Toolchain | Status |
|---|---|---|
| `0.2.x` | `blood 0.0.23` (`#d1b78d0b`) | Active pre-alpha; best-effort security fixes |
| `0.1.x` | `blood 0.0.23` (`#d1b78d0b`) | Unsupported (upgrade to `0.2.x`) |

## Supported Platforms

| Target | OS / Runner Floor | CPU Floor (Blood `v0.0.23`) | Notes |
|---|---|---|---|
| `linux-x86_64` | Ubuntu 24.04+ (`glibc 2.39+`) | `x86-64-v3` | Full CI + release binary + deep `--fuzz` |
| `linux-arm64` | Ubuntu 24.04+ (`glibc 2.39+`) | `Armv8.2+dotprod` | Distributed CLI compiled with `BLOOD_CPU=generic` |
| `macos-arm64` | macOS 15+ (Apple Silicon) | Apple Silicon | Full CI + release binary |

Windows and `macos-x86_64` are **not supported**. Unix domain socket paths (`server.unix_socket`, `VEIN_UNIX_SOCKET`, CLI `--unix`) are limited to **103 UTF-8 bytes** uniformly across Linux and macOS (matching macOS `sun_path`).

## Security Boundary

Vein is designed to run behind a trusted TLS-terminating reverse proxy (Caddy, Envoy `v1.40+`, or nginx):

- **External TLS & HTTP/2/HTTP/3 termination:** Forward plain HTTP/1.1 over loopback TCP or a private Unix domain socket (`BoundServer.bind_unix`).
- **External edge authentication (recommended for production) & opt-in `vein.auth`:** Verify JWTs, OIDC sessions, and mTLS at the reverse proxy (Caddy `forward_auth`, Envoy `jwt_authn`), passing identity headers (`X-Auth-Subject`, `X-Auth-Scopes`) alongside a shared secret header (`X-Vein-Proxy-Secret` / `vein.config.NonEmptySecret`, required by `ProxyAuthConfig.init` on non-loopback `Production` TCP hops). Vein's core (`vein.core`, `vein.http`) stays 100% crypto-free (`AuthLayer` + `Authenticator` + `ProxyAuth` + `CookiePolicy`/`CsrfPolicy`). For prototypes and standalone apps, opt-in **`pkg/vein/auth/`** (`vein.auth`, `ADR-023`, `ADR-024`) wraps Blood's pre-audit `pkg/jwt` (`JwtSigningKey`/`JwtVerifyKey` for `HS256`/`HS384`/`HS512`/`Ed25519`), schema-less SHA-256 opaque sessions (`SessionResolver` + linear `SessionToken` / `mint_session_token`), and concurrency-capped OWASP `Argon2id` (`PasswordHasher.verify_optional` with startup `dummy_phc` and `max_verify_*` caps) — emitting an advisory `pre_audit_vein_auth` warning in `vein doctor --strict` (exit `0`) and a single `Warn` log on `Production` startup.
- **Banned unaudited crypto/TLS:** Vein prohibits `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, and `run_tls*` everywhere, and prohibits `pkg/jwt` and cryptographic `std.crypto.*` primitives outside Vein's quarantined `pkg/vein/auth/` package (`ADR-023`). Allowed exceptions everywhere: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, and `std.crypto.Wipe`. Enforced automatically by `vein doctor --strict` (along with the `ADR-002` SQL/Redis dep ban in `pkg/vein/*/package.blood` and `cmd/vein-cli/package.blood`).

## Threat Model & Built-In Mitigations

| Threat | Mitigation |
|---|---|
| **Untrusted header spoofing (HTTP, SSE, WS)** | `vein.http.AuthLayer` + `ProxyAuth` wrap all four `Dispatcher` ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`), clear pre-existing `ctx.principal`, reject control chars/`> 256`-byte subjects, fail closed on duplicate/non-UTF-8/malformed credentials (never falling back to cookies), enforce `ProxyAuthConfig.init` secret requirement on non-loopback `Production` TCP, and verify `NonEmptySecret` with constant-time comparison. |
| **Cookie tossing, login CSRF & state-changing CSRF** | `vein.http.CookiePolicy` prefixes `Production` cookies with `__Host-`, forces `Secure`/`HttpOnly`/`Path=/`, ignores unprefixed cookies in `Production`, and enforces `Secure` on `SameSite=None` in all profiles. `vein.http.AuthLayer` runs `check_cookie_csrf` (Go 1.25 `CrossOriginProtection`: `Sec-Fetch-Site`, duplicate-header/non-UTF-8 rejection, scheme-safe `Origin`-vs-`Host` match) **before** `.Public` opt-in routes (`CsrfMode.RequireBrowserOrigin`) and before any `SessionResolver` lookup. |
| **Password-hash DoS & timing oracles** | `vein.auth.PasswordHasher` enforces OWASP `Argon2id` cost floors outside `Development`/`Test`, bounds verification via `max_verify_*` and `checked_mul` memory caps, clamps concurrency below `ServeConfig.workers`, sheds excess bursts immediately with `503 Unavailable` + `Retry-After`, wipes password/key byte buffers, uses `std.crypto.ct_eq`, and runs a startup-precomputed `dummy_phc` on `.None` via `verify_optional` (with `ctx.trace` span parenting). `vein doctor --strict` rejects `PasswordHasherConfig.for_tests()` outside `*_tests.blood`. |
| **Static-file dotfile leaks** | `vein.http.serve_static` normalizes `\` → `/` and performs 2-pass `%XX` decoding before rejecting any dot-prefixed segment (e.g. `.env`, `.hidden/x`, `%2eenv`, `./.env`) with `404`. |
| **CRLF / Request-ID injection** | `vein.trace.validate_request_id` restricts incoming `X-Request-Id` to printable ASCII without spaces/controls and `<= 128` bytes; invalid values are replaced with fresh CSPRNG IDs. |
| **RFC 10008 `QUERY` parser differentials & cache poisoning** | `canonicalize_json` rejects duplicate object keys (including Unicode escapes), nesting beyond `std.json.MAX_DEPTH`, and trailing non-whitespace bytes. `validate_content_type` disables sniffing (`400`/`415` + RFC 9651 `Accept-Query`). `QueryCache` keys by `(route_id, epoch, SipHash(framed inputs))`, preserves binary `http.Body.Bytes`, bypasses `sensitive`, non-`200`, and oversized `200` responses, rejects `max_bytes == 0` / `u64::MAX`, computes deterministic cross-pod `Xxh64` weak `ETag`s, emits merged `Vary: Accept` and `Deprecation`/`Sunset` on both `200` and `304`, and defaults to `Cache-Control: private` (`public` only when `trust_body_keyed_shared_cache && scope_key == "public"`). |
| **HashDoS** | `QueryCache`, `RealtimeHandle`, `SseHub`, and `WsHub` use keyed `std.SipHash` / `std.SecureMap.with_key(std.crypto.SipKey)` rather than unseeded maps. |
| **WebSocket CSWSH & DoS** | Compile-time rejection of wildcard `allowed_origins: ["*"]`, mandatory explicit `Origin` checks (`403`), inline-only upgrade (`BodyPlan.Discard`), client frame masking (`1002`), frame/message size caps (`1009`), UTF-8 checks (`1007`), bounded `max_ws_connections` (`503` + `Retry-After`), `defer` fd cleanup, and `1001 Going Away` drain. |
| **SSE slow-client starvation** | Bounded per-subscriber queues disconnect slow clients and automatically trigger `SseHub.unsubscribe_all` on close. |
| **Log injection & secret leakage** | `vein.log.Redactor` strips ECMA-48 CSI/OSC (without swallowing trailing UTF-8), C0/C1, and `U+2028`/`U+2029`; redacts sensitive keys (`authorization`, `cookie`, `set-cookie`, `jwt`, `password`, `session`, etc.) and omits `QUERY`/SSE/WS payload bodies by default; `format_jsonl_line` enforces RFC 7493 reserved-key guarding and the `<= 14 KiB` CRI line cap. |
| **Production tracer predictability** | `vein.trace.new_prod_tracer_state()` uses CSPRNG IDs; `vein doctor --strict` rejects non-test `Tracer.seeded` / `IdGenerator.seeded`. |
| **Config secret exposure** | `vein.config.NonEmptySecret` wraps `std.Redacted<str>`; `vein.config.env_secret` loads required secrets cleanly; `explain_sources` prints origins without values; `vein doctor --strict` flags unignored `.env` files and plain `str` secret fields. |

## Verification

```sh
./scripts/check.sh                 # fmt, check, lint, dead, tests, builds, doctor --strict, drift, offline scaffold
./scripts/security-check.sh pr     # ASan, UBSan, and fast VM fuzz (http, log, auth, config, trace)
./scripts/security-check.sh deep   # adds TSan, --release tests, and 15s/target VM fuzz (VEIN_SKIP_FUZZ=1 skips fuzz)
```

## Reporting a Vulnerability

Please report suspected vulnerabilities privately to **Khanh Le (`lednhatkhanh@gmail.com`)** or via GitHub private security advisories on the repository rather than opening a public issue. Include:

- Affected package/version and Blood toolchain version
- Minimal reproduction steps or wire transcript
- Impact assessment and suggested remediation (if known)
