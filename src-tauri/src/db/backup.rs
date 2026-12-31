use chrono::{DateTime, Duration, Utc};
use rusqlite::{backup::Backup, params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use tauri::State;
use uuid::Uuid;

use super::{
    crypto_local::sha256_hex,
    migrations::{has_pending_migrations, CURRENT_SCHEMA_VERSION},
    DbState,
};

pub const BACKUP_FORMAT_VERSION: &str = "shayona-desktop-backup-v1";
const MAX_BACKUP_FILE_BYTES: u64 = 50 * 1024 * 1024; // 50 MB guard

// ==============================================================================
// Documented Backup Data Format v1
// ==============================================================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupRecordCounts {
    pub profiles: usize,
    pub customers: usize,
    pub buyers: usize,
    pub products: usize,
    pub invoices: usize,
    pub invoice_items: usize,
    pub payments: usize,
    pub expenses: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileBackupRow {
    pub id: String,
    pub name: Option<String>,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub shop_name: String,
    pub address: Option<String>,
    pub language: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyBackupRow {
    pub id: String,
    pub user_id: String,
    pub name: String,
    pub phone: Option<String>,
    pub address: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_locally: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductBackupRow {
    pub id: String,
    pub user_id: String,
    pub name: String,
    pub unit: String,
    pub selling_rate: i64,
    pub description: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_locally: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceBackupRow {
    pub id: String,
    pub user_id: String,
    pub invoice_number: String,
    pub party_type: String,
    pub party_id: String,
    pub invoice_date: String,
    pub total_amount: i64,
    pub paid_amount: i64,
    pub remaining_amount: i64,
    pub notes: Option<String>,
    pub pdf_path: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_locally: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceItemBackupRow {
    pub id: String,
    pub invoice_id: String,
    pub user_id: String,
    pub item_name: String,
    pub quantity: f64,
    pub rate: i64,
    pub amount: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentBackupRow {
    pub id: String,
    pub user_id: String,
    pub invoice_id: String,
    pub amount: i64,
    pub payment_date: String,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_locally: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseBackupRow {
    pub id: String,
    pub user_id: String,
    pub expense_date: String,
    pub amount: i64,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_locally: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreferenceBackupRow {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPayload {
    pub profiles: Vec<ProfileBackupRow>,
    pub customers: Vec<PartyBackupRow>,
    pub buyers: Vec<PartyBackupRow>,
    pub products: Vec<ProductBackupRow>,
    pub invoices: Vec<InvoiceBackupRow>,
    pub invoice_items: Vec<InvoiceItemBackupRow>,
    pub payments: Vec<PaymentBackupRow>,
    pub expenses: Vec<ExpenseBackupRow>,
    pub preferences: Vec<PreferenceBackupRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEnvelope {
    pub format_version: String,
    pub schema_version: i64,
    pub created_at: String,
    pub app_version: String,
    pub database_engine: String,
    pub record_counts: BackupRecordCounts,
    pub checksum_sha256: String,
    pub payload: BackupPayload,
}

// ==============================================================================
// Desktop Status & UI DTOs
// ==============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupDestinationInfo {
    pub label: String,
    pub path: String,
    pub destination_type: String,
    pub is_removable: bool,
    pub writable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupHistoryRecord {
    pub id: String,
    pub backup_path: String,
    pub destination_type: String,
    pub trigger_type: String,
    pub format_version: String,
    pub file_size_bytes: u64,
    pub sha256_hex: String,
    pub schema_version: i64,
    pub verified: bool,
    pub status: String,
    pub error_message: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInspection {
    pub valid: bool,
    pub file_path: String,
    pub format_version: String,
    pub schema_version: i64,
    pub created_at: String,
    pub file_size_bytes: u64,
    pub checksum_sha256: String,
    pub checksum_match: bool,
    pub record_counts: BackupRecordCounts,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupStatusSummary {
    pub db_path: String,
    pub default_backup_dir: String,
    pub last_successful_backup: Option<BackupHistoryRecord>,
    pub total_verified_backups: i64,
    pub backup_reminder_due: bool,
    pub integrity_ok: bool,
    pub db_size_bytes: u64,
    pub schema_version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreResult {
    pub pre_restore_backup_path: String,
    pub restored_counts: BackupRecordCounts,
    pub integrity_ok: bool,
    pub restored_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredBackupFile {
    pub file_path: String,
    pub file_name: String,
    pub destination_type: String,
    pub file_size_bytes: u64,
    pub created_at: String,
    pub valid: bool,
    pub error: Option<String>,
}

// ==============================================================================
// Local Paths & Safe Path Guards
// ==============================================================================

pub fn resolve_primary_db_path() -> Result<PathBuf, String> {
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let base = PathBuf::from(local_app_data);
        if !base.as_os_str().is_empty() {
            return Ok(base.join("ShayonaEnterprise").join("shayona.db"));
        }
    }
    if let Some(home) = std::env::var_os("USERPROFILE") {
        return Ok(PathBuf::from(home)
            .join("AppData")
            .join("Local")
            .join("ShayonaEnterprise")
            .join("shayona.db"));
    }
    Err("Could not determine %LOCALAPPDATA% path for local database.".to_string())
}

pub fn resolve_default_backup_dir() -> PathBuf {
    if let Some(home) = std::env::var_os("USERPROFILE") {
        let docs = PathBuf::from(&home).join("Documents");
        return docs.join("Shayona Backups");
    }
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        return PathBuf::from(local_app_data)
            .join("ShayonaEnterprise")
            .join("Backups");
    }
    PathBuf::from("Shayona Backups")
}

pub fn copy_legacy_db_if_present(
    primary_db_path: &Path,
    legacy_db_path: Option<&Path>,
) -> Result<bool, String> {
    if primary_db_path.exists() {
        return Ok(false);
    }
    let Some(legacy) = legacy_db_path else {
        return Ok(false);
    };
    if !legacy.exists() || legacy == primary_db_path {
        return Ok(false);
    }

    if let Some(parent) = primary_db_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create ShayonaEnterprise data directory: {e}"))?;
    }

    // Open legacy DB and run online SQLite backup API into primary_db_path so WAL frames are included cleanly
    let src_conn = Connection::open(legacy)
        .map_err(|e| format!("Failed to open existing local database for migration: {e}"))?;
    let mut dst_conn = Connection::open(primary_db_path)
        .map_err(|e| format!("Failed to initialize new ShayonaEnterprise database: {e}"))?;

    {
        let backup = Backup::new(&src_conn, &mut dst_conn)
            .map_err(|e| format!("Failed to prepare legacy database copy: {e}"))?;
        backup
            .run_to_completion(64, std::time::Duration::from_millis(10), None)
            .map_err(|e| format!("Failed to migrate existing database records: {e}"))?;
    }

    Ok(true)
}

fn contains_parent_traversal(path: &Path) -> bool {
    path.components().any(|c| matches!(c, Component::ParentDir))
}

fn is_forbidden_system_path(path: &Path) -> bool {
    let lower = path.to_string_lossy().to_lowercase();
    lower.contains("\\windows\\")
        || lower.ends_with("\\windows")
        || lower.contains("\\program files")
        || lower.contains("\\system32")
}

pub fn validate_backup_directory(dir: &Path) -> Result<PathBuf, String> {
    if dir.as_os_str().is_empty() {
        return Err("Backup destination folder cannot be empty.".to_string());
    }
    if contains_parent_traversal(dir) {
        return Err("Backup destination path cannot contain '..' segments.".to_string());
    }
    if is_forbidden_system_path(dir) {
        return Err("Writing backups into Windows system folders is not allowed.".to_string());
    }
    // Check drive root availability before attempting creation (e.g., unplugged USB drive)
    if let Some(Component::Prefix(prefix)) = dir.components().next() {
        let mut root = PathBuf::from(prefix.as_os_str());
        root.push(std::path::MAIN_SEPARATOR_STR);
        if !root.exists() {
            return Err(format!(
                "Drive \"{}\" is disconnected or unavailable. Your shop database remains safe on local storage.",
                prefix.as_os_str().to_string_lossy()
            ));
        }
    }
    fs::create_dir_all(dir).map_err(|e| {
        format!(
            "Cannot write to backup folder \"{}\": {e}",
            dir.to_string_lossy()
        )
    })?;
    Ok(dir.to_path_buf())
}

pub fn validate_restore_file_path(path: &Path) -> Result<PathBuf, String> {
    if path.as_os_str().is_empty() {
        return Err("Backup file path is required.".to_string());
    }
    if contains_parent_traversal(path) {
        return Err("Backup file path cannot contain '..' segments.".to_string());
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if ext != "shayonabackup" && ext != "json" {
        return Err("Unsupported backup file type. Please choose a .shayonabackup file.".to_string());
    }
    if !path.is_file() {
        return Err(format!(
            "Backup file not found: {}",
            path.to_string_lossy()
        ));
    }
    let meta = fs::metadata(path).map_err(|e| format!("Cannot read backup metadata: {e}"))?;
    if meta.len() > MAX_BACKUP_FILE_BYTES {
        return Err("Backup file exceeds maximum supported size (50 MB).".to_string());
    }
    Ok(path.to_path_buf())
}

#[cfg(windows)]
fn query_windows_drive_type(root_with_backslash: &str) -> u32 {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetDriveTypeW(lp_root_path_name: *const u16) -> u32;
    }
    let wide: Vec<u16> = root_with_backslash
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    // SAFETY: wide is NUL-terminated UTF-16 string valid for the call duration.
    unsafe { GetDriveTypeW(wide.as_ptr()) }
}

pub fn list_backup_destinations(default_dir: &Path) -> Vec<BackupDestinationInfo> {
    let mut list = vec![BackupDestinationInfo {
        label: "Documents (Shayona Backups)".to_string(),
        path: default_dir.to_string_lossy().to_string(),
        destination_type: "DEFAULT_DOCUMENTS".to_string(),
        is_removable: false,
        writable: validate_backup_directory(default_dir).is_ok(),
    }];

    #[cfg(windows)]
    {
        for letter in b'D'..=b'Z' {
            let root = format!("{}:\\", letter as char);
            let root_path = Path::new(&root);
            if !root_path.exists() {
                continue;
            }
            let dtype = query_windows_drive_type(&root);
            // 2 = DRIVE_REMOVABLE (USB), 3 = DRIVE_FIXED (secondary / external HDD)
            if dtype != 2 && dtype != 3 {
                continue;
            }
            let candidate = root_path.join("Shayona Backups");
            let is_removable = dtype == 2;
            let dest_type = if is_removable {
                "EXTERNAL_DRIVE"
            } else {
                "CUSTOM_FOLDER"
            };
            let label = if is_removable {
                format!("USB / Removable Drive ({}:)", letter as char)
            } else {
                format!("Local / External Drive ({}:)", letter as char)
            };
            let writable = fs::metadata(root_path).map(|m| !m.permissions().readonly()).unwrap_or(false);
            list.push(BackupDestinationInfo {
                label,
                path: candidate.to_string_lossy().to_string(),
                destination_type: dest_type.to_string(),
                is_removable,
                writable,
            });
        }
    }

    list
}

// ==============================================================================
// Pre-Migration SQLite Hot Snapshot
// ==============================================================================

pub fn create_pre_migration_snapshot_if_needed(
    db_path: &Path,
    backup_dir: &Path,
) -> Result<Option<(PathBuf, i64, u64, String)>, String> {
    if !db_path.exists() {
        return Ok(None);
    }

    let conn = Connection::open(db_path)
        .map_err(|e| format!("Failed to open DB for migration check: {e}"))?;
    let (pending, current_ver) = has_pending_migrations(&conn)?;
    if !pending || current_ver == 0 {
        return Ok(None);
    }

    let valid_dir = validate_backup_directory(backup_dir)?;
    let ts = Utc::now().format("%Y%m%d-%H%M%S");
    let snapshot_path = valid_dir.join(format!(
        "auto-pre-migration-v{current_ver}-to-v{CURRENT_SCHEMA_VERSION}-{ts}.db"
    ));

    {
        let mut dst_conn = Connection::open(&snapshot_path)
            .map_err(|e| format!("Failed to create pre-migration snapshot file: {e}"))?;
        {
            let backup = Backup::new(&conn, &mut dst_conn)
                .map_err(|e| format!("Failed to initialize pre-migration backup: {e}"))?;
            backup
                .run_to_completion(64, std::time::Duration::from_millis(10), None)
                .map_err(|e| format!("Pre-migration backup failed: {e}"))?;
        }

        let check: String = dst_conn
            .query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))
            .map_err(|e| format!("Pre-migration snapshot integrity check failed: {e}"))?;
        if !check.eq_ignore_ascii_case("ok") {
            return Err(format!("Pre-migration backup failed integrity check: {check}"));
        }
    }

    let bytes = fs::read(&snapshot_path)
        .map_err(|e| format!("Failed to read pre-migration snapshot for checksum: {e}"))?;
    let size = bytes.len() as u64;
    let hash = sha256_hex(&bytes);
    Ok(Some((snapshot_path, current_ver, size, hash)))
}

// ==============================================================================
// Export / Verify / Restore Engine (.shayonabackup v1)
// ==============================================================================

fn collect_backup_payload(conn: &Connection) -> Result<BackupPayload, String> {
    let profiles = {
        let mut s = conn
            .prepare(
                "SELECT id, name, email, phone, shop_name, address, language, created_at, updated_at
                 FROM profiles ORDER BY id ASC",
            )
            .map_err(|e| format!("Failed to read profiles for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(ProfileBackupRow {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    email: r.get(2)?,
                    phone: r.get(3)?,
                    shop_name: r.get(4)?,
                    address: r.get(5)?,
                    language: r.get(6)?,
                    created_at: r.get(7)?,
                    updated_at: r.get(8)?,
                })
            })
            .map_err(|e| format!("Profile backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Profile backup collect failed: {e}"))?
    };

    let read_parties = |table: &str| -> Result<Vec<PartyBackupRow>, String> {
        let sql = format!(
            "SELECT id, user_id, name, phone, address, created_at, updated_at, deleted_locally
             FROM {table} ORDER BY id ASC"
        );
        let mut s = conn
            .prepare(&sql)
            .map_err(|e| format!("Failed to read {table} for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(PartyBackupRow {
                    id: r.get(0)?,
                    user_id: r.get(1)?,
                    name: r.get(2)?,
                    phone: r.get(3)?,
                    address: r.get(4)?,
                    created_at: r.get(5)?,
                    updated_at: r.get(6)?,
                    deleted_locally: r.get(7)?,
                })
            })
            .map_err(|e| format!("{table} backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("{table} backup collect failed: {e}"))
    };

    let customers = read_parties("customers")?;
    let buyers = read_parties("buyers")?;

    let products = {
        let mut s = conn
            .prepare(
                "SELECT id, user_id, name, unit, selling_rate, description, created_at, updated_at, deleted_locally
                 FROM products ORDER BY id ASC",
            )
            .map_err(|e| format!("Failed to read products for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(ProductBackupRow {
                    id: r.get(0)?,
                    user_id: r.get(1)?,
                    name: r.get(2)?,
                    unit: r.get(3)?,
                    selling_rate: r.get(4)?,
                    description: r.get(5)?,
                    created_at: r.get(6)?,
                    updated_at: r.get(7)?,
                    deleted_locally: r.get(8)?,
                })
            })
            .map_err(|e| format!("Product backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Product backup collect failed: {e}"))?
    };

    let invoices = {
        let mut s = conn
            .prepare(
                "SELECT id, user_id, invoice_number, party_type, party_id, invoice_date,
                        total_amount, paid_amount, remaining_amount, notes, pdf_path,
                        created_at, updated_at, deleted_locally
                 FROM invoices ORDER BY id ASC",
            )
            .map_err(|e| format!("Failed to read invoices for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(InvoiceBackupRow {
                    id: r.get(0)?,
                    user_id: r.get(1)?,
                    invoice_number: r.get(2)?,
                    party_type: r.get(3)?,
                    party_id: r.get(4)?,
                    invoice_date: r.get(5)?,
                    total_amount: r.get(6)?,
                    paid_amount: r.get(7)?,
                    remaining_amount: r.get(8)?,
                    notes: r.get(9)?,
                    pdf_path: r.get(10)?,
                    created_at: r.get(11)?,
                    updated_at: r.get(12)?,
                    deleted_locally: r.get(13)?,
                })
            })
            .map_err(|e| format!("Invoice backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Invoice backup collect failed: {e}"))?
    };

    let invoice_items = {
        let mut s = conn
            .prepare(
                "SELECT id, invoice_id, user_id, item_name, quantity, rate, amount, created_at
                 FROM invoice_items ORDER BY rowid ASC",
            )
            .map_err(|e| format!("Failed to read invoice_items for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(InvoiceItemBackupRow {
                    id: r.get(0)?,
                    invoice_id: r.get(1)?,
                    user_id: r.get(2)?,
                    item_name: r.get(3)?,
                    quantity: r.get(4)?,
                    rate: r.get(5)?,
                    amount: r.get(6)?,
                    created_at: r.get(7)?,
                })
            })
            .map_err(|e| format!("InvoiceItem backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("InvoiceItem backup collect failed: {e}"))?
    };

    let payments = {
        let mut s = conn
            .prepare(
                "SELECT id, user_id, invoice_id, amount, payment_date, notes, created_at, updated_at, deleted_locally
                 FROM payments ORDER BY id ASC",
            )
            .map_err(|e| format!("Failed to read payments for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(PaymentBackupRow {
                    id: r.get(0)?,
                    user_id: r.get(1)?,
                    invoice_id: r.get(2)?,
                    amount: r.get(3)?,
                    payment_date: r.get(4)?,
                    notes: r.get(5)?,
                    created_at: r.get(6)?,
                    updated_at: r.get(7)?,
                    deleted_locally: r.get(8)?,
                })
            })
            .map_err(|e| format!("Payment backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Payment backup collect failed: {e}"))?
    };

    let expenses = {
        let mut s = conn
            .prepare(
                "SELECT id, user_id, expense_date, amount, created_at, updated_at, deleted_locally
                 FROM expenses ORDER BY id ASC",
            )
            .map_err(|e| format!("Failed to read expenses for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(ExpenseBackupRow {
                    id: r.get(0)?,
                    user_id: r.get(1)?,
                    expense_date: r.get(2)?,
                    amount: r.get(3)?,
                    created_at: r.get(4)?,
                    updated_at: r.get(5)?,
                    deleted_locally: r.get(6)?,
                })
            })
            .map_err(|e| format!("Expense backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Expense backup collect failed: {e}"))?
    };

    let preferences = {
        // Store only safe UI preferences (never app lock hash preferences out of sync)
        let mut s = conn
            .prepare(
                "SELECT key, value FROM app_preferences
                 WHERE key != 'local_app_lock_enabled'
                 ORDER BY key ASC",
            )
            .map_err(|e| format!("Failed to read preferences for backup: {e}"))?;
        let rows = s
            .query_map([], |r| {
                Ok(PreferenceBackupRow {
                    key: r.get(0)?,
                    value: r.get(1)?,
                })
            })
            .map_err(|e| format!("Preference backup map failed: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Preference backup collect failed: {e}"))?
    };

    Ok(BackupPayload {
        profiles,
        customers,
        buyers,
        products,
        invoices,
        invoice_items,
        payments,
        expenses,
        preferences,
    })
}

