# Vein Auth, Authorization, JWT & Session Primitives

* **Author:** Khanh Le
* **Status:** Implemented *(partially superseded by `ADR-024` / [vein-v020-boundary.md](./vein-v020-boundary.md))*
* **Date:** 2026-12-26
* **Linked Milestone / Issues:** `v0.1.1 — Docs Polish & Post-Launch` (`#17`, `#18`, `#19`)

> [!IMPORTANT]
> **Partially Superseded by `ADR-024` (`v0.2.0`):** `docs/designs/vein-v020-boundary.md` supersedes this baseline on:
> 1. **`SessionStore` / `StoredSession` / write-side helpers** → replaced by schema-less 1-method `SessionResolver` + linear `SessionToken` (`std.crypto.Secret<Vec<u8>>`, `mint_session_token`, `hash_session_token`).
> 2. **`JwtKey` (incl. 64-hex Ed25519 decoding) & single `audience`** → split into `JwtSigningKey` / `JwtVerifyKey` (strict 32-byte base64url-no-pad Ed25519) + `accepted_audiences` / `default_audience`.
> 3. **`PasswordHasher.verify_password`** → replaced by `verify_optional` with startup-precomputed `dummy_phc`, `max_verify_*` + `checked_mul` caps, and `ctx.trace` span parenting.
> 4. **CSRF placement & Origin check** → moved into `AuthLayer` (with pre-`.Public` `CsrfMode.RequireBrowserOrigin`, scheme-safe `Origin`-vs-`Host` matching, and duplicate/non-UTF-8 header rejection; removed duplicate `check_cookie_csrf` inside `SessionAuth`).

--------------------------------------------------------------------------------

## Overview

