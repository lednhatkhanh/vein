Vein targets **Blood `v0.0.23`** (`#d1b78d0b`, store vintage `#ce5d0f30`). Every scaffolded project pins `toolchain: "0.0.23"`, wires `ServiceRuntime`, and passes `vein openapi --check --json` and `vein doctor --strict --json` on day one.

## Scaffold a New Service

Build `vein-cli` from the workspace and preview a standalone `.Git` project:

```sh
blood build --dev cmd/vein-cli -o /tmp/vein
/tmp/vein new my-api --preset production-proxy --dry-run --json
/tmp/vein new my-api --preset production-proxy
```

Supported presets:

- `minimal` — runnable HTTP app with `schema.blood`, `RouteSpec.from_op`, `ServiceRuntime`, `.env.example`, and `.gitignore`.
- `production-proxy` — adds single-sourced `deploy/Caddyfile` drift-checked against `templates/production-proxy/Caddyfile`.
- `<git-url>` — custom project template repository.

## Minimal `main.blood` with `ServiceRuntime`

`ServiceRuntime` collapses ~95 lines of manual server, signal, drain, and telemetry boilerplate into ~25 inspectable lines:

```blood
namespace my_api

pub fn main() -> u8 {
    provide { http.Client.Host } {
        let sip_key = match try std.crypto.SipKey.random() {
            .Ok(k) => k,
            .Err(_) => return 1u8,
        }
        let query_cache = match try vein.http.QueryCache.new(sip_key, 512u64, 30_000_000_000u64) {
            .Ok(qc) => qc,
            .Err(_) => return 1u8,
        }
        defer { query_cache.close(); query_cache.release() }
        let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
            name: "my-api",
            registry: .Some(api_registry()),
        }) {
            .Run(s) => s,
            .Exit(code) => return code,
        }
        defer svc.release()
        provide {
            vein.http.ServiceRuntime.Runtime(svc),
            http.SseHub.None,
            ApiDispatcher(query_cache),
        } {
            svc.serve()
        }
    }
}
```

## Verify Everything

```sh
./scripts/check.sh                       # fmt, check, lint, dead, test, builds, doctor, drift
./scripts/check.sh fast pkg/vein/http    # inner loop: fmt-check + targeted blood test
./scripts/security-check.sh              # ASan, UBSan, and VM fuzz checks
```

Every `ServiceRuntime` binary also supports `--export-registry` and `--export-openapi` for deterministic CI drift checks.
