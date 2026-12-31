//! Local-WiFi HTTP/1.1 sync server over `std::net::TcpListener` listening on 0.0.0.0:8787.

use rusqlite::Connection;
use serde::Serialize;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, Ipv4Addr, TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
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
pub const MAX_CONCURRENT_CONNECTIONS: usize = 64;
pub const MAX_CONNECTIONS_PER_IP: usize = 4;
pub const HEADER_READ_DEADLINE: Duration = Duration::from_secs(5);
pub const BODY_READ_DEADLINE: Duration = Duration::from_secs(15);
const MAX_HEADER_BYTES: usize = 16 * 1024;
const WRITE_TIMEOUT: Duration = Duration::from_secs(15);
const REJECT_WRITE_TIMEOUT: Duration = Duration::from_millis(200);

#[derive(Debug, Default)]
struct ConnectionCounts {
    total: usize,
    by_ip: HashMap<IpAddr, usize>,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct ConnectionTracker {
    inner: Arc<Mutex<ConnectionCounts>>,
}

pub(crate) struct ActiveConnectionGuard {
    tracker: ConnectionTracker,
    ip: IpAddr,
}

impl Drop for ActiveConnectionGuard {
    fn drop(&mut self) {
        if let Ok(mut counts) = self.tracker.inner.lock() {
            counts.total = counts.total.saturating_sub(1);
            if let Some(entry) = counts.by_ip.get_mut(&self.ip) {
                if *entry <= 1 {
                    counts.by_ip.remove(&self.ip);
                } else {
                    *entry -= 1;
                }
            }
        }
    }
}

impl ConnectionTracker {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) fn try_acquire(&self, ip: IpAddr) -> Option<ActiveConnectionGuard> {
        let mut counts = self.inner.lock().ok()?;
        let per_ip = counts.by_ip.get(&ip).copied().unwrap_or(0);
        if counts.total >= MAX_CONCURRENT_CONNECTIONS || per_ip >= MAX_CONNECTIONS_PER_IP {
            return None;
        }
        counts.total += 1;
        counts.by_ip.insert(ip, per_ip + 1);
        Some(ActiveConnectionGuard {
            tracker: self.clone(),
            ip,
        })
    }

    #[cfg(test)]
    pub(crate) fn active_total(&self) -> usize {
        self.inner.lock().map(|c| c.total).unwrap_or(0)
    }
}

#[derive(Debug, Clone, Copy)]
struct ServerDeadlines {
    header: Duration,
    body: Duration,
}

impl Default for ServerDeadlines {
    fn default() -> Self {
        Self {
            header: HEADER_READ_DEADLINE,
            body: BODY_READ_DEADLINE,
        }
    }
}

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
        408 => "Request Timeout",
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

fn set_remaining_read_timeout(
    stream: &TcpStream,
    deadline: Instant,
    msg: &str,
) -> Result<(), HttpReply> {
    let Some(remaining) = deadline.checked_duration_since(Instant::now()) else {
        return Err(json_error(408, msg));
    };
    if remaining.is_zero() {
        return Err(json_error(408, msg));
    }
    let _ = stream.set_read_timeout(Some(remaining));
    Ok(())
}

fn read_line_with_deadline(
    stream: &TcpStream,
    reader: &mut BufReader<&TcpStream>,
    deadline: Instant,
    max_len: usize,
    timeout_msg: &str,
) -> Result<Option<String>, HttpReply> {
    let mut raw = Vec::new();
    loop {
        set_remaining_read_timeout(stream, deadline, timeout_msg)?;
        let buf = match reader.fill_buf() {
            Ok(b) => b,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock
                ) =>
            {
                return Err(json_error(408, timeout_msg));
            }
            Err(_) => return Err(json_error(400, "Failed to read HTTP request.")),
        };
        if buf.is_empty() {
            if raw.is_empty() {
                return Ok(None);
            }
            return Err(json_error(400, "Unexpected EOF while reading HTTP request."));
        }
        if let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let take = pos + 1;
            if raw.len() + take > max_len {
                return Err(json_error(400, "HTTP headers exceed size limit."));
            }
            raw.extend_from_slice(&buf[..take]);
            reader.consume(take);
            break;
        }
        let take = buf.len();
        if raw.len() + take > max_len {
            return Err(json_error(400, "HTTP headers exceed size limit."));
        }
        raw.extend_from_slice(buf);
        reader.consume(take);
    }
    String::from_utf8(raw)
        .map(Some)
        .map_err(|_| json_error(400, "HTTP request must be valid UTF-8."))
}

