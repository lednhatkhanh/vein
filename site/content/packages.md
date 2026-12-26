Complete package inventory and explicit capability ceilings for **Vein `v0.2.0`** (`toolchain: "0.0.23"`).

## Workspace Packages

| Package | Path | `caps` Ceiling | Role |
|---|---|---|---|
| `vein.core` | `pkg/vein/core/` | `[]` | `SchemaIR` (`ParamDef`, `HttpBinding`, `PROBE_*_PATH`, `Registry.add_probes()`), `Context`, 13-variant `Error` + `Violations`, `Registry`, `openapi_json` (`3.2.0`) |
| `vein.config` | `pkg/vein/config/` | `Env, Fs` | `VEIN_ENV` env/TOML precedence, `env_secret`, secret-safe decoders, `RuntimeConfig`, `enable_otlp`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS` |
| `vein.log` | `pkg/vein/log/` | `Stdio, Fs, Env, Clock, Scheduler` | CRI-safe JSONL (`<= 14 KiB`), `PrettyDev`, `AsyncSink`/`AsyncDrain`, `Redactor`, `AccessRecord` |
| `vein.trace` | `pkg/vein/trace/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `RequestIdPolicy`, W3C `traceparent`/`tracestate`/`baggage`, CSPRNG `new_prod_tracer_state()`, `Tracer.Batch`, bounded `flush_traces_bounded` |
| `vein.http` | `pkg/vein/http/` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` | `routes.blood`, `realtime.blood`, `ws_hub.blood`, `ServiceRuntime` (opt-in OTLP), `ServerLifecycle`, `AuthLayer` (pre-`.Public` CSRF), `ProxyAuth`, `CookiePolicy`/`CsrfPolicy`, `path_param<T>`/`decode_query<Q>`/`decode_form<Q>`/`redirect`/`serve_static`, binary `QUERY` + pod-local `QueryCache` / cross-pod `Xxh64` `ETag`, SSE & WS |
| `vein.auth` | `pkg/vein/auth/` | `Clock, Random, Env, Fs, Process, Stdio, Scheduler` (opt-in quarantined, `ADR-023`, `ADR-024`) | Pre-audit `JwtAuth` (`JwtSigningKey`/`JwtVerifyKey`, `accepted_audiences`), schema-less `SessionAuth`/`SessionResolver`/linear `SessionToken`, concurrency-capped OWASP `PasswordHasher` (`verify_optional` w/ startup `dummy_phc`, `max_verify_*`) |
| `vein.test` | `pkg/vein/test/` | full (`test_deps` only) | `Harness`, `with_app`, `TestExchange(config, compiled)`, `StaticAuth`, typed JSON helpers, loopback SSE/WS clients |
| `vein-cli` | `cmd/vein-cli/` | `Fs, Env, Stdio, Process, Clock` | Agent-first CLI (`deps: [vein.core]`, `ADR-002` SQL/Redis dep ban in `doctor --strict`) |
| `vein-docs` | `site/` | full app ceiling | Static-first pure-Blood docs & benchmarks site (`md`, `html`, `syntax`, `mermaid`, `color`, `ADR-022`) |

## Reference Applications (`examples/`)

| App | Focus |
|---|---|
| `examples/notes-api` | HTTP + RFC 10008 `QUERY` + pod-local `QueryCache.invalidate_route` + trace chain |
| `examples/realtime-chat` | SSE (`GET` + `QUERY`) + WebSocket `WsHub` + `SIGTERM` `1001` drain |
| `examples/tasks-api` | Authenticated `pkg/sql` (`sql.sqlite`) CRUD + `AuthLayer`/`ProxyAuth` + scopes + OpenAPI `{id}` |
| `examples/auth-api` | Opt-in schema-less `vein.auth` (`ADR-023`, `ADR-024`): JSON & `POST /login/form` (`303`), `RequireBrowserOrigin`, `SessionResolver`, `verify_optional`, JWT `QUERY` + `sql.sqlite` |

## Future Tracks (`Backlog`)

- `vein.grpc` (`#2`–`#4`) — Peer gRPC package once consumer demand exists
- `vein.gql` (`#5`–`#8`) — Peer GraphQL package
- Upstream `std.meta` `@derive` (`#9`) — Reduce manual `SchemaIR` / `ParamDef` declarations
- Optional Redis adapters (`#10`) — Opt-in package outside `vein.core` and `vein.http`
