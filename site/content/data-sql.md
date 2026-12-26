Vein enforces a strict **zero SQL / zero Redis dependency boundary** inside `pkg/vein/*` (`ADR-002`). Applications integrate databases directly as ordinary `shareable service` providers using Blood `v0.0.23`'s non-`(early)` `pkg/sql` (`sql.sqlite` / `sql.pg`).

## Pattern: `examples/tasks-api`

`examples/tasks-api` demonstrates an authenticated SQLite CRUD service with:

- `ServiceRuntime` + `vein.config`
- `ProxyAuth` guarding all 4 `Dispatcher` ingress hooks with optional `VEIN_PROXY_SECRET`
- `require_principal` / `require_scope` route guards
- `TaskStore.Sqlite(db_path, db_lock)` provided alongside `TasksDispatcher`
- `RouteSpec.from_op` + OpenAPI `3.2.0` auto-extracted `{id}` path & `query_params`
- `decode_json<T>` + `Violations` (`422`)
- `QueryCache` with `scope_key` tenant isolation
- Typed `vein.test.Harness` tests

```sh
blood build --dev examples/tasks-api -o /tmp/tasks-api
TASKS_DB_PATH=/tmp/tasks.db /tmp/tasks-api
/tmp/tasks-api --export-openapi
```

## Offline Guide

```sh
vein guide db
```

## Post-`v0.1.0` (`v0.2+`): `marrow.*` & Redis

A standalone SQL toolkit (`marrow.{schema,query,migrate,driver,sqlite,pg,test}` + `marrow-cli`) and optional multi-replica Redis backing (including distributed `QueryHandleStore`) are planned as separate post-`v0.1.0` tracks.
