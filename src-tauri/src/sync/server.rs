//! Local-WiFi HTTP/1.1 sync server over `std::net::TcpListener` listening on 0.0.0.0:8787.

use rusqlite::Connection;
use serde::Serialize;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::db::commands::get_or_create_profile;
use crate::db::DEFAULT_LOCAL_USER_ID;

use super::ops::{process_sync_request, SyncRequest};
use super::pairing::{
    is_sync_enabled, mark_device_synced, verify_bearer_token, SYNC_SERVER_PORT,
};

pub const SYNC_UPDATED_EVENT: &str = "shayona-sync-updated";
pub const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_SYNC_OPERATIONS: usize = 500;
const MAX_HEADER_BYTES: usize = 16 * 1024;
const SYNC_WORKER_THREADS: usize = 4;
const SYNC_QUEUE_CAPACITY: usize = 16;
const SOCKET_IO_TIMEOUT: Duration = Duration::from_secs(15);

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

fn check_sync_auth(
    conn: &Connection,
    auth_header: Option<&str>,
) -> Result<super::pairing::StoredPairedDevice, HttpReply> {
    if !is_sync_enabled(conn) {
        return Err(json_error(503, "Mobile sync is disabled on desktop."));
    }

    let Some(token) = extract_bearer(auth_header) else {
        return Err(json_error(401, "Missing bearer authorization token."));
    };

    let Some(device) = verify_bearer_token(conn, token) else {
        return Err(json_error(401, "Invalid or revoked device token."));
    };

    Ok(device)
}

fn status_reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        503 => "Service Unavailable",
        _ => "Error",
    }
}

fn write_http_reply(stream: &mut TcpStream, reply: &HttpReply) {
    let reason = status_reason(reply.status);
    let bytes = reply.body.as_bytes();
    let header = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        reply.status,
        reason,
        bytes.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(bytes);
    let _ = stream.flush();
    let _ = stream.shutdown(std::net::Shutdown::Write);
}

