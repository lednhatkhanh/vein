# Security Policy

## Supported Versions

| Version | Blood Toolchain | Status |
|---|---|---|
| `0.5.x` | `blood 0.0.30` (`#76630ce8`) | Latest tagged release (`v0.5.0`); active pre-alpha with best-effort security fixes |
| `0.4.x` | `blood 0.0.28` (`#43475fb3`) | Unsupported (upgrade to latest) |
| `0.3.x` | `blood 0.0.26` (`#26b18274`) | Unsupported (upgrade to latest) |
| `0.2.x` | `blood 0.0.23` (`#d1b78d0b`) | Unsupported (upgrade to latest) |
| `0.1.x` | `blood 0.0.23` (`#d1b78d0b`) | Unsupported (upgrade to latest) |

## Supported Platforms

| Target | OS / Runner Floor | CPU Floor (Blood `v0.0.30`) | Notes |
|---|---|---|---|
| `linux-x86_64` | Ubuntu 24.04+ (`glibc 2.39+`) | `x86-64-v3` | Full CI + release binary + deep `--fuzz` |
| `linux-arm64` | Ubuntu 24.04+ (`glibc 2.39+`, Clang `>= 18`) | `Armv8.2+dotprod` | Distributed CLI compiled with `BLOOD_CPU=generic` |
| `macos-arm64` | macOS 15+ (Apple Silicon, Apple Clang `>= 17`) | Apple Silicon | Full CI + release binary |

Windows and `macos-x86_64` are **not supported**. Unix domain socket paths (`server.unix_socket`, `VEIN_UNIX_SOCKET`, CLI `--unix`) are limited to **103 UTF-8 bytes** uniformly across Linux and macOS (matching macOS `sun_path`).

## Security Boundary

Vein is designed to run behind a trusted TLS-terminating reverse proxy (Caddy, Envoy `v1.40+`, or nginx):

- **External TLS & HTTP/2/HTTP/3 termination:** Forward plain HTTP/1.1 over loopback TCP or a private Unix domain socket (`BoundServer.bind_unix`). `pkg/vein/http/ws.blood` absorbs `provide { tls.Disabled }` internally so plaintext apps stay free of production `tls` dependencies (`ADR-026`).
- **External edge authentication (recommended for production) & opt-in `vein.auth`:** Verify JWTs, OIDC sessions, and mTLS at the reverse proxy (Caddy `forward_auth`, Envoy `jwt_authn`), passing identity headers (`X-Auth-Subject`, `X-Auth-Scopes`) alongside a shared secret header (`X-Vein-Proxy-Secret` / `vein.config.NonEmptySecret`, required by `ProxyAuthConfig.init` on non-loopback `Production` TCP hops). Vein's core (`vein.core`, `vein.http`) stays 100% crypto-free (`AuthLayer` + `Authenticator` + `ProxyAuth` + `CookiePolicy`/`CsrfPolicy`). For prototypes and standalone apps, opt-in **`pkg/vein/auth/`** (`vein.auth`, `ADR-023`, `ADR-024`, `ADR-026`) wraps Blood's pre-audit `pkg/jwt` (threading `needs { crypto.Crypto }` publicly on `jwt.blood` for `HS256`/`HS384`/`HS512`/`Ed25519`), schema-less SHA-256 opaque sessions (`SessionResolver` + linear `SessionToken` / `mint_session_token`, no `crypto.Crypto`), and concurrency-capped OWASP `Argon2id` (`PasswordHasher.verify_optional` with startup `dummy_phc` and `max_verify_*` caps, on `std.crypto.argon2id`) — emitting advisory `pre_audit_vein_auth` and `pre_audit_blood_crypto` warnings in `vein doctor --strict` (exit `0`) and a single `Warn` log on `Production` startup.
- **`ADR-026` three-tier enforcement (`cmd/vein-cli/doctor.blood`, refined in `ADR-027`):**
  - **Tier 1 (Clean Allowlist — exit `0`, zero warnings):** Exact `"tls"` dep (`caps: [.Fs]`) with source tokens limited strictly to `tls.Tls`, `tls.Disabled`, and `tls.Error`; non-FFI transitive `"tls"`, `"tls.io"`, and non-core `"crypto"` `grants:`; bare `crypto.Crypto` (in `needs`), `crypto.Disabled`, and `crypto.Error`; `std.crypto.{SipKey,Secret,SecretBytes,Wipe}`.
  - **Tier 2 (Pre-Audit Advisory — exit `0`, warning):** Stateless per-file `crypto.Unaudited` usage in non-core packages (`pre_audit_blood_crypto`, at most once per file) and `vein.auth` consumers (`pre_audit_vein_auth`, once per manifest).
  - **Tier 3 (Hard-Banned — exit `2` under `--strict`):** `(early)` unaudited AWS-LC FFI packages/bindings (`crypto.awslc`, `tls.awslc` — remote C archive download from `anoma.ly`, unsupported on `linux-*-musl`; also checked against `package.lock` in `scripts/check.sh`), `rename:` aliasing on `tls`/`crypto`/`http`, all custom `layer` implementations of `tls.Tls` or `crypto.Crypto`, all other `tls.*`/`crypto.*` (except transitive `"tls.io"`), `http.tls`, `http.h3`, `quic`/`quic.*`, `bls`, `kzg`, `merkle`, `secp256k1`, `"jwt"` outside `pkg/vein/auth`, core `"crypto"`/`crypto.Unaudited`, `allow_ffi: true` on crypto/TLS grants across `workspace.blood` and `package.blood`, active `pkg/http` TLS hooks (`run_tls*`, `http.accept_tls(`, `http.Socket.from_tls(`, `http.Socket.handshake(`, `http.Duplex.from_tls(`, `http.H2Socket`, `http.Tls.connect`, `http.tls.Live`, etc.), raw `std.crypto.*` outside `pkg/vein/auth/`, `Secret.ed25519_*`, and `std.hash.blake3`/`Blake3`. Enforced automatically by `vein doctor --strict` (along with the `ADR-002` SQL/Redis dep ban in `pkg/vein/*/package.blood` and `cmd/vein-cli/package.blood`).

