`vein.config` (`pkg/vein/config/`, `caps: [Env, Fs]`) layers `.env` files, TOML config, and `VEIN_ENV` profiles (`Development`, `Test`, `Production`) directly over Blood's `pkg/config`.

## Precedence & Profiles

1. Explicit environment variables (`std.sys.Env`)
2. Profile `.env.<env>` / TOML overrides selected by `VEIN_ENV`
3. Base `.env`
4. Typed framework defaults inside `RuntimeConfig`

`ServiceRuntime` calls `vein.config.load_runtime_config()` and forwards **every** knob via `ServeConfig.from_runtime(config)`:

- `VEIN_HOST` / `VEIN_PORT` / `VEIN_UNIX_SOCKET`
- `VEIN_CORS_ORIGINS` (explicit allowlist; wildcard rejected by `vein doctor --strict`)
- `VEIN_RETRY_AFTER_SECS`
- `VEIN_REQUEST_ID_POLICY`
- `VEIN_BAGGAGE_ALLOWLIST`
- `VEIN_EXPOSE_TRACEPARENT`
- `VEIN_LOG` / `BLOOD_LOG`
- `OTEL_EXPORTER_OTLP_ENDPOINT`

## Secret-Safe `Value` Decoders

| Decoder | Purpose |
|---|---|
| `NonEmptySecret` | Wraps `std.Redacted<str>`; rejects empty/whitespace values; never leaks in logs or errors |
| `DurationMs` | Parses millisecond durations with safe bounds |
| `ByteSize` | Parses byte limits (e.g., `1 MiB`, `1048576`) |
| `CommaList` | Parses trimmed comma-separated allowlists |
| `SampleRatio` | Validates tracing sample rates in `[0.0, 1.0]` |

## Source Diagnostics Without Leaking Values

Call `vein.config.explain_sources` to inspect which layer provided each key (`.Env`, `.File`, `.Default`) without printing secret values.
