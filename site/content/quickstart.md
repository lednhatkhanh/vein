> **Pre-alpha — do not use in production.** Both **Vein** and **Blood (`v0.0.30`)** are pre-alpha and moving fast. Breaking changes can happen at any time with zero backwards-compatibility shims.

Go from an empty directory to a running, tested **Vein `v0.5.0`** API with OpenAPI `3.2.0`, strict JSON validation, and graceful shutdown in about five minutes.

> **Supported Platforms (Blood `v0.0.30`):** POSIX only — `linux-x86_64` (Ubuntu 24.04+, `x86-64-v3`), `linux-arm64` (Ubuntu 24.04+, Clang `>= 18`, `Armv8.2+dotprod`; release CLI built with `BLOOD_CPU=generic`), and `macos-arm64` (macOS 15+ Apple Silicon, Apple Clang `>= 17`). Windows and `macos-x86_64` are not supported.

## 1. Scaffold a New Service

Use `vein new` to generate a runnable project with a reverse-proxy config, `.env.example`, OpenAPI schema, and tests:

```sh
vein new my-api --preset production-proxy --dry-run --json
vein new my-api --preset production-proxy
cd my-api
```

> **Tip:** Prefer a bare starter? Pass `--preset minimal`.

## 2. Declare Your Capabilities (`package.blood`)

Every Vein app spells out which OS capabilities it is allowed to use and pins the Vein tag explicitly:

```blood
Package {
    toolchain: "0.0.30"
    name: "my-api"
    entry: "my_api.main"
    caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler]
    test_caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler]
    deps: [
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "log", source: .Blood, caps: [.Clock, .Env, .Fs, .Stdio] }
        Dep { name: "otel", source: .Blood, caps: [.Clock, .Env, .Random] }
        Dep { name: "vein.core", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/core" } }
        Dep { name: "vein.config", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/config" }, caps: [.Env, .Fs] }
        Dep { name: "vein.log", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/log" }, caps: [.Stdio, .Fs, .Env, .Clock, .Scheduler] }
        Dep { name: "vein.trace", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/trace" }, caps: [.Clock, .Env, .Random] }
        Dep { name: "vein.http", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.5.0", path: "pkg/vein/http" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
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
}
```

## 3. Define Your Contract Once (`schema.blood`)

Your `Registry` drives both startup route validation and OpenAPI `3.2.0` generation:

```blood
namespace my_api

pub fn api_registry() -> vein.core.Registry {
    let reg = vein.core.Registry.new("my-api", "0.5.0")
    reg.add_probes() // registers /healthz and /readyz
    reg.add_type(vein.core.TypeDef.input("CreateNoteInput", [
        vein.core.FieldDef.str("title"),
    ]))
    reg.add_type(vein.core.TypeDef.output("Note", [
        vein.core.FieldDef.int64("id"),
        vein.core.FieldDef.str("title"),
    ]))
    reg.add_op(vein.core.OpDef {
        name: "create_note",
        kind: .Mutation,
        doc: "Create a note",
        input_type: .Some("CreateNoteInput"),
        output_type: .Some("Note"),
        http: .Some(vein.core.HttpBinding { method: "POST", path: "/notes", lane: .Worker, success_status: 201u16 }),
    })
    reg
}
```

## 4. Handle Requests (`app.blood`)

Bind routes 1-to-1 against `api_registry()`. Vein handles `/healthz` and `/readyz` automatically on the fast `.Inline` lane, while your JSON decoding and validation run on `.Worker`:

```blood
namespace my_api

pub const ROUTE_CREATE_NOTE: u32 = 10u32

@derive(Eq, Show, std.Json)
pub struct CreateNoteInput { pub title: str }

@derive(Eq, Show, std.Json)
pub struct Note { pub id: i64, pub title: str }

pub fn api_routes() -> Vec<vein.http.RouteSpec> fails { vein.core.Error } {
    vein.http.routes_from_registry(api_registry(), [
        vein.http.RouteEntry { op_name: "create_note", id: ROUTE_CREATE_NOTE },
    ])?
}

pub layer ApiDispatcher: vein.http.Dispatcher {
    fn routes() -> Vec<vein.http.RouteSpec> fails { vein.core.Error } { api_routes()? }
    fn dispatch_worker(route_id: u32, mut _ctx: vein.core.Context, mut req: http.Request) -> http.Response fails { vein.core.Error } {
        match route_id {
            ROUTE_CREATE_NOTE => {
                let input = vein.http.decode_json<CreateNoteInput>(req)?
                let v = vein.core.Violations.new()
                v.require_non_empty("title", input.title)
                v.finish("empty_title", "title must not be empty")?
                http.Response.json<Note>(201u16, Note { id: 1i64, title: input.title })
            },
            _ => fail vein.core.not_found("route", std.text.show(route_id)),
        }
    }
}
```

## 5. Wire `ServiceRuntime` (`main.blood`)

`ServiceRuntime` loads `.env` / environment config, configures redacted logging, seeds a CSPRNG `svc.sip_key()` (for `QueryCache.new`, `WsHub`, and `SseHub`), handles `--export-openapi`, and wires 5-stage graceful shutdown. Wrap startup in `vein.http.exit_on_startup` so any config or runtime boot failure prints a scrubbed diagnostic to `stderr` with exit code `2` (config) or `1` (runtime):

```blood
namespace my_api

priv fn run() -> u8 needs { std.sys.Clock, std.sys.Random, std.sys.Env, std.sys.Net, std.sys.Unix, std.sys.Fs, std.sys.Poll, std.sys.Signals, std.sys.Stdio, std.tasks.Tasks } fails { vein.core.Error } {
    let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
        name: "my-api",
        registry: .Some(api_registry()),
    })? {
        .Run(s) => s,
        .Exported => return 0u8,
    }
    defer svc.release()
    provide {
        vein.http.ServiceRuntime.Runtime(svc),
        http.SseHub.None,
        ApiDispatcher,
    } {
        svc.serve()
    }
}

pub fn main() -> u8 {
    provide { std.sys.Host, std.tasks.PoolTasks } {
        vein.http.exit_on_startup("my-api", try run())
    }
}
```

## 6. Test, Run & Verify

```sh
blood check && blood lint && blood test
vein openapi --check --json
vein doctor --strict --json
blood run
```

In a second terminal, try your new endpoint:

```sh
curl -i http://127.0.0.1:8080/healthz
curl -i -X POST http://127.0.0.1:8080/notes \
  -H 'Content-Type: application/json' \
  -d '{"title":"Hello Vein"}'
```

## Next Steps

- [What's New & Upgrading](/docs/upgrading) — coming from `v0.4.0`?
- [Forms, Params & Static Files](/docs/web) — everyday HTTP helpers
- [RFC 10008 HTTP `QUERY`](/docs/http-query) — safe, cacheable body-bearing queries
- [Auth, Sessions & JWTs](/docs/auth) — protect HTTP, SSE, and WebSockets in one place
- [Databases (`pkg/sql`)](/docs/data-sql) — wire SQLite or PostgreSQL safely
