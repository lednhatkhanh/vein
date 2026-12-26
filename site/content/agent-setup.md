Vein is **agent-first, human-second** (`ADR-019`). Strict explicit-over-implicit rules apply inside `pkg/vein/*` internals, while consumer APIs stay concise, statically typed, and free of hidden magic so coding agents can inspect every `needs`/`fails` contract directly.

## Inspect Live Signatures First

Prefer signature queries over reading full source files:

```sh
blood map --sig 'vein.*'
blood map --sig 'vein.http.*'
blood show --docs vein.http.ServiceRuntime
blood guide traps
```

## Machine-Readable Endpoints

This documentation site exposes Markdown and index endpoints designed for coding agents:

| Endpoint | Format | Purpose |
|---|---|---|
| `/llms.txt` | `text/plain` | Concise index of all docs, guides, and endpoints |
| `/llms-full.txt` | `text/plain` | Combined Markdown bundle of the full `v0.1.0` docs corpus |
| `/docs/<slug>.md` | `text/markdown` | Raw Markdown mirror for any documentation page |
| `Accept: text/markdown` | `text/markdown` | Content negotiation directly on `/`, `/benchmarks`, `/guides`, `/packages`, and `/docs/<slug>` |
| `/benchmarks.md` | `text/markdown` | Exact 12-row benchmark matrix, environment, and caveats |

## Offline CLI Guides

```sh
vein guide list
vein guide http-query
vein guide realtime
vein guide auth
vein guide db
```

## Recommended Agent Work-Loop

1. Query `blood map --sig 'vein.*'` and read `skills/vein/SKILL.md`.
2. Edit minimal scope; run `./scripts/check.sh fast pkg/vein/<pkg>`.
3. Regenerate artifacts after editing `examples/*/schema.blood` or `cmd/vein-cli/` with `./scripts/regen.sh`.
4. Finish with `./scripts/check.sh` and `vein doctor --strict --json`.

## Generated Files (Do Not Hand-Edit)

- `examples/notes-api/registry.json` & `openapi.json`
- `examples/realtime-chat/registry.json` & `openapi.json`
- `examples/tasks-api/registry.json` & `openapi.json`
