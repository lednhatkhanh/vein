> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.28`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Vein `v0.4.0` upgrades directly to **Blood `0.0.28`**, introduces a **three-tier security boundary** in `vein doctor --strict` (cleanly allowing fail-closed `tls.Disabled`, flagging opt-in pre-audit `crypto`, and hard-banning `(early)` AWS-LC FFI), absorbs `tls.Disabled` internally so plaintext services stay `tls`-free, threads `needs { crypto.Crypto }` publicly on `vein.auth` JWT APIs, retires `vein.http.serve_static` in favor of Blood `0.0.28`'s native `http.serve_file`, fixes the Blood `0.0.27` `unknown_service` OTel regression, and hardens OTLP startup validation and steady-state retries.

## What's New in `v0.4.0`

- **Blood `0.0.28` toolchain & manifests** — upgrades lockfile, CI, and `vein new` scaffolds to `toolchain: "0.0.28"` with mandatory `Grant.source: .Blood`, `sql.sqlite` `.Random`, and `otel.Locality` (`parent_locality`).
- **Zero-`tls` plaintext services** — `pkg/vein/http/ws.blood` absorbs `provide { tls.Disabled }` internally so plaintext HTTP/QUERY/SSE/WS apps using `ServiceRuntime.serve()` need zero production `"tls"` dependencies or `tls.Disabled` wiring in `main.blood`.
- **Three-tier `vein doctor --strict` security scanner** — stateless lexical allowlists and uniform `grants:` auditing across both `workspace.blood` and standalone `package.blood`, hard-banning `crypto.awslc` / `tls.awslc`, `rename:` on `tls`/`crypto`/`http`, custom `tls.Tls`/`crypto.Crypto` layers, and `allow_ffi: true` crypto/TLS grants while keeping `tls.Disabled` clean and emitting once-per-manifest `pre_audit_blood_crypto` advisories (exit `0`) for non-core `crypto` consumers.
- **Explicit `crypto.Crypto` on `vein.auth` JWT APIs** — `JwtConfig.init`, `sign_jwt`, `verify_jwt`, and `layer JwtAuth` declare `needs { crypto.Crypto }` publicly so `blood map --sig 'vein.auth.*'` stays inspectable (`PasswordHasher` stays on `std.crypto.argon2id` and `SessionAuth` stays on `std.crypto.sha256`).
- **Native `http.serve_file` dotfile protection** — retires `vein.http.serve_static` and its 2-pass dotfile stopgap now that Blood `0.0.28`'s `http.serve_file` enforces `http.DotfilePolicy.Forbid` by default (eliminating the JSON-vs-plain `404` oracle and unblocking `http.FileOptions { dotfiles: .WellKnown }`).
- **OTLP hardening & `unknown_service` fix** — `ServiceRuntime.init` fails fast (`exit 1`) on `https://` OTLP endpoints under `tls.Disabled`, steady-state OTLP retries are restored with a `otlp_shutdown_timeout_ms / 2` cap (preserving full `otlp_shutdown_timeout_ms` + `max_retries = 0` for Stage 5a shutdown flush), and `build_resource_from_env` replaces Blood `0.0.27`'s default `"unknown_service"` in place without duplicating `service.name`.

## Breaking Changes: Before & After (`v0.3.0` → `v0.4.0`)

| Area | Before (`v0.3.0`) | Now (`v0.4.0`) |
|---|---|---|
| Toolchain & `Grant` syntax | `toolchain: "0.0.26"`, `Grant { via: [...], caps: [...] }` | `toolchain: "0.0.28"`, mandatory `source: .Blood` on every `Grant` (`Grant { via: [...], source: .Blood, caps: [...] }`) |
| Static file serving | `vein.http.serve_static(req, "public", rel, opts)?` | Call Blood's `http.serve_file(std.path.OsPath.from_str("public"), rel, req, opts)` directly (`DotfilePolicy.Forbid` by default) |
| `vein.auth` JWT APIs | No `crypto.Crypto` in `needs` | `JwtConfig.init`, `sign_jwt`, `verify_jwt`, and `JwtAuth` require `needs { crypto.Crypto }`; wire `Dep { name: "crypto", source: .Blood }` + outer `provide { crypto.Unaudited }` |
| `vein.test` WebSocket helpers | No `tls.Tls` in `needs` | `connect_ws_tcp`, `connect_ws_unix`, `expect_ws_*` require `needs { tls.Tls }`; provide `tls.Disabled` alongside `http.TlsNone` in realtime tests |
| `sql.sqlite` apps | `caps: [.Clock, .Fs, .Stdio]` | Add `.Random` to `sql.sqlite` dep `caps`, `bsqlite` grant, and `needs { ..., std.sys.Random }` on store layers/functions |
| OTLP `https://` endpoints | Logged runtime export errors | Fails fast (`exit 1`) at `ServiceRuntime.init` (use a local `http://` collector or Layer 0 proxy) |
| OTel span assertions | `span.parent_is_remote` (`bool`) | `span.parent_locality == .Remote` / `.Local` (`otel.Locality`) |
| `vein doctor --strict` | Hard-banned all `"tls"` / `"crypto"` | Three-tier scanner: allows `tls.{Tls,Disabled,Error}` & bare `crypto.Crypto`/`crypto.Error`; warns (`pre_audit_blood_crypto`, exit `0`) on non-core `"crypto"`; hard-bans (exit `2`) `crypto.awslc`/`tls.awslc`, `rename:` on `tls`/`crypto`/`http`, and custom `tls.Tls`/`crypto.Crypto` layers |

