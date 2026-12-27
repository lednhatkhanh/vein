> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.23`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Vein `v0.2.0` tightens the everyday HTTP surface, makes `QUERY` caching ready for multi-pod deployments, turns OTLP export into an explicit opt-in, and simplifies in-app authentication so Vein never owns your database schema.

## What's New in `v0.2.0`

- **Standard-web helpers** — `path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, safe same-origin `redirect`, dotfile-guarded `serve_static`, unconditional `X-Content-Type-Options: nosniff` (including SSE `200` and WebSocket `101`), and `merge_vary_header`. See [Forms, Params & Static Files](/docs/web).
- **Multi-pod `QUERY` caching & binary payloads** — pod-local `QueryCache.invalidate_route`, deterministic cross-pod `std.hash.Xxh64` weak `ETag`s (`304` parity), and binary `QUERY` bodies via `http.Body.Bytes`. See [RFC 10008 HTTP `QUERY`](/docs/http-query).
- **1-to-1 route binding** — `Registry.add_probes()` + `routes_from_registry(reg, entries)?` + `require_route(routes, id)?` keep your schema and router strictly aligned at startup.
- **Explicit opt-in OTLP** — `svc.serve()` no longer requires `http.Client.Host` or spawns background OTLP work unless you set `enable_otlp: true` and call `svc.serve_with_otlp()`.
- **Pre-`.Public` CSRF protection** — `AuthLayer` now enforces `CsrfMode` (`.Auto`, `.RequireBrowserOrigin`, `.Exempt`) even on `.Public` routes like `POST /login/form`.
- **Schema-less `vein.auth`** — replace the old session store abstraction with a 1-method `SessionResolver`, linear `SessionToken`, timing-safe `PasswordHasher.verify_optional`, and split `JwtSigningKey` / `JwtVerifyKey` with multi-audience support. See [Auth, Sessions & JWTs](/docs/auth).
- **Secrets from the environment** — `vein.config.env_secret("NAME")` reads secrets directly from `std.sys.Env`, bypassing `.env` and TOML files.
- **New runtime knobs** — `VEIN_MAX_BODY_BYTES`, `VEIN_QUERY_CACHE_MAX_BYTES`, and `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`.

## Breaking Changes: Before & After

| Area | Before (`v0.1.x`) | Now (`v0.2.0`) |
|---|---|---|
| Route binding | `RouteSpec.from_op(...)` + `verify_registry_routes` | `reg.add_probes()` + `routes_from_registry(reg, entries)?` + `require_route` |
| Extractors | `path_str` / `path_u64` / `query_*` | `path_param<T>`, `decode_query<Q>`, `decode_form<Q>` |
| `QueryCache` | `QueryCache.new(sip_key, max_entries, ttl_ns, stale_ns)` | `QueryCache.new(sip_key, svc.query_cache_config())` |
| OTLP tracing | Ambient `OTEL_EXPORTER_OTLP_ENDPOINT` + `Tracer.BatchWithProbes` | `svc.serve()` (no `http.Client.Host`) or `enable_otlp: true` + `svc.serve_with_otlp()`; use `Tracer.Batch` |
| Sessions | `SessionStore` / `StoredSession` / `create_session` / `rotate_session` / `revoke_session` | 1-method `SessionResolver` + `mint_session_token()` / `SessionToken` |
| Passwords | `PasswordHasher.verify_password` | `vein.auth.verify_optional(hasher, ctx, password, stored_phc)?` |
| JWT keys | `JwtKey` (64-hex Ed25519) + single `audience` | `JwtSigningKey` / `JwtVerifyKey` (32-byte base64url-no-pad Ed25519) + `accepted_audiences` / `default_audience` |
| Route tests | Recompiled routes on every request | `TestExchange(config, compiled)` compiles once per `with_app` (automatic via `vein.test.with_app`) |

## Step-by-Step Migration Checklist

### 1. Bind Routes 1-to-1 with `routes_from_registry`

```blood
// In schema.blood
reg.add_probes()

// In app.blood
let routes = vein.http.routes_from_registry(api_registry(), [
    vein.http.RouteEntry { op_name: "list_tasks", id: ROUTE_LIST_TASKS },
    vein.http.RouteEntry { op_name: "search_tasks", id: ROUTE_SEARCH_TASKS },
])?
let search_route = vein.http.require_route(routes.view_of(), ROUTE_SEARCH_TASKS)?
```

> **Tip:** `routes_from_registry` rejects missing operations, duplicate route IDs, and path parameter mismatches at startup before your server opens a socket.

### 2. Switch to Standard-Web Extractors

```blood
// Before
let id = vein.http.path_u64(req, 0u64)?
let done = vein.http.query_bool(req, "done")?

// After
let id = vein.http.path_param<u64>(req, 0u64, "id")?
let filter = vein.http.decode_query<ListTasksQuery>(req)?
```

### 3. Construct `QueryCache` After `ServiceRuntime.init`

```blood
let qc = vein.http.QueryCache.new(sip_key, svc.query_cache_config())?
defer { qc.close(); qc.release() }
```

Use `VEIN_QUERY_CACHE_MAX_BYTES` (for example `33554432` for 32 MiB) to size the pod-local cache. On local writes that invalidate cached queries, call `qc.invalidate_route(ROUTE_SEARCH_TASKS)?`.

### 4. Opt Into OTLP Explicitly

If your service does **not** export OTLP spans, drop `http.Client.Host` from your `main.blood` `provide` block and keep calling `svc.serve()`. If you **do** export OTLP spans:

```blood
let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
    name: "my-api",
    registry: .Some(api_registry()),
    enable_otlp: true,
}) {
    .Run(s) => s,
    .Exit(code) => return code,
}
// ...
svc.serve_with_otlp()
```

### 5. Update `vein.auth` Call Sites

- Read signing secrets with `vein.config.env_secret("JWT_SIGNING_KEY")`.
- Pass `JwtSigningKey.Ed25519Seed { kid, seed_b64url }` (or `Hs256`/`Hs384`/`Hs512`) and `JwtVerifyKey.Ed25519Public` / `Ed25519Seed` / `Hs*`.
- Set both `accepted_audiences` and `default_audience` on `JwtConfig`.
- Implement the 1-method `vein.auth.SessionResolver` against your own database table and mint tokens with `vein.auth.mint_session_token()?`.
- Use `vein.auth.verify_optional(hasher, ctx, password, stored_phc)?` so unknown emails perform the same dummy password check as known emails.
- Set `csrf_mode: .RequireBrowserOrigin` on HTML form login `RouteEntry` items.

### 6. Verify Your Upgrade

```sh
blood check && blood lint && blood test
vein openapi --check --json
vein doctor --strict --json
```