/// Core pure request dispatcher usable both by live `tiny_http` threads and unit/TCP tests.
pub fn handle_http_request(
    method: &str,
    path: &str,
    auth_header: Option<&str>,
    body: &str,
    conn: &mut Connection,
) -> HttpReply {
    let device = match check_sync_auth(conn, auth_header) {
        Ok(d) => d,
        Err(err_reply) => return err_reply,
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

struct ParsedHeaders {
    method: String,
    path: String,
    auth_header: Option<String>,
    content_length: Option<usize>,
    is_chunked: bool,
    expects_continue: bool,
}

fn read_http_headers(reader: &mut BufReader<&TcpStream>) -> Result<ParsedHeaders, HttpReply> {
    let mut total_bytes = 0usize;
    let mut lines: Vec<String> = Vec::new();
    loop {
        let mut line = String::new();
        let n = reader
            .read_line(&mut line)
            .map_err(|_| json_error(400, "Failed to read HTTP request headers."))?;
        if n == 0 {
            return Err(json_error(400, "Unexpected EOF while reading HTTP headers."));
        }
        total_bytes += n;
        if total_bytes > MAX_HEADER_BYTES {
            return Err(json_error(400, "HTTP headers exceed size limit."));
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed.is_empty() {
            if lines.is_empty() {
                continue;
            }
            break;
        }
        lines.push(trimmed.to_string());
    }

    let mut req_parts = lines[0].split_whitespace();
    let method = req_parts
        .next()
        .ok_or_else(|| json_error(400, "Missing HTTP method."))?
        .to_ascii_uppercase();
    let path = req_parts
        .next()
        .ok_or_else(|| json_error(400, "Missing HTTP request target."))?
        .to_string();
    let version = req_parts
        .next()
        .ok_or_else(|| json_error(400, "Missing HTTP version."))?;
    if !version.starts_with("HTTP/1.") || req_parts.next().is_some() {
        return Err(json_error(400, "Unsupported HTTP request line."));
    }

    let mut auth_header = None;
    let mut content_length: Option<usize> = None;
    let mut is_chunked = false;
    let mut expects_continue = false;

    for raw in &lines[1..] {
        let Some((name, value)) = raw.split_once(':') else {
            return Err(json_error(400, "Malformed HTTP header."));
        };
        let name = name.trim();
        let val = value.trim();
        if name.eq_ignore_ascii_case("Authorization") {
            auth_header = Some(val.to_string());
        } else if name.eq_ignore_ascii_case("Content-Length") {
            if val.is_empty() || !val.bytes().all(|b| b.is_ascii_digit()) {
                return Err(json_error(400, "Invalid Content-Length header."));
            }
            let parsed = val
                .parse::<usize>()
                .map_err(|_| json_error(400, "Invalid Content-Length header."))?;
            if let Some(prev) = content_length {
                if prev != parsed {
                    return Err(json_error(400, "Conflicting Content-Length headers."));
                }
            } else {
                content_length = Some(parsed);
            }
        } else if name.eq_ignore_ascii_case("Transfer-Encoding") {
            if val
                .split(',')
                .map(str::trim)
                .any(|c| c.eq_ignore_ascii_case("chunked"))
            {
                is_chunked = true;
            }
        } else if name.eq_ignore_ascii_case("Expect") && val.eq_ignore_ascii_case("100-continue") {
            expects_continue = true;
        }
    }

    if is_chunked && content_length.is_some() {
        return Err(json_error(
            400,
            "Conflicting Transfer-Encoding and Content-Length headers.",
        ));
    }

    Ok(ParsedHeaders {
        method,
        path,
        auth_header,
        content_length,
        is_chunked,
        expects_continue,
    })
}

fn read_chunked_body(reader: &mut BufReader<&TcpStream>) -> Result<String, HttpReply> {
    let mut out = Vec::new();
    loop {
        let mut size_line = String::new();
        let n = reader
            .read_line(&mut size_line)
            .map_err(|_| json_error(400, "Failed to read chunk size."))?;
        if n == 0 {
            return Err(json_error(400, "Incomplete chunked body."));
        }
        let hex_part = size_line.split(';').next().unwrap_or("").trim();
        let chunk_len = usize::from_str_radix(hex_part, 16)
            .map_err(|_| json_error(400, "Invalid chunk size."))?;
        if chunk_len == 0 {
            loop {
                let mut trailer = String::new();
                if reader.read_line(&mut trailer).unwrap_or(0) == 0
                    || trailer.trim_end_matches(&['\r', '\n'][..]).is_empty()
                {
                    break;
                }
            }
            break;
        }
        if out.len().saturating_add(chunk_len) > MAX_BODY_BYTES {
            return Err(json_error(413, "Sync request payload too large."));
        }
        let start = out.len();
        out.resize(start + chunk_len, 0);
        reader
            .read_exact(&mut out[start..])
            .map_err(|_| json_error(400, "Incomplete chunked body."))?;
        let mut crlf = [0u8; 2];
        reader
            .read_exact(&mut crlf)
            .map_err(|_| json_error(400, "Malformed chunk terminator."))?;
    }
    String::from_utf8(out).map_err(|_| json_error(400, "Sync request body must be UTF-8."))
}

fn read_request_body(
    reader: &mut BufReader<&TcpStream>,
    headers: &ParsedHeaders,
) -> Result<String, HttpReply> {
    if headers.is_chunked {
        return read_chunked_body(reader);
    }
    let Some(len) = headers.content_length else {
        return Ok(String::new());
    };
    if len > MAX_BODY_BYTES {
        return Err(json_error(413, "Sync request payload too large."));
    }
    let mut buf = Vec::with_capacity(len.min(64 * 1024));
    let read_res = reader.take(len as u64).read_to_end(&mut buf);
    if read_res.is_err() || buf.len() != len {
        return Err(json_error(400, "Incomplete sync request payload."));
    }
    String::from_utf8(buf).map_err(|_| json_error(400, "Sync request body must be UTF-8."))
}

fn serve_tcp_connection(
    mut stream: TcpStream,
    conn_arc: &Arc<Mutex<Connection>>,
    app_handle: Option<&AppHandle>,
) {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(SOCKET_IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(SOCKET_IO_TIMEOUT));

    let stream_ref = &stream;
    let mut reader = BufReader::new(stream_ref);
    let headers = match read_http_headers(&mut reader) {
        Ok(h) => h,
        Err(reply) => {
            drop(reader);
            write_http_reply(&mut stream, &reply);
            return;
        }
    };

    // Gate on sync-enabled and bearer token BEFORE reading any request body,
    // and close immediately on auth/limit rejection without draining unread bytes.
    let pre_auth = match conn_arc.lock() {
        Ok(conn) => check_sync_auth(&conn, headers.auth_header.as_deref()).map(|_| ()),
        Err(_) => Err(json_error(500, "Database lock unavailable.")),
    };
    if let Err(auth_reply) = pre_auth {
        drop(reader);
        write_http_reply(&mut stream, &auth_reply);
        return;
    }

    let clean_path = headers.path.split('?').next().unwrap_or(&headers.path);
    let body = if headers.method == "POST" && clean_path == "/v1/sync" {
        if headers.content_length.is_some_and(|l| l > MAX_BODY_BYTES) {
            drop(reader);
            write_http_reply(&mut stream, &json_error(413, "Sync request payload too large."));
            return;
        }
        if headers.expects_continue {
            let _ = (&stream).write_all(b"HTTP/1.1 100 Continue\r\n\r\n");
            let _ = (&stream).flush();
        }
        match read_request_body(&mut reader, &headers) {
            Ok(b) => b,
            Err(reply) => {
                drop(reader);
                write_http_reply(&mut stream, &reply);
                return;
            }
        }
    } else {
        String::new()
    };
    drop(reader);

    let reply = match conn_arc.lock() {
        Ok(mut conn) => handle_http_request(
            &headers.method,
            &headers.path,
            headers.auth_header.as_deref(),
            &body,
            &mut conn,
        ),
        Err(_) => json_error(500, "Database lock unavailable."),
    };

    if let (Some(app), Some((device_id, device_name, prefix, applied_count))) =
        (app_handle, reply.event_payload.as_ref())
    {
        let _ = app.emit(
            SYNC_UPDATED_EVENT,
            SyncEventPayload {
                device_id: device_id.clone(),
                device_name: device_name.clone(),
                prefix: prefix.clone(),
                applied_count: *applied_count,
            },
        );
    }

    write_http_reply(&mut stream, &reply);
}

/// Dispatches incoming TCP connections across a bounded worker pool so slow or
/// stalled clients cannot block other requests or hold the SQLite mutex over network I/O.
fn spawn_worker_pool(
    conn_arc: Arc<Mutex<Connection>>,
    app_handle: Option<AppHandle>,
) -> std::sync::mpsc::SyncSender<TcpStream> {
    let (tx, rx) = std::sync::mpsc::sync_channel::<TcpStream>(SYNC_QUEUE_CAPACITY);
    let rx_shared = Arc::new(Mutex::new(rx));

    for _ in 0..SYNC_WORKER_THREADS {
        let rx_clone = Arc::clone(&rx_shared);
        let conn_clone = Arc::clone(&conn_arc);
        let app_clone = app_handle.clone();
        std::thread::spawn(move || loop {
            let next_stream = {
                let Ok(rx_guard) = rx_clone.lock() else {
                    break;
                };
                rx_guard.recv()
            };
            let Ok(stream) = next_stream else {
                break;
            };
            serve_tcp_connection(stream, &conn_clone, app_clone.as_ref());
        });
    }

    tx
}

fn enqueue_connection(tx: &std::sync::mpsc::SyncSender<TcpStream>, stream: TcpStream) {
    if let Err(std::sync::mpsc::TrySendError::Full(mut s)) = tx.try_send(stream) {
        let reply = json_error(503, "Sync server is busy. Please retry.");
        write_http_reply(&mut s, &reply);
    }
}

/// Spawns the background LAN HTTP sync server on `0.0.0.0:8787` inside the Tauri process.
pub fn spawn_sync_server(app_handle: AppHandle, conn_arc: Arc<Mutex<Connection>>) {
    let worker_tx = spawn_worker_pool(conn_arc, Some(app_handle));
    std::thread::spawn(move || {
        let bind_addr = format!("0.0.0.0:{SYNC_SERVER_PORT}");
        let listener = match TcpListener::bind(&bind_addr) {
            Ok(srv) => srv,
            Err(e) => {
                eprintln!("[ShayonaSync] Failed to bind sync server on {bind_addr}: {e}");
                return;
            }
        };

        for stream in listener.incoming().flatten() {
            enqueue_connection(&worker_tx, stream);
        }
    });
}

#[cfg(test)]
pub(crate) fn spawn_ephemeral_test_server(
    conn_arc: Arc<Mutex<Connection>>,
) -> (std::net::SocketAddr, std::sync::Arc<std::sync::atomic::AtomicBool>) {
    use std::sync::atomic::{AtomicBool, Ordering};

    let listener = TcpListener::bind("127.0.0.1:0").expect("bind ephemeral port");
    let addr = listener.local_addr().expect("resolve ephemeral socket addr");
    listener
        .set_nonblocking(true)
        .expect("configure nonblocking test listener");
    let worker_tx = spawn_worker_pool(conn_arc, None);
    let stop_flag = Arc::new(AtomicBool::new(false));
    let stop_clone = Arc::clone(&stop_flag);

    std::thread::spawn(move || {
        while !stop_clone.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => enqueue_connection(&worker_tx, stream),
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(10));
                }
                Err(_) => break,
            }
        }
    });

    (addr, stop_flag)
}
