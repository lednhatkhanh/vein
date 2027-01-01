`vein.config` loads configuration with clear, predictable precedence across defaults, profile TOML files, `.env` files, and environment variables — while keeping **secrets strictly out of `.env` files and logs**.

## How Precedence Works

1. **Environment variables** (highest priority)
2. **`.env` files** (loaded automatically when `load_dotenv: true`; `.local` is skipped in `Profile.Test`)
3. **Profile TOML config** (`development`, `test`, `production`)
4. **Built-in defaults** (lowest priority)

> **Important:** Secrets are different. `vein.config.env_secret("NAME")` reads **directly from `std.sys.Env`**, bypassing `.env` and TOML files so production credentials never slip in via a stray dotfile. Export secrets from your shell, secret manager, or `direnv`.

## Runtime Environment Variables

`ServiceRuntime` reads and forwards all of these automatically:

| Variable | Purpose | Example |
|---|---|---|
| `VEIN_ENV` | Profile: `development`, `test`, or `production` | `production` |
| `VEIN_HOST` | Bind IPv4 address | `127.0.0.1` |
| `VEIN_PORT` | Bind TCP port | `8080` |
| `VEIN_UNIX_SOCKET` | Bind Unix domain socket instead of TCP (max **103 UTF-8 bytes**, no NUL; enforced uniformly on Linux and macOS) | `/run/vein/app.sock` |
| `VEIN_WORKERS` | Bounded worker pool size | `4` |
| `VEIN_LOG` | Log level/filter (falls back to `BLOOD_LOG`) | `info` |
| `VEIN_MAX_BODY_BYTES` | Maximum request body size in bytes | `1048576` |
| `VEIN_QUERY_CACHE_MAX_BYTES` | Pod-local `QueryCache` memory budget in bytes | `33554432` |
| `VEIN_OTLP_SHUTDOWN_TIMEOUT_MS` | Max wait for OTLP span flush on shutdown | `3000` |
| `VEIN_CORS_ORIGINS` | Comma-separated allowed CORS origins | `https://app.example` |
| `VEIN_RETRY_AFTER_SECS` | `Retry-After` header value on `503` overload | `5` |
| `VEIN_REQUEST_ID_POLICY` | Request ID handling (`trust_incoming` / `trust`, or `always_generate`) | `trust_incoming` |
| `VEIN_BAGGAGE_ALLOWLIST` | W3C `baggage` keys forwarded to outbound calls | `tenant,region` |
| `VEIN_EXPOSE_TRACEPARENT` | Echo `traceparent` on HTTP responses | `true` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OTLP collector URL (active only when `enable_otlp: true`) | `http://127.0.0.1:4318` |

## Read Secrets Safely (`env_secret`)

Combine `vein.config.env_secret` with `vein.http.exit_on_startup` inside `priv fn run()` so missing or blank secrets fail fast with a scrubbed `stderr` diagnostic and exit code `2`:

```blood
priv fn run() -> u8 needs { ... } fails { vein.core.Error } {
    let svc = match vein.http.ServiceRuntime.init(vein.http.ServiceOptions {
        name: "auth-api",
        registry: .Some(auth_registry()),
    })? {
        .Run(s) => s,
        .Exported => return 0u8,
    }
    defer svc.release()

    let jwt_secret = vein.config.env_secret("JWT_SIGNING_KEY")?
    // ...
    svc.serve()
}

pub fn main() -> u8 {
    provide { std.sys.Host, std.tasks.PoolTasks } {
        vein.http.exit_on_startup("auth-api", try run())
    }
}
```

`env_secret` returns a `vein.config.NonEmptySecret` (wrapping `std.Redacted<str>`) — blank values fail fast at startup (exit `2`), and accidental formatting never prints the secret value.

## Debug Config Sources Without Leaking Secrets

```blood
let (_profile, snap) = vein.config.load_snapshot(vein.config.LoadOptions {})?
let keys = vein.config.all_runtime_env_keys()
let sources = vein.config.explain_sources(snap, keys.view_of())
// Reports origin (.Env / .File / .Default) without printing secret values.
```

## Built-In Value Decoders

| Decoder | Example | What It Enforces |
|---|---|---|
| `NonEmptySecret` | `vein.config.env_secret("VEIN_PROXY_SECRET")` | Non-blank secret wrapped in `std.Redacted<str>` |
| `DurationMs` | `drain_ms=5000` | Bounded millisecond integer |
| `ByteSize` | `VEIN_QUERY_CACHE_MAX_BYTES=33554432` | Parsed non-negative byte limit |
| `CommaList` | `tenant,region` | Trimmed string allowlist |
| `SampleRatio` | `0.1` | Validated ratio in `[0.0, 1.0]` |

## Example `.env` for Local Development

```sh
VEIN_ENV=development
VEIN_HOST=127.0.0.1
VEIN_PORT=8080
VEIN_WORKERS=4
VEIN_LOG=debug
VEIN_MAX_BODY_BYTES=1048576
VEIN_QUERY_CACHE_MAX_BYTES=33554432
VEIN_CORS_ORIGINS=http://localhost:3000
```

Export secrets separately in your shell:

```sh
export JWT_SIGNING_KEY="$(openssl rand -base64 32)"
```
