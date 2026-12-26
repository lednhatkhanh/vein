Vein pairs a fail-closed, JSON-first CLI (`cmd/vein-cli/`) with a socket-free + live loopback test harness (`pkg/vein/test/`).

## `vein-cli` Reference

All commands are non-interactive by default and support versioned `--json` envelopes (`std.json.Writer`).

| Command | Flags | Purpose |
|---|---|---|
| `vein new <name>` | `--dir`, `--preset minimal\|production-proxy\|<git-url>`, `--dry-run`, `--diff`, `--force`, `--json` | Scaffold standalone `.Git` app (`toolchain: "0.0.23"`, `ServiceRuntime`, `RouteSpec.from_op`) |
| `vein map` | `--registry-json`, `--filter`, `--json` | Dump routes, `SchemaIR`, and execution lanes from `registry.json` |
| `vein openapi` | `--registry-json`, `--out`, `--check`, `--dry-run`, `--json` | Export or drift-check OpenAPI `3.2.0` |
| `vein doctor` | `--root`, `--strict`, `--json` | Audit `caps`, lexicon, banned crypto/TLS, seeded prod tracers, `.env` hygiene, wildcard origins |
| `vein guide [topic]` | `list`, `core`, `config`, `auth`, `db`, `http-query`, `realtime`, `logging`, `tracing`, `testing`, `deploy`, `traps` | Concise offline single-screen guides |
| `vein completion [shell]` | `bash`, `zsh`, `fish`, `--json` | Generate shell completions |
| `vein --version` | — | Print CLI version (`0.1.0`) |

Exit codes: `0` success / zero drift · `1` runtime / I/O error · `2` usage / drift / `--strict` failure · `3` refused without `--force`.

## Testing with `vein.test`

- **Socket-free dual-lane tests:** `Harness`, `Harness.Runtime`, `with_app` (both `Inline` and `Worker` lanes), `TestExchange`, and `query()`.
- **Typed JSON helpers:** `put_json`, `patch_json`, `delete`, `{post,put,patch,query}_json_of<T>`, and non-trapping `expect_json<T>(res, status)`.
- **Realtime loopback tests:** `@inline with_live_tcp` / `with_live_unix`, `open_sse_*`, `expect_sse_event`, `connect_ws_*`, `expect_ws_*`.
- **macOS Unix sockets:** Always use `TempDir.new_in("/tmp", "vs")` to stay under the 104-byte `sun_path` limit.
- **No `sleep`:** Use deterministic layers (`MemFs`, `Clock.Test`, `Stdio.Capture`, `Env.Test`, `Random.Fixed`, `Signals.Test`).
