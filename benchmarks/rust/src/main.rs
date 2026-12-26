use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{header, HeaderMap, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{any, get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap},
    hash::{DefaultHasher, Hash, Hasher},
    sync::{Arc, RwLock},
};

#[derive(Clone)]
struct CachedResp {
    body: Bytes,
    etag: String,
}

#[derive(Clone)]
struct AppState {
    cache: Arc<RwLock<HashMap<String, CachedResp>>>,
    max_entries: usize,
}

#[derive(Serialize)]
struct PingOutput {
    status: &'static str,
}

#[derive(Deserialize)]
struct ItemInput {
    name: String,
    count: i64,
}

#[derive(Serialize)]
struct ItemOutput {
    id: u64,
    name: String,
    count: i64,
}

#[derive(Deserialize)]
struct SearchInput {
    q: String,
}

#[derive(Serialize)]
struct SearchOutput {
    query: String,
    count: usize,
    matches: [&'static str; 2],
}

fn is_json_ct(headers: &HeaderMap) -> bool {
    headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| {
            s.split(';')
                .next()
                .unwrap_or("")
                .trim()
                .eq_ignore_ascii_case("application/json")
        })
        .unwrap_or(false)
}

fn canonicalize(v: &Value) -> Value {
    match v {
        Value::Object(map) => {
            let mut sorted = BTreeMap::new();
            for (k, val) in map {
                sorted.insert(k.clone(), canonicalize(val));
            }
            let mut out = serde_json::Map::new();
            for (k, val) in sorted {
                out.insert(k, val);
            }
            Value::Object(out)
        }
        Value::Array(arr) => Value::Array(arr.iter().map(canonicalize).collect()),
        other => other.clone(),
    }
}

async fn ping() -> impl IntoResponse {
    Json(PingOutput { status: "ok" })
}

async fn post_item(
    Path(id): Path<u64>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if !is_json_ct(&headers) {
        return (StatusCode::UNSUPPORTED_MEDIA_TYPE, r#"{"code":"unsupported_media_type"}"#)
            .into_response();
    }
    let input: ItemInput = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => {
            return (StatusCode::UNPROCESSABLE_ENTITY, r#"{"code":"invalid_json"}"#)
                .into_response();
        }
    };
    if input.name.trim().is_empty() || input.name.len() > 128 || input.count < 0 {
        return (StatusCode::UNPROCESSABLE_ENTITY, r#"{"code":"invalid_item"}"#).into_response();
    }
    Json(ItemOutput {
        id,
        name: input.name,
        count: input.count,
    })
    .into_response()
}

async fn query_search(
    State(state): State<AppState>,
    method: Method,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if method.as_str() != "QUERY" {
        return (StatusCode::METHOD_NOT_ALLOWED, r#"{"code":"method_not_allowed"}"#)
            .into_response();
    }
    if !is_json_ct(&headers) {
        return (StatusCode::UNSUPPORTED_MEDIA_TYPE, r#"{"code":"unsupported_media_type"}"#)
            .into_response();
    }
    let val: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => {
            return (StatusCode::BAD_REQUEST, r#"{"code":"invalid_json"}"#).into_response();
        }
    };
    let canon = serde_json::to_vec(&canonicalize(&val)).unwrap_or_default();
    let tenant = headers
        .get("x-tenant")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("default");
    let mut key = String::with_capacity(tenant.len() + 1 + canon.len());
    key.push_str(tenant);
    key.push('\0');
    key.push_str(&String::from_utf8_lossy(&canon));

    if let Some(hit) = state.cache.read().ok().and_then(|m| m.get(&key).cloned()) {
        return (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, "application/json".to_string()),
                (header::CACHE_CONTROL, "private".to_string()),
                (header::ETAG, hit.etag),
            ],
            hit.body,
        )
            .into_response();
    }

    let input: SearchInput = match serde_json::from_slice(&canon) {
        Ok(v) => v,
        Err(_) => {
            return (StatusCode::UNPROCESSABLE_ENTITY, r#"{"code":"invalid_search"}"#)
                .into_response();
        }
    };
    let resp_body = Bytes::from(
        serde_json::to_vec(&SearchOutput {
            query: input.q,
            count: 2,
            matches: ["alpha", "beta"],
        })
        .unwrap_or_default(),
    );
    let mut hasher = DefaultHasher::new();
    key.hash(&mut hasher);
    let etag = format!("\"{}\"", hasher.finish());

    if let Ok(mut map) = state.cache.write() {
        if map.len() >= state.max_entries {
            map.clear();
        }
        map.insert(
            key,
            CachedResp {
                body: resp_body.clone(),
                etag: etag.clone(),
            },
        );
    }

    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json".to_string()),
            (header::CACHE_CONTROL, "private".to_string()),
            (header::ETAG, etag),
        ],
        resp_body,
    )
        .into_response()
}

#[tokio::main]
async fn main() {
    let port = std::env::var("PORT")
        .or_else(|_| std::env::var("VEIN_PORT"))
        .unwrap_or_else(|_| "8092".to_string());
    let state = AppState {
        cache: Arc::new(RwLock::new(HashMap::with_capacity(256))),
        max_entries: 4096,
    };
    let app = Router::new()
        .route("/ping", get(ping))
        .route("/items/{id}", post(post_item))
        .route("/search", any(query_search))
        .with_state(state);
    let listener = tokio::net::TcpListener::bind(format!("127.0.0.1:{port}"))
        .await
        .expect("bind");
    axum::serve(listener, app).await.expect("serve");
}