fn build_record_counts(payload: &BackupPayload) -> BackupRecordCounts {
    BackupRecordCounts {
        profiles: payload.profiles.len(),
        customers: payload.customers.iter().filter(|c| c.deleted_locally == 0).count(),
        buyers: payload.buyers.iter().filter(|b| b.deleted_locally == 0).count(),
        products: payload.products.iter().filter(|p| p.deleted_locally == 0).count(),
        invoices: payload.invoices.iter().filter(|i| i.deleted_locally == 0).count(),
        invoice_items: payload.invoice_items.len(),
        payments: payload.payments.iter().filter(|p| p.deleted_locally == 0).count(),
        expenses: payload.expenses.iter().filter(|e| e.deleted_locally == 0).count(),
    }
}

pub fn parse_and_validate_backup_content(
    content: &str,
    file_path: &str,
    file_size_bytes: u64,
) -> (BackupInspection, Option<BackupEnvelope>) {
    let parsed: Result<BackupEnvelope, _> = serde_json::from_str(content);
    let envelope = match parsed {
        Ok(env) => env,
        Err(e) => {
            return (
                BackupInspection {
                    valid: false,
                    file_path: file_path.to_string(),
                    format_version: String::new(),
                    schema_version: 0,
                    created_at: String::new(),
                    file_size_bytes,
                    checksum_sha256: String::new(),
                    checksum_match: false,
                    record_counts: BackupRecordCounts {
                        profiles: 0,
                        customers: 0,
                        buyers: 0,
                        products: 0,
                        invoices: 0,
                        invoice_items: 0,
                        payments: 0,
                        expenses: 0,
                    },
                    error: Some(format!("Invalid or corrupted backup file JSON: {e}")),
                },
                None,
            );
        }
    };

    if envelope.format_version != BACKUP_FORMAT_VERSION {
        return (
            BackupInspection {
                valid: false,
                file_path: file_path.to_string(),
                format_version: envelope.format_version.clone(),
                schema_version: envelope.schema_version,
                created_at: envelope.created_at.clone(),
                file_size_bytes,
                checksum_sha256: envelope.checksum_sha256.clone(),
                checksum_match: false,
                record_counts: envelope.record_counts.clone(),
                error: Some(format!(
                    "Incompatible backup format version \"{}\". Expected \"{}\".",
                    envelope.format_version, BACKUP_FORMAT_VERSION
                )),
            },
            None,
        );
    }

    if envelope.schema_version < 1 || envelope.schema_version > CURRENT_SCHEMA_VERSION {
        return (
            BackupInspection {
                valid: false,
                file_path: file_path.to_string(),
                format_version: envelope.format_version.clone(),
                schema_version: envelope.schema_version,
                created_at: envelope.created_at.clone(),
                file_size_bytes,
                checksum_sha256: envelope.checksum_sha256.clone(),
                checksum_match: false,
                record_counts: envelope.record_counts.clone(),
                error: Some(format!(
                    "Incompatible backup schema version v{} (supported: v1..v{}).",
                    envelope.schema_version, CURRENT_SCHEMA_VERSION
                )),
            },
            None,
        );
    }

    let canonical_payload = match serde_json::to_string(&envelope.payload) {
        Ok(s) => s,
        Err(e) => {
            return (
                BackupInspection {
                    valid: false,
                    file_path: file_path.to_string(),
                    format_version: envelope.format_version.clone(),
                    schema_version: envelope.schema_version,
                    created_at: envelope.created_at.clone(),
                    file_size_bytes,
                    checksum_sha256: envelope.checksum_sha256.clone(),
                    checksum_match: false,
                    record_counts: envelope.record_counts.clone(),
                    error: Some(format!("Failed to serialize backup payload: {e}")),
                },
                None,
            );
        }
    };

    let computed_hash = sha256_hex(canonical_payload.as_bytes());
    let checksum_match = computed_hash == envelope.checksum_sha256;
    if !checksum_match {
        return (
            BackupInspection {
                valid: false,
                file_path: file_path.to_string(),
                format_version: envelope.format_version.clone(),
                schema_version: envelope.schema_version,
                created_at: envelope.created_at.clone(),
                file_size_bytes,
                checksum_sha256: envelope.checksum_sha256.clone(),
                checksum_match: false,
                record_counts: envelope.record_counts.clone(),
                error: Some(
                    "Backup integrity check failed: SHA-256 checksum mismatch (file may be corrupted or altered)."
                        .to_string(),
                ),
            },
            None,
        );
    }

    // Referential & financial consistency check before touching database
    let inv_ids: HashSet<&str> = envelope
        .payload
        .invoices
        .iter()
        .map(|i| i.id.as_str())
        .collect();
    for inv in &envelope.payload.invoices {
        if inv.total_amount < 0 || inv.paid_amount < 0 || inv.remaining_amount < 0 {
            return (
                BackupInspection {
                    valid: false,
                    file_path: file_path.to_string(),
                    format_version: envelope.format_version.clone(),
                    schema_version: envelope.schema_version,
                    created_at: envelope.created_at.clone(),
                    file_size_bytes,
                    checksum_sha256: envelope.checksum_sha256.clone(),
                    checksum_match: true,
                    record_counts: envelope.record_counts.clone(),
                    error: Some("Corrupted backup: negative monetary amount in invoice.".to_string()),
                },
                None,
            );
        }
    }
    for item in &envelope.payload.invoice_items {
        if !inv_ids.contains(item.invoice_id.as_str()) || item.quantity <= 0.0 || item.rate < 0 || item.amount < 0 {
            return (
                BackupInspection {
                    valid: false,
                    file_path: file_path.to_string(),
                    format_version: envelope.format_version.clone(),
                    schema_version: envelope.schema_version,
                    created_at: envelope.created_at.clone(),
                    file_size_bytes,
                    checksum_sha256: envelope.checksum_sha256.clone(),
                    checksum_match: true,
                    record_counts: envelope.record_counts.clone(),
                    error: Some("Corrupted backup: orphaned or invalid invoice item.".to_string()),
                },
                None,
            );
        }
    }
    for pay in &envelope.payload.payments {
        if !inv_ids.contains(pay.invoice_id.as_str()) || pay.amount <= 0 {
            return (
                BackupInspection {
                    valid: false,
                    file_path: file_path.to_string(),
                    format_version: envelope.format_version.clone(),
                    schema_version: envelope.schema_version,
                    created_at: envelope.created_at.clone(),
                    file_size_bytes,
                    checksum_sha256: envelope.checksum_sha256.clone(),
                    checksum_match: true,
                    record_counts: envelope.record_counts.clone(),
                    error: Some("Corrupted backup: orphaned or invalid payment record.".to_string()),
                },
                None,
            );
        }
    }

    let computed_counts = build_record_counts(&envelope.payload);
    if computed_counts != envelope.record_counts {
        return (
            BackupInspection {
                valid: false,
                file_path: file_path.to_string(),
                format_version: envelope.format_version.clone(),
                schema_version: envelope.schema_version,
                created_at: envelope.created_at.clone(),
                file_size_bytes,
                checksum_sha256: envelope.checksum_sha256.clone(),
                checksum_match: true,
                record_counts: computed_counts,
                error: Some(
                    "Backup validation failed: header record counts do not match payload contents."
                        .to_string(),
                ),
            },
            None,
        );
    }

    let inspection = BackupInspection {
        valid: true,
        file_path: file_path.to_string(),
        format_version: envelope.format_version.clone(),
        schema_version: envelope.schema_version,
        created_at: envelope.created_at.clone(),
        file_size_bytes,
        checksum_sha256: envelope.checksum_sha256.clone(),
        checksum_match: true,
        record_counts: computed_counts,
        error: None,
    };

    (inspection, Some(envelope))
}

