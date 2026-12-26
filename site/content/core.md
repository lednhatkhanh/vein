`vein.core` (`pkg/vein/core/`) is completely pure: **`caps: []`** and **`deps: []`** (`verify` in `test_deps` only). It defines the canonical data model shared across HTTP, OpenAPI `3.2.0`, logging, tracing, and `vein-cli`.

## Core Types

- **`Context`** — explicit correlation envelope passed through handlers (`request_id`, `trace_id`, `span_id`, `principal`, `cancelled: bool`). Never stores `CancelToken` (not `Portable`) and never uses thread-locals.
- **`Error` (13 variants)** — exhaustive domain error enum mapped directly to HTTP status codes and RFC 9457 `application/problem+json` (`"type": "about:blank"`).
- **`Violations`** — accumulating field-validation collector producing structured `422 Unprocessable Entity` `FieldViolation` lists instead of failing on the first bad field.
- **`SchemaIR` & `Registry`** — `@derive(std.Json)` schema types built with concise helpers:
  - `FieldDef.{str, opt_str, id, int64, bool, list_of}`
  - `TypeDef.{input, output}`
  - `OpKind.{Query, Mutation, Stream, BidiStream}`
- **`openapi_json(reg)`** — single-source pure library OpenAPI `3.2.0` / JSON Schema `2020-12` exporter.

## Capability Ceiling Policy

Every package under `pkg/vein/*` declares its exact `caps` ceiling in `package.blood`, and `workspace.blood` lists each transitive `Grant` once.

| Package | `caps` Ceiling |
|---|---|
| `vein.core` | `[]` |
| `vein.config` | `Env, Fs` |
| `vein.log` | `Stdio, Fs, Env, Clock, Scheduler` |
| `vein.trace` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` |
| `vein.http` | `Clock, Random, Env, Net, Fs, Process, Stdio, Scheduler` |

## RFC 9457 Problem Details Example

```json
{
  "type": "about:blank",
  "title": "Unprocessable Entity",
  "status": 422,
  "detail": "limit must be <= 100",
  "request_id": "req_01j8f9c2",
  "trace_id": "4bf92f3577b34da6"
}
```