fn read_exact_with_deadline(
    stream: &TcpStream,
    reader: &mut BufReader<&TcpStream>,
    mut out: &mut [u8],
    deadline: Instant,
    timeout_msg: &str,
) -> Result<(), HttpReply> {
    while !out.is_empty() {
        set_remaining_read_timeout(stream, deadline, timeout_msg)?;
        match reader.read(out) {
            Ok(0) => return Err(json_error(400, "Incomplete sync request payload.")),
            Ok(n) => {
                out = &mut out[n..];
            }
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock
                ) =>
            {
                return Err(json_error(408, timeout_msg));
            }
            Err(_) => return Err(json_error(400, "Failed to read sync request payload.")),
        }
    }
    Ok(())
}

fn read_http_headers(
    stream: &TcpStream,
    reader: &mut BufReader<&TcpStream>,
    deadline: Instant,
) -> Result<ParsedHeaders, HttpReply> {
    let mut total_bytes = 0usize;
    let mut lines: Vec<String> = Vec::new();
    loop {
        let Some(line) = read_line_with_deadline(
            stream,
            reader,
            deadline,
            MAX_HEADER_BYTES.saturating_sub(total_bytes),
            "Timed out reading HTTP request headers.",
        )?
        else {
            return Err(json_error(400, "Unexpected EOF while reading HTTP headers."));
        };
        total_bytes += line.len();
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

fn read_chunked_body(
    stream: &TcpStream,
    reader: &mut BufReader<&TcpStream>,
    deadline: Instant,
) -> Result<String, HttpReply> {
    const BODY_TIMEOUT_MSG: &str = "Timed out reading sync request body.";
    let mut out = Vec::new();
    loop {
        let Some(size_line) =
            read_line_with_deadline(stream, reader, deadline, 1024, BODY_TIMEOUT_MSG)?
        else {
            return Err(json_error(400, "Incomplete chunked body."));
        };
        let hex_part = size_line.split(';').next().unwrap_or("").trim();
        let chunk_len = usize::from_str_radix(hex_part, 16)
            .map_err(|_| json_error(400, "Invalid chunk size."))?;
        if chunk_len == 0 {
            loop {
                let trailer =
                    read_line_with_deadline(stream, reader, deadline, 4096, BODY_TIMEOUT_MSG)?;
                let Some(line) = trailer else {
                    break;
                };
                if line.trim_end_matches(&['\r', '\n'][..]).is_empty() {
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
        read_exact_with_deadline(stream, reader, &mut out[start..], deadline, BODY_TIMEOUT_MSG)?;
        let mut crlf = [0u8; 2];
        read_exact_with_deadline(stream, reader, &mut crlf, deadline, BODY_TIMEOUT_MSG)?;
    }
    String::from_utf8(out).map_err(|_| json_error(400, "Sync request body must be UTF-8."))
}

fn read_request_body(
    stream: &TcpStream,
    reader: &mut BufReader<&TcpStream>,
    headers: &ParsedHeaders,
    deadline: Instant,
) -> Result<String, HttpReply> {
    if headers.is_chunked {
        return read_chunked_body(stream, reader, deadline);
    }
    let Some(len) = headers.content_length else {
        return Ok(String::new());
    };
    if len > MAX_BODY_BYTES {
        return Err(json_error(413, "Sync request payload too large."));
    }
    let mut buf = vec![0u8; len];
    read_exact_with_deadline(
        stream,
        reader,
        &mut buf,
        deadline,
        "Timed out reading sync request body.",
    )?;
    String::from_utf8(buf).map_err(|_| json_error(400, "Sync request body must be UTF-8."))
}

fn serve_tcp_connection(
    mut stream: TcpStream,
    conn_arc: &Arc<Mutex<Connection>>,
    app_handle: Option<&AppHandle>,
    deadlines: ServerDeadlines,
) {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_write_timeout(Some(WRITE_TIMEOUT));

    let header_deadline = Instant::now() + deadlines.header;
    let stream_ref = &stream;
    let mut reader = BufReader::new(stream_ref);
    let headers = match read_http_headers(&stream, &mut reader, header_deadline) {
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
        let body_deadline = Instant::now() + deadlines.body;
        match read_request_body(&stream, &mut reader, &headers, body_deadline) {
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

/// Spawns one thread per accepted TCP connection while enforcing global (64)
/// and per-IP (4) concurrency caps so slow/silent clients cannot starve valid peers.
fn dispatch_connection(
    tracker: &ConnectionTracker,
    mut stream: TcpStream,
    conn_arc: &Arc<Mutex<Connection>>,
    app_handle: Option<&AppHandle>,
    deadlines: ServerDeadlines,
) {
    let ip = stream
        .peer_addr()
        .map(|addr| addr.ip())
        .unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED));

    let Some(guard) = tracker.try_acquire(ip) else {
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_write_timeout(Some(REJECT_WRITE_TIMEOUT));
        write_http_reply(
            &mut stream,
            &json_error(503, "Too many concurrent sync connections."),
        );
        return;
    };

    let conn_clone = Arc::clone(conn_arc);
    let app_clone = app_handle.cloned();
    if std::thread::Builder::new()
        .name("shayona-sync-conn".to_string())
        .spawn(move || {
            let _active_guard = guard;
            serve_tcp_connection(stream, &conn_clone, app_clone.as_ref(), deadlines);
        })
        .is_err()
    {
        // Guard drops automatically here if thread spawn fails.
    }
}

/// Spawns the background LAN HTTP sync server on `0.0.0.0:8787` inside the Tauri process.
pub fn spawn_sync_server(app_handle: AppHandle, conn_arc: Arc<Mutex<Connection>>) {
    let tracker = ConnectionTracker::new();
    let deadlines = ServerDeadlines::default();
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
            dispatch_connection(&tracker, stream, &conn_arc, Some(&app_handle), deadlines);
        }
    });
}

#[cfg(test)]
pub(crate) fn spawn_ephemeral_test_server(
    conn_arc: Arc<Mutex<Connection>>,
) -> (std::net::SocketAddr, std::sync::Arc<std::sync::atomic::AtomicBool>) {
    let (addr_v4, _addr_v6, stop_flag) =
        spawn_test_server_impl(conn_arc, ServerDeadlines::default(), false);
    (addr_v4, stop_flag)
}

#[cfg(test)]
pub(crate) fn spawn_dual_test_server(
    conn_arc: Arc<Mutex<Connection>>,
) -> (
    std::net::SocketAddr,
    std::net::SocketAddr,
    std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    spawn_test_server_impl(conn_arc, ServerDeadlines::default(), true)
}

#[cfg(test)]
pub(crate) fn spawn_deadline_test_server(
    conn_arc: Arc<Mutex<Connection>>,
    header_deadline: Duration,
    body_deadline: Duration,
) -> (std::net::SocketAddr, std::sync::Arc<std::sync::atomic::AtomicBool>) {
    let deadlines = ServerDeadlines {
        header: header_deadline,
        body: body_deadline,
    };
    let (addr_v4, _addr_v6, stop_flag) = spawn_test_server_impl(conn_arc, deadlines, false);
    (addr_v4, stop_flag)
}

#[cfg(test)]
fn spawn_test_server_impl(
    conn_arc: Arc<Mutex<Connection>>,
    deadlines: ServerDeadlines,
    bind_v6: bool,
) -> (
    std::net::SocketAddr,
    std::net::SocketAddr,
    std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    use std::sync::atomic::{AtomicBool, Ordering};

    let listener_v4 = TcpListener::bind("127.0.0.1:0").expect("bind ephemeral v4 port");
    let addr_v4 = listener_v4.local_addr().expect("resolve v4 addr");
    listener_v4
        .set_nonblocking(true)
        .expect("configure nonblocking v4 listener");

    let tracker = ConnectionTracker::new();
    let stop_flag = Arc::new(AtomicBool::new(false));

    let spawn_accept_loop = |listener: TcpListener,
                             tracker_clone: ConnectionTracker,
                             conn_clone: Arc<Mutex<Connection>>,
                             stop_clone: Arc<AtomicBool>| {
        std::thread::spawn(move || {
            while !stop_clone.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        dispatch_connection(&tracker_clone, stream, &conn_clone, None, deadlines);
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        std::thread::sleep(Duration::from_millis(10));
                    }
                    Err(_) => break,
                }
            }
        });
    };

    spawn_accept_loop(
        listener_v4,
        tracker.clone(),
        Arc::clone(&conn_arc),
        Arc::clone(&stop_flag),
    );

    let addr_v6 = if bind_v6 {
        let listener_v6 = TcpListener::bind("[::1]:0").expect("bind ephemeral v6 port");
        let resolved = listener_v6.local_addr().expect("resolve v6 addr");
        listener_v6
            .set_nonblocking(true)
            .expect("configure nonblocking v6 listener");
        spawn_accept_loop(listener_v6, tracker, conn_arc, Arc::clone(&stop_flag));
        resolved
    } else {
        addr_v4
    };

    (addr_v4, addr_v6, stop_flag)
}