pub fn inspect_backup_file(path: &Path) -> BackupInspection {
    let valid_path = match validate_restore_file_path(path) {
        Ok(p) => p,
        Err(err) => {
            return BackupInspection {
                valid: false,
                file_path: path.to_string_lossy().to_string(),
                format_version: String::new(),
                schema_version: 0,
                created_at: String::new(),
                file_size_bytes: 0,
                checksum_sha256: String::new(),
                checksum_match: false,
                record_counts: BackupRecordCounts {
                    profiles: 0,
                    customers: 0,
                    buyers: 0,
                    products: 0,
                    invoices: 0,
                    invoice_items: 0,
                    payments: 0,
                    expenses: 0,
                },
                error: Some(err),
            };
        }
    };

    let content = match fs::read_to_string(&valid_path) {
        Ok(c) => c,
        Err(e) => {
            return BackupInspection {
                valid: false,
                file_path: valid_path.to_string_lossy().to_string(),
                format_version: String::new(),
                schema_version: 0,
                created_at: String::new(),
                file_size_bytes: 0,
                checksum_sha256: String::new(),
                checksum_match: false,
                record_counts: BackupRecordCounts {
                    profiles: 0,
                    customers: 0,
                    buyers: 0,
                    products: 0,
                    invoices: 0,
                    invoice_items: 0,
                    payments: 0,
                    expenses: 0,
                },
                error: Some(format!("Failed to read backup file: {e}")),
            };
        }
    };

    let size = content.len() as u64;
    parse_and_validate_backup_content(&content, &valid_path.to_string_lossy(), size).0
}

