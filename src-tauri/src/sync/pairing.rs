//! Device pairing, 256-bit bearer token management, LAN IP detection, and QR SVG rendering
//! persisted strictly inside the existing `app_preferences` table (no schema changes).

use chrono::Utc;
use qrcode::render::svg;
use qrcode::QrCode;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::net::{IpAddr, UdpSocket};
use uuid::Uuid;

use crate::db::commands::{get_or_create_profile, get_preference, set_preference};
use crate::db::crypto_local::{constant_time_eq, sha256_hex};
use crate::db::DEFAULT_LOCAL_USER_ID;

pub const SYNC_ENABLED_PREF_KEY: &str = "mobile_sync_enabled";
pub const SYNC_DEVICES_PREF_KEY: &str = "mobile_sync_devices";
pub const SYNC_SERVER_PORT: u16 = 8787;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredPairedDevice {
    pub id: String,
    pub device_name: String,
    pub prefix: String,
    pub token_hash: String,
    pub created_at: String,
    pub revoked_at: Option<String>,
    pub last_sync_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDeviceSummary {
    pub id: String,
    pub device_name: String,
    pub prefix: String,
    pub created_at: String,
    pub revoked_at: Option<String>,
    pub last_sync_at: Option<String>,
    pub active: bool,
}

impl From<&StoredPairedDevice> for PairedDeviceSummary {
    fn from(d: &StoredPairedDevice) -> Self {
        Self {
            id: d.id.clone(),
            device_name: d.device_name.clone(),
            prefix: d.prefix.clone(),
            created_at: d.created_at.clone(),
            revoked_at: d.revoked_at.clone(),
            last_sync_at: d.last_sync_at.clone(),
            active: d.revoked_at.is_none(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileSyncStatus {
    pub enabled: bool,
    pub port: u16,
    pub local_ip: String,
    pub devices: Vec<PairedDeviceSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingQrPayload {
    pub ip: String,
    pub port: u16,
    pub token: String,
    pub prefix: String,
    pub shop_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairNewDeviceResponse {
    pub device: PairedDeviceSummary,
    pub token: String,
    pub qr_payload_json: String,
    pub qr_svg: String,
    pub local_ip: String,
    pub port: u16,
}

pub fn is_sync_enabled(conn: &Connection) -> bool {
    get_preference(conn, SYNC_ENABLED_PREF_KEY)
        .ok()
        .flatten()
        .map(|v| v.eq_ignore_ascii_case("true"))
        .unwrap_or(false)
}

pub fn set_sync_enabled(conn: &Connection, enabled: bool) -> Result<(), String> {
    set_preference(
        conn,
        SYNC_ENABLED_PREF_KEY,
        if enabled { "true" } else { "false" },
    )
}

pub fn load_paired_devices(conn: &Connection) -> Vec<StoredPairedDevice> {
    get_preference(conn, SYNC_DEVICES_PREF_KEY)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<StoredPairedDevice>>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_paired_devices(
    conn: &Connection,
    devices: &[StoredPairedDevice],
) -> Result<(), String> {
    let json = serde_json::to_string(devices)
        .map_err(|e| format!("Failed to serialize paired devices: {e}"))?;
    set_preference(conn, SYNC_DEVICES_PREF_KEY, &json)
}

pub fn detect_local_ipv4() -> String {
    for probe in ["192.168.1.1:80", "10.0.0.1:80", "172.16.0.1:80", "8.8.8.8:80"] {
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
            if sock.connect(probe).is_ok() {
                if let Ok(addr) = sock.local_addr() {
                    if let IpAddr::V4(v4) = addr.ip() {
                        if !v4.is_loopback() && !v4.is_unspecified() {
                            return v4.to_string();
                        }
                    }
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

pub fn next_mobile_prefix(devices: &[StoredPairedDevice]) -> String {
    let mut index: usize = 1;
    loop {
        let candidate = format!("M{index}");
        let taken = devices
            .iter()
            .any(|d| d.prefix.eq_ignore_ascii_case(&candidate));
        if !taken {
            return candidate;
        }
        index += 1;
    }
}

/// Generates a 256-bit cryptographically random hex token (64 hex chars).
pub fn generate_256bit_token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

pub fn pair_new_device(
    conn: &Connection,
    device_name: &str,
) -> Result<PairNewDeviceResponse, String> {
    let clean_name = device_name.trim();
    let final_name = if clean_name.is_empty() {
        "Counter Phone".to_string()
    } else {
        clean_name.chars().take(60).collect()
    };

    let mut devices = load_paired_devices(conn);
    let prefix = next_mobile_prefix(&devices);
    debug_assert!(!prefix.to_uppercase().contains("INV-"));

    let raw_token = generate_256bit_token();
    let token_hash = sha256_hex(raw_token.as_bytes());
    let now = Utc::now().to_rfc3339();

    let stored = StoredPairedDevice {
        id: Uuid::new_v4().to_string(),
        device_name: final_name,
        prefix: prefix.clone(),
        token_hash,
        created_at: now,
        revoked_at: None,
        last_sync_at: None,
    };

    let summary = PairedDeviceSummary::from(&stored);
    devices.push(stored);
    save_paired_devices(conn, &devices)?;

    let local_ip = detect_local_ipv4();
    let shop_name = get_or_create_profile(conn, DEFAULT_LOCAL_USER_ID)
        .map(|p| p.shop_name)
        .unwrap_or_else(|_| "Shayona Enterprise".to_string());

    let qr_payload = PairingQrPayload {
        ip: local_ip.clone(),
        port: SYNC_SERVER_PORT,
        token: raw_token.clone(),
        prefix,
        shop_name,
    };
    let qr_payload_json = serde_json::to_string(&qr_payload)
        .map_err(|e| format!("Failed to encode pairing payload: {e}"))?;

    let code = QrCode::new(qr_payload_json.as_bytes())
        .map_err(|e| format!("Failed to render pairing QR code: {e}"))?;
    let qr_svg = code
        .render::<svg::Color>()
        .min_dimensions(220, 220)
        .dark_color(svg::Color("#111111"))
        .light_color(svg::Color("#ffffff"))
        .build();

    Ok(PairNewDeviceResponse {
        device: summary,
        token: raw_token,
        qr_payload_json,
        qr_svg,
        local_ip,
        port: SYNC_SERVER_PORT,
    })
}

pub fn revoke_device(conn: &Connection, device_id: &str) -> Result<(), String> {
    let target = device_id.trim();
    if target.is_empty() {
        return Err("Device ID is required.".to_string());
    }
    let mut devices = load_paired_devices(conn);
    let mut found = false;
    let now = Utc::now().to_rfc3339();
    for d in &mut devices {
        if d.id == target {
            found = true;
            if d.revoked_at.is_none() {
                d.revoked_at = Some(now.clone());
            }
        }
    }
    if !found {
        return Err("Paired device not found.".to_string());
    }
    save_paired_devices(conn, &devices)
}

pub fn get_sync_status(conn: &Connection) -> MobileSyncStatus {
    let devices = load_paired_devices(conn)
        .iter()
        .map(PairedDeviceSummary::from)
        .collect();
    MobileSyncStatus {
        enabled: is_sync_enabled(conn),
        port: SYNC_SERVER_PORT,
        local_ip: detect_local_ipv4(),
        devices,
    }
}

pub fn verify_bearer_token(conn: &Connection, bearer_token: &str) -> Option<StoredPairedDevice> {
    let trimmed = bearer_token.trim();
    if trimmed.is_empty() {
        return None;
    }
    let candidate_hash = sha256_hex(trimmed.as_bytes());
    let devices = load_paired_devices(conn);
    devices
        .into_iter()
        .find(|d| {
            d.revoked_at.is_none()
                && constant_time_eq(d.token_hash.as_bytes(), candidate_hash.as_bytes())
        })
}

pub fn mark_device_synced(conn: &Connection, device_id: &str) {
    let mut devices = load_paired_devices(conn);
    let now = Utc::now().to_rfc3339();
    let mut changed = false;
    for d in &mut devices {
        if d.id == device_id {
            d.last_sync_at = Some(now.clone());
            changed = true;
        }
    }
    if changed {
        let _ = save_paired_devices(conn, &devices);
    }
}
