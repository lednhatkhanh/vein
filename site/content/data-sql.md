Vein keeps **zero SQL and zero Redis dependencies inside `pkg/vein/*`** (`ADR-002`). Applications wire Blood `v0.0.23`'s non-`(early)` `pkg/sql` (`sql.sqlite` / `sql.pg`) as an ordinary `shareable service`.

## 1. Row Model, Migrations & Error Mapping (`store.blood`)

From `examples/tasks-api/store.blood`:

```blood
@derive(sql.Row)
priv struct TaskRow {
    pub id: i64
    pub owner: str
    pub title: str
    pub done: i64
}

priv fn map_sql_error(err: sql.Error, resource: str, id: str, trace_id: str) -> vein.core.Error {
    match err {
        .NotFound => vein.core.not_found(resource, id),
        .UniqueViolation | .ForeignKeyViolation | .Constraint => vein.core.conflict("sql_constraint", "database constraint violation"),
        .Busy | .Timeout => vein.core.unavailable("database busy"),
        _ => vein.core.internal(trace_id),
    }
}

pub fn init_db(db_path: str) needs { std.sys.Fs, std.sys.Clock } fails { vein.core.Error } {
    let migs = [
        sql.Migration {
            version: 1i64,
            name: "create_tasks",
            up: "CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);",
        },
    ]
    provide { sql.sqlite.Open(db_path, sql.sqlite.OpenOptions {}) } {
        let _ = sql.migrate(migs.view_of())?
    }
}
```

## 2. Service Boundary (`shareable service TaskStore`)

```blood
pub shareable service TaskStore {
    fn list(owner: str, done_filter: Option<bool>, trace_id: str) -> Vec<Task> fails { vein.core.Error }
    fn get(owner: str, id: i64, trace_id: str) -> Task fails { vein.core.Error }
    fn create(owner: str, title: str, trace_id: str) -> Task fails { vein.core.Error }
    fn update(owner: str, id: i64, title: Option<str>, done: Option<bool>, trace_id: str) -> Task fails { vein.core.Error }
    fn delete(owner: str, id: i64, trace_id: str) -> bool fails { vein.core.Error }
    fn search(owner: str, q: str, trace_id: str) -> Vec<Task> fails { vein.core.Error }
}
```

## 3. Provide `TaskStore.Sqlite` in `main.blood`

```blood
let db_lock = std.sync.Shared.new_mutex<bool>(false)
defer std.sync.Shared.release_mutex(move db_lock)
provide {
    vein.http.ServiceRuntime.Runtime(svc),
    http.SseHub.None,
    TaskStore.Sqlite(db_path, db_lock),
    TasksDispatcher(qc),
    vein.http.ProxyAuth(auth_cfg),
} {
    svc.serve()
}
```

## 4. Build, Run & Export OpenAPI

```sh
blood build --dev examples/tasks-api -o /tmp/tasks-api
TASKS_DB_PATH=/tmp/tasks.db /tmp/tasks-api
/tmp/tasks-api --export-openapi
vein guide db
```