fn infer_destination_type(dir: &Path, default_dir: &Path) -> String {
    if dir == default_dir {
        return "DEFAULT_DOCUMENTS".to_string();
    }
    #[cfg(windows)]
    if let Some(Component::Prefix(prefix)) = dir.components().next() {
        let mut root = prefix.as_os_str().to_string_lossy().to_string();
        if !root.ends_with('\\') {
            root.push('\\');
        }
        if query_windows_drive_type(&root) == 2 {
            return "EXTERNAL_DRIVE".to_string();
        }
    }
    "CUSTOM_FOLDER".to_string()
}

pub fn create_verified_backup(
    conn: &Connection,
    destination_dir: Option<&Path>,
    default_dir: &Path,
    trigger_type: &str,
) -> Result<BackupHistoryRecord, String> {
    let target_dir = destination_dir.unwrap_or(default_dir);
    let validated_dir = validate_backup_directory(target_dir)?;
    let destination_type = infer_destination_type(&validated_dir, default_dir);

    let payload = collect_backup_payload(conn)?;
    let canonical_payload = serde_json::to_string(&payload)
        .map_err(|e| format!("Failed to serialize backup payload: {e}"))?;
    let checksum_sha256 = sha256_hex(canonical_payload.as_bytes());
    let schema_version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 3) FROM schema_migrations",
            [],
            |r| r.get(0),
        )
        .unwrap_or(CURRENT_SCHEMA_VERSION);

    let now = Utc::now();
    let prefix = match trigger_type {
        "AUTO_PERIODIC" => "auto",
        "PRE_RESTORE" => "pre-restore",
        "PRE_MIGRATION" => "pre-migration",
        _ => "manual",
    };
    let file_name = format!(
        "shayona-{prefix}-{}-{}.shayonabackup",
        now.format("%Y%m%d-%H%M%S"),
        &Uuid::new_v4().simple().to_string()[..6]
    );
    let final_path = validated_dir.join(&file_name);
    let temp_path = validated_dir.join(format!(".{file_name}.tmp"));

    let envelope = BackupEnvelope {
        format_version: BACKUP_FORMAT_VERSION.to_string(),
        schema_version,
        created_at: now.to_rfc3339(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        database_engine: "sqlite3".to_string(),
        record_counts: build_record_counts(&payload),
        checksum_sha256: checksum_sha256.clone(),
        payload,
    };

    let json_pretty = serde_json::to_string_pretty(&envelope)
        .map_err(|e| format!("Failed to encode backup envelope: {e}"))?;

    // Atomic file write via temp file + sync + rename
    {
        let mut f = fs::File::create(&temp_path)
            .map_err(|e| format!("Failed to create backup temp file: {e}"))?;
        f.write_all(json_pretty.as_bytes())
            .map_err(|e| format!("Failed to write backup data: {e}"))?;
        f.sync_all()
            .map_err(|e| format!("Failed to flush backup file to disk: {e}"))?;
    }
    fs::rename(&temp_path, &final_path).map_err(|e| {
        let _ = fs::remove_file(&temp_path);
        format!("Failed to finalize backup file: {e}")
    })?;

    // Verify immediately by re-reading and validating SHA-256 + schema
    let inspection = inspect_backup_file(&final_path);
    if !inspection.valid {
        let err_msg = inspection
            .error
            .unwrap_or_else(|| "Post-write backup verification failed.".to_string());
        let id = Uuid::new_v4().to_string();
        let _ = conn.execute(
            "INSERT INTO backup_history (id, backup_path, destination_type, trigger_type, format_version, file_size_bytes, sha256_hex, schema_version, verified, status, error_message, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, 'FAILED', ?9, ?10)",
            params![
                id,
                final_path.to_string_lossy().to_string(),
                destination_type,
                trigger_type,
                BACKUP_FORMAT_VERSION,
                inspection.file_size_bytes as i64,
                checksum_sha256,
                schema_version,
                err_msg,
                now.to_rfc3339()
            ],
        );
        return Err(err_msg);
    }

    let id = Uuid::new_v4().to_string();
    let created_at = now.to_rfc3339();
    conn.execute(
        "INSERT INTO backup_history (id, backup_path, destination_type, trigger_type, format_version, file_size_bytes, sha256_hex, schema_version, verified, status, error_message, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, 'VERIFIED', NULL, ?9)",
        params![
            id,
            final_path.to_string_lossy().to_string(),
            destination_type,
            trigger_type,
            BACKUP_FORMAT_VERSION,
            inspection.file_size_bytes as i64,
            checksum_sha256,
            schema_version,
            created_at
        ],
    )
    .map_err(|e| format!("Failed to record backup history: {e}"))?;

    Ok(BackupHistoryRecord {
        id,
        backup_path: final_path.to_string_lossy().to_string(),
        destination_type,
        trigger_type: trigger_type.to_string(),
        format_version: BACKUP_FORMAT_VERSION.to_string(),
        file_size_bytes: inspection.file_size_bytes,
        sha256_hex: checksum_sha256,
        schema_version,
        verified: true,
        status: "VERIFIED".to_string(),
        error_message: None,
        created_at,
    })
}

