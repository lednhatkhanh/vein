Complete package inventory and explicit capability ceilings for **Vein `v0.1.0`** (`toolchain: "0.0.23"`).

## Workspace Packages

| Package | Path | `caps` Ceiling | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | `SchemaIR`, `Context`, 13-variant `Error` + `Violations`, `@derive(std.Json)` `Registry`, `openapi_json` (`3.2.0`) |
| `vein.config` | `pkg/vein/config/` | `Env, Fs` | `VEIN_ENV` `.env`/TOML precedence, secret-safe decoders, `RuntimeConfig` |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe JSONL (`<= 14 KiB`), `PrettyDev`, `AsyncSink`/`AsyncDrain`, `Redactor`, `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `RequestIdPolicy`, W3C `traceparent`/`tracestate`/`baggage`, CSPRNG `new_prod_tracer_state()`, OTLP |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `CompiledRoutes`, `ServiceRuntime`, `ServerLifecycle`, `AuthLayer`, `ProxyAuth`, `CookiePolicy`/`CsrfPolicy`, RFC 10008 `QUERY` + `QueryCache`, SSE & WS |
| `vein.auth` | `pkg/vein/auth/` | `Clock, Random, Env, Fs, Process, Stdio, Scheduler` (opt-in quarantined, `ADR-023`) | Pre-audit `JwtAuth`/`sign_jwt`/`verify_jwt` (`pkg/jwt`), SHA-256 `SessionAuth`/`SessionStore`, concurrency-capped OWASP `PasswordHasher` (`Argon2id`) |
| `vein.test` | `pkg/vein/test/` | full (`test_deps` only) | `Harness`, `with_app`, `StaticAuth`, typed JSON helpers, loopback SSE/WS clients |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Process, Clock` | Agent-first CLI (`deps: [vein.core]`) |
| `vein-docs` | `site/` | full app ceiling | Static-first pure-Blood docs & benchmarks site (`md`, `html`, `syntax`, `mermaid`, `color`, `ADR-022`) |

## Reference Applications (`examples/`)

| App | Focus |
|---|---|
| `examples/notes-api` | HTTP + RFC 10008 `QUERY` + `QueryCache` + trace chain |
| `examples/realtime-chat` | SSE (`GET` + `QUERY`) + WebSocket `WsHub` + `SIGTERM` `1001` drain |
| `examples/tasks-api` | Authenticated `pkg/sql` (`sql.sqlite`) CRUD + `AuthLayer`/`ProxyAuth` + scopes + OpenAPI `{id}` |
| `examples/auth-api` | Opt-in `vein.auth` (`ADR-023`): register, login, CSRF-guarded logout, JWT `QUERY` + `sql.sqlite` |

## Post-`v0.1.0` (`v0.2+`) Extension Slots

- `vein.grpc` (`M4.1`) — Proto3 codegen & dual HTTP/gRPC trace propagation over `pkg/grpc`
- `vein.gql` (`M4.2`) — Code-first GraphQL, `BatchFetcher`, `graphql-sse`/`graphql-ws`, `std.meta`
- Optional multi-replica Redis — Shared `QueryHandleStore` state & distributed rate limiting (SQL apps use Blood `pkg/sql` directly)
