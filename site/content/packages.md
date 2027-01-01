Add only the Vein packages your service actually needs. Every package targets **Vein `v0.5.0`** on **Blood `v0.0.30`** with explicit capability ceilings.

## Package Picker

| Package | When to Add It | `caps` Ceiling | What You Get |
|---|---|---|---|
| `vein.core` | Always (pure contract layer) | `[]` | `Registry`, `add_probes`, `OpDef.output_type: Option<str>`, `ParamDef`, `Context` (`correlation_id`), `sanitize_str`, 13-variant `Error` (`Internal { detail }`), `Violations`, OpenAPI `3.2.0` |
| `vein.config` | Custom config or `env_secret` (also pulled in by `vein.http`) | `Env, Fs` | `.env`/TOML/env precedence, `env_secret`, `DurationMs`/`ByteSize`/`NonEmptySecret`, `explain_sources` |
| `vein.log` | Custom logging pipelines | `Stdio, Fs, Env, Clock, Scheduler` | Redacted JSONL (`<= 14 KiB`), dev pretty logs, async writer, `AccessRecord` |
| `vein.trace` | Direct span / propagation helpers | `Clock, Random, Env` | W3C `traceparent`/`tracestate`/`baggage`, `in_span*`, CSPRNG `new_prod_tracer_state`, batch collector |
| `vein.http` | Any HTTP, `QUERY`, SSE, or WebSocket service | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `ServiceRuntime` (`sip_key`, `exit_on_startup`), framework-owned `/healthz` & `/readyz` + `ReadinessCheck`, `routes_from_registry`, `.Inline`/`.Worker` lanes, `with_conditional_etag`, `decode_json`/`decode_json_bytes`/`path_param<T>`/`decode_query<Q>`/`decode_form<Q>`/`redirect`, pre-buffering `413`, `QueryCache`, SSE/WS, `ClientPropagator`, opt-in OTLP (`otel.http`), `AuthLayer`/`ProxyAuth`, `CookiePolicy`/`CsrfPolicy` |
| `vein.auth` | Opt-in in-app sessions, passwords, or JWTs | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | Pre-audit `SessionAuth` (`SessionResolver`, linear `SessionToken`), `PasswordHasher.verify_optional`, `JwtAuth` (`JwtSigningKey`/`JwtVerifyKey`, multi-audience) |
| `vein.test` | `test_deps` only | full (tests) | `Harness` (`max_body_bytes`), `with_app`, `StaticAuth`, typed JSON helpers, live loopback SSE/WS test helpers |
| `vein-cli` | Local dev & CI | `Fs, Env, Stdio, Clock` | `vein new`, `map`, `openapi --check`, `doctor --strict`, `guide`, `completion` |

## Minimal `package.blood` Snippet

```blood
toolchain: "0.0.30"
deps: [
    Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    Dep { name: "log", source: .Blood, caps: [.Clock, .Env, .Fs, .Stdio] }
    Dep { name: "otel", source: .Blood, caps: [.Clock, .Env, .Random] }
    Dep { name: "vein.core", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/core" } }
    Dep { name: "vein.config", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/config" }, caps: [.Env, .Fs] }
    Dep { name: "vein.log", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/log" }, caps: [.Stdio, .Fs, .Env, .Clock, .Scheduler] }
    Dep { name: "vein.trace", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/trace" }, caps: [.Clock, .Env, .Random] }
    Dep { name: "vein.http", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/http" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
    // Opt-in only if you need in-app sessions, password hashing, or JWTs:
    // Dep { name: "vein.auth", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/auth" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
]
test_deps: [
    Dep { name: "vein.test", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/test" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
]
grants: [
    Grant { via: ["http", "schedule"], source: .Blood, caps: [.Clock] }
    Grant { via: ["http", "tls"], source: .Blood, caps: [.Fs] }
    Grant { via: ["http", "tls.io"], source: .Blood, caps: [.Fs, .Net] }
    Grant { via: ["vein.config", "config"], source: .Blood, caps: [.Env, .Fs] }
    Grant { via: ["vein.http", "otel.http"], source: .Blood, caps: [.Clock, .Env, .Fs, .Net, .Process, .Random, .Scheduler, .Stdio] }
]
```

## Complete Example Apps

| Example | What It Shows |
|---|---|
| [`notes-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/notes-api) | HTTP + RFC 10008 `QUERY` + pod-local `QueryCache.invalidate_route` + outbound trace propagation |
| [`realtime-chat`](https://github.com/lednhatkhanh/vein/tree/main/examples/realtime-chat) | SSE (`GET` + `QUERY`) + WebSocket `WsHub` fan-out + `SIGTERM` `1001` drain |
| [`tasks-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/tasks-api) | Authenticated long-lived WAL `sql.sqlite.Open` DB actor + `TaskReadiness` (`/readyz`) + conditional `ETag`/`304` + `ProxyAuth` scopes |
| [`auth-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/auth-api) | Opt-in schema-less `vein.auth`: JSON & `POST /login/form` (`303`), `RequireBrowserOrigin`, `SessionResolver`, `verify_optional`, JWT `QUERY` |

## On the Roadmap

- **`vein.grpc`** — peer gRPC adapter over `pkg/grpc`
- **`vein.gql`** — code-first GraphQL with batch loaders and subscriptions
- **Redis** — optional multi-replica backing for shared query handles and distributed rate limiting