## Step-by-Step Migration Checklist (`v0.3.0` → `v0.4.0`)

### 1. Upgrade to Blood `0.0.28` & Update `package.blood`

Pin `toolchain: "0.0.28"`, update Vein tags to `v0.4.0`, and add `source: .Blood` to every `Grant`:

```blood
Package {
    toolchain: "0.0.28"
    // ...
    deps: [
        Dep { name: "vein.core", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.4.0", path: "pkg/vein/core" } }
        Dep { name: "vein.config", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.4.0", path: "pkg/vein/config" }, caps: [.Env, .Fs] }
        Dep { name: "vein.log", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.4.0", path: "pkg/vein/log" }, caps: [.Stdio, .Fs, .Env, .Clock, .Scheduler] }
        Dep { name: "vein.trace", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.4.0", path: "pkg/vein/trace" }, caps: [.Clock, .Env, .Random] }
        Dep { name: "vein.http", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.4.0", path: "pkg/vein/http" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
    ]
    test_deps: [
        Dep { name: "vein.test", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.4.0", path: "pkg/vein/test" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
    ]
    grants: [
        Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
        Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
        Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
        Grant { via: ["vein.config", "config"], source: .Blood, caps: [.Env, .Fs] }
        Grant { via: ["vein.http", "otel.http"], source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
    ]
}
```

Plaintext apps using `ServiceRuntime.serve()` do **not** need a direct `"tls"` dependency or `provide { tls.Disabled }` in `main.blood`.

### 2. Replace `vein.http.serve_static` with `http.serve_file`

```blood
// Before (v0.3.0)
vein.http.serve_static(req, "public", rel_path, http.FileOptions {
    cache_control: .Some("public, max-age=300"),
})?

// After (v0.4.0)
http.serve_file(std.path.OsPath.from_str("public"), rel_path, req, http.FileOptions {
    cache_control: .Some("public, max-age=300"),
})
```

To expose RFC 8615 `/.well-known/` files while keeping `.env` and other dotfiles blocked, pass `dotfiles: .WellKnown` in `http.FileOptions`.

### 3. Wire `crypto.Unaudited` for `vein.auth` JWTs & `.Random` for `sql.sqlite`

If your service uses `vein.auth`'s JWT APIs (`JwtConfig.init`, `sign_jwt`, `verify_jwt`, `JwtAuth`), add `Dep { name: "crypto", source: .Blood }` to `package.blood`, add `crypto.Crypto` to dispatcher `needs`, and wrap your composition root (including `JwtConfig.init`) with `provide { crypto.Unaudited }`.

If your service uses `sql.sqlite`, widen its dep `caps` and `Grant { via: ["sql.sqlite", "bsqlite"], source: .Blood, caps: [.Clock, .Fs, .Random, .Stdio] }` with `.Random`, and add `std.sys.Random` to `needs` on your store functions/layers. If your service uses `sql.pg`, wire `provide { tls.Disabled, crypto.Unaudited }` behind a Layer 0 DB proxy (and if you declare `"tls"` as a direct `Dep`, drop `Grant { via: ["http", "tls"], ... }` since Blood `0.0.27+` forbids both a direct `Dep` and a `Grant` for the same package).

### 4. Update Realtime Tests & OTel Span Assertions

In WebSocket tests calling `vein.test.connect_ws_*` or `expect_ws_*`, add `Dep { name: "tls", source: .Blood, caps: [.Fs] }` to `test_deps` (dropping `Grant { via: ["http", "tls"], ... }` when `"tls"` is a direct `Dep` / `test_deps` entry) and wrap test blocks with `provide { http.TlsNone, tls.Disabled }`. Update any span tests from `span.parent_is_remote` to `span.parent_locality == .Remote` / `.Local`.

### 5. Verify Your Upgrade

```sh
blood check && blood lint && blood test
vein openapi --check --json
vein doctor --strict --json
```

---

## Previous Release Highlights (`v0.3.0` & `v0.2.0`)

- **Upgrading from `v0.2.x`?** First apply `v0.3.0`'s changes: narrow `vein.trace` to `[.Clock, .Env, .Random]`, switch `vein.log.sanitize_str` → `vein.core.sanitize_str` and `vein.trace.ClientPropagator` → `vein.http.ClientPropagator`, wrap body-bearing `OpDef.output_type` in `.Some(...)` (`.None` on `204`/redirects), switch `Violations` paths from `"$.field"` to plain `"field"`, and use `vein.http.decode_json_bytes<T>`.
- **Upgrading from `v0.1.x`?** Also adopt `v0.2.0`'s standard-web extractors (`path_param<T>`, `decode_query<Q>`, `decode_form<Q>`, `redirect`), `routes_from_registry` + `Registry.add_probes()`, pod-local `QueryCache.new(sip_key, svc.query_cache_config())`, opt-in `svc.serve_with_otlp()`, `vein.config.env_secret`, and schema-less `vein.auth` (`SessionResolver`, `mint_session_token`, `verify_optional`, split `JwtSigningKey`/`JwtVerifyKey`).
