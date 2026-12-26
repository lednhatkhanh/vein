`vein.config` (`pkg/vein/config/`, `caps: [Env, Fs]`) layers profile TOML, `.env` files (`load_dotenv: true` by default; `.local` skipped in `Profile.Test`), and environment variables directly over Blood's `pkg/config`. For secrets, `vein.config.env_secret(name)` reads `std.sys.Env` directly (bypassing `.env`/TOML) — export secrets from your shell, secret manager, or `direnv`.

## Environment Variable Example

```sh
export VEIN_ENV=development
export VEIN_HOST=127.0.0.1
export VEIN_PORT=8080
export VEIN_WORKERS=4
export VEIN_LOG=info
export VEIN_MAX_BODY_BYTES=1048576
export VEIN_QUERY_CACHE_MAX_BYTES=33554432
export VEIN_OTLP_SHUTDOWN_TIMEOUT_MS=3000
export VEIN_CORS_ORIGINS=https://app.example
export VEIN_RETRY_AFTER_SECS=5
export VEIN_REQUEST_ID_POLICY=trust_valid
export VEIN_BAGGAGE_ALLOWLIST=tenant
export VEIN_EXPOSE_TRACEPARENT=true
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
```

## Loading `RuntimeConfig` & Inspecting Sources

```blood
let cfg = vein.config.load_runtime_config()?
let sources = vein.config.explain_sources(cfg)
// Prints origin (.Env / .File / .Default) without ever printing secret values!
```

## Parsing Secrets Safely (`vein.config.env_secret`)

Pattern directly from `examples/auth-api/main.blood`:

```blood
let jwt_secret = match try vein.config.env_secret("JWT_SIGNING_KEY") {
    .Ok(s) => s,
    .Err(e) => {
        std.sys.Stdio.eprintln("auth-api: ${e.message()}")
        return 2u8
    },
}
```

## Forwarding Everything via `ServeConfig.from_runtime`

```blood
let runtime_cfg = vein.config.load_runtime_config()?
let serve_cfg = vein.http.ServeConfig.from_runtime(runtime_cfg)
```

`ServiceRuntime` invokes this automatically, forwarding `VEIN_HOST`, `VEIN_UNIX_SOCKET`, `VEIN_WORKERS`, `VEIN_MAX_BODY_BYTES`, `VEIN_QUERY_CACHE_MAX_BYTES`, `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS`, `VEIN_CORS_ORIGINS`, `VEIN_RETRY_AFTER_SECS`, `VEIN_REQUEST_ID_POLICY`, `VEIN_BAGGAGE_ALLOWLIST`, `VEIN_EXPOSE_TRACEPARENT`, `VEIN_LOG`/`BLOOD_LOG`, and explicit `enable_otlp` gating.

## Built-In Value Decoders

| Decoder | Example | Guarantee |
|---|---|---|
| `NonEmptySecret` | `vein.config.env_secret("VEIN_PROXY_SECRET")` | Wraps `std.Redacted<str>`; rejects blank values |
| `DurationMs` | `drain_ms=5000` | Bounded millisecond integer |
| `ByteSize` | `VEIN_QUERY_CACHE_MAX_BYTES=33554432` | Parsed byte limit |
| `CommaList` | `tenant,region` | Trimmed allowlist |
| `SampleRatio` | `0.1` | Clamped/validated in `[0.0, 1.0]` |
