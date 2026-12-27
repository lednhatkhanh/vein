## Summary

<!-- What changed and why? Link the issue below so merging closes it automatically. -->

Closes #

## Spec / ADR Reference

<!-- Link `docs/designs/<slug>.md` or ADR in `docs/DECISIONS.md` if applicable. -->

## Verification

- [ ] `./scripts/check.sh` passes (fmt-check, `blood check`, `blood lint`, `blood lint --dead`, tests, builds, docs `--export-static`, `doctor --strict`, OpenAPI/registry/Caddyfile drift)
- [ ] `./scripts/security-check.sh pr` passes (`--asan`, `--ubsan`, VM `--fuzz`)
- [ ] Generated artifacts refreshed via `./scripts/regen.sh` (if `examples/*/schema.blood` or `cmd/vein-cli/` changed)
- [ ] Fresh-context diff review run (`vein-reviewer` subagent against `docs/PHILOSOPHY.md` 10-point checklist)
- [ ] Relevant docs updated (`ROADMAP.md`, `docs/DECISIONS.md`, `README.md`, `skills/vein/SKILL.md`, `CHANGELOG.md`)