pub fn restore_from_validated_envelope(
    conn: &mut Connection,
    envelope: BackupEnvelope,
    default_backup_dir: &Path,
) -> Result<RestoreResult, String> {
    // 1. Always take an automatic safety backup of current DB BEFORE replacing anything
    let safety_backup = create_verified_backup(conn, Some(default_backup_dir), default_backup_dir, "PRE_RESTORE")
        .map_err(|e| format!("Aborting restore: could not create automatic pre-restore safety backup ({e})."))?;

    let expected_counts = build_record_counts(&envelope.payload);

    // 2. Atomic transactional replacement (rollback on any failure keeps current shop data intact)
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed to start atomic restore transaction: {e}"))?;

    // Child -> parent clear
    tx.execute("DELETE FROM payments", [])
        .and_then(|_| tx.execute("DELETE FROM invoice_items", []))
        .and_then(|_| tx.execute("DELETE FROM invoices", []))
        .and_then(|_| tx.execute("DELETE FROM expenses", []))
        .and_then(|_| tx.execute("DELETE FROM products", []))
        .and_then(|_| tx.execute("DELETE FROM buyers", []))
        .and_then(|_| tx.execute("DELETE FROM customers", []))
        .and_then(|_| tx.execute("DELETE FROM profiles", []))
        .map_err(|e| format!("Failed to prepare tables for restore: {e}"))?;

    for p in &envelope.payload.profiles {
        tx.execute(
            "INSERT INTO profiles (id, name, email, phone, shop_name, address, language, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                p.id,
                p.name,
                p.email,
                p.phone,
                p.shop_name,
                p.address,
                p.language,
                p.created_at,
                p.updated_at
            ],
        )
        .map_err(|e| format!("Restore profile failed: {e}"))?;
    }

    for c in &envelope.payload.customers {
        tx.execute(
            "INSERT INTO customers (id, user_id, name, phone, address, created_at, updated_at, sync_status, deleted_locally)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'LOCAL_ONLY', ?8)",
            params![c.id, c.user_id, c.name, c.phone, c.address, c.created_at, c.updated_at, c.deleted_locally],
        )
        .map_err(|e| format!("Restore customer failed: {e}"))?;
    }

    for b in &envelope.payload.buyers {
        tx.execute(
            "INSERT INTO buyers (id, user_id, name, phone, address, created_at, updated_at, sync_status, deleted_locally)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'LOCAL_ONLY', ?8)",
            params![b.id, b.user_id, b.name, b.phone, b.address, b.created_at, b.updated_at, b.deleted_locally],
        )
        .map_err(|e| format!("Restore buyer failed: {e}"))?;
    }

    for prod in &envelope.payload.products {
        tx.execute(
            "INSERT INTO products (id, user_id, name, unit, selling_rate, description, created_at, updated_at, deleted_locally)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                prod.id,
                prod.user_id,
                prod.name,
                prod.unit,
                prod.selling_rate,
                prod.description,
                prod.created_at,
                prod.updated_at,
                prod.deleted_locally
            ],
        )
        .map_err(|e| format!("Restore product failed: {e}"))?;
    }

    for inv in &envelope.payload.invoices {
        tx.execute(
            "INSERT INTO invoices (id, user_id, invoice_number, party_type, party_id, invoice_date, total_amount, paid_amount, remaining_amount, notes, pdf_path, created_at, updated_at, sync_status, deleted_locally)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'LOCAL_ONLY', ?14)",
            params![
                inv.id,
                inv.user_id,
                inv.invoice_number,
                inv.party_type,
                inv.party_id,
                inv.invoice_date,
                inv.total_amount,
                inv.paid_amount,
                inv.remaining_amount,
                inv.notes,
                inv.pdf_path,
                inv.created_at,
                inv.updated_at,
                inv.deleted_locally
            ],
        )
        .map_err(|e| format!("Restore invoice failed: {e}"))?;
    }

    for it in &envelope.payload.invoice_items {
        tx.execute(
            "INSERT INTO invoice_items (id, invoice_id, user_id, item_name, quantity, rate, amount, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![it.id, it.invoice_id, it.user_id, it.item_name, it.quantity, it.rate, it.amount, it.created_at],
        )
        .map_err(|e| format!("Restore invoice item failed: {e}"))?;
    }

    for pay in &envelope.payload.payments {
        tx.execute(
            "INSERT INTO payments (id, user_id, invoice_id, amount, payment_date, notes, created_at, updated_at, sync_status, deleted_locally)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'LOCAL_ONLY', ?9)",
            params![
                pay.id,
                pay.user_id,
                pay.invoice_id,
                pay.amount,
                pay.payment_date,
                pay.notes,
                pay.created_at,
                pay.updated_at,
                pay.deleted_locally
            ],
        )
        .map_err(|e| format!("Restore payment failed: {e}"))?;
    }

    for exp in &envelope.payload.expenses {
        tx.execute(
            "INSERT INTO expenses (id, user_id, expense_date, amount, created_at, updated_at, sync_status, deleted_locally)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'LOCAL_ONLY', ?7)",
            params![exp.id, exp.user_id, exp.expense_date, exp.amount, exp.created_at, exp.updated_at, exp.deleted_locally],
        )
        .map_err(|e| format!("Restore expense failed: {e}"))?;
    }

    for pref in &envelope.payload.preferences {
        if pref.key != "local_app_lock_enabled"
            && pref.key != crate::sync::pairing::SYNC_ENABLED_PREF_KEY
            && pref.key != crate::sync::pairing::SYNC_DEVICES_PREF_KEY
        {
            tx.execute(
                "INSERT INTO app_preferences (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![pref.key, pref.value],
            )
            .map_err(|e| format!("Restore preference failed: {e}"))?;
        }
    }

    // Invalidate mobile sync sessions on database restore so stale phones cannot
    // overwrite or recreate records against an older restored snapshot.
    tx.execute(
        "INSERT INTO app_preferences (key, value) VALUES (?1, 'false')
         ON CONFLICT(key) DO UPDATE SET value = 'false'",
        params![crate::sync::pairing::SYNC_ENABLED_PREF_KEY],
    )
    .map_err(|e| format!("Failed to disable mobile sync during restore: {e}"))?;

    let existing_devices_raw: Option<String> = tx
        .query_row(
            "SELECT value FROM app_preferences WHERE key = ?1",
            params![crate::sync::pairing::SYNC_DEVICES_PREF_KEY],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to read mobile devices during restore: {e}"))?;
    if let Some(raw_devices) = existing_devices_raw {
        if let Ok(mut devices) =
            serde_json::from_str::<Vec<crate::sync::pairing::StoredPairedDevice>>(&raw_devices)
        {
            let revoked_now = Utc::now().to_rfc3339();
            for dev in &mut devices {
                if dev.revoked_at.is_none() {
                    dev.revoked_at = Some(revoked_now.clone());
                }
            }
            let updated_json = serde_json::to_string(&devices)
                .map_err(|e| format!("Failed to serialize revoked devices on restore: {e}"))?;
            tx.execute(
                "INSERT INTO app_preferences (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![crate::sync::pairing::SYNC_DEVICES_PREF_KEY, updated_json],
            )
            .map_err(|e| format!("Failed to save revoked devices during restore: {e}"))?;
        }
    }

    tx.commit()
        .map_err(|e| format!("Failed to commit restore transaction: {e}"))?;

    // 3. Post-restore integrity verification
    let check: String = conn
        .query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))
        .map_err(|e| format!("Post-restore SQLite integrity check failed: {e}"))?;
    let fk_violations: i64 = conn
        .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| r.get(0))
        .unwrap_or(0);

    if !check.eq_ignore_ascii_case("ok") || fk_violations > 0 {
        return Err(format!(
            "Database integrity verification after restore reported issues (integrity={check}, fk_violations={fk_violations}). Your previous state was saved at {}.",
            safety_backup.backup_path
        ));
    }

    Ok(RestoreResult {
        pre_restore_backup_path: safety_backup.backup_path,
        restored_counts: expected_counts,
        integrity_ok: true,
        restored_at: Utc::now().to_rfc3339(),
    })
}

