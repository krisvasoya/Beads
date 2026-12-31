//! Local-WiFi HTTP/1.1 sync server powered by `tiny_http` listening on 0.0.0.0:8787.

use rusqlite::Connection;
use serde::Serialize;
use std::io::Read;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tiny_http::{Header, Method, Response, Server, StatusCode};

use crate::db::commands::get_or_create_profile;
use crate::db::DEFAULT_LOCAL_USER_ID;

use super::ops::{process_sync_request, SyncRequest};
use super::pairing::{
    is_sync_enabled, mark_device_synced, verify_bearer_token, SYNC_SERVER_PORT,
};

pub const SYNC_UPDATED_EVENT: &str = "shayona-sync-updated";
pub const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_SYNC_OPERATIONS: usize = 500;
const SYNC_WORKER_THREADS: usize = 4;
const SYNC_QUEUE_CAPACITY: usize = 16;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PingResponse {
    ok: bool,
    prefix: String,
    device_name: String,
    shop_name: String,
    schema_version: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncEventPayload {
    device_id: String,
    device_name: String,
    prefix: String,
    applied_count: usize,
}

pub struct HttpReply {
    pub status: u16,
    pub body: String,
    pub event_payload: Option<(String, String, String, usize)>,
}

fn json_error(status: u16, msg: &str) -> HttpReply {
    HttpReply {
        status,
        body: serde_json::json!({ "error": msg }).to_string(),
        event_payload: None,
    }
}

fn extract_bearer(auth_header: Option<&str>) -> Option<&str> {
    let raw = auth_header?.trim();
    let rest = raw
        .strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))?;
    let tok = rest.trim();
    if tok.is_empty() {
        None
    } else {
        Some(tok)
    }
}

/// Core pure request dispatcher usable both by live `tiny_http` threads and unit/TCP tests.
pub fn handle_http_request(
    method: &str,
    path: &str,
    auth_header: Option<&str>,
    body: &str,
    conn: &mut Connection,
) -> HttpReply {
    if !is_sync_enabled(conn) {
        return json_error(503, "Mobile sync is disabled on desktop.");
    }

    let Some(token) = extract_bearer(auth_header) else {
        return json_error(401, "Missing bearer authorization token.");
    };

    let Some(device) = verify_bearer_token(conn, token) else {
        return json_error(401, "Invalid or revoked device token.");
    };

    let clean_path = path.split('?').next().unwrap_or(path);
    match (method, clean_path) {
        ("GET", "/v1/ping") => {
            let shop_name = get_or_create_profile(conn, DEFAULT_LOCAL_USER_ID)
                .map(|p| p.shop_name)
                .unwrap_or_else(|_| "Shayona Enterprise".to_string());
            let payload = PingResponse {
                ok: true,
                prefix: device.prefix,
                device_name: device.device_name,
                shop_name,
                schema_version: crate::db::migrations::CURRENT_SCHEMA_VERSION,
            };
            HttpReply {
                status: 200,
                body: serde_json::to_string(&payload).unwrap_or_else(|_| "{}".to_string()),
                event_payload: None,
            }
        }
        ("POST", "/v1/sync") => {
            let parsed: SyncRequest = match serde_json::from_str(body) {
                Ok(r) => r,
                Err(_) => return json_error(400, "Invalid sync JSON payload."),
            };
            if parsed.operations.len() > MAX_SYNC_OPERATIONS {
                return json_error(
                    400,
                    &format!(
                        "Too many operations in a single sync request (max {MAX_SYNC_OPERATIONS})."
                    ),
                );
            }
            match process_sync_request(conn, parsed) {
                Ok(resp) => {
                    mark_device_synced(conn, &device.id);
                    let applied_count = resp
                        .results
                        .iter()
                        .filter(|r| matches!(r.status, super::ops::SyncOpStatus::Applied))
                        .count();
                    let event_payload = if resp.mutated {
                        Some((device.id, device.device_name, device.prefix, applied_count))
                    } else {
                        None
                    };
                    HttpReply {
                        status: 200,
                        body: serde_json::to_string(&resp).unwrap_or_else(|_| "{}".to_string()),
                        event_payload,
                    }
                }
                Err(e) => json_error(500, &format!("Sync processing failed: {e}")),
            }
        }
        _ => json_error(404, "Endpoint not found."),
    }
}

