Vein terminates **TLS, HTTP/2, HTTP/3, and edge JWT/OIDC/`forward_auth`** externally at a trusted reverse proxy (**Caddy**, **Envoy `v1.40+`**, or **nginx**), forwarding plain HTTP/1.1 over loopback TCP or `BoundServer.bind_unix`.

## 1. All-Ingress `AuthLayer` & Crypto-Free `ProxyAuth` (`main.blood`)

`vein.http.AuthLayer` wraps **all four `Dispatcher` ingress hooks** (`dispatch_inline`, `dispatch_worker`, `dispatch_sse`, `on_ws_upgrade`) over a `shareable service Authenticator` stack (`ProxyAuth`, `SessionAuth`, `JwtAuth`) so realtime routes never bypass auth:

```blood
let auth_cfg = vein.http.ProxyAuthConfig {
    tenant_header: "x-auth-tenant",
    proxy_secret_header: if proxy_secret.is_some() { "x-vein-proxy-secret" } else { "" },
    proxy_secret,
}
let policy = match try vein.http.AuthPolicy.from_registry(tasks_registry(), tasks_routes().view_of()) {
    .Ok(p) => p,
    .Err(_) => return 1u8,
}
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

## 3. Custom Wrapping `Dispatcher` Layer (`RequestGuard`)

Pattern from `examples/notes-api/app.blood` — forward untouched hooks with `..`:

```blood
pub layer RequestGuard: vein.http.Dispatcher needs { vein.http.Dispatcher, std.Log } {
    fn dispatch_inline(route_id: u32, mut ctx: vein.core.Context, mut req: http.Request) -> http.Response fails { vein.core.Error } {
        let res = vein.http.Dispatcher.dispatch_inline(route_id, mut ctx, mut req)?
        res.with_header("X-Content-Type-Options", "nosniff")
    }
    fn dispatch_worker(route_id: u32, mut ctx: vein.core.Context, mut req: http.Request) -> http.Response fails { vein.core.Error } {
        let res = vein.http.Dispatcher.dispatch_worker(route_id, mut ctx, mut req)?
        res.with_header("X-Content-Type-Options", "nosniff")
    }
    ..
}
```

## 4. Reverse Proxy Blueprint (`templates/production-proxy/Caddyfile`)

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

## 5. Automated Security & Sanitizer Checks

```sh
vein doctor --strict --json
./scripts/security-check.sh   # ASan, UBSan, and VM fuzz on pkg/vein/http, pkg/vein/log, and pkg/vein/auth
```

## Banned Unaudited Crypto & Quarantined `vein.auth` (`ADR-023`)

Prohibited everywhere: `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, and `run_tls*`. Per **`ADR-023`**, `pkg/jwt` and cryptographic `std.crypto.*` are quarantined strictly inside opt-in **`pkg/vein/auth/`** (`JwtAuth`, SHA-256 `SessionAuth`, OWASP `PasswordHasher` — emits an advisory `pre_audit_vein_auth` warning in `vein doctor --strict` and a `Production` startup `Warn`; see `examples/auth-api`). Allowed exceptions everywhere: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.
