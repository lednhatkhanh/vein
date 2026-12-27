Vein is **agent-first, human-second** (`ADR-019`, `ADR-024`). Strict explicit-over-implicit rules apply inside `pkg/vein/*` internals, while consumer APIs stay concise, statically typed, and free of hidden magic.

## Inspect Live Signatures First

```sh
blood map --sig 'vein.*'
blood map --sig 'vein.http.*'
blood show --docs vein.http.ServiceRuntime
vein guide traps
```

## Recommended Agent Work-Loop

```sh
# 1. Fast inner loop after editing a package
./scripts/check.sh fast pkg/vein/http

# 2. Regenerate OpenAPI/registry artifacts after schema edits
./scripts/regen.sh

# 3. Full finish gate before completing a task
./scripts/check.sh
./scripts/security-check.sh
```

## Verify Zero Drift in JSON Output

```json
{"schema_version":1,"ok":true,"command":"doctor","dry_run":false,"diagnostics":[],"data":{"strict":true,"files_scanned":108}}
```

## Machine-Readable Endpoints

| Endpoint | Format | Purpose |
|---|---|---|
| `/llms.txt` | `text/plain` | Concise index of all docs, guides, and endpoints |
| `/llms-full.txt` | `text/plain` | Combined Markdown bundle of the full `v0.2.0` docs corpus |
| `/docs/<slug>.md` | `text/markdown` | Raw Markdown mirror for any documentation page |
| `Accept: text/markdown` | `text/markdown` | Negotiated directly on `/`, `/benchmarks`, `/guides`, `/packages`, `/docs/<slug>` |
| `/benchmarks.md` | `text/markdown` | Exact 12-row benchmark matrix, environment, and caveats |

## Generated Files (Do Not Hand-Edit)

- `examples/notes-api/registry.json` & `openapi.json`
- `examples/realtime-chat/registry.json` & `openapi.json`
- `examples/tasks-api/registry.json` & `openapi.json`
- `examples/auth-api/registry.json` & `openapi.json`
