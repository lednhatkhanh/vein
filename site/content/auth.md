Vein enforces authentication in **one place** — `vein.http.AuthLayer` — so your HTTP routes, worker routes, Server-Sent Events streams, and WebSocket upgrades all share the exact same policy, plus automatic pre-`.Public` CSRF checks.

## Which Auth Pattern Should I Pick?

| Pattern | Package | Best For | Key Trade-off |
|---|---|---|---|
| **Edge Proxy (`ProxyAuth`)** | `vein.http` (core) | Production APIs behind Caddy `forward_auth`, Envoy `jwt_authn`, or nginx | **Recommended default.** Zero crypto in your app; proxy strips & signs identity headers |
| **Cookie Sessions (`SessionAuth`)** | `vein.auth` (opt-in) | Browser apps with server-side sessions and logout/revocation | Uses your own DB via a 1-method `SessionResolver`; CSRF handled by `AuthLayer` |
| **In-App JWTs (`JwtAuth`)** | `vein.auth` (opt-in) | Services that issue or verify bearer tokens directly (`Hs256`/`Hs384`/`Hs512`/`Ed25519`) | Zero external auth hop; rotate keys carefully via `kid` |

> **Pre-audit notice:** `vein.auth` is intentionally opt-in and emits `pre_audit_vein_auth` (plus `pre_audit_blood_crypto` when opting into pure-Blood `crypto.Unaudited` for JWTs) as advisory warnings in `vein doctor --strict` and a `Warn` log in `Production` while Blood's cryptography awaits formal external audit. For high-sensitivity production deployments, prefer terminating TLS and validating JWTs at Caddy, Envoy, or nginx with `ProxyAuth`.

## How `AuthLayer` Guards Every Ingress

```mermaid
flowchart LR
    req["Incoming Request"] --> csrf["Pre-.Public CSRF Check"]
    csrf --> authn["Authenticator Stack (Proxy / Session / JWT)"]
    authn --> h1["dispatch_inline"]
    authn --> h2["dispatch_worker"]
    authn --> h3["dispatch_sse"]
    authn --> h4["on_ws_upgrade"]
```

You never have to remember to check auth separately inside SSE or WebSocket handlers — `AuthLayer` wraps all four `Dispatcher` hooks automatically.

## 1. Declare Security in `schema.blood`

Define schemes and per-operation requirements once; OpenAPI `3.2.0` and `AuthLayer` both read the exact same `Registry`.

```blood
reg.add_security_scheme(vein.core.SecuritySchemeDef {
    name: "bearer",
    kind: .HttpBearer {},
    description: "Short-lived JWT issued by POST /login",
})
reg.add_security_scheme(vein.core.SecuritySchemeDef {
    name: "cookie",
    kind: .ApiKeyCookie { cookie_name: "sid" },
    description: "Opaque session cookie (__Host-sid in Production)",
})
reg.default_security = [
    vein.core.SecurityRequirement { scheme: "bearer" },
    vein.core.SecurityRequirement { scheme: "cookie" },
]

// Override per op with .Public, .Inherit, or .Require
reg.add_op(vein.core.OpDef {
    name: "search_items",
    kind: .Query,
    doc: "Tenant-scoped RFC 10008 QUERY endpoint",
    input_type: .Some("SearchItemsInput"),
    output_type: .Some("SearchItemsOutput"),
    idempotent: true,
    http: .Some(vein.core.HttpBinding { method: "QUERY", path: "/items/search", lane: .Worker }),
    security: .Require { alternatives: [vein.core.SecurityRequirement { scheme: "bearer", scopes: ["items:read"] }] },
})
```

Build the compiled policy from your registry and routes:

```blood
let csrf = vein.http.CsrfPolicy.from_cors_origins(
    svc.config.options.cors_origins.view_of(),
    svc.profile,
)
let policy = vein.http.AuthPolicy.from_registry(
    auth_registry(),
    routes.view_of(),
    ["cookie"], // Schemes that perform blocking I/O (forbidden on .Inline/WS routes)
    .Some(csrf),
)?
```

## 2. Edge Proxy Auth (`ProxyAuth`)

When Caddy or Envoy verifies users at the edge, your Vein service needs zero crypto packages — just `ProxyAuth` and a shared secret on TCP hops:

```blood
let proxy_secret = .Some(vein.config.env_secret("VEIN_PROXY_SECRET")?)
let auth_cfg = vein.http.ProxyAuthConfig.init(vein.http.ProxyAuthConfig {
    tenant_header: "x-auth-tenant",
    proxy_secret,
}, svc.bind_exposure())?

provide {
    vein.http.ServiceRuntime.Runtime(svc),
    http.SseHub.None,
    vein.http.Authenticator.None,
    vein.http.ProxyAuth(auth_cfg),
    TasksDispatcher(qc, search_route),
    vein.http.AuthLayer(policy),
} {
    svc.serve()
}
```

Always configure your proxy to **strip** client-supplied `X-Auth-Subject`, `X-Auth-Scopes`, `X-Auth-Tenant`, and `X-Vein-Proxy-Secret` before setting trusted values. `ProxyAuth` fails closed on duplicate or non-UTF-8 auth headers. See [Production Security & Proxies](/docs/security) for Caddy, nginx, and Envoy configs.

## 3. Cookie Sessions & Passwords (`vein.auth`)

`vein.auth` is **schema-less**: it never forces a table layout or owns migrations. You implement a single 1-method `SessionResolver` backed by whatever store you already use (SQLite, PostgreSQL, Redis, etc.).

### Implement `SessionResolver`

```blood
pub layer SessionResolverSqlite(
    db_path: str,
    db_lock: std.sync.Shared<std.sync.Mutex<bool>>,
): vein.auth.SessionResolver needs { std.sys.Fs, std.sys.Clock, std.sys.Random } {
    fn resolve(token_hash_hex: str) -> Option<vein.core.Principal> fails { vein.core.Error } {
        // Look up SHA-256 hex digest in your sessions table.
        // Return .Some(Principal { subject, scopes, scheme: "cookie", tenant_id, session_ref })
        // or .None if missing/expired.
    }
}
```

> **Store only the hash:** `token_hash_hex` is the SHA-256 digest of the opaque cookie token. Never persist raw session tokens in your database.

### Hash & Verify Passwords Safely

`PasswordHasher` enforces concurrency caps so login bursts cannot exhaust server RAM, and `verify_optional` executes a dummy PHC check when an email does not exist so timing does not leak account existence (malformed stored PHC strings log `argon2_phc_rejected` correlated with `ctx.trace` when active):

```blood
let hasher = vein.auth.PasswordHasher.new(
    vein.auth.PasswordHasherConfig {},
    svc.profile,
    svc.config.workers,
)?
defer hasher.release()

// Registration
let pw_hash = vein.auth.hash_password(hasher, input.password)?

// Login (stored_phc is Option<str> — .None still runs dummy check)
let ok = vein.auth.verify_optional(hasher, ctx, input.password, stored_phc)?
if !ok {
    fail vein.core.unauthenticated("invalid email or password")
}
```

### Mint Linear `SessionToken` & Set Hardened Cookies

`SessionToken` is a **linear type** holding secret token bytes — you must either consume it with `into_raw()` when writing `Set-Cookie`, or call `release()` on error:

```blood
let cookie_pol = vein.http.CookiePolicy { base_name: "sid", profile: svc.profile }
let session_cfg = vein.auth.SessionConfig.init(vein.auth.SessionConfig {
    cookie: cookie_pol,
}, svc.profile)?

let tok = vein.auth.mint_session_token()?
let sref = tok.session_ref.clone()
let thash = tok.token_hash_hex.clone()
match try UserStore.insert_session(sref, thash, user.id, scopes, user.tenant_id, now_secs) {
    .Ok(()) => (),
    .Err(e) => {
        tok.release()
        fail e
    },
}
let raw_tok = tok.into_raw()
let set_cookie = session_cfg.cookie.format_set_cookie(raw_tok)?
```

In `Production`, `CookiePolicy` automatically prefixes the cookie name with `__Host-` and enforces `HttpOnly; Secure; SameSite=Lax; Path=/`.

### Pre-`.Public` CSRF Protection on Login Forms

Browser login routes are `.Public` (the user has no session yet), so they need CSRF protection even before a cookie exists. Set `csrf_mode: .RequireBrowserOrigin` on form login `RouteEntry` items:

```blood
vein.http.routes_from_registry(auth_registry(), [
    vein.http.RouteEntry { op_name: "login", id: ROUTE_LOGIN }, // .Auto
    vein.http.RouteEntry { op_name: "login_form", id: ROUTE_LOGIN_FORM, csrf_mode: .RequireBrowserOrigin },
    vein.http.RouteEntry { op_name: "logout", id: ROUTE_LOGOUT },
])?
```