pub fn restore_backup_from_file(
    conn: &mut Connection,
    backup_path: &Path,
    default_backup_dir: &Path,
) -> Result<RestoreResult, String> {
    let valid_path = validate_restore_file_path(backup_path)?;
    let content = fs::read_to_string(&valid_path)
        .map_err(|e| format!("Failed to read backup file: {e}"))?;
    let (inspection, envelope_opt) = parse_and_validate_backup_content(
        &content,
        &valid_path.to_string_lossy(),
        content.len() as u64,
    );
    let envelope = envelope_opt.ok_or_else(|| {
        inspection
            .error
            .unwrap_or_else(|| "Backup validation failed.".to_string())
    })?;

    restore_from_validated_envelope(conn, envelope, default_backup_dir)
}

pub fn restore_backup_from_content(
    conn: &mut Connection,
    file_name: &str,
    content: &str,
    default_backup_dir: &Path,
) -> Result<RestoreResult, String> {
    if content.len() as u64 > MAX_BACKUP_FILE_BYTES {
        return Err("Backup file exceeds maximum supported size (50 MB).".to_string());
    }
    let (inspection, envelope_opt) =
        parse_and_validate_backup_content(content, file_name, content.len() as u64);
    let envelope = envelope_opt.ok_or_else(|| {
        inspection
            .error
            .unwrap_or_else(|| "Backup validation failed.".to_string())
    })?;

    restore_from_validated_envelope(conn, envelope, default_backup_dir)
}

pub fn list_backup_history(conn: &Connection) -> Result<Vec<BackupHistoryRecord>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, backup_path, destination_type, trigger_type, format_version,
                    file_size_bytes, sha256_hex, schema_version, verified, status, error_message, created_at
             FROM backup_history
             ORDER BY created_at DESC
             LIMIT 50",
        )
        .map_err(|e| format!("Failed to prepare backup_history query: {e}"))?;

    let rows = stmt
        .query_map([], |r| {
            Ok(BackupHistoryRecord {
                id: r.get(0)?,
                backup_path: r.get(1)?,
                destination_type: r.get(2)?,
                trigger_type: r.get(3)?,
                format_version: r.get(4)?,
                file_size_bytes: r.get::<_, i64>(5)?.max(0) as u64,
                sha256_hex: r.get(6)?,
                schema_version: r.get(7)?,
                verified: r.get::<_, i64>(8)? == 1,
                status: r.get(9)?,
                error_message: r.get(10)?,
                created_at: r.get(11)?,
            })
        })
        .map_err(|e| format!("Failed to map backup_history row: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to collect backup_history: {e}"))
}

pub fn maybe_run_periodic_auto_backup(conn: &Connection, default_dir: &Path) {
    let business_rows: i64 = conn
        .query_row(
            "SELECT
               (SELECT COUNT(*) FROM customers WHERE deleted_locally = 0) +
               (SELECT COUNT(*) FROM buyers WHERE deleted_locally = 0) +
               (SELECT COUNT(*) FROM products WHERE deleted_locally = 0) +
               (SELECT COUNT(*) FROM invoices WHERE deleted_locally = 0) +
               (SELECT COUNT(*) FROM expenses WHERE deleted_locally = 0)",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    if business_rows == 0 {
        return;
    }

    let last_ts: Option<String> = conn
        .query_row(
            "SELECT created_at FROM backup_history
             WHERE verified = 1 AND status = 'VERIFIED'
             ORDER BY created_at DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);

    let should_backup = match last_ts {
        None => true,
        Some(ts) => match DateTime::parse_from_rfc3339(&ts) {
            Ok(parsed) => Utc::now().signed_duration_since(parsed.with_timezone(&Utc)) >= Duration::hours(24),
            Err(_) => true,
        },
    };

    if should_backup {
        let _ = create_verified_backup(conn, Some(default_dir), default_dir, "AUTO_PERIODIC");
    }
}

