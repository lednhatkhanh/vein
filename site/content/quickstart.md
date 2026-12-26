Build a complete Vein `v0.1.0` HTTP + RFC 10008 `QUERY` service on **Blood `v0.0.23`** in four small files.

## 1. Scaffold with `vein-cli`

```sh
blood build --dev cmd/vein-cli -o /tmp/vein
/tmp/vein new my-api --preset production-proxy --dry-run --json
/tmp/vein new my-api --preset production-proxy
```

## 2. Declare Explicit `caps` (`package.blood`)

Every Vein app pins its capability ceiling explicitly and depends on `vein.*` via `.Git`:

```blood
Package {
    name: "my-api"
    entry: "my_api.main"
    caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler]
    test_caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler]
    deps: [
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "vein.core", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.1.0", path: "pkg/vein/core" } }
        Dep { name: "vein.http", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.1.0", path: "pkg/vein/http" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
    ]
    test_deps: [
        Dep { name: "vein.test", source: .Git { url: "https://github.com/lednhatkhanh/vein.git", tag: "v0.1.0", path: "pkg/vein/test" }, caps: [.Clock, .Random, .Env, .Net, .Fs, .Process, .Stdio, .Scheduler] }
    ]
}
```

## 3. Define Schema Once (`schema.blood`)

```blood
namespace my_api

pub fn api_registry() -> vein.core.Registry {
    let reg = vein.core.Registry.new("my-api", "0.1.0")
    reg.add_type(vein.core.TypeDef.output("HealthOutput", [
        vein.core.FieldDef.str("status"),
    ]))
    reg.add_type(vein.core.TypeDef.input("CreateNoteInput", [
        vein.core.FieldDef.str("title"),
    ]))
    reg.add_type(vein.core.TypeDef.output("Note", [
        vein.core.FieldDef.int64("id"),
        vein.core.FieldDef.str("title"),
    ]))
    reg.add_op(vein.core.OpDef {
        name: "health",
        kind: .Query,
        doc: "Liveness probe",
        output_type: "HealthOutput",
        idempotent: true,
        http: .Some(vein.core.HttpBinding { method: "GET", path: "/healthz", lane: .Inline, is_probe: true }),
    })
    reg.add_op(vein.core.OpDef {
        name: "create_note",
        kind: .Mutation,
        doc: "Create a note",
        input_type: .Some("CreateNoteInput"),
        output_type: "Note",
        http: .Some(vein.core.HttpBinding { method: "POST", path: "/notes", lane: .Worker, success_status: 201u16 }),
    })
    reg
}
```

## 4. Implement the Dual-Lane `Dispatcher` (`app.blood`)

```blood
namespace my_api

pub const ROUTE_HEALTH: u32 = vein.http.PROBE_HEALTH_ID
pub const ROUTE_CREATE_NOTE: u32 = 10u32

@derive(Eq, Show, std.Json)
pub struct CreateNoteInput { pub title: str }

@derive(Eq, Show, std.Json)
pub struct Note { pub id: i64, pub title: str }

pub fn api_routes() -> Vec<vein.http.RouteSpec> {
    let reg = api_registry()
    let ids: [u32] = [ROUTE_HEALTH, ROUTE_CREATE_NOTE]
    let out: Vec<vein.http.RouteSpec> = []
    for i in 0..reg.ops.len() {
        match try vein.http.RouteSpec.from_op(ids[i], reg.ops[i]) {
            .Ok(r) => out.push(r),
            .Err(_) => (),
        }
    }
    out
}

pub layer ApiDispatcher: vein.http.Dispatcher needs { vein.http.ServerLifecycle } {
    fn routes() -> Vec<vein.http.RouteSpec> { api_routes() }
    fn dispatch_inline(route_id: u32, mut _ctx: vein.core.Context, mut _req: http.Request) -> http.Response fails { vein.core.Error } {
        match vein.http.dispatch_probe(route_id) {
            .Some(res) => return res,
            .None => fail vein.core.not_found("route", std.text.show(route_id)),
        }
    }
    fn dispatch_worker(route_id: u32, mut _ctx: vein.core.Context, mut req: http.Request) -> http.Response fails { vein.core.Error } {
        match route_id {
            ROUTE_CREATE_NOTE => {
                let input = vein.http.decode_json<CreateNoteInput>(req)?
                let v = vein.core.Violations.new()
                v.require_non_empty("$.title", input.title)
                v.finish("empty_title", "title must not be empty")?
                http.Response.json<Note>(201u16, Note { id: 1i64, title: input.title })
            },
            _ => fail vein.core.not_found("route", std.text.show(route_id)),
        }
    }
}
```

## 5. Wire `ServiceRuntime` (`main.blood`)

```blood
namespace my_api

pub fn main() -> u8 {
    provide { http.Client.Host } {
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
            ApiDispatcher,
        } {
            svc.serve()
        }
    }
}
```

## 6. Check, Export OpenAPI & Run

```sh
./scripts/check.sh
blood build --dev . -o /tmp/my-api
/tmp/my-api --export-openapi > openapi.json
/tmp/my-api
```