| `CsrfMode` | Behavior |
|---|---|
| `.Auto` (default) | Rejects cross-site / mismatched `Origin` and `Origin: null`; allows CLI/`curl`/webhooks with no `Sec-Fetch-Site` or `Origin` |
| `.RequireBrowserOrigin` | Rejects requests missing both `Sec-Fetch-Site` and `Origin` with `403`, and forbids `Authorization: Bearer` bypass |
| `.Exempt` | Skips CSRF checks (use only for signed webhooks or non-browser endpoints) |

## 4. In-App JWTs (`vein.auth`)

Load signing secrets straight from the environment with `vein.config.env_secret`, split signing vs verifying keys, and specify accepted audiences explicitly. On Blood `0.0.30`, JWT init/signing/verification (`JwtConfig.init`, `sign_jwt`, `verify_jwt`, `JwtAuth`) require `needs { crypto.Crypto }`, which your `main()` supplies explicitly with `provide { crypto.Unaudited }` (whereas `PasswordHasher` and `SessionAuth` use `std.crypto` directly and do **not** require `crypto.Crypto`):

```blood
// Inside provide { crypto.Unaudited } { ... }
let jwt_secret = vein.config.env_secret("JWT_SIGNING_KEY")?
let sign_key = vein.auth.JwtSigningKey.Hs256 { kid: "primary", secret: jwt_secret.clone() }
let verify_key = vein.auth.JwtVerifyKey.Hs256 { kid: "primary", secret: jwt_secret }

let jwt_cfg = vein.auth.JwtConfig.init(vein.auth.JwtConfig {
    issuer: "auth-api",
    accepted_audiences: ["auth-api"],
    default_audience: "auth-api",
    signing_key: .Some(sign_key),
    verify_keys: [verify_key],
}, svc.profile)?

// Issue a short-lived token
let token = vein.auth.sign_jwt(jwt_cfg, vein.auth.JwtClaims {
    sub: user.id.clone(),
    scopes: ["items:read"],
    tenant_id: user.tenant_id.clone(),
    exp: now_secs + 900i64,
})?
```

Prefer asymmetric keys? Use `JwtSigningKey.Ed25519Seed { kid, seed_b64url }` with a raw 32-byte seed encoded as unpadded base64url (43 chars). `JwtVerifyKey.Ed25519Seed` derives its public key automatically, or pass `JwtVerifyKey.Ed25519Public` to verifier-only services. Duplicate or non-UTF-8 `Authorization` headers are rejected with `401`.

> **`401 WWW-Authenticate` is opt-in:** Vein omits `WWW-Authenticate` on `401 Unauthorized` responses by default so multi-scheme APIs and browser sessions don't trigger unwanted browser basic-auth prompts or leak scheme details. Attach a `WWW-Authenticate` header explicitly in a wrapping layer or handler if your clients expect an RFC 9110 §15.5.2 challenge.

Stack `SessionAuth` and `JwtAuth` together inside `provide` (with outer `provide { crypto.Unaudited }` whenever `JwtAuth` is mounted):

```blood
provide {
    crypto.Unaudited,
    vein.http.ServiceRuntime.Runtime(svc),
    http.SseHub.None,
    UserStore.Sqlite(db_path, db_lock),
    SessionResolverSqlite(db_path, db_lock),
    vein.http.Authenticator.None,
    vein.auth.SessionAuth(session_cfg),
    vein.auth.JwtAuth(jwt_cfg),
    AuthApiDispatcher(qc, search_route, hasher, jwt_cfg, session_cfg),
    vein.http.AuthLayer(policy),
} {
    svc.serve()
}
```

## 5. Checking Auth in Handlers & Mocking in Tests

Inside any handler, use the explicit guards:

```blood
let p = vein.http.require_principal(ctx)?                // 401 if unauthenticated
let p = vein.http.require_scope(ctx, "tasks:write")?     // 403 if missing scope
let p = vein.http.require_any_scope(ctx, ["admin", "ops"])?
let tenant = vein.http.require_tenant(ctx)?              // 403 if missing tenant
let scope_key = p.cache_scope_key()                      // Safe QueryCache isolation key
```

In unit tests, skip crypto and databases completely with `vein.test.StaticAuth`:

```blood
let alice = vein.core.Principal {
    subject: "alice",
    scopes: ["tasks:read", "tasks:write"],
    scheme: "bearer",
}
provide {
    vein.test.Harness.Runtime(h),
    vein.http.Authenticator.None,
    vein.test.StaticAuth(alice, "bearer"),
    TasksDispatcher(qc, search_route),
    vein.http.AuthLayer(policy),
} {
    vein.test.with_app(h) { app =>
        vein.test.expect_status(app.get("/tasks"), 200u16)?
    }?
}
```

Full working example: [`examples/auth-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/auth-api).