fn serve_tiny_request(
    mut request: tiny_http::Request,
    conn_arc: &Arc<Mutex<Connection>>,
    app_handle: Option<&AppHandle>,
) {
    let method = match request.method() {
        Method::Get => "GET",
        Method::Post => "POST",
        _ => "OTHER",
    };
    let url = request.url().to_string();
    let auth_header = request
        .headers()
        .iter()
        .find(|h| h.field.equiv("Authorization"))
        .map(|h| h.value.as_str().to_string());

    let mut body = String::new();
    if method == "POST" {
        let mut limited = request.as_reader().take((MAX_BODY_BYTES + 1) as u64);
        if limited.read_to_string(&mut body).is_err() || body.len() > MAX_BODY_BYTES {
            let reply = json_error(413, "Sync request payload too large.");
            let header = Header::from_bytes(b"Content-Type", b"application/json").unwrap();
            let _ = request.respond(
                Response::from_string(reply.body)
                    .with_status_code(StatusCode(reply.status))
                    .with_header(header),
            );
            return;
        }
    }

    let reply = match conn_arc.lock() {
        Ok(mut conn) => handle_http_request(method, &url, auth_header.as_deref(), &body, &mut conn),
        Err(_) => json_error(500, "Database lock unavailable."),
    };

    if let (Some(app), Some((device_id, device_name, prefix, applied_count))) =
        (app_handle, reply.event_payload)
    {
        let _ = app.emit(
            SYNC_UPDATED_EVENT,
            SyncEventPayload {
                device_id,
                device_name,
                prefix,
                applied_count,
            },
        );
    }

    let content_type = Header::from_bytes(b"Content-Type", b"application/json").unwrap();
    let _ = request.respond(
        Response::from_string(reply.body)
            .with_status_code(StatusCode(reply.status))
            .with_header(content_type),
    );
}

/// Dispatches incoming HTTP requests across a bounded worker pool so a slow or
/// stalled client cannot block other requests or hold the SQLite mutex over network I/O.
fn spawn_worker_pool(
    conn_arc: Arc<Mutex<Connection>>,
    app_handle: Option<AppHandle>,
) -> std::sync::mpsc::SyncSender<tiny_http::Request> {
    let (tx, rx) = std::sync::mpsc::sync_channel::<tiny_http::Request>(SYNC_QUEUE_CAPACITY);
    let rx_shared = Arc::new(Mutex::new(rx));

    for _ in 0..SYNC_WORKER_THREADS {
        let rx_clone = Arc::clone(&rx_shared);
        let conn_clone = Arc::clone(&conn_arc);
        let app_clone = app_handle.clone();
        std::thread::spawn(move || loop {
            let next_req = {
                let Ok(rx_guard) = rx_clone.lock() else {
                    break;
                };
                rx_guard.recv()
            };
            let Ok(req) = next_req else {
                break;
            };
            serve_tiny_request(req, &conn_clone, app_clone.as_ref());
        });
    }

    tx
}

fn enqueue_request(tx: &std::sync::mpsc::SyncSender<tiny_http::Request>, request: tiny_http::Request) {
    if let Err(std::sync::mpsc::TrySendError::Full(req)) = tx.try_send(request) {
        let reply = json_error(503, "Sync server is busy. Please retry.");
        let header = Header::from_bytes(b"Content-Type", b"application/json").unwrap();
        let _ = req.respond(
            Response::from_string(reply.body)
                .with_status_code(StatusCode(reply.status))
                .with_header(header),
        );
    }
}

/// Spawns the background LAN HTTP sync server on `0.0.0.0:8787` inside the Tauri process.
pub fn spawn_sync_server(app_handle: AppHandle, conn_arc: Arc<Mutex<Connection>>) {
    let worker_tx = spawn_worker_pool(conn_arc, Some(app_handle));
    std::thread::spawn(move || {
        let bind_addr = format!("0.0.0.0:{SYNC_SERVER_PORT}");
        let server = match Server::http(&bind_addr) {
            Ok(srv) => srv,
            Err(e) => {
                eprintln!("[ShayonaSync] Failed to bind sync server on {bind_addr}: {e}");
                return;
            }
        };

        for request in server.incoming_requests() {
            enqueue_request(&worker_tx, request);
        }
    });
}

#[cfg(test)]
pub(crate) fn spawn_ephemeral_test_server(
    conn_arc: Arc<Mutex<Connection>>,
) -> (std::net::SocketAddr, std::sync::Arc<std::sync::atomic::AtomicBool>) {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    let server = Server::http("127.0.0.1:0").expect("bind ephemeral port");
    let addr = server
        .server_addr()
        .to_ip()
        .expect("resolve ephemeral socket addr");
    let worker_tx = spawn_worker_pool(conn_arc, None);
    let stop_flag = Arc::new(AtomicBool::new(false));
    let stop_clone = Arc::clone(&stop_flag);

    std::thread::spawn(move || {
        while !stop_clone.load(Ordering::Relaxed) {
            if let Ok(Some(req)) = server.recv_timeout(Duration::from_millis(25)) {
                enqueue_request(&worker_tx, req);
            }
        }
    });

    (addr, stop_flag)
}
