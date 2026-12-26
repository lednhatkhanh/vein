Vein emits **OpenAPI `3.2.0` / JSON Schema `2020-12` exclusively** (`3.1` was removed in `M1.6` per `ADR-001`). One pure library function — `vein.core.openapi_json(reg)` — powers both runtime `--export-openapi` and `vein openapi --check --json`.

## Single-Source Contract

1. Define types and operations once in `schema.blood` using `vein.core.{Registry, TypeDef, FieldDef}` (`@derive(std.Json)`).
2. Bind HTTP handlers directly with `RouteSpec.from_op(id, op)`.
3. Verify zero drift at startup via `vein.http.verify_registry_routes(reg, routes)`.
4. Drift-check committed specs in CI via `vein openapi --check --json`.

## What `openapi_json` Generates

- Native OpenAPI `3.2.0` `query` HTTP method items.
- Auto-extracted `{param}` **path parameters** (`in: "path"`, `required: true`) from route paths.
- Explicit **`query_params`** declared on `HttpBinding`.
- SSE (`OpKind.Stream`) `text/event-stream` responses with **`itemSchema`**.
- WebSocket (`OpKind.BidiStream`) **`101 Switching Protocols`** upgrade responses.
- Nullable unions via `anyOf`, `{}` for `ScalarKind.Json`, `FieldViolation`, and `"default"` RFC 9457 `application/problem+json` response.
- `${op.name}_post_compat` `operationId` when `compat_post_fallback` is enabled.

## Regenerate & Drift Check

```sh
./scripts/regen.sh
(cd examples/tasks-api && vein openapi --check --json)
```
