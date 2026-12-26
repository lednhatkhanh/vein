Vein terminates **TLS, HTTP/2, HTTP/3, and edge JWT/OIDC/`forward_auth`** externally at a trusted reverse proxy (**Caddy**, **Envoy `v1.40+`**, or **nginx**), forwarding plain HTTP/1.1 over loopback TCP or `BoundServer.bind_unix`.

## 1. All-Ingress `AuthLayer`, Pre-`.Public` CSRF & `ProxyAuth` (`main.blood`)

`vein.http.AuthLayer` wraps **all four `Dispatcher` ingress hooks** (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`) over a `shareable service Authenticator` stack (`ProxyAuth`, `SessionAuth`, `JwtAuth`). Opt into `CsrfMode.RequireBrowserOrigin` on `.Public` cookie-setting routes (like `POST /login` and `POST /login/form`) so CSRF runs inside `AuthLayer` even when no cookies are sent:

```blood
let auth_cfg = vein.http.ProxyAuthConfig.init(vein.http.ProxyAuthConfig {
    tenant_header: "x-auth-tenant",
    proxy_secret_header: if proxy_secret.is_some() { "x-vein-proxy-secret" } else { "" },
    proxy_secret,
}, svc.profile, svc.config.bind_exposure())?
let policy = vein.http.AuthPolicy.from_registry(
    tasks_registry(),
    tasks_routes()?.view_of(),
    [],
    .Some(vein.http.CsrfPolicy.from_cors_origins(svc.config.options.cors_origins.view_of(), svc.profile)),
)?
provide {
    vein.http.ServiceRuntime.Runtime(svc),
    http.SseHub.None,
    TaskStore.Sqlite(db_path, db_lock),
    vein.http.Authenticator.None,
    vein.http.ProxyAuth(auth_cfg),
    TasksDispatcher(qc),
    vein.http.AuthLayer(policy),
} {
    svc.serve()
}
```

## 2. Guard Routes with `require_scope` / `require_principal` / `require_tenant`

```blood
let p = vein.http.require_scope(ctx, "tasks:write")?
let input = vein.http.decode_json<CreateTaskInput>(req)?
let created = TaskStore.create(p.subject, input.title, trace_id)?
http.Response.json<Task>(201u16, created)
```

## 3. Reverse Proxy Blueprint (`templates/production-proxy/Caddyfile`)

```caddyfile
api.example.com {
    # Strip client-supplied identity headers before forward_auth.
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

## 4. Automated Security & Sanitizer Checks

```sh
vein doctor --strict --json
./scripts/security-check.sh   # ASan, UBSan, and VM fuzz on pkg/vein/http, pkg/vein/log, and pkg/vein/auth
```

## Banned Unaudited Crypto, `ADR-002` & Quarantined `vein.auth` (`ADR-023`, `ADR-024`)

- **Prohibited everywhere:** `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, and `run_tls*`.
- **Zero SQL/Redis deps in framework packages (`ADR-002`):** `vein doctor --strict` exits `2` if banned SQL/Redis deps appear in `pkg/vein/*/package.blood` or `cmd/vein-cli/package.blood`.
- **Quarantined opt-in `pkg/vein/auth/` (`ADR-023`, `ADR-024`):** `pkg/jwt` and cryptographic `std.crypto.*` are quarantined strictly inside `pkg/vein/auth/`:
  - `JwtSigningKey` / `JwtVerifyKey` (strict 32-byte base64url-no-pad Ed25519 keys, multi-audience `accepted_audiences`/`default_audience`, duplicate `Authorization` `401`)
  - Schema-less 1-method `SessionResolver` + linear `SessionToken` (`std.crypto.Secret<Vec<u8>>`, `mint_session_token`, `hash_session_token`)
  - Concurrency-capped OWASP `PasswordHasher` with `verify_optional` (startup `dummy_phc`, `max_verify_*` caps, `ctx.trace` parenting)
  - Emits advisory `pre_audit_vein_auth` warning in `vein doctor --strict` and a `Production` startup `Warn` log (see `examples/auth-api`).
- **Allowed exceptions everywhere:** `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.