pub fn get_backup_status_summary(
    conn: &Connection,
    db_path: &Path,
    default_backup_dir: &Path,
) -> Result<BackupStatusSummary, String> {
    let history = list_backup_history(conn)?;
    let last_successful_backup = history
        .into_iter()
        .find(|h| h.verified && h.status == "VERIFIED" && Path::new(&h.backup_path).is_file());

    let total_verified_backups: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM backup_history WHERE verified = 1 AND status = 'VERIFIED'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let business_rows: i64 = conn
        .query_row(
            "SELECT
               (SELECT COUNT(*) FROM customers WHERE deleted_locally = 0) +
               (SELECT COUNT(*) FROM invoices WHERE deleted_locally = 0) +
               (SELECT COUNT(*) FROM expenses WHERE deleted_locally = 0)",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let backup_reminder_due = match &last_successful_backup {
        None => business_rows > 0,
        Some(last) => DateTime::parse_from_rfc3339(&last.created_at)
            .map(|dt| Utc::now().signed_duration_since(dt.with_timezone(&Utc)) >= Duration::days(3))
            .unwrap_or(true),
    };

    let check: String = conn
        .query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))
        .unwrap_or_else(|_| "error".to_string());
    let schema_version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let db_size_bytes = fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);

    Ok(BackupStatusSummary {
        db_path: db_path.to_string_lossy().to_string(),
        default_backup_dir: default_backup_dir.to_string_lossy().to_string(),
        last_successful_backup,
        total_verified_backups,
        backup_reminder_due,
        integrity_ok: check.eq_ignore_ascii_case("ok"),
        db_size_bytes,
        schema_version,
    })
}

pub fn scan_discovered_backups(default_dir: &Path) -> Vec<DiscoveredBackupFile> {
    let destinations = list_backup_destinations(default_dir);
    let mut seen = HashSet::new();
    let mut found = Vec::new();

    for dest in destinations {
        let dir = PathBuf::from(&dest.path);
        if !dir.is_dir() {
            continue;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_lowercase())
                .unwrap_or_default();
            if ext != "shayonabackup" {
                continue;
            }
            let key = path.to_string_lossy().to_string();
            if !seen.insert(key.clone()) {
                continue;
            }
            let inspection = inspect_backup_file(&path);
            let file_name = path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| key.clone());
            found.push(DiscoveredBackupFile {
                file_path: key,
                file_name,
                destination_type: dest.destination_type.clone(),
                file_size_bytes: inspection.file_size_bytes,
                created_at: inspection.created_at,
                valid: inspection.valid,
                error: inspection.error,
            });
        }
    }

    found.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    found
}

// ==============================================================================
// Tauri IPC Commands
// ==============================================================================

#[tauri::command]
pub fn backup_get_status(state: State<'_, DbState>) -> Result<BackupStatusSummary, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    get_backup_status_summary(&conn, &state.db_path, &state.default_backup_dir)
}

#[tauri::command]
pub fn backup_list_destinations(state: State<'_, DbState>) -> Result<Vec<BackupDestinationInfo>, String> {
    Ok(list_backup_destinations(&state.default_backup_dir))
}

#[tauri::command]
pub fn backup_list_history(state: State<'_, DbState>) -> Result<Vec<BackupHistoryRecord>, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    list_backup_history(&conn)
}

#[tauri::command]
pub fn backup_scan_available(state: State<'_, DbState>) -> Result<Vec<DiscoveredBackupFile>, String> {
    Ok(scan_discovered_backups(&state.default_backup_dir))
}

#[tauri::command]
pub fn backup_create(
    state: State<'_, DbState>,
    destination_dir: Option<String>,
) -> Result<BackupHistoryRecord, String> {
    let conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    let custom_path = destination_dir
        .and_then(|s| {
            let t = s.trim().to_string();
            if t.is_empty() { None } else { Some(PathBuf::from(t)) }
        });
    create_verified_backup(
        &conn,
        custom_path.as_deref(),
        &state.default_backup_dir,
        "MANUAL",
    )
}

#[tauri::command]
pub fn backup_inspect_file(file_path: String) -> Result<BackupInspection, String> {
    Ok(inspect_backup_file(Path::new(file_path.trim())))
}

#[tauri::command]
pub fn backup_inspect_content(
    file_name: String,
    content: String,
) -> Result<BackupInspection, String> {
    if content.len() as u64 > MAX_BACKUP_FILE_BYTES {
        return Err("Backup file exceeds maximum supported size (50 MB).".to_string());
    }
    Ok(parse_and_validate_backup_content(&content, &file_name, content.len() as u64).0)
}

#[tauri::command]
pub fn backup_restore_file(
    state: State<'_, DbState>,
    file_path: String,
) -> Result<RestoreResult, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    restore_backup_from_file(&mut conn, Path::new(file_path.trim()), &state.default_backup_dir)
}

#[tauri::command]
pub fn backup_restore_content(
    state: State<'_, DbState>,
    file_name: String,
    content: String,
) -> Result<RestoreResult, String> {
    let mut conn = state.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    restore_backup_from_content(&mut conn, &file_name, &content, &state.default_backup_dir)
}

