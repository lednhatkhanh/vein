Add only the Vein packages your service actually needs. Every package targets **Vein `v0.2.0`** on **Blood `v0.0.23`** with explicit capability ceilings.

## Package Picker

| Package | When to Add It | `caps` Ceiling | What You Get |
|---|---|---|---|
| `vein.core` | Always (pure contract layer) | `[]` | `Registry`, `add_probes`, `ParamDef`, `Context`, 13-variant `Error`, `Violations`, OpenAPI `3.2.0` |
| `vein.config` | Custom config or `env_secret` (also pulled in by `vein.http`) | `Env, Fs` | `.env`/TOML/env precedence, `env_secret`, `DurationMs`/`ByteSize`/`NonEmptySecret`, `explain_sources` |
| `vein.log` | Custom logging pipelines | `Stdio, Fs, Env, Clock, Scheduler` | Redacted JSONL (`<= 14 KiB`), dev pretty logs, async writer, `AccessRecord` |
| `vein.trace` | Direct span / propagation helpers | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | W3C `traceparent`/`tracestate`/`baggage`, `in_span*`, `ClientPropagator`, CSPRNG `new_prod_tracer_state`, opt-in OTLP |
| `vein.http` | Any HTTP, `QUERY`, SSE, or WebSocket service | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `ServiceRuntime`, `routes_from_registry`, `.Inline`/`.Worker` lanes, `path_param<T>`/`decode_query<Q>`/`decode_form<Q>`/`redirect`/`serve_static`, `QueryCache`, SSE/WS, `AuthLayer`/`ProxyAuth`, `CookiePolicy`/`CsrfPolicy` |
| `vein.auth` | Opt-in in-app sessions, passwords, or JWTs | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | Pre-audit `SessionAuth` (`SessionResolver`, linear `SessionToken`), `PasswordHasher.verify_optional`, `JwtAuth` (`JwtSigningKey`/`JwtVerifyKey`, multi-audience) |
| `vein.test` | `test_deps` only | full (tests) | `Harness`, `with_app`, `StaticAuth`, typed JSON helpers, live loopback SSE/WS test helpers |
| `vein-cli` | Local dev & CI | `Fs, Env, Stdio, Process, Clock` | `vein new`, `map`, `openapi --check`, `doctor --strict`, `guide`, `completion` |

## Minimal `package.blood` Snippet

```blood
deps: [
    Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
    Dep { name: "vein.core", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.2.0", path: "pkg/vein/core" } }
    Dep { name: "vein.http", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.2.0", path: "pkg/vein/http" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
    // Opt-in only if you need in-app sessions, password hashing, or JWTs:
    // Dep { name: "vein.auth", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.2.0", path: "pkg/vein/auth" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
]
test_deps: [
    Dep { name: "vein.test", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.2.0", path: "pkg/vein/test" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
]
```

## Complete Example Apps

| Example | What It Shows |
|---|---|
| [`notes-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/notes-api) | HTTP + RFC 10008 `QUERY` + pod-local `QueryCache.invalidate_route` + outbound trace propagation |
| [`realtime-chat`](https://github.com/lednhatkhanh/vein/tree/main/examples/realtime-chat) | SSE (`GET` + `QUERY`) + WebSocket `WsHub` fan-out + `SIGTERM` `1001` drain |
| [`tasks-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/tasks-api) | Authenticated `pkg/sql` (`sql.sqlite`) CRUD + `AuthLayer`/`ProxyAuth` scopes + OpenAPI `{id}` params |
| [`auth-api`](https://github.com/lednhatkhanh/vein/tree/main/examples/auth-api) | Opt-in schema-less `vein.auth`: JSON & `POST /login/form` (`303`), `RequireBrowserOrigin`, `SessionResolver`, `verify_optional`, JWT `QUERY` |

## On the Roadmap

- **`vein.grpc`** — peer gRPC adapter over `pkg/grpc`
- **`vein.gql`** — code-first GraphQL with batch loaders and subscriptions
- **Redis** — optional multi-replica backing for shared query handles and distributed rate limiting
