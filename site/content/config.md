`vein.config` (`pkg/vein/config/`, `caps: [Env, Fs]`) layers `.env`, profile `.env.<env>`, TOML, and environment variables directly over Blood's `pkg/config`.

## `.env` Example (`.env.example`)

```env
VEIN_ENV=development
VEIN_HOST=127.0.0.1
VEIN_PORT=8080
VEIN_LOG=info
VEIN_CORS_ORIGINS=https://app.example
VEIN_RETRY_AFTER_SECS=5
VEIN_REQUEST_ID_POLICY=trust_valid
VEIN_BAGGAGE_ALLOWLIST=tenant
VEIN_EXPOSE_TRACEPARENT=true
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
```

## Loading `RuntimeConfig` & Inspecting Sources

```blood
let cfg = vein.config.load_runtime_config()?
let sources = vein.config.explain_sources(cfg)
// Prints origin (.Env / .File / .Default) without ever printing secret values!
```

## Parsing Secrets Safely (`NonEmptySecret`)

Pattern directly from `examples/tasks-api/main.blood`:

```blood
let proxy_secret: Option<vein.config.NonEmptySecret> = match std.sys.Env.var("VEIN_PROXY_SECRET") {
    .Some(raw) if !raw.trim().is_empty() => match try config.Value.from_config<vein.config.NonEmptySecret>(
        raw,
        "VEIN_PROXY_SECRET",
        .Env { name: "VEIN_PROXY_SECRET" },
    ) {
        .Ok(s) => .Some(s),
        .Err(_) => return 2u8,
    },
    _ => .None,
}
```

## Forwarding Everything via `ServeConfig.from_runtime`

```blood
let runtime_cfg = vein.config.load_runtime_config()?
let serve_cfg = vein.http.ServeConfig.from_runtime(runtime_cfg)
```

`ServiceRuntime` invokes this automatically, forwarding `VEIN_HOST`, `VEIN_UNIX_SOCKET`, `VEIN_CORS_ORIGINS`, `VEIN_RETRY_AFTER_SECS`, `VEIN_REQUEST_ID_POLICY`, `VEIN_BAGGAGE_ALLOWLIST`, `VEIN_EXPOSE_TRACEPARENT`, `VEIN_LOG`/`BLOOD_LOG`, and `OTEL_EXPORTER_OTLP_ENDPOINT`.

## Built-In Value Decoders

| Decoder | Example | Guarantee |
|---|---|---|
| `NonEmptySecret` | `VEIN_PROXY_SECRET` | Wraps `std.Redacted<str>`; rejects blank values |
| `DurationMs` | `drain_ms=5000` | Bounded millisecond integer |
| `ByteSize` | `max_bytes=1048576` | Parsed byte limit |
| `CommaList` | `tenant,region` | Trimmed allowlist |
| `SampleRatio` | `0.1` | Clamped/validated in `[0.0, 1.0]` |
