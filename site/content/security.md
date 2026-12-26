Vein terminates **TLS, HTTP/2, HTTP/3, and edge JWT/OIDC/`forward_auth`** externally at a trusted reverse proxy (**Caddy**, **Envoy `v1.40+`**, or **nginx**), forwarding plain HTTP/1.1 over loopback TCP or a private Unix domain socket (`BoundServer.bind_unix`).

## All-Ingress Crypto-Free `ProxyAuth`

`vein.http.ProxyAuth` wraps **all four `Dispatcher` ingress hooks** so realtime endpoints can never bypass auth:

- `dispatch_inline`
- `dispatch_worker`
- `dispatch_sse`
- `on_ws_upgrade`

Behavior:

1. Strips/clears any pre-existing `ctx.principal` before inspecting trusted proxy headers.
2. Optionally verifies a shared proxy secret header (`X-Vein-Proxy-Secret` / `vein.config.NonEmptySecret`) using constant-time comparison on TCP hops.
3. Rejects control characters and oversized (`> 256`-byte) identity subjects.
4. Pairs with `require_principal`, `require_scope`, and `require_any_scope` (`401` + `WWW-Authenticate` / `403`).

## Banned Unaudited Crypto & TLS

Vein prohibits `pkg/tls`, `pkg/tls.io`, `pkg/http.tls`, `pkg/jwt`, `pkg/bls`, `pkg/kzg`, `pkg/merkle`, `pkg/secp256k1`, `std.hash` BLAKE3, `run_tls*`, and cryptographic `std.crypto.*` primitives.

Allowed exceptions: `std.crypto.SipKey`, `std.crypto.Secret`, `std.crypto.SecretBytes`, `std.crypto.Wipe`.

## Threat-Model Highlights (`SECURITY.md`)

| Threat | Built-In Mitigation |
|---|---|
| Header spoofing (HTTP/SSE/WS) | All-4-hook `ProxyAuth` + optional constant-time `NonEmptySecret` |
| CRLF / Request-ID injection | `validate_request_id` ASCII/length guard (`<= 128` bytes), CSPRNG replacement |
| `QUERY` parser differentials | `canonicalize_json` rejects duplicate keys, deep nesting, trailing bytes |
| HashDoS | Keyed `std.SipHash` / `std.SecureMap.with_key` in `QueryCache`, `SseHub`, `WsHub` |
| WebSocket CSWSH & DoS | Non-wildcard `Origin`, masking `1002`, size `1009`, UTF-8 `1007`, connection caps |
| Log injection & secret leak | ECMA-48 CSI/OSC/C1/`U+2028` `Redactor`, RFC 7493 key guard, zero payload logging |
| Predictable prod traces | CSPRNG `new_prod_tracer_state()`; `vein doctor --strict` rejects seeded tracers |

## Automated Verification

```sh
vein doctor --strict --json
./scripts/security-check.sh   # ASan, UBSan, and VM fuzz on pkg/vein/http and pkg/vein/log
```