## Threat Model & Built-In Mitigations

| Threat | Mitigation |
|---|---|
| **Untrusted header spoofing (HTTP, SSE, WS)** | `vein.http.AuthLayer` + `ProxyAuth` wrap all four `Dispatcher` ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`), clear pre-existing `ctx.principal`, reject control chars/`> 256`-byte subjects, fail closed on duplicate/non-UTF-8/malformed credentials (never falling back to cookies), enforce `ProxyAuthConfig.init` secret requirement on non-loopback `Production` TCP, and verify `NonEmptySecret` with constant-time comparison. |
| **Cookie tossing, login CSRF & state-changing CSRF** | `vein.http.CookiePolicy` prefixes `Production` cookies with `__Host-`, forces `Secure`/`HttpOnly`/`Path=/`, ignores unprefixed cookies in `Production`, and enforces `Secure` on `SameSite=None` in all profiles. `vein.http.AuthLayer` runs `check_cookie_csrf` (Go 1.25 `CrossOriginProtection`: `Sec-Fetch-Site`, duplicate-header/non-UTF-8 rejection, scheme-safe `Origin`-vs-`Host` match) **before** `.Public` opt-in routes (`CsrfMode.RequireBrowserOrigin`) and before any `SessionResolver` lookup. |
| **Password-hash DoS & timing oracles** | `vein.auth.PasswordHasher` enforces OWASP `Argon2id` cost floors outside `Development`/`Test`, bounds verification via `max_verify_*` and `checked_mul` memory caps, clamps concurrency below `ServeConfig.workers`, sheds excess bursts immediately with `503 Unavailable` + `Retry-After`, wipes password/key byte buffers, uses `std.crypto.ct_eq`, and runs a startup-precomputed `dummy_phc` on `.None` via `verify_optional` (with `ctx.trace` span parenting). `vein doctor --strict` rejects `PasswordHasherConfig.for_tests()` outside `*_tests.blood`. |
| **Static-file dotfile leaks** | Blood `0.0.30` `http.serve_file` enforces `http.DotfilePolicy.Forbid` and `http.SymlinkPolicy.Forbid` by default, returning uniform `404` responses across missing files, dotfiles (`.env`, `.hidden/x`, `%2eenv`, `%252eenv`, `%5c.env`), and symlinks (with opt-in `FileOptions { dotfiles: .WellKnown }` for RFC 8615 `/.well-known/`). |
| **Probe / diagnostic secret leakage** | Framework-owned `/readyz` returns opaque `{"status":"ready"|"draining"|"not_ready"}` with `Cache-Control: no-store` (zero dependency details on wire); `vein.readiness`, `otlp.blood`, and `exit_on_startup` share `sanitize_diagnostic_detail` (multi-URL `userinfo@`/`?query`/`#fragment`, `Bearer`/`Basic`, CRI scrubbing, `<= 512` bytes); `ProblemBody.trace_id` emits W3C `ctx.trace_id_hex()` only (never `Error.Internal.detail`). |
| **Conditional `GET`/`HEAD` cache leaks** | `with_conditional_etag` never attaches `ETag` or emits `304` on `Cache-Control: no-store`, `Set-Cookie`, `Vary: *`, invalid/duplicate `ETag`, or `Body.SizedEmpty`; `matches_if_none_match` validates target quotes/CTLs/`0x7F` and fails closed on non-UTF-8 `If-None-Match` lines with zero heap allocations. |
| **CRLF / Request-ID injection** | `vein.trace.validate_request_id` restricts incoming `X-Request-Id` to printable ASCII without spaces/controls and `<= 128` bytes; invalid values are replaced with fresh CSPRNG IDs. |
| **RFC 10008 `QUERY` parser differentials & cache poisoning** | `canonicalize_json` rejects duplicate object keys (including Unicode escapes), nesting beyond `std.json.MAX_DEPTH`, and trailing non-whitespace bytes. `validate_content_type` disables sniffing (`400`/`415` + RFC 9651 `Accept-Query`). `QueryCache` keys by `(route_id, epoch, SipHash(framed inputs))`, preserves binary `http.Body.Bytes`, bypasses `sensitive`, non-`200`, and oversized `200` responses, rejects `max_bytes == 0` / `u64::MAX`, computes deterministic cross-pod `Xxh64` weak `ETag`s, emits merged `Vary: Accept` and `Deprecation`/`Sunset` on both `200` and `304`, and defaults to `Cache-Control: private` (`public` only when `trust_body_keyed_shared_cache && scope_key == "public"`). |
| **HashDoS** | `QueryCache`, `RealtimeHandle`, `SseHub`, and `WsHub` use keyed `std.SipHash` / `std.SecureMap.with_key(std.crypto.SipKey)` rather than unseeded maps. |
| **WebSocket CSWSH & DoS** | Compile-time rejection of wildcard `allowed_origins: ["*"]`, mandatory explicit `Origin` checks (`403`), inline-only upgrade (`BodyPlan.Discard`), client frame masking (`1002`), frame/message size caps (`1009`), UTF-8 checks (`1007`), bounded `max_ws_connections` (`503` + `Retry-After`), `defer` fd cleanup, and `1001 Going Away` drain. |
| **SSE slow-client starvation** | Bounded per-subscriber queues disconnect slow clients and automatically trigger `SseHub.unsubscribe_all` on close. |
| **Log injection, field-path amplification & secret leakage** | `vein.core.sanitize_str` and `vein.log.Redactor` strip ECMA-48 CSI/OSC (without swallowing trailing non-ASCII UTF-8 after bare `ESC`, and blocking `\x1b\x1b` smuggling) and all 12 Unicode bidi controls (`U+061C`, `U+200E..=U+200F`, `U+202A..=U+202E`, `U+2066..=U+2069`), replace C0/C1/DEL/`U+2028`/`U+2029` with `' '`, redact sensitive keys, and omit `QUERY`/SSE/WS payload bodies by default; `sanitize_field_path` rejects raw keys `> 256` bytes in O(1) and caps `FieldViolation.path` at `<= 64` valid UTF-8 bytes with zero raw header/key/value echo; `format_jsonl_line` enforces RFC 7493 reserved-key guarding and the `<= 14 KiB` CRI line cap. |
| **Oversized request bodies & edge proxy bypass** | `CompiledRoutes` normalizes body limits and enforces pre-buffering `413 Content Too Large` in `check_request_head` (`bytes_in == 0`, clamped `i64::MAX` span size attributes), paired with Layer 0 proxy blueprints (`Caddyfile` `request_body { max_size 1MiB }`, `nginx.conf` `client_max_body_size 1m;` + per-`location` auth-header clearing, `envoy.yaml` `header_mutation` first in `http_filters`). |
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