// ==============================================================================
// Phase 4 Backup, Restore, Integrity & Migration Tests
// ==============================================================================

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{
        commands::{create_customer, create_invoice, CreateInvoiceInput, CustomerInput, InvoiceItemInput},
        ledger::{create_expense, record_payment, ExpenseInput, RecordPaymentInput},
        open_and_initialize_with_paths,
    };

    fn temp_test_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("shayona-test-{name}-{}", Uuid::new_v4().simple()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn backup_verify_and_full_atomic_restore_preserves_financial_records() {
        let root = temp_test_dir("restore");
        let db_path = root.join("ShayonaEnterprise").join("shayona.db");
        let backup_dir = root.join("Documents").join("Shayona Backups");

        let mut conn = open_and_initialize_with_paths(&db_path, &backup_dir, None).unwrap();
        let uid = "local-owner-default";

        let cust = create_customer(
            &mut conn,
            uid,
            CustomerInput {
                name: "Patel Silk".to_string(),
                phone: Some("+919825012345".to_string()),
                address: Some("Surat".to_string()),
            },
        )
        .unwrap();

        let inv = create_invoice(
            &mut conn,
            uid,
            CreateInvoiceInput {
                id: None,
                invoice_number: "INV-0001".to_string(),
                invoice_date: "2026-12-30".to_string(),
                party_type: Some("CUSTOMER".to_string()),
                party_id: Some(cust.id.clone()),
                customer_id: None,
                walk_in_customer_name: None,
                walk_in_customer_phone: None,
                items: vec![InvoiceItemInput {
                    item_name: "Banarasi Border".to_string(),
                    quantity: 2.5,
                    rate: 40000, // ₹400.00 -> ₹1,000.00
                }],
                paid_amount: 30000,
                notes: None,
            },
        )
        .unwrap();

        record_payment(
            &mut conn,
            uid,
            RecordPaymentInput {
                id: None,
                invoice_id: inv.id.clone(),
                amount: 20000,
                payment_date: "2026-12-31".to_string(),
                notes: Some("Cash".to_string()),
            },
        )
        .unwrap();

        create_expense(
            &mut conn,
            uid,
            ExpenseInput {
                expense_date: "2026-12-31".to_string(),
                amount: 5000,
            },
        )
        .unwrap();

        // Manual verified backup into custom / external path
        let custom_dir = root.join("USB_Backup");
        let rec = create_verified_backup(&conn, Some(&custom_dir), &backup_dir, "MANUAL").unwrap();
        assert!(rec.verified);
        assert!(Path::new(&rec.backup_path).is_file());

        // Inspect verifies checksum & counts
        let inspection = inspect_backup_file(Path::new(&rec.backup_path));
        assert!(inspection.valid);
        assert!(inspection.checksum_match);
        assert_eq!(inspection.record_counts.invoices, 1);
        assert_eq!(inspection.record_counts.payments, 2);
        assert_eq!(inspection.record_counts.expenses, 1);

        // Mutate current database after backup
        create_expense(
            &mut conn,
            uid,
            ExpenseInput {
                expense_date: "2026-12-31".to_string(),
                amount: 99900,
            },
        )
        .unwrap();

        // Tampered / corrupted backup file MUST be rejected and NOT alter database
        let bad_file = root.join("corrupted.shayonabackup");
        let orig = fs::read_to_string(&rec.backup_path).unwrap();
        fs::write(&bad_file, orig.replace("Banarasi Border", "Tampered Item")).unwrap();
        let bad_inspect = inspect_backup_file(&bad_file);
        assert!(!bad_inspect.valid);
        assert!(!bad_inspect.checksum_match);
        assert!(restore_backup_from_file(&mut conn, &bad_file, &backup_dir).is_err());

        // Incompatible future schema backup MUST be rejected
        let future_file = root.join("future.shayonabackup");
        fs::write(
            &future_file,
            orig.replace("\"schemaVersion\": 3", "\"schemaVersion\": 99"),
        )
        .unwrap();
        assert!(restore_backup_from_file(&mut conn, &future_file, &backup_dir).is_err());

        // Valid restore writes automatic pre-restore safety backup and restores original snapshot
        let restored = restore_backup_from_file(&mut conn, Path::new(&rec.backup_path), &backup_dir).unwrap();
        assert!(restored.integrity_ok);
        assert!(Path::new(&restored.pre_restore_backup_path).is_file());
        assert_eq!(restored.restored_counts.expenses, 1);

        // Extra expense added after backup is gone after restore (and saved in pre-restore safety backup)
        let exp_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM expenses WHERE deleted_locally = 0", [], |r| r.get(0))
            .unwrap();
        assert_eq!(exp_count, 1);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn startup_copies_legacy_db_and_creates_pre_migration_backup() {
        let root = temp_test_dir("legacy-upgrade");
        let legacy_path = root.join("com.shayona.desktop").join("shayona.db");
        let primary_path = root.join("ShayonaEnterprise").join("shayona.db");
        let backup_dir = root.join("Documents").join("Shayona Backups");

        // Create legacy DB with ONLY migrations 1 & 2 applied
        fs::create_dir_all(legacy_path.parent().unwrap()).unwrap();
        {
            let legacy_conn = Connection::open(&legacy_path).unwrap();
            legacy_conn
                .execute_batch(
                    "
                    PRAGMA foreign_keys = ON;
                    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
                    ",
                )
                .unwrap();
            legacy_conn
                .execute_batch(crate::db::migrations::MIGRATIONS[0].sql)
                .unwrap();
            legacy_conn
                .execute_batch(crate::db::migrations::MIGRATIONS[1].sql)
                .unwrap();
            legacy_conn
                .execute(
                    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (1, '001_initial_schema', '2026-01-01T00:00:00Z')",
                    [],
                )
                .unwrap();
            legacy_conn
                .execute(
                    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (2, '002_products_catalog', '2026-01-01T00:00:00Z')",
                    [],
                )
                .unwrap();
            legacy_conn
                .execute(
                    "INSERT INTO customers (id, user_id, name, created_at, updated_at) VALUES ('c1', 'local-owner-default', 'Legacy Customer', '2026-01-01', '2026-01-01')",
                    [],
                )
                .unwrap();
        }

        // Open primary DB with legacy path -> must copy legacy DB, take pre-migration snapshot, apply v3, and preserve customer
        let conn = open_and_initialize_with_paths(&primary_path, &backup_dir, Some(&legacy_path)).unwrap();
        assert!(primary_path.is_file());
        assert!(legacy_path.is_file()); // Legacy copy untouched

        let preserved_name: String = conn
            .query_row("SELECT name FROM customers WHERE id = 'c1'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(preserved_name, "Legacy Customer");

        let pre_mig_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM backup_history WHERE trigger_type = 'PRE_MIGRATION' AND verified = 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(pre_mig_count, 1);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn disconnected_external_drive_returns_clear_error_without_touching_db() {
        let root = temp_test_dir("drive-err");
        let db_path = root.join("ShayonaEnterprise").join("shayona.db");
        let backup_dir = root.join("Documents").join("Shayona Backups");
        let conn = open_and_initialize_with_paths(&db_path, &backup_dir, None).unwrap();

        let err = create_verified_backup(
            &conn,
            Some(Path::new("Q:\\UnpluggedUSB\\Shayona Backups")),
            &backup_dir,
            "MANUAL",
        )
        .unwrap_err();
        assert!(err.contains("disconnected") || err.contains("Cannot write"));
        assert!(db_path.is_file());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn usb_transfer_fresh_pc_restore_and_record_count_tamper_detection() {
        let root = temp_test_dir("usb-fresh");
        let pc1_db = root.join("PC1").join("ShayonaEnterprise").join("shayona.db");
        let pc1_backups = root.join("PC1").join("Documents").join("Shayona Backups");
        let usb_dir = root.join("RemovableUSB").join("Shayona Backups");
        let uid = "local-owner-default";

        let usb_backup_path = {
            let mut conn1 = open_and_initialize_with_paths(&pc1_db, &pc1_backups, None).unwrap();
            let cust = create_customer(
                &mut conn1,
                uid,
                CustomerInput {
                    name: "Mehta Textiles".to_string(),
                    phone: Some("+919898900002".to_string()),
                    address: Some("Ahmedabad".to_string()),
                },
            )
            .unwrap();
            create_invoice(
                &mut conn1,
                uid,
                CreateInvoiceInput {
                    id: None,
                    invoice_number: "INV-0001".to_string(),
                    invoice_date: "2026-12-31".to_string(),
                    party_type: Some("CUSTOMER".to_string()),
                    party_id: Some(cust.id),
                    customer_id: None,
                    walk_in_customer_name: None,
                    walk_in_customer_phone: None,
                    items: vec![InvoiceItemInput {
                        item_name: "Silk Roll".to_string(),
                        quantity: 3.0,
                        rate: 100000,
                    }],
                    paid_amount: 100000,
                    notes: None,
                },
            )
            .unwrap();
            create_verified_backup(&conn1, Some(&usb_dir), &pc1_backups, "MANUAL")
                .unwrap()
                .backup_path
        };

        // Tampered header recordCounts must be rejected even if payload is intact
        let tampered_counts = root.join("tampered-counts.shayonabackup");
        let raw_usb = fs::read_to_string(&usb_backup_path).unwrap();
        fs::write(&tampered_counts, raw_usb.replace("\"invoices\": 1", "\"invoices\": 9")).unwrap();
        let tampered_check = inspect_backup_file(&tampered_counts);
        assert!(!tampered_check.valid);
        assert!(tampered_check
            .error
            .unwrap_or_default()
            .contains("record counts do not match"));

        // Restore USB backup onto a brand new clean PC database
        let pc2_db = root.join("PC2").join("ShayonaEnterprise").join("shayona.db");
        let pc2_backups = root.join("PC2").join("Documents").join("Shayona Backups");
        let mut conn2 = open_and_initialize_with_paths(&pc2_db, &pc2_backups, None).unwrap();
        let res = restore_backup_from_file(&mut conn2, Path::new(&usb_backup_path), &pc2_backups).unwrap();
        assert!(res.integrity_ok);
        assert_eq!(res.restored_counts.invoices, 1);
        assert_eq!(res.restored_counts.customers, 1);

        let inv_num: String = conn2
            .query_row("SELECT invoice_number FROM invoices WHERE deleted_locally = 0", [], |r| r.get(0))
            .unwrap();
        assert_eq!(inv_num, "INV-0001");

        let _ = fs::remove_dir_all(&root);
    }
}