Vein (`v0.1.1` on Blood `v0.0.23`) ships one authentication helper, `vein.http.ProxyAuth`. It reads trusted reverse-proxy headers across all four `Dispatcher` ingress hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`) into a two-field `vein.core.Principal { subject, scopes }`. That model works behind Envoy `jwt_authn` or Caddy `forward_auth`. However, standalone services, local development, multi-scheme APIs, and third-party auth packages lack a reusable authentication seam, OpenAPI `3.2.0` security metadata, cookie/CSRF protection, and opt-in JWT/session primitives.

This design splits authentication and authorization into three sequential phases:

1. **Phase 0 — Blood `v0.0.23` Empirical Spike (go/no-go gate):** Verify `(early)` (pre-1.0 unstable standard/stdlib) `pkg/jwt`, `std.crypto.argon2`, `std.crypto.sha256`, `http.Cookie`, multiple `Set-Cookie` headers, `http.CorsConfig.allow_credentials`, `@derive(std.Json)` default-field decoding, and `vein.core` `--engine vm` 64 MiB memory headroom before writing production code.
2. **Phase 1 — Crypto-Free, SQL-Free Core Seams (`vein.core`, `vein.config`, `vein.log`, `vein.http`, `vein.test`, `vein-cli`):** Add an extended `Principal`, OpenAPI `3.2.0` `securitySchemes`, runtime-enforced `OpDef.security`, a pluggable `shareable service Authenticator`, a 4-hook `AuthLayer` (migrating `ProxyAuth`), `cors_allow_credentials` parity across HTTP and SSE, low-cardinality auth telemetry, and `vein.test.StaticAuth`.
3. **Phase 2 — Opt-In Quarantined `pkg/vein/auth/` (`vein.auth`), Cookies/CSRF, Governance & SQLite Example:** Ship `vein.http` cookie/CSRF helpers (`cookies.blood`), `Principal.session_ref`, `Error.Unavailable.retry_after_secs`, and misuse-resistant pre-alpha wrappers in `pkg/vein/auth/` over `pkg/jwt`, opaque cookie sessions (`shareable service SessionStore`), and fail-fast concurrency-capped `Argon2id`. Add `ADR-023`, scoped `vein doctor --strict` quarantine rules, and a runnable SQLite reference example (`examples/auth-api`).

Product-specific workflows (login/register/logout HTTP routes, `users` tables, refresh-token tables, API keys, and resource-level policies) remain in application code.

## The Problem

Applications and coding agents building on Vein hit six concrete gaps:

1. **No pluggable authentication seam:** `ProxyAuth` (`pkg/vein/http/auth.blood`) is hardcoded as a standalone 4-hook `Dispatcher` wrapper. Custom or third-party auth packages must re-implement all four hooks, public-route bypasses, `ctx.principal` clearing, and `401`/`403` formatting. They also lack a canonical Blood pattern for chaining schemes without hitting `provide` ambiguity (Blood's right-to-left layer resolution when multiple layers provide the same service) or falling through from an invalid token to a stale cookie.
2. **OpenAPI `3.2.0` and `vein map` omit security:** `Registry` and `OpDef` (`pkg/vein/core/op.blood`) carry no `securitySchemes` or per-operation `security` rules. Generated `openapi.json` files omit `components.securitySchemes`, route `security`, and `401`/`403` responses. Runtime access checks live separately in `ProxyAuthConfig.public_paths` and manual handler code, causing doc-vs-runtime drift.
3. **No browser cookie, CSRF, or SSE CORS credentials safety:** Services needing browser cookies must hand-roll `HttpOnly`/`Secure`/`SameSite`/`__Host-` attributes per environment profile. They must also defend bodyless `POST` routes (such as `POST /logout`) and `compat_post_fallback` (Vein's `POST` compatibility route mapping for RFC 10008 HTTP `QUERY`) against cross-site form CSRF, and work around SSE `apply_cors_to_head` omitting `Access-Control-Allow-Credentials: true`.
4. **No misuse-resistant pre-alpha path for standalone JWT, sessions, or password hashing:** Vein prohibits `pkg/jwt` and `std.crypto.*` globally ([ADR-009](../DECISIONS.md#adr-009-external-tls-termination--surgical-unaudited-crypto-ban), [ADR-018](../DECISIONS.md#adr-018-v010-release-target--auth-ergonomics-security-suite-benchmarks-examples--packaging)). Standalone pre-alpha projects must either run an external auth proxy locally or risk `alg: none`, unhashed session tokens in SQL, 1:1 read-to-write sliding-expiry amplification, or Argon2id bursts blocking `WorkerPool` (Vein's bounded blocking-task thread pool) and tripping `OffloadGate` (Vein's queue-depth overload shedder returning `503`).
5. **Unstructured `401`/`403` failure data and incomplete secret redaction:** Auth failures collapse into generic `unauthenticated`/`forbidden` errors with no `auth_scheme`, failure reason, or `tenant_id` in access logs or realtime close logs. `vein.log.Redactor` and `vein doctor` omit several auth secret keys (`jwt`, `session_token`, `password_hash`, `signing_key`, `csrf_token`, `x-vein-proxy-secret`, `pepper`).
6. **Verbose auth testing and multi-tenant cache-key hazards:** `Principal` lacks `tenant_id`, forcing multi-tenant apps to invent `QueryCache` `scope_key` conventions. `vein.test` lacks an `Authenticator` stub layer, pushing tests to bypass `AuthLayer`.

## Goals

* **Empirical Blood `v0.0.23` validation (Phase 0):** Confirm exact APIs, `caps`, transitive `workspace.blood` `grants`, runtime speed/RSS, and VM memory limits before dependent code phases, recording findings in `docs/spike-notes.md`.
* **Zero-crypto, zero-SQL core seams (Phase 1):** Keep `vein.core` at `caps: []` and `deps: []`. Keep `vein.http` and `vein.test` free of `pkg/jwt` and cryptographic `std.crypto.*`. Keep zero SQL/Redis dependencies across all `vein.*` packages ([ADR-002](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary)).
* **Single source of truth for route security (Phase 1):** Model `securitySchemes` on `Registry` and `.Inherit`/`.Public`/`.Require(...)` on `OpDef`. Validate references in `Registry.validate()`, emit valid OpenAPI `3.2.0` and `vein map` posture tags, compile `AuthPolicy` directly from `Registry` + routes, and enforce it in `AuthLayer` (including normalized `compat_post_fallback` routes), retiring `ProxyAuthConfig.public_paths`.
* **Composable 4-hook authentication without reactor stalls (Phase 1):** Define `shareable service Authenticator` with `AuthHint { allowed_schemes, is_inline }` and tri-state `AuthOutcome` (`.Authenticated`, `.Abstain`, `.Rejected`) over terminal `Authenticator.None`. Provide one 4-hook `AuthLayer`, per-route precomputed `WWW-Authenticate` on `401` across HTTP/SSE/WS, `503 Unavailable` on store errors, and migrated `ProxyAuth`. Keep blocking `SessionStore` lookups off the single-threaded reactor.
* **Extended `Principal` and multi-tenant isolation (Phase 1):** Add `scheme: str = ""`, `scopes: Vec<str> = []`, and `tenant_id: Option<str> = .None` to `Principal`. Add injective length-prefixed `Principal.cache_scope_key()` and `require_tenant(ctx)`. Never place raw bearer tokens on `Principal`.
* **HTTP/SSE CORS credentials parity (Phase 1):** Expose `ServiceRuntime.profile` and add `cors_allow_credentials` (forbidding `"*"` or empty origins in all profiles) across `cors.blood`, `OPTIONS` preflight, and SSE `apply_cors_to_head`, consolidating origin matching into one shared helper.
* **Auth observability and secret hygiene (Phase 1):** Emit closed low-cardinality `vein.auth.scheme` (unregistered schemes normalized to `"unknown"`) and `vein.auth.reason` via `AuthLayer`'s trace-correlated `std.Log` event. Populate `auth_scheme` and `tenant_id` on `AccessRecord` and SSE/WS close logs while keeping wire `ProblemDetails` generic. Expand `vein.log.Redactor` secret coverage.
* **Compact crypto-free testing (Phase 1):** Add `vein.test.StaticAuth(principal, scheme_name)` to exercise the real `AuthLayer` and `OpDef.security` with zero test bypass branches in `AuthLayer`.
* **Cookies/CSRF, quarantined opt-in `pkg/vein/auth/`, and governance (Phase 2):** Add `Principal.session_ref`, `Error.Unavailable.retry_after_secs`, `vein.http/cookies.blood` (`CookiePolicy` + Go 1.25 `CrossOriginProtection` zero-I/O pre-DB header check), and opt-in `pkg/vein/auth/` (`JwtAuth`, pure `verify_jwt`, `SessionAuth`/`SessionStore`, fail-fast `try_acquire` `Argon2id`) as misuse-resistant pre-alpha wrappers with explicit pre-audit warnings. Append `ADR-023` (refining `ADR-009`, `ADR-018`, and `ADR-019` item 5), keep raw `pkg/jwt`/`std.crypto.*` as `error` (`exit 2`) outside Vein's `vein.auth` package, emit `pre_audit_vein_auth` `warning` (`exit 0`) + `Production` startup `Warn` log, update `scripts/security-check.sh`, and verify end-to-end in `examples/auth-api`.

## Non-Goals

* **In-process TLS:** `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, and `run_tls*` remain prohibited (`error`, exit `2`). TLS and HTTP/2/HTTP/3 termination stays at Caddy, Envoy, or nginx.
* **Database drivers or `users` tables inside `vein.*`:** Applications wire `SessionStore` and user storage via `pkg/sql` (or external SQL packages). Vein owns zero SQL schemas or Redis clients.
* **Built-in login, register, logout, or refresh HTTP routes:** Route handlers and credential payloads remain in application code (demonstrated in `examples/auth-api`).
* **In-process realtime connection revocation (`disconnect_subject` / `disconnect_session`):** Blood `v0.0.23`'s `http.SseHub` lacks `close_conn(conn_id)`, `WsSender.close` drops under full 64-slot queues, and process-local revocation breaks at `replicas >= 2` ([ADR-019](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)). Deferred until `v0.2+` shared pub/sub and upstream `http.SseHub` socket-close support exist.
* **`Principal.roles` (`require_role` / `require_any_role`):** Dropped to avoid duplicating `scopes` under a second string-set API ([ADR-019](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)). Apps needing roles can prefix scopes (e.g., `"role:admin"`) or load typed domain records.
* **Framework-owned refresh-token tables, API-key/PAT subsystems, or ABAC/ReBAC DSLs:** Apps implement custom `Authenticator` layers or plain Blood policy functions.
* **Full IdP features:** No OAuth2/OIDC providers, MFA/WebAuthn, email delivery, password-reset workflows, remote JWKS fetching/caching, in-memory production `SessionStore`, or built-in login rate limiting ([ADR-016](../DECISIONS.md#adr-016-lean-phase-2--veinconfig-over-pkgconfig-cloud-agnostic-telemetry--deferred-rate-limiting)).

## Open Questions

The following empirical Blood `v0.0.23` mechanics are gated on **Phase 0** (`docs/spike-notes.md`). **Questions 3–4 gate Phase 1**; **Questions 1–2 gate Phase 2**.

* **Question 1 — Gates Phase 2 (`pkg/jwt` capabilities and algorithms):** Which algorithms (`HS256`, `EdDSA`, `ES256`, `RS256`), `kid` header inspection, custom claims, `std.sys.Clock` checks, `caps`, and transitive `workspace.blood` `grants` does `(early)` `pkg/jwt` expose, and does it reject `alg: none` and algorithm confusion natively?
  * *Pass criterion:* Verified API signatures, `alg: none` rejection confirmed, minimal `caps` documented.
  * *No-go fallback:* Defer `JwtAuth`/`sign_jwt`/`verify_jwt` until upstream `pkg/jwt` fixes blockers; ship Phase 2 `SessionAuth`, `PasswordHasher`, and `cookies.blood` independently.
* **Question 2 — Gates Phase 2 (`std.crypto.argon2` and `std.crypto.sha256` performance and API):** What are the exact Blood `v0.0.23` signatures, PHC string encode/verify helpers, `Secret`/`Wipe` compatibility, native `--opt 3` latency, peak RSS, and `--engine vm` 64 MiB memory behavior?
  * *Pass criterion:* Native `--opt 3` verification completes cleanly with bounded RSS and predictable PHC strings.
  * *No-go fallback:* Defer `PasswordHasher` if `std.crypto.argon2` lacks safe bounds or crashes; defer `SessionAuth` at-rest hashing only if `std.crypto.sha256` is unusable.
* **Question 3 — Gates Phase 1 (`http.CorsConfig.allow_credentials`) and Phase 2 (`http.Cookie` & multi-`Set-Cookie`):** Does `http.Response.with_header("Set-Cookie", ...)` append multiple `Set-Cookie` headers or overwrite prior ones, what options does `http.Cookie.{format, get}` accept, and does `http.CorsConfig` expose `allow_credentials`?
  * *Pass criterion:* Behavior confirmed via runnable spike tests.
  * *Fallback:* If `http.CorsConfig` lacks `allow_credentials`, emit `Access-Control-Allow-Credentials: true` in `finalize_response` and `req.cors_preflight` `OPTIONS` responses. If `with_header` overwrites `Set-Cookie`, document the upstream Blood fix required or limit multi-cookie emission until resolved.
* **Question 4 — Gates Phase 1 (`@derive(std.Json)` default-field compatibility and `vein.core` VM headroom):** Does `@derive(std.Json)` decode existing `registry.json` files missing newly defaulted `security_schemes`/`security` fields, and do new OpenAPI tests pass within Blood's 64 MiB `--engine vm` byte cap?
  * *Pass criterion:* Existing `registry.json` files decode without error, and new focused `test` blocks pass under `--engine vm`. (Note: existing `Registry validation` already exceeds 64 MiB under `--engine vm`: `6/7` VM, `7/7` native per `ADR-007` baseline.)
  * *Fallback:* If `@derive(std.Json)` rejects missing defaulted fields, regenerate all `registry.json` files in Phase 1 and document the schema version bump.

## Critical User Journeys (CUJs)

### CUJ 1: Declaring Route Security Once Across HTTP, `QUERY`, SSE, and WebSockets

* **Given:** A service defines `security_schemes` on `Registry` and per-op `security` (`.Public`, `.Require(...)`) on `OpDef` in `schema.blood`, builds `AuthPolicy.from_registry(reg, routes)`, and mounts `AuthLayer` over `Authenticator.None` + `ProxyAuth` (or chained `SessionAuth` + `JwtAuth`).
* **When:** The developer runs `vein openapi --check --json` and `vein map --json`, then sends unauthenticated, wrong-scheme, missing-scope, and valid requests across HTTP, `QUERY` (including `compat_post_fallback` `POST`), SSE, and WebSocket upgrades.
* **Then:** `openapi.json` emits valid OpenAPI `3.2.0` `components.securitySchemes`, per-op `security`, and `401`/`403` responses (deduplicated on `BidiStream`). `vein map` appends ` [public]` or ` [auth: ...]` after `-> ${op.name}`. `.Public` and probe routes skip `Authenticator` (resetting `ctx.principal = .None`). Disallowed-scheme principals fail with `401` (`SchemeNotAllowed`) and the route's precomputed `WWW-Authenticate`; missing credentials fail with `401`; missing scopes fail with `403`.

### CUJ 2: Browser Cookie Session Login, Zero-I/O CSRF Defense, and Argon2id Burst Protection

* **Given:** A SQLite-backed app opts into `pkg/vein/auth/`, wires `shareable service SessionStore`, constructs `CookiePolicy` from `runtime.profile` (`Production`: `__Host-`, `Secure`, `HttpOnly`, `Path=/`; `Development`: dev-safe flags), sets `cors_allow_credentials: true` with explicit non-wildcard `cors_origins`, and guards `POST /login` with fail-fast `PasswordHasher` (`effective_max`).
* **When:** A browser logs in (`POST /login` -> `create_session` + `Set-Cookie`), calls `GET`/`QUERY`/`POST`, sends a forged cross-site `POST` (`Sec-Fetch-Site: cross-site` or `same-site` with untrusted `Origin`), and sends concurrent logins exceeding `effective_max`.
* **Then:** Valid browser requests authenticate via SHA-256-hashed session lookup with best-effort `touch_interval_secs` write throttling. Forged cross-site `POST`s (including bodyless `POST /logout` and `compat_post_fallback`) return `403` via a zero-I/O, pre-DB header check (`O(n)` over `trusted_origins`) before touching `SessionStore`. Excess logins fail fast with `503` + `Retry-After` while unrelated `GET` routes remain responsive.

### CUJ 3: Multi-Scheme Bearer JWT, Multi-Tenant `QueryCache` Isolation, and Failure Triage

* **Given:** An API chains `JwtAuth` (Bearer) and `SessionAuth` (Cookie) over `Authenticator.None`, keys `QueryCache.get_or_compute` with `principal.cache_scope_key()`, and routes logs through `vein.log.Redactor`.
* **When:** A request sends a malformed Bearer token alongside a valid session cookie, another runs a tenant-scoped `QUERY`, and a third hits a transient `SessionStore` outage.
* **Then:** The malformed Bearer token fails closed (`401` + `Bearer` `WWW-Authenticate`, never falling through to the cookie). `AuthLayer`'s trace-correlated `std.Log` records `vein.auth.scheme` (unregistered values normalized to `"unknown"`) and low-cardinality `vein.auth.reason`, while access/close logs record `auth_scheme`, `tenant_id`, and non-secret `session_ref`. Wire `ProblemDetails` stays generic and secrets are redacted. `QueryCache` isolates results with injective length-prefixed `t<len>:<tenant>;s<len>:<subject>` keys. The `SessionStore` outage returns `503 Unavailable` (never `401`).

### CUJ 4: Deterministic Auth Testing and `vein doctor --strict` Quarantine Enforcement

* **Given:** A developer tests secured routes with `vein.test.Harness` and runs `./scripts/check.sh` (including `vein doctor --strict`).
* **When:** Unit tests provide `vein.test.StaticAuth(principal, scheme_name)` matching the route's scheme name, and `vein doctor --strict` audits a `ProxyAuth`-only workspace, an app using `vein.auth`, and a negative fixture importing raw `pkg/jwt` outside `pkg/vein/auth/`.
* **Then:** `StaticAuth` exercises the real `AuthLayer` and `OpDef.security` rules with zero test bypass branches in `AuthLayer` (CSRF runs inside `SessionAuth` and is tested via `SessionAuth`). `vein doctor --strict` exits `0` on `ProxyAuth`-only apps, exits `0` with a `pre_audit_vein_auth` `warning` on apps using `vein.auth`, and exits `2` (`error`) if raw `pkg/jwt`, raw `std.crypto.*`, or `pkg/tls*` appears outside Vein's `vein.auth` package.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### Package DAG & Quarantine Boundary

The bottom-up package DAG from [ADR-002](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary) remains intact. `vein.auth` sits above `vein.http` as an opt-in peer leaf alongside `vein.test`. Neither `vein.core`, `vein.http`, `vein.test`, nor `vein-cli` depends on `vein.auth`, `pkg/jwt`, or cryptographic `std.crypto.*`.

```text
vein.core (caps: [], deps: [])
  ├──► vein.config (caps: [.Env, .Fs])
  │      ├──► vein.http (via profile & ServerConfig)
  │      └──► vein.auth (via Profile & NonEmptySecret)
  ├──► vein.log    (caps: [.Clock, .Env, .Fs, .Stdio, .Scheduler])
  │      └──► vein.trace
  │             └──► vein.http (crypto-free, SQL-free: Authenticator, AuthLayer, ProxyAuth; Phase 2: cookies.blood)
  │                    ├──► vein.test (test_deps only, crypto-free: StaticAuth)
  │                    └──► vein.auth (OPT-IN, quarantined: JwtAuth, SessionAuth/SessionStore, Argon2id)
  └──► vein-cli    (depends only on vein.core: map, openapi, doctor quarantine rules)
```

### Request, Auth & Telemetry Data Flow

```text
Incoming HTTP / QUERY / SSE / WS Upgrade
        │
        ▼
execute_request_compiled (adapter.blood)
  ├── Local root_span: otel.Span + request_id + CORS (allow_credentials on HTTP, OPTIONS preflight & SSE)
  ▼
AuthLayer (4-hook Dispatcher wrapper: inline, worker, sse, ws_upgrade)
  │  needs { Dispatcher, Authenticator, std.Log }
  ├── 1. Normalize route_id via classify_route_id (strips compat_post_fallback suffix -> QUERY policy)
  ├── 2. Lookup precompiled CompiledRouteAuth by route_id (unknown route_id -> fail closed 401/403)
  ├── 3. Reset ctx.principal = .None unconditionally on every route (including .Public and probes)
  ├── 4. If is_probe || OpSecurity.Public -> dispatch immediately (zero authenticator I/O)
  └── 5. Build AuthHint { allowed_schemes, is_inline } -> invoke Authenticator chain:
           provide { Authenticator.None, SessionAuth(...), JwtAuth(...) }
           (rightmost runs first: JwtAuth -> SessionAuth -> Authenticator.None)
             ├── Any scheme: if !hint.allows(self.scheme_name) -> .Abstain (O(1) skip)
             ├── JwtAuth: absent Authorization -> .Abstain
             │            invalid/expired/oversize JWT -> .Rejected (401, Bearer challenge)
             │            valid JWT -> .Authenticated(Principal)
             └── SessionAuth: if hint.is_inline -> .Rejected (500 misconfiguration)
                              absent cookie -> .Abstain
                              non-safe method CSRF fail -> .Rejected (403, pre-DB header check)
                              SHA-256(token) lookup:
                                ├── DB error -> .Rejected (503 Unavailable, never 401)
                                ├── expired/missing -> .Rejected (401)
                                └── valid (+ best-effort touch_interval) -> .Authenticated(Principal)
           Evaluate .Authenticated against OpSecurity (OR across alternatives, AND across scopes):
             ├── Disallowed scheme -> 401 (SchemeNotAllowed + route WWW-Authenticate)
             ├── Missing scope -> 403 (MissingScope)
             ├── Any failure -> trace-correlated std.Log (vein.auth.scheme / vein.auth.reason)
             │                  return generic ProblemDetails (no server-only fields on Error)
             └── Pass -> set ctx.principal = .Some(principal), dispatch inner Dispatcher
  ▼
AccessRecord (all 4 emit_access call sites via one helper) + SSE/WS close logs
  (auth_scheme, tenant_id; Phase 2 adds non-secret session_ref; secrets redacted)
```

### Component Architecture & Contracts

#### 1. `vein.core` — Extended `Principal`, `OpDef.security`, OpenAPI `3.2.0` & `Error` (`caps: []`, `deps: []`)

* **Extended `Principal` (`pkg/vein/core/context.blood`):**
  * Drop `vein.core.AuthScheme`; represent scheme directly as a string so third-party authenticators add names without modifying `vein.core`.
  * Phase 1 fields (defaulted so existing literals keep compiling):
    * `pub subject: str`
    * `pub scopes: Vec<str> = []`
    * `pub scheme: str = ""`
    * `pub tenant_id: Option<str> = .None`
  * Phase 2 addition (added alongside `SessionAuth` / `examples/auth-api`):
    * `pub session_ref: Option<str> = .None` — non-secret server-side handle/row ID only (never the raw cookie secret token, because `Principal` derives `Show`).
  * `pub fn Principal.cache_scope_key(p: Principal) -> str`: returns injective length-prefixed encoding `"t${tid.len()}:${tid};s${sub.len()}:${sub}"` when `tenant_id` is `.Some(t)` and non-empty, or `"n;s${sub.len()}:${sub}"` otherwise (preventing `:` delimiter collisions). Scope-filtered query projections must also append canonicalized scopes to `scope_key`.
* **Declarative security SchemaIR (`pkg/vein/core/op.blood`):**
  * `SchemaIR` is Vein's pure declarative API model in `vein.core.op` feeding OpenAPI `3.2.0`, `vein map`, and runtime validation.
  * Add `@derive(Eq, Show, std.Json)` types:
    * `pub enum SecuritySchemeKind { HttpBearer { bearer_format: str = "JWT" }, ApiKeyHeader { header_name: str }, ApiKeyCookie { cookie_name: str } }`
    * `pub struct SecuritySchemeDef { pub name: str, pub kind: SecuritySchemeKind, pub description: str = "" }`
    * `pub struct SecurityRequirement { pub scheme: str, pub scopes: Vec<str> = [] }`
    * `pub enum OpSecurity { Inherit, Public, Require { alternatives: Vec<SecurityRequirement> } }`
  * Evaluation semantics (matching OpenAPI `3.2.0`): `alternatives` are combined with **OR**; `scopes` inside one `SecurityRequirement` are combined with **AND**; `.Require` **replaces** (does not merge with) `Registry.default_security`.
  * Add `pub security_schemes: Vec<SecuritySchemeDef> = []` and `pub default_security: Vec<SecurityRequirement> = []` to `Registry`, and `pub security: OpSecurity = .Inherit` to `OpDef`.
  * Extend `Registry.validate()` to reject: duplicate/empty scheme names; empty `header_name`/`cookie_name`; unknown scheme references in `default_security` or `op.security`; empty `OpSecurity.Require { alternatives: [] }`; and any `hb.is_probe == true` (`hb` is `HttpBinding`) operation not set to explicit `.Public`.
* **OpenAPI `3.2.0` & `vein map` (`pkg/vein/core/openapi.blood`, `cmd/vein-cli/map.blood`):**
  * Emit `components.securitySchemes` using exact JSON objects per `SecuritySchemeKind`:
    * `HttpBearer`: `{"type":"http","scheme":"bearer","bearerFormat":"<bearer_format>"}`
    * `ApiKeyHeader`: `{"type":"apiKey","in":"header","name":"<header_name>"}`
    * `ApiKeyCookie`: `{"type":"apiKey","in":"cookie","name":"__Host-<base_name>"}` (static canonical name so `./scripts/regen.sh` stays independent of `VEIN_ENV`; document dev-mode unprefixed cookie in docs)
    * Include `"description"` when non-empty.
  * Emit top-level `security` when `reg.default_security` is non-empty.
  * Pass `reg.default_security` into `write_operation`. Add `include_www_authenticate: bool` to `write_problem_response`.
  * For `.Public` ops (including probes), emit `"security": []` when `reg.default_security` is non-empty. For `.Require` ops, emit `"security": [{ "<scheme>": [...] }, ...]`.
  * Emit `"401"` (with `WWW-Authenticate` header schema) and deduplicated `"403"` `ProblemDetails` responses on both `BidiStream` (which previously returned early after writing `"403"` at line 264) and standard operations (including `is_post_compat` routes).
  * In `cmd/vein-cli/map.blood`, append ` [public]` or ` [auth: <comma-separated-schemes>]` **after** `-> ${op.name}` (e.g., `QUERY /search (worker) -> search [auth: bearer]`) to preserve existing assertion `QUERY /search (worker) -> search` in `cli_tests.blood:141`. Include `"security"` in `--json` output.
* **Error challenge & retry fields (`pkg/vein/core/error.blood`, `pkg/vein/http/problem.blood`):**
  * Phase 1: Add defaulted `www_authenticate: str = ""` to `Error.Unauthenticated` and defaulted parameter `unauthenticated(message, www_authenticate = "")` (no duplicate `*_with_*` constructor).
  * Phase 2: Add defaulted `retry_after_secs: Option<u64> = .None` to `Error.Unavailable` and defaulted parameter `unavailable(message, retry_after_secs = .None)`.
  * Never add server-only auth failure fields to `@derive(Eq, Show, std.Json)` `vein.core.Error` (would leak internal reasons or break `Eq`).
  * In `error_to_response`, prefer `Error.Unauthenticated.www_authenticate` when non-empty; static `ServerOptions.www_authenticate` stays strictly for non-`AuthLayer` custom apps. Emit `Retry-After: <s>` when `Error.Unavailable.retry_after_secs` is `.Some(s)` (Phase 2).

#### 2. `vein.http` — `AuthHint`, `Authenticator`, Single 4-Hook `AuthLayer` & `ProxyAuth`

* **Closed failure enum & tri-state outcome (`pkg/vein/http/auth.blood`):**
  * `pub enum AuthFailureReason` (9 closed, scheme-agnostic variants for server-side logs only): `MissingCredentials`, `InvalidCredentials`, `Expired`, `SchemeNotAllowed`, `MissingScope`, `TenantMismatch`, `CsrfRejected`, `UntrustedProxy`, `BackendUnavailable`, plus `as_str() -> str`.
  * `pub enum AuthOutcome`:
    * `.Authenticated(vein.core.Principal)`
    * `.Abstain` (payload-free; challenges are precomputed per route in `AuthPolicy`)
    * `.Rejected { error: vein.core.Error, reason: AuthFailureReason, scheme_name: str }` (fail closed immediately; never fall through)
  * `pub struct AuthHint { pub allowed_schemes: [str], pub is_inline: bool }` with `pub fn allows(h: AuthHint, scheme_name: str) -> bool`.
  * `pub shareable service Authenticator { fn authenticate(req: http.Request, hint: AuthHint) -> AuthOutcome }` and terminal `pub layer Authenticator.None: Authenticator` (returns `.Abstain`).
  * Multi-scheme chaining uses Blood wrapping layers: `provide { Authenticator.None, SessionAuth(s_cfg), JwtAuth(j_cfg) }` (rightmost runs first per `docs/spike-notes.md` `P0-4`). Every scheme's `needs` must be `shareable` so `AdapterWorkerCompiled` (the compiled worker-lane dispatcher wrapper) compiles cleanly (`P0-2`).
  * Every scheme checks `if !hint.allows(self.scheme_name) { return .Abstain }` before parsing headers, evaluating CSRF, running crypto, or performing I/O.
* **Precompiled `AuthPolicy` & `AuthLayer` (`pkg/vein/http/auth.blood`):**
  * Replace `AuthPolicy.compile` with `AuthPolicy.from_registry(reg: vein.core.Registry, routes: [RouteSpec]) -> Result<AuthPolicy, PolicyError>` (calling `verify_registry_routes` internally; drops redundant `RouteSpec.security`).
  * Startup checks in `AuthPolicy.from_registry`:
    * Fail if any non-probe operation resolves `.Inherit` against empty `reg.default_security` (preventing silent fail-open drift against OpenAPI `3.2.0`).
    * Fail if a blocking scheme (e.g., DB-backed `SessionAuth`) is declared on an `.Inline` or WebSocket (`BidiStream`) route.
    * Precompute per-route `allowed_schemes` and `WWW-Authenticate` header strings for `CompiledRouteAuth`.
  * `pub layer AuthLayer(policy: AuthPolicy): Dispatcher needs { Dispatcher, Authenticator, std.Log }` (explicitly omits `vein.trace.Tracer`, `std.sys.Clock`, and `inline_warn_ms` because `root_span` is local to `adapter.blood` and `Tracer` exposes no ambient span per `ADR-005`). Wraps all four hooks (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`):
    1. Normalizes `route_id` via `classify_route_id` (maps `compat_post_fallback` `POST` routes back to the owning `QUERY` route policy).
    2. Looks up `CompiledRouteAuth` by `route_id`; unknown `route_id` fails closed (`401`).
    3. Resets `ctx.principal = .None` unconditionally on **every** route (including `.Public` and probes) before dispatch.
    4. Short-circuits `is_probe` and `.Public` routes immediately (zero authenticator I/O).
    5. Calls `Authenticator.authenticate(req, hint)`.
    6. Evaluates `.Authenticated(principal)` against compiled `OpSecurity`: disallowed scheme returns `401` (`SchemeNotAllowed`) with route `WWW-Authenticate`; missing scope returns `403` (`MissingScope`).
    7. On any failure, normalizes `scheme` (values not registered in `policy` become `"unknown"`) and logs `vein.auth.scheme` and `vein.auth.reason` in a trace-correlated `std.Log` event (using `ctx.trace_id`/`ctx.request_id`). Returns generic wire `ProblemDetails`.
  * Because `on_ws_upgrade` runs strictly on the single-threaded reactor ([ADR-003](../DECISIONS.md#adr-003-dual-service-http-runtime-httpexchange--workerhandler), [ADR-017](../DECISIONS.md#adr-017-phase-3-realtime-http-sse--websocket-in-veinhttp--phase-4-peer-protocols)), WebSocket routes authenticate via inline-safe schemes (`ProxyAuth`, stateless `JwtAuth`, or a short-lived `.Worker`-minted JWT ticket verified via pure `verify_jwt`). DB-backed SSE routes run on `lane: .Worker`.
* **`ProxyAuth` migration & tri-state matrix (`pkg/vein/http/auth.blood`):**
  * Migrate `ProxyAuth(config: ProxyAuthConfig)` from a `Dispatcher` wrapper to `layer ProxyAuth(config: ProxyAuthConfig): Authenticator needs { Authenticator }` (`scheme_name: str = "proxy"`, optional `tenant_header: str = ""`; removes `public_paths` and `require_auth_by_default`).
  * Edge proxy configs (`templates/production-proxy/`) must strip incoming `x-auth-*` headers. Handlers read identity strictly from `ctx.principal`, never raw `x-auth-*` headers.

  | `proxy_secret` config | Request secret header | Subject header | `ProxyAuth` outcome |
  |---|---|---|---|
  | Configured | Wrong value | Any | `.Rejected(401, UntrustedProxy)` |
  | Configured | Missing | Any `x-auth-*` present | `.Rejected(401, UntrustedProxy)` |
  | Configured | Missing | No `x-auth-*` present | `.Abstain` |
  | Configured | Valid | Absent / empty | `.Abstain` |
  | Configured | Valid | Valid non-empty | `.Authenticated(Principal)` |
  | Absent | Ignored | Absent / empty | `.Abstain` |
  | Absent | Ignored | Valid non-empty | `.Authenticated(Principal)` |

  * Handler guards: keep `require_principal`, `require_scope`, `require_any_scope`, and add `require_tenant(ctx) -> str` (exercised in `examples/tasks-api`; drops trivial `require_tenant_match`).

#### 3. `ServiceRuntime.profile`, CORS Credentials (Phase 1), and Cookies/CSRF (Phase 2)

* **Phase 1 — `ServiceRuntime.profile` & HTTP/SSE CORS credentials (`pkg/vein/http/{runtime,cors,adapter,ws}.blood`, `pkg/vein/config/runtime.blood`):**
  * Store `pub profile: vein.config.Profile` on `ServiceRuntime` (preserving `runtime_cfg.profile` in `ServiceRuntime.init`).
  * Add `pub cors_allow_credentials: bool = false` (`VEIN_CORS_ALLOW_CREDENTIALS`) to `vein.config.ServerConfig`, `ServerOptions`, `ServeConfig.from_runtime`, and `CompiledRoutes.compile` (defaulted `allow_credentials: bool = false` so existing test call sites stay valid).
  * Reject `cors_allow_credentials && (cors_origins.is_empty() || cors_origins.contains("*"))` in **all** profiles inside `validate_runtime_config` and `CompiledRoutes.compile` (failing `http.RouteConflict.InvalidPattern`).
  * Emit `Access-Control-Allow-Credentials: true` on matched origins in `cors_config_for_routes` (or in `finalize_response` and `req.cors_preflight` `OPTIONS` responses if Phase 0 shows `http.CorsConfig` lacks `allow_credentials`) and in SSE `apply_cors_to_head`.
  * Consolidate `ws.blood`'s `origin_allowed` (`:326-339`), `adapter.blood`'s `apply_cors_to_head` (`:675-685`), and Phase 2 CSRF origin matching onto one shared origin matcher.
  * Update `probe_routes()` (`adapter.blood:48-53`) to set explicit `security: .Public`.
* **Phase 2 — `CookiePolicy` & Go 1.25 CSRF (`pkg/vein/http/cookies.blood`):**
  * Moved to Phase 2 alongside `SessionAuth` / `examples/auth-api` so Phase 1 ships zero consumer-less code (`ADR-019`).
  * `pub enum CookieSameSite { Lax, Strict, None }` (`.None` requires `Secure: true` in **all** profiles).
  * `pub struct CookiePolicy { pub base_name: str, pub profile: vein.config.Profile, pub same_site: CookieSameSite = .Lax, pub path: str = "/", pub max_age_secs: Option<u64> = .None }`.
  * `CookiePolicy.validate()` rejects empty names, pre-prefixed `"__Host-"`/`"__Secure-"` names, CRLF, non-RFC 6265 token characters, and `path != "/"` in `Production`.
  * `effective_name()` returns `"__Host-${base_name}"` in `Production` (`Secure: true`, `HttpOnly: true`, `Domain: .None`) and `base_name` in `Development`/`Test`. `extract_cookie(req)` returns `.None` for unprefixed cookies in `Production` (ignoring subdomain-tossed cookies as absent).
  * `pub struct CsrfPolicy { pub trusted_origins: Vec<str> = [] }` with a startup helper/check aligning `trusted_origins` with `ServerConfig.cors_origins`.
  * `pub fn check_cookie_csrf(req: http.Request, policy: CsrfPolicy) -> Option<AuthFailureReason>` (zero-I/O, pre-DB header check; `trusted_origins` scan is `O(n)`):
    * Safe methods (`GET`, `HEAD`, `OPTIONS`, `TRACE`, `QUERY`) pass immediately.
    * Non-safe methods (`POST` including `compat_post_fallback`, `PUT`, `PATCH`, `DELETE`):
      * Reject duplicate `Origin` or `Sec-Fetch-Site` headers, `Origin: null`, and unrecognized `Sec-Fetch-Site` values with `.Some(.CsrfRejected)`.
      * If `Sec-Fetch-Site` is present: allow `"same-origin"` or `"none"`; for `"same-site"` or `"cross-site"`, allow only if `Origin` matches `policy.trusted_origins`.
      * Else if `Origin` is present: compare `Origin` `host[:port]` authority case-insensitively against `Host` (ignoring scheme behind external TLS, matching Go 1.25 `CrossOriginProtection`) or match `policy.trusted_origins`.
      * Else (both `Sec-Fetch-Site` and `Origin` absent): allow (non-browser clients such as `curl -b`, CLI, or tests).
    * Call `check_cookie_csrf` explicitly inside `.Public` cookie-setting routes such as `POST /login` to mitigate login CSRF.

#### 4. `vein.log` & Telemetry — Failure Triage & Secret Hygiene

* **Access & realtime close logs (`pkg/vein/log/access.blood`, `pkg/vein/http/{adapter,sse,ws}.blood`):**
  * `CRI` refers to the Kubernetes Container Runtime Interface single-line structured log format used by `vein.log`.
  * Phase 1: Add `pub auth_scheme: str = ""` and `pub tenant_id: str = ""` to `AccessRecord`. Route all 4 post-auth `emit_access` sites (`finish_early_outcome:721`, SSE `:896`, WS `:988`, HTTP `:1084`) through one helper. Populate `auth_scheme` and `tenant_id` in `emit_sse_close` and `emit_ws_close_log`. Leave `adapter.blood`'s local `root_span` recording `duration_ms`, `lane`, and `http.response.status_code = 401/403`.
  * Phase 2: Add `pub session_ref: str = ""` (carrying non-secret `Principal.session_ref`) to `AccessRecord`, `emit_sse_close`, and `emit_ws_close_log`.
* **Aligned secret keys (`pkg/vein/log/redact.blood`, `cmd/vein-cli/doctor.blood`):**
  * Keep `is_sensitive_key` and `doctor.blood` `secret_field_severity` aligned on `jwt`, `session_token`, `password_hash`, `signing_key`, `hmac_key`, `cookie_key`, `session_key`, `csrf_token`, `pepper`, and `x-vein-proxy-secret` (keeping `"session"` and `"session_id"` redacted while passing non-secret `"session_ref"`). Document any intentional log-only vs config-only exclusions in `doctor.blood`.

#### 5. `vein.test` — Compact Crypto-Free Auth Test Surface

* **`StaticAuth` (`pkg/vein/test/auth.blood`):**
  * `pub layer StaticAuth(principal: vein.core.Principal, scheme_name: str): vein.http.Authenticator` (no default `"test"` string; callers pass the matching scheme name declared in `schema.blood`). Checks `hint.allows(scheme_name)` and returns `.Authenticated(principal)`. Exercises real `AuthLayer` and `OpDef.security` rules (CSRF is tested via `SessionAuth` in Phase 2).
* **Foreign `http.TestReq` wire helpers (`pkg/vein/test/client.blood`):**
  * Blood prohibits adding dot-chainable methods to foreign struct `http.TestReq`. Tests use `http.TestReq.header(...)` directly (or optional free functions in `vein.test` if added in Phase 2 for `Authorization`/`Cookie`/`Origin`).

#### 6. Phase 2 — Opt-In `pkg/vein/auth/` (`vein.auth`) & Governance (`ADR-023`)

*(Blood-dependent call internals for `pkg/jwt`, `std.crypto.argon2`, and `std.crypto.sha256` are finalized after Phase 0 `docs/spike-notes.md`; Vein-owned interfaces and invariants are locked below.)*

* **Manifest (`pkg/vein/auth/package.blood`):**
  * Depends on `vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `http`, `otel` (needed for direct `otel.Span` start/finish in `password.blood`), and Blood `(early)` `jwt`. Minimal explicit `caps` verified in Phase 0; zero SQL or Redis dependencies.
* **JWT adapter (`pkg/vein/auth/jwt.blood`):**
  * `JwtAlg` bound directly on each `JwtVerifyKey { kid, alg, key: vein.config.NonEmptySecret }` and `JwtSigningKey { kid, alg, key: vein.config.NonEmptySecret }` (removes duplicate `JwtConfig.allowed_algs`).
  * `JwtConfig` (`scheme_name = "bearer"`, `issuer`, `audience`, `clock_skew_secs = 30u64`, `expected_typ: Option<str> = .None`, `tenant_claim: str = "tenant_id"`, `max_token_bytes: usize = 8192`, `signing_key`, `verify_keys`).
  * `pub fn JwtConfig.init(raw: JwtConfig, profile: vein.config.Profile) -> Result<JwtConfig, JwtConfigError> needs { std.Log }`: validates non-empty `issuer`/`audience`/`verify_keys`, unique `kid`s, bounded `clock_skew_secs`, and emits one `Production` pre-audit `Warn` log.
  * Claim-to-`Principal` mapping: `sub` (required non-empty) -> `subject`; `exp` (required) + `nbf` checked against `std.sys.Clock`; `scope` (space-delimited) or `scp` (array) -> `scopes`; `tenant_claim` -> `tenant_id`; `scheme = config.scheme_name`. Reject tokens exceeding `max_token_bytes` before parsing. Require `kid` when `verify_keys.len() > 1` (single verify key allowed when `kid` absent). Never accept `alg: none`.
  * `pub fn sign_jwt(config: JwtConfig, claims: JwtClaims) -> str needs { std.sys.Clock }`.
  * `pub fn verify_jwt(config: JwtConfig, token: str) -> Result<JwtClaims, JwtVerifyError> needs { std.sys.Clock }` — pure verifier enabling inline verification of `.Worker`-minted WebSocket tickets. Prefer `Sec-WebSocket-Protocol` subprotocol transport (or a single-use query parameter with mandatory proxy and access-log query-string scrubbing).
  * `pub layer JwtAuth(config: JwtConfig): vein.http.Authenticator needs { vein.http.Authenticator, std.sys.Clock }`: skips via `hint.allows`, abstains on absent `Authorization`, fails closed (`.Rejected(401, InvalidCredentials/Expired, Bearer challenge)`) on invalid/malformed tokens.
* **Opaque cookie sessions (`pkg/vein/auth/session.blood`):**
  * `StoredSession { session_ref, token_hash_hex, subject, scopes, tenant_id, created_at_unix, last_seen_unix, expires_at_unix }`.
  * `pub shareable service SessionStore`:
    * `fn get_by_token_hash(token_hash_hex: str) -> Option<StoredSession> fails { SessionStoreError }`
    * `fn put(session: StoredSession) fails { SessionStoreError }`
    * `fn rotate(old_session_ref: str, new_session: StoredSession) fails { SessionStoreError }` (atomic transaction in SQLite; errors if `old_session_ref` is missing)
    * `fn touch(session_ref: str, last_seen_unix: i64) fails { SessionStoreError }`
    * `fn delete_by_id(session_ref: str) fails { SessionStoreError }`
    * *(Unused `delete_by_subject` / `revoke_subject_sessions` dropped per `ADR-019`.)*
  * `pub fn SessionConfig.init(raw: SessionConfig, profile: vein.config.Profile) -> Result<SessionConfig, SessionConfigError> needs { std.Log }`: validates `CookiePolicy`, TTLs, and `CsrfPolicy`/`cors_origins` alignment; emits one `Production` pre-audit `Warn` log.
  * Lifecycle helpers (32-byte / 256-bit OS CSPRNG `base64url` unpadded secret hashed with `std.crypto.sha256` before crossing `SessionStore`; non-secret `session_ref` stored separately; periodic expired-session deletion documented for apps):
    * `create_session(config, subject, scopes, tenant_id) -> (SessionToken, SetCookieHeader) needs { SessionStore, std.sys.Clock, std.sys.Random }`
    * `rotate_session(config, old_session_ref, subject, scopes, tenant_id) -> (SessionToken, SetCookieHeader) needs { SessionStore, std.sys.Clock, std.sys.Random }`
    * `revoke_session(config, session_ref) -> SetCookieHeader needs { SessionStore }`
  * `pub layer SessionAuth(config: SessionConfig): vein.http.Authenticator needs { vein.http.Authenticator, SessionStore, std.sys.Clock, std.Log }`: skips via `hint.allows`; rejects `hint.is_inline == true` with `500` misconfiguration; abstains on missing cookie; runs `check_cookie_csrf` **before** `SessionStore.get_by_token_hash` (`403`, `CsrfRejected`); maps `SessionStoreError` on read to `503 Unavailable` (never `401`); treats `SessionStore.touch` errors as best-effort `Warn` logs (never `503` on a valid read); sets `Principal.session_ref = .Some(stored.session_ref)`.
* **Fail-fast concurrency-capped `Argon2id` (`pkg/vein/auth/password.blood`):**
  * `PasswordHasherConfig` (`memory_kib`, `iterations`, `parallelism`, `max_concurrent`, `max_memory_kib`, `max_password_bytes = 1024`, `retry_after_secs = 1u64`). Enforces OWASP Argon2id minimum cost floors outside `Development`/`Test`. Provides `PasswordHasherConfig.for_tests()` for fast deterministic unit tests.
  * `pub fn PasswordHasher.new(cfg: PasswordHasherConfig, profile: vein.config.Profile, serve_workers: usize) -> Result<PasswordHasher, PasswordConfigError> needs { std.Log }`: computes `effective_max = max(1, min(cfg.max_concurrent, serve_workers - 1))` (emitting a startup `Warn` when clamped or when `ServeConfig.workers == 1`), checks `effective_max * cfg.memory_kib <= cfg.max_memory_kib`, and emits one `Production` pre-audit `Warn` log.
  * Linear/shared handle (`new`, `share`, `release`, `hash_password`, `verify_password`; unused `Argon2Stats` dropped per `ADR-019`). Enforces `max_password_bytes` before hashing. Acquires non-blocking `try_acquire` permit with mandatory `defer` release on every exit path; when saturated, immediately returns `vein.core.unavailable("password hashing overloaded", .Some(cfg.retry_after_secs))` (`503` + `Retry-After`). Emits `vein.auth.argon2_hash` / `vein.auth.argon2_verify` spans via direct `otel.Span` start/finish (avoiding Blood closure `needs` restrictions where closures cannot carry arbitrary service effects). Document dummy-hash verification on unknown usernames to reduce timing side channels.
* **Governance & `vein doctor --strict` (`cmd/vein-cli/doctor.blood`, `docs/DECISIONS.md`, `SECURITY.md`):**
  * Append `ADR-023` (*Pluggable Core Auth Seams & Quarantined Pre-Audit `vein.auth`*) refining `ADR-009`, `ADR-018`, and `ADR-019` item 5 (updating `docs/DECISIONS.md` Summary Index with lowercase `refined by ADR-023`).
  * `doctor.blood` normalizes scanned paths via `std.path.normalize`. Keeps `pkg/tls*`, `run_tls*`, `bls`, `kzg`, `merkle`, `secp256k1`, and `blake3` as `error` (`exit 2`) everywhere. Keeps raw `pkg/jwt` and raw `std.crypto.*` (except `SipKey`, `Secret`, `SecretBytes`, `Wipe`) as `error` (`exit 2`) everywhere outside Vein's own `vein.auth` package (identified by manifest name + root-relative normalized path, exempting only `"jwt"` in `pkg/vein/auth/package.blood`).
  * Document how external consumer `workspace.blood` files declare deduplicated transitive `jwt` `grants` when depending on `vein.auth` without tripping `doctor --strict`.
  * Emit `severity: "warning"`, `code: "pre_audit_vein_auth"` (`exit 0` under `--strict`) when a package depends on `"vein.auth"`.
  * Replace naive `for_tests(` grep checks with `Profile`-aware runtime Argon2 floor validation (or explicitly exclude `pkg/vein/auth/password.blood`'s own definition line) so `./scripts/check.sh` passes on Vein itself.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Put `pkg/jwt` and `std.crypto.argon2` Directly Inside `vein.http`

* **Pros:** Single import (`vein.http`) for HTTP, JWT, session, and password helpers; fewer manifests.
* **Cons:** Forces `ProxyAuth`-only microservices to depend on `(early)` `pkg/jwt`, transitive crypto grants, and pre-audit crypto, breaking [ADR-002](../DECISIONS.md#adr-002-zero-cap-pure-veincore-bottom-up-dag--sql-free-boundary) capability minimalism and skipping external verification of the `Authenticator` seam.
* **Decision:** Keep `vein.http` crypto-free and quarantine pre-audit crypto in opt-in `pkg/vein/auth/`.

### Alternative B: Ban All JWT and Password Primitives in `vein.*` Until Blood Completes a Crypto Audit

* **Pros:** Zero `(early)` dependencies in Vein and no refinement to [ADR-009](../DECISIONS.md#adr-009-external-tls-termination--surgical-unaudited-crypto-ban) or [ADR-018](../DECISIONS.md#adr-018-v010-release-target--auth-ergonomics-security-suite-benchmarks-examples--packaging).
* **Cons:** Delays validating JWT/session ergonomics and surfacing upstream `pkg/jwt`/`std.crypto.argon2` bugs while leaving pre-alpha users to hand-roll unsafe auth code.
* **Decision:** Ship misuse-resistant pre-alpha wrappers in quarantined `pkg/vein/auth/` with explicit pre-audit warnings; Vein reaches `1.0` only after Blood stabilizes and audits its crypto stack.

### Alternative C: Split Opaque `SessionAuth` Into a Separate `vein.session` Package

* **Pros:** Cookie-only apps avoid importing `pkg/jwt`.
* **Cons:** Fragments `blood map --sig 'vein.*'` while at-rest token hashing still requires `std.crypto.sha256` (pre-audit).
* **Decision:** Keep `JwtAuth`, `SessionAuth`, and `PasswordHasher` together in opt-in `vein.auth` (apps wanting zero crypto can compose a custom `Authenticator` over `vein.http`'s cookie/CSRF helpers).

### Alternative D: Require `--allow-preaudit-auth` in `vein doctor --strict`

* **Pros:** Forces an explicit CLI flag acknowledgment in CI.
* **Cons:** Adds CI flag overhead for every project already opting explicitly into `vein.auth`.
* **Decision:** Emit structured `pre_audit_vein_auth` `warning` (`exit 0`) plus a `Production` startup `Warn` log while keeping raw `pkg/jwt`/`std.crypto.*` as `error` (`exit 2`) outside `vein.auth`.

### Alternative E: Build In-Process Realtime Revocation (`disconnect_subject` / `disconnect_session`) Now

* **Pros:** Lets a single-node app close active WebSockets directly from `POST /logout`.
* **Cons:** Blood `v0.0.23`'s `http.SseHub` lacks `close_conn(conn_id)`, `WsSender.close` drops under full 64-slot queues, and process-local revocation fails at `replicas >= 2`.
* **Decision:** Defer to `v0.2+` shared pub/sub and upstream `http.SseHub` socket-close support.

### Alternative F: Keep `OpDef.security` Documentation-Only

* **Pros:** No compiled route-security table in `vein.http`.
* **Cons:** Duplicates access policy across `schema.blood`, `ProxyAuthConfig.public_paths`, and handlers, recreating doc-vs-runtime drift ([ADR-014](../DECISIONS.md#adr-014-two-tier-blood-native-composition-wrapping-layers--plain-functions)).
* **Decision:** Compile `AuthPolicy.from_registry(reg, routes)` and enforce `OpDef.security` in `AuthLayer`, retiring `public_paths`.

### Alternative G: Add `Principal.roles` (`require_role` / `require_any_role`) Alongside `Principal.scopes`

* **Pros:** Familiar RBAC vocabulary.
* **Cons:** Duplicates the same `Vec<str>` membership check under two names on `Principal` and `vein.http`, violating [ADR-019](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification).
* **Decision:** Keep `scopes` only (apps can prefix `"role:*"` scopes or load typed domain records) while retaining `tenant_id` for `QueryCache` isolation.

### Alternative H: Use a Blocking Concurrency Semaphore for `Argon2id`

* **Pros:** Queues burst logins instead of shedding with `503`.
* **Cons:** Parks `WorkerPool` threads (default `4`), starving unrelated routes and tripping global `OffloadGate` (`503`).
* **Decision:** Use non-blocking fail-fast `try_acquire` returning `503` + `Retry-After`.

### Alternative I: Omit `Argon2id` From `vein.auth`

* **Pros:** Removes password crypto from `vein.auth`.
* **Cons:** Leaves app authors to hit `WorkerPool` starvation and RFC 9106 memory exhaustion on their own.
* **Decision:** Include `PasswordHasher` with bounded memory, `effective_max`, OWASP production floors, and non-blocking shedding (gated on Phase 0).

### Alternative J: Fail-Closed CSRF (`403`) When Both `Sec-Fetch-Site` and `Origin` Are Absent

* **Pros:** Rejects cookie-bearing non-safe requests from any client omitting fetch-metadata headers.
* **Cons:** Breaks `curl -b`, CLI tools, and automated tests while adding negligible protection against modern browsers (which send `Sec-Fetch-Site` on cross-site requests).
* **Decision:** Follow Go 1.25 `CrossOriginProtection` semantics (allow when both headers are absent; reject cross-site/untrusted `Sec-Fetch-Site` and mismatched `Origin`).

### Alternative K: Dynamic Trait Chain (`Vec<dyn Authenticator>`)

* **Pros:** Familiar OOP chaining syntax.
* **Cons:** Blood traits are not effect-polymorphic ([ADR-014](../DECISIONS.md#adr-014-two-tier-blood-native-composition-wrapping-layers--plain-functions)), so dynamic traits cannot hold per-scheme `needs { SessionStore, Clock }`.
* **Decision:** Use wrapping layers on `shareable service Authenticator` with tri-state `AuthOutcome`.

### Alternative L: Single Combined Implementation Milestone

* **Pros:** One pull request.
* **Cons:** Stalls crypto-free core seams behind `(early)` Blood `pkg/jwt`/`argon2` spike risks.
* **Decision:** Deliver sequentially across Phase 0 (spike) -> Phase 1 (crypto-free core) -> Phase 2 (cookies/CSRF + opt-in `vein.auth`).

--------------------------------------------------------------------------------

## Non-Functional Requirements

* **Security & Privacy:**
  * `pkg/tls*`, `run_tls*`, `bls`, `kzg`, `merkle`, `secp256k1`, `blake3`, and raw `pkg/jwt`/`std.crypto.*` (except `SipKey`, `Secret`, `SecretBytes`, `Wipe`) remain `error` (`exit 2`) outside Vein's `vein.auth` package.
  * `JwtAuth` binds `alg` per key, rejects `alg: none`, validates `iss`/`aud`/`exp`/`nbf`/`sub` via `std.sys.Clock`, caps token length, and stores keys in `NonEmptySecret`/`std.Redacted<str>`.
  * Session secrets use 32-byte OS CSPRNG entropy, are hashed with `std.crypto.sha256` before crossing `SessionStore`, rotate atomically, and never appear on `Principal` (`session_ref` is non-secret).
  * `Production` cookies enforce `__Host-`, `Secure`, `HttpOnly`, `Path=/`, and no `Domain`. `cors_allow_credentials: true` rejects `"*"`/empty origins across all profiles on HTTP, `OPTIONS`, and SSE.
  * Phase 2 adds `pkg/vein/auth` to `scripts/security-check.sh` (`--asan`, `--ubsan`, and VM `--fuzz 100`).
* **Performance & Latency:**
  * `AuthPolicy.from_registry` precomputes route policies once at startup; public and probe routes skip `Authenticator`; `AuthHint` skips disallowed schemes in O(1).
  * `SessionAuth` throttles sliding-expiry `SessionStore.touch` writes via `touch_interval_secs` and treats touch failures as non-fatal `Warn` logs.
  * `PasswordHasher` enforces `effective_max` and `effective_max * memory_kib <= max_memory_kib` with non-blocking `try_acquire`.
  * `vein.core` keeps `std.json.format_pretty` and adds focused `test` blocks under `--engine vm` (baseline: `Registry validation` already exceeds 64 MiB under `--engine vm`, `6/7` VM, `7/7` native per `ADR-007`).
* **Rollout & Rollback:**
  * Phase 0 lands `docs/spike-notes.md`; Phase 1 lands crypto-free core seams + `ProxyAuth` migration + regenerated `examples/*/{registry,openapi}.json`; Phase 2 lands `cookies.blood`, `pkg/vein/auth/`, `ADR-023`, `doctor.blood`, and `examples/auth-api`.
  * Existing `ProxyAuth` callers migrate directly to `AuthLayer` + `Authenticator.None` + `ProxyAuth` (zero deprecated aliases per [ADR-001](../DECISIONS.md#adr-001-track-latest-blood--zero-backward-compatibility) and [ADR-019](../DECISIONS.md#adr-019-agent-first-ergonomics-p0-scaffoldopenapi-fixes--pre-v010-surface-simplification)).
  * Phase 2 reverts independently without modifying `ProxyAuth`-based services.

## Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Phase 0 no-go on `(early)` `pkg/jwt` or `std.crypto.argon2` | Blocks part or all of `vein.auth` | Phase 1 stays crypto-free; defer only the failing primitive per Open Questions 1–2 fallbacks. |
| Pre-audit Blood crypto defect in `vein.auth` | Vulnerability in apps opting into `vein.auth` | Isolate in opt-in `vein.auth`, emit `pre_audit_vein_auth` `warning` + `Production` startup `Warn` log, recommend external proxy for production TLS/JWT. |
| Argon2id login DoS with rate limiting deferred (`ADR-016`) | Login saturation returns `503` | Non-blocking `try_acquire` sheds excess logins without starving `GET` routes; ship commented edge rate-limit snippets in `templates/production-proxy/`. |
| SQLite `SQLITE_BUSY` & unbounded session growth | Touch contention or disk growth | `touch_interval_secs` throttles writes; failed `touch` logs `Warn` instead of `503`; document periodic expired-session deletion. |
| Active SSE/WS streams outlive logout/revocation | Stale realtime access until `v0.2+` | Short token/stream TTLs and explicit docs until upstream `http.SseHub.close_conn` and shared pub/sub arrive. |
| Headerless non-browser CSRF allowance | Non-browser clients bypass fetch-metadata check | Enforce `SameSite=Lax`/`Strict` defaults and require `Origin`/`Sec-Fetch-Site` when present; reject `Origin: null` and duplicates. |
| Multi-replica JWT key rotation | Transient `401` during rollout | `kid`-keyed overlapping `verify_keys` with explicit `expected_typ` and bounded `clock_skew_secs`. |

## Future Improvements

* **Distributed realtime revocation (`v0.2+`):** Add cross-replica `disconnect_subject` / `disconnect_session` once Redis/external pub/sub and upstream `http.SseHub.close_conn` exist (alongside fixing `WsSender.close` backpressure delivery).
* **Remote JWKS fetcher with SSRF guards:** Add bounded cached JWKS discovery when a concrete consumer demands OIDC discovery.
* **Post-audit promotion of `vein.auth`:** Remove the `pre_audit_vein_auth` warning and `Production` startup notice after upstream Blood audits `std.crypto` and `pkg/jwt`.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Phasing & Checkpoints

Deliver in 3 sequential phases mapped 1:1 to GitHub Issues (each PR keeps `./scripts/check.sh` green; `./scripts/security-check.sh` applies to code Phases 1–2):

* **Phase 0 — Empirical Blood `v0.0.23` Spike (Item 1):** Run a throwaway spike under `cmd/spike-auth/` (deleted before merge) validating Open Questions 1–4; record results in `docs/spike-notes.md`.
  * *Checkpoint:* `docs/spike-notes.md` updated, `cmd/spike-auth/` deleted, `./scripts/check.sh` passes.
* **Phase 1 — Crypto-Free Core Seams (Items 2–16):** Implement `vein.core`, `vein.config`, `vein.log`, `vein.http`, `vein.test`, `vein-cli` (`map`, `scaffold.blood`), `examples/tasks-api`, and `templates/production-proxy/` migrations with zero unaudited crypto dependencies.
  * *Checkpoint:* `./scripts/regen.sh && ./scripts/check.sh && ./scripts/security-check.sh` pass with `0` dead definitions and `0` OpenAPI/registry/Caddyfile drift.
* **Phase 2 — Cookies/CSRF, Opt-In `pkg/vein/auth/`, Governance & SQLite Example (Items 17–29):** Add `session_ref`/`retry_after_secs`, `cookies.blood`, `pkg/vein/auth/`, `doctor.blood`, `ADR-023`, `examples/auth-api/`, `.agents/hooks/guard-generated.py`, script updates, and doc sync.
  * *Checkpoint:* `./scripts/regen.sh && ./scripts/check.sh && ./scripts/security-check.sh` pass, plus live `curl` verification of `examples/auth-api` and negative-fixture `vein doctor --strict` tests.

### Target Files to Create/Modify

#### Phase 0 — Blood `v0.0.23` Empirical Spike

##### 1. `docs/spike-notes.md` (Modify)
* **Type / Scope:** Empirical toolchain reference doc
* **Rationale & Proposed Changes:** Record findings from throwaway `cmd/spike-auth/` under `## Auth & Crypto Spike` covering: (a) `pkg/jwt` algorithms, `kid`, custom claims, `std.sys.Clock`, `alg: none` rejection, `caps`, and transitive `grants`; (b) `std.crypto.argon2` and `std.crypto.sha256` APIs, `Secret`/`Wipe`, `--opt 3` latency, peak RSS, and `--engine vm` limits; (c) `http.Cookie.{format, get}`, multi-`Set-Cookie` preservation, and `http.CorsConfig.allow_credentials`; (d) `@derive(std.Json)` decoding of older `registry.json` files and `vein.core` VM test headroom. Delete `cmd/spike-auth/` before committing.

#### Phase 1 — Crypto-Free Core Seams (`vein.core`, `vein.config`, `vein.log`, `vein.http`, `vein.test`, `vein-cli`)

##### 2. `pkg/vein/core/context.blood` (Modify)
* **Type / Scope:** Pure core library (`caps: []`, `deps: []`)
* **Rationale & Proposed Changes:** Extend `Principal` with defaulted fields `scopes: Vec<str> = []`, `scheme: str = ""`, and `tenant_id: Option<str> = .None`. Add `Principal.cache_scope_key(p: Principal) -> str` returning `"t${tid.len()}:${tid};s${sub.len()}:${sub}"` when `tenant_id` is `.Some(t)` and non-empty, else `"n;s${sub.len()}:${sub}"`.

##### 3. `pkg/vein/core/error.blood` (Modify)
* **Type / Scope:** Pure core library (`caps: []`, `deps: []`)
* **Rationale & Proposed Changes:** Add defaulted `www_authenticate: str = ""` to `Error.Unauthenticated` and update `unauthenticated(message, www_authenticate = "")`. Do not add server-only auth failure fields to `vein.core.Error`.

##### 4. `pkg/vein/core/op.blood` (Modify)
* **Type / Scope:** Pure core `SchemaIR` (`caps: []`, `deps: []`)
* **Rationale & Proposed Changes:** Add `@derive(Eq, Show, std.Json)` `SecuritySchemeKind`, `SecuritySchemeDef`, `SecurityRequirement`, and `OpSecurity` (`.Inherit`, `.Public`, `.Require { alternatives }`) with OpenAPI `3.2.0` AND/OR semantics (OR across `alternatives`, AND across `scopes`, `.Require` replaces `default_security`). Add defaulted `security_schemes`, `default_security`, and `OpDef.security = .Inherit`. Update `Registry.validate()` to reject duplicate/empty scheme names, empty header/cookie names, unknown scheme refs, empty `.Require { alternatives: [] }`, and non-`.Public` `is_probe == true` ops.

##### 5. `pkg/vein/core/openapi.blood` (Modify)
* **Type / Scope:** Pure core OpenAPI `3.2.0` exporter (`caps: []`, `deps: []`)
* **Rationale & Proposed Changes:** Emit `components.securitySchemes` using exact JSON shapes per `SecuritySchemeKind` (using canonical `"__Host-<base_name>"` for `ApiKeyCookie`) and top-level `security` when present. Pass `reg.default_security` into `write_operation`. Add `include_www_authenticate: bool` to `write_problem_response`. Emit `"security": []` on `.Public` ops when `default_security` is non-empty, `"security"` arrays on `.Require`, and `"401"` (with `WWW-Authenticate` header schema) + deduplicated `"403"` on both `BidiStream` (avoiding duplicate `"403"` key after line 264) and standard ops (including `is_post_compat`).

##### 6. `pkg/vein/core/core_tests.blood` (Modify)
* **Type / Scope:** Core unit & property tests
* **Rationale & Proposed Changes:** Add focused `test` blocks covering `Principal` defaults + collision-free `cache_scope_key`, `Registry.validate()` rules, `@derive(std.Json)` round-trip and backward compatibility with pre-security `registry.json`, OpenAPI `3.2.0` output (including `BidiStream` unique JSON keys and `is_post_compat`), and `Error.Unauthenticated.www_authenticate`.

##### 7. `pkg/vein/config/runtime.blood` & `pkg/vein/config/config_tests.blood` (Modify)
* **Type / Scope:** Config loader & tests (`caps: [.Env, .Fs]`)
* **Rationale & Proposed Changes:** Add `pub cors_allow_credentials: bool = false` (`VEIN_CORS_ALLOW_CREDENTIALS`) to `ServerConfig` and `server_env_keys()`. Fail `validate_runtime_config` in **all** profiles when `cors_allow_credentials` is `true` and `cors_origins` is empty or contains `"*"`. Add unit tests.

##### 8. `pkg/vein/log/access.blood`, `pkg/vein/log/redact.blood`, & `pkg/vein/log/log_tests.blood` (Modify)
* **Type / Scope:** `CRI` logging, redaction & tests
* **Rationale & Proposed Changes:** Add defaulted `auth_scheme: str = ""` and `tenant_id: str = ""` to `AccessRecord`. Expand `is_sensitive_key` with `jwt`, `session_token`, `password_hash`, `signing_key`, `hmac_key`, `cookie_key`, `session_key`, `csrf_token`, `pepper`, and `x-vein-proxy-secret` (keeping `"session"` and `"session_id"` redacted and preserving non-secret `"session_ref"`). Add regression tests.

##### 9. `pkg/vein/http/problem.blood` (Modify)
* **Type / Scope:** RFC 9457 error response mapper
* **Rationale & Proposed Changes:** Prefer `Error.Unauthenticated.www_authenticate` when non-empty; keep static `ServerOptions.www_authenticate` strictly for non-`AuthLayer` custom apps.

##### 10. `pkg/vein/http/auth.blood` (Modify)
* **Type / Scope:** Core HTTP auth seam & guards (`namespace vein.http`)
* **Rationale & Proposed Changes:** Implement:
  * 9-variant closed `AuthFailureReason` (`MissingCredentials`, `InvalidCredentials`, `Expired`, `SchemeNotAllowed`, `MissingScope`, `TenantMismatch`, `CsrfRejected`, `UntrustedProxy`, `BackendUnavailable`) + `as_str()`.
  * `AuthOutcome` (`.Authenticated(vein.core.Principal)`, payload-free `.Abstain`, `.Rejected { error, reason, scheme_name }`).
  * `AuthHint { allowed_schemes: [str], is_inline: bool }` + `allows()`, `shareable service Authenticator { fn authenticate(req, hint) -> AuthOutcome }`, and terminal `Authenticator.None`.
  * `AuthPolicy.from_registry(reg, routes) -> Result<AuthPolicy, PolicyError>` (calling `verify_registry_routes`, failing on non-probe `.Inherit` with empty `default_security` or blocking schemes on `.Inline`/WS routes, precomputing per-route `WWW-Authenticate`).
  * 4-hook `AuthLayer(policy) needs { Dispatcher, Authenticator, std.Log }`: normalizes `route_id` via `classify_route_id`, fails closed on unknown `route_id`, resets `ctx.principal = .None` unconditionally on every route, short-circuits probes/`.Public`, maps scheme mismatch to `401` (`SchemeNotAllowed`) + route `WWW-Authenticate`, normalizes unregistered `scheme` values to `"unknown"`, and emits trace-correlated `std.Log` events (`vein.auth.scheme`/`vein.auth.reason`).
  * Migrated `layer ProxyAuth(config): Authenticator needs { Authenticator }` following the tri-state matrix in Technical Plan §2.
  * Keep `require_principal`, `require_scope`, `require_any_scope`; add `require_tenant(ctx) -> str` (no `require_tenant_match`).

##### 11. `pkg/vein/http/cors.blood`, `pkg/vein/http/adapter.blood`, `pkg/vein/http/server.blood`, `pkg/vein/http/runtime.blood`, `pkg/vein/http/sse.blood`, & `pkg/vein/http/ws.blood` (Modify)
* **Type / Scope:** HTTP runtime, CORS, SSE & WebSocket adapters
* **Rationale & Proposed Changes:**
  * `adapter.blood`: Add `pub cors_allow_credentials: bool = false` to `ServerOptions`; default `allow_credentials: bool = false` on `CompiledRoutes.compile` and fail `http.RouteConflict.InvalidPattern` when `allow_credentials` is `true` with wildcard or empty origins; emit `Access-Control-Allow-Credentials: true` on matched origins in `finalize_response` and `req.cors_preflight` `OPTIONS` responses if Phase 0 shows `http.CorsConfig` lacks `allow_credentials`; update `probe_routes()` (`:48-53`) with explicit `security: .Public`; route all 4 post-auth `emit_access` sites (`:721`, `:896`, `:988`, `:1084`) through one helper populating `auth_scheme` and `tenant_id`.
  * `server.blood`: Pass `cors_allow_credentials` into `CompiledRoutes.compile` at lines 531 and 582.
  * `cors.blood` & `ws.blood`: Thread `allow_credentials: bool` through `cors_config_for_routes`; consolidate `ws.blood`'s `origin_allowed` (`:326-339`) and `adapter.blood`'s `apply_cors_to_head` (`:675-685`) onto one shared origin matcher.
  * `runtime.blood`: Expose `pub profile: vein.config.Profile` on `ServiceRuntime` and forward `cors_allow_credentials` in `ServeConfig.from_runtime`.
  * `sse.blood` & `ws.blood`: Emit `auth_scheme` and `tenant_id` in `emit_sse_close` and `emit_ws_close_log`.

##### 12. `pkg/vein/http/http_tests.blood` & `pkg/vein/http/security_tests.blood` (Modify)
* **Type / Scope:** HTTP unit & security tests
* **Rationale & Proposed Changes:** Migrate `ProxyAuth` tests to `AuthLayer` + `Authenticator.None` + `ProxyAuth`. Test `AuthHint` short-circuiting, `ProxyAuth` tri-state matrix, `.Abstain` vs fail-closed `.Rejected` vs `503`, `AuthPolicy.from_registry` startup failures, scheme mismatch (`401` + `SchemeNotAllowed`), `compat_post_fallback` normalization, unconditional `ctx.principal = .None` on `.Public`/probes, unknown `route_id` fail-closed, and HTTP/`OPTIONS`/SSE `cors_allow_credentials`.

##### 13. `pkg/vein/test/auth.blood`, `pkg/vein/test/client.blood`, & `pkg/vein/test/test_tests.blood` (Create / Modify)
* **Type / Scope:** Consumer-only test harness (`test_deps`, crypto-free)
* **Rationale & Proposed Changes:** Create `pkg/vein/test/auth.blood` with `pub layer StaticAuth(principal: vein.core.Principal, scheme_name: str): vein.http.Authenticator` (no default `"test"` string). Update `TestExchange` `CompiledRoutes.compile` call sites in `pkg/vein/test/client.blood` (lines 14, 18, 29). Add unit tests verifying `StaticAuth` exercises real `AuthLayer` + `OpDef.security` (tests use `http.TestReq.header(...)` directly).

##### 14. `cmd/vein-cli/map.blood` & `cmd/vein-cli/cli_tests.blood` (Modify)
* **Type / Scope:** Vein CLI (`vein map`) & tests (depends only on `vein.core`)
* **Rationale & Proposed Changes:** Append ` [public]` or ` [auth: <comma-separated-schemes>]` **after** `-> ${op.name}` (preserving `QUERY /search (worker) -> search` in `cli_tests.blood:141`) and add `"security"` to `--json` output. Update `cli_tests.blood`.

##### 15. `examples/tasks-api/{schema,app,main,tasks_tests}.blood` (Modify) & `examples/{notes-api,realtime-chat,tasks-api}/{registry,openapi}.json` (Regenerate)
* **Type / Scope:** Reference SQLite CRUD example & generated artifacts
* **Rationale & Proposed Changes:** Add `security_schemes` (`proxy`), `default_security`, explicit `.Public` on `/healthz`/`/readyz`, and scopes (`tasks:read`, `tasks:write`) in `schema.blood`. Migrate `main.blood` and `tasks_tests.blood` to `AuthLayer` + `Authenticator.None` + `ProxyAuth` (removing `public_paths`). Exercise `require_tenant` and `p.cache_scope_key()` in `app.blood`. Run `./scripts/regen.sh`.

##### 16. `templates/production-proxy/{Caddyfile,envoy.yaml,README.md}` & `cmd/vein-cli/scaffold.blood` (Modify)
* **Type / Scope:** Edge reverse-proxy blueprints & CLI scaffold
* **Rationale & Proposed Changes:** Document stripping incoming `x-auth-*` headers, update comments to `AuthLayer` + `ProxyAuth` (with optional `X-Auth-Tenant`), and add commented `/login` rate-limit snippets. Keep `cmd/vein-cli/scaffold.blood` synced with `templates/production-proxy/Caddyfile` (`scripts/check.sh:75-76`).

#### Phase 2 — Cookies/CSRF, Opt-In `pkg/vein/auth/`, Governance & SQLite Auth Reference Example

##### 17. `pkg/vein/core/{context,error}.blood`, `pkg/vein/http/problem.blood`, `pkg/vein/log/access.blood`, & `pkg/vein/http/{adapter,sse,ws}.blood` (Modify)
* **Type / Scope:** Phase 2 core/logging additions supporting `SessionAuth` & `PasswordHasher`
* **Rationale & Proposed Changes:** Add `pub session_ref: Option<str> = .None` to `Principal` (`context.blood`), `pub retry_after_secs: Option<u64> = .None` to `Error.Unavailable` + `unavailable(message, retry_after_secs = .None)` (`error.blood`), `Retry-After` header emission (`problem.blood`), and `pub session_ref: str = ""` on `AccessRecord` + `emit_sse_close` + `emit_ws_close_log` (preserving non-secret `session_ref` in `redact.blood`).

##### 18. `pkg/vein/http/cookies.blood` (Create)
* **Type / Scope:** Crypto-free cookie policy & Go 1.25 CSRF guard (`namespace vein.http`)
* **Rationale & Proposed Changes:** Define `CookieSameSite { Lax, Strict, None }` (`.None` requires `Secure` in all profiles), `CookiePolicy` (RFC 6265 validation, `__Host-` in `Production`, `extract_cookie` returning `.None` on unprefixed cookies in `Production`), `CsrfPolicy` + alignment helper with `ServerConfig.cors_origins`, and `check_cookie_csrf(req, policy)` (Go 1.25 case-insensitive `Origin` `host[:port]` vs `Host`, rejecting `Origin: null`, duplicate headers, and unknown `Sec-Fetch-Site`, reusing the shared origin matcher from Item 11).

##### 19. `workspace.blood` (Modify)
* **Type / Scope:** Workspace manifest
* **Rationale & Proposed Changes:** Add deduplicated transitive `grants` required by Blood `(early)` `pkg/jwt` (verified in Phase 0).

##### 20. `pkg/vein/auth/package.blood` (Create)
* **Type / Scope:** Opt-in auth package manifest (`vein.auth`)
* **Rationale & Proposed Changes:** Depend on `vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `http`, `otel`, and `(early)` `jwt`, with minimal explicit `caps` verified in Phase 0. Zero SQL/Redis deps.

##### 21. `pkg/vein/auth/jwt.blood` (Create)
* **Type / Scope:** JWT adapter (`namespace vein.auth`; Blood internals finalized after Phase 0)
* **Rationale & Proposed Changes:** Implement per-key `JwtAlg` on `JwtVerifyKey`/`JwtSigningKey` (no `allowed_algs`), `JwtConfig.init(raw, profile) needs { std.Log }`, `JwtClaims` -> `Principal` mapping, `max_token_bytes` cap, `kid` rules, optional `expected_typ`, `sign_jwt`, pure `verify_jwt`, and `layer JwtAuth(config)`. Reject `alg: none`.

##### 22. `pkg/vein/auth/session.blood` (Create)
* **Type / Scope:** Opaque cookie session authenticator & helpers (`namespace vein.auth`; Blood internals finalized after Phase 0)
* **Rationale & Proposed Changes:** Define `StoredSession`, `shareable service SessionStore` (`get_by_token_hash`, `put`, atomic `rotate`, `touch`, `delete_by_id`; no `delete_by_subject`), `SessionConfig.init(raw, profile) needs { std.Log }`, lifecycle helpers (`create_session`, `rotate_session`, `revoke_session` with 32-byte CSPRNG `base64url` unpadded secrets + `std.crypto.sha256` at-rest hashing), and `layer SessionAuth(config)` (rejecting `hint.is_inline == true` with `500`, running `check_cookie_csrf` pre-DB, mapping read errors to `503`, treating `touch` errors as best-effort `Warn`).

##### 23. `pkg/vein/auth/password.blood` (Create)
* **Type / Scope:** Fail-fast concurrency-capped `Argon2id` (`namespace vein.auth`; Blood internals finalized after Phase 0)
* **Rationale & Proposed Changes:** Define `PasswordHasherConfig` (with `max_password_bytes = 1024`, OWASP production cost floors, and `for_tests()`), `PasswordHasher.new(cfg, profile, serve_workers) needs { std.Log }` (computing `effective_max`, enforcing memory cap, emitting `Production` startup `Warn`), and linear handle (`share`, `release`, `hash_password`, `verify_password`) with non-blocking `try_acquire`, `defer` permit release, `503` + `Retry-After` on saturation, and direct `otel.Span` child spans (no `Argon2Stats`).

##### 24. `pkg/vein/auth/auth_tests.blood` (Create)
* **Type / Scope:** Unit, security & fuzz tests for `vein.auth` and `cookies.blood`
* **Rationale & Proposed Changes:** Test JWT verification (`alg: none`, confusion, `exp`/`nbf`/`clock_skew` via `Clock.Test`, `iss`/`aud`, `kid` rotation, `expected_typ`, `max_token_bytes`, fail-closed over cookie), `CookiePolicy` across profiles (`__Host-` unprefixed ignored as `.None` in `Production`, RFC 6265 validation), Go 1.25 CSRF matrix (`Origin: null`, duplicates, unknown `Sec-Fetch-Site`, `Origin`-vs-`Host` behind TLS, bodyless `POST`, `compat_post_fallback`), opaque sessions (CSPRNG, SHA-256 hashing, atomic `rotate`, best-effort `touch`, `touch_interval`, inline `500`, store read `503`, zero DB reads on CSRF reject), `PasswordHasher` (`effective_max`, burst shedding `503` + `Retry-After`, OWASP floor, `defer` release), and `@tag("fuzz")` JWT/cookie/CSRF fuzzers.

##### 25. `cmd/vein-cli/doctor.blood` & `cmd/vein-cli/cli_tests.blood` (Modify)
* **Type / Scope:** Static security audit CLI & tests
* **Rationale & Proposed Changes:** Normalize paths via `std.path.normalize`. Keep `pkg/tls*`/`run_tls*`/`bls`/`kzg`/`merkle`/`secp256k1`/`blake3` as `error` (`exit 2`) everywhere. Restrict raw `pkg/jwt`/`std.crypto.*` exemption strictly to Vein's own `vein.auth` package (exempting only `"jwt"` in `pkg/vein/auth/package.blood`). Document external `workspace.blood` transitive `jwt` `grants` handling. Emit `pre_audit_vein_auth` `warning` (`exit 0`) on `"vein.auth"` dependents. Replace naive `for_tests(` grep with `Profile`-aware Argon2 floor validation (or exclude `pkg/vein/auth/password.blood`'s own definition line). Align `secret_field_severity` with `Redactor`. Add positive and negative fixture tests.

##### 26. `examples/auth-api/{package,schema,store,app,main,auth_tests}.blood` (Create) & `examples/auth-api/{registry,openapi}.json` (Generate)
* **Type / Scope:** End-to-end SQLite auth reference example
* **Rationale & Proposed Changes:** Declare `package.blood` depending on `vein.core`, `vein.config`, `vein.log`, `vein.trace`, `vein.http`, `vein.auth`, `http`, `sql`, `sql.sqlite` (plus `vein.test` in `test_deps`). Define SQLite DDL: `users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, tenant_id TEXT, created_at INTEGER NOT NULL)` and `sessions(session_ref TEXT PRIMARY KEY, token_hash_hex TEXT UNIQUE NOT NULL, subject TEXT NOT NULL, scopes_json TEXT NOT NULL, tenant_id TEXT, created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`. Wire `shareable service SessionStore.Sqlite`, `AuthApiDispatcher` (example-owned), routes `POST /register`, `POST /login` (explicitly calling `check_cookie_csrf`; issues cookie session or short-lived Bearer JWT), `POST /logout` (bodyless `POST`), `GET /me`, and tenant-scoped `QUERY /items/search` (`principal.cache_scope_key()`), plus `vein.test.Harness` tests.

##### 27. `.agents/hooks/guard-generated.py` (Modify)
* **Type / Scope:** Generated-artifact edit guard hook
* **Rationale & Proposed Changes:** Add `examples/auth-api/registry.json` and `examples/auth-api/openapi.json` to `GENERATED_SUFFIXES`.

##### 28. `scripts/regen.sh`, `scripts/check.sh`, & `scripts/security-check.sh` (Modify)
* **Type / Scope:** Regeneration, finish gate & sanitizer/fuzz scripts
* **Rationale & Proposed Changes:** Update `regen.sh`, `check.sh`, and `security-check.sh` to build `examples/auth-api`, check `--export-registry`/`--export-openapi` drift and `vein openapi --check --json`, and add `pkg/vein/auth` to `security-check.sh`'s VM `--fuzz 100` target list.

##### 29. `docs/DECISIONS.md`, `docs/PHILOSOPHY.md`, `SECURITY.md`, `ROADMAP.md`, `PLAN.md`, `README.md`, `AGENTS.md`, `cmd/vein-cli/guide.blood`, `skills/vein/SKILL.md`, & `site/content/{security,packages,architecture,cli-testing,data-sql}.md` (Modify)
* **Type / Scope:** ADRs, security boundary, CLI guide, skill & docs site sync
* **Rationale & Proposed Changes:** Append `ADR-023` (*Pluggable Core Auth Seams & Quarantined Pre-Audit `vein.auth`*) marking `ADR-009`, `ADR-018`, and `ADR-019` item 5 as `refined by ADR-023` (including `docs/DECISIONS.md` Summary Index). Update `SECURITY.md`, `PHILOSOPHY.md`, `AGENTS.md`, `ROADMAP.md`, `PLAN.md`, `README.md`, `skills/vein/SKILL.md` (`<= 250` lines), `site/content/*.md`, and `cmd/vein-cli/guide.blood` (`vein guide auth`, including browser `EventSource`/`WebSocket` ticket transport via `Sec-WebSocket-Protocol` or scrubbed query param).

### Verification Plan

* **Phase 0 Spike Verification:** Run `cmd/spike-auth/` under `blood test`, `blood test --engine vm`, and `blood build --release --opt 3`; record all 4 Open Questions and pass/fail outcomes in `docs/spike-notes.md`.
* **Fast Inner Loop (per package):**
  * `./scripts/check.sh fast pkg/vein/core`
  * `./scripts/check.sh fast pkg/vein/config`
  * `./scripts/check.sh fast pkg/vein/log`
  * `./scripts/check.sh fast pkg/vein/http`
  * `./scripts/check.sh fast pkg/vein/test`
  * `./scripts/check.sh fast pkg/vein/auth` (Phase 2)
  * `./scripts/check.sh fast cmd/vein-cli`
  * `./scripts/check.sh fast examples/tasks-api`
  * `./scripts/check.sh fast examples/auth-api` (Phase 2)
* **Artifact Regeneration & Drift Check:** `./scripts/regen.sh`, followed by `./scripts/check.sh` and `git diff --exit-code`.
* **Static Analysis & Dead Code:** `blood --json check`, `blood lint`, and `blood lint --dead` (`0` dead definitions; audit `"only tests use it"` across all 4 workspace examples: `notes-api`, `realtime-chat`, `tasks-api`, `auth-api`).
* **Full Finish Gate:** `./scripts/check.sh` (formatting, check, lint, dead-code lint, tests, binaries + `vein-docs --export-static`, `vein doctor --strict --json`, OpenAPI/registry drift, and `Caddyfile` scaffold drift).
* **Sanitizer & Fuzz Gate (Phases 1–2):** `./scripts/security-check.sh` (all non-fuzz workspace tests under ASan/UBSan + VM `--fuzz 100` on `pkg/vein/http`, `pkg/vein/log`, and Phase 2 `pkg/vein/auth`).
* **End-to-End Manual Smoke (`examples/auth-api`, Phase 2):**
  ```bash
  VEIN_ENV=development AUTH_DB_PATH=/tmp/auth-api.sqlite JWT_SIGNING_KEY=dev-only-change-me \
    blood run examples/auth-api
  curl -sf -X POST -H 'Content-Type: application/json' \
    -d '{"email":"a@example.com","password":"correct horse battery staple"}' \
    http://127.0.0.1:8080/register
  curl -sf -c /tmp/auth.cookies -b /tmp/auth.cookies -X POST -H 'Content-Type: application/json' \
    -d '{"email":"a@example.com","password":"correct horse battery staple"}' \
    http://127.0.0.1:8080/login
  curl -sf -b /tmp/auth.cookies http://127.0.0.1:8080/me
  curl -s -o /dev/null -w '%{http_code}\n' -b /tmp/auth.cookies \
    -X POST -H 'Sec-Fetch-Site: cross-site' http://127.0.0.1:8080/logout   # expect 403
  curl -sf -c /tmp/auth.cookies -b /tmp/auth.cookies \
    -X POST -H 'Sec-Fetch-Site: same-origin' http://127.0.0.1:8080/logout  # expect 200
  curl -s -o /dev/null -w '%{http_code}\n' -b /tmp/auth.cookies \
    http://127.0.0.1:8080/me                                               # expect 401
  ```
  Plus Bearer `QUERY /items/search` (`200` + `Cache-Control: private`) and malformed Bearer + valid cookie (`401` fail-closed).

--------------------------------------------------------------------------------

*Drafted with EGM*
